/* Pure helpers for the firmware flashing page and the QR sticker sheet.
 *
 * Device codes are validated against the same rule as the backend
 * (backend/app/core/device_qr.py): trim + upper-case, then
 * ^[A-Z0-9][A-Z0-9_-]{2,63}$. The AP SSID is capped at 32 bytes, which is
 * what the provisioning firmware advertises. */

import type { AdminFirmware } from "../data/types";

export const DEVICE_CODE_RE = /^[A-Z0-9][A-Z0-9_-]{2,63}$/;

export const AP_SSID_MAX_LENGTH = 32;

/** Trim and upper-case a user-typed device code (mirror of the backend). */
export function normalizeDeviceCode(raw: string): string {
  return raw.trim().toUpperCase();
}

/** Validate as typed — lower-case input is rejected, not silently fixed. */
export function isValidDeviceCode(code: string): boolean {
  return DEVICE_CODE_RE.test(code);
}

/** SSID advertised by the provisioning access point for a device code. */
export function apSsid(code: string): string {
  return normalizeDeviceCode(code).slice(0, AP_SSID_MAX_LENGTH);
}

/** Split a pasted list (spaces, newlines, , ， ; ；) into unique codes in order. */
export function parseCodesInput(raw: string): string[] {
  const seen = new Set<string>();
  const codes: string[] = [];
  for (const part of raw.split(/[\s,，;；]+/)) {
    const code = normalizeDeviceCode(part);
    if (!code || seen.has(code)) continue;
    seen.add(code);
    codes.push(code);
  }
  return codes;
}

/** Build sequential codes: prefix + zero-padded (start + i).
 *  Returns [] when prefix/start/count are unusable so callers can show a hint. */
export function buildSequentialCodes(
  prefix: string,
  start: number,
  count: number,
  digits = 3,
): string[] {
  const head = prefix.trim().toUpperCase();
  if (!head) return [];
  if (!Number.isInteger(start) || start < 0) return [];
  if (!Number.isInteger(count) || count < 1) return [];
  const width = Number.isInteger(digits) && digits > 0 ? Math.min(9, digits) : 3;
  return Array.from({ length: count }, (_, i) => head + String(start + i).padStart(width, "0"));
}

/** Newest manifest entry by `built_at`; null when the manifest is empty. */
export function newestFirmware(items: readonly AdminFirmware[]): AdminFirmware | null {
  let newest: AdminFirmware | null = null;
  let newestAt = Number.NEGATIVE_INFINITY;
  for (const item of items) {
    const at = Date.parse(item.built_at);
    if (Number.isNaN(at) || at <= newestAt) continue;
    newest = item;
    newestAt = at;
  }
  return newest;
}

const BYTE_UNITS = ["KB", "MB", "GB", "TB"] as const;

/** Human-readable file size (binary units, one decimal from KB up). */
export function formatBytes(size: number): string {
  if (!Number.isFinite(size) || size <= 0) return "0 B";
  if (size < 1024) return `${Math.round(size)} B`;
  let value = size / 1024;
  let unit = 0;
  while (value >= 1024 && unit < BYTE_UNITS.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(1)} ${BYTE_UNITS[unit]}`;
}
