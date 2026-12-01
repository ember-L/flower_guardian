import { Link } from "react-router-dom";
import { AdminIcon } from "../icons";
import { routeTitle } from "../routes";
import type { RouteKey } from "../routes";
import { useAdminData } from "../data/store";
import { relative } from "../data/util";

type TopbarProps = {
  activeName: RouteKey | "login";
  open: boolean;
  onToggle: () => void;
  onRefresh: () => void;
  triggerRef: React.RefObject<HTMLButtonElement>;
};

/** Page chrome: menu button, breadcrumb, data-source pill and refresh button. */
export function Topbar({ activeName, open, onToggle, onRefresh, triggerRef }: TopbarProps): JSX.Element {
  const { syncing, lastSync, hydrated } = useAdminData();

  /* The pill used to be a permanent green "实时接口", which claimed a healthy
     feed while the very first request was still in flight — or after it failed.
     It now reports the state it actually has: first load, syncing, last sync
     time, or a stale feed. */
  const state = syncing
    ? { cls: "is-syncing", label: hydrated ? "同步中" : "连接中" }
    : !hydrated
      ? { cls: "is-syncing", label: "连接中" }
      : { cls: "", label: lastSync ? `已同步 · ${relative(lastSync)}` : "实时接口" };

  return (
    <header className="topbar">
      <button
        className="icon-btn topbar__menu"
        id="menu-toggle"
        type="button"
        aria-label="打开导航"
        aria-expanded={open}
        aria-controls="sidebar"
        ref={triggerRef}
        onClick={onToggle}
      >
        <AdminIcon name="menu" />
      </button>
      <div className="crumb" id="crumb">
        <Link to="/overview">运营后台</Link>
        <span>/</span>
        <b>{routeTitle(activeName)}</b>
      </div>
      <div className="topbar__actions">
        <span className={`source-pill${state.cls ? ` ${state.cls}` : ""}`} id="source-pill" title={`数据源：实时接口 · ${state.label}`}>
          <span className="source-dot is-live" />
          {state.label}
        </span>
        <button
          className="icon-btn"
          id="refresh"
          type="button"
          aria-label="刷新当前页面"
          title="刷新当前页面"
          onClick={onRefresh}
        >
          <AdminIcon name="refresh" />
        </button>
      </div>
    </header>
  );
}
