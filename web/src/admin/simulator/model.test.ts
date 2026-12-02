import { describe, expect, it } from "vitest";
import {
  DEFAULT_SETTINGS,
  createSimState,
  daylightFactor,
  stepSimulation,
  summariseReading,
  waterPlant,
  EMPTY_DRAFT,
  draftFromReading,
  parseDraft,
  type SimSettings,
} from "./model";

/* 固定本地时间，避免测试机时区影响昼夜曲线。 */
const at = (hour: number, minute = 0): number =>
  new Date(2026, 5, 1, hour, minute, 0, 0).getTime();

const settings = (patch: Partial<SimSettings> = {}): SimSettings => ({
  ...DEFAULT_SETTINGS,
  jitter: 0,
  ...patch,
});

/* rng 固定 0.5 → noise() 恒为 0，得到完全确定的值。 */
const steady = (): number => 0.5;

describe("白天/黑夜曲线", () => {
  it("夜里没有光照，正午最强", () => {
    expect(daylightFactor(2)).toBe(0);
    expect(daylightFactor(6)).toBe(0);
    expect(daylightFactor(18)).toBe(0);
    expect(daylightFactor(12)).toBeCloseTo(1, 6);
  });

  it("凌晨上报的 light_lux 为 0", () => {
    const state = createSimState(at(2));
    const { reading } = stepSimulation(state, settings(), 0, steady);
    expect(reading.light_lux).toBe(0);
  });

  it("正午上报的光照是白天量级", () => {
    const state = createSimState(at(12));
    const { reading } = stepSimulation(state, settings(), 0, steady);
    expect(reading.light_lux).toBeGreaterThan(10000);
  });
});

describe("土壤水分趋势", () => {
  it("没有浇水时会缓慢下降", () => {
    const state = createSimState(at(12), { soil_moisture: 60 });
    const { state: next, reading } = stepSimulation(
      state,
      settings({ speed: 1 }),
      60 * 60 * 1000,
      steady,
    );
    expect(next.moisture).toBeLessThan(60);
    expect(reading.soil_moisture).toBeLessThan(60);
  });

  it("浇水一次补回 32 个百分点并封顶", () => {
    const state = createSimState(at(12), { soil_moisture: 20 });
    expect(waterPlant(state).moisture).toBeCloseTo(52, 5);
    expect(waterPlant({ ...state, moisture: 90 }).moisture).toBe(96);
  });

  it("缺水场景几小时后会跌到阈值以下", () => {
    let state = createSimState(at(12), { soil_moisture: 55 });
    for (let i = 0; i < 6; i += 1) {
      state = stepSimulation(state, settings({ scenario: "dry", speed: 1 }), 3_600_000, steady).state;
    }
    expect(state.moisture).toBeLessThan(20);
  });

  it("浇水过量场景会把湿度推高", () => {
    let state = createSimState(at(12), { soil_moisture: 55 });
    for (let i = 0; i < 6; i += 1) {
      state = stepSimulation(state, settings({ scenario: "wet", speed: 1 }), 3_600_000, steady).state;
    }
    expect(state.moisture).toBeGreaterThan(70);
  });
});

describe("场景偏移", () => {
  it("高温比低温至少高 10℃", () => {
    const base = createSimState(at(12));
    const hot = stepSimulation(base, settings({ scenario: "hot" }), 6 * 3_600_000, steady);
    const cold = stepSimulation(base, settings({ scenario: "cold" }), 6 * 3_600_000, steady);
    expect(hot.reading.air_temp! - cold.reading.air_temp!).toBeGreaterThan(10);
  });

  it("光照不足把白天光照压到 2000lx 以下", () => {
    const state = createSimState(at(12));
    const { reading } = stepSimulation(state, settings({ scenario: "shade" }), 0, steady);
    expect(reading.light_lux!).toBeLessThan(2000);
  });

  it("传感器故障会产出 null 字段", () => {
    const state = createSimState(at(12));
    const allNull = stepSimulation(state, settings({ scenario: "sensorFault" }), 0, () => 0);
    expect(allNull.reading).toEqual({
      soil_moisture: null,
      soil_temp: null,
      air_temp: null,
      air_humidity: null,
      light_lux: null,
    });

    const oneNull = stepSimulation(state, settings({ scenario: "sensorFault" }), 0, () => 0.2);
    const nulls = Object.values(oneNull.reading).filter((value) => value === null);
    expect(nulls).toHaveLength(1);
  });

  it("读数始终落在固件可上报的范围内", () => {
    let state = createSimState(at(9));
    for (let i = 0; i < 200; i += 1) {
      const step = stepSimulation(state, settings({ speed: 600, scenario: "hot" }), 10_000);
      const r = step.reading;
      expect(r.soil_moisture).toBeGreaterThanOrEqual(0);
      expect(r.soil_moisture).toBeLessThanOrEqual(100);
      expect(r.air_temp).toBeGreaterThan(-21);
      expect(r.air_temp).toBeLessThan(61);
      expect(r.light_lux).toBeGreaterThanOrEqual(0);
      expect(r.light_lux).toBeLessThanOrEqual(120000);
      state = step.state;
    }
  });
});

describe("日志摘要", () => {
  it("空字段显示为破折号", () => {
    expect(
      summariseReading({
        soil_moisture: null,
        soil_temp: null,
        air_temp: null,
        air_humidity: null,
        light_lux: null,
      }),
    ).toBe("湿度 — · 土温 — · 气温 — · 光 —");
  });
});

describe("手动读数表单", () => {
  it("读数摊成表单文本时保留小数位", () => {
    expect(
      draftFromReading({
        soil_moisture: 51.24,
        soil_temp: 20.06,
        air_temp: null,
        air_humidity: 61.5,
        light_lux: 18340.7,
      }),
    ).toEqual({
      soil_moisture: "51.2",
      soil_temp: "20.1",
      air_temp: "",
      air_humidity: "61.5",
      light_lux: "18341",
    });
  });

  it("空值表单解析成整包 null", () => {
    const parsed = parseDraft({ ...EMPTY_DRAFT });
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.reading).toEqual({
        soil_moisture: null,
        soil_temp: null,
        air_temp: null,
        air_humidity: null,
        light_lux: null,
      });
    }
  });

  it("填了数字就原样上报，前后空格忽略", () => {
    const parsed = parseDraft({ ...EMPTY_DRAFT, soil_moisture: " 12.5 ", light_lux: "0" });
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.reading.soil_moisture).toBe(12.5);
      expect(parsed.reading.light_lux).toBe(0);
      expect(parsed.reading.soil_temp).toBeNull();
    }
  });

  it("非数字与越界都能挡住，并指到具体字段", () => {
    const bad = parseDraft({ ...EMPTY_DRAFT, air_temp: "热" });
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.key).toBe("air_temp");
      expect(bad.error).toContain("不是有效数字");
    }
    const out = parseDraft({ ...EMPTY_DRAFT, soil_moisture: "120" });
    expect(out.ok).toBe(false);
    if (!out.ok) {
      expect(out.key).toBe("soil_moisture");
      expect(out.error).toContain("0 – 100");
    }
  });
});
