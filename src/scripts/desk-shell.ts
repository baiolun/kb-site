// desk-shell —— 全站唯一壳级交互（B 壳上位 U1）：搜索动线（free-dialog + Pagefind，Ctrl K）、
// 学习时长累计、沉浸态跨页存续。模块每会话执行一次；元素级监听一律走 document 委托，
// ClientRouter 换页替换 DOM 后仍然有效（free.ts 的三视图逻辑同法，见 components/desk/free.ts）。
import { vtStart, wireVtLifecycle } from "../lib/vt";
type PagefindPage = { url?: string; meta?: Record<string, string>; excerpt: string };
type Pagefind = { search: (q: string) => Promise<{ results: { data: () => Promise<PagefindPage> }[] }> };

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T | null;
let pagefind: Pagefind | null = null;
// dynamicImport 绕 Vite 打包转换（pagefind.js 是构建期产物，不在源码图里）
const dynamicImport = new Function("u", "return import(u)") as (u: string) => Promise<any>;

async function loadPagefind(): Promise<Pagefind | null> {
  if (pagefind) return pagefind;
  try {
    pagefind = await dynamicImport(`${document.documentElement.dataset.base ?? ""}/pagefind/pagefind.js`);
  } catch {
    pagefind = null;
  }
  return pagefind;
}

export async function search() {
  const input = byId<HTMLInputElement>("search-query");
  const host = byId("search-results");
  const count = byId("search-count");
  if (!input || !host || !count) return;
  const q = input.value.trim();
  if (!q) {
    host.replaceChildren();
    count.textContent = "";
    return;
  }
  const pf = await loadPagefind();
  if (!pf) {
    count.textContent = "搜索索引还没就绪，稍后再试。";
    return;
  }
  const res = await pf.search(q);
  const hits = await Promise.all(res.results.slice(0, 8).map((r) => r.data()));
  count.textContent = `${res.results.length} 篇匹配`;
  host.replaceChildren();
  for (const h of hits) {
    const a = document.createElement("a");
    a.className = "search-hit";
    a.href = h.url ?? "#";
    const mark = document.createElement("span");
    mark.textContent = (h.meta?.title ?? "?").slice(0, 1);
    const body = document.createElement("span");
    const title = document.createElement("strong");
    title.textContent = h.meta?.title ?? h.url ?? "";
    const excerpt = document.createElement("small");
    // 摘要只保留 <mark> 命中高亮：剥掉 pagefind 片段里的其余标签（p/span 等），
    // 元数据噪音由 notes 页 data-pagefind-ignore 从索引源头排除（期 7）
    excerpt.innerHTML = h.excerpt.replace(/<(?!\/?mark\b)[^>]+>/g, "");
    body.append(title, excerpt);
    a.append(mark, body);
    host.append(a);
  }
  if (!hits.length) {
    const p = document.createElement("p");
    p.className = "search-empty";
    p.textContent = "没有找到。换个更短的词试试。";
    host.append(p);
  }
}

export function openDialog(id: string) {
  document.querySelectorAll<HTMLDialogElement>("dialog[open]").forEach((d) => d.close());
  const d = document.getElementById(id) as HTMLDialogElement | null;
  if (!d) return;
  // 弹层打开会锁滚动（html:has(dialog[open])）。滚动条槽是否随锁被回收随平台而变：
  // 本项目内嵌内核回收槽位、锁滚零位移（实测：补 padding 反而二次扣除、内容横移 10px）；
  // 经典滚动条内核则内容变宽 10px。量 body 锁前后的实宽差，只有真变宽才补等宽内边距——
  // 对两种内核都正确，不赌任何一方的行为假设。
  // 清理不靠 close 事件（部分内嵌内核 close() 不派发事件，实测）：wireDialogs 里用 MutationObserver 盯 open 属性。
  const before = document.body.getBoundingClientRect().width;
  d.showModal();
  const sw = document.body.getBoundingClientRect().width - before;
  if (sw > 0) document.body.style.paddingRight = `${sw}px`;
}

