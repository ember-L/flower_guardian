// 花盆设备 API 服务（首页花盆卡片使用）
import axios from 'axios';
import { API_BASE_URL } from './config';
import { getToken, refreshAccessToken } from './auth';
import { installAuthRetry } from '../utils/deviceAuth';
import type { PlantStyle } from '../utils/potStyle';
import type { UserPlant } from './plantService';

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 8000,
});

// 添加认证拦截器
api.interceptors.request.use(async (config) => {
  const token = await getToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

installAuthRetry(api, refreshAccessToken, getToken);

// 最新一次读数，字段全为可选，设备未上报时为空
export interface SensorReading {
  device_code: string;
  soil_moisture?: number | null;
  soil_temp?: number | null;
  air_temp?: number | null;
  air_humidity?: number | null;
  light_lux?: number | null;
  created_at?: string | null;
}

// 阈值口径（与后台告警同一套），首页卡片据此把越界读数标红
export interface DeviceThresholds {
  moistureMin?: number;
  moistureMax?: number;
  tempMin?: number;
  tempMax?: number;
  airTempMin?: number;
  airTempMax?: number;
  airHumidityMin?: number;
  airHumidityMax?: number;
  luxMin?: number;
  luxMax?: number;
  alarm?: boolean;
}

// 设备（花盆），对应后端 DeviceResponse
export interface Device {
  code: string;
  name: string;
  plant_name?: string | null;
  location?: string | null;
  firmware?: string | null;
  ip_address?: string | null;
  last_seen?: string | null;
  latest?: SensorReading | null;
  need_water?: boolean;
  dry_threshold?: number;
  plant_style?: PlantStyle | null;
  online?: boolean;
  has_plant?: boolean;
  thresholds?: DeviceThresholds | null;
}

// 获取当前账号下的所有花盆
export async function getDevices(signal?: AbortSignal): Promise<Device[]> {
  const { data } = await api.get<Device[]>('/api/devices', { params: { mine: true }, signal });
  return Array.isArray(data) ? data : [];
}

// 扫码认领结果：device 为认领后的花盆，claimed 表示本次是否首次认领
export interface DeviceClaimResult {
  device: Device;
  claimed: boolean;
}

// 花盆二维码信息，payload 可直接用于重新渲染二维码
export interface DeviceQrInfo {
  code: string;
  payload: string;
  plant_name?: string | null;
  plant_style?: PlantStyle | null;
}

// 设置花盆信息与植物
export interface PotSetupPayload {
  name?: string;
  location?: string;
  plant_name?: string;
  plant_style?: PlantStyle | null;
  image_url?: string;
}

// 扫码认领花盆；带 sig 时由后端校验签名
export async function claimDevice(code: string, sig?: string): Promise<DeviceClaimResult> {
  const { data } = await api.post<DeviceClaimResult>('/api/devices/claim', {
    code,
    ...(sig ? { sig } : {}),
  });
  return data;
}

// 获取单个花盆
export async function getDevice(code: string): Promise<Device> {
  const { data } = await api.get<Device>(`/api/devices/${code}`);
  return data;
}

// 获取花盆二维码信息
export async function getDeviceQr(code: string): Promise<DeviceQrInfo> {
  const { data } = await api.get<DeviceQrInfo>(`/api/devices/${code}/qr`);
  return data;
}

// 设置花盆信息并绑定植物
export async function setupPot(
  code: string,
  payload: PotSetupPayload
): Promise<{ device: Device; plant: UserPlant | null }> {
  const { data } = await api.post<{ device: Device; plant: UserPlant | null }>(
    `/api/devices/${code}/pot`,
    payload
  );
  return data;
}

// 解绑花盆，响应体忽略
export async function unbindDevice(code: string): Promise<void> {
  await api.delete(`/api/devices/${code}/bind`);
}

type PlantAlertStatus = 'normal' | 'observing' | 'alert' | 'unavailable' | 'disabled';

interface PlantAlertEvent {
  id: number;
  plant_name: string;
  threshold: number;
  started_at: string;
  triggered_at: string;
  resolved_at: string | null;
}

export interface PlantAlertReport {
  pots: {
    device_code: string;
    plant_name: string;
    rule_name: string;
    threshold: number;
    duration_days: number;
    status: PlantAlertStatus;
    elapsed_seconds: number;
    environment?: {
      metric: string;
      label: string;
      unit: string;
      minimum: number | null;
      maximum: number;
      low_seconds: number;
      high_seconds: number;
      status: PlantAlertStatus;
      direction: 'below' | 'above' | null;
      elapsed_seconds: number;
    }[];
  }[];
  events: (PlantAlertEvent & { duration_days: number })[];
  environment_events?: (PlantAlertEvent & {
    metric: string;
    label: string;
    unit: string;
    direction: 'below' | 'above';
    duration_seconds: number;
  })[];
}

export async function getPlantAlertReport(): Promise<PlantAlertReport> {
  const { data } = await api.get<PlantAlertReport>('/api/devices/dryness-report');
  return data;
}
