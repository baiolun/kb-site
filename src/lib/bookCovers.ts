// 书册封面数据（2026-10-17 期 3：书架 2.0）
// 规则：一本书 = 一个领域。四格必须同时成立 —— 意象 / 载体 / 色相 / 签名元素；
// 数据源 = docs/domain-env-cards.md（色相真源仍是 lib/domains.ts，此处只是布面/烫印的取色）。
// 每册只允许一个签名元素（SVG，viewBox 0 0 120 80），不允许堆装饰。

export type BookArt =
  | "blueprint" // 大模型：概念关系图
  | "ledger" // 金融基础：数字列对齐
  | "spec" // 接口协议：编号-字段对照
  | "assembly" // 装机与硬件：爆炸图
  | "layout" // 芯片半导体：版图点阵
  | "terminal" // Web开发：终端输出
  | "frames" // GPU：帧序列
  | "rays" // 光学：光路折线
  | "prompt" // 开发工具链：命令块
  | "topology" // 网络原理：节点-链路
  | "layers" // 软件与驱动：分层栈
  | "index" // 学习路径：索引行
  | "map" // MoC：路线图
  | "exam" // 考研：题册勾选
  | "brief"; // 生活常识：便览条目

export type BookCover = {
  no: string; // 册号
  sub: string; // 载体/意象（封面副名、书脊下方）
  cloth: string; // 布面主色（深色为主：书要能立住）
  foil: string; // 烫印色（副名/计数/图形）
  on: string; // 封面文字色
  art: BookArt;
};

