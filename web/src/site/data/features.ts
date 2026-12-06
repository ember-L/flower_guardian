/** Capability cards and their optional demo widgets. */
export type Feature = {
  icon: string;
  tone?: "coral" | "sand";
  tag: string;
  title: string;
  body: string;
  extra?: "remind" | "chat" | "chart";
};

export const FEATURES: Feature[] = [
  {
    icon: "Bell",
    tag: "智能提醒",
    title: "记得浇水，也记得其他养护",
    body: "设置浇水、施肥、换盆和修剪提醒。智能浇水提醒会参考植物品种、季节与天气。",
    extra: "remind",
  },
  {
    icon: "Camera",
    tone: "coral",
    tag: "AI 植物识别",
    title: "拍一张，认出它是谁",
    body: "拍照或从相册选图，查看识别结果和养护建议，也能把植物加进我的花园。",
  },
  {
    icon: "Stethoscope",
    tone: "sand",
    tag: "病虫害诊断",
    title: "叶子黄了，拍下来查原因",
    body: "拍摄黄叶、斑点或虫害部位，查看可能原因与处理建议，也能回看诊断记录。",
  },
  {
    icon: "MessageQuestion",
    tag: "AI 问诊",
    title: "有疑问，可以接着问",
    body: "把光照、浇水频率和叶片变化告诉 AI，按自己的养护情况追问，并回看历史对话。",
    extra: "chat",
  },
  {
    icon: "Leaf",
    tag: "我的花园",
    title: "阳台和客厅，都有自己的档案",
    body: "给植物起昵称、按位置分组，用养护日历回看记录；绑定花盆后还能查看设备状态。",
  },
  {
    icon: "ChartLine",
    tone: "coral",
    tag: "养花日记",
    title: "记下植物一点点长大的样子",
    body: "用图文日记记录养护变化，录入株高和叶片数，在生长曲线里查看趋势。",
    extra: "chart",
  },
  {
    icon: "Book",
    tone: "sand",
    tag: "百科与推荐",
    title: "查怎么养，也查适合养什么",
    body: "用植物百科查光照、水分和温度要求。结合摆放环境、养护经验和宠物情况，获取新手推荐。",
  },
  {
    icon: "Cloud",
    tag: "天气与商城",
    title: "看天气提示，挑养护用品",
    body: "首页的天气小助手提供当地天气与养护提示。商城可以浏览养护用品、加购并查看订单。",
  },
];
