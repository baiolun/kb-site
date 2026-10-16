// 研究桌三视图交互（期 3 沉淀首页版）。
// 壳级交互（搜索/快捷键/计时/沉浸态）在 scripts/desk-shell.ts —— 全站共用，本文件只管研究桌页。
// ClientRouter 下模块每会话执行一次：document 级监听注册一次，元素级工作挂 astro:page-load 重做。
// 出场/生长动效只在首次打开播（html.navigated = ClientRouter 回访 → 直接落定，长规划 D4/D5）。
type ShelfBook = { id: string; title: string; domain: string; count: number; latest: string; color: string; href: string };
type NoteCard = { title: string; domain: string; date: string; href: string; color: string };
type Adjacent = { question: string; from: string; fromHref: string; domain: string; resolved: boolean; targetHref: string | null };
const dataEl = document.getElementById("free-data");
const data: {
  books: ShelfBook[];
  recent: NoteCard[];
  current: NoteCard | null;
  threads: Adjacent[];
  totals?: { notes: number; domains: number; edges: number };
} = dataEl
  ? JSON.parse(dataEl.textContent!)
  : { books: [], recent: [], current: null, threads: [], totals: { notes: 0, domains: 0, edges: 0 } };

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const many = <T extends HTMLElement = HTMLElement>(s: string) => Array.from(document.querySelectorAll<T>(s));
let currentView = "";
const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const firstVisit = () => !document.documentElement.classList.contains("navigated");

/* 数字滚动（D4 数据有生长：一次性 ≤800ms，仅首访；reduce 直接落数） */
function countTo(el: HTMLElement | null, to: number, dur = 800, delay = 0) {
  if (!el) return;
  if (reduceMotion() || !firstVisit()) { el.textContent = String(to); return; }
  const t0 = performance.now() + delay;
  const tick = (t: number) => {
    const p = Math.min(1, Math.max(0, (t - t0) / dur));
    el.textContent = String(Math.round(to * (1 - Math.pow(1 - p, 3))));
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/* 沉淀视图首屏：错峰进场 → 数字滚动 → 柱状生长（IO 触发 + 900ms 兜底）→ 领域簇错峰 */
function initHome() {
  const root = document.querySelector('[data-view="home"]');
  if (!root || root.hidden) return;
  const anims = many<HTMLElement>(".home-view [data-anim]");
  if (reduceMotion() || !firstVisit()) anims.forEach((e) => e.classList.add("in"));
  else requestAnimationFrame(() => requestAnimationFrame(() => anims.forEach((e) => e.classList.add("in"))));
  const t = data.totals ?? { notes: 0, domains: 0, edges: 0 };
  countTo(byId("n-notes"), t.notes, 800);
  countTo(byId("n-domains"), t.domains, 800, 80);
  countTo(byId("n-edges"), t.edges, 900, 160);
  countTo(byId("n-edges2"), t.edges, 900, 240);
  const bars = byId("home-bars");
  if (bars) {
    const items = Array.from(bars.querySelectorAll<HTMLElement>("i"));
    const go = () => items.forEach((b, i) => { b.style.transitionDelay = `${i * 70 + 120}ms`; b.classList.add("go"); });
    if (reduceMotion() || !firstVisit()) items.forEach((b) => { b.style.transition = "none"; b.classList.add("go"); });
    else {
      new IntersectionObserver((es, o) => { if (es.some((e) => e.isIntersecting)) { go(); o.disconnect(); } }, { threshold: 0.3 }).observe(bars);
      setTimeout(go, 900); // 兜底：整页截图/无滚动场景下观察器可能不触发
    }
  }
  many(".home-view .cluster a").forEach((a, i) => {
    if (reduceMotion() || !firstVisit()) a.classList.add("in");
    else setTimeout(() => a.classList.add("in"), 200 + i * 35);
  });
}

/* ── 顶栏分段控件滑动指示器（nav 只在研究桌页存在；width/transform 都走合成器） ── */
function placeThumb(instant = false) {
  const thumb = document.querySelector<HTMLElement>(".nav-thumb");
  const active = document.querySelector<HTMLElement>(".studio-header nav a[aria-current='page']");
  if (!thumb || !active) return;
  if (instant) {
    thumb.style.transition = "none";
    thumb.style.transform = `translateX(${active.offsetLeft}px)`;
    thumb.style.width = `${active.offsetWidth}px`;
    void thumb.offsetWidth; // 强制回流后恢复过渡，避免首次定位从 0 滑过来
    thumb.style.transition = "";
  } else {
    thumb.style.transform = `translateX(${active.offsetLeft}px)`;
    thumb.style.width = `${active.offsetWidth}px`;
  }
  thumb.classList.add("ready");
}

const VIEW_TITLES: Record<string, string> = { home: "问野 · 研究桌", shelf: "书架 · 问野研究桌", threads: "线索 · 问野研究桌" };

function applyRoute(view: string) {
  many("[data-view]").forEach((p) => (p.hidden = p.dataset.view !== view));
  many<HTMLAnchorElement>("[data-nav]").forEach((a) => {
    if (a.dataset.nav === view) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  currentView = view;
  const heading = document.querySelector<HTMLElement>(`[data-view="${view}"] h1`);
  document.title = VIEW_TITLES[view] ?? `${heading?.textContent ?? ""} · 问野研究桌`;
  if (heading) heading.focus({ preventScroll: true });
  placeThumb(true);
  // 跨视图一律回顶（平级空间）：记忆位置会在 VT 新旧快照间制造视口跳切（「抽搐」来源之一）。
  // 不用 rAF：View Transition 的新状态快照在回调返回时拍，滚动必须同步完成。
  window.scrollTo({ top: 0, behavior: "instant" });
}

function route(force = false) {
  const raw = location.hash.slice(1);
  const view = ["home", "shelf", "threads"].includes(raw) ? raw : "home";
  if (!force && view === currentView) return;
  // 同页视图切换走 View Transition（旧保持全亮、新淡入交叉）；不支持/减弱动效=直接换。
  // 首次进入页面不做过渡。
  const svt = (document as Document & { startViewTransition?: (cb: () => void) => { finished: Promise<unknown> } }).startViewTransition;
  if (currentView && svt && !reduceMotion()) {
    document.documentElement.classList.add("vt-running"); // 交叉淡化期间关掉页内入场动画，避免双重动效
    const vt = svt.call(document, () => applyRoute(view));
    vt.finished.finally(() => document.documentElement.classList.remove("vt-running"));
  } else {
    applyRoute(view);
  }
}

function selectThread(index: number) {
  const t = data.threads[index];
  if (!t) return;
  many("[data-thread]").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.thread) === index)));
  byId("thread-title").textContent = t.question;
  byId("thread-from").textContent = t.from;
  byId("thread-source").setAttribute("href", t.fromHref);
  const go = byId("thread-read");
  go.setAttribute("href", t.targetHref ?? t.fromHref);
  go.childNodes[0].textContent = t.resolved ? "打开点亮的笔记" : "回到来源笔记";
  const others = data.threads.filter((_, k) => k !== index);
  many<HTMLButtonElement>("#thread-links .chip").forEach((chip, j) => {
    const other = others[j];
    if (!other) return;
    chip.dataset.threadPick = String(data.threads.indexOf(other));
    chip.querySelector("span:last-child")!.textContent = other.question;
  });
  const board = document.querySelector<HTMLElement>(".thread-board");
  if (board && !reduceMotion()) board.animate([{ opacity: 0.5 }, { opacity: 1 }], { duration: 200, easing: "ease-out" });
}

