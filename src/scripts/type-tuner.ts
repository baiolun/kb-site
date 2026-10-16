// 字体调参小工具（维护者 2026-10-14：「干脆弄一个小工具，能在线调整字体大小种类还有位置」）
// 右下角「字」按钮 → 面板实时调 H1 字号/字重/对齐、正文字号、字体族；
// 值写进 localStorage 并落为 <html> 上的 --tuner-* 变量（board.css 与 body 消费），导出按钮复制 CSS。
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

let conf: Conf = { ...DEFAULTS };
try {
  conf = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
} catch { /* 换新库或隐私模式：用默认 */ }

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
  const num = (min: number, max: number, step: number, get: () => number, set: (v: string) => void) => {
    const i = document.createElement("input");
    i.type = "range"; i.min = String(min); i.max = String(max); i.step = String(step); i.value = String(get());
    i.addEventListener("input", () => { set(i.value + "px"); apply(); save.textContent = "保存"; });
    return i;
  };
  const px = (s: string, fb: number) => (Number.isFinite(parseFloat(s)) ? parseFloat(s) : fb);

  const h1 = num(28, 72, 1, () => px(conf.h1Size, 54), (v) => (conf.h1Size = v));
  const bw = document.createElement("select");
  for (const w of ["600", "700", "800", "900"]) {
    const o = document.createElement("option"); o.value = w; o.textContent = w;
    if (w === conf.h1Weight) o.selected = true; bw.append(o);
  }
  bw.addEventListener("change", () => { conf.h1Weight = bw.value; apply(); });
  const al = document.createElement("select");
  for (const [t, v] of [["居中", "center"], ["居左", "left"]] as [string, string][]) {
    const o = document.createElement("option"); o.value = v; o.textContent = t;
    if (v === conf.h1Align) o.selected = true; al.append(o);
  }
  al.addEventListener("change", () => { conf.h1Align = al.value; apply(); });
  const body = num(12, 18, 0.5, () => px(conf.bodySize, 14), (v) => (conf.bodySize = v));
  const bf = document.createElement("select");
  for (const [t, v] of FONT_OPTS) {
    const o = document.createElement("option"); o.value = v; o.textContent = t;
    if (v === conf.bodyFont) o.selected = true; bf.append(o);
  }
  bf.addEventListener("change", () => { conf.bodyFont = bf.value; apply(); });

  const save = document.createElement("button");
  save.textContent = "保存";
  save.addEventListener("click", () => {
    localStorage.setItem(KEY, JSON.stringify(conf));
    save.textContent = "已保存";
  });
  const exp = document.createElement("button");
  exp.textContent = "导出 CSS";
  exp.addEventListener("click", () => {
    navigator.clipboard.writeText(cssText()).then(() => (exp.textContent = "已复制")).catch(() => (exp.textContent = "复制失败"));
  });
  const reset = document.createElement("button");
  reset.textContent = "复位";
  reset.addEventListener("click", () => {
    conf = { ...DEFAULTS }; apply(); localStorage.removeItem(KEY);
    panel.hidden = true; panel.hidden = false; // 重渲染
    panel.replaceWith(buildPanel());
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

function init() {
  if ((window as any).__kbTypeTuner) return;
  (window as any).__kbTypeTuner = true;
  apply();
  const btn = document.createElement("button");
  btn.id = "tt-btn";
  btn.textContent = "字";
  btn.title = "调字器：标题字号/字重/位置、正文字号、字体族";
  const panel = buildPanel();
  btn.addEventListener("click", () => { panel.hidden = !panel.hidden; });
  document.body.append(btn, panel);
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
else init();
