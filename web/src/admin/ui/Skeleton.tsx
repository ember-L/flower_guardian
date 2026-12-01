import type { CSSProperties } from "react";
import { AdminIcon } from "../icons";

type SkeletonProps = {
  /** Rendered width, e.g. `"62%"` or `"120px"`. */
  width?: string;
  height?: number | string;
  /** Border radius override; defaults to a 6px pill. */
  radius?: string;
  cls?: string;
  style?: CSSProperties;
};

/**
 * One grey bar standing in for content that has not arrived yet.
 *
 * Deliberately not a spinner: the console loads all of its data in one batch,
 * so a per-element placeholder says *what* is still missing and keeps the
 * layout at its final size, with no shift when the numbers land.
 */
export function Skeleton({ width = "100%", height = 12, radius, cls, style }: SkeletonProps): JSX.Element {
  return (
    <span
      className={`skeleton${cls ? ` ${cls}` : ""}`}
      style={{ width, height, borderRadius: radius, ...style }}
      aria-hidden="true"
    />
  );
}

type KpiSkeletonProps = {
  label: string;
  icon: string;
  /** Footnote text, which does not depend on the data. */
  meta: string;
};

/**
 * Stand-in for a KPI card before the first sync settles. The label and the
 * footnote are real text; only the number and the sparkline are placeholders.
 * `aria-busy` plus an `sr-only` suffix tell a screen reader that the number is
 * still on its way, instead of leaving an unexplained gap.
 */
export function KpiSkeleton({ label, icon, meta }: KpiSkeletonProps): JSX.Element {
  return (
    <div className="kpi kpi--loading" aria-busy="true">
      <div className="kpi__top">
        <span className="kpi__label">{label}</span>
        <span className="kpi__icon">
          <AdminIcon name={icon} size={15} />
        </span>
      </div>
      <div className="kpi__value">
        <Skeleton width="58%" height={26} radius="8px" />
      </div>
      <span className="kpi__spark">
        <Skeleton width="100%" height={20} radius="6px" />
      </span>
      <div className="kpi__meta">
        {meta}
        <span className="sr-only">，数据加载中</span>
      </div>
    </div>
  );
}