function filterShelf() {
  const q = byId<HTMLInputElement>("shelf-query").value.trim().toLocaleLowerCase();
  let count = 0;
  many("[data-book-domain]").forEach((b) => {
    const show = b.dataset.bookMatch!.toLocaleLowerCase().includes(q);
    const was = b.hidden;
    b.hidden = !show;
    if (was && show && !reduceMotion()) b.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: "ease-out" });
    if (show) count++;
  });
  byId("shelf-count").textContent = `${count} 个领域`;
  byId("shelf-empty").hidden = count > 0;
}

document.addEventListener("click", (event) => {
  const target = event.target instanceof Element ? event.target.closest<HTMLElement>("button,a") : null;
  if (!target) return;
  if (target.dataset.thread !== undefined) selectThread(Number(target.dataset.thread));
  if (target.dataset.threadPick !== undefined) selectThread(Number(target.dataset.threadPick));
  if (target.dataset.action === "clear-shelf") { byId<HTMLInputElement>("shelf-query").value = ""; filterShelf(); }
});
// vt-note（转场方案 ②）：列表行/卡 → 阅读页共享元素 morph。点击时给出发元素挂名，
// 目标页标题在 notes 页静态挂同名（transition:name="vt-note"）；过渡结束随旧 DOM 一并销毁，无需清理。
document.addEventListener("click", (event) => {
  const a = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[data-vt]") : null;
  if (!a) return;
  const svt = (document as Document & { startViewTransition?: unknown }).startViewTransition;
  if (svt && !reduceMotion()) a.style.viewTransitionName = "vt-note";
});
// 书架查找框换页后是新元素：input 走委托，回调现场读当前 DOM
document.addEventListener("input", (event) => {
  if ((event.target as HTMLElement)?.id === "shelf-query") filterShelf();
});
// Astro ClientRouter 会拦截同页锚点点击：只 pushState 改地址（moveToLocation 里相同地址的
// location.href 赋值是 no-op），hashchange/popstate/astro:page-load 全都不触发——顶栏导航
// 曾因此「地址变了、视图不动」。补发 locationchange，让路由对任何改地址方式都有响应。
for (const method of ["pushState", "replaceState"] as const) {
  const original = history[method];
  history[method] = function (this: History, ...args: Parameters<History["pushState"]>) {
    original.apply(this, args);
    window.dispatchEvent(new Event("locationchange"));
  } as typeof history.pushState;
}
// 延迟到宏任务：Astro moveToLocation 在 pushState 前后保存/恢复 document.title，
// 同步跑 route() 会被其恢复逻辑用旧标题盖掉（标题慢一拍的成因）。
let routeQueued = false;
const queueRoute = () => {
  if (routeQueued) return;
  routeQueued = true;
  setTimeout(() => { routeQueued = false; route(); }, 0);
};
window.addEventListener("hashchange", queueRoute);
window.addEventListener("locationchange", queueRoute);
window.addEventListener("resize", () => placeThumb(true));
if (document.fonts?.ready) document.fonts.ready.then(() => placeThumb(true));
document.addEventListener("astro:page-load", () => {
  route(true); // force：ClientRouter 换页回来 DOM 是新的，模块内 currentView 可能是旧值
  selectThread(0);
  initHome();
});
history.scrollRestoration = "manual";
route(true);
selectThread(0);
initHome();
