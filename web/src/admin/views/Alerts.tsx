import { useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";
import { AdminIcon } from "../icons";
import { useAdminData } from "../data/store";
import { pendingAlerts } from "../data/selectors";
import { Badge } from "../ui/Badge";
import { EmptyState } from "../ui/EmptyState";
import { ListSkeleton } from "../ui/SkeletonBlocks";
import { Kpi } from "../ui/Kpi";
import { dateTime, num, relative } from "../data/util";
import type { Alert } from "../data/types";
import { Modal } from "../../shared/components/Modal";

/* The filter survives a route change, like the legacy module variable. */
let filter: "open" | "ack" | "resolved" | "all" = "open";

const METRIC_LABEL: Record<string, string> = {
  soil_moisture: "土壤湿度",
  soil_temp: "土壤温度",
  air_temp: "空气温度",
  air_humidity: "空气湿度",
  light_lux: "光照",
  online: "设备连接",
};

function metricValue(alert: Alert, value: number | null = alert.value): string {
  if (value == null) return "—";
  if (alert.metric === "soil_moisture" || alert.metric === "air_humidity") return `${Number(value).toFixed(1)}%`;
  if (alert.metric === "soil_temp" || alert.metric === "air_temp") return `${Number(value).toFixed(1)}℃`;
  if (alert.metric === "light_lux") return `${num(value)} lx`;
  return String(value);
}

export function Alerts(): JSX.Element {
  const { data, toast, sendAlert, acknowledgeAlert, hydrated } = useAdminData();
  const [, setVersion] = useState(0);
  const [pending, setPending] = useState<number[]>([]);
  const [composing, setComposing] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");

  const closeCompose = () => {
    if (!sending) setComposing(false);
  };

  const submitAlert = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (sending) return;
    const target = event.currentTarget;
    const form = new FormData(target);
    const device_code = String(form.get("device_code")).trim();
    const title = String(form.get("title")).trim();
    const message = String(form.get("message")).trim();
    if (!device_code || !title || !message) {
      setSendError("请输入设备编号、标题和通知内容。");
      return;
    }
    setSending(true);
    setSendError("");
    try {
      await sendAlert({ device_code, title, message, level: form.get("level") === "danger" ? "danger" : "warn" });
      filter = "open";
      target.reset();
      setComposing(false);
    } catch (error) {
      setSendError((error as Error).message);
    } finally {
      setSending(false);
    }
  };

  const all = data.alerts;
  const open = pendingAlerts(data);
  const acknowledged = all.filter((a) => a.acknowledged && !a.resolved_at);
  const resolved = all.filter((a) => a.resolved_at);
  const now = Date.now();
  const today = all.filter((a) => now - new Date(a.at).getTime() < 86400000);
  const danger = open.filter((a) => a.level === "danger");

  const rows = { open, ack: acknowledged, resolved, all }[filter];

  return (
    <>
      <div className="page-head">
        <div className="page-head__main">
          <h1>告警记录</h1>
          <p>查看最近 100 条设备告警，包含自动预警和管理员发送的警告。</p>
        </div>
        <div className="page-head__actions">
          <Link className="btn btn--ghost" to="/devices">
            <AdminIcon name="cpu" size={15} />
            设备列表
          </Link>
          <button
            className="btn"
            type="button"
            onClick={() => { setSendError(""); setComposing(true); }}
          >
            <AdminIcon name="bell" size={15} />
            发送警告通知
          </button>
        </div>
      </div>

      <div className="kpis">
        <Kpi label="待处理" value={num(open.length)} meta="需要人工确认" icon="bell" tone={open.length ? "coral" : ""} />
        <Kpi label="最近新增" value={num(today.length)} meta="过去 24 小时" icon="clock" tone="mint" />
        <Kpi label="高优先级" value={num(danger.length)} meta="待处理" icon="alert" tone={danger.length ? "pink" : ""} />
        <Kpi label="已结束" value={num(resolved.length)} meta="已恢复或规则变更" icon="check" tone="mint" />
      </div>

      <section className="card">
        <div className="toolbar">
          <div className="chips" role="group" aria-label="按告警状态筛选">
            {(
              [
                ["open", "待处理", open.length],
                ["ack", "已确认", acknowledged.length],
                ["resolved", "已结束", resolved.length],
                ["all", "全部", all.length],
              ] as const
            ).map(([key, label, count]) => (
              <button
                key={key}
                className={`chip${filter === key ? " is-active" : ""}`}
                type="button"
                data-afilter={key}
                aria-pressed={filter === key}
                onClick={() => {
                  filter = key;
                  setVersion((version) => version + 1);
                }}
              >
                {label}
                <span className="chip__count">{hydrated ? count : "–"}</span>
              </button>
            ))}
          </div>
          <span style={{ marginLeft: "auto", color: "var(--muted-2)", fontSize: "11.5px" }}>
            在设备详情页调整阈值和持续时长
          </span>
        </div>
        <div className="card__body card__body--flush" id="alert-body">
          {rows.length ? (
            <div className="table-wrap">
              <table className="table" style={{ minWidth: "820px" }}>
                <thead>
                  <tr>
                    <th>触发时间</th>
                    <th>设备</th>
                    <th>告警内容</th>
                    <th className="num">读数</th>
                    <th className="num">阈值</th>
                    <th>级别</th>
                    <th>状态</th>
                    <th>
                      <span className="sr-only">操作</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((alert) => {
                    const device = data.devices.find((d) => d.code === alert.device_code);
                    return (
                      <tr key={alert.id}>
                        <td className="nowrap">
                          <span className="mono">{dateTime(alert.at)}</span>
                          <div className="field__hint">{relative(alert.at, now)}</div>
                          {alert.started_at && alert.started_at !== alert.at ? (
                            <div className="field__hint">开始于 {dateTime(alert.started_at)}</div>
                          ) : null}
                        </td>
                        <td>
                          <Link className="link" to={`/devices/${encodeURIComponent(alert.device_code)}`}>
                            {device?.name || alert.device_code}
                          </Link>
                          <div className="field__hint">{alert.device_code}</div>
                        </td>
                        <td>
                          {alert.label || METRIC_LABEL[alert.metric] || alert.metric}
                          {alert.metric === "manual" ? <Badge tone="info">管理员发送</Badge> : null}
                          {alert.hint ? (
                            <div className="field__hint" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxWidth: "32ch" }}>{alert.hint}</div>
                          ) : null}
                        </td>
                        <td className="num strong">{metricValue(alert)}</td>
                        <td className="num">
                          {alert.metric === "online" && alert.threshold != null
                            ? `${num(alert.threshold)} 秒`
                            : metricValue(alert, alert.threshold)}
                        </td>
                        <td>
                          <Badge tone={alert.level === "danger" ? "danger" : "warn"}>
                            {alert.level === "danger" ? "高" : "中"}
                          </Badge>
                        </td>
                        <td>
                          {alert.resolved_at ? (
                            <>
                              <Badge tone="ok">已结束</Badge>
                              <div className="field__hint">{dateTime(alert.resolved_at)}</div>
                            </>
                          ) : alert.acknowledged ? (
                            <Badge tone="ok">已确认</Badge>
                          ) : (
                            <Badge tone="warn">待处理</Badge>
                          )}
                        </td>
                        <td className="nowrap">
                          {alert.acknowledged || alert.resolved_at ? null : (
                            <button
                              className="btn btn--ghost btn--sm"
                              type="button"
                              data-ack={alert.id}
                              disabled={pending.includes(alert.id)}
                              onClick={async () => {
                                setPending((ids) => [...ids, alert.id]);
                                try {
                                  await acknowledgeAlert(alert.id);
                                } catch (error) {
                                  toast((error as Error).message, "error");
                                } finally {
                                  setPending((ids) => ids.filter((id) => id !== alert.id));
                                }
                              }}
                            >
                              <AdminIcon name="check" size={13} />
                              确认
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : !hydrated ? (
            <ListSkeleton rows={6} leading={false} />
          ) : (
            <EmptyState icon="check" title={filter === "open" ? "没有待处理告警" : "没有匹配的记录"} size={30}>
              {filter === "open" ? "暂无需要人工确认的活动预警。" : "切换筛选条件再试。"}
            </EmptyState>
          )}
        </div>
      </section>

      <Modal
        open={composing}
        title="发送警告通知"
        subtitle="通知将保存到告警记录，并在已打开 Web 后台的管理员页面内弹出。"
        onClose={closeCompose}
        footer={(
          <>
            <button className="btn btn--ghost" type="button" onClick={closeCompose} disabled={sending}>取消</button>
            <button className="btn" type="submit" form="manual-alert-form" disabled={sending}>
              {sending ? "发送中…" : "发送通知"}
            </button>
          </>
        )}
      >
        <form id="manual-alert-form" style={{ display: "grid", gap: "12px" }} onSubmit={(event) => void submitAlert(event)}>
          <div className="field">
            <label htmlFor="manual-alert-device">设备编号</label>
            <input className="input" id="manual-alert-device" name="device_code" list="manual-alert-devices" maxLength={64} required />
            <datalist id="manual-alert-devices">
              {data.devices.map((device) => <option key={device.code} value={device.code} label={device.name || device.code} />)}
            </datalist>
          </div>
          <div className="field">
            <label htmlFor="manual-alert-level">级别</label>
            <select className="select" id="manual-alert-level" name="level" defaultValue="warn">
              <option value="warn">中</option>
              <option value="danger">高</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="manual-alert-title">标题</label>
            <input className="input" id="manual-alert-title" name="title" maxLength={40} required />
          </div>
          <div className="field">
            <label htmlFor="manual-alert-message">通知内容</label>
            <textarea className="input" id="manual-alert-message" name="message" maxLength={255} rows={4} required
              style={{ height: "auto", paddingBlock: "8px", resize: "vertical" }} />
          </div>
          {sendError ? <div role="alert" style={{ color: "var(--danger)" }}>{sendError}</div> : null}
        </form>
      </Modal>
    </>
  );
}
