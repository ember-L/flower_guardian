---
name: 护花使者 Flower Guardian
description: 面向养花小白的植物管家 App —— 识别、花园、提醒、诊断、百科在同一条照护生命线上。
colors:
  primary: "#ff4466"
  petal-pink: "#f46"
  petal-pink-shadow: "#f44466"
  petal-pink-light: "#ff6b88"
  petal-pink-deep: "#e6335c"
  petal-pink-soft: "#ff8fa3"
  petal-pink-ink: "#c02848"
  garden-green: "#275840"
  garden-alert: "#A33B32"
  garden-offline: "#80501F"
  rose-entry: "#B9284D"
  rose-deep: "#824256"
  rose-wash: "#FFF6F8"
  rose-line: "#F6DCE3"
  rose-tint: "#FBE2E9"
  rose-mist: "#FFF0F3"
  success: "#52c41a"
  success-wash: "#f6ffed"
  warning: "#faad14"
  warning-wash: "#fffbe6"
  error: "#ff4d4f"
  error-wash: "#ffccc7"
  info: "#007aff"
  info-wash: "#e6f2ff"
  diagnosis-disease: "#faad14"
  diagnosis-insect: "#ff4d4f"
  diagnosis-plant: "#52c41a"
  severity-high: "#e94b52"
  severity-medium: "#f5a623"
  severity-low: "#7ed321"
  reminder-water: "#0891B2"
  reminder-fertilize: "#059669"
  reminder-prune: "#F59E0B"
  difficulty-easy: "#8bc34a"
  difficulty-hard: "#ff9800"
  weather-water: "#3B82F6"
  weather-wind: "#8B5CF6"
  weather-sun: "#F59E0B"
  category-indoor: "#10b981"
  category-succulent: "#6366f1"
  category-flowering: "#f59e0b"
  category-herb: "#0ea5e9"
  pot-porcelain: "#F6F8F3"
  pot-porcelain-edge: "#E7ECE1"
  white: "#ffffff"
  canvas: "#fafafa"
  border: "#eeeeee"
  divider: "#f5f5f5"
  ink: "#333333"
  ink-muted: "#595959"
  ink-faint: "#6e6e6e"
  ink-ghost: "#b3b3b3"
  black: "#000000"
typography:
  display:
    fontSize: "28px"
    fontWeight: 700
    lineHeight: "34px"
    letterSpacing: "0.2px"
  headline:
    fontSize: "24px"
    fontWeight: 700
    lineHeight: "30px"
  title:
    fontSize: "20px"
    fontWeight: 600
    lineHeight: "28px"
  subhead:
    fontSize: "18px"
    fontWeight: 600
    lineHeight: "24px"
  bodyLarge:
    fontSize: "16px"
    fontWeight: 400
    lineHeight: "24px"
  body:
    fontSize: "14px"
    fontWeight: 400
    lineHeight: "22px"
  label:
    fontSize: "12px"
    fontWeight: 500
    lineHeight: "16px"
    letterSpacing: "0.3px"
  caption:
    fontSize: "11px"
    fontWeight: 400
    lineHeight: "15px"
  navigation:
    fontSize: "11px"
    fontWeight: 500
    lineHeight: "14px"
rounded:
  none: "0px"
  sm: "8px"
  md: "12px"
  control: "14px"
  lg: "16px"
  soft: "18px"
  xl: "20px"
  xxl: "24px"
  xxxl: "32px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "20px"
  xl: "24px"
  xxl: "32px"
  xxxl: "48px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.white}"
    rounded: "{rounded.control}"
    typography: "{typography.title}"
    padding: "16px 20px"
    height: "52px"
  button-primary-pressed:
    backgroundColor: "{colors.petal-pink-deep}"
    textColor: "{colors.white}"
    rounded: "{rounded.control}"
  button-link:
    textColor: "{colors.petal-pink-ink}"
    typography: "{typography.body}"
    padding: "8px 0"
  input-field:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    typography: "{typography.body}"
    padding: "0 16px"
    height: "50px"
  card-pot:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.xxl}"
    padding: "14px 24px"
  card-modal:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.xxl}"
    padding: "20px"
    width: "340px"
  chip-status:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink-muted}"
    rounded: "{rounded.pill}"
    typography: "{typography.caption}"
    padding: "0 9px"
    height: "24px"
  tab-bar:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink-faint}"
    typography: "{typography.navigation}"
    height: "64px"
  skeleton-block:
    backgroundColor: "{colors.border}"
    rounded: "{rounded.sm}"
