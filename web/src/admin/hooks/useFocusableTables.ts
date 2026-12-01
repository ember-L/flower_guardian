import { useEffect } from "react";
import type { RefObject } from "react";

/**
 * Wide tables scroll sideways on phones. A scroll container must be keyboard
 * reachable, so overflowing wrappers become labelled, focusable regions.
 * Ported from `focusableTables()` in the legacy `app.js`.
 *
 * Data arrives after the first paint, so the check has to run again whenever
 * rows land in the view — a one-shot pass at mount left late-rendered tables
 * (config/yolo, logs/email) as unreachable scroll regions.
 */
export function useFocusableTables(ref: RefObject<HTMLElement>): void {
  useEffect(() => {
    const root = ref.current;
    if (!root) return;

    /** A card title if the table sits in a titled section, else the page title. */
    const labelFor = (wrap: HTMLElement): string =>
      wrap.closest("section")?.querySelector("h2, h3")?.textContent?.trim() ||
      root.querySelector("h1")?.textContent?.trim() ||
      "数据表格";

    const apply = (): void => {
      const wraps = Array.from(root.querySelectorAll<HTMLElement>(".table-wrap"));

      // Several tables can share one page title, so number the duplicates.
      const totals = new Map<string, number>();
      for (const wrap of wraps) {
        const base = labelFor(wrap);
        totals.set(base, (totals.get(base) ?? 0) + 1);
      }
      const seen = new Map<string, number>();

      for (const wrap of wraps) {
        const overflows = wrap.scrollWidth > wrap.clientWidth + 1;
        if (!overflows) {
          if (wrap.dataset.a11y !== "1") continue;
          delete wrap.dataset.a11y;
          wrap.removeAttribute("tabindex");
          wrap.removeAttribute("role");
          wrap.removeAttribute("aria-label");
          continue;
        }
        if (wrap.dataset.a11y === "1") continue;

        const base = labelFor(wrap);
        const index = (seen.get(base) ?? 0) + 1;
        seen.set(base, index);
        const name = (totals.get(base) ?? 0) > 1 ? `${base}（第 ${index} 个表格）` : base;

        wrap.dataset.a11y = "1";
        wrap.tabIndex = 0;
        wrap.setAttribute("role", "region");
        wrap.setAttribute("aria-label", `${name}，可横向滚动查看`);
      }
    };

    let frame = 0;
    const schedule = (): void => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        apply();
      });
    };

    apply();

    const resizeObserver =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    resizeObserver?.observe(root);

    // Rows mounting or swapping text can change scrollWidth without resizing
    // the wrapper itself, so watch the subtree as well.
    const mutations =
      typeof MutationObserver === "undefined" ? null : new MutationObserver(schedule);
    mutations?.observe(root, { childList: true, subtree: true, characterData: true });

    window.addEventListener("resize", schedule);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      resizeObserver?.disconnect();
      mutations?.disconnect();
      window.removeEventListener("resize", schedule);
    };
  }, [ref]);
}
