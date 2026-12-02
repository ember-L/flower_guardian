// 图片地址归一化：后端返回的是 /static/... 相对路径，RN 的 <Image> 需要绝对地址。
// 本文件不依赖 React Native / Expo，便于 node --test 直接回归。

const ABSOLUTE_RE = /^(?:[a-z][a-z0-9+.-]*:)?\/\//i;

/** 把后端相对路径拼成绝对地址；已经是绝对地址（http/https/data/file/content）时原样返回。 */
export function toAbsoluteUrl(baseUrl: string | null | undefined, path?: string | null): string {
  const raw = (path ?? '').trim();
  if (!raw) return '';
  if (ABSOLUTE_RE.test(raw) || /^(?:data|file|content|blob):/i.test(raw)) return raw;

  const base = (baseUrl ?? '').trim().replace(/\/+$/, '');
  if (!base) return raw;
  return `${base}${raw.startsWith('/') ? '' : '/'}${raw}`;
}

/** 浏览器上传二进制；原生 FormData 通过 URI 读取本地图片。 */
export async function buildPhotoFormData(uri: string, name: string, web: boolean): Promise<FormData> {
  const form = new FormData();
  if (web) {
    const response = await fetch(uri);
    if (!response.ok) throw new Error('无法读取照片');
    form.append('file', await response.blob(), name);
  } else {
    form.append('file', { uri, type: 'image/jpeg', name } as unknown as Blob);
  }
  return form;
}