---

# Design System: 护花使者 Flower Guardian

## Overview

**Creative North Star: "南向窗台（The Sunlit Windowsill）"**

城市租房里的一扇南向窗台：光是真的、植物是真的、界面只是窗台边那本随手可翻的养护手册。整套视觉都从这句话长出来——植物插画与照片是画面主角，界面主动退到背景板的亮度上，用米白与浅粉的纸感承托，而不是用深色 UI 抢戏。用户打开 App 的第一秒要看到「我的植物现在怎么样」，而不是「这个 App 设计得真复杂」。

情绪是明亮、松弛、被照顾的，不是诊所式的紧张，也不是手账式的怀旧。信息密度按「一屏一件事」控制：花盆卡一屏一盆，识别入口一屏一个动作，花园按位置分区。当信息必须变密（订单、诊断历史、提醒列表）时，密度靠留白和分隔线的呼吸感解决，不靠加深边框或降级字号。

已确认的视觉反参考：深色科技仪表盘、玻璃拟态浮层、渐变霓虹按钮、社区晒图式的卡片瀑布流。玫瑰色重品牌化（见 Colors 末节「目标态」）与深色主题都还是规划，不是现状。

**Key Characteristics:**
- 纸白底 + 花瓣粉主行动 + 植物绿只留给植物，三色分工从不互相越界。
- 一屏一焦点：主视觉（花盆插画、识别大按钮、天气条）永远只有一个。
- 圆角偏大、边框极浅，层级靠表面色差与「粉色很轻的光」表达，不靠重阴影。
- 中文界面、系统字体、语法直白；数字用等宽数字（tabular-nums）对齐。
- 触控尺寸从不低于 44pt，底部主行动（首页按钮）做成凸起的 64pt 圆钮。

## Colors

一套「纸上的花园」：粉是做决定的颜色，绿是植物自己的颜色，其余全是纸与墨。

### Primary
- **主色·花瓣粉（primary · #ff4466）**：所有主行动按钮、Tab 选中态、可点文字的底色或字色。必须是**六位**十六进制：全仓 100+ 处用 `colors.primary + '15'` 这类字符串拼接生成浅底，八位色（旧值 #f33c6ae3）拼出来是十位非法值，RN 静默丢弃整层背景，浅底全部消失，只剩纯色块。它略深于 #f46，是为了让白字压在实心按钮上仍然过 4.5:1。
- **花瓣粉（petal-pink · #f46）**：品牌最纯的那一点粉。用于图标强调、选中态描边、通知小灯、需要「一眼认出是护花使者」的地方。
- **粉影（petal-pink-shadow · #f44466）**：历史遗留的 `rgba(244, 68, 102, ...)` 补偿色，仅用于半透明粉色阴影与按压底色。它和 #f46 差 5 个色阶，不要互换。
- **浅花瓣粉（petal-pink-light · #ff6b88）** / **深花瓣粉（petal-pink-deep · #e6335c）** / **柔花瓣粉（petal-pink-soft · #ff8fa3）**：暗色主题的主色、按下态、以及不需要抢眼的粉色点缀。
- **粉墨（petal-pink-ink · #c02848）**：粉色的**字**。主粉 #ff4466 压在纸白上只有 3.35:1（画布 3.21 / 玫瑰浅底 3.03 / 玫瑰色块 2.74），只够当 ≥20pt 的实心按钮白字和图形描边；凡是把粉当 14pt 以下的小字（链接、次级按钮、标签、当前 Tab），一律降到这一档：#c02848 白纸 5.77 / 画布 5.53 / 玫瑰浅底 5.22 / 玫瑰色块 4.72，全部过 4.5:1。它和 #ff4466 是同一色相（H≈347°）只是加深，不是第二种粉。

