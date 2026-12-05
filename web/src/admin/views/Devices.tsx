import { useState } from "react";
import { Link } from "react-router-dom";
import { AdminIcon } from "../icons";
import { useAdminData } from "../data/store";
import { deviceState, sensorSummary } from "../data/selectors";
import { DeviceCard } from "../ui/DeviceCard";
import { EmptyState } from "../ui/EmptyState";
import { ListSkeleton } from "../ui/SkeletonBlocks";
import { Kpi } from "../ui/Kpi";
import { QrSheetModal } from "../components/QrSheetModal";
import { Modal } from "../../shared/components/Modal";
import { Pager } from "../../shared/components/Pager";

/* The search box, the status filter and the page survive a route change, like
   the legacy module-level variables. */
let query = "";
let filter: "all" | "online" | "alarm" | "offline" = "all";
let page = 1;

/* Three cards per row at 1440px, four rows per page. Twenty devices used to be
   one unbroken wall; paging keeps the first screen scannable. */
const PAGE_SIZE = 12;

export function Devices(): JSX.Element {
  const { data, toast, createDevice, hydrated } = useAdminData();
  const [, setVersion] = useState(0);
  const [creating, setCreating] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [location, setLocation] = useState("");

  const now = Date.now();
  const summary = sensorSummary(data, now);
  const counts = {
    all: data.devices.length,
    online: summary.online,
    alarm: summary.alarm,
    offline: summary.offline,
  };

  const q = query.toLowerCase();
  const rows = data.devices.filter((device) => {
    const state = deviceState(device, now);
    if (filter === "alarm" && state !== "alarm") return false;
    if (filter === "online" && state === "offline") return false;
    if (filter === "offline" && state !== "offline") return false;
    if (!q) return true;
    return [device.code, device.name, device.location, device.ip_address]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(q));
  });

  /* Clamp so a filter change never leaves the user on a page that no longer
     exists (20 devices → 1 page). */
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  if (page > pageCount) page = pageCount;
  if (page < 1) page = 1;
  const pageRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const rerender = (): void => setVersion((version) => version + 1);

  const submitCreate = async (): Promise<void> => {
    const trimmed = code.trim().toUpperCase();
    if (!trimmed) return;
    if (data.devices.some((device) => device.code === trimmed)) {
      toast("设备编号已存在", "error");
      return;
    }
    try {
      await createDevice({ code: trimmed, name: name.trim(), location: location.trim() });
      setCreating(false);
      setCode("");
      setName("");
      setLocation("");
      toast("设备档案已创建");
    } catch (error) {
      toast((error as Error).message, "error");
    }
  };

  return (
    <>
      <div className="page-head">
        <div className="page-head__main">
          <h1>花盆设备</h1>
          <p>ESP32-S3 花盆端每 10 秒上报一次土壤湿度、土壤温度与光照。这里是设备、读数与阈值的第一入口。</p>
        </div>
        <div className="page-head__actions">
          <button
            className="btn btn--ghost"
            type="button"
            id="dev-refresh"
            onClick={() => {
              rerender();
              toast("设备读数已刷新");
            }}
          >
            <AdminIcon name="refresh" size={15} />
            刷新读数
          </button>
          <Link className="btn btn--ghost" to="/devices/flash">
            <AdminIcon name="cpu" size={15} />
            烧录固件
          </Link>
          <button
            className="btn btn--ghost"
            type="button"
            id="dev-qr-sheet"
            onClick={() => setSheetOpen(true)}
          >
            <AdminIcon name="receipt" size={15} />
            二维码贴纸
          </button>
          <button className="btn" type="button" id="dev-new" onClick={() => setCreating(true)}>
            <AdminIcon name="plus" size={15} />
            接入设备
          </button>
        </div>
      </div>

      <div className="kpis" style={{ marginTop: "16px" }}>
        <Kpi label="设备总数" value={String(summary.total)} meta="台" icon="cpu" tone="rose" count={summary.total} />
        <Kpi label="在线" value={String(summary.online)} meta="60 秒内有上报" icon="wifi" tone="ok" count={summary.online} />
        <Kpi
          label="离线"
          value={String(summary.offline)}
          meta="超过 60 秒无上报"
          icon="wifiOff"
          tone={summary.offline ? "pink" : ""}
          count={summary.offline}
        />
        <Kpi
          label="读数异常"
          value={String(summary.alarm)}
          meta="在线且读数越界"
          icon="alert"
          tone={summary.alarm ? "coral" : ""}
          count={summary.alarm}
        />
      </div>

      <section className="card" aria-labelledby="dev-list-title">
        <div className="card__head">
          <div>
            <h2 id="dev-list-title">设备列表</h2>
            <p>
              {hydrated
                ? filter === "all" && !query
                  ? `${rows.length} 台设备，按最近上报排序`
                  : `筛选出 ${rows.length} 台，共 ${counts.all} 台`
                : "正在读取设备…"}
            </p>
          </div>
        </div>
        <div className="toolbar">
          <div className="search">
            <AdminIcon name="search" />
            <input
              className="input"
              id="dev-search"
              type="search"
              placeholder="搜索设备编号、名称或位置"
              value={query}
              aria-label="搜索设备"
              onChange={(event) => {
                query = event.target.value.trim();
                page = 1;
                rerender();
              }}
            />
          </div>
          <div className="chips" id="dev-chips" role="group" aria-label="按状态筛选">
            {(
              [
                ["all", "全部", counts.all],
                ["online", "在线", counts.online],
                ["alarm", "读数异常", counts.alarm],
                ["offline", "离线", counts.offline],
              ] as const
            ).map(([key, label, count]) => (
              <button
                key={key}
                className={`chip${filter === key ? " is-active" : ""}`}
                type="button"
                data-filter={key}
                aria-pressed={filter === key}
                onClick={() => {
                  filter = key;
                  page = 1;
                  rerender();
                }}
              >
                {label}
                <span className="chip__count">{hydrated ? count : "–"}</span>
              </button>
            ))}
          </div>
          <span className="toolbar__count">
            {hydrated ? `${rows.length} / ${counts.all} 台` : "– / – 台"}
          </span>
        </div>
        <div className="card__body" id="device-list">
          {rows.length ? (
            <div className="device-grid">
              {pageRows.map((device) => (
                <DeviceCard key={device.code} device={device} now={now} />
              ))}
            </div>
          ) : !hydrated ? (
            <ListSkeleton rows={4} />
          ) : (
            <EmptyState icon="cpu" title="没有匹配的设备">
              换一个关键词，或把筛选切回「全部」。新硬件接入后会出现在这里。
            </EmptyState>
          )}
        </div>
        {rows.length ? (
          <Pager
            total={rows.length}
            page={page}
            size={PAGE_SIZE}
            onPage={(next) => {
              page = next;
              rerender();
              document.getElementById("device-list")?.scrollIntoView({ behavior: "smooth", block: "start" });
            }}
          />
        ) : null}
      </section>

      <Modal
        open={creating}
        title="接入新设备"
        subtitle="设备第一次上报时会自动登记；也可以先在这里建好档案。"
        onClose={() => setCreating(false)}
        footer={
          <>
            <button className="btn btn--ghost" type="button" onClick={() => setCreating(false)}>
              取消
            </button>
            <button className="btn" type="button" onClick={() => void submitCreate()}>
              创建档案
            </button>
          </>
        }
      >
        <form id="dev-form" style={{ display: "grid", gap: "12px" }} onSubmit={(event) => event.preventDefault()}>
          <div className="field">
            <label htmlFor="dev-code">设备编号</label>
            <input
              className="input"
              id="dev-code"
              name="code"
              required
              pattern="[A-Za-z0-9\\-_.]+"
              placeholder="FG-ESP32-007"
              autoComplete="off"
              value={code}
              onChange={(event) => setCode(event.target.value)}
            />
            <div className="field__hint">与固件 <code>wifi_config.h</code> 里的 DEVICE_CODE 一致。</div>
          </div>
          <div className="form-row">
            <div className="field">
              <label htmlFor="dev-name">显示名称</label>
              <input
                className="input"
                id="dev-name"
                name="name"
                placeholder="客厅 · 绿萝"
                required
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="dev-loc">摆放位置</label>
              <input
                className="input"
                id="dev-loc"
                name="location"
                placeholder="客厅南窗"
                value={location}
                onChange={(event) => setLocation(event.target.value)}
              />
            </div>
          </div>
          <div className="note" style={{ marginTop: 0 }}>
            <AdminIcon name="info" size={15} />
            <span>新设备默认阈值：湿度 35–70%、土温 12–30℃、光照 500–30000 lx，可在详情页修改。</span>
          </div>
        </form>
      </Modal>

      <QrSheetModal open={sheetOpen} onClose={() => setSheetOpen(false)} />
    </>
  );
}
