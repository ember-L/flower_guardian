// 商城列表的纯逻辑：分类、排序、价格与库存文案。
// 不依赖 React Native，便于 node --test 直接回归。

import type { Product } from '../services/storeService';

export type SortKey = 'recommend' | 'price_asc' | 'price_desc' | 'stock_desc';

export const ALL_CATEGORY = '全部';

export const SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: 'recommend', label: '推荐' },
  { key: 'price_asc', label: '价格从低到高' },
  { key: 'price_desc', label: '价格从高到低' },
  { key: 'stock_desc', label: '库存优先' },
];

/** 商品价格是后端 decimal 字符串（"68.00"），展示时去掉无意义的 .00。 */
export function formatPrice(price: string | number | null | undefined): string {
  const value = typeof price === 'number' ? price : Number.parseFloat(String(price ?? ''));
  if (!Number.isFinite(value)) return '--';
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

/** 库存文案与语气：缺货是中性灰，紧张是暖黄，充足是常规绿。 */
export function stockInfo(stock: number | null | undefined): { text: string; tone: 'out' | 'low' | 'ok' } {
  const value = Number.isFinite(stock as number) ? Number(stock) : 0;
  if (value <= 0) return { text: '缺货', tone: 'out' };
  if (value <= 5) return { text: `仅剩 ${value} 件`, tone: 'low' };
  return { text: `库存 ${value}`, tone: 'ok' };
}

/** 后端把卖点存成逗号分隔字符串，这里切成数组并去掉空项。 */
export function parseTags(tags?: string | null): string[] {
  return String(tags ?? '')
    .split(/[,，]/)
    .map((tag) => tag.trim())
    .filter(Boolean);
}

/** 本地筛选：分类 + 关键词（名称、卖点、描述都参与匹配）。 */
export function filterProducts(list: Product[], options: { category?: string; search?: string } = {}): Product[] {
  const category = options.category && options.category !== ALL_CATEGORY ? options.category : '';
  const keyword = (options.search ?? '').trim().toLowerCase();
  return list.filter((product) => {
    if (category && (product.category ?? '') !== category) return false;
    if (!keyword) return true;
    const haystack = [product.name, product.description, product.tags].filter(Boolean).join(' ').toLowerCase();
    return haystack.includes(keyword);
  });
}

/** 本地排序：与后端 sort 参数同名同义，保证前后端口径一致。 */
export function sortProducts(list: Product[], key: SortKey): Product[] {
  const rows = [...list];
  const price = (product: Product) => Number.parseFloat(String(product.price ?? '0')) || 0;
  switch (key) {
    case 'price_asc':
      return rows.sort((a, b) => price(a) - price(b));
    case 'price_desc':
      return rows.sort((a, b) => price(b) - price(a));
    case 'stock_desc':
      return rows.sort((a, b) => (b.stock ?? 0) - (a.stock ?? 0));
    default:
      return rows.sort((a, b) => (b.stock ?? 0) - (a.stock ?? 0) || a.id - b.id);
  }
}

/** 分类 chip：始终以「全部」开头，去重后保持后端返回顺序。 */
export function buildCategoryOptions(categories: string[]): string[] {
  const unique: string[] = [];
  for (const item of categories) {
    const name = String(item ?? '').trim();
    if (name && name !== ALL_CATEGORY && !unique.includes(name)) unique.push(name);
  }
  return [ALL_CATEGORY, ...unique];
}
