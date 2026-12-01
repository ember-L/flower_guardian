import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AdminIcon } from "../../admin/icons";
import { useFocusTrap } from "../hooks/useFocusTrap";

export type ImagePreviewProps = {
  open: boolean;
  src: string | null;
  alt?: string;
  caption?: string;
  onClose: () => void;
};

const EXIT_MS = 170;

function reducedMotion(): boolean {
  return typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
}

/* One lock shared with Modal: opening a preview over a dialog must not release
   the scroll lock the dialog is still holding. */
let locks = 0;
let savedOverflow = "";
let savedPaddingRight = "";

function lockBodyScroll(): () => void {
  const body = document.body;
  if (locks === 0) {
    savedOverflow = body.style.overflow;
    savedPaddingRight = body.style.paddingRight;
    const scrollbar = window.innerWidth - document.documentElement.clientWidth;
    body.style.overflow = "hidden";
    if (scrollbar > 0) {
      const current = Number.parseFloat(window.getComputedStyle(body).paddingRight) || 0;
      body.style.paddingRight = `${current + scrollbar}px`;
    }
  }
  locks += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    locks = Math.max(0, locks - 1);
    if (locks === 0) {
      body.style.overflow = savedOverflow;
      body.style.paddingRight = savedPaddingRight;
    }
  };
}

/**
 * Full-size look at a product/plant photo without leaving the list.
 *
 * A thumbnail is 36px, so the useful comparison is against the source file, not
 * a slightly larger tile: the image renders at its natural size capped by the
 * viewport, and the caption keeps the row identity ("龟背竹 · 6 寸盆 #14") on
 * screen. Esc, the close button, and a click on the backdrop all dismiss; Tab is
 * trapped on the two controls so the list behind stays out of reach.
 */
export function ImagePreview({ open, src, alt, caption, onClose }: ImagePreviewProps): JSX.Element | null {
  const rawId = useId();
  const titleId = `preview-title-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const dialogRef = useRef<HTMLDivElement>(null);
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (typeof document === "undefined") return;
    if (open) {
      setHost(document.getElementById("modal-root") ?? document.body);
      setVisible(true);
    } else {
      const timer = window.setTimeout(() => setVisible(false), reducedMotion() ? 0 : EXIT_MS);
      return () => window.clearTimeout(timer);
    }
  }, [open]);

  useEffect(() => {
    if (!open || !host) return;
    return lockBodyScroll();
  }, [open, host]);

  useFocusTrap(dialogRef, open && host !== null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!src || (!open && !visible) || !host) return null;

  return createPortal(
    <div
      className="preview-backdrop"
      data-state={open ? "open" : "leaving"}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="preview"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <div className="preview__bar">
          <p id={titleId} className="preview__caption">
            {caption || alt || "图片预览"}
          </p>
          <button type="button" className="preview__close" aria-label="关闭预览" onClick={onClose}>
            <AdminIcon name="close" size={18} />
          </button>
        </div>
        <img className="preview__img" src={src} alt={alt ?? ""} />
        <a className="preview__open" href={src} target="_blank" rel="noreferrer">
          在新标签页打开原图
          <AdminIcon name="external" size={13} />
        </a>
      </div>
    </div>,
    host,
  );
}
