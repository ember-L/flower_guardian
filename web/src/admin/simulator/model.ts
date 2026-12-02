/* 花盆模拟器：生成"像真花盆"的传感器读数。
 *
 * 真机固件每 10 秒向 POST /api/devices/{code}/readings 上报一条 JSON，
 * 模拟器走同一条公开接口 —— 后端不需要为演示开任何后门，App 首页、告警
 * 中心、统计页看到的都是真实的写入结果。
 *
 * 读数由两部分组成：
 *  1. 物理趋势：土壤水分缓慢蒸发、气温按昼夜正弦变化、土温滞后于气温、
 *     光照按日出日落变化。时间用"仿真时钟"推进，可按倍速加速观察。
 *  2. 场景偏移：缺水 / 浇水过量 / 高温 / 低温 / 光照不足 / 传感器故障，
 *     把某个指标压到阈值之外，方便联调告警链路。
 *
 * 这个模块是纯函数，不碰网络也不碰 DOM，单测直接比对数值区间。
 */

export type SimScenario =
  | "normal"
  | "dry"
  | "wet"
  | "hot"
  | "cold"
  | "shade"
  | "sensorFault";

/** 与固件上报报文同构；字段缺失用 null（后端 ReadingCreate 全部可空）。 */
export type SimReading = {
  soil_moisture: number | null;
  soil_temp: number | null;
  air_temp: number | null;
  air_humidity: number | null;
  light_lux: number | null;
};

export type SimState = {
  /** 土壤水分 %（未取整；上报前再叠加抖动并取一位小数） */
  moisture: number;
  soilTemp: number;
  airTemp: number;
  humidity: number;
  lux: number;
  /** 仿真时钟：按倍速前进，用来推算昼夜 */
  clockMs: number;
};

export type SimSettings = {
  scenario: SimScenario;
  /** 真实发送间隔（秒）。真固件是 10 秒。 */
  intervalSec: number;
  /** 仿真倍速：60 表示现实 1 分钟演进 1 小时。 */
  speed: number;
  /** 0–1，读数抖动幅度。 */
  jitter: number;
};

export type ScenarioMeta = {
  id: SimScenario;
  label: string;
  hint: string;
  tone: "ok" | "warn" | "danger" | "plain";
};

export const SCENARIOS: ScenarioMeta[] = [
  { id: "normal", label: "正常养护", hint: "湿度缓慢蒸发，昼夜温湿度与光照都正常", tone: "ok" },
  { id: "dry", label: "缺水", hint: "湿度快速跌到下限以下，触发浇水告警", tone: "danger" },
  { id: "wet", label: "浇水过量", hint: "湿度逼近饱和，测试上限告警", tone: "warn" },
  { id: "hot", label: "高温", hint: "气温 / 土温抬升 9℃，湿度随之下降", tone: "warn" },
  { id: "cold", label: "低温", hint: "气温下降 11℃，测试防寒提醒", tone: "warn" },
  { id: "shade", label: "光照不足", hint: "白天光照压到 5%，触发补光告警", tone: "warn" },
  { id: "sensorFault", label: "传感器故障", hint: "偶发单字段 null，偶尔整包全空", tone: "plain" },
];

export const INTERVAL_OPTIONS = [3, 5, 10, 30] as const;
export const SPEED_OPTIONS = [1, 60, 600] as const;

export const DEFAULT_SETTINGS: SimSettings = {
  scenario: "normal",
  intervalSec: 10,
  speed: 60,
  jitter: 0.25,
};

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const round1 = (value: number): number => Math.round(value * 10) / 10;

/** 0 = 夜间，1 = 正午；6 点日出、18 点日落。 */
export function daylightFactor(hour: number): number {
  if (hour <= 6 || hour >= 18) return 0;
  return Math.sin(((hour - 6) / 12) * Math.PI);
}

/** 本地时间的"小时 + 分钟"，用于昼夜曲线。 */
export function hourOfDay(clockMs: number): number {
  const date = new Date(clockMs);
  return date.getHours() + date.getMinutes() / 60;
}

/**
 * 用设备最近一条真实读数做初值；没有历史读数时用一套"健康盆栽"的默认值。
 * 这样模拟器接手一台已经报过数的花盆时，曲线是连续的，不会突然跳变。
 */