### Secondary
绿色不是第二套 UI 配色，是植物自己的颜色——它只长在植物上。
花园页和首页、商城、个人中心共用同一套纸白 + 花瓣粉：页面底是 canvas，卡片是 white，按钮和选中态是 primary，小字用 primaryInk，页头用 rose-mist 浅底。花园没有「自己的皮」。
- **植物绿（garden-green · #275840）**：只用于三处——花叶图标（Flower2 / Leaf / Sprout）、花盆插画、设备在线状态。它是「这株植物是活的」的唯一信号。
- **警报赭红（garden-alert · #A33B32）** / **离线棕（garden-offline · #80501F）**：缺水、离线等植物异常，刻意不用全局 error 红，避免与「删除 / 失败」混淆。

### Tertiary
状态与领域语义色。它们成对出现（色 + 同色系浅底），且只在对应的业务语境里使用。
- **玫瑰入口（rose-entry · #B9284D）** / **深玫瑰（rose-deep · #824256）**：识别入口、相机页、诊断页的题眼红，比主色更沉、更像真实玫瑰。
- **玫瑰纸（rose-wash · #FFF6F8）** / **玫瑰线（rose-line · #F6DCE3）** / **玫瑰晕（rose-tint · #FBE2E9）** / **玫瑰雾（rose-mist · #FFF0F3）**：识别与诊断流程里的浅底。
- **成功绿（success · #52c41a，底 success-wash · #f6ffed）**、**警示黄（warning · #faad14，底 warning-wash · #fffbe6）**、**错误红（error · #ff4d4f，底 error-wash · #ffccc7）**、**信息蓝（info · #007aff，底 info-wash · #e6f2ff）**：系统级反馈。
- **诊断三角（diagnosis-disease #faad14 / diagnosis-insect #ff4d4f / diagnosis-plant #52c41a）**：病害、虫害、健康三类检测框与标签。
- **严重度（severity-high #e94b52 / severity-medium #f5a623 / severity-low #7ed321）**：诊断结果与病虫害记录。
- **提醒（reminder-water #0891B2 / reminder-fertilize #059669 / reminder-prune #F59E0B）**：浇水、施肥、修剪三种任务色，是列表里唯一的彩色元素。
- **难度（difficulty: beginner 幽灵墨 / elementary 中墨 / intermediate 警示黄 / advanced 深橙 / expert 错误红）**：难度是**顺序**不是**状态**，所以是一条约等于灰阶的单调阶梯，只在两端（中/高级）着色；早期用绿→橙会被读成「健康→危险」。
- **天气（weather-water #3B82F6 / weather-wind #38BDF8 / weather-sun #F59E0B）**：天气详情里的三个读数图标，是首页唯一允许出现的非品牌色相（它是外部世界，不是本产品）。只给图标上色，读数文字仍用墨色与玫瑰深色；紫罗兰不属于这套色板。
- **植物类别（category-indoor / -succulent / -flowering / -herb）**：只在**植物插画与照片占位**里做底，不再给「室内 / 多肉」这类标签上色——标签上色等于在首页摆第二套色卡。
- **陶盆双色（pot-porcelain #F6F8F3 到 pot-porcelain-edge #E7ECE1）**：花盆卡插画背后的极浅渐变，只做背光，不做装饰。

