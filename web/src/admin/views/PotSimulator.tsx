/* 花盆模拟器：把后台里的花盆变成"会自己上报的假花盆"。
 *
 * 真机固件每 10 秒 POST 一次 /api/devices/<code>/readings；这个页面用同一
 * 条公开接口发同样的报文，唯一区别是数据由 simulator/model 算出来。
 * 所以它不是一个假仪表盘 —— 写入的是真库，App 首页、告警记录、统计页都会
 * 立刻看到这些读数，用来做演示、压测和告警联调。
 */

import { useEffect, useMemo, useState } from "react";
import { AdminIcon } from "../icons";
import { Badge } from "../ui/Badge";
import { EmptyState } from "../ui/EmptyState";
import { Sparkline } from "../charts/Sparkline";
import { useAdminData } from "../data/store";
import { deviceState } from "../data/selectors";
import { usePotSimulator } from "../hooks/usePotSimulator";
import {
  DEFAULT_SETTINGS,
  EMPTY_DRAFT,
  INTERVAL_OPTIONS,
  READING_FIELDS,
  SCENARIOS,
  SPEED_OPTIONS,
  draftFromReading,
  parseDraft,
  type ReadingDraft,
  type SimReading,
  type SimScenario,
  type SimSettings,
} from "../simulator/model";
import type { Device, Reading, Thresholds } from "../data/types";

const fmt = (value: number | null | undefined, digits: number, unit: string): string =>
  value == null ? "—" : value.toFixed(digits) + unit;

const timeOf = (ms: number): string =>
  new Date(ms).toLocaleTimeString("zh-CN", { hour12: false });

const stateTone = (state: "online" | "alarm" | "offline"): string =>
  state === "online" ? "ok" : state === "alarm" ? "danger" : "plain";

const stateLabel = (state: "online" | "alarm" | "offline"): string =>
  state === "online" ? "在线" : state === "alarm" ? "告警" : "离线";

/** 把设备最近一条真实读数转成报文字段，作为实时读数的兜底展示。 */
function readingOf(device: Device | null): SimReading | null {
  const list = device?.readings ?? [];
  const latest: Reading | undefined = list[list.length - 1];
  if (!latest) return null;
  return {
    soil_moisture: latest.soil_moisture,
    soil_temp: latest.soil_temp,
    air_temp: latest.air_temp ?? null,
    air_humidity: latest.air_humidity ?? null,
    light_lux: latest.light_lux,
  };
}

/** 读数落在阈值区间的百分比，用来画那根很细的位置条。 */
function gaugeOf(value: number | null | undefined, bounds: [number, number] | null): number | null {
  if (value == null || !bounds) return null;
  const [min, max] = bounds;
  if (!(max > min)) return null;
  return Math.round(Math.max(0, Math.min(1, (value - min) / (max - min))) * 100);
}

