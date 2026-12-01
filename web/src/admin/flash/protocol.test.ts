import { describe, expect, it } from "vitest";
import { classifySetcodeLine } from "./protocol";

/* The board answers the `setcode <CODE>` console command with either
 * `OK SETCODE <CODE>` or `ERR SETCODE <reason>`. During boot the same serial
 * port also prints human-readable logs, so every line has to be classified as
 * ok / error / pending without mistaking a log line for an acknowledgement. */
describe("classifySetcodeLine", () => {
  it("accepts the board acknowledgement for the written code", () => {
    expect(classifySetcodeLine("OK SETCODE FG-ESP32-002", "FG-ESP32-002")).toBe("ok");
  });

  it("tolerates surrounding whitespace on the acknowledgement", () => {
    expect(classifySetcodeLine("  OK SETCODE FG-ESP32-002  \r", "FG-ESP32-002")).toBe("ok");
  });

  it("keeps waiting when the board acknowledges another code", () => {
    expect(classifySetcodeLine("OK SETCODE FG-ESP32-001", "FG-ESP32-002")).toBe("pending");
  });

  it("keeps waiting when trailing content follows the code", () => {
    expect(classifySetcodeLine("OK SETCODE FG-ESP32-002 extra", "FG-ESP32-002")).toBe("pending");
  });

  it("reports a rejected write as error", () => {
    expect(classifySetcodeLine("ERR SETCODE NVS_WRITE_FAILED", "FG-ESP32-002")).toBe("error");
  });

  it("reports a bare ERR SETCODE line as error", () => {
    expect(classifySetcodeLine("ERR SETCODE", "FG-ESP32-002")).toBe("error");
  });

  it("keeps waiting on firmware startup logs", () => {
    expect(classifySetcodeLine("设备编号: FG-ESP32-001", "FG-ESP32-002")).toBe("pending");
    expect(classifySetcodeLine("OK READY", "FG-ESP32-002")).toBe("pending");
  });

  it("keeps waiting on blank lines", () => {
    expect(classifySetcodeLine("", "FG-ESP32-002")).toBe("pending");
    expect(classifySetcodeLine("   \t ", "FG-ESP32-002")).toBe("pending");
  });
});
