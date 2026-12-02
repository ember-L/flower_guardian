// 花盆卡片的展示数据：把 Device 转成可直接渲染的文案
import type { Device } from "../services/deviceService";
// @ts-ignore tsconfig 未开启 allowImportingTsExtensions，而 Node 的 strip-types 需要显式 .ts
import { kindFor, normalizeStyle, STYLE_LABELS, type PlantStyle } from "./potStyle.ts";

export type PotTone = "ok" | "warn" | "off";

export interface PotView {
  key: string;
  kind: PlantStyle | "empty";
  // 植物名（device.plant_name），卡片大标题
  plantName: string;
  // 花盆名（device.name，用户在配网/编辑里起的名字），卡片副标题
  potName: string;
  // 兼容旧字段：首页顶部的切换胶囊用它，取值等同花盆名
  nickname: string;
  room: string;
  status: string;
  tone: PotTone;
  moisture: string;
  soilTemp: string;
  airTemp: string;
  airHumidity: string;
  light: string;
  // 五个读数是否越界（阈值来自后端 DeviceResponse.thresholds）
  moistureAlert: boolean;
  soilTempAlert: boolean;
  airTempAlert: boolean;
  airHumidityAlert: boolean;
  lightAlert: boolean;
  updated: string;
  online: boolean;
}

// deviceService 的 Device 由另一处任务补 plant_style；这里先按扩展类型读取，避免越界改服务层
type DeviceWithStyle = Device & { plant_style?: string | null };

// 阈值兜底：与后端 Device 列默认值保持一致，老固件/老接口没带 thresholds 时仍能判红
export const DEFAULT_THRESHOLDS = {
  moistureMin: 35,
  moistureMax: 70,
  tempMin: 12,
  tempMax: 30,
  airTempMin: 5,
  airTempMax: 35,
  airHumidityMin: 20,
  airHumidityMax: 90,
  luxMin: 500,
  luxMax: 30000,
};

function fmtPercent(value?: number | null): string {
  if (value === null || value === undefined) return "--";
  return Math.round(value) + "%";
}

function fmtTemp(value?: number | null): string {
  if (value === null || value === undefined) return "--";
  return Number(value).toFixed(1) + "℃";
}

function fmtLux(value?: number | null): string {
  if (value === null || value === undefined) return "--";
  if (value >= 1000) return (value / 1000).toFixed(1) + "k";
  return String(Math.round(value));
}

function fmtAgo(minutes: number | null): string {
  if (minutes === null) return "暂无数据";
  if (minutes <= 0) return "刚刚更新";
  if (minutes < 60) return minutes + " 分钟前";
  if (minutes < 1440) return Math.floor(minutes / 60) + " 小时前";
  return Math.floor(minutes / 1440) + " 天前";
}

// 后端 datetime.utcnow() 序列化后不带时区，JS 会按本地时区解析；补 Z 明确按 UTC
export function parseServerTime(value?: string | null): number {
  if (!value) return NaN;
  const text = String(value).trim();
  if (!text) return NaN;
  const hasZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(text);
  return Date.parse(hasZone ? text : text + "Z");
}

// 列表口径：只把已经种下植物的设备当花盆。认领了但还没设置植物的（联调遗留、后台批量出码）
// 不渲染成一个个“待添加”空盆——页面只保留一个添加入口，22 盆时也不会被空盆占位撑开
export function potViewsFromDevices(devices: Device[]): PotView[] {
  return devices
    .map((device, index) => potViewFromDevice(device, index))
    .filter((view) => view.kind !== "empty");
}

// 光照只在白天（06:00–20:00）判下限，夜间低于下限不算越界——口径与后端 _evaluate 一致
function isDaylight(now: Date): boolean {
  const hour = now.getHours();
  return hour >= 6 && hour < 20;
}