### Neutral
纸、墨与线。整套界面九成的面积由这几个值构成。
- **纸白（white · #ffffff）**：卡片、底栏、弹窗的实体表面。
- **背景纸（canvas · #fafafa）**：页面底。与 white 的差值刻意只有一点点——分层的暗示而不是分离。
- **描边灰（border · #eeeeee）** / **分隔灰（divider · #f5f5f5）**：1px 线、输入框描边、骨架屏底、禁用按钮底。
- **墨黑（ink · #333333）**：标题与正文。
- **中墨（ink-muted · #595959）** / **淡墨（ink-faint · #6e6e6e）** / **幽灵墨（ink-ghost · #b3b3b3）**：次要说明、占位符、未选中态、星级里的空星。前两级是要被人读的说明文字，所以在纸白、画布与玫瑰浅底上都要过 4.5:1 —— 旧的 #666666 / #999999 在白底只有 5.74 / 2.85，#999 那一级根本没达标。幽灵墨只留给占位与装饰，不承载信息。
- **纯黑（black · #000000）**：阴影色与 50% 遮罩底，从不用于文字。

### 目标态（规划中，未落地，禁止当作现状使用）
`APP/DESIGN.md` 的 2.2 / 2.3 节记录了一套以 #C23B69 为主色的玫瑰重品牌体系（background #FCFAFB、primary #C23B69、primary-dark #AE2858、brand-ink #A62D58、hero-ink #84294C、text #3E3C3E、text-secondary #6C6268、text-tertiary #756A70、border #EFE6EA，以及成功 #396443 / #E6F3E8、警示 #865514 / #FFF2DA、错误 #A63042 / #FDE9EC、信息 #355A85 / #E7EFFA），并附有对比度实测（白字 / #C23B69 = 5.09:1、#AE2858 = 6.47:1）。**这套值当前一行代码都没有渲染**，因此不进入上方 token。若要做品牌升级，改动点是 `APP/src/theme/palette.ts` 的 primary 族与中性族，其余语义映射会自动跟随；切换前需按 DESIGN.md 2.4 的对比度表逐对复核。

### Named Rules
**The One Voice Rule.** 花瓣粉只属于「现在可以做的事」：主按钮、选中态、可点文字、当前 Tab。同一屏里带粉的可点元素不超过 3 个，粉色覆盖面积不超过一成。它的稀缺就是它的音量。

**The Pink Has Two Voices Rule.** 粉色分「填」与「写」两档，不能混用：`colors.primary`（#ff4466）是填充与大字号，`colors.primaryInk`（#c02848）是所有小字号的粉。小字用浅粉就是不可读——3.35:1 骗得过眼睛，骗不过灰阶。改粉时两档一起改，只改一档等于把可读性重新弄坏。

**The Green Is The Plant Rule.** 绿色只能长在植物上：花叶图标、花盆插画、设备在线状态。页头面板、卡片、描边、chip、按钮、链接、Tab、图表条一律用纸白与花瓣粉——绿色一旦爬上 UI 骨架，植物就失去了「它是活的」这个信号，因为一株绿按钮和一株绿植物在余光里长得一模一样。花园页不是另一套皮肤，是同一个 App 里的一页。

**The Paired Wash Rule.** 每个语义色必须带着自己的浅底成对出现（success 配 success-wash、warning 配 warning-wash、error 配 error-wash、info 配 info-wash）。禁止把状态色当浅底用，也禁止用中性灰给状态做底。

**The Six-Digit Rule.** 所有暴露给组件拼接的色值必须是六位十六进制。代码里有 100+ 处 `colors.X + '20'` 这种字符串拼浅底，八位色会拼出十位非法值并被 RN 静默丢弃——浅底不报错、只是不出现。要透明度就用 `alpha(色值, 0.12)`，不要手拼后缀。

**The One Voice, Not Four Rule.** 一屏之内的动作只能有一个颜色。同一组入口（快捷功能、筛选 chip、Tab）共用同一个动作色，靠图标与文字区分，不靠色相区分；四个入口四种渐变等于四种声音，谁的音量都不够。

## Typography

