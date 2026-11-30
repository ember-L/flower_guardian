// 花盆设备 API 服务（首页花盆卡片使用）
import axios from 'axios';
import { API_BASE_URL } from './config';
import { getToken } from './auth';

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
}

// 获取当前账号下的所有花盆
export async function getDevices(): Promise<Device[]> {
  const { data } = await api.get<Device[]>('/api/devices');
  return Array.isArray(data) ? data : [];
}