// 签名图形：统一 1px 线、currentColor，只用透明度分层，不引入第二套颜色。
const ART: Record<BookArt, string> = {
  blueprint: `<svg viewBox="0 0 120 80" fill="none" stroke="currentColor" stroke-width="1">
    <g opacity=".16"><path d="M0 20h120M0 40h120M0 60h120M24 0v80M48 0v80M72 0v80M96 0v80"/></g>
    <g opacity=".85"><circle cx="30" cy="26" r="2.6"/><circle cx="62" cy="14" r="2.6"/><circle cx="92" cy="34" r="2.6"/><circle cx="48" cy="58" r="2.6"/><circle cx="84" cy="62" r="2.2"/>
    <path d="M30 26 62 14M62 14 92 34M30 26 48 58M48 58 84 62M62 14 48 58"/></g>
  </svg>`,
  ledger: `<svg viewBox="0 0 120 80" fill="none" stroke="currentColor" stroke-width="1">
    <g opacity=".2"><path d="M10 18h100M10 34h100M10 50h100M10 66h100"/></g>
    <g opacity=".85" stroke-width="1.8"><path d="M78 18h32M88 34h22M72 50h38M94 66h16"/></g>
    <g opacity=".5"><path d="M10 18v48M10 58l24-10 18 6 20-14 26 8"/></g>
  </svg>`,
  spec: `<svg viewBox="0 0 120 80" fill="none" stroke="currentColor" stroke-width="1">
    <g opacity=".22"><path d="M12 14h96M12 30h96M12 46h96M12 62h96M12 14v48M44 14v48M76 14v48M108 14v48"/></g>
    <g opacity=".8" stroke-width="1.6"><path d="M18 23h8M18 39h8M18 55h8M50 23h16M50 39h12M82 23h14M82 55h18"/></g>
  </svg>`,
  assembly: `<svg viewBox="0 0 120 80" fill="none" stroke="currentColor" stroke-width="1">
    <g opacity=".85"><circle cx="34" cy="26" r="11"/><rect x="66" y="18" width="26" height="16" rx="2"/><circle cx="34" cy="26" r="3.4"/></g>
    <g opacity=".4"><path d="M34 14V4h12M79 34v10H66M46 26h16"/></g>
    <g opacity=".7" stroke-width="1.6"><path d="M12 56h96M12 66h56"/></g>
  </svg>`,
  layout: `<svg viewBox="0 0 120 80" fill="none" stroke="currentColor" stroke-width="1">
    <defs><pattern id="bk-dot" width="7" height="7" patternUnits="userSpaceOnUse"><circle cx="1.4" cy="1.4" r=".9" fill="currentColor" stroke="none"/></pattern></defs>
    <rect x="12" y="16" width="96" height="48" opacity=".35" fill="url(#bk-dot)" stroke="none"/>
    <g opacity=".85"><rect x="12" y="16" width="96" height="48"/><path d="M12 30h96M12 50h96"/></g>
    <g opacity=".45"><path d="M44 16v48M76 16v48"/></g>
  </svg>`,
  terminal: `<svg viewBox="0 0 120 80" fill="none" stroke="currentColor" stroke-width="1">
    <g opacity=".9" stroke-width="1.5"><path d="M14 20h1.4v6h-3.8"/></g>
    <g opacity=".7"><path d="M28 22h40M28 34h54M28 46h34M28 58h46"/></g>
    <g opacity=".35"><rect x="10" y="12" width="100" height="56" rx="3"/></g>
  </svg>`,
  frames: `<svg viewBox="0 0 120 80" fill="none" stroke="currentColor" stroke-width="1">
    <g opacity=".8"><rect x="14" y="18" width="13" height="40" rx="1"/><rect x="33" y="18" width="13" height="40" rx="1"/><rect x="52" y="18" width="13" height="40" rx="1"/><rect x="71" y="18" width="13" height="40" rx="1"/><rect x="90" y="18" width="13" height="40" rx="1"/></g>
    <g opacity=".4"><path d="M10 46h100M10 66h100"/></g>
  </svg>`,
  rays: `<svg viewBox="0 0 120 80" fill="none" stroke="currentColor" stroke-width="1">
    <ellipse cx="60" cy="40" rx="8" ry="24" opacity=".75"/>
    <g opacity=".55"><path d="M8 20h44M8 40h44M8 60h44M68 40h44M60 16v-8M60 64v8"/></g>
    <g opacity=".85"><path d="M52 20l16 20-16 20M68 20l-16 20 16 20"/></g>
  </svg>`,
  prompt: `<svg viewBox="0 0 120 80" fill="none" stroke="currentColor" stroke-width="1">
    <g opacity=".85" stroke-width="1.6"><path d="M14 22l6 6-6 6"/><path d="M14 42l6 6-6 6"/></g>
    <g opacity=".65"><path d="M30 28h38M30 48h46M30 62h28"/></g>
    <g opacity=".3"><rect x="8" y="12" width="104" height="58" rx="3"/></g>
  </svg>`,
  topology: `<svg viewBox="0 0 120 80" fill="none" stroke="currentColor" stroke-width="1">
    <g opacity=".75"><path d="M24 24 54 16 82 32 100 22M54 16 58 52M58 52 88 58M24 24 38 48 58 52"/></g>
    <g opacity=".95"><circle cx="24" cy="24" r="3.2"/><circle cx="54" cy="16" r="2.6"/><circle cx="82" cy="32" r="2.6"/><circle cx="100" cy="22" r="2.2"/><circle cx="58" cy="52" r="3.2"/><circle cx="88" cy="58" r="2.4"/><circle cx="38" cy="48" r="2"/></g>
  </svg>`,
  layers: `<svg viewBox="0 0 120 80" fill="none" stroke="currentColor" stroke-width="1">
    <g opacity=".8"><path d="M18 24h80M24 34h68M30 44h56M36 54h44"/></g>
    <g opacity=".4"><path d="M12 64h96"/></g>
  </svg>`,
  index: `<svg viewBox="0 0 120 80" fill="none" stroke="currentColor" stroke-width="1">
    <g opacity=".8"><path d="M16 20h9M16 36h9M16 52h9M16 68h9" stroke-width="1.6"/><path d="M32 20h72M32 36h62M32 52h68M32 68h54" stroke-dasharray="1 3"/></g>
  </svg>`,
  map: `<svg viewBox="0 0 120 80" fill="none" stroke="currentColor" stroke-width="1">
    <g opacity=".2"><path d="M14 16h92M14 36h92M14 56h92M34 10v60M68 10v60M96 10v60"/></g>
    <path d="M20 58 40 38 56 46 78 24 98 30" opacity=".9"/>
    <circle cx="98" cy="30" r="2.6" fill="currentColor" opacity=".9"/>
  </svg>`,
  exam: `<svg viewBox="0 0 120 80" fill="none" stroke="currentColor" stroke-width="1">
    <g opacity=".8"><path d="M14 20h36M14 32h26M14 52h36M14 64h30" stroke-width="1.4"/><path d="M66 18l5 5 10-12M66 50l5 5 10-12" stroke-width="1.6"/></g>
    <g opacity=".35"><path d="M60 14v56"/></g>
  </svg>`,
  brief: `<svg viewBox="0 0 120 80" fill="none" stroke="currentColor" stroke-width="1">
    <g opacity=".75"><rect x="14" y="16" width="11" height="11" rx="2.5"/><path d="M33 21.5h68"/>
    <rect x="14" y="36" width="11" height="11" rx="2.5"/><path d="M33 41.5h52"/>
    <rect x="14" y="56" width="11" height="11" rx="2.5"/><path d="M33 61.5h60"/></g>
  </svg>`,
};

