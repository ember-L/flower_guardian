// 花盆二维码：FG1:<DEVICE_CODE>:<SIG>；只做格式校验，签名由后端验证
const CODE_RE = /^[A-Z0-9][A-Z0-9_-]{2,63}$/;
const SIG_RE = /^[0-9a-f]{8}$/;

export interface DeviceQr {
  code: string;
  sig?: string;
}

export function normalizeDeviceCode(raw: string): string {
  return (raw || "").trim().toUpperCase();
}

export function parseDeviceQr(raw: string | null | undefined): DeviceQr | null {
  if (!raw) return null;
  const text = raw.trim();
  if (!text) return null;

  const parts = text.split(":");
  if (parts.length > 1 && /^fg1$/i.test(parts[0])) {
    if (parts.length !== 3) return null;
    const code = normalizeDeviceCode(parts[1]);
    const sig = parts[2].trim().toLowerCase();
    if (!CODE_RE.test(code) || !SIG_RE.test(sig)) return null;
    return { code, sig };
  }

  const code = normalizeDeviceCode(text);
  if (!CODE_RE.test(code)) return null;
  return { code };
}

// 只拼接，不验签；code 需已规范化，sig 需为 8 位 hex
export function buildDeviceQr(code: string, sig: string): string {
  return `FG1:${code}:${sig}`;
}