export function potViewFromDevice(device: Device, index: number): PotView {
  const name = (device.plant_name ?? "").trim();
  const style = normalizeStyle((device as DeviceWithStyle).plant_style);
  const hasPlant = Boolean(name || style);
  const kind: PlantStyle | "empty" = hasPlant
    ? (style ?? kindFor(name || device.name, index))
    : "empty";
  const plantName = hasPlant ? name || STYLE_LABELS[style as PlantStyle] : "空花盆";
  // device.name 是用户在配网/编辑里给花盆起的名字（后端 save_pot 写 Device.name）
  const potName = (device.name ?? "").trim();

  const reading = device.latest ?? null;
  const seen = parseServerTime(device.last_seen);
  const minutes = Number.isFinite(seen) ? Math.max(0, Math.round((Date.now() - seen) / 60000)) : null;
  // 后端显式给了 online 就以后端为准；缺失时才用 last_seen 5 分钟阈值兜底
  const online = typeof device.online === "boolean" ? device.online : minutes !== null && minutes < 5;
  const tone: PotTone = device.need_water ? "warn" : online ? "ok" : "off";

  // 越界判定：与后端告警同一套阈值（device.thresholds 优先，老接口回落到默认值）
  const limits = { ...DEFAULT_THRESHOLDS, ...(device.thresholds ?? {}) };
  const moisture = reading?.soil_moisture;
  const soilTemp = reading?.soil_temp;
  const airTemp = reading?.air_temp;
  const airHumidity = reading?.air_humidity;
  const lux = reading?.light_lux;
  // 缺水（后端 need_water，阈值 30%）也标红，避免“状态该浇水了、数字却是黑色”
  const moistureAlert =
    device.need_water === true ||
    (moisture !== null && moisture !== undefined
      ? moisture < limits.moistureMin || moisture > limits.moistureMax
      : false);
  const soilTempAlert =
    soilTemp !== null && soilTemp !== undefined
      ? soilTemp < limits.tempMin || soilTemp > limits.tempMax
      : false;
  const airTempAlert =
    airTemp !== null && airTemp !== undefined
      ? airTemp < limits.airTempMin || airTemp > limits.airTempMax
      : false;
  const airHumidityAlert =
    airHumidity !== null && airHumidity !== undefined
      ? airHumidity < limits.airHumidityMin || airHumidity > limits.airHumidityMax
      : false;
  const lightAlert =
    lux !== null && lux !== undefined
      ? lux > limits.luxMax || (isDaylight(new Date()) && lux < limits.luxMin)
      : false;

  return {
    key: device.code,
    kind,
    plantName,
    potName,
    nickname: hasPlant ? potName : "等待种下第一株植物",
    room: (device.location || "未设置位置").trim(),
    status: hasPlant ? (device.need_water ? "该浇水了" : online ? "状态良好" : "设备离线") : "暂无植物",
    tone,
    moisture: fmtPercent(moisture),
    soilTemp: fmtTemp(soilTemp),
    airTemp: fmtTemp(airTemp),
    airHumidity: fmtPercent(airHumidity),
    light: fmtLux(lux),
    moistureAlert,
    soilTempAlert,
    airTempAlert,
    airHumidityAlert,
    lightAlert,
    updated: fmtAgo(minutes),
    online,
  };
}

export function gardenSensorReadings(view?: PotView) {
  return [
    { label: '土壤湿度', value: view?.moisture ?? '--', alert: view?.moistureAlert },
    { label: '土壤温度', value: view?.soilTemp ?? '--', alert: view?.soilTempAlert },
    { label: '空气温度', value: view?.airTemp ?? '--', alert: view?.airTempAlert },
    { label: '空气湿度', value: view?.airHumidity ?? '--', alert: view?.airHumidityAlert },
    { label: '光照', value: view?.light === '--' || !view ? '--' : `${view.light} lx`, alert: view?.lightAlert },
  ];
}

export function gardenSensorSummary(view?: PotView): string {
  if (!view || !gardenSensorReadings(view).some(reading => reading.value !== '--')) return '暂无传感器读数';
  return view.online ? '最新读数' : '最近一次读数';
}