**Display Font:** 系统默认（iOS: SF Pro / PingFang SC；Android: Roboto / Noto Sans SC），不加载自定义字体。
**Body Font:** 同上。
**Label/Mono Font:** 系统等宽，仅订单号与 AI 问诊的消息元信息使用 `monospace`；数字读数用 `fontVariant: ['tabular-nums']`。

**Character:** 一套字重、一套字体，靠字号和字重拉层级。中文正文在 14px 上最稳，标题靠 600/700 变重而不是变大；等宽数字让花盆读数、价格、倒计时在刷新时不跳动。

### Hierarchy
九个角色，全部落在代码里 `APP/src/theme/tokens.ts` 的 `typography`，界面只允许引用角色（`...typography.body`）或角色的字号（`typography.body.fontSize`），不再写字面量。

- **Display**（700，28/34，字距 +0.2）：一屏只有一个——花盆卡的植物名、登录/注册页标题、识别页 hero、花园页页头。
- **Headline**（700，24/30）：页面级标题（商城、订单、地址、购物车、提醒、推荐）、统计大数、商品价格与结果主标题。
- **Title**（600，20/28）：分区标题、弹窗标题、商品名、子页面顶栏标题。
- **Subhead**（600，18/24）：列表分区标题、识别结果标题、紧凑二级标题。
- **Body Large**（400，16/24）：输入框（iOS 16px 起才不自动放大）、空态主文案、按钮文案、需要更大字号的正文。
- **Body**（400，14/22）：主力正文；中文 14px 配 22 行高（1.57 倍），单行不超过约 22 个汉字。
- **Label**（500，12/16，字距 +0.3）：字段标签、芯片、Tab、小号胶囊按钮。
- **Caption**（400，11/15）：传感器读数标题、时间戳、辅助说明、页脚提示。11 是下限。
- **Navigation**（500，11/14）：底部 Tab 文案，只此一处。

### Named Rules
**The Two-Weight Rule.** 正文只用 400，交互与标题只用 500/600/700。800 只允许出现在启动页与营销位的超大数字上，200 只允许出现在装饰性大字上。禁止用 300 或 900 制造中间态。全仓已无 800/200 的常规界面用法。

**The Shrink-The-Label Rule.** 空间不够时先压 caption 与 label 的字距和行高，绝不压 body 字号。body 在任何情况下不低于 13px；表单输入从 16px 起，避免 iOS 自动放大页面。

**The One Ladder Rule.** 只存在一条字号阶梯：11 / 12 / 14 / 16 / 18 / 20 / 24 / 28。18 只服务 subhead，不进数值阶梯。9、10、11.5、12.5、13.5 这类半像素与一次性尺寸已经清零——再出现就是回归。

**The Capped Chrome Rule.** 定高容器里的文字（芯片 24、花盆卡页脚 28、底栏 64、徽标）必须带 `numberOfLines={1}` 与 `maxFontSizeMultiplier={textScale.chrome}`（1.2）；标签与 Tab 用 `textScale.label`（1.3）。正文与标题不设上限，保留完整 Dynamic Type。

## Layout

4pt 的节奏，20pt 的页边距，640pt 的内容上限。

- **水平页边距：** 页面级用 `spacing.lg`（20px），卡片内边距用 `spacing.md`（16px）；全仓实测中这两个值是压倒性的主力（20px 56 次、16px 63 次）。
- **内容上限：** 列表与详情页内容区 `maxWidth: 640` 并居中（花园列表、植物详情），平板上不会拉成一条长线；弹窗与浮层统一 `maxWidth: 340`。
- **垂直节奏：** 区块间距 24/32，卡内条目 8/12/16；不用 1px 边框分隔同级条目，用留白与每 16px 一次的分隔线（divider）。
- **底部安全区：** 底栏高度 64px，另加 `insets.bottom + 8`（iOS）或 8px（Android）；子页面隐藏底栏并整页可滑回。
- **主行动位置：** 底部 Tab 栏中央的「首页」是 64×64 的凸起圆钮，向上超出栏体 10px；这是全场唯一的凸起元素。
- **一屏一件：** 花盆卡一屏一盆（横向分页，右上角显示 n/总数），识别入口一屏一个大按钮加四个快捷入口，不堆叠第二个焦点。

