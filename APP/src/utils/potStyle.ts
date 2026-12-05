// 首页花盆的 6 类植物样式：plant_style 优先，名称关键词兜底
export type PlantStyle = "fig" | "pothos" | "snake" | "succulent" | "flower" | "fern";

export const STYLE_KINDS: PlantStyle[] = ["fig", "pothos", "snake", "succulent", "flower", "fern"];

export const STYLE_LABELS: Record<PlantStyle, string> = {
  fig: "大叶观叶",
  pothos: "垂吊藤蔓",
  snake: "直立剑叶",
  succulent: "多肉莲座",
  flower: "开花植物",
  fern: "蕨类细叶",
};

// 先匹配具体品种，避免「石莲花」落入宽泛的「花」。
const STYLE_RULES: Array<{ kind: PlantStyle; re: RegExp }> = [
  { kind: "succulent", re: /(多肉|玉露|石莲|仙人掌|芦荟|熊童子|桃蛋|长寿花)/ },
  { kind: "fern", re: /(蕨|文竹|竹芋)/ },
  { kind: "snake", re: /(虎皮兰|虎尾兰|龙血树|剑叶)/ },
  { kind: "pothos", re: /(绿萝|常春藤|吊兰|藤|蔓|垂吊)/ },
  { kind: "fig", re: /(龟背竹|琴叶榕|橡皮树|榕|大叶)/ },
  { kind: "flower", re: /(花|月季|玫瑰|茉莉|栀子|蝴蝶兰|君子兰|文心兰|菊|绣球|三角梅)/ },
];

export function normalizeStyle(value: string | null | undefined): PlantStyle | null {
  if (!value) return null;
  const style = String(value).trim().toLowerCase();
  return (STYLE_KINDS as string[]).includes(style) ? (style as PlantStyle) : null;
}

export function matchPlantStyle(name: string): PlantStyle | null {
  return STYLE_RULES.find(rule => rule.re.test(name))?.kind ?? null;
}

export function kindFor(name: string, index = 0): PlantStyle {
  // index 保留兼容老调用方；兜底改为确定性哈希，同名永远同一类
  void index;
  const text = (name || "").trim();
  const match = matchPlantStyle(text);
  if (match) return match;
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
  return STYLE_KINDS[h % STYLE_KINDS.length];
}