// 15 册：知识领域 11 + 集合册 4（与 docs/domain-env-cards.md 一致；集合册走「第二道书头带」区分）
export const BOOK_COVERS: Record<string, BookCover> = {
  // ── 知识领域 ──
  大模型: { no: "NO.01", sub: "推演图纸", cloth: "#2B3A6B", foil: "#C9D2E8", on: "#EDF1FA", art: "blueprint" },
  金融基础: { no: "NO.02", sub: "账本", cloth: "#274A3C", foil: "#C8A05A", on: "#F0E9D8", art: "ledger" },
  接口协议: { no: "NO.03", sub: "规格书", cloth: "#3A414C", foil: "#E6EAF0", on: "#F2F5F9", art: "spec" },
  装机与硬件: { no: "NO.04", sub: "装配图", cloth: "#7A4A2E", foil: "#EADFCB", on: "#F7F0E4", art: "assembly" },
  芯片半导体: { no: "NO.05", sub: "版图", cloth: "#4A3060", foil: "#CFC3EA", on: "#F0ECFA", art: "layout" },
  Web开发: { no: "NO.06", sub: "终端", cloth: "#23282E", foil: "#8FD9A8", on: "#EEF6F0", art: "terminal" },
  GPU与图形技术: { no: "NO.07", sub: "光栅 · 帧", cloth: "#6B2F35", foil: "#E8D6C8", on: "#F8EEE8", art: "frames" },
  光电与就业: { no: "NO.16", sub: "光通信", cloth: "#123768", foil: "#9BE3FB", on: "#F1F6FF", art: "rays" },
  光学工程: { no: "NO.08", sub: "光路", cloth: "#16414A", foil: "#E3C97A", on: "#F2EBDD", art: "rays" },
  开发工具链: { no: "NO.09", sub: "命令行", cloth: "#333A52", foil: "#C6CEE4", on: "#EEF1F9", art: "prompt" },
  网络原理: { no: "NO.10", sub: "拓扑", cloth: "#1F4E5A", foil: "#BFE0E4", on: "#EDF7F8", art: "topology" },
  软件与驱动: { no: "NO.11", sub: "分层栈", cloth: "#414A2A", foil: "#DCE3B7", on: "#F3F5E7", art: "layers" },
  // ── 集合册（目录型内容，不做领域环境；书头带 + 纸感） ──
  "07-学习路径": { no: "NO.12", sub: "索引册", cloth: "#E4DCCB", foil: "#6B5B3E", on: "#2B2620", art: "index" },
  "90-MoC": { no: "NO.13", sub: "地图册", cloth: "#2E4756", foil: "#C5D5DE", on: "#EEF3F6", art: "map" },
  考研: { no: "NO.14", sub: "题册", cloth: "#5A3A4A", foil: "#E3CBD6", on: "#F7ECF1", art: "exam" },
  "04-生活常识": { no: "NO.15", sub: "便览册", cloth: "#4A5C46", foil: "#DDE6D8", on: "#F1F5EE", art: "brief" },
  // 兜底：新领域第一次出现时不至于空封面（意象待补，色相跟随领域色）
  项目解析: { no: "—", sub: "工作册", cloth: "#3C3F46", foil: "#D6DAE2", on: "#F1F3F7", art: "spec" },
  网站: { no: "—", sub: "说明册", cloth: "#3C3F46", foil: "#D6DAE2", on: "#F1F3F7", art: "spec" },
};

export const FALLBACK_COVER: BookCover = {
  no: "—",
  sub: "未编目",
  cloth: "#3C3F46",
  foil: "#D6DAE2",
  on: "#F1F3F7",
  art: "spec",
};

export const bookArt = (kind: BookArt) => ART[kind];
export const coverOf = (domain: string) => BOOK_COVERS[domain] ?? FALLBACK_COVER;
