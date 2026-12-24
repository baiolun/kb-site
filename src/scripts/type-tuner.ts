// 字体调参小工具（维护者 2026-10-14：「干脆弄一个小工具，能在线调整字体大小种类还有位置」）
// 右下角「字」按钮 → 面板实时调 H1 字号/字重/对齐、正文字号、字体族；
// 点「保存」写入 localStorage 并落为 <html> 上的 --tuner-* 变量（desk-ui.css 与 board.css 消费），导出按钮复制 CSS。
// 跨页存活：ClientRouter 换页会整体替换 body，按钮与面板挂 astro:page-load 检查重新挂载；
// 面板本身不重建替换（复位只同步控件值），避免按钮监听器持有已脱离文档的旧节点。
import "../styles/type-tuner.css";

const KEY = "kb-type-tuner";
type Conf = {
  h1Size: string; h1Weight: string; h1Align: string;
  bodySize: string; bodyFont: string;
};
const DEFAULTS: Conf = {
  h1Size: "clamp(40px,4.6vw,54px)", h1Weight: "700", h1Align: "center",
  bodySize: "14px", bodyFont: "",
};
const FONT_OPTS: [string, string][] = [
  ["默认（Noto Sans SC）", ""],
  ["楷体（LXGW 文楷）", "'LXGW WenKai Screen','Noto Sans SC',serif"],
  ["系统黑体", "system-ui,sans-serif"],
  ["系统宋体", "'Noto Serif SC',Georgia,serif"],
];
const WEIGHTS = ["600", "700", "800", "900"];
const ALIGNS = ["center", "left"];
const isPxOrDefaultSize = (v: unknown, fb: string) =>
  typeof v === "string" && (v === fb || /^\d+(\.\d+)?px$/.test(v)) ? v : fb;

function loadConf(): Conf {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    if (!raw || typeof raw !== "object") return { ...DEFAULTS };
    return {
      h1Size: isPxOrDefaultSize(raw.h1Size, DEFAULTS.h1Size),
      h1Weight: WEIGHTS.includes(raw.h1Weight) ? raw.h1Weight : DEFAULTS.h1Weight,
      h1Align: ALIGNS.includes(raw.h1Align) ? raw.h1Align : DEFAULTS.h1Align,
      bodySize: isPxOrDefaultSize(raw.bodySize, DEFAULTS.bodySize),
      bodyFont: FONT_OPTS.some(([, v]) => v === raw.bodyFont) ? raw.bodyFont : DEFAULTS.bodyFont,
    };
  } catch { return { ...DEFAULTS }; }
}

let conf: Conf = loadConf();

function apply() {
  const de = document.documentElement;
  de.style.setProperty("--tuner-h1-size", conf.h1Size);
  de.style.setProperty("--tuner-h1-weight", conf.h1Weight);
  de.style.setProperty("--tuner-h1-align", conf.h1Align);
  de.style.setProperty("--tuner-body-size", conf.bodySize);
  de.style.setProperty("--tuner-body-font", conf.bodyFont);
}

function cssText() {
  return [
    `/* 问野调字器导出 —— 贴到 desk-ui.css 尾部即成新默认 */`,
    `html{--tuner-h1-size:${conf.h1Size};--tuner-h1-weight:${conf.h1Weight};--tuner-h1-align:${conf.h1Align};--tuner-body-size:${conf.bodySize};--tuner-body-font:${conf.bodyFont || "/* 默认 */"}}`,
  ].join("\n");
}

