/**
 * 颜色原语（Primitive Palette）
 *
 * 这是整个 APP 中**唯一允许出现颜色字面量**（#rgb / #rrggbb / rgba()）的文件。
 * 业务代码请改用语义层：
 * - 通用 UI 色：`colors`（src/constants/theme.ts 或 src/theme/tokens.ts）
 * - 领域色板：src/theme/domain.ts（花盆插画、花园主题、诊断类型、提醒类型…）
 * - 半透明覆盖层：`alpha(palette.xxx, 0.5)`
 * 修改品牌色/主题色时只改本文件，全 APP 同步生效。
 */
export const palette = {
  // ── 品牌粉 ───────────────────────────────────────────────────────────
  brandPink: '#f46', // 品牌主粉：阴影、装饰、通知灯
  // 历史遗留：旧 theme.ts 的阴影写的是 rgba(244,68,102,...)，与 #f46（255,68,102）差 5 个色阶。
  // 为保持渲染完全不变，半透明粉色一律用这个更深的原语。
  brandPinkShadow: '#f44466',
  // colors.primary。必须是 6 位色：全仓 100+ 处用 colors.primary + '15' 这类字符串拼接生成浅底，
  // 8 位色（如旧的 #f33c6ae3）拼出来是 10 位非法值，RN 会静默丢弃整层背景，只剩纯色块。
  brandPrimary: '#ff4466',
  // 粉色「字」：主粉 #ff4466 在白纸上是 3.35:1，只能当大字号和填充色用。
  // 凡是把粉当小字（14pt 以下的链接、标签、次级按钮），都必须降到这一档：
  // #c02848 白纸 5.77 / 画布 5.53 / 玫瑰浅底 5.22 / 玫瑰色块 4.72，全过 4.5:1。
  // 和 #ff4466 同一色相（H≈347°），只是加深，不换颜色。
  brandPinkInk: '#c02848',
  brandPinkLight: '#ff6b88',
  brandPinkDark: '#e6335c',
  brandPinkSoft: '#ff8fa3', // 暗色主题下的 primary
  notificationLight: '#FF6B6B',

  // ── 识别 / 问诊入口的玫瑰色 ─────────────────────────────────────────
  rose: '#FF4466',
  roseDeep: '#b42b56',
  roseWash: '#FFF6F8',
  roseLine: '#F6DCE3',
  roseTint: '#FBE2E9',
  roseMist: '#FFF0F3',
  roseVeil: '#fff5f7',

  // ── 中性色 ───────────────────────────────────────────────────────────
  white: '#ffffff',
  black: '#000000',
  ink: '#333333',
  // 墨色是分级的，不是三种灰。中墨与淡墨都要承载可读的说明文字，
  // 所以两级都必须在白纸、画布与玫瑰浅底上达到 4.5:1：
  // #595959 白底 7.00 / 画布 6.71 / 玫瑰浅底 6.34
  // #6e6e6e 白底 5.10 / 画布 4.89 / 玫瑰浅底 4.62
  // 幽灵墨只留给占位与装饰，不承载信息。
  inkMuted: '#595959',
  inkFaint: '#6e6e6e',
  inkGhost: '#b3b3b3',
  canvas: '#fafafa',
  border: '#eeeeee',
  divider: '#f5f5f5',
  darkCanvas: '#1a1a1a',
  darkSurface: '#2d2d2d',
  darkBorder: '#3d3d3d',

  // ── 状态色 ───────────────────────────────────────────────────────────
  success: '#52c41a',
  successSoft: '#7bc98a',
  successWash: '#f6ffed',
  warning: '#faad14',
  warningSoft: '#ffe58f',
  warningWash: '#fffbe6',
  error: '#ff4d4f',
  errorWash: '#ffccc7',
  info: '#007aff',
  infoWash: '#e6f2ff',
  // 健康状态标签的字色：与各自的浅底配对，均 ≥4.5:1
  healthGoodInk: '#1f6b3a', // successWash 5.9
  healthFairInk: '#8a5a00', // warningWash 5.2
  healthSickInk: '#8f2f28', // alertWash 6.4

  // ── 业务语义色 ───────────────────────────────────────────────────────
  // 诊断类型
  diagnosisDisease: '#faad14',
  diagnosisInsect: '#ff4d4f',
  diagnosisPlant: '#52c41a',
  // 病虫害严重度
  severityHigh: '#e94b52',
  severityMedium: '#f5a623',
  severityLow: '#7ed321',
  // 养护提醒类型
  reminderWater: '#0891B2',
  reminderFertilize: '#059669',
  reminderPrune: '#F59E0B',
  // 天气读数（首页天气条）：水、风、日三个读数图标。
  // 这是首页唯一允许出现的非品牌色相——天气是外部世界，不是本产品。
  // 只给图标上色，不给文字：文字一旦变蓝变黄，这一块就成了第二套 UI。
  weatherWater: '#3B82F6',
  weatherWind: '#38BDF8',
  weatherSun: '#F59E0B',
  // 百科难度（只留「高级」这一个端点；低难度用中性墨色，见 domain.ts 的 difficultyColors）
  difficultyHard: '#ff9800',
  // 拍摄页（深色相机）
  cameraSurface: '#111014',
  cameraPill: '#E1DDE3',
  cameraError: '#FFB7C7',
  cameraChip: '#FFFFFF1F',
  // 启动页
  launchInk: '#203A28',
  // 弹层 / 遮罩
  scrimShorthand: '#0008', // 4 位十六进制黑（约 53% 不透明），保留原始写法
  shellInk: '#14100E',

  // ── 植物专属绿 ───────────────────────────────────────────────────────
  // 绿色只属于植物本身：花叶图标、花盆插画、设备在线状态。
  // 界面结构（页面底、卡片、描边、chip、按钮、链接、Tab）一律用上面的纸与粉，
  // 不再有「花园专用」的一套独立配色——那是植物插画漏进了 UI 骨架。
  gardenGreen: '#275840',
  gardenAlert: '#A33B32',
  // 越界读数的浅底。赭红 #A33B32 铺满会喧宾夺主，只在需要立刻看见的那一格垫一层
  alertWash: '#FBF1EF',
  gardenOffline: '#80501F',

  // ── 花盆卡片釉色 ─────────────────────────────────────────────────────
  potAccentFig: '#C57A55',
  potAccentPothos: '#D9D4C7',
  potAccentSnake: '#9AA894',
  potAccentSucculent: '#B9AE96',
  potAccentFlower: '#D98F7A',
  potAccentFern: '#8FA08A',
  potAccentEmpty: '#B9A99A',
  potGradientFrom: '#F6F8F3',
  potGradientTo: '#E7ECE1',

  // ── 花盆插画釉面渐变（浅 / 中 / 深）──────────────────────────────────
  glazeFig: ['#F1AB7B', '#C77A55', '#854732'],
  glazePothos: ['#FFFBEB', '#DBD6C2', '#A49D87'],
  glazeSnake: ['#D3D9C1', '#9CA88D', '#596654'],
  glazeSucculent: ['#E6D4AD', '#B9A17A', '#7F654B'],
  glazeFlower: ['#F7C3AA', '#D6907B', '#9C574E'],
  glazeFern: ['#BDCFBA', '#829C89', '#45665B'],
  glazeEmpty: ['#F1AB7B', '#C77A55', '#854732'],

  // ── 花盆插画：通用 ───────────────────────────────────────────────────
  artShadow: '#28392B',
  artSheen: '#FFF3D9',
  artSheenSoft: '#FFF2D8',
  artSoil: '#51392E',
  artSoilRim: '#70503C',
  artSoilGrain: '#D0A882',

  // ── 花盆插画：琴叶榕 ─────────────────────────────────────────────────
  figStem: '#655A3B',
  figStemLight: '#B59A5D',
  figLeaf1: '#35634D',
  figLeaf2: '#497C54',
  figLeaf3: '#2C5D49',
  figLeaf4: '#3A7358',
  figLeaf5: '#6E965D',
  figLeaf6: '#4B7B52',
  figLeafShade: '#E0E7AB',
  figLeafVein: '#DFE4A7',

  // ── 花盆插画：绿萝 ───────────────────────────────────────────────────
  pothosVine: '#577C49',
  pothosStem: '#61834E',
  pothosLeaf1: '#44794B',
  pothosLeaf2: '#3D714E',
  pothosLeaf3: '#5C8753',
  pothosLeaf4: '#4D8954',
  pothosLeaf5: '#739B5D',
  pothosLeaf6: '#487950',
  pothosLeaf7: '#648F54',
  pothosLeaf8: '#39724E',
  pothosLeaf9: '#3D784B',
  pothosLeaf10: '#578A50',
  pothosLeaf11: '#79A15C',
  pothosLeafGlow: '#D6DC87',
  pothosLeafVein: '#E4E9A9',

  // ── 花盆插画：虎皮兰 ─────────────────────────────────────────────────
  snakeBlade1: '#366F57',
  snakeBlade2: '#285B48',
  snakeBlade3: '#467E61',
  snakeBlade4: '#558360',
  snakeBlade5: '#4D8261',
  snakeBlade6: '#5A9270',
  snakeBladeEdge: '#B9C47A',
  snakeBladeShade: '#9FBC80',
  snakeBladeVein: '#B9CF88',

  // ── 花盆插画：多肉 ───────────────────────────────────────────────────
  succulentLeaf1: '#7C9D7B',
  succulentLeaf2: '#85A386',
  succulentLeaf3: '#9FB58F',
  succulentLeaf4: '#76987E',
  succulentLeaf5: '#678D75',
  succulentLeaf6: '#ABC39F',
  succulentLeaf7: '#A1BEA1',
  succulentLeaf8: '#91B194',
  succulentLeaf9: '#C0CAA3',
  succulentLeafEdge: '#425C48',
  succulentLeafShine: '#FFF1C9',
  succulentLeafTip: '#DC9C85',
  succulentLeafVein: '#FFF7DC',

  // ── 花盆插画：玫瑰 ───────────────────────────────────────────────────
  rosePetal1: '#AF534E',
  rosePetal2: '#EDA996',
  rosePetal3: '#D77E70',
  rosePetal4: '#F3AC9C',
  rosePetal5: '#C1685B',
  rosePetal6: '#FFC9B2',
  rosePetal7: '#AA5349',
  roseLeaf: '#517B56',
  roseLeafVein: '#B2BF78',
  flowerStem: '#577851',
  flowerBud: '#CB796B',
  flowerBudLeaf: '#668358',

  // ── 花盆插画：蕨类 ───────────────────────────────────────────────────
  fernFrond1: '#719362',
  fernFrond2: '#5E8A61',
  fernFrond3: '#426E55',
  fernFrond4: '#3D735A',
  fernFrond5: '#79A66C',
  fernFrond6: '#5F935E',
  fernStem: '#506D4B',
  fernVein: '#D1DC9C',

  // ── 花盆插画：空盆 ───────────────────────────────────────────────────
  emptyRing: '#AD7D59',
  emptyPlus: '#925F43',
} as const;

export type Palette = typeof palette;