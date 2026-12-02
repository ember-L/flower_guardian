/**
 * 颜色工具：把原语色 + 透明度转成 RN 可用的 rgba 字符串。
 *
 * 独立成无依赖的叶子模块，既方便任何位置按需引用，也便于 node --test 直接单测。
 * 支持 #rgb / #rrggbb / #rrggbbaa 输入（8 位色会先取自身的 alpha 再与 opacity 相乘）。
 */
export function alpha(color: string, opacity: number): string {
  const hex = color.trim().replace('#', '');
  const full = hex.length === 3 || hex.length === 4
    ? hex.split('').map((c) => c + c).join('')
    : hex;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  const baseAlpha = full.length === 8 ? parseInt(full.slice(6, 8), 16) / 255 : 1;
  return `rgba(${r}, ${g}, ${b}, ${baseAlpha * opacity})`;
}