function wireDialogs() {
  // 滚动锁补偿清理：任一弹层的 open 属性消失且再无打开的弹层时，撤掉 body 补偿内边距。
  // 盯 documentElement 不盯 body：ClientRouter 换页整根替换 body，挂在旧 body 上的
  // 观察器换页后即死（实测：补偿残留不清）；html 元素跨 swap 存续。
  new MutationObserver(() => {
    if (!document.querySelector("dialog[open]")) document.body.style.paddingRight = "";
  }).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ["open"] });
  // 焦点困住：Tab 循环限制在当前打开的弹层内（动态取 DOM，换页后依旧成立）
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Tab") return;
    const d = document.querySelector<HTMLDialogElement>("dialog[open]");
    if (!d) return;
    const items = Array.from(d.querySelectorAll<HTMLElement>("button:not([disabled]),input,textarea,a[href]")).filter((e) => e.getClientRects().length);
    const first = items[0];
    const last = items.at(-1);
    if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  });
  // 点外关闭：与原研究桌一致——坐标落在弹层矩形外才算点背板，弹层内边距不算
  document.addEventListener("click", (event) => {
    const d = document.querySelector<HTMLDialogElement>("dialog[open]");
    if (!d || !(event.target instanceof Element) || event.target.closest("dialog") !== d) return;
    if (event.target !== d) return;
    const r = d.getBoundingClientRect();
    if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) d.close();
  });
}

// ── 夜读切换（卡 02 / 总纲 §6.5）：day/night 二态快切（auto 只作用于首帧跟随系统）；
// 圆形揭幕同材质切换配方（vt-theme 通道，desk-ui.css）；切完广播 kb-theme-change（mermaid 重渲染听这个）。
function applyTheme(next: "day" | "night") {
  if (next === "night") document.documentElement.dataset.theme = "night";
  else delete document.documentElement.dataset.theme;
  try { localStorage.setItem("kb-theme", next); } catch { /* 隐私模式：主题不持久，会话内仍生效 */ }
  document.dispatchEvent(new CustomEvent("kb-theme-change"));
}
function toggleTheme(btn: HTMLElement) {
  const next = document.documentElement.dataset.theme === "night" ? "day" : "night";
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const svt = (document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<unknown>; finished: Promise<unknown> } }).startViewTransition;
  if (!svt || reduce) { applyTheme(next); return; }
  document.documentElement.classList.add("vt-theme");
  const vt = svt.call(document, () => applyTheme(next));
  vt.ready.then(() => {
    const r = btn.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const maxR = Math.hypot(Math.max(cx, innerWidth - cx), Math.max(cy, innerHeight - cy));
    document.documentElement.animate(
      { clipPath: [`circle(0px at ${cx}px ${cy}px)`, `circle(${maxR}px at ${cx}px ${cy}px)`] },
      { duration: 300, easing: "cubic-bezier(.2,0,0,1)", pseudoElement: "::view-transition-new(root)" },
    );
  }).catch(() => { /* 快照失败：状态已生效，静态切换 */ });
  vt.finished.finally(() => document.documentElement.classList.remove("vt-theme"));
}
// 跨页兜底：html 属性本应随 ClientRouter 存续，若被重置按存储恢复；顺带让新页的 mermaid 按当前主题重渲染
document.addEventListener("astro:after-swap", () => {
  try {
    let t = localStorage.getItem("kb-theme") || "auto";
    if (t === "auto") t = matchMedia("(prefers-color-scheme: dark)").matches ? "night" : "day";
    if (t === "night") document.documentElement.dataset.theme = "night";
    else delete document.documentElement.dataset.theme;
  } catch { /* localStorage 不可用：维持当前状态 */ }
  document.dispatchEvent(new CustomEvent("kb-theme-change"));
});

function wireShortcuts() {
  document.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    const hit = event.target.closest<HTMLElement>("button,a");
    if (!hit) return;
    if (hit.classList.contains("free-skip")) { event.preventDefault(); byId("free-main")?.focus(); return; }
    if (hit.hasAttribute("data-close")) { hit.closest<HTMLDialogElement>("dialog")?.close(); return; }
    // 形态④搜索命中 → 目标页：命中行与阅读纸头 morph（目标为笔记页时）；reduced-motion/修饰键放行默认导航
    if (
      hit.classList.contains("search-hit") && "startViewTransition" in document &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches &&
      !(event as MouseEvent).ctrlKey && !(event as MouseEvent).metaKey && !(event as MouseEvent).shiftKey && !(event as MouseEvent).altKey
    ) {
      vtStart("vt-note", hit); // 挂名/目标命名/摘名统一走 lib/vt 生命周期（B13/B14）
    }
    if (hit.dataset.action === "search") { search(); openDialog("free-search"); byId<HTMLInputElement>("search-query")?.focus(); }
    if (hit.dataset.action === "theme") toggleTheme(hit);
  });
  document.addEventListener("keydown", (event) => {
    if (event.isComposing) return;
    if (event.key === "Escape") {
      const d = document.querySelector<HTMLDialogElement>("dialog[open]");
      if (d) { event.preventDefault(); d.close(); }
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      openDialog("free-search");
      byId<HTMLInputElement>("search-query")?.focus();
      search();
    }
    if (event.key === "Enter" && event.target === byId("search-query")) { event.preventDefault(); search(); }
  });
  document.addEventListener("input", (event) => {
    if ((event.target as HTMLElement)?.id === "search-query") search();
  });
}