export function PotSimulator(): JSX.Element {
  const { data, toast, refresh, hydrated } = useAdminData();
  const [settings, setSettings] = useState<SimSettings>(DEFAULT_SETTINGS);
  const [query, setQuery] = useState("");
  const [focusCode, setFocusCode] = useState<string | null>(null);
  /* 手动报文：五个输入框的原始文本，空串表示该字段上报 null */
  const [draft, setDraft] = useState<ReadingDraft>(EMPTY_DRAFT);
  const [manualError, setManualError] = useState<{ key: keyof SimReading; message: string } | null>(null);
  const [manualBusy, setManualBusy] = useState(false);
  const simulator = usePotSimulator(settings);

  const devices = data.devices;
  const rows = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return devices;
    return devices.filter((device) =>
      [device.code, device.name, device.location]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(keyword)),
    );
  }, [devices, query]);

  /* 默认落在「有历史读数」的花盆上：列表里 20 台库存多数没上报过，
     打开页面就停在空白面板上会让人以为页面坏了。 */
  const focusDevice: Device | null =
    devices.find((device) => device.code === focusCode) ??
    devices.find((device) => readingOf(device) != null) ??
    devices[0] ??
    null;
  const focusRun = focusDevice ? simulator.runs[focusDevice.code] : undefined;
  const liveReading: SimReading | null = focusRun?.reading ?? readingOf(focusDevice);
  const thresholds: Thresholds | undefined = focusDevice?.thresholds;
  const scenario = SCENARIOS.find((item) => item.id === settings.scenario);
  const running = simulator.activeCount > 0;

  const historyValues: (number | null)[] = focusRun
    ? focusRun.history.map((reading) => reading.soil_moisture)
    : (focusDevice?.readings ?? []).map((reading) => reading.soil_moisture);

  const boundsOf = (key: keyof SimReading): [number, number] | null => {
    if (!thresholds) return null;
    if (key === "soil_moisture") return [thresholds.moistureMin, thresholds.moistureMax];
    if (key === "soil_temp") return [thresholds.tempMin, thresholds.tempMax];
    if (key === "air_temp") return [thresholds.airTempMin, thresholds.airTempMax];
    if (key === "air_humidity") return [thresholds.airHumidityMin, thresholds.airHumidityMax];
    return [thresholds.luxMin, thresholds.luxMax];
  };

  /* 换一台花盆就把它当前的读数填进手动表单，免得把上一台的数字发出去。 */
  const focusKey = focusDevice?.code ?? "";
  useEffect(() => {
    const device = devices.find((item) => item.code === focusKey) ?? null;
    setDraft(draftFromReading(device ? readingOf(device) : null));
    setManualError(null);
  }, [focusKey]);

  const loadCurrent = (): void => {
    setDraft(draftFromReading(liveReading));
    setManualError(null);
  };

  const sendManual = async (): Promise<void> => {
    if (!focusDevice) {
      toast("先选一台花盆", "error");
      return;
    }
    const parsed = parseDraft(draft);
    if (!parsed.ok) {
      setManualError({ key: parsed.key, message: parsed.error });
      return;
    }
    setManualError(null);
    setManualBusy(true);
    const ok = await simulator.sendManual(focusDevice, parsed.reading);
    setManualBusy(false);
    if (ok) toast("已手动发送 1 条读数");
    else toast("手动读数发送失败，原因见事件日志", "error");
  };

  const startRows = (): void => {
    if (!rows.length) {
      toast("没有可模拟的花盆，先到「花盆设备」接入一台", "error");
      return;
    }
    simulator.start(rows);
    setFocusCode(rows[0].code);
    toast("已开始模拟 " + rows.length + " 台花盆");
  };

  const pickScenario = (scenarioId: SimScenario): void => {
    setSettings((prev) => ({ ...prev, scenario: scenarioId }));
  };

  return (
    <>
      <div className="page-head sim-head">
        <div className="page-head__main">
          <h1>花盆模拟器</h1>
          <p>用固件同款接口替真实花盆上报读数，写进真实数据库。</p>
        </div>
        <div className="page-head__actions">
          <button
            className="btn btn--ghost"
            type="button"
            onClick={() => {
              void refresh();
              toast("设备档案已刷新");
            }}
          >
            <AdminIcon name="refresh" size={15} />
            刷新档案
          </button>
          <button
            className="btn btn--ghost"
            type="button"
            disabled={!running}
            onClick={() => {
              simulator.stopAll();
              toast("已暂停全部模拟");
            }}
          >
            <AdminIcon name="close" size={15} />
            全部暂停
          </button>
          <button className="btn" type="button" onClick={startRows}>
            <AdminIcon name="power" size={15} />
            开始模拟（{rows.length} 台）
          </button>
        </div>
      </div>

      <section className="sim-stats" aria-label="模拟状态">
        <div className="sim-stat">
          <span className="sim-stat__label">
            <i className={"sim-dot" + (running ? "" : " is-idle")} />
            正在模拟
          </span>
          <b className="sim-stat__value">
            {simulator.activeCount}
            <small>台</small>
          </b>
        </div>
        <div className="sim-stat">
          <span className="sim-stat__label">已上报</span>
          <b className="sim-stat__value">
            {simulator.totalSent}
            <small>条</small>
          </b>
        </div>
        <div className={"sim-stat" + (simulator.totalFailed ? " is-danger" : "")}>
          <span className="sim-stat__label">上报失败</span>
          <b className="sim-stat__value">
            {simulator.totalFailed}
            <small>次</small>
          </b>
        </div>
        <div className="sim-stat">
          <span className="sim-stat__label">设备档案</span>
          <b className="sim-stat__value">
            {hydrated ? devices.length : "—"}
            <small>台</small>
          </b>
        </div>
        <p className="sim-stats__note">
          <AdminIcon name="info" size={13} />
          每条读数都会写进真实数据库，并触发在线状态与阈值告警
        </p>
      </section>

      <section className="card sim-live-card" aria-label="实时读数">
        <div className="card__head">
          <div>
            <h2>实时读数</h2>
            <p>
              {focusDevice
                ? focusDevice.code +
                  " · " +
                  (focusRun?.active ? "模拟运行中" : focusRun ? "已暂停" : focusDevice.name || "未参与模拟")
                : "还没有可用的花盆设备"}
            </p>
          </div>
          <div className="sim-actions">
            {focusDevice && focusRun?.active ? (
              <button className="btn btn--ghost btn--sm" type="button" onClick={() => simulator.stop(focusDevice.code)}>
                暂停
              </button>
            ) : focusDevice ? (
              <button className="btn btn--sm" type="button" onClick={() => simulator.start([focusDevice])}>
                开始
              </button>
            ) : null}
            {focusDevice ? (
              <button
                className="btn btn--ghost btn--sm"
                type="button"
                onClick={() => simulator.sendNow(focusDevice)}
              >
                单发一条
              </button>
            ) : null}
            {focusRun ? (
              <button className="btn btn--ghost btn--sm" type="button" onClick={() => simulator.water(focusRun.code)}>
                浇水
              </button>
            ) : null}
          </div>
        </div>
        <div className="card__body sim-live-body">
          {focusDevice && liveReading ? (
            <>
              <div className="sim-readout">
                {READING_FIELDS.map((tile) => {
                  const value = liveReading[tile.key];
                  const bounds = boundsOf(tile.key);
                  const abnormal = value != null && bounds != null && (value < bounds[0] || value > bounds[1]);
                  const gauge = gaugeOf(value, bounds);
                  return (
                    <div className="sim-readout__item" key={tile.key}>
                      <div className="sim-readout__label">
                        <AdminIcon name={tile.icon} size={14} />
                        {tile.label}
                        {abnormal ? <Badge tone="danger">越界</Badge> : null}
                      </div>
                      <div className="sim-readout__value">
                        {value == null ? "—" : value.toFixed(tile.digits)}
                        <small>{tile.unit}</small>
                      </div>
                      <span className={"sim-gauge" + (abnormal ? " is-bad" : "")}>
                        <i style={{ width: (gauge ?? 0) + "%" }} />
                      </span>
                      <div className="sim-readout__meta">
                        {bounds ? "阈值 " + bounds[0] + " – " + bounds[1] + tile.unit : "未设阈值"}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="sim-live-foot">
                <div className="sim-trend">
                  <span>土壤湿度趋势</span>
                  <Sparkline values={historyValues} color="var(--green-2)" />
                  <small>最近 {historyValues.length} 条</small>
                </div>
                <div className="sim-live-meta">
                  <span>回执 #{focusRun?.serverId ?? "—"}</span>
                  <span>
                    累计 {focusRun?.sent ?? 0} 成功 / {focusRun?.failed ?? 0} 失败
                  </span>
                  {focusRun?.lastSentAt ? <span>最近 {timeOf(focusRun.lastSentAt)}</span> : null}
                  {focusRun?.error ? <span className="sim-error">最近错误：{focusRun.error}</span> : null}
                </div>
              </div>

              <details className="sim-packet">
                <summary>
                  报文预览
                  <code>POST /api/devices/{focusDevice.code}/readings</code>
                </summary>
                <pre>{JSON.stringify(liveReading, null, 2)}</pre>
              </details>
            </>
          ) : (
            <div className="sim-live-empty">
              <AdminIcon name="activity" size={16} />
              <p>这台花盆还没有读数，点上面的「单发一条」立即上报一条并写进数据库。</p>
            </div>
          )}

          <div className="sim-manual">
            <div className="sim-manual__head">
              <div>
                <span className="sim-manual__title">
                  <AdminIcon name="edit" size={14} />
                  手动报文
                </span>
                <span className="sim-manual__hint">直接改这五个值再发送；留空表示该字段上报 null。</span>
              </div>
              <div className="sim-actions">
                <button className="btn btn--ghost btn--sm" type="button" disabled={!focusDevice} onClick={loadCurrent}>
                  载入当前读数
                </button>
                <button
                  className="btn btn--ghost btn--sm"
                  type="button"
                  onClick={() => {
                    setDraft({ ...EMPTY_DRAFT });
                    setManualError(null);
                  }}
                >
                  清空
                </button>
                <button
                  className="btn btn--sm"
                  type="button"
                  disabled={!focusDevice || manualBusy}
                  onClick={() => void sendManual()}
                >
                  <AdminIcon name="plug" size={14} />
                  {manualBusy ? "发送中…" : "发送这条"}
                </button>
              </div>
            </div>
            <div className="sim-manual__fields">
              {READING_FIELDS.map((field) => (
                <label
                  key={field.key}
                  className={"sim-manual__field" + (manualError?.key === field.key ? " is-bad" : "")}
                >
                  <span>
                    {field.label}
                    <small>{field.unit}</small>
                  </span>
                  <input
                    className="input"
                    type="number"
                    inputMode="decimal"
                    step={field.step}
                    min={field.min}
                    max={field.max}
                    placeholder="null"
                    aria-label={field.label}
                    value={draft[field.key]}
                    onChange={(event) =>
                      setDraft((prev) => ({ ...prev, [field.key]: event.target.value }))
                    }
                    onKeyDown={(event) => {
                      if (event.key === "Enter") void sendManual();
                    }}
                  />
                </label>
              ))}
            </div>
            {manualError ? <p className="sim-manual__error">{manualError.message}</p> : null}
          </div>
        </div>
      </section>

      <div className="sim-grid">
        <section className="card sim-devices">
          <div className="card__head">
            <div>
              <h2>设备清单</h2>
              <p>点一行切换上面的实时读数；每行可单独开始或单发一条。</p>
            </div>
          </div>
          <div className="toolbar">
            <div className="search">
              <AdminIcon name="search" />
              <input
                className="input"
                type="search"
                placeholder="搜索编号、名称或位置"
                aria-label="搜索花盆设备"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
            <span className="toolbar__count">
              {rows.length} / {devices.length} 台
            </span>
          </div>
          <div className="card__body card__body--flush">
            <div className="sim-table-wrap">
              {rows.length ? (
                <table className="table sim-table">
                  <thead>
                    <tr>
                      <th>花盆</th>
                      <th className="sim-col-state">状态</th>
                      <th className="sim-col-metric sim-col-moist">湿度</th>
                      <th className="sim-col-metric sim-col-air">气温</th>
                      <th className="sim-col-actions" aria-label="操作" />
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((device) => {
                      const run = simulator.runs[device.code];
                      const state = deviceState(device, Date.now());
                      const isFocus = focusDevice?.code === device.code;
                      const latest = run?.reading ?? readingOf(device);
                      return (
                        <tr
                          key={device.code}
                          className={"sim-row" + (isFocus ? " is-focus" : "")}
                          onClick={() => setFocusCode(device.code)}
                        >
                          <td>
                            <div className="sim-device-name">
                              <span className="mono">{device.code}</span>
                              <small>{device.name || device.location || "未命名花盆"}</small>
                            </div>
                          </td>
                          <td>
                            <div className="sim-state-cell">
                              {run?.active ? (
                                <span className="sim-live">
                                  <i className="sim-dot" />
                                  模拟中
                                </span>
                              ) : (
                                <Badge tone={stateTone(state)} plain>
                                  {stateLabel(state)}
                                </Badge>
                              )}
                              {run ? <small title="本次会话已上报">{run.sent} 条</small> : null}
                            </div>
                          </td>
                          <td className="mono sim-col-moist">{fmt(latest?.soil_moisture, 1, "%")}</td>
                          <td className="mono sim-col-air">{fmt(latest?.air_temp, 1, "℃")}</td>
                          <td>
                            <div className="sim-actions">
                              {run && run.active ? (
                                <button
                                  className="btn btn--ghost btn--sm"
                                  type="button"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    simulator.stop(device.code);
                                  }}
                                >
                                  暂停
                                </button>
                              ) : (
                                <button
                                  className="btn btn--sm"
                                  type="button"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    simulator.start([device]);
                                    setFocusCode(device.code);
                                  }}
                                >
                                  开始
                                </button>
                              )}
                              <button
                                className="btn btn--ghost btn--sm"
                                type="button"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  simulator.sendNow(device);
                                  setFocusCode(device.code);
                                }}
                              >
                                单发
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              ) : hydrated ? (
                <EmptyState icon="cpu" title="没有可模拟的花盆">
                  先到「花盆设备」里接入一台，或者把搜索词清空。
                </EmptyState>
              ) : (
                <p className="sim-empty">正在读取设备档案…</p>
              )}
            </div>
          </div>
        </section>

        <div className="sim-side">
          <section className="card sim-scenario">
            <div className="card__head">
              <div>
                <h2>模拟场景</h2>
                <p>{scenario?.hint}</p>
              </div>
              <Badge tone={settings.scenario === "normal" ? "ok" : settings.scenario === "dry" ? "danger" : "warn"}>
                {scenario?.label}
              </Badge>
            </div>
            <div className="card__body">
              <div className="chips" role="group" aria-label="选择模拟场景">
                {SCENARIOS.map((item) => (
                  <button
                    key={item.id}
                    className={"chip" + (settings.scenario === item.id ? " is-active" : "")}
                    type="button"
                    aria-pressed={settings.scenario === item.id}
                    onClick={() => pickScenario(item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div className="sim-controls">
                <div className="sim-field">
                  <span>上报间隔</span>
                  <div className="segmented">
                    {INTERVAL_OPTIONS.map((seconds) => (
                      <button
                        key={seconds}
                        type="button"
                        className={settings.intervalSec === seconds ? "is-active" : ""}
                        onClick={() => setSettings((prev) => ({ ...prev, intervalSec: seconds }))}
                      >
                        {seconds}s
                      </button>
                    ))}
                  </div>
                </div>
                <div className="sim-field">
                  <span>时间倍速</span>
                  <div className="segmented">
                    {SPEED_OPTIONS.map((speed) => (
                      <button
                        key={speed}
                        type="button"
                        className={settings.speed === speed ? "is-active" : ""}
                        onClick={() => setSettings((prev) => ({ ...prev, speed }))}
                      >
                        {speed === 1 ? "1×" : speed + "×"}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="sim-field">
                  <span>读数抖动 {Math.round(settings.jitter * 100)}%</span>
                  <input
                    className="sim-range"
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={Math.round(settings.jitter * 100)}
                    aria-label="读数抖动幅度"
                    onChange={(event) =>
                      setSettings((prev) => ({ ...prev, jitter: Number(event.target.value) / 100 }))
                    }
                  />
                </div>
              </div>

              <p className="sim-note">
                倍速只影响仿真时钟（昼夜、蒸发），不影响上报频率；抖动模拟传感器噪声，0% 时读数完全平滑。场景与间隔对运行中的花盆立即生效。
              </p>
            </div>
          </section>

          <section className="card sim-log-card">
            <div className="card__head">
              <div>
                <h2>事件日志</h2>
                <p>最多保留 60 条，失败原因也会写在这里。</p>
              </div>
              <button
                className="btn btn--ghost btn--sm"
                type="button"
                disabled={!simulator.log.length}
                onClick={simulator.clearLog}
              >
                清空
              </button>
            </div>
            <div className="card__body sim-log-body">
              {simulator.log.length ? (
                <ul className="sim-log" aria-label="模拟事件">
                  {simulator.log.map((event) => (
                    <li key={event.id} className={event.tone === "error" ? "is-error" : ""}>
                      <time>{timeOf(event.at)}</time>
                      <code>{event.code}</code>
                      <span>{event.text}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="sim-empty">还没有事件。点「开始模拟」后，每上报一条都会记在这里。</p>
              )}
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
