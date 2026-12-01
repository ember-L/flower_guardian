import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { AdminIcon } from "../icons";
import { COLLAPSIBLE_NAV_GROUPS, SIDEBAR_NAV, ROUTES, pathForRoute } from "../routes";
import type { RouteKey } from "../routes";
import { useAdminData } from "../data/store";
import { pendingAlerts } from "../data/selectors";
import { useDevicesOverview } from "../hooks/useDevicesOverview";

type SidebarProps = {
  activeName: RouteKey | "login";
  sidebarRef: React.RefObject<HTMLElement>;
  onConnect: () => void;
  onExit: () => void;
};

type NavItem = (typeof SIDEBAR_NAV)[number];

/** Remembers whether the collapsible group was left open, across reloads. */
const SYSTEM_NAV_KEY = "fg_admin_nav_system_open";

/**
 * Sidebar with the brand block, the grouped navigation and the footer.
 * Markup and copy are ported from `renderSidebar()` in the legacy `app.js`.
 * The devices entry carries a red dot badge fed by the 30s overview poll
 * (unacknowledged alerts); log/config groups expand into per-page entries.
 *
 * 18 entries need 922px of column but a 1440x900 screen only gives 677px, so
 * the 系统 group (6 config pages + YOLO + API docs) is a disclosure row: it
 * opens by itself on a config route and remembers the last choice. Whatever
 * still overflows keeps a visible scrollbar and a bottom fade, so the column
 * never looks like it simply ends.
 */
