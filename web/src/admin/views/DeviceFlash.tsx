import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Link, useBlocker, useSearchParams } from "react-router-dom";
import { useCopy } from "../../shared/hooks/useCopy";
import { ApiError, api } from "../data/api";
import type { AdminDeviceQr, AdminFirmware, Device } from "../data/types";
import { dateTime } from "../data/util";
import {
  AP_SSID_MAX_LENGTH,
  apSsid,
  formatBytes,
  isValidDeviceCode,
  newestFirmware,
  normalizeDeviceCode,
} from "../flash/format";
import { writeDeviceCode } from "../flash/identity";
import { flashMergedImage } from "../flash/serial";
import type { FlashProgress } from "../flash/serial";
import { AdminIcon } from "../icons";
import { Badge } from "../ui/Badge";

/* Firmware flashing wizard (design 9.2).
 *
 * The steps are linear and gated: environment → firmware → code → port →
 * flashing → identity → done. Failures deliberately stop before the QR code,
 * because a board whose code is not confirmed must not be labelled. */

type FlashStep = "env" | "firmware" | "code" | "port" | "flashing" | "identity" | "done" | "error";

type EnvStatus = { ready: boolean; reasons: string[]; url: string; secure: boolean; serial: boolean };

type CodeCheck =
  | { state: "idle" }
  | { state: "checking" }
  | { state: "new" }
  | { state: "existing"; device: Device }
  | { state: "error"; message: string };

type IdentityState = { state: "idle" | "writing" | "failed" | "ok"; attempt: number; message: string };

/** One copyable command/URL: the text stays selectable, the button confirms. */
function CopyLine({ label, value }: { label: string; value: string }): JSX.Element {
  const copy = useCopy(value);
  const [state, setState] = useState<"idle" | "ok" | "fail">("idle");

  useEffect(() => {
    if (state === "idle") return;
    const timer = window.setTimeout(() => setState("idle"), 1800);
    return () => window.clearTimeout(timer);
  }, [state]);

  return (
    <div className="copyline">
      <code className="copyline__text">{value}</code>
      <button
        className="btn btn--ghost btn--sm"
        type="button"
        onClick={() => {
          copy()
            .then(() => setState("ok"))
            .catch(() => setState("fail"));
        }}
      >
        <AdminIcon name={state === "ok" ? "check" : "copy"} size={13} />
        {state === "ok" ? "已复制" : state === "fail" ? "复制失败" : label}
      </button>
    </div>
  );
}

const IDENTITY_ATTEMPTS = 3;
const RETRY_PAUSE_MS = 1_000;
const POST_FLASH_PAUSE_MS = 2_000;
const STICKER_REVOKE_MS = 60_000;

function checkEnvironment(): EnvStatus {
  const reasons: string[] = [];
  let secure = false;
  let serial = false;
  if (typeof window === "undefined") {
    reasons.push("页面尚未在浏览器中运行");
  } else {
    secure = window.isSecureContext === true;
    serial = "serial" in navigator;
    if (!secure) {
      reasons.push("当前页面不是安全上下文；Web Serial 只在 https 或 http://localhost 下可用");
    }
    if (!serial) {
      reasons.push("当前浏览器没有 Web Serial API；请使用桌面版 Chrome / Edge 89 及以上");
    }
  }
  return {
    ready: reasons.length === 0,
    reasons,
    url: typeof window === "undefined" ? "" : window.location.href,
    secure,
    serial,
  };
}

/** One readable line for the UI; never renders a raw error object. */
function summarizeError(error: unknown): string {
  let message = "未知错误";
  if (error instanceof ApiError) message = error.message || "接口错误（" + error.status + "）";
  else if (error instanceof Error) message = error.message || error.name;
  else if (typeof error === "string" && error) message = error;
  const oneLine = message.replace(/\s+/g, " ").trim();
  return oneLine.length > 240 ? oneLine.slice(0, 240) + "…" : oneLine;
}

async function sha256Hex(buffer: ArrayBuffer): Promise<string> {
  if (!globalThis.crypto || !globalThis.crypto.subtle) {
    throw new Error("当前环境无法计算 SHA-256，请改用 http://localhost 打开本页");
  }
  const digest = await globalThis.crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

const toHex = (value: number): string => "0x" + value.toString(16).toUpperCase().padStart(4, "0");

function describePort(port: SerialPort): string {
  let info: SerialPortInfo = {};
  try {
    info = port.getInfo();
  } catch {
    info = {};
  }
  const parts: string[] = [];
  if (typeof info.usbVendorId === "number") parts.push("VID " + toHex(info.usbVendorId));
  if (typeof info.usbProductId === "number") parts.push("PID " + toHex(info.usbProductId));
  return parts.length > 0 ? parts.join(" · ") : "系统未提供 USB VID/PID";
}

const pause = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });

function Fact({ label, children }: { label: string; children: ReactNode }): JSX.Element {
  return (
    <div>
      <div className="field__hint">{label}</div>
      <div>{children}</div>
    </div>
  );
}