### Named Rules
**The 20/16 Rule.** 页面留 20，卡片留 16。看到 18 或 22 的页边距就是错的——那是随手写的数。

**The 640 Rule.** 任何纵向滚动的内容都必须有 640px 的上限并居中；全宽只允许给背景色、分隔线与横向滚动的卡片流。

## Elevation & Depth

混合式：容器用中性黑阴影表示「浮起来了」，可点的东西才配得上粉色光。系统里没有第三种阴影——没有内阴影、没有彩色描边阴影、没有多层叠加。表面本身用 white 与 canvas 的极小色差分层，阴影只是补充。

### Shadow Vocabulary
- **卡片浮起**（`0 4px 16px rgba(0,0,0,0.06)`，elevation 3）：普通卡片、弹窗卡、需要从纸面抬起的容器。
- **轻浮起**（`0 2px 12px rgba(0,0,0,0.04)`，elevation 1）：贴纸式的小块、次要容器。
- **主行动光**（`0 4px 20px rgba(244,68,102,0.15)`，elevation 6）：主按钮、可点卡片。粉色光是「这里能按」的信号。
- **强行动光**（`0 8px 24px rgba(244,68,102,0.2)`，elevation 10）：底部凸起的首页按钮，以及需要最高优先级的单一行动。
- **花盆卡光**（`0 10px 22px rgba(244,68,102,0.14)`，elevation 8）：首页花盆卡专用，比主行动光更散、更柔，因为卡片面积大。
- **贴边底栏**（`0 -4px 16px rgba(0,0,0,0.06)`，elevation 8）：底栏用反向（负 y）阴影贴住屏幕边缘，向上投影。
- **遮罩**（`rgba(0,0,0,0.5)`；相机页 `rgba(20,16,14,0.42)`）：Modal 与相机浮层的背景压暗。

### Named Rules
**The Pink-Light Rule.** 粉色阴影只属于可点元素，且只在默认态出现；一旦按钮进入禁用态，阴影必须归零（`shadowOpacity: 0`），颜色退到 border 灰。不可点的东西用黑阴影，永远。

**The Flat-At-Rest Rule.** 静态信息块平铺，不加阴影。阴影是「这个能按」或「这个浮在上面」的语法，不是装饰。

## Shapes

圆角是这套界面最重要的形状语言：大圆角表达柔和与可托付，胶囊表达「这是一个标签而不是按钮」，圆形表达「一盆植物」。

- **卡片与弹窗：** 24px（`rounded.xxl`），内部再嵌套的图片容器用 16 到 20px。
- **按钮与输入框：** 14px（`rounded.control`）——这是全仓出现最多的控制件圆角（27 次），但 `APP/src/theme/tokens.ts` 的圆角阶梯里还没有这一档。
- **小控件：** 芯片与状态胶囊用全圆（`rounded.pill`）；图标按钮用 12px 或正圆。
- **植物与花盆：** 正圆。120px 的植物图、64px 的首页钮、30px 的分页按钮、6px 的状态点，全部是圆。
- **描边：** 1px，颜色 border（#eeeeee）。不做双线、不做虚线框、不做 2px 强调描边；强调靠底色和字重。
- **裁剪：** 卡片内容一律 `overflow: hidden` 裁进圆角（花盆卡的插画、图片容器），避免子元素溢出圆角。

已知漂移：代码里 14px 与 18px 两个圆角出现频率很高（27 次与 15 次），但 tokens 的 borderRadius 阶梯只有 8 / 12 / 16 / 20 / 24 / 32。新增界面请优先用现有阶梯；若要保留 14 / 18，应把这两个档位补进 tokens，而不是继续写裸数字。

