// 配网时「扫描附近 WiFi」：手机此刻连在花盆热点上，看不到「花盆能连到哪些网络」，
// 所以由 ESP32 自己扫描（POST /api/scan 起扫，GET /api/scan 取结果）。
// 好处是拿到的就是设备能连的 2.4GHz 网络，5GHz 热点不会误入列表。
export const SCAN_URL = 'http://192.168.4.1/api/scan';
export const SCAN_POLL_INTERVAL_MS = 700;
export const SCAN_TIMEOUT_MS = 15000;
export const SCAN_MAX_NETWORKS = 20;

export interface WifiNetwork {
  ssid: string;
  rssi: number;
  secure: boolean;
}

export interface WifiScanPayload {
  scanning: boolean;
  networks: WifiNetwork[];
}

function readSsid(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const ssid = value.trim();
  // SSID 上限 32 字节；空名是隐藏网络，用户也选不到
  if (!ssid || ssid.length > 32) return null;
  return ssid;
}

function readRssi(value: unknown): number {
  const rssi = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : -100;
  // 固件给的是 dBm（约 -30 强、-90 弱），夹到合法区间避免显示越界
  if (rssi > 0) return 0;
  if (rssi < -100) return -100;
  return rssi;
}

/**
 * 解析固件 /api/scan 的响应；结构不对返回 null，让调用方走错误提示。
 * 同名 SSID 会去重（保留信号最强的一条），并按信号从强到弱排序。
 */
export function parseWifiScanResponse(raw: unknown): WifiScanPayload | null {
  let payload: unknown = raw;
  if (typeof raw === 'string') {
    try {
      payload = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!payload || typeof payload !== 'object') return null;
  const source = payload as { scanning?: unknown; networks?: unknown };
  if (!Array.isArray(source.networks)) return null;

  const bySsid = new Map<string, WifiNetwork>();
  for (const item of source.networks) {
    if (!item || typeof item !== 'object') continue;
    const entry = item as { ssid?: unknown; rssi?: unknown; secure?: unknown };
    const ssid = readSsid(entry.ssid);
    if (!ssid) continue;
    const network: WifiNetwork = {
      ssid,
      rssi: readRssi(entry.rssi),
      secure: entry.secure !== false,
    };
    const previous = bySsid.get(ssid);
    if (!previous || network.rssi > previous.rssi) bySsid.set(ssid, network);
  }

  const networks = Array.from(bySsid.values())
    .sort((a, b) => b.rssi - a.rssi)
    .slice(0, SCAN_MAX_NETWORKS);

  return { scanning: source.scanning === true, networks };
}

/** 把 dBm 换算成 1-3 格信号强度，用于列表上的格数显示。 */
export function signalBars(rssi: number): 1 | 2 | 3 {
  if (rssi >= -60) return 3;
  if (rssi >= -75) return 2;
  return 1;
}