export function DeviceFlash(): JSX.Element {
  const [searchParams] = useSearchParams();
  const [environment] = useState<EnvStatus>(() => checkEnvironment());
  const [step, setStep] = useState<FlashStep>("firmware");

  const [firmwares, setFirmwares] = useState<AdminFirmware[]>([]);
  const [firmwareLoading, setFirmwareLoading] = useState(true);
  const [firmwareError, setFirmwareError] = useState<string | null>(null);
  const [selectedVersion, setSelectedVersion] = useState("");

  const [code, setCode] = useState("");
  const [flashedCode, setFlashedCode] = useState("");
  const [codeCheck, setCodeCheck] = useState<CodeCheck>({ state: "idle" });

  const [ports, setPorts] = useState<SerialPort[]>([]);
  const [portError, setPortError] = useState<string | null>(null);
  const [selectedPort, setSelectedPort] = useState<SerialPort | null>(null);

  const [progress, setProgress] = useState<FlashProgress | null>(null);
  const [flashError, setFlashError] = useState<string | null>(null);
  const [identityState, setIdentityState] = useState<IdentityState>({
    state: "idle",
    attempt: 0,
    message: "",
  });

  const [qr, setQr] = useState<AdminDeviceQr | null>(null);
  const [qrError, setQrError] = useState<string | null>(null);
  const [archiveNotice, setArchiveNotice] = useState<string | null>(null);
  const [printError, setPrintError] = useState<string | null>(null);
  const [printing, setPrinting] = useState(false);
  const [navWarning, setNavWarning] = useState(false);

  const prefilledRef = useRef(false);
  const identityStartedRef = useRef(false);
  const checkSeqRef = useRef(0);
  const qrSeqRef = useRef(0);
  /* Holds the code whose done-step archive/QR data was already loaded. */
  const doneLoadedRef = useRef("");

  const firmware = useMemo(
    () => firmwares.find((item) => item.version === selectedVersion) ?? null,
    [firmwares, selectedVersion],
  );
  const validCode = isValidDeviceCode(code);
  /* Keep controls locked only while work is actually running: a failed
   * identity attempt must leave 重试写编号 / 重新烧录 clickable. */
  const identityRunning = step === "identity" && identityState.state === "writing";
  const busy = step === "flashing" || identityRunning || printing;
  /* The serial port is held open while flashing or writing the code. */
  const portInUse = step === "flashing" || identityRunning;
  /* Only the pre-flash states may start a flash; once the board is done the
   * stale form must not start a second one (the done step offers 再烧一块). */
  const canFlash =
    Boolean(firmware) &&
    Boolean(selectedPort) &&
    validCode &&
    !busy &&
    (step === "firmware" || step === "code" || step === "port" || step === "error");
  const codeLocked = step === "flashing" || step === "identity" || step === "done" || busy;

  /* ── data loading ───────────────────────────────────────────── */

  const loadFirmware = useCallback(async () => {
    setFirmwareLoading(true);
    setFirmwareError(null);
    try {
      const result = await api.firmware();
      const items = result.items ?? [];
      setFirmwares(items);
      const newest = newestFirmware(items);
      setSelectedVersion((current) =>
        current && items.some((item) => item.version === current) ? current : newest ? newest.version : "",
      );
    } catch (error) {
      setFirmwareError(summarizeError(error));
    } finally {
      setFirmwareLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFirmware();
  }, [loadFirmware]);

  /* ?code= prefills the form from the device detail page. */
  useEffect(() => {
    if (prefilledRef.current) return;
    prefilledRef.current = true;
    const prefilled = normalizeDeviceCode(searchParams.get("code") ?? "");
    if (prefilled) setCode(prefilled);
  }, [searchParams]);

  const refreshPorts = useCallback(async () => {
    if (!("serial" in navigator)) return;
    try {
      const list = await navigator.serial.getPorts();
      setPorts(list);
      setSelectedPort((current) => {
        if (current && list.includes(current)) return current;
        return list.length > 0 ? list[0] : null;
      });
    } catch (error) {
      setPortError(summarizeError(error));
    }
  }, []);

  useEffect(() => {
    void refreshPorts();
  }, [refreshPorts]);

  /* Leaving mid-flash loses a board; warn while the port is in use. */
  useEffect(() => {
    if (!portInUse) return;
    const handler = (event: BeforeUnloadEvent): void => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [portInUse]);

  /* In-page navigation must not abandon the open port either: beforeunload
   * only covers a full page unload, not hash-router route changes. */
  const blocker = useBlocker(
    useCallback(
      ({ currentLocation, nextLocation }: {
        currentLocation: { pathname: string };
        nextLocation: { pathname: string };
      }) => portInUse && currentLocation.pathname !== nextLocation.pathname,
      [portInUse],
    ),
  );

  useEffect(() => {
    if (blocker.state !== "blocked") return;
    setNavWarning(true);
    blocker.reset();
  }, [blocker]);

  /* ── code check ─────────────────────────────────────────────── */

  const checkCode = useCallback(async () => {
    if (!validCode) return;
    const seq = ++checkSeqRef.current;
    setCodeCheck({ state: "checking" });
    try {
      const device = await api.device(code);
      if (seq !== checkSeqRef.current) return;
      setCodeCheck({ state: "existing", device });
    } catch (error) {
      if (seq !== checkSeqRef.current) return;
      if (error instanceof ApiError && error.status === 404) {
        setCodeCheck({ state: "new" });
        return;
      }
      setCodeCheck({ state: "error", message: summarizeError(error) });
    }
  }, [code, validCode]);

  /* ── port pick ──────────────────────────────────────────────── */

  const requestPort = useCallback(async () => {
    setPortError(null);
    try {
      const port = await navigator.serial.requestPort();
      const list = await navigator.serial.getPorts();
      setPorts(list.includes(port) ? list : [...list, port]);
      setSelectedPort(port);
    } catch (error) {
      /* Cancelling the browser picker is not an error. */
      if (error instanceof DOMException && error.name === "NotFoundError") return;
      setPortError(summarizeError(error));
    }
  }, []);

  /* ── flashing ───────────────────────────────────────────────── */

  const startFlash = useCallback(async () => {
    if (!firmware || !selectedPort || !validCode) {
      setFlashError("请先选择固件版本、填写合法编号并选择串口");
      setStep("error");
      return;
    }
    /* Freeze the code that is actually flashed: later edits of the form must
     * not change the identity write, the archive or the sticker. */
    setFlashedCode(code);
    identityStartedRef.current = false;
    doneLoadedRef.current = "";
    /* Invalidate any in-flight code check / QR request for a previous board. */
    qrSeqRef.current += 1;
    setStep("flashing");
    setFlashError(null);
    setQr(null);
    setQrError(null);
    setArchiveNotice(null);
    setPrintError(null);
    setNavWarning(false);
    setIdentityState({ state: "idle", attempt: 0, message: "" });
    setProgress({ percent: 0, stage: "下载固件" });
    try {
      const downloaded = await api.downloadFirmware(firmware.version);
      setProgress({ percent: 0, stage: "校验 SHA-256" });
      const image = await downloaded.blob.arrayBuffer();
      const digest = await sha256Hex(image);
      /* Validate against the manifest entry, not the response header. */
      const expected = firmware.sha256.trim().toLowerCase();
      if (!expected) throw new Error("固件清单缺少 SHA-256，已停止烧录");
      if (digest !== expected) {
        throw new Error(
          "固件 SHA-256 校验失败（清单 " + expected.slice(0, 12) + "…，实际 " + digest.slice(0, 12) + "…）",
        );
      }
      setProgress({ percent: 0, stage: "连接芯片" });
      await flashMergedImage(selectedPort, image, (next) => setProgress(next));
      setProgress({ percent: 100, stage: "烧录完成，等待设备重启" });
      await pause(POST_FLASH_PAUSE_MS);
      setIdentityState({ state: "writing", attempt: 1, message: "正在写入编号（第 1/3 次）…" });
      setStep("identity");
    } catch (error) {
      setFlashError(summarizeError(error));
      setStep("error");
    }
  }, [firmware, selectedPort, validCode]);

  /* ── identity ───────────────────────────────────────────────── */

  const goDone = useCallback(() => {
    setStep("done");
  }, []);

  const runIdentity = useCallback(async () => {
    if (!selectedPort || !flashedCode) return;
    for (let attempt = 1; attempt <= IDENTITY_ATTEMPTS; attempt += 1) {
      if (attempt > 1) {
        setIdentityState({
          state: "writing",
          attempt,
          message: "第 " + (attempt - 1) + " 次未确认，1 秒后重试（第 " + attempt + "/3 次）…",
        });
        await pause(RETRY_PAUSE_MS);
      }
      try {
        await writeDeviceCode(selectedPort, flashedCode);
        setIdentityState({ state: "ok", attempt, message: "设备已确认编号 " + flashedCode });
        goDone();
        return;
      } catch (error) {
        if (attempt === IDENTITY_ATTEMPTS) {
          setIdentityState({ state: "failed", attempt, message: summarizeError(error) });
          return;
        }
      }
    }
  }, [selectedPort, flashedCode, goDone]);

  useEffect(() => {
    if (step !== "identity" || identityStartedRef.current) return;
    identityStartedRef.current = true;
    void runIdentity();
  }, [step, runIdentity]);

  const retryIdentity = useCallback(() => {
    setIdentityState({ state: "writing", attempt: 1, message: "正在重试写入编号（第 1/3 次）…" });
    void runIdentity();
  }, [runIdentity]);

  const reflash = useCallback(() => {
    identityStartedRef.current = false;
    setIdentityState({ state: "idle", attempt: 0, message: "" });
    setProgress(null);
    setFlashError(null);
    void startFlash();
  }, [startFlash]);

  /* ── done: archive + QR ─────────────────────────────────────── */

  const loadQr = useCallback(async (target: string) => {
    const seq = ++qrSeqRef.current;
    try {
      const payload = await api.deviceQr(target);
      if (seq !== qrSeqRef.current) return;
      setQr(payload);
      setQrError(null);
    } catch (error) {
      if (seq !== qrSeqRef.current) return;
      setQrError(summarizeError(error));
    }
  }, []);

  const loadDone = useCallback(async () => {
    const target = flashedCode;
    if (!target) return;
    const seq = qrSeqRef.current;
    const noteArchiveMissing = (): void => {
      if (seq === qrSeqRef.current) setArchiveNotice("设备档案未创建，首次上报会自动创建");
    };
    /* The flash flow must not fail because archive creation failed; the QR is
     * what the operator needs, and a 400 means the row already exists. */
    try {
      await api.device(target);
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 404) {
        noteArchiveMissing();
      } else {
        try {
          await api.createDevice({ code: target, name: "花盆 " + target, location: "" });
        } catch (createError) {
          if (createError instanceof ApiError && createError.status === 400) {
            /* Backend returns 400「设备编号已存在」for duplicates (not 409). */
            void api.device(target).catch(() => {
              /* archive exists; nothing else to do */
            });
          } else {
            noteArchiveMissing();
          }
        }
      }
    }
    if (seq !== qrSeqRef.current) return;
    await loadQr(target);
  }, [flashedCode, loadQr]);

  useEffect(() => {
    if (step !== "done" || !flashedCode || doneLoadedRef.current === flashedCode) return;
    doneLoadedRef.current = flashedCode;
    void loadDone();
  }, [step, flashedCode, loadDone]);

  /* ── sticker ────────────────────────────────────────────────── */

  const printSticker = useCallback(async () => {
    if (!qr) return;
    /* Open the tab synchronously inside the click, otherwise the popup is
     * blocked while we await the QR sheet. */
    const popup = window.open("", "_blank");
    if (!popup) {
      setPrintError("浏览器拦截了新窗口；请允许弹窗后重试，或改用「下载 HTML」。");
      return;
    }
    popup.opener = null;
    popup.document.write(
      "<!doctype html><meta charset=\"utf-8\"><title>二维码贴纸</title>" +
        "<p style=\"font-family:system-ui;padding:24px\">正在生成贴纸…</p>",
    );
    setPrinting(true);
    setPrintError(null);
    try {
      const blob = await api.qrSheet([qr.code]);
      const url = URL.createObjectURL(blob);
      popup.location.href = url;
      window.setTimeout(() => URL.revokeObjectURL(url), STICKER_REVOKE_MS);
    } catch (error) {
      try {
        popup.close();
      } catch {
        /* tab already gone */
      }
      setPrintError(summarizeError(error));
    } finally {
      setPrinting(false);
    }
  }, [qr]);

  const downloadSheet = useCallback(async () => {
    if (!qr) return;
    setPrinting(true);
    setPrintError(null);
    try {
      const blob = await api.qrSheet([qr.code]);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "qr-" + qr.code + ".html";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), STICKER_REVOKE_MS);
    } catch (error) {
      setPrintError(summarizeError(error));
    } finally {
      setPrinting(false);
    }
  }, [qr]);

  const resetForAnother = useCallback(() => {
    identityStartedRef.current = false;
    doneLoadedRef.current = "";
    checkSeqRef.current += 1;
    qrSeqRef.current += 1;
    setNavWarning(false);
    setStep("code");
    setCode("");
    setFlashedCode("");
    setCodeCheck({ state: "idle" });
    setSelectedPort(null);
    setProgress(null);
    setFlashError(null);
    setIdentityState({ state: "idle", attempt: 0, message: "" });
    setQr(null);
    setQrError(null);
    setArchiveNotice(null);
    setPrintError(null);
    void refreshPorts();
  }, [refreshPorts]);

  /* ── render ─────────────────────────────────────────────────── */

  const header = (
    <div className="page-head">
      <div className="page-head__main">
        <h1>固件烧录</h1>
        <p>通过 Web Serial 给 ESP32-S3 花盆端烧录出厂固件，写入设备编号，再打印二维码贴纸。</p>
      </div>
      <div className="page-head__actions">
        <Link className="btn btn--ghost" to="/devices">
          <AdminIcon name="arrowLeft" size={15} />
          返回设备列表
        </Link>
      </div>
    </div>
  );

  if (!environment.ready) {
    let host = "";
    let origin = "";
    try {
      const parsed = new URL(environment.url);
      host = parsed.hostname;
      origin = parsed.origin;
    } catch {
      host = "";
    }
    const isLocalHost = host === "localhost" || host === "127.0.0.1" || host === "[::1]";
    const tunnelHost = host && !isLocalHost ? host : "<服务器地址>";
    const tunnel = "ssh -N -L 8000:127.0.0.1:8000 <user>@" + tunnelHost;
    const localUrl = "http://localhost:8000/admin/#/devices/flash";

    return (
      <>
        {header}
        <div className="card">
          <div className="card__head">
            <h2>1 · 环境检查</h2>
            <div className="card__actions">
              <Badge tone="danger">已阻断</Badge>
            </div>
          </div>
          <div className="card__body">
            <div className="note">
              <AdminIcon name="alert" size={16} />
              <div>
                <b>当前环境无法使用 Web Serial，烧录入口已阻断。</b>
                <ul style={{ margin: "8px 0 0", paddingLeft: 18 }}>
                  {environment.reasons.map((reason) => (
                    <li key={reason}>{reason}</li>
                  ))}
                </ul>
              </div>
            </div>

            {!environment.secure ? (
              <>
                <p className="envfix__lead">
                  浏览器只在本机地址（localhost）或 https 页面下开放串口。下面三条任选一条走通，再回到本页。
                </p>
                <div className="envfix">
                  <section className="envfix__option">
                    <div className="envfix__head">
                      <h3>在本机开一条 SSH 隧道</h3>
                      <span className="envfix__tag">推荐</span>
                    </div>
                    <p>在自己的电脑上打开终端（Windows 用 PowerShell），执行下面这行并保持窗口开着：</p>
                    <CopyLine label="复制命令" value={tunnel} />
                    <p>然后在同一台电脑的 Chrome / Edge 里打开：</p>
                    <CopyLine label="复制地址" value={localUrl} />
                    <ul className="envfix__notes">
                      <li>
                        把 <code>{"<user>"}</code> 换成服务器的 SSH 账号；本机 8000 端口被占用时，把命令与地址里的 8000 一起换成 8010 之类的空闲端口。
                      </li>
                      <li>隧道只借用服务器的 8000 端口，不修改服务器上的任何配置，关掉终端即断开。</li>
                    </ul>
                  </section>

                  <section className="envfix__option">
                    <div className="envfix__head">
                      <h3>给站点配一个 https 域名</h3>
                    </div>
                    <p>
                      用 Caddy / Nginx 加证书反代到 <code>127.0.0.1:8000</code>，之后直接用 https 域名打开本页，串口即可用。适合长期、多人一起烧录。
                    </p>
                  </section>

                  <details className="envfix__option envfix__option--quiet">
                    <summary>临时办法：让浏览器信任这个 IP（会降低该来源的安全性，不建议长期使用）</summary>
                    <ol className="steps">
                      <li>
                        在 Chrome 地址栏打开 <code>chrome://flags/#unsafely-treat-insecure-origin-as-secure</code>
                      </li>
                      <li>
                        把 <code>{origin || host}</code> 填进输入框，右侧状态改为 Enabled
                      </li>
                      <li>点右下角 Relaunch 重启浏览器，再回到本页</li>
                    </ol>
                  </details>
                </div>
              </>
            ) : null}

            {!environment.serial ? (
              <div className="envfix">
                <section className="envfix__option">
                  <div className="envfix__head">
                    <h3>换一个带串口能力的浏览器</h3>
                  </div>
                  <p>
                    当前浏览器没有 Web Serial。请用桌面版 Chrome / Edge 89 及以上（Safari、Firefox 和手机浏览器都不支持），并确认页面是通过 https 或 localhost 打开的。
                  </p>
                </section>
              </div>
            ) : null}

            <div className="envfix__foot">
              <span>当前地址</span>
              <code>{environment.url}</code>
            </div>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      {header}

      {navWarning ? (
        <div className="note" style={{ background: "#fff8e1", borderColor: "#f0d58a" }} role="alert">
          <AdminIcon name="alert" size={16} />
          <div>
            <b>烧录/写号进行中，请等待完成后再离开。</b>
            现在离开会让设备停在已烧录但未确认编号的状态，串口也会保持占用。完成第 6 步（写入编号）后再返回设备列表。
            <div style={{ marginTop: 8 }}>
              <button className="btn btn--ghost btn--sm" type="button" onClick={() => setNavWarning(false)}>
                知道了
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <div className="card">
        <div className="card__head">
          <h2>1 · 环境检查</h2>
          <div className="card__actions">
            <Badge tone="ok">可用</Badge>
          </div>
        </div>
        <div className="card__body">
          <p>
            <Badge tone="ok">当前浏览器支持 Web Serial</Badge>
          </p>
        </div>
      </div>

      <div className="stack" style={{ marginTop: 16 }}>
        <div className="card">
          <div className="card__head">
            <h2>2 · 固件版本</h2>
            <div className="card__actions">
              {firmware ? <Badge tone="plain">{firmware.version}</Badge> : null}
            </div>
          </div>
          <div className="card__body">
            {firmwareLoading ? <p className="field__hint">正在读取固件清单…</p> : null}
            {firmwareError ? (
              <div className="note">
                <AdminIcon name="alert" size={16} />
                <div>
                  固件清单读取失败：{firmwareError}
                  <div style={{ marginTop: 8 }}>
                    <button className="btn btn--ghost btn--sm" type="button" onClick={() => void loadFirmware()}>
                      <AdminIcon name="refresh" size={14} />
                      重新读取
                    </button>
                  </div>
                </div>
              </div>
            ) : null}
            {!firmwareLoading && !firmwareError && firmwares.length === 0 ? (
              <div className="stack">
                <p>固件仓库还没有可用版本，先打包并安装一个版本：</p>
                <pre
                  className="mono"
                  style={{
                    margin: 0,
                    padding: "10px 12px",
                    borderRadius: 10,
                    background: "var(--surface-2)",
                    overflowX: "auto",
                    fontSize: 12,
                  }}
                >
                  python3 firmware/tools/package_firmware.py --version 0.6.0 --install
                </pre>
                <p className="field__hint">打包完成后刷新本页。</p>
              </div>
            ) : null}
            {firmwares.length > 0 ? (
              <div className="stack">
                <div className="field">
                  <label htmlFor="flash-firmware">选择固件</label>
                  <select
                    className="input"
                    id="flash-firmware"
                    value={selectedVersion}
                    disabled={busy}
                    onChange={(event) => setSelectedVersion(event.target.value)}
                  >
                    {firmwares.map((item) => (
                      <option key={item.version} value={item.version}>
                        {item.version} · {formatBytes(item.size)} · {item.built_at}
                      </option>
                    ))}
                  </select>
                </div>
                {firmware ? (
                  <div className="grid-2">
                    <Fact label="版本">
                      <span className="mono">{firmware.version}</span>
                    </Fact>
                    <Fact label="大小">{formatBytes(firmware.size)}</Fact>
                    <Fact label="SHA-256（前 12 位）">
                      <span className="mono">{firmware.sha256.slice(0, 12)}</span>
                    </Fact>
                    <Fact label="构建时间">{dateTime(firmware.built_at)}</Fact>
                    <Fact label="芯片 / Flash">
                      {firmware.chip} · {firmware.flash_size}
                    </Fact>
                    <Fact label="备注">{firmware.notes || "—"}</Fact>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>

        {firmwares.length > 0 ? (
          <>
            <div className="card">
              <div className="card__head">
                <h2>3 · 设备编号</h2>
                <div className="card__actions">
                  {validCode ? <Badge tone="ok">格式合法</Badge> : code ? <Badge tone="warn">格式不合法</Badge> : null}
                </div>
              </div>
              <div className="card__body">
                <div className="stack">
                  <div className="field">
                    <label htmlFor="flash-code">设备编号</label>
                    <input
                      className="input"
                      id="flash-code"
                      value={code}
                      placeholder="FG-ESP32-001"
                      autoComplete="off"
                      spellCheck={false}
                      disabled={codeLocked}
                      onChange={(event) => {
                        /* Invalidate any in-flight check for the previous code. */
                        checkSeqRef.current += 1;
                        setCode(normalizeDeviceCode(event.target.value));
                        setCodeCheck({ state: "idle" });
                      }}
                    />
                    <div className="field__hint">
                      3–64 位，允许 A–Z / 0–9 / _ / -，输入自动转大写。AP 热点名：
                      <span className="mono">{apSsid(code) || "—"}</span>
                      {code.length > AP_SSID_MAX_LENGTH ? "（热点名会截断，App 会按同一规则连接）" : ""}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                    <button
                      className="btn btn--ghost btn--sm"
                      type="button"
                      disabled={!validCode || codeCheck.state === "checking" || busy}
                      onClick={() => void checkCode()}
                    >
                      <AdminIcon name="search" size={14} />
                      {codeCheck.state === "checking" ? "检查中…" : "检查编号"}
                    </button>
                    {codeCheck.state === "new" ? <Badge tone="ok">新设备，首次上报后自动建档</Badge> : null}
                    {codeCheck.state === "existing" ? <Badge tone="plain">档案已存在</Badge> : null}
                    {codeCheck.state === "error" ? <Badge tone="danger">{codeCheck.message}</Badge> : null}
                  </div>
                  {codeCheck.state === "existing" ? (
                    <div className="sum-list">
                      <div className="sum-row">
                        <span className="sum-row__label">名称</span>
                        <span>{codeCheck.device.name || "—"}</span>
                      </div>
                      <div className="sum-row">
                        <span className="sum-row__label">位置</span>
                        <span>{codeCheck.device.location || "未填写"}</span>
                      </div>
                      {codeCheck.device.plant_name ? (
                        <div className="sum-row">
                          <span className="sum-row__label">植物</span>
                          <span>{codeCheck.device.plant_name}</span>
                        </div>
                      ) : null}
                      <div className="sum-row">
                        <span className="sum-row__label">当前固件</span>
                        <span className="mono">{codeCheck.device.firmware || "—"}</span>
                      </div>
                      <div className="sum-row">
                        <span className="sum-row__label">账号绑定</span>
                        <span>管理端接口不返回绑定关系，无法在这里判断</span>
                      </div>
                    </div>
                  ) : null}
                  <div className="note" style={{ background: "#fff8e1", borderColor: "#f0d58a" }}>
                    <AdminIcon name="alert" size={16} />
                    <div>
                      重新烧录会清空设备本地 WiFi；若该编号已绑定账号，账号绑定保留，烧录后请用 App
                      重新配网。
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="card">
              <div className="card__head">
                <h2>4 · 连接串口</h2>
                <div className="card__actions">
                  {selectedPort ? <Badge tone="ok">已选择</Badge> : <Badge tone="plain">未选择</Badge>}
                </div>
              </div>
              <div className="card__body">
                <div className="stack">
                  {ports.length === 0 ? (
                    <p className="field__hint">
                      还没有已授权的串口。点击「选择串口」，在浏览器弹窗里选择 CH340 / CP210x / USB JTAG 设备。
                    </p>
                  ) : (
                    <div className="stack">
                      {ports.map((port, index) => {
                        const active = selectedPort === port;
                        return (
                          <button
                            key={index}
                            className={active ? "btn btn--ghost" : "btn"}
                            type="button"
                            disabled={busy || !validCode}
                            onClick={() => setSelectedPort(port)}
                          >
                            <AdminIcon name="plug" size={14} />
                            串口 {index + 1}：<span className="mono">{describePort(port)}</span>
                            {active ? " · 已选择" : ""}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button
                      className="btn"
                      type="button"
                      disabled={busy || !validCode}
                      onClick={() => void requestPort()}
                    >
                      <AdminIcon name="plug" size={15} />
                      选择串口
                    </button>
                    <button
                      className="btn btn--ghost btn--sm"
                      type="button"
                      disabled={busy}
                      onClick={() => void refreshPorts()}
                    >
                      <AdminIcon name="refresh" size={14} />
                      刷新端口
                    </button>
                  </div>
                  {portError ? (
                    <div className="note">
                      <AdminIcon name="alert" size={16} />
                      <div>{portError}</div>
                    </div>
                  ) : null}
                  {!validCode ? (
                    <p className="field__hint">先在上一步填写合法编号，才能选择串口并继续。</p>
                  ) : null}
                  <p className="field__hint">
                    必须用 USB 数据线（不是纯充电线）；CH340 / CP210x 需要安装驱动；不要选错板载调试串口。设备需进入下载模式：按住
                    BOOT 再点 RESET。
                  </p>
                </div>
              </div>
            </div>

            <div className="card">
              <div className="card__head">
                <h2>5 · 烧录固件</h2>
                <div className="card__actions">
                  {step === "flashing" ? (
                    <Badge tone="warn">进行中</Badge>
                  ) : step === "error" ? (
                    <Badge tone="danger">失败</Badge>
                  ) : progress && progress.percent >= 100 ? (
                    <Badge tone="ok">完成</Badge>
                  ) : (
                    <Badge tone="plain">待开始</Badge>
                  )}
                </div>
              </div>
              <div className="card__body">
                <div className="stack">
                  <p>
                    将合并后的出厂镜像写到 0x0，并擦除全部 Flash（16 MB）。烧录前会用清单里的 SHA-256
                    校验下载到的 bin。
                  </p>
                  {progress ? (
                    <div>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 6 }}>
                        <span>{progress.stage}</span>
                        <span className="mono">{progress.percent}%</span>
                      </div>
                      <div
                        style={{
                          height: 8,
                          borderRadius: 999,
                          background: "var(--hairline-soft)",
                          overflow: "hidden",
                        }}
                      >
                        <div
                          style={{
                            height: "100%",
                            width: (progress.percent < 0 ? 0 : progress.percent > 100 ? 100 : progress.percent) + "%",
                            background: "var(--green-2)",
                            transition: "width 160ms linear",
                          }}
                        />
                      </div>
                    </div>
                  ) : null}
                  {flashError ? (
                    <div className="note">
                      <AdminIcon name="alert" size={16} />
                      <div>烧录失败：{flashError}</div>
                    </div>
                  ) : null}
                  {step === "done" ? (
                    <p className="field__hint">本次烧录已完成；需要再烧一块请使用第 7 段的「再烧一块」。</p>
                  ) : (
                    <>
                      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                        <button className="btn" type="button" disabled={!canFlash} onClick={() => void startFlash()}>
                          <AdminIcon name="download" size={15} />
                          {step === "error" ? "重新烧录" : "开始烧录"}
                        </button>
                      </div>
                      {!canFlash && !busy && step !== "identity" ? (
                        <p className="field__hint">选择固件与串口、并填好合法编号后才能开始烧录。</p>
                      ) : null}
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="card">
              <div className="card__head">
                <h2>6 · 写入编号</h2>
                <div className="card__actions">
                  {identityState.state === "ok" ? (
                    <Badge tone="ok">已确认</Badge>
                  ) : identityState.state === "failed" ? (
                    <Badge tone="danger">未确认</Badge>
                  ) : identityState.state === "writing" ? (
                    <Badge tone="warn">写入中</Badge>
                  ) : (
                    <Badge tone="plain">待烧录</Badge>
                  )}
                </div>
              </div>
              <div className="card__body">
                <div className="stack">
                  <p>
                    烧录完成后自动以 115200 波特率发送 <span className="mono">setcode {flashedCode || "<CODE>"}</span>
                    ，最多 3 次尝试；只有收到精确的 <span className="mono">OK SETCODE {flashedCode || "<CODE>"}</span>
                    才算成功。
                  </p>
                  {identityState.state === "writing" ? <p className="field__hint">{identityState.message}</p> : null}
                  {identityState.state === "ok" ? (
                    <p>
                      <Badge tone="ok">设备已确认编号 {flashedCode}</Badge>
                    </p>
                  ) : null}
                  {identityState.state === "failed" ? (
                    <div className="note">
                      <AdminIcon name="alert" size={16} />
                      <div>
                        <b>固件已烧录，编号未确认。</b>
                        <p style={{ margin: "6px 0" }}>{identityState.message}</p>
                        请确认设备正在重启、串口没有被其他程序占用；可以重试写编号，或重新烧录整个镜像。
                      </div>
                    </div>
                  ) : null}
                  {identityState.state === "failed" ? (
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <button className="btn" type="button" disabled={busy} onClick={retryIdentity}>
                        <AdminIcon name="refresh" size={15} />
                        重试写编号
                      </button>
                      <button className="btn btn--ghost" type="button" disabled={busy} onClick={reflash}>
                        <AdminIcon name="download" size={15} />
                        重新烧录
                      </button>
                    </div>
                  ) : null}
                  {identityState.state === "failed" ? (
                    <p className="field__hint">编号未确认时不会生成二维码贴纸。</p>
                  ) : null}
                </div>
              </div>
            </div>

            {step === "done" ? (
              <div className="card">
                <div className="card__head">
                  <h2>7 · 完成与贴纸</h2>
                  <div className="card__actions">
                    <Badge tone="ok">烧录成功</Badge>
                  </div>
                </div>
                <div className="card__body">
                  <div className="stack">
                    <p>
                      设备编号 <span className="mono">{flashedCode}</span> 已写入并确认。AP 热点名：
                      <span className="mono">{apSsid(flashedCode)}</span>。
                    </p>
                    {archiveNotice ? (
                      <div className="note" style={{ background: "#fff8e1", borderColor: "#f0d58a" }}>
                        <AdminIcon name="info" size={16} />
                        <div>{archiveNotice}</div>
                      </div>
                    ) : null}
                    {qrError ? (
                      <div className="note">
                        <AdminIcon name="alert" size={16} />
                        <div>
                          二维码加载失败：{qrError}
                          <div style={{ marginTop: 8 }}>
                            <button
                              className="btn btn--ghost btn--sm"
                              type="button"
                              onClick={() => void loadQr(flashedCode)}
                            >
                              <AdminIcon name="refresh" size={14} />
                              重新生成二维码
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : null}
                    {qr ? (
                      <div className="grid-2" style={{ alignItems: "start" }}>
                        <div>
                          <img
                            src={qr.png_data_uri}
                            alt={"设备 " + qr.code + " 的二维码"}
                            width={220}
                            height={220}
                            style={{
                              display: "block",
                              borderRadius: 12,
                              background: "#fff",
                              padding: 8,
                              border: "1px solid var(--line)",
                            }}
                          />
                        </div>
                        <div className="stack">
                          <Fact label="设备编号">
                            <span className="mono">{qr.code}</span>
                          </Fact>
                          <Fact label="AP 热点名">
                            <span className="mono">{apSsid(qr.code)}</span>
                          </Fact>
                          <Fact label="档案名称">{qr.plant_name || "未命名"}</Fact>
                          <Fact label="二维码载荷">
                            <span className="mono" style={{ fontSize: 11, wordBreak: "break-all" }}>
                              {qr.payload}
                            </span>
                          </Fact>
                        </div>
                      </div>
                    ) : qrError ? null : (
                      <p className="field__hint">正在生成二维码…</p>
                    )}
                    {printError ? (
                      <div className="note">
                        <AdminIcon name="alert" size={16} />
                        <div>{printError}</div>
                      </div>
                    ) : null}
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <button className="btn" type="button" disabled={!qr || printing} onClick={() => void printSticker()}>
                        <AdminIcon name="external" size={15} />
                        {printing ? "生成贴纸中…" : "打印贴纸"}
                      </button>
                      <button
                        className="btn btn--ghost"
                        type="button"
                        disabled={!qr || printing}
                        onClick={() => void downloadSheet()}
                      >
                        <AdminIcon name="download" size={15} />
                        下载 HTML
                      </button>
                      <Link className="btn btn--ghost" to={"/devices/" + encodeURIComponent(flashedCode)}>
                        <AdminIcon name="cpu" size={15} />
                        查看设备
                      </Link>
                      <button className="btn btn--ghost" type="button" disabled={printing} onClick={resetForAnother}>
                        <AdminIcon name="plus" size={15} />
                        再烧一块
                      </button>
                    </div>
                    <p className="field__hint">
                      贴纸页在新窗口打开；若浏览器拦截弹窗，请允许弹窗后重试，或使用「下载 HTML」。
                    </p>
                  </div>
                </div>
              </div>
            ) : null}
          </>
        ) : null}
      </div>
    </>
  );
}
