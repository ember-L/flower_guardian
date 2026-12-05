// 识别结果 → 百科条目：先按名字精确命中，再退到包含匹配。
// 识别接口只给名字和置信度，条目要在百科里自己找。
import { getPlants, Plant } from '../services/plantService';

export const normalizePlantName = (value: string) =>
  value.replace(/[\s·・\-_()（）]/g, '').toLowerCase();

/** 用识别出的名字在百科里找最接近的一条；查不到返回 null，不抛错 */
export async function findEncyclopediaMatch(plantName: string): Promise<Plant | null> {
  const keyword = plantName.replace(/[（(].*$/, '').trim();
  if (!keyword) return null;
  try {
    const data = await getPlants({ search: keyword, limit: 5 });
    const items = data.items || [];
    if (items.length === 0) return null;
    const target = normalizePlantName(plantName);
    const exact = items.find((item) => normalizePlantName(item.name) === target);
    if (exact) return exact;
    const normalizedKeyword = normalizePlantName(keyword);
    const contains = items.find((item) => {
      const name = normalizePlantName(item.name);
      return name.includes(normalizedKeyword) || normalizedKeyword.includes(name);
    });
    return contains ?? items[0];
  } catch (error) {
    console.warn('[encyclopediaMatch] 百科匹配失败', error);
    return null;
  }
}
