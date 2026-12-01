// API 地址解析：环境变量 > 开发机 Metro 地址 > 兜底地址。
// 本文件不依赖 React Native / Expo，便于 node --test 直接回归。

export const DEFAULT_API_PORT = '8000';

const API_BASE_RE = /^(https?):\/\/([^/?#\s]+)(?:[/?#].*)?$/i;

/** 归一化为纯 origin：去空白、去尾斜杠、去 /api 等路径，只保留 http(s)://host[:port]。 */
export function normalizeApiBase(value?: string | null): string {
  const raw = (value ?? '').trim();
  if (!raw) return '';
  const match = API_BASE_RE.exec(raw);
  if (!match) return '';
  return `${match[1].toLowerCase()}://${match[2]}`;
}

/** 从 Metro/Expo 的 hostUri（如 192.168.1.5:8081、exp://192.168.1.5:8081）取出主机名。 */
export function hostFromHostUri(hostUri?: string | null): string {
  const raw = (hostUri ?? '').trim();
  if (!raw) return '';
  const authority = raw.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').split(/[/?#]/)[0];
  if (!authority) return '';
  const bracketed = /^\[([^\]]+)\](?::\d+)?$/.exec(authority);
  if (bracketed) return bracketed[1];
  return authority.split(':')[0] || '';
}

const formatHost = (host: string): string =>
  host.includes(':') && !host.startsWith('[') ? `[${host}]` : host;

const normalizePort = (value?: string | number | null): string => {
  const text = value === null || value === undefined ? '' : String(value).trim();
  if (!text) return DEFAULT_API_PORT;
  const port = Number(text);
  return Number.isInteger(port) && port >= 1 && port <= 65535 ? String(port) : DEFAULT_API_PORT;
};

export interface ResolveApiBaseOptions {
  envBase?: string | null;
  devHostUri?: string | null;
  fallback: string;
  platform?: string;
  port?: string | number | null;
}

export function resolveApiBaseUrl(options: ResolveApiBaseOptions): string {
  const envBase = normalizeApiBase(options.envBase);
  if (envBase) return envBase;

  const host = hostFromHostUri(options.devHostUri);
  if (host) {
    // Android 模拟器里的 localhost 指向模拟器自身，10.0.2.2 才是宿主机。
    const target =
      options.platform === 'android' && (host === 'localhost' || host === '127.0.0.1')
        ? '10.0.2.2'
        : host;
    return normalizeApiBase(`http://${formatHost(target)}:${normalizePort(options.port)}`);
  }

  return normalizeApiBase(options.fallback) || options.fallback;
}
