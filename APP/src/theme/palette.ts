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
  // colors.primary。原值 #f46 在工作区被改成 8 位色 #f33c6ae3（约 89% 不透明），
  // 沿用现状以保持渲染一致；如需恢复纯色改成 '#f46' 即可（会同时影响所有 colors.primary 调用点）。
  brandPrimary: '#f33c6ae3',
  brandPinkLight: '#ff6b88',
  brandPinkDark: '#e6335c',
  brandPinkSoft: '#ff8fa3', // 暗色主题下的 primary
  notificationLight: '#FF6B6B',

  // ── 识别 / 问诊入口的玫瑰色 ─────────────────────────────────────────
  rose: '#B9284D',
  roseDeep: '#824256',
  roseWash: '#FFF6F8',
  roseLine: '#F6DCE3',
  roseTint: '#FBE2E9',
  roseMist: '#FFF0F3',
  roseVeil: '#fff5f7',

  // ── 中性色 ───────────────────────────────────────────────────────────
  white: '#ffffff',
  black: '#000000',
  ink: '#333333',
  inkMuted: '#666666',
  inkFaint: '#999999',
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
  // 百科难度
  difficultyEasy: '#8bc34a',
  difficultyHard: '#ff9800',
  // 天气
  weatherWater: '#3B82F6',
  weatherWind: '#8B5CF6',
  weatherSun: '#F59E0B',
  // 植物类别
  categoryIndoor: '#10b981',
  categorySucculent: '#6366f1',
  categoryFlowering: '#f59e0b',
  categoryHerb: '#0ea5e9',
  // 识别页快捷入口（渐变起点 / 终点）
  quickDiagnose: '#ff9500',
  quickDiagnoseEnd: '#ff6b00',
  quickRecommend: '#af52de',
  quickRecommendEnd: '#8e44ad',
  quickReminder: '#ff2d55',
  quickReminderEnd: '#c0392b',
  quickConsult: '#34c759',
  quickConsultEnd: '#30b350',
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

  // ── 花园主题（玫瑰鼠尾草）────────────────────────────────────────────
  gardenBackground: '#F6F7F2',
  gardenSurface: '#FFFEFA',
  gardenInk: '#202F26',
  gardenMuted: '#536359',
  gardenGreen: '#275840',
  gardenSage: '#E8EFE4',
  gardenLine: '#DFE6DC',
  gardenAlert: '#A33B32',
  gardenOffline: '#80501F',
  gardenFaint: '#F0F4EA',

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