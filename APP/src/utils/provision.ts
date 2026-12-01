// 配网目标：只支持 http://host[:port]，端口缺省 80
export interface ProvisionTarget {
  host: string;
  port: number;
}

const HTTP_TARGET_RE = /^http:\/\/([^/:]+)(?::(\d+))?\/?$/;

export function provisionTargetFromApiBase(base: string): ProvisionTarget | null {
  if (!base) return null;
  const match = HTTP_TARGET_RE.exec(base.trim());
  if (!match) return null;
  const port = match[2] === undefined ? 80 : Number(match[2]);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
  return { host: match[1], port };
}
