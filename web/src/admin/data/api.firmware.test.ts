import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, api, setApiBase, setToken } from "./api";

/* Task 5: firmware download and QR endpoints. `request()` parses text, so the
   binary/HTML calls have their own fetch paths — these tests pin those
   contracts (auth header, 60s timeout, error detail, response body). */

const BASE = "http://api.test";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

beforeEach(() => {
  setToken("");
  setApiBase(BASE);
  vi.restoreAllMocks();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  setToken("");
  setApiBase(BASE);
});

describe("api.firmware", () => {
  it("GETs /api/admin/firmware with the bearer token", async () => {
    const fetchStub = vi.fn(async (_url: string, _init?: RequestInit) =>
      jsonResponse({ items: [{ version: "0.6.0" }] }),
    );
    vi.stubGlobal("fetch", fetchStub);
    setToken("token-abc");

    const result = await api.firmware();

    expect(result.items[0]).toMatchObject({ version: "0.6.0" });
    const [url, init] = fetchStub.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(BASE + "/api/admin/firmware");
    expect(init.method).toBe("GET");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer token-abc");
  });
});

describe("api.deviceQr", () => {
  it("encodes the device code in /api/admin/devices/{code}/qr", async () => {
    const payload = {
      code: "FG/1",
      payload: "FG1:FG/1:abcd1234",
      png_data_uri: "data:image/png;base64,AAAA",
      plant_name: null,
      plant_style: null,
    };
    const fetchStub = vi.fn(async (_url: string, _init?: RequestInit) => jsonResponse(payload));
    vi.stubGlobal("fetch", fetchStub);

    const qr = await api.deviceQr("FG/1");

    expect(qr.png_data_uri).toBe(payload.png_data_uri);
    const [url] = fetchStub.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(BASE + "/api/admin/devices/FG%2F1/qr");
  });
});

describe("api.qrSheet", () => {
  it("POSTs the codes as JSON and returns the HTML sheet as a Blob", async () => {
    const html = "<html><body>贴纸</body></html>";
    const fetchStub = vi.fn(async (_url: string, _init?: RequestInit) =>
      new Response(html, {
        status: 200,
        headers: { "Content-Type": "text/html; charset=utf-8" },
      }),
    );
    vi.stubGlobal("fetch", fetchStub);
    setToken("token-abc");

    const blob = await api.qrSheet(["A", "B"]);

    expect(blob).toBeInstanceOf(Blob);
    expect(await blob.text()).toBe(html);
    const [url, init] = fetchStub.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(BASE + "/api/admin/qr-sheet");
    expect(init.method).toBe("POST");
    const headers = init.headers as Record<string, string>;
    expect(headers.Accept).toBe("text/html");
    expect(headers["Content-Type"]).toBe("application/json");
    expect(headers.Authorization).toBe("Bearer token-abc");
    expect(JSON.parse(init.body as string)).toEqual({ codes: ["A", "B"] });
  });

  it("surfaces the backend detail as ApiError", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, _init?: RequestInit) =>
        jsonResponse({ detail: "第 2 个设备编号格式不正确" }, 400),
      ),
    );
    await expect(api.qrSheet(["A", "bad"])).rejects.toMatchObject({
      name: "ApiError",
      message: "第 2 个设备编号格式不正确",
      status: 400,
    });
  });
});

describe("api.downloadFirmware", () => {
  it("returns the blob plus the X-Firmware-Sha256 header with a bearer token", async () => {
    const sha256 = "b".repeat(64);
    const fetchStub = vi.fn(async (_url: string, _init?: RequestInit) =>
      new Response(new Uint8Array([1, 2, 3, 4]), {
        status: 200,
        headers: { "X-Firmware-Sha256": sha256, "Content-Type": "application/octet-stream" },
      }),
    );
    vi.stubGlobal("fetch", fetchStub);
    setToken("token-abc");

    const result = await api.downloadFirmware("0.6.0");

    expect(result.sha256).toBe(sha256);
    expect(result.blob).toBeInstanceOf(Blob);
    expect(result.blob.size).toBe(4);
    const [url, init] = fetchStub.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(BASE + "/api/admin/firmware/0.6.0/download");
    expect(init.method ?? "GET").toBe("GET");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer token-abc");
  });

  it("falls back to an empty sha256 when the header is missing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, _init?: RequestInit) =>
        new Response(new Uint8Array([9]), { status: 200 }),
      ),
    );

    const result = await api.downloadFirmware("0.6.0");

    expect(result.sha256).toBe("");
    expect(result.blob.size).toBe(1);
  });

  it("surfaces the backend detail as ApiError", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, _init?: RequestInit) =>
        jsonResponse({ detail: "固件文件不可用，请重新打包" }, 503),
      ),
    );
    await expect(api.downloadFirmware("9.9.9")).rejects.toMatchObject({
      name: "ApiError",
      message: "固件文件不可用，请重新打包",
      status: 503,
    });
  });

  it("aborts the download after 60 seconds", async () => {
    vi.useFakeTimers();
    const fetchStub = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            const error = new Error("aborted");
            error.name = "AbortError";
            reject(error);
          });
        }),
    );
    vi.stubGlobal("fetch", fetchStub);

    const pending = api.downloadFirmware("0.6.0").catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(60_000);
    const error = (await pending) as ApiError;

    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(0);
    expect(error.message).toContain("超时");
  });
});