### Named Rules
**The 20-First Rule.** 拿不准圆角时用 20（`rounded.xl`）。只有卡片与弹窗才升到 24，只有控制件才降到 14 或 12。

## Components

### Buttons
- **Shape:** 控制件圆角（14px），高度 50 到 56px，全宽铺满内容区。
- **Primary:** 花瓣粉底（`{colors.primary}`）加纸白字，16/24、600，按压时降到深花瓣粉并轻微下沉（`activeOpacity 0.8`）；默认带粉色光（`0 4px 20px rgba(244,68,102,0.15)`）。禁用态换 border 灰底、白字、阴影归零。
- **Hover / Focus:** RN 无 hover；触摸反馈统一 `activeOpacity 0.7 到 0.8`，卡片类用 `transform: scale(0.994)` 做极轻的按压反馈。
- **Secondary / Ghost:** 文字链接用**粉墨**字（`colors.primaryInk`，小字必须过 4.5:1），无底无框（15/600）；次要行动用 1px border 描边加纸白底加粉墨字（高 28 到 36px 的小号胶囊按钮，如花盆卡页脚的「添加」）。描边本身仍可用 `colors.primary`——线只算图形，3:1 就够。

### Chips
- **Style:** 半透明白底（`rgba(255,255,255,0.75)`）加中墨字（caption 11px）、全圆角、高 24px、内距 9px；前面常挂一个 6px 圆点表示状态，点色取自状态语义。芯片文字必须 `numberOfLines={1}` 加 `maxFontSizeMultiplier={textScale.chrome}`。
- **State:** 芯片不是按钮——不可点、不带阴影、不带描边。需要可点时升级为小号胶囊按钮。

### Cards / Containers
- **Corner Style:** 24px，内容裁剪进圆角。
- **Background:** 纸白（white）；页面底为背景纸（canvas）。花园页也是这一套——页面底仍是 canvas，只有页头面板用玫瑰浅底（rose-mist）把「我的花园」四个字托起来。
- **Shadow Strategy:** 见 Elevation——普通卡片黑 4%/16px，可点卡片粉 14%/22px。
- **Border:** 卡片之间不用边框，只用阴影与留白；卡内分区用 1px border 横线。
- **Internal Padding:** 16px 为默认，大卡片 20 到 24px；卡内条目间距 8 到 14px。

### Inputs / Fields
- **Style:** 纸白底、1px border 描边、14px 圆角、高 50px；左侧常有 50×50 的主色浅底图标块（`colors.primary + '10'`，即主色 6% 透明度）。
- **Focus:** 无原生 focus 环，靠 `KeyboardAvoidingView` 保证键盘弹出时字段可见；错误以 Alert 文本提示，不在输入框上变红边。
- **Error / Disabled:** 禁用态降不透明度（0.4 到 0.7），不改变底色；占位符用 ink-faint。

### Navigation
- **Style:** 底部五格，纸白底、1px border 顶部线、`0 -4px 16px rgba(0,0,0,0.06)` 反向阴影，高度 64px 加安全区。未选中图标与文字为 ink-faint；选中时图标用 `colors.primary`（图形，3:1 够），文字用 `colors.primaryInk`（11pt 小字，必须 4.5:1）。
- **中央凸起：** 「首页」是 64×64 的正圆粉钮，内部 24px 白色图标，向上凸出 10px，带 `0 8px 24px rgba(244,68,102,0.2)`。
- **Typography:** `typography.navigation`（11/14/500），图标与文字间距 2px；选中态只换色，不换字号、不加粗。文字单行并限制 `maxFontSizeMultiplier`，底栏不能因系统字号变高。
- **Sub-pages:** 进入子页面时隐藏底栏，支持左滑返回（SwipeBackWrapper），Android 硬件返回先走页面栈再退 App。