export function createSimState(now: number, latest?: Partial<SimReading> | null): SimState {
  const daylight = daylightFactor(hourOfDay(now));
  return {
    moisture: clamp(latest?.soil_moisture ?? 52, 1, 98),
    soilTemp: clamp(latest?.soil_temp ?? 22, -5, 55),
    airTemp: clamp(latest?.air_temp ?? 23, -10, 50),
    humidity: clamp(latest?.air_humidity ?? 62, 5, 100),
    lux: clamp(latest?.light_lux ?? 26000 * daylight, 0, 120000),
    clockMs: now,
  };
}

/** 浇水：+32 个百分点，封顶 96%（避免长期饱和）。 */
export function waterPlant(state: SimState): SimState {
  return { ...state, moisture: clamp(state.moisture + 32, 1, 96) };
}

export type StepResult = { state: SimState; reading: SimReading };

/**
 * 推进一次仿真并产出一条上报报文。
 *
 * @param elapsedMs 距离上次上报的真实毫秒数（心跳可能略大于 interval）
 * @param rng       注入随机源，单测传固定序列即可得到确定值
 */
export function stepSimulation(
  state: SimState,
  settings: SimSettings,
  elapsedMs: number,
  rng: () => number = Math.random,
): StepResult {
  const span = Math.max(0, elapsedMs) * Math.max(1, settings.speed);
  const clockMs = state.clockMs + span;
  const hours = span / 3_600_000;
  const hour = hourOfDay(clockMs);
  const daylight = daylightFactor(hour);
  const { scenario } = settings;

  /* 气温：昼夜正弦（15 点最高、3 点最低）+ 场景偏移，向目标值缓慢逼近。 */
  const baseAir = 21.5 + 4.5 * Math.sin(((hour - 9) / 24) * Math.PI * 2);
  const airTarget = baseAir + (scenario === "hot" ? 9 : scenario === "cold" ? -11 : 0);
  const airTemp = airTarget + (state.airTemp - airTarget) * Math.exp(-hours / 1.5);

  /* 土温滞后于气温：土壤热容大，目标值低 1.2℃，时间常数更长。 */
  const soilTarget = airTemp - 1.2;
  const soilTemp = soilTarget + (state.soilTemp - soilTarget) * Math.exp(-hours / 4);

  /* 空气湿度与气温负相关。 */
  const humidityTarget = clamp(70 - (airTemp - 22) * 2.4, 25, 96);
  const humidity = humidityTarget + (state.humidity - humidityTarget) * Math.exp(-hours / 2);

  /* 土壤水分：白天、气温高时蒸发快；缺水 / 浇水过量场景额外加减。 */
  const evapRate =
    (scenario === "hot" ? 2.1 : 0.85) *
    (0.35 + 0.65 * daylight) *
    (0.75 + Math.max(0, airTemp - 18) * 0.04);
  let moisture = state.moisture - evapRate * hours;
  if (scenario === "dry") moisture -= 12 * hours;
  if (scenario === "wet") moisture += 9 * hours;
  moisture = clamp(moisture, 1, 98);

  /* 光照：云层缓慢漂移（正弦周期约 1.5 小时）；阴影场景压到 5%。 */
  const cloud = 0.72 + 0.28 * Math.sin(clockMs / 5_400_000);
  let lux = 26000 * daylight * cloud;
  if (scenario === "shade") lux *= 0.05;
  if (scenario === "hot") lux *= 1.15;

  const jitter = clamp(settings.jitter, 0, 1);
  const noise = (amplitude: number): number => (rng() - 0.5) * 2 * amplitude * jitter;

  const reading: SimReading = {
    soil_moisture: round1(clamp(moisture + noise(1.2), 0, 100)),
    soil_temp: round1(clamp(soilTemp + noise(0.4), -10, 60)),
    air_temp: round1(clamp(airTemp + noise(0.6), -20, 60)),
    air_humidity: round1(clamp(humidity + noise(2), 1, 100)),
    light_lux: Math.round(clamp(lux * (1 + noise(0.08)), 0, 120000)),
  };

  /* 故障场景：偶发单字段读不到（固件上传 null），偶尔整包全空。 */
  if (scenario === "sensorFault") {
    const roll = rng();
    if (roll < 0.05) {
      reading.soil_moisture = null;
      reading.soil_temp = null;
      reading.air_temp = null;
      reading.air_humidity = null;
      reading.light_lux = null;
    } else if (roll < 0.4) {
      const fields: (keyof SimReading)[] = [
        "soil_moisture",
        "soil_temp",
        "air_temp",
        "air_humidity",
        "light_lux",
      ];
      reading[fields[Math.floor(rng() * fields.length) % fields.length]] = null;
    }
  }

  return { state: { moisture, soilTemp, airTemp, humidity, lux, clockMs }, reading };
}

