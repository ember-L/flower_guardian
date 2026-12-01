/// <reference types="w3c-web-serial" />
import type { IEspLoaderTerminal } from "esptool-js";

/* Web Serial wrapper around esptool-js. The browser bundle only pulls
 * esptool-js in through a dynamic import, so browsers without Web Serial can
 * still render the rest of the console. */

export type FlashProgress = { percent: number; stage: string };

const FLASH_BAUDRATE = 921_600;

/* The admin page has no xterm pane; satisfy the loader's terminal contract and
 * keep the trace in the browser console for support. */
const terminal: IEspLoaderTerminal = {
  clean() {
    /* no terminal pane */
  },
  write(line: string) {
    console.debug(line);
  },
  writeLine(line: string) {
    console.debug(line);
  },
};

/**
 * Flash a merged factory image at address 0x0.
 *
 * The caller must hand over a closed port. The transport always disconnects in
 * `finally`, otherwise the identity step cannot reopen the same port.
 */
export async function flashMergedImage(
  port: SerialPort,
  image: ArrayBuffer,
  onProgress: (progress: FlashProgress) => void,
): Promise<void> {
  const { ESPLoader, Transport } = await import("esptool-js");
  const transport = new Transport(port, true);
  try {
    const loader = new ESPLoader({
      transport,
      baudrate: FLASH_BAUDRATE,
      terminal,
    });
    onProgress({ percent: 0, stage: "连接芯片" });
    await loader.main();
    await loader.writeFlash({
      fileArray: [{ data: new Uint8Array(image), address: 0x0 }],
      flashSize: "16MB",
      flashMode: "qio",
      flashFreq: "80m",
      eraseAll: true,
      compress: true,
      reportProgress: (_fileIndex, written, total) => {
        const percent = total > 0 ? Math.round((written / total) * 100) : 0;
        onProgress({ percent, stage: "写入" });
      },
    });
    onProgress({ percent: 100, stage: "重启设备" });
    /* esptool-js 0.7.1 has no `hardReset()`; the reset strategy lives in
     * `after()`. */
    await loader.after("hard_reset");
  } finally {
    await transport.disconnect().catch(() => {
      /* A hard reset may already have dropped the port; that is fine. */
    });
  }
}
