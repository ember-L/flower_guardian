/// <reference types="w3c-web-serial" />
import { classifySetcodeLine } from "./protocol";

/* Writes `setcode <CODE>` on the provisioning console and waits for the board
 * to confirm. Runs at the firmware's console baud rate, after the flash step
 * closed the esptool transport. */

const SETCODE_BAUDRATE = 115_200;
const SETCODE_TIMEOUT_MS = 8_000;
/* Opening the port resets the board; give the boot log time to settle before
 * the command, otherwise it is swallowed by the reset. */
const BOOT_SETTLE_MS = 1_500;

const delay = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

async function readAcknowledgement(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  code: string,
  timeoutMs: number,
): Promise<void> {
  const decoder = new TextDecoder();
  let buffered = "";
  let timer = 0;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = window.setTimeout(() => reject(new Error("编号写入超时")), timeoutMs);
  });

  try {
    for (;;) {
      const result = await Promise.race([reader.read(), timeout]);
      if (result.done) throw new Error("串口已关闭，编号未确认");
      buffered += decoder.decode(result.value, { stream: true });
      const lines = buffered.split("\n");
      buffered = lines.pop() ?? "";
      for (const raw of lines) {
        const line = raw.trim();
        const verdict = classifySetcodeLine(line, code);
        if (verdict === "ok") return;
        if (verdict === "error") throw new Error(`设备拒绝编号：${line}`);
      }
    }
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Write the device code and resolve once the board confirms it.
 *
 * The page owns retries (it waits one second between attempts); this function
 * always releases the port, even on timeout or rejection.
 */
export async function writeDeviceCode(
  port: SerialPort,
  code: string,
  timeoutMs = SETCODE_TIMEOUT_MS,
): Promise<void> {
  /* A previous esptool run can leave the port open; identity takes it over. */
  if (port.readable || port.writable) {
    await port.close().catch(() => {
      /* already closing */
    });
  }
  await port.open({ baudRate: SETCODE_BAUDRATE });

  let writer: WritableStreamDefaultWriter<Uint8Array> | null = null;
  let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  try {
    await delay(BOOT_SETTLE_MS);
    writer = port.writable ? port.writable.getWriter() : null;
    reader = port.readable ? port.readable.getReader() : null;
    if (!writer || !reader) throw new Error("串口不可读写，请重新选择串口");

    await writer.write(new TextEncoder().encode(`setcode ${code}\n`));
    await readAcknowledgement(reader, code, timeoutMs);
  } finally {
    if (reader) {
      await reader.cancel().catch(() => {
        /* device already gone */
      });
      try {
        reader.releaseLock();
      } catch {
        /* lock already released */
      }
    }
    if (writer) {
      try {
        await writer.close();
      } catch {
        /* stream already errored */
      }
    }
    await port.close().catch(() => {
      /* port already closed by the reset */
    });
  }
}
