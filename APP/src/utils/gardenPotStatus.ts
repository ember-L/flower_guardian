import type { PotView } from './potView';

export type GardenPotStatusKey = 'unlinked' | 'loading' | 'unknown' | 'online' | 'offline';
export type GardenPotTone = 'neutral' | 'online' | 'offline';

export interface GardenPotStatus {
  key: GardenPotStatusKey;
  label: string;
  tone: GardenPotTone;
  readingsFresh: boolean;
  canReprovision: boolean;
}

// 设备状态与读数是两件事：离线时保留最后读数，但不能把它当成实时数据。
export function gardenPotStatus({ deviceCode, view, loading = false }: {
  deviceCode?: string | null;
  view?: Pick<PotView, 'online'>;
  loading?: boolean;
}): GardenPotStatus {
  if (!deviceCode) return { key: 'unlinked', label: '未连接设备', tone: 'neutral', readingsFresh: false, canReprovision: false };
  if (loading) return { key: 'loading', label: '正在查询设备', tone: 'neutral', readingsFresh: false, canReprovision: false };
  if (!view) return { key: 'unknown', label: '设备状态未知', tone: 'neutral', readingsFresh: false, canReprovision: false };
  if (view.online) return { key: 'online', label: '设备在线', tone: 'online', readingsFresh: true, canReprovision: false };
  return { key: 'offline', label: '设备离线', tone: 'offline', readingsFresh: false, canReprovision: true };
}