// ── 学习时长（R7）：本机活动估计，闲置 60s 暂停，按本地日累计；徽标元素存在才显示（学习状态页） ──
function wireKungfu() {
  const w = window as any;
  const localDayKey = () => {
    const d = new Date();
    return `kungfu-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  const fmt = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m` : `${Math.floor(s / 60)}m`);
  if (!w.__kungfuStarted) {
    w.__kungfuStarted = true;
    // localStorage 被禁（如拦截全部 Cookie）时 getItem 会抛：不兜住会打断整个模块脚本
    const readSecs = (k: string) => { try { return parseInt(localStorage.getItem(k) ?? "0", 10) || 0; } catch { return 0; } };
    let idle = false;
    let timer: number | undefined;
    let dayKey = localDayKey();
    let seconds = readSecs(dayKey);
    setInterval(() => {
      const nowKey = localDayKey();
      if (nowKey !== dayKey) { dayKey = nowKey; seconds = readSecs(dayKey); }
      if (idle) return;
      seconds += 1;
      try { localStorage.setItem(dayKey, String(seconds)); } catch {}
      const badge = document.getElementById("kungfu-time");
      if (badge) badge.textContent = fmt(seconds);
    }, 1000);
    const reset = () => { idle = false; clearTimeout(timer); timer = window.setTimeout(() => (idle = true), 60_000); };
    ["mousemove", "keydown", "scroll", "click"].forEach((e) => window.addEventListener(e, reset, { passive: true }));
    reset();
  }
  const paintBadge = () => {
    const badge = document.getElementById("kungfu-time");
    if (!badge) return;
    let secs = 0;
    let ok = true;
    try {
      secs = parseInt(localStorage.getItem(localDayKey()) ?? "0", 10) || 0;
    } catch { ok = false; }
    badge.textContent = ok ? fmt(secs) : "本次会话";
    badge.title = ok ? "今日学习时长（本机活动估计，闲置 60 秒暂停，不含其他设备）" : "浏览器本地存储不可用，时长仅本次会话有效";
  };
  paintBadge();
  document.addEventListener("astro:page-load", paintBadge);
}

// 沉浸态存续（阅读页）：swap 会重置 html 属性，靠 after-swap 重放；落到没有沉浸按钮的页面自动退出
function wireImmersive() {
  document.addEventListener("astro:after-swap", () => {
    if ((window as any).__kbImmersive) document.documentElement.setAttribute("data-immersive", "");
  });
  document.addEventListener("astro:page-load", () => {
    if (document.documentElement.hasAttribute("data-immersive") && !document.getElementById("immersive-btn")) {
      document.documentElement.removeAttribute("data-immersive");
      (window as any).__kbImmersive = false;
    }
  });
}

// 跨页入场抑制（desk-ui.css 消费 .navigated）：ClientRouter 换页后目标页不再播自己的入场动画
// （与根级 View Transition 叠加=双层动效），首次打开（直链/刷新）才播错峰出场。
let firstPageLoad = true;
document.addEventListener("astro:page-load", () => {
  if (firstPageLoad) { firstPageLoad = false; return; }
  document.documentElement.classList.add("navigated");
});

// 领域页右目录轨：从 .pv-page 的分区（总览/各节/速查）自动生成，滚动 spy 高亮当前节；
// 只在 ≥1720px 宽屏显示（CSS 侧），窄屏不占版面
function wirePvToc() {
  const build = () => {
    document.getElementById("pv-toc")?.remove();
    const page = document.querySelector(".pv-page");
    if (!page) return;
    const secs: [HTMLElement, string][] = [];
    page.querySelectorAll<HTMLElement>(".pv-entry, .pv-seg, .pv-glossary").forEach((el) => {
      const label = el.querySelector("h2, h3")?.textContent?.trim();
      if (!label) return;
      if (!el.id) el.id = "pv-sec-" + secs.length;
      secs.push([el, label]);
    });
    if (secs.length < 3) return;
    const nav = document.createElement("nav");
    nav.id = "pv-toc";
    nav.className = "pv-toc";
    nav.setAttribute("aria-label", "本页目录");
    const t = document.createElement("span");
    t.className = "pv-toc-title";
    t.textContent = "目录";
    nav.append(t);
    for (const [el, label] of secs) {
      const a = document.createElement("a");
      a.href = "#" + el.id;
      a.textContent = label;
      nav.append(a);
    }
    document.body.append(nav);
    const links = [...nav.querySelectorAll("a")];
    const io = new IntersectionObserver(
      (es) => {
        for (const e of es)
          if (e.isIntersecting)
            links.forEach((l) => l.classList.toggle("active", l.getAttribute("href") === "#" + (e.target as HTMLElement).id));
      },
      { rootMargin: "-15% 0px -70% 0px" },
    );
    secs.forEach(([el]) => io.observe(el));
  };
  build();
  document.addEventListener("astro:page-load", build);
}