function buildPanel(): HTMLElement {
  const panel = document.createElement("div");
  panel.id = "tt-panel";
  panel.hidden = true;
  const row = (label: string, ctrl: HTMLElement) => {
    const r = document.createElement("div");
    r.className = "tt-row";
    const b = document.createElement("b");
    b.textContent = label;
    r.append(b, ctrl);
    return r;
  };

  const save = document.createElement("button");
  save.type = "button";
  save.textContent = "保存";
  const markDirty = () => { save.textContent = "保存"; };

  const num = (min: number, max: number, step: number, initial: number, set: (v: string) => void) => {
    const i = document.createElement("input");
    i.type = "range"; i.min = String(min); i.max = String(max); i.step = String(step); i.value = String(initial);
    i.addEventListener("input", () => { set(i.value + "px"); apply(); markDirty(); });
    return i;
  };
  const px = (s: string, fb: number) => (Number.isFinite(parseFloat(s)) ? parseFloat(s) : fb);

  const h1 = num(28, 72, 1, px(conf.h1Size, 54), (v) => (conf.h1Size = v));
  const bw = document.createElement("select");
  for (const w of WEIGHTS) {
    const o = document.createElement("option"); o.value = w; o.textContent = w;
    if (w === conf.h1Weight) o.selected = true; bw.append(o);
  }
  bw.addEventListener("change", () => { conf.h1Weight = bw.value; apply(); markDirty(); });
  const al = document.createElement("select");
  for (const [t, v] of [["居中", "center"], ["居左", "left"]] as [string, string][]) {
    const o = document.createElement("option"); o.value = v; o.textContent = t;
    if (v === conf.h1Align) o.selected = true; al.append(o);
  }
  al.addEventListener("change", () => { conf.h1Align = al.value; apply(); markDirty(); });
  const body = num(12, 18, 0.5, px(conf.bodySize, 14), (v) => (conf.bodySize = v));
  const bf = document.createElement("select");
  for (const [t, v] of FONT_OPTS) {
    const o = document.createElement("option"); o.value = v; o.textContent = t;
    if (v === conf.bodyFont) o.selected = true; bf.append(o);
  }
  bf.addEventListener("change", () => { conf.bodyFont = bf.value; apply(); markDirty(); });

  save.addEventListener("click", () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(conf));
      save.textContent = "已保存";
    } catch {
      save.textContent = "保存失败"; // 隐私模式/配额受限时不谎报已保存
    }
  });
  const exp = document.createElement("button");
  exp.type = "button";
  exp.textContent = "导出 CSS";
  exp.addEventListener("click", () => {
    navigator.clipboard.writeText(cssText()).then(() => (exp.textContent = "已复制")).catch(() => (exp.textContent = "复制失败"));
  });
  const reset = document.createElement("button");
  reset.type = "button";
  reset.textContent = "复位";
  reset.addEventListener("click", () => {
    // 原地同步控件值，不替换 DOM 节点——按钮开关状态与事件绑定保持有效
    conf = { ...DEFAULTS };
    apply();
    try { localStorage.removeItem(KEY); } catch { /* 忽略 */ }
    h1.value = String(px(conf.h1Size, 54));
    bw.value = conf.h1Weight;
    al.value = conf.h1Align;
    body.value = String(px(conf.bodySize, 14));
    bf.value = conf.bodyFont;
    markDirty();
  });
  const btns = document.createElement("div");
  btns.className = "tt-btns";
  btns.append(save, exp, reset);

  const title = document.createElement("b");
  title.className = "tt-title";
  title.textContent = "调字器";
  panel.append(title,
    row("标题字号", h1), row("标题字重", bw), row("标题位置", al),
    row("正文字号", body), row("字体族", bf), btns);
  return panel;
}

let panelEl: HTMLElement | null = null;

// ClientRouter 换页只换 body：若按钮或面板已不在当前文档中则重新挂载。
// 新页面面板默认收起以免遮挡正文，已保存的 CSS 变量仍通过 apply() 保持生效。
function ensureMounted() {
  apply();
  const alive = panelEl?.isConnected && document.getElementById("tt-btn")?.isConnected;
  if (alive) return;
  document.getElementById("tt-btn")?.remove();
  panelEl?.remove();

  const panel = buildPanel();
  panel.hidden = true;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.id = "tt-btn";
  btn.textContent = "字";
  btn.title = "调字器：标题字号/字重/位置、正文字号、字体族";
  btn.setAttribute("aria-controls", "tt-panel");
  btn.setAttribute("aria-expanded", "false");
  btn.addEventListener("click", () => {
    panel.hidden = !panel.hidden;
    btn.setAttribute("aria-expanded", String(!panel.hidden));
  });
  document.body.append(btn, panel);
  panelEl = panel;
}

function init() {
  if ((window as any).__kbTypeTuner) return;
  (window as any).__kbTypeTuner = true;
  document.addEventListener("astro:page-load", ensureMounted);
  ensureMounted();
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
else init();
