/* 多台"假花盆"的运行状态机。
 *
 * 页面只负责渲染，什么时候该上报、上报什么值都由这里决定：
 *  - 一个 500ms 的心跳扫一遍正在运行的设备，到点（intervalsSec）就发一条；
 *  - 每条报文先由 simulator/model 推进物理状态，再 POST 到固件同款接口；
 *  - 请求串行保护（inFlight），慢请求不会让同一台设备叠着发；
 *  - 事件日志只留最近 60 条，长时间挂着也不会把浏览器内存拖爆。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../data/api";
import type { Device, Reading } from "../data/types";
import {
  createSimState,
  stateFromReading,
  stepSimulation,
  summariseReading,
  waterPlant,
  type SimReading,
  type SimSettings,
  type SimState,
} from "../simulator/model";

export type SimEventTone = "ok" | "error" | "info";

export type SimEvent = {
  id: number;
  at: number;
  code: string;
  text: string;
  tone: SimEventTone;
};

export type SimRun = {
  code: string;
  active: boolean;
  startedAt: number;
  /** 上一次产出报文的时间（真实时钟） */
  lastAt: number;
  lastSentAt: number | null;
  sent: number;
  failed: number;
  inFlight: boolean;
  state: SimState;
  reading: SimReading | null;
  /** 最近若干条读数，给趋势图用 */
  history: SimReading[];
  error: string | null;
  /** 后端回执里的 readings.id，证明真的写进了库 */
  serverId: number | null;
};

export type PotSimulator = {
  runs: Record<string, SimRun>;
  log: SimEvent[];
  activeCount: number;
  totalSent: number;
  totalFailed: number;
  start: (devices: Device[]) => void;
  stop: (code: string) => void;
  stopAll: () => void;
  sendNow: (device: Device) => void;
  /** 手动报文：把页面上填的五个字段原样发出去，成功返回 true。 */
  sendManual: (device: Device, reading: SimReading) => Promise<boolean>;
  water: (code: string) => void;
  clearLog: () => void;
};

const LOG_LIMIT = 60;
const HISTORY_LIMIT = 60;
const HEARTBEAT_MS = 500;
let eventSeq = 0;

/** 用设备最近一条真实读数当初始值，曲线从当前状态接着走。 */
function latestOf(device: Device): Partial<SimReading> | null {
  const readings = device.readings ?? [];
  const latest: Reading | undefined = readings[readings.length - 1];
  if (!latest) return null;
  return {
    soil_moisture: latest.soil_moisture,
    soil_temp: latest.soil_temp,
    air_temp: latest.air_temp ?? null,
    air_humidity: latest.air_humidity ?? null,
    light_lux: latest.light_lux,
  };
}

function freshRun(device: Device, now: number, active: boolean): SimRun {
  return {
    code: device.code,
    active,
    startedAt: now,
    lastAt: now,
    lastSentAt: null,
    sent: 0,
    failed: 0,
    inFlight: false,
    state: createSimState(now, latestOf(device)),
    reading: null,
    history: [],
    error: null,
    serverId: null,
  };
}