/** 事件日志里的一行摘要，例如：湿度 51.2% · 土温 20.1℃ · 光 18340lx。 */
export function summariseReading(reading: SimReading): string {
  const value = (input: number | null, digits: number, unit: string): string =>
    input == null ? "—" : input.toFixed(digits) + unit;
  return (
    "湿度 " + value(reading.soil_moisture, 1, "%") +
    " · 土温 " + value(reading.soil_temp, 1, "℃") +
    " · 气温 " + value(reading.air_temp, 1, "℃") +
    " · 光 " + value(reading.light_lux, 0, "lx")
  );
}

/** 手动读数：每个字段一个输入框，空串表示该字段上报 null（模拟传感器缺数）。 */
export type ReadingDraft = Record<keyof SimReading, string>;

export type ReadingField = {
  key: keyof SimReading;
  label: string;
  icon: string;
  unit: string;
  digits: number;
  /** 输入框允许的范围，同时用来挡掉手滑打出来的离谱值 */
  min: number;
  max: number;
  step: number;
};

/** 五个字段的中文标签、单位与合理范围，读数面板和手动表单共用。 */
export const READING_FIELDS: ReadingField[] = [
  { key: "soil_moisture", label: "土壤湿度", icon: "droplet", unit: "%", digits: 1, min: 0, max: 100, step: 0.5 },
  { key: "soil_temp", label: "土壤温度", icon: "thermometer", unit: "℃", digits: 1, min: -20, max: 60, step: 0.5 },
  { key: "air_temp", label: "空气温度", icon: "thermometer", unit: "℃", digits: 1, min: -40, max: 60, step: 0.5 },
  { key: "air_humidity", label: "空气湿度", icon: "droplet", unit: "%", digits: 1, min: 0, max: 100, step: 0.5 },
  { key: "light_lux", label: "光照", icon: "sun", unit: "lx", digits: 0, min: 0, max: 200000, step: 100 },
];

export const EMPTY_DRAFT: ReadingDraft = {
  soil_moisture: "",
  soil_temp: "",
  air_temp: "",
  air_humidity: "",
  light_lux: "",
};

/** 把一条读数摊成表单文本；空值留空，方便一眼看出哪个字段会上报 null。 */
export function draftFromReading(reading: SimReading | null | undefined): ReadingDraft {
  const next: ReadingDraft = { ...EMPTY_DRAFT };
  if (!reading) return next;
  for (const field of READING_FIELDS) {
    const value = reading[field.key];
    next[field.key] = value == null ? "" : String(Number(value.toFixed(field.digits)));
  }
  return next;
}

export type DraftParse =
  | { ok: true; reading: SimReading }
  | { ok: false; error: string; key: keyof SimReading };

/** 表单文本 → 报文；空串变 null，非数字或越界返回第一条错误。 */
export function parseDraft(draft: ReadingDraft): DraftParse {
  const reading: SimReading = {
    soil_moisture: null,
    soil_temp: null,
    air_temp: null,
    air_humidity: null,
    light_lux: null,
  };
  for (const field of READING_FIELDS) {
    const raw = (draft[field.key] ?? "").trim();
    if (!raw) continue;
    const value = Number(raw);
    if (!Number.isFinite(value)) {
      return { ok: false, error: field.label + "不是有效数字", key: field.key };
    }
    if (value < field.min || value > field.max) {
      return {
        ok: false,
        error: field.label + "需在 " + field.min + " – " + field.max + field.unit + " 之间",
        key: field.key,
      };
    }
    reading[field.key] = value;
  }
  return { ok: true, reading };
}
/** 手动报文回填仿真状态：把你填的值当成下一轮仿真的起点，曲线不会跳。 */
export function stateFromReading(state: SimState, reading: SimReading): SimState {
  return {
    moisture: reading.soil_moisture ?? state.moisture,
    soilTemp: reading.soil_temp ?? state.soilTemp,
    airTemp: reading.air_temp ?? state.airTemp,
    humidity: reading.air_humidity ?? state.humidity,
    lux: reading.light_lux ?? state.lux,
    clockMs: state.clockMs,
  };
}
