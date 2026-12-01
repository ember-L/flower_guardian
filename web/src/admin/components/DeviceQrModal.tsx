import { useCallback, useEffect, useRef, useState } from "react";
import { AdminIcon } from "../icons";
import { api } from "../data/api";
import type { AdminDeviceQr } from "../data/types";
import { Modal } from "../../shared/components/Modal";

/* Device QR dialog.
 *
 * R11: every async result is fenced twice — by the mounted flag and by a
 * request id. Opening another device while a request is in flight must never
 * let the older response paint over the newer code. The sticker tab has to be
 * opened synchronously inside the click handler, because window.open() after
 * an await is treated as a popup and blocked. */

const STICKER_REVOKE_MS = 60_000;
const LOAD_FAILED = "二维码加载失败，请重试";

type DownloadFallback = { url: string; name: string };

export type DeviceQrModalProps = {
  open: boolean;
  code: string;
  plantName?: string | null;
  onClose: () => void;
};

function Spinner(): JSX.Element {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      role="status"
      aria-label="加载中"
      style={{ color: "var(--muted)" }}
    >
      <circle
        cx="12"
        cy="12"
        r="9"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeDasharray="42 15"
        strokeLinecap="round"
      >
        <animateTransform
          attributeName="transform"
          type="rotate"
          from="0 12 12"
          to="360 12 12"
          dur="0.9s"
          repeatCount="indefinite"
        />
      </circle>
    </svg>
  );
}