// 方向性位移（期 6 / 转场方案 §5 + 期 7-⑥ 平级精化）：前进=层级深入（书架→领域→笔记），
// 后退=逐级返回——两者由 Astro 的 data-astro-transition 承载（白名单属性跨 swap 存续）。
// 平级（笔记⇄笔记、领域⇄领域）= 横移 16px：标记必须在 after-swap 补挂——
// before-preparation 写的 dataset 会被 swapRootAttributes 清掉（B3 教训），after-swap 在
// 新快照拍板前执行，正好赶上伪元素建树；page-load 摘除避免残留。
const pageType = (p: string) =>
  p === "/" || p === ""
    ? "home"
    : p.startsWith("/notes/")
      ? "notes"
      : p.startsWith("/domains/")
        ? "domains"
        : p.startsWith("/graph")
          ? "graph"
          : "other";
let pendingDir = "";
function wireDirection() {
  document.addEventListener("astro:before-preparation", (event) => {
    const ev = event as unknown as { from: URL; to: URL };
    // pathname 含 base 前缀（/kb-site/…），分类前先剥掉，否则每型都落 "other"
    const base = document.documentElement.dataset.base ?? "";
    const strip = (p: string) => (base && p.startsWith(base) ? p.slice(base.length) || "/" : p);
    const from = strip(ev.from?.pathname ?? new URL(location.href).pathname);
    const to = strip(ev.to?.pathname ?? "");
    delete document.documentElement.dataset.dir;
    pendingDir = "";
    if (from === to) return;
    const a = pageType(from);
    const b = pageType(to);
    if (a === b && (a === "notes" || a === "domains")) pendingDir = "peer";
  });
  document.addEventListener("astro:after-swap", () => {
    if (pendingDir) document.documentElement.dataset.dir = pendingDir;
    pendingDir = "";
  });
  document.addEventListener("astro:page-load", () => {
    delete document.documentElement.dataset.dir;
  });
}

// ── 页内锚点平滑（滚动 A 档 / 总纲 §7.2）────────────────────────────────
// 全局 scroll-behavior:smooth 退役后（B16），TOC/目录轨/批注区这类页内锚点在点击处
// 显式声明平滑；reduced-motion 直跳。修饰键/非左键放行给浏览器（Ctrl 点=新开标签页）。
// 必须走捕获阶段：Astro ClientRouter 对同页锚点用自己的 document 冒泡监听接管成
// location.href 原生跳转（瞬时），它先注册先执行——不拦在捕获阶段，平滑永远轮不到。
function wireSmoothAnchors() {
  document.addEventListener(
    "click",
    (event) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if (event.defaultPrevented) return;
      if (!(event.target instanceof Element)) return;
      const a = event.target.closest<HTMLAnchorElement>('a[href^="#"]');
      const hash = a?.getAttribute("href") ?? "";
      if (!a || hash === "#") return;
      const target = document.getElementById(decodeURIComponent(hash.slice(1)));
      if (!target) return; // #home/#shelf 等视图路由锚点无同名元素：交回 ClientRouter/free.ts
      event.preventDefault();
      event.stopImmediatePropagation();
      target.scrollIntoView({
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
        block: "start",
      });
      history.replaceState(null, "", hash);
    },
    true,
  );
}

if (!(window as any).__deskShell) {
  (window as any).__deskShell = true;
  wireDialogs();
  wireShortcuts();
  wireSmoothAnchors();
  wireVtLifecycle(); // 共享元素挂名生命周期（lib/vt）：after-swap 目标挂名、page-load 摘名
  wireKungfu();
  wireImmersive();
  wirePvToc();
  wireDirection();
}
