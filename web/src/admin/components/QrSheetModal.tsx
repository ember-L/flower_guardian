import { useEffect, useRef, useState } from "react";
import { AdminIcon } from "../icons";
import { api } from "../data/api";
import { buildSequentialCodes, isValidDeviceCode, parseCodesInput } from "../flash/format";
import { Modal } from "../../shared/components/Modal";

/* Sticker-sheet dialog.
 *
 * The textarea keeps the raw text the operator typed. Codes are derived with
 * parseCodesInput(), never written back: rewriting the value to canonical text
 * would swallow a comma or space the moment it is typed. The backend rejects
 * more than 50 codes with a 422, so the first 50 are used and the operator is
 * told about the truncation. */

const MAX_CODES = 50;
const STICKER_REVOKE_MS = 60_000;
const OVERFLOW_NOTICE = "一次最多生成 50 张二维码，已取前 50 个";

type DownloadFallback = { url: string; name: string };

export type QrSheetModalProps = {
  open: boolean;
  onClose: () => void;
  initialCodes?: string[];
};

export function QrSheetModal({ open, onClose, initialCodes }: QrSheetModalProps): JSX.Element {
  const [raw, setRaw] = useState("");
  const [prefix, setPrefix] = useState("FG-ESP32-");
  const [startNo, setStartNo] = useState("1");
  const [countNo, setCountNo] = useState("10");
  const [digits, setDigits] = useState("3");
  const [genError, setGenError] = useState<string | null>(null);
  const [printing, setPrinting] = useState(false);
  const [printError, setPrintError] = useState<string | null>(null);
  const [download, setDownload] = useState<DownloadFallback | null>(null);

  const prevOpenRef = useRef(false);
  const mountedRef = useRef(true);
  const urlsRef = useRef<Set<string>>(new Set());
  const timersRef = useRef<number[]>([]);

  const codes = parseCodesInput(raw);
  const limited = codes.slice(0, MAX_CODES);
  const overflow = codes.length > MAX_CODES;

  const releaseUrls = (): void => {
    for (const timer of timersRef.current) window.clearTimeout(timer);
    timersRef.current = [];
    for (const url of urlsRef.current) URL.revokeObjectURL(url);
    urlsRef.current.clear();
  };

  const keepUrl = (url: string, ttl: number | null): void => {
    urlsRef.current.add(url);
    if (ttl == null) return;
    const timer = window.setTimeout(() => {
      URL.revokeObjectURL(url);
      urlsRef.current.delete(url);
    }, ttl);
    timersRef.current.push(timer);
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      releaseUrls();
    };
    // releaseUrls only touches refs; run once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* Fill the field from initialCodes only when the dialog goes closed → open,
     so a re-render never overwrites what the operator is typing. */
  useEffect(() => {
    const wasOpen = prevOpenRef.current;
    prevOpenRef.current = open;
    if (!open || wasOpen) return;
    if (initialCodes != null) setRaw(initialCodes.join("\n"));
    setPrintError(null);
    setDownload(null);
    releaseUrls();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialCodes]);

  const close = (): void => {
    releaseUrls();
    setPrintError(null);
    setDownload(null);
    setPrinting(false);
    onClose();
  };

  /* Fill the textarea from prefix + start + count, so an operator never types
     22 codes by hand. Validation mirrors the backend code rule. */
  const fillSequential = (): void => {
    const start = Number(startNo.trim());
    const count = Number(countNo.trim());
    if (!prefix.trim()) {
      setGenError("先填编号前缀，例如 FG-ESP32-");
      return;
    }
    if (!Number.isInteger(start) || start < 0) {
      setGenError("起始序号要填 0 或正整数");
      return;
    }
    if (!Number.isInteger(count) || count < 1 || count > MAX_CODES) {
      setGenError(`数量要填 1 到 ${MAX_CODES} 之间的整数`);
      return;
    }
    const generated = buildSequentialCodes(prefix, start, count, Number(digits.trim()));
    const invalid = generated.find((code) => !isValidDeviceCode(code));
    if (invalid) {
      setGenError(`生成的编号 ${invalid} 不符合规则，检查前缀或位数`);
      return;
    }
    setGenError(null);
    setPrintError(null);
    setRaw(generated.join("\n"));
  };

  const generate = async (): Promise<void> => {
    if (!limited.length) return;
    /* The placeholder tab has to be opened in the click handler, before the
       first await, otherwise popup blocking eats it. */
    const popup = window.open("", "_blank");
    setPrinting(true);
    setPrintError(null);
    setDownload(null);
    releaseUrls();
    try {
      const blob = await api.qrSheet(limited);
      const url = URL.createObjectURL(blob);
      if (popup) {
        try {
          popup.opener = null;
        } catch {
          /* already navigated or closed */
        }
        popup.location.href = url;
        keepUrl(url, STICKER_REVOKE_MS);
      } else {
        const fallback: DownloadFallback = {
          url,
          name: "qr-sheet-" + limited.length + ".html",
        };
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
        rawError instanceof Error && rawError.message
          ? rawError.message
          : "二维码贴纸生成失败，请重试";
      if (mountedRef.current) setPrintError(message);
    } finally {
      if (mountedRef.current) setPrinting(false);
    }
  };

  return (
    <Modal
      open={open}
      title="批量二维码贴纸"
      subtitle="按连号自动生成或粘贴多个设备编号，生成一张可打印的贴纸页。"
      onClose={close}
      footer={
        <>
          <button className="btn btn--ghost" type="button" onClick={close}>
            取消
          </button>
          <button
            className="btn"
            type="button"
            disabled={!limited.length || printing}
            onClick={() => void generate()}
          >
            <AdminIcon name="external" size={15} />
            {printing ? "正在生成…" : "生成并打印"}
          </button>
        </>
      }
    >
      <div className="stack">
        <div className="field">
          <label>按连号生成</label>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "flex-end" }}>
            <label style={{ display: "flex", flexDirection: "column", gap: "4px", flex: "1 1 150px" }}>
              <span className="field__hint" style={{ margin: 0 }}>编号前缀</span>
              <input
                className="input"
                value={prefix}
                placeholder="FG-ESP32-"
                onChange={(event) => setPrefix(event.target.value)}
              />
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: "4px", flex: "0 0 76px" }}>
              <span className="field__hint" style={{ margin: 0 }}>起始序号</span>
              <input
                className="input"
                inputMode="numeric"
                value={startNo}
                onChange={(event) => setStartNo(event.target.value)}
              />
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: "4px", flex: "0 0 76px" }}>
              <span className="field__hint" style={{ margin: 0 }}>数量</span>
              <input
                className="input"
                inputMode="numeric"
                value={countNo}
                onChange={(event) => setCountNo(event.target.value)}
              />
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: "4px", flex: "0 0 64px" }}>
              <span className="field__hint" style={{ margin: 0 }}>位数</span>
              <input
                className="input"
                inputMode="numeric"
                value={digits}
                onChange={(event) => setDigits(event.target.value)}
              />
            </label>
            <button className="btn btn--ghost" type="button" onClick={fillSequential}>
              填入编号
            </button>
          </div>
          <div className="field__hint">
            例如前缀 FG-ESP32-、起始 1、数量 22、位数 3，会填入 FG-ESP32-001 到 FG-ESP32-022。
          </div>
          {genError ? (
            <div className="note" role="alert">
              <AdminIcon name="alert" size={16} />
              <div>{genError}</div>
            </div>
          ) : null}
        </div>

        <div className="field">
          <label htmlFor="qr-sheet-codes">设备编号</label>
          <textarea
            className="input"
            id="qr-sheet-codes"
            rows={8}
            value={raw}
            placeholder={"每行一个设备编号，也可用空格、逗号或分号分隔，例如：\nFG-ESP32-001\nFG-ESP32-002 FG-ESP32-003"}
            style={{ width: "100%", resize: "vertical", lineHeight: 1.7 }}
            onChange={(event) => setRaw(event.target.value)}
          />
          <div className="field__hint">
            每行一个编号，也可以粘贴用空格、逗号、分号分隔的列表；重复编号会自动去重。
          </div>
        </div>

        <div className="field__hint" role="status">
          已识别 <b>{codes.length}</b> 个设备编号，将生成 <b>{limited.length}</b> 张二维码。
        </div>

        {overflow ? (
          <div className="note" role="alert">
            <AdminIcon name="alert" size={16} />
            <div>{OVERFLOW_NOTICE}</div>
          </div>
        ) : null}

        {!codes.length ? (
          <div className="field__hint">先粘贴至少一个设备编号，按钮才会启用。</div>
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

        <p className="field__hint">
          贴纸页在新窗口打开；若浏览器拦截弹窗，请允许弹窗后重试，或使用弹窗内的下载链接。单次最多 50 张。
        </p>
      </div>
    </Modal>
  );
}