export function DeviceQrModal({ open, code, plantName, onClose }: DeviceQrModalProps): JSX.Element {
  const [qr, setQr] = useState<AdminDeviceQr | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [printError, setPrintError] = useState<string | null>(null);
  const [download, setDownload] = useState<DownloadFallback | null>(null);

  const mountedRef = useRef(true);
  const requestIdRef = useRef(0);
  const downloadRef = useRef<DownloadFallback | null>(null);
  const urlsRef = useRef<Set<string>>(new Set());
  const timersRef = useRef<number[]>([]);

  /* Object URLs outlive the dialog unless revoked; drop them on close so a
     long session does not accumulate blob handles. */
  const releaseUrls = useCallback((): void => {
    for (const timer of timersRef.current) window.clearTimeout(timer);
    timersRef.current = [];
    for (const url of urlsRef.current) URL.revokeObjectURL(url);
    urlsRef.current.clear();
    downloadRef.current = null;
  }, []);

  const keepUrl = useCallback((url: string, ttl: number | null): void => {
    urlsRef.current.add(url);
    if (ttl == null) return;
    const timer = window.setTimeout(() => {
      URL.revokeObjectURL(url);
      urlsRef.current.delete(url);
    }, ttl);
    timersRef.current.push(timer);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      releaseUrls();
    };
  }, [releaseUrls]);

  const load = useCallback((): void => {
    if (!code) return;
    const requestId = ++requestIdRef.current;
    setQr(null);
    setError(null);
    setLoading(true);
    api.deviceQr(code).then(
      (result) => {
        if (!mountedRef.current || requestIdRef.current !== requestId) return;
        setQr(result);
        setLoading(false);
      },
      () => {
        if (!mountedRef.current || requestIdRef.current !== requestId) return;
        setError(LOAD_FAILED);
        setLoading(false);
      },
    );
  }, [code]);

  /* A retry button reuses load(); opening or switching code restarts the
     sequence and invalidates whatever was in flight. */
  useEffect(() => {
    if (!open) return;
    if (!code) {
      requestIdRef.current += 1;
      setQr(null);
      setError(null);
      setLoading(false);
      return;
    }
    load();
    return () => {
      /* Leaving the open state invalidates the pending response. */
      requestIdRef.current += 1;
    };
  }, [open, code, load]);

  const close = (): void => {
    requestIdRef.current += 1;
    setQr(null);
    setError(null);
    setLoading(false);
    setPrinting(false);
    setPrintError(null);
    setDownload(null);
    releaseUrls();
    onClose();
  };

  const printSticker = async (): Promise<void> => {
    if (!qr) return;
    /* Synchronous placeholder: the browser blocks window.open() that happens
       after an await, so this must run before the request starts. */
    const popup = window.open("", "_blank");
    setPrinting(true);
    setPrintError(null);
    setDownload(null);
    releaseUrls();
    try {
      const blob = await api.qrSheet([qr.code]);
      const url = URL.createObjectURL(blob);
      if (popup) {
        try {
          popup.opener = null;
        } catch {
          /* already navigated or closed; the location assignment below decides */
        }
        popup.location.href = url;
        keepUrl(url, STICKER_REVOKE_MS);
      } else {
        const fallback: DownloadFallback = { url, name: "qr-" + qr.code + ".html" };
        downloadRef.current = fallback;
        keepUrl(url, null);
        if (mountedRef.current) setDownload(fallback);
      }
    } catch (rawError) {
      try {
        popup?.close();
      } catch {
        /* tab already gone */
      }
      const message =
        rawError instanceof Error && rawError.message ? rawError.message : "贴纸生成失败，请重试";
      if (mountedRef.current) setPrintError(message);
    } finally {
      if (mountedRef.current) setPrinting(false);
    }
  };

  const plant = qr?.plant_name || "空花盆";

  return (
    <Modal
      open={open}
      title="设备二维码"
      subtitle={code ? "设备 " + code + (plantName ? " · " + plantName : "") : "设备编号不可用"}
      onClose={close}
      footer={
        <>
          <button className="btn btn--ghost" type="button" onClick={close}>
            关闭
          </button>
          <button
            className="btn"
            type="button"
            disabled={!qr || printing}
            onClick={() => void printSticker()}
          >
            <AdminIcon name="external" size={15} />
            {printing ? "正在生成贴纸…" : "打印贴纸"}
          </button>
        </>
      }
    >
      {!code ? (
        <div className="note" role="alert">
          <AdminIcon name="alert" size={16} />
          <div>设备编号不可用</div>
        </div>
      ) : (
        <div className="stack">
          {error ? (
            <div className="note" role="alert">
              <AdminIcon name="alert" size={16} />
              <div>
                {error}
                <div style={{ marginTop: "8px" }}>
                  <button
                    className="btn btn--ghost btn--sm"
                    type="button"
                    disabled={loading}
                    onClick={load}
                  >
                    <AdminIcon name="refresh" size={14} />
                    重试
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          {loading ? (
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <Spinner />
              <span className="field__hint" style={{ margin: 0 }}>
                正在加载二维码…
              </span>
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
              <div style={{ display: "grid", gap: "12px", alignContent: "start" }}>
                <div>
                  <div className="field__hint">设备编号</div>
                  <div className="mono">{qr.code}</div>
                </div>
                <div>
                  <div className="field__hint">绑定花盆</div>
                  <div>{plant}</div>
                </div>
                <div>
                  <div className="field__hint">二维码载荷</div>
                  <div className="mono" style={{ fontSize: 11, wordBreak: "break-all" }}>
                    {qr.payload}
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          {download ? (
            <div className="note" role="alert">
              <AdminIcon name="alert" size={16} />
              <div>
                打印窗口被拦截，请允许弹窗后重试，或直接下载贴纸页：
                <div style={{ marginTop: "8px" }}>
                  <a className="btn btn--ghost btn--sm" href={download.url} download={download.name}>
                    <AdminIcon name="download" size={14} />
                    下载二维码贴纸
                  </a>
                </div>
              </div>
            </div>
          ) : null}

          {printError ? (
            <div className="note" role="alert">
              <AdminIcon name="alert" size={16} />
              <div>{printError}</div>
            </div>
          ) : null}
        </div>
      )}
    </Modal>
  );
}
