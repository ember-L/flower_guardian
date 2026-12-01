import { Skeleton } from "./Skeleton";

/**
 * Placeholder for a chart card before its data arrives. Bars are decorative
 * (`aria-hidden`) — the card's heading and description already name the chart,
 * and the surrounding region is marked busy by the caller.
 */
export function ChartSkeleton({ height = 180, bars = 12 }: { height?: number; bars?: number }): JSX.Element {
  const heights = [38, 62, 45, 78, 54, 88, 66, 72, 50, 82, 60, 70];
  return (
    <div className="chart-skeleton" style={{ ["--chart-skeleton-height" as string]: `${height}px` }} aria-hidden="true">
      <div className="chart-skeleton__bars">
        {Array.from({ length: bars }, (_, index) => (
          <Skeleton key={index} height={`${heights[index % heights.length]}%`} radius="5px" />
        ))}
      </div>
    </div>
  );
}

/** Placeholder rows for a table body or a card list while the first sync runs. */
export function ListSkeleton({ rows = 5, leading = true }: { rows?: number; leading?: boolean }): JSX.Element {
  return (
    <div className="list-skeleton" aria-hidden="true">
      {Array.from({ length: rows }, (_, index) => (
        <div className="list-skeleton__row" key={index}>
          {leading ? <Skeleton width="26px" height={26} radius="8px" /> : null}
          <Skeleton width={`${64 - (index % 4) * 9}%`} height={11} />
          <Skeleton width="54px" height={11} style={{ marginLeft: "auto" }} />
        </div>
      ))}
    </div>
  );
}
