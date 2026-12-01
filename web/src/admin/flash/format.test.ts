import { describe, expect, it } from "vitest";
import type { AdminFirmware } from "../data/types";
import {
  AP_SSID_MAX_LENGTH,
  DEVICE_CODE_RE,
  apSsid,
  formatBytes,
  isValidDeviceCode,
  newestFirmware,
  buildSequentialCodes,
  normalizeDeviceCode,
  parseCodesInput,
} from "./format";

const firmware = (version: string, builtAt: string): AdminFirmware => ({
  version,
  file: "firmware-" + version + ".bin",
  size: 1234567,
  sha256: "a".repeat(64),
  built_at: builtAt,
  chip: "esp32s3",
  flash_size: "16MB",
  notes: "",
});

const codeOfLength = (length: number): string => "A" + "B".repeat(length - 1);

describe("buildSequentialCodes", () => {
  it("pads the running number to the requested width", () => {
    const codes = buildSequentialCodes("FG-ESP32-", 1, 3, 3);
    expect(codes).toEqual(["FG-ESP32-001", "FG-ESP32-002", "FG-ESP32-003"]);
  });

  it("generates 22 codes for the pot batch and all pass the backend rule", () => {
    const codes = buildSequentialCodes("fg-esp32-", 1, 22, 3);
    expect(codes).toHaveLength(22);
    expect(codes[0]).toBe("FG-ESP32-001");
    expect(codes[21]).toBe("FG-ESP32-022");
    expect(codes.every(isValidDeviceCode)).toBe(true);
  });

  it("keeps natural width when the number outgrows the padding", () => {
    expect(buildSequentialCodes("FG-", 99, 2, 2)).toEqual(["FG-99", "FG-100"]);
  });

  it("returns an empty list for unusable input", () => {
    expect(buildSequentialCodes("  ", 1, 3)).toEqual([]);
    expect(buildSequentialCodes("FG-", -1, 3)).toEqual([]);
    expect(buildSequentialCodes("FG-", 1, 0)).toEqual([]);
    expect(buildSequentialCodes("FG-", 1.5, 3)).toEqual([]);
  });
});

describe("normalizeDeviceCode", () => {
  it("trims and upper-cases the input like the backend", () => {
    expect(normalizeDeviceCode(" fg-esp32-002 ")).toBe("FG-ESP32-002");
    expect(normalizeDeviceCode("fg_1")).toBe("FG_1");
    expect(normalizeDeviceCode("")).toBe("");
  });
});

describe("DEVICE_CODE_RE / isValidDeviceCode", () => {
  it("matches the backend pattern ^[A-Z0-9][A-Z0-9_-]{2,63}$", () => {
    expect(DEVICE_CODE_RE.source).toBe("^[A-Z0-9][A-Z0-9_-]{2,63}$");
  });

  it("accepts the 3 and 64 character boundaries", () => {
    expect(isValidDeviceCode(codeOfLength(3))).toBe(true);
    expect(isValidDeviceCode(codeOfLength(64))).toBe(true);
    expect(isValidDeviceCode("A_-")).toBe(true);
  });

  it("rejects 2 and 65 characters, lower case, Chinese, spaces and empty input", () => {
    expect(isValidDeviceCode(codeOfLength(2))).toBe(false);
    expect(isValidDeviceCode(codeOfLength(65))).toBe(false);
    expect(isValidDeviceCode("fg-esp32-002")).toBe(false);
    expect(isValidDeviceCode("设备-001")).toBe(false);
    expect(isValidDeviceCode("AB C")).toBe(false);
    expect(isValidDeviceCode("")).toBe(false);
    expect(isValidDeviceCode("_ABC")).toBe(false);
  });
});

describe("apSsid", () => {
  it("truncates the AP name to 32 characters", () => {
    const long = "FG-" + "A".repeat(40);
    expect(AP_SSID_MAX_LENGTH).toBe(32);
    expect(apSsid(long)).toHaveLength(32);
    expect(apSsid(long)).toBe(long.slice(0, 32));
    expect(apSsid("FG-ESP32-001")).toBe("FG-ESP32-001");
  });
});

describe("parseCodesInput", () => {
  it("splits on spaces, newlines and comma/semicolon variants, then dedupes in order", () => {
    expect(parseCodesInput("b, a\nb; b，c")).toEqual(["B", "A", "C"]);
    expect(parseCodesInput("  ")).toEqual([]);
    expect(parseCodesInput("")).toEqual([]);
    expect(parseCodesInput("FG-1；fg-1\tFG-2")).toEqual(["FG-1", "FG-2"]);
  });
});

describe("newestFirmware", () => {
  it("picks the entry with the latest built_at", () => {
    const older = firmware("0.5.0", "2026-11-01T00:00:00Z");
    const newer = firmware("0.6.0", "2026-11-30T12:00:00Z");
    expect(newestFirmware([older, newer])).toBe(newer);
    expect(newestFirmware([newer, older])).toBe(newer);
  });

  it("returns null for an empty list", () => {
    expect(newestFirmware([])).toBeNull();
  });
});

describe("formatBytes", () => {
  it("has a stable output for common sizes", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1024)).toBe("1.0 KB");
    expect(formatBytes(1234567)).toBe("1.2 MB");
  });
});