export function usePotSimulator(settings: SimSettings): PotSimulator {
  const [runs, setRuns] = useState<Record<string, SimRun>>({});
  const runsRef = useRef<Record<string, SimRun>>({});
  const [log, setLog] = useState<SimEvent[]>([]);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  /* state 与 ref 同步维护：心跳定时器里读得到最新值，不依赖闭包快照。 */
  const commit = useCallback(
    (mutate: (prev: Record<string, SimRun>) => Record<string, SimRun>) => {
      const next = mutate(runsRef.current);
      runsRef.current = next;
      setRuns(next);
    },
    [],
  );

  const append = useCallback((code: string, text: string, tone: SimEventTone) => {
    eventSeq += 1;
    const event: SimEvent = { id: eventSeq, at: Date.now(), code, text, tone };
    setLog((prev) => [event, ...prev].slice(0, LOG_LIMIT));
  }, []);

  const flush = useCallback(
    async (code: string, at: number) => {
      const run = runsRef.current[code];
      if (!run || run.inFlight) return;
      const { state, reading } = stepSimulation(run.state, settingsRef.current, at - run.lastAt);
      commit((prev) => {
        const row = prev[code];
        if (!row) return prev;
        return { ...prev, [code]: { ...row, inFlight: true, lastAt: at, state } };
      });
      try {
        const stored = await api.simulateReading(code, reading);
        commit((prev) => {
          const row = prev[code];
          if (!row) return prev;
          return {
            ...prev,
            [code]: {
              ...row,
              inFlight: false,
              lastSentAt: Date.now(),
              sent: row.sent + 1,
              reading,
              serverId: stored?.id ?? null,
              history: [...row.history, reading].slice(-HISTORY_LIMIT),
              error: null,
            },
          };
        });
        append(code, summariseReading(reading) + " · 入库 #" + (stored?.id ?? "?"), "ok");
      } catch (error) {
        const message = error instanceof Error ? error.message : "上报失败";
        commit((prev) => {
          const row = prev[code];
          if (!row) return prev;
          return { ...prev, [code]: { ...row, inFlight: false, failed: row.failed + 1, error: message } };
        });
        append(code, "上报失败：" + message, "error");
      }
    },
    [append, commit],
  );

  const start = useCallback(
    (devices: Device[]) => {
      const targets = devices.filter((device) => Boolean(device && device.code));
      if (!targets.length) return;
      const now = Date.now();
      commit((prev) => {
        const next = { ...prev };
        for (const device of targets) {
          const existing = next[device.code];
          next[device.code] = existing
            ? { ...existing, active: true, error: null }
            : freshRun(device, now, true);
        }
        return next;
      });
      for (const device of targets) append(device.code, "开始模拟", "info");
      /* 点下按钮先立刻报一条，不用干等一个间隔。 */
      for (const device of targets) {
        window.setTimeout(() => {
          void flush(device.code, Date.now());
        }, 0);
      }
    },
    [append, commit, flush],
  );

  const stop = useCallback(
    (code: string) => {
      commit((prev) => {
        const row = prev[code];
        if (!row || !row.active) return prev;
        return { ...prev, [code]: { ...row, active: false } };
      });
      append(code, "已暂停", "info");
    },
    [append, commit],
  );

  const stopAll = useCallback(() => {
    const active = Object.values(runsRef.current).filter((run) => run.active);
    if (!active.length) return;
    commit((prev) => {
      const next: Record<string, SimRun> = {};
      for (const [code, row] of Object.entries(prev)) next[code] = { ...row, active: false };
      return next;
    });
    append("*", "全部暂停（" + active.length + " 台）", "info");
  }, [append, commit]);

  const sendNow = useCallback(
    (device: Device) => {
      const now = Date.now();
      commit((prev) =>
        prev[device.code] ? prev : { ...prev, [device.code]: freshRun(device, now, false) },
      );
      void flush(device.code, now);
    },
    [commit, flush],
  );

  /* 手动发送：不推进仿真，直接把你填的报文发出去；成功后把仿真状态对齐到
     这份读数，免得下次自动上报从旧状态跳回去。 */
  const sendManual = useCallback(
    async (device: Device, reading: SimReading): Promise<boolean> => {
      const code = device.code;
      const now = Date.now();
      commit((prev) => {
        const row = prev[code] ?? freshRun(device, now, false);
        return { ...prev, [code]: { ...row, inFlight: true } };
      });
      try {
        const stored = await api.simulateReading(code, reading);
        commit((prev) => {
          const row = prev[code] ?? freshRun(device, now, false);
          return {
            ...prev,
            [code]: {
              ...row,
              inFlight: false,
              lastSentAt: Date.now(),
              sent: row.sent + 1,
              reading,
              serverId: stored?.id ?? null,
              history: [...row.history, reading].slice(-HISTORY_LIMIT),
              state: stateFromReading(row.state, reading),
              error: null,
            },
          };
        });
        append(code, "手动发送 " + summariseReading(reading) + " · 入库 #" + (stored?.id ?? "?"), "ok");
        return true;
      } catch (error) {
        const message = error instanceof Error ? error.message : "上报失败";
        commit((prev) => {
          const row = prev[code] ?? freshRun(device, now, false);
          return { ...prev, [code]: { ...row, inFlight: false, failed: row.failed + 1, error: message } };
        });
        append(code, "手动发送失败：" + message, "error");
        return false;
      }
    },
    [append, commit],
  );

  const water = useCallback(
    (code: string) => {
      commit((prev) => {
        const row = prev[code];
        if (!row) return prev;
        return { ...prev, [code]: { ...row, state: waterPlant(row.state) } };
      });
      append(code, "浇水 +32%", "info");
    },
    [append, commit],
  );

  const clearLog = useCallback(() => setLog([]), []);

  /* 500ms 心跳：只负责"到点就发"，真正的节奏由 intervalSec 决定。 */
  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = Date.now();
      const intervalMs = Math.max(1, settingsRef.current.intervalSec) * 1000;
      for (const run of Object.values(runsRef.current)) {
        if (!run.active || run.inFlight) continue;
        if (now - run.lastAt >= intervalMs) void flush(run.code, now);
      }
    }, HEARTBEAT_MS);
    return () => window.clearInterval(timer);
  }, [flush]);

  const totals = useMemo(() => {
    let activeCount = 0;
    let totalSent = 0;
    let totalFailed = 0;
    for (const run of Object.values(runs)) {
      if (run.active) activeCount += 1;
      totalSent += run.sent;
      totalFailed += run.failed;
    }
    return { activeCount, totalSent, totalFailed };
  }, [runs]);

  return {
    runs,
    log,
    activeCount: totals.activeCount,
    totalSent: totals.totalSent,
    totalFailed: totals.totalFailed,
    start,
    stop,
    stopAll,
    sendNow,
    sendManual,
    water,
    clearLog,
  };
}