### Signature Components
- **花盆卡（PotCard）：** 首页的主角。上半部是 200px 宽的 3D 倾斜植物插画（`perspective 760 / rotateY -9deg / rotateZ -1.2deg`）叠在极浅的陶盆渐变上，右上角浮动分页器；下半部是标题行（盆数加添加入口）、状态芯片、植物名（display 28/700）、盆名、传感器四格（等宽数字，越界读数变 error 红）。整卡可点，按压时 `scale(0.994)` 加粉色浅底。
- **识别入口（IdentifyEntry）：** 玫瑰色大按钮加四个快捷入口（诊断 / 推荐 / 提醒 / 问诊），四个入口共用同一个动作色：图标用 12% 主色浅底加主色图标，不再各配一套渐变。四个不同渐变会把「现在能做哪件事」拆成四种颜色去读，违反 The One Voice Rule；统一后这一整块才是一个重心，而不是四个重心。
- **骨架屏（SkeletonBlock）：** border 灰底加 8px 圆角，透明度在 0.45 到 1 之间呼吸（720ms 循环）；系统开启「减弱动态效果」时固定在 0.6 不闪。

### Named Rules
**The Chip Is Not A Button Rule.** 芯片不可点。要可点就做成小号胶囊按钮（描边加浅底），两者视觉必须能一眼区分。

**The One Raised Thing Rule.** 底部中央的 64px 圆钮是全局唯一的凸起元素。任何页面、任何弹窗都不得再增加第二个向上凸出的圆钮或悬浮球。

## Do's and Don'ts

### Do:
- **Do** 把粉色留给「现在能做的事」，一屏带粉的可点元素不超过 3 个、覆盖面积不超过一成（The One Voice Rule）。
- **Do** 让每个语义色带着自己的浅底成对出现，并只用在该语义的语境里。
- **Do** 用 20px 页面边距与 16px 卡片内边距；给纵向内容加 `maxWidth: 640` 居中。
- **Do** 用 24px 卡片圆角、14px 控制件圆角、全圆给芯片与植物。
- **Do** 让可点元素带粉色光、不可点的带黑阴影；禁用态阴影归零。
- **Do** 用 palette / tokens / domain 三层取色（`APP/src/theme/`），新颜色先加原语再加语义，不在组件里写十六进制。
- **Do** 数字读数加 `fontVariant: ['tabular-nums']`，让刷新时不跳动。
- **Do** 触控目标不小于 44pt（`touchTarget.minimum`），主按钮 48 到 56pt。

### Don't:
- **Don't** 让绿色离开植物——不要用它做页头面板、卡片底、按钮、chip、图表条或任何结构色，哪怕是在花园页（The Green Is The Plant Rule）。
- **Don't** 把 #f46 与 #f44466 互换——前者是花瓣粉，后者是半透明粉影的补偿色，差 5 个色阶。
- **Don't** 用状态色当浅底，或用中性灰给状态色做底（The Paired Wash Rule）。
- **Don't** 用 300 或 900 字重，也不要靠缩小 body 字号来塞内容（The Two-Weight Rule / The Shrink-The-Label Rule）。
- **Don't** 给静态信息块加阴影，或叠加多层阴影、内阴影、彩色描边阴影。
- **Don't** 增加第二个凸起圆钮、悬浮球或 FAB（The One Raised Thing Rule）。
- **Don't** 给静态的整块头部（header）铺实心主色或加粉色光——头部是纸，粉只出现在这一页那一个真正的主行动上（The One Voice Rule）。
- **Don't** 把 `colors.primary` 写回八位色，也不要手拼色值后缀（The Six-Digit Rule）。
- **Don't** 把 `APP/DESIGN.md` 2.2 / 2.3 的玫瑰色体系（#C23B69 等）当作已实现色使用——那是目标态，代码里一行都没有。
- **Don't** 在组件里写裸色值、裸阴影；圆角仅在 14 / 18 这两个尚未进阶梯的档位上暂可内联。
