export type DeviceLoadError = 'unauthorized' | 'forbidden' | 'notFound' | 'network';

// 登录态与设备归属分开提示，避免把 401 误报成网络故障。
export function deviceLoadErrorFromStatus(status?: number): DeviceLoadError {
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'notFound';
  return 'network';
}