export function Sidebar({ activeName, sidebarRef, onConnect, onExit }: SidebarProps): JSX.Element {
  const { data, admin, signedIn, syncing, hydrated } = useAdminData();
  const location = useLocation();
  const overview = useDevicesOverview(signedIn);
  const alertsBadge = pendingAlerts(data).length;
  const navRef = useRef<HTMLElement | null>(null);

  const name = admin.username || "管理员";
  const pathname = location.pathname.replace(/\/+$/, "") || "/";

  const pathForItem = (item: NavItem): string =>
    item.kind === "config" ? `/config/${item.group}` : pathForRoute(item.key);

  const isActive = (item: NavItem): boolean => {
    if (item.kind === "config") return pathname === `/config/${item.group}`;
    if (item.key === "devices" && activeName === "deviceDetail") return true;
    if (item.key === "configGroup") {
      // config/:group pages highlight their own menu entry
      return pathname === pathForRoute("configGroup") ? false : pathname === pathForItem(item);
    }
    return activeName === item.key;
  };

  /* Group entries by meta group label, preserving the declared order. */
  const groups: { label: string; items: NavItem[] }[] = [];
  SIDEBAR_NAV.forEach((item) => {
    const label =
      item.kind === "route" ? ROUTES[item.key].group : ROUTES.configGroup.group;
    let group = groups.find((entry) => entry.label === label);
    if (!group) {
      group = { label, items: [] };
      groups.push(group);
    }
    group.items.push(item);
  });

  const systemGroup = groups.find((group) => COLLAPSIBLE_NAV_GROUPS.has(group.label)) ?? null;
  const pinnedGroups = groups.filter((group) => !COLLAPSIBLE_NAV_GROUPS.has(group.label));
  const systemActive = Boolean(systemGroup?.items.some((item) => isActive(item)));

  const [systemOpen, setSystemOpen] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    try {
      return window.localStorage.getItem(SYSTEM_NAV_KEY) === "1";
    } catch {
      return false;
    }
  });

  /* A config route opens the group even if it was left collapsed. */
  useEffect(() => {
    if (systemActive) setSystemOpen(true);
  }, [systemActive]);

  const toggleSystem = (): void => {
    setSystemOpen((open) => {
      const next = !open;
      try {
        window.localStorage.setItem(SYSTEM_NAV_KEY, next ? "1" : "0");
      } catch {
        /* private mode: the disclosure simply does not persist */
      }
      return next;
    });
  };

  /* Overflow affordance: only fade the tail while there is more to scroll. */
  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const sync = (): void => {
      const scrollable = nav.scrollHeight - nav.clientHeight > 2;
      nav.classList.toggle("is-scrollable", scrollable);
      nav.classList.toggle(
        "is-at-end",
        scrollable && nav.scrollTop + nav.clientHeight >= nav.scrollHeight - 2,
      );
    };
    sync();
    nav.addEventListener("scroll", sync, { passive: true });
    const observer = new ResizeObserver(sync);
    observer.observe(nav);
    window.addEventListener("resize", sync);
    return () => {
      nav.removeEventListener("scroll", sync);
      observer.disconnect();
      window.removeEventListener("resize", sync);
    };
  }, [systemOpen]);

  /*
   * Keep the active entry on screen. Deep links such as /docs/api sit at the
   * very bottom of the column: once the 系统 group expands, the active row can
   * still land below the fold, which makes the highlighted entry invisible.
   */
  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    let frame = 0;
    /* Two frames: the first paint still has the previous group's height. */
    frame = window.requestAnimationFrame(() => {
      frame = window.requestAnimationFrame(() => {
        if (nav.scrollHeight - nav.clientHeight < 3) return;
        const active = nav.querySelector<HTMLElement>(".nav-item.is-active");
        if (!active) return;
        const navRect = nav.getBoundingClientRect();
        const itemRect = active.getBoundingClientRect();
        const visible = itemRect.top >= navRect.top - 1 && itemRect.bottom <= navRect.bottom + 1;
        if (visible) return;
        /* Scroll the shortest distance that clears the edge… */
        const edge = 32;
        const delta =
          itemRect.bottom > navRect.bottom
            ? itemRect.bottom - navRect.bottom + edge
            : itemRect.top - navRect.top - edge;
        const target = Math.max(0, nav.scrollTop + delta);
        /* …then land on a row boundary, so no entry is left sliced under the
           bottom fade. Rows are measured in the nav's own scroll coordinates
           because the nav is not their offset parent. */
        const rows = [...nav.querySelectorAll<HTMLElement>(".nav-group__label, .nav-item")];
        const tops = rows.map((row) => row.getBoundingClientRect().top - navRect.top + nav.scrollTop);
        const snapped = tops.find((top) => top >= target - 1) ?? target;
        const shift = snapped - nav.scrollTop;
        const keepsActive = itemRect.top - navRect.top - shift >= 0 && itemRect.bottom - navRect.top - shift <= navRect.height;
        nav.scrollTo({ top: Math.max(0, keepsActive ? snapped : target), behavior: "auto" });
      });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [systemOpen, pathname]);

  const renderItem = (item: NavItem): JSX.Element => {
    const path = pathForItem(item);
    const active = isActive(item);
    const label = item.kind === "config" ? item.label : ROUTES[item.key].title;
    const iconName = item.kind === "config" ? item.iconName : ROUTES[item.key].iconName;
    const key = item.kind === "config" ? `config:${item.group}` : item.key;

    /* Two counters, one treatment. "花盆设备" counts devices that stopped
       reporting (30s overview poll), "告警记录" counts unacknowledged alerts
       (loaded rows). Both render as the same pill in the same slot, so the
       column has one alignment rule instead of a pill plus a floating dot. */
    const count =
      item.kind === "config"
        ? 0
        : item.key === "devices"
          ? overview.offline
          : item.key === "alerts"
            ? /* The polled total is server-authoritative (it counts every open
                 alert); the loaded rows are only a 100-row page, so they are
                 the fallback while the overview request is still in flight. */
              overview.unacknowledged_alerts || alertsBadge
            : 0;
    const countLabel =
      item.kind === "route" && item.key === "devices"
        ? `${count} 台设备离线`
        : `${count} 条未确认告警`;

    return (
      <Link
        key={key}
        className={`nav-item${active ? " is-active" : ""}`}
        to={path}
        aria-current={active ? "page" : undefined}
        title={count ? countLabel : undefined}
      >
        <AdminIcon name={iconName} size={17} />
        <span>{label}</span>
        {count ? (
          <span className="nav-item__badge">
            <span aria-hidden="true">{count > 99 ? "99+" : count}</span>
            <span className="sr-only">{countLabel}</span>
          </span>
        ) : null}
      </Link>
    );
  };

  return (
    <aside className="sidebar" id="sidebar" ref={sidebarRef}>
      <Link className="sidebar__brand" to="/overview">
        <img src="/assets/logo.png" alt="" width="34" height="34" decoding="async" />
        <span>
          <b>护花使者</b>
          <small>OPERATIONS</small>
        </span>
      </Link>

      <nav className="sidebar__nav" id="sidebar-nav" aria-label="后台导航" ref={navRef}>
        {pinnedGroups.map((group) => (
          <div className="nav-group" key={group.label}>
            <div className="nav-group__label">{group.label}</div>
            {group.items.map(renderItem)}
          </div>
        ))}

        {systemGroup ? (
          <div className="nav-group nav-group--collapsible" key={systemGroup.label}>
            <button
              type="button"
              className="nav-group__label nav-group__label--toggle"
              aria-expanded={systemOpen}
              aria-controls="nav-group-system"
              onClick={toggleSystem}
            >
              <span>{systemGroup.label}</span>
              <span className="nav-group__meta">
                <span className="nav-group__count">{systemGroup.items.length}</span>
                <AdminIcon name="chevronDown" size={14} cls="nav-group__chevron" />
              </span>
            </button>
            <div className="nav-group__items" id="nav-group-system" hidden={!systemOpen}>
              {systemGroup.items.map(renderItem)}
            </div>
          </div>
        ) : null}
      </nav>

      <div className="sidebar__foot" id="sidebar-foot">
        <div className="source-line">
          <span className={`source-dot${syncing ? "" : " is-live"}`} />
          <span>数据源</span>
          <b>{syncing ? "同步中…" : hydrated ? "实时接口" : "连接中…"}</b>
        </div>
        <div className="sidebar__user">
          <span className="avatar">{String(name).slice(0, 1).toUpperCase()}</span>
          <span>
            <b>{name}</b>
            <small>管理员</small>
          </span>
          <button
            className="icon-btn"
            type="button"
            id="foot-data"
            aria-label="刷新接口数据"
            title="刷新接口数据"
            onClick={onConnect}
          >
            <AdminIcon name="refresh" size={16} />
          </button>
          <button
            className="icon-btn icon-btn--danger"
            type="button"
            id="foot-exit"
            aria-label="退出登录"
            title="退出登录"
            onClick={onExit}
          >
            <AdminIcon name="logout" size={16} />
          </button>
        </div>
        <div className="sidebar__foot-actions">
          <a className="btn btn--ghost btn--sm" href="../index.html">
            <AdminIcon name="external" size={13} />
            查看官网
          </a>
        </div>
      </div>
    </aside>
  );
}
