/* Pure classification of the board's console output while a device code is
 * being written over the serial port.
 *
 * The same port first replays the boot log (`设备编号: ...`, WiFi state, …),
 * so only a line that is *exactly* `OK SETCODE <code>` counts as the
 * acknowledgement for this write. `ERR SETCODE …` fails immediately. */

export type SetcodeLineResult = "ok" | "error" | "pending";

const OK_PREFIX = "OK SETCODE ";
const ERR_PREFIX = "ERR SETCODE";

/** Classify one serial line for a pending `setcode <code>` command. */
export function classifySetcodeLine(line: string, code: string): SetcodeLineResult {
  const text = (line ?? "").trim();
  if (!text) return "pending";
  if (text.startsWith(ERR_PREFIX)) return "error";
  /* Exact match: the code must be followed by nothing but whitespace, so a log
   * line that merely mentions another code keeps the write pending. */
  if (text === `${OK_PREFIX}${code}`) return "ok";
  return "pending";
}
