// 研究桌数据源（G1 从 index.astro 抽离；当前为示例册目，G2 数据真化时替换为管线产物）。
// 注意：不能放 src/data/——那是 parse-vault 管线的生成物目录（每次构建 rmSync 清空重写）。
export type Book = {
  id: string;
  title: string;
  short: string;
  subtitle: string;
  domain: string;
  kind: "gpu" | "network" | "math" | "ai";
  chapters: string[];
};
export type Thread = {
  id: string;
  question: string;
  label: string;
  book: string;
  detail: string;
};

export const books: Book[] = [
  { id: "gpu", title: "一块 GPU，怎样画出一个世界？", short: "GPU 与图形技术", subtitle: "从三角形、光线，到屏幕上的像素。", domain: "图形技术", kind: "gpu", chapters: ["先看见整体", "把过程拆开", "回到具体的问题", "给下一次留个入口"] },
  { id: "http", title: "一次请求的来回", short: "HTTP 请求与响应", subtitle: "浏览器发出的消息，最后去了哪里？", domain: "网络原理", kind: "network", chapters: ["从一个动作开始", "顺着消息走", "把两端放在一起", "继续追问"] },
  { id: "rank", title: "秩，到底在数什么？", short: "线性代数 · 秩", subtitle: "从向量的方向，理解约束与自由。", domain: "数学", kind: "math", chapters: ["先找一个几何直觉", "独立意味着什么", "从直觉走回定义", "用反例检查边界"] },
  { id: "model", title: "给大模型画一张地图", short: "大模型知识地图", subtitle: "把模型、工具和应用放回各自的位置。", domain: "人工智能", kind: "ai", chapters: ["先辨认对象", "画出概念之间的关系", "把问题放回场景", "还有什么没连上"] },
];

export const threads: Thread[] = [
  { id: "render", question: "光线追踪与光栅化，是两条什么样的路？", label: "图形技术", book: "gpu", detail: "先保留这个问题。比较之前，确认两种方法分别试图解决什么，再用同一个场景对照。" },
  { id: "request", question: "为什么有的请求，明明发出了却没有结果？", label: "网络原理", book: "http", detail: "把“发出”“到达”“处理”“收到响应”分开观察。回到那一篇文章，寻找目前缺少证据的那一段。" },
  { id: "freedom", question: "少一个独立约束，为什么会多一份自由？", label: "数学", book: "rank", detail: "试着从一条直线与一个平面开始，把约束画出来。再回到代数表达，比较它们是否讲了同一件事。" },
];
