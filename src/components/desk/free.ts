// 研究桌三视图交互（期 3 沉淀首页版；期 5 书架三形态×三材质+书展开 morph）。
import { navigate } from "astro:transitions/client";
import { vtStart } from "../../lib/vt";
// 壳级交互（搜索/快捷键/计时/沉浸态）在 scripts/desk-shell.ts —— 全站共用，本文件只管研究桌页。
// ClientRouter 下模块每会话执行一次：document 级监听注册一次，元素级工作挂 astro:page-load 重做。
// 出场/生长动效只在首次打开播（html.navigated = ClientRouter 回访 → 直接落定，长规划 D4/D5）。
type ShelfBook = { id: string; title: string; domain: string; count: number; latest: string; color: string; href: string };
type NoteCard = { title: string; domain: string; date: string; href: string; color: string };
type Adjacent = { question: string; from: string; fromHref: string; domain: string; resolved: boolean; targetHref: string | null; related: { title: string; href: string }[] };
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

/* 沉淀视图首屏：错峰进场 → 数字滚动（首页瘦身 10-18：曲线=sparkline 服务端直出、
   领域分布=书架条承担，bars/cluster 动画段随卡片一并退场） */
function initHome() {
  const root = document.querySelector('[data-view="home"]');
  // 不看 root.hidden：直链/后退落到 #shelf、#threads 时 home 是 hidden，若在此返回，
  // 数字滚动与 .in 都不跑——之后切回首页，lede 永远停在服务端渲染的 "0"（评审#6）。
  // countTo/.in 幂等且对 hidden 视图无害，先跑掉即可。
  if (!root) return;
  const anims = many<HTMLElement>(".home-view [data-anim]");
  if (reduceMotion() || !firstVisit()) anims.forEach((e) => e.classList.add("in"));
  else requestAnimationFrame(() => requestAnimationFrame(() => anims.forEach((e) => e.classList.add("in"))));
  const t = data.totals ?? { notes: 0, domains: 0, edges: 0 };
  // D4 数据有生长 + 期 6 首屏 ≤700ms：时长统一 500ms 档，错峰 ≤180ms，最迟 680ms 落定
  countTo(byId("n-notes"), t.notes, 500);
  countTo(byId("n-domains"), t.domains, 500, 60);
  countTo(byId("n-edges"), t.edges, 500, 120);
}

/* ── 顶栏分段控件滑动指示器（nav 只在研究桌页存在；width/transform 都走合成器） ── */
function placeThumb(instant = false) {
  const thumb = document.querySelector<HTMLElement>(".nav-thumb");
  const active = document.querySelector<HTMLElement>(".studio-header nav a[aria-current='page']");
  if (!thumb) return;
  // 线索视图不在顶栏导航里（10-18 收敛为 沉淀/书架/星图）：没有任何当前项时把指示器
  // 收起，而不是停在上一项上误导「当前在书架」；回到 沉淀/书架 时 placeThumb 再点亮
  if (!active) { thumb.classList.remove("ready"); return; }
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

function applyRoute(view: string): boolean {
  // 研究桌三视图只存在于首页；ClientRouter 换页后本模块仍存活，astro:page-load 会在
  // 笔记/领域页再跑一次——没有这个守卫会把内页 <title> 改成「问野 · 研究桌」。
  // 返回是否真的切换了视图：调用方据此决定要不要回顶（在非桌面页回顶会把 Astro
  // 已保存的滚动 state 覆写成 0，后退恢复失败——B2 回归教训）。
  if (!document.querySelector("[data-view]")) return false;
  many("[data-view]").forEach((p) => (p.hidden = p.dataset.view !== view));
  many<HTMLAnchorElement>("[data-nav]").forEach((a) => {
    if (a.dataset.nav === view) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  currentView = view;
  const heading = document.querySelector<HTMLElement>(`[data-view="${view}"] h1`) ?? document.querySelector<HTMLElement>(`[data-view="${view}"]`);
  document.title = VIEW_TITLES[view] ?? `${heading?.textContent ?? ""} · 问野研究桌`;
  if (heading) heading.focus({ preventScroll: true });
  placeThumb(true);
  return true;
}

function route(force = false) {
  const raw = location.hash.slice(1);
  const view = ["home", "shelf", "threads"].includes(raw) ? raw : "home";
  if (!force && view === currentView) return;
  // 跨页 View Transition 进行中（Astro 在 html 上挂 data-astro-transition）不启动页内视图 VT：
  // 换页时 pushState→locationchange、astro:page-load 都会跑到这里，第二个 VT 会被浏览器跳过
  // （"Transition was skipped. New ViewTransition started"）。
  if (!force && document.documentElement.hasAttribute("data-astro-transition")) { applyRoute(view); return; }
  // 桌面不在场（换页途中 locationchange 先于 swap 到达）不VT不回顶：applyRoute 自己会守卫返回 false
  const onDesk = !!document.querySelector("[data-view]");
  // 同页视图切换走 View Transition（旧保持全亮、新淡入交叉）；不支持/减弱动效=直接换。
  // force（换页后重新落定）直接应用：此时 DOM 刚换来，再开 VT 没有「旧视图」可交叉，也不回顶。
  const svt = (document as Document & { startViewTransition?: (cb: () => void) => { finished: Promise<unknown> } }).startViewTransition;
  if (!force && onDesk && currentView && svt && !reduceMotion()) {
    document.documentElement.classList.add("vt-running"); // 交叉淡化期间关掉页内入场动画，避免双重动效
    // 首页⇄书架的共享元素（10-18「书架从首页快速进入」）：书架条 ↔ 陈列区对称 morph——
    // 进=书脊条放大展开成架，退=架收拢回条。命名只活在一次 VT 内（B13/B14 纪律）：
    // 拍旧快照前挂来源名，回调里切完视图摘来源名再挂目标名，finished 由 lib/vt 的
    // 原型补丁统一摘名。陈列区按当前形态取：书柜=#shelf-wall，书脊架/平摊=#shelf-host
    // （wall 形态下 host 是 display:none，挂名不参与快照）。
    const toShelf = currentView === "home" && view === "shelf";
    const toHome = currentView === "shelf" && view === "home";
    const rackSel = shelfForm === "wall" ? "#shelf-wall" : "#shelf-host";
    // 只给「在场渲染」的元素挂名：display:none 不进快照，挂名只会造孤儿组（评审#4）
    const pick = (sel: string | null) => {
      const el = sel ? document.querySelector<HTMLElement>(sel) : null;
      return el && el.offsetParent !== null ? el : null;
    };
    const src = pick(toShelf ? ".home-view .strip" : toHome ? rackSel : null);
    if (src) src.style.viewTransitionName = "vt-strip";
    // 滚动与视图切换放进同一个 VT 回调（快照拍的是新状态，滚动跳变用户看不到）；
    // 不用 rAF：新状态快照在回调返回时拍，滚动必须同步完成。退回首页滚到书架条
    // 居中：条在页中折叠线以下，回顶会让收拢 morph 的目标矩形在视口外，收尾穿帮成
    // 「架飞出屏幕」（评审#1）；进书架/线索仍回顶看页头。
    const vt = svt.call(document, () => {
      const switched = applyRoute(view);
      if (switched) {
        const anchor = toHome ? pick(".home-view .strip") : null;
        if (anchor) anchor.scrollIntoView({ block: "center" });
        else window.scrollTo(0, 0);
      }
      if (src) src.style.viewTransitionName = "";
      const dst = pick(toShelf ? rackSel : toHome ? ".home-view .strip" : null);
      if (dst) dst.style.viewTransitionName = "vt-strip";
    });
    vt.finished.finally(() => document.documentElement.classList.remove("vt-running"));
  } else {
    // 回顶只在「真的切换了视图」时做（B2）：traverse 后退由 Astro 按 history.state 恢复滚动，
    // 无差别回顶会把恢复吃掉；非桌面页 applyRoute 返回 false 也不回
    if (applyRoute(view) && !force) window.scrollTo(0, 0);
  }
}

function selectThread(index: number) {
  const t = data.threads[index];
  if (!t) return;
  if (!byId("thread-title")) return; // 研究桌外没有这套节点（换页后仍会走到这里）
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
  // 期 9：每条线带「回应它的笔记」（threads.json 的 notes；无则整块收起）
  const related = document.getElementById("thread-related");
  const list = document.getElementById("thread-notes");
  if (related && list) {
    list.replaceChildren(
      ...(t.related ?? []).map((n) => {
        const li = document.createElement("li");
        const a = document.createElement("a");
        a.dataset.vt = "";
        a.href = n.href;
        a.textContent = n.title;
        li.append(a);
        return li;
      }),
    );
    related.hidden = !(t.related ?? []).length;
  }
  const board = document.querySelector<HTMLElement>(".thread-board");
  if (board && !reduceMotion()) board.animate([{ opacity: 0.5 }, { opacity: 1 }], { duration: 200, easing: "ease-out" });
}

function filterShelf() {
  const q = byId<HTMLInputElement>("shelf-query").value.trim().toLocaleLowerCase();
  // 筛选只作用于当前形态容器（B10 真根因）：隐藏形态里的书不参与计数——
  // 旧版把书柜锚点与书脊按钮一起遍历，「光」会数出 2 个领域（同名书在两个形态各算一次）
  const scope = shelfForm === "wall" ? "#shelf-wall" : "#shelf-host";
  let count = 0;
  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const activeBook = active?.closest<HTMLElement>("[data-book-domain]") ?? null;
  many(`${scope} [data-book-domain]`).forEach((b) => {
    const show = b.dataset.bookMatch!.toLocaleLowerCase().includes(q);
    const was = b.hidden;
    b.hidden = !show;
    if (was && show && !reduceMotion()) b.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: "ease-out" });
    if (show) count++;
  });
  // 「书册厚度=篇数」只在书脊/书柜形态成立，平摊是清单行（B25 文案口径）
  byId("shelf-count").textContent = `${count} 个领域${shelfForm === "list" ? "" : " · 书册厚度 = 篇数"}`;
  byId("shelf-empty").hidden = count > 0;
  // 焦点掉落守卫（B25）：焦点原在被筛掉的书上时移到查询框，别让焦点掉到 body 丢失键盘位置
  if (activeBook && activeBook.hidden) byId<HTMLInputElement>("shelf-query")?.focus({ preventScroll: true });
  // 书柜：整排书都被过滤掉时把那排也收起来，否则空架板会撑出一片空白（书脊架/平摊不受影响）
  many(".bk-unit").forEach((u) => {
    u.hidden = !u.querySelector("a.bk:not([hidden])");
  });
  if (shelfForm === "wall") byId("shelf-wall").hidden = count === 0; // 一本不剩：整个柜子收起，只留空状态
}

/* ── 期 5：书架三形态 × 三材质 + 书展开 morph（转场方案 §2/§3）── */const SHELF_FORMS = ["spine", "wall", "list"];
const shelfStore = {
  get(k: string, d: string) { try { return localStorage.getItem(k) ?? d; } catch { return d; } },
  set(k: string, v: string) { try { localStorage.setItem(k, v); } catch { /* 存储被禁：仅本会话生效 */ } },
};
let shelfForm = shelfStore.get("kb-shelf-form-v2", "wall"); // 2026-10-17：默认换成书柜（真书），旧键保留不迁移
if (!SHELF_FORMS.includes(shelfForm)) shelfForm = "wall";
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function renderShelf() {
  const host = byId("shelf-host");
  const wall = byId("shelf-wall");
  if (!host || !wall) return;
  if (shelfForm === "wall") {
    host.replaceChildren();
    host.hidden = true; // 空架板壳还留在文档里会露出一条白框（封面墙上方的空胶囊）
    wall.hidden = false;
    filterShelf(); // B10：形态重渲染后必须重放当前筛选，否则 DOM 恢复全量、计数还是旧值
    return;
  }
  wall.hidden = true;
  host.hidden = false;
  const books = data.books;
  const frag = document.createDocumentFragment();
  if (shelfForm === "spine") {
    // 厚度=篇数 22+n×1.15px（信息编码不是装饰），高度参差但同基线。
    // 每架容量按当前可用宽度算（旧版固定 4 本一架：15 个领域在 1440 下会摊成四层空架，
    // 架板满宽后更明显）。装满才换下一架。
    const avail = Math.max(240, (host.clientWidth || 920) - 56);
    const rows: (typeof books)[] = [];
    let row: typeof books = [];
    let used = 0;
    for (const b of books) {
      const w = 22 + b.count * 1.15 + 5;
      if (row.length && used + w > avail) { rows.push(row); row = []; used = 0; }
      row.push(b);
      used += w;
    }
    if (row.length) rows.push(row);
    rows.forEach((rowBooks) => {
      const wrap = document.createElement("div");
      wrap.className = "rack-wrap";
      const rack = document.createElement("div");
      rack.className = "rack";
      rowBooks.forEach((b, i) => {
        const el = document.createElement("button");
        el.type = "button";
        el.className = "spine grain";
        el.dataset.bookDomain = b.domain;
        el.dataset.bookMatch = b.title;
        el.style.setProperty("--c", b.color);
        el.style.setProperty("--th", `${(22 + b.count * 1.15).toFixed(1)}px`);
        el.style.setProperty("--h", `${150 + ((b.count * 7 + i * 13) % 34)}px`);
        el.title = `${b.title} · ${b.count} 篇`;
        el.innerHTML = `<span>${b.title}</span><i class="page"></i><i class="gloss"></i><i class="mat"></i><i class="cover"><b>${b.title}</b></i>`;
        el.addEventListener("click", () => openBook(b, el));
        rack.appendChild(el);
      });
      const plank = document.createElement("div");
      plank.className = "plank";
      wrap.append(rack, plank);
      frag.appendChild(wrap);
    });
  } else {
    const list = document.createElement("div");
    list.className = "shelf-list";
    books.forEach((b) => {
      const a = document.createElement("a");
      a.href = b.href;
      a.dataset.bookDomain = b.domain;
      a.dataset.bookMatch = b.title;
      a.style.setProperty("--c", b.color);
      a.innerHTML = `<i></i><span class="n">${b.title}</span><span class="m">${b.count} 篇</span><span class="m">${b.latest || "—"}</span>`;
      a.addEventListener("click", (e) => { e.preventDefault(); openBook(b, a); });
      list.appendChild(a);
    });
    frag.appendChild(list);
  }
  host.replaceChildren(frag);
  filterShelf(); // B10：书脊架/平摊是重建 DOM，重建后同样重放当前筛选
}

/* 书展开（方案 §3 三段时序）：抽书 140ms →（书脊架）翻开 320ms → 书矩形 morph 成领域页页头 400ms。
   目标页头 .pv-mainline 的 vt-book 名由 lib/vt.ts 在 after-swap 动态挂（静态名会造孤儿组重影，B13）；
   reduced-motion 直接导航。 */
async function openBook(b: ShelfBook, el: HTMLElement) {
  const reduce = reduceMotion();
  const canVT = !reduce && "startViewTransition" in document;
  // 书柜（真书）：封面绕书脊翻开（420ms 曲线），310ms 时拍快照——在翻开途中切入领域页，
  // 比等它合上再跳更连续；书脊架仍是「抽书 → 翻开」两段；平摊直接导航。
  if (!reduce && el.classList.contains("bk")) {
    el.classList.add("opening");
    await wait(310);
  } else if (!reduce && el.classList.contains("spine")) {
    el.classList.add("pulling");
    await wait(140);
    el.classList.add("opening");
    await wait(300); // 与 .spine>.cover 的 --dur-panel 一致；旧值 220 会在封面翻到一半时拍快照
  }
  if (canVT) vtStart("vt-book", el);
  navigate(b.href);
}

/* 材质切换：从按钮位置圆形揭幕（方案 §4-⑧——「质感可选」最合适的一次揭示） */
function switchMaterial(mat: string, originEl: HTMLElement) {
  const root = document.documentElement;
  if (root.dataset.material === mat) return;
  const apply = () => {
    root.dataset.material = mat;
    shelfStore.set("kb-material", mat);
  };
  type VT = { ready: Promise<unknown>; finished: Promise<unknown> };
  const svt = (document as Document & { startViewTransition?: (cb: () => void) => VT }).startViewTransition;
  if (!svt || reduceMotion()) { apply(); return; }
  root.classList.add("vt-material");
  // 关键：状态必须在 VT 回调里改。先改再 startViewTransition，旧快照已经含新材质，
  // 新旧快照完全相同 → 圆形揭幕覆盖的是一模一样的图，视觉上等于瞬切（审计 B9）。
  const vt = svt.call(document, apply);
  vt.ready
    .then(() => {
      const r = originEl.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const maxR = Math.hypot(Math.max(cx, innerWidth - cx), Math.max(cy, innerHeight - cy));
      root.animate(
        { clipPath: [`circle(0px at ${cx}px ${cy}px)`, `circle(${maxR}px at ${cx}px ${cy}px)`] },
        { duration: 300, easing: "cubic-bezier(.2,0,0,1)", pseudoElement: "::view-transition-new(root)" },
      );
    })
    .catch(() => { /* 快照失败：但 apply 已在回调里执行，材质仍会生效 */ })
    .finally(() => { vt.finished.finally(() => root.classList.remove("vt-material")); });
}

/* 形态切换的容器过渡（转场方案 ⑧ / 期 7）：只对书架视图开 VT 并动态挂名 vt-shelf——
   不挂名就是整页根交叉，标题/控制条会跟着淡一下；静态挂名会在其它导航里造孤儿组（B13），
   故快照结束即摘名。reduced-motion / 不支持 VT = 直接渲染。 */
function switchForm() {
  const area = document.querySelector<HTMLElement>('[data-view="shelf"]');
  const svt = (document as Document & { startViewTransition?: (cb: () => void) => { finished: Promise<unknown> } }).startViewTransition;
  if (!area || !svt || reduceMotion()) { renderShelf(); return; }
  area.style.viewTransitionName = "vt-shelf";
  const vt = svt.call(document, () => renderShelf());
  vt.finished.finally(() => { area.style.viewTransitionName = ""; });
}

function wireShelf() {
  const formSeg = byId("shelf-form-seg");
  const matSeg = byId("shelf-mat-seg");
  if (!formSeg || !matSeg || formSeg.dataset.wired) return;
  formSeg.dataset.wired = "1";
  // radiogroup 语义（B25）：aria-checked + roving tabindex；方向键/Home/End 移动并选中
  const paint = () => {
    formSeg.querySelectorAll("button").forEach((b) => {
      const on = b.dataset.form === shelfForm;
      b.setAttribute("aria-checked", String(on));
      b.tabIndex = on ? 0 : -1;
    });
    const mat = document.documentElement.dataset.material ?? "paper";
    matSeg!.querySelectorAll("button").forEach((b) => {
      const on = b.dataset.mat === mat;
      b.setAttribute("aria-checked", String(on));
      b.tabIndex = on ? 0 : -1;
    });
  };
  for (const seg of [formSeg, matSeg]) {
    seg.addEventListener("keydown", (e) => {
      const btns = [...seg.querySelectorAll<HTMLButtonElement>("button[role='radio']")];
      const i = Math.max(0, btns.findIndex((b) => b.getAttribute("aria-checked") === "true"));
      let n = i;
      if (e.key === "ArrowRight" || e.key === "ArrowDown") n = (i + 1) % btns.length;
      else if (e.key === "ArrowLeft" || e.key === "ArrowUp") n = (i - 1 + btns.length) % btns.length;
      else if (e.key === "Home") n = 0;
      else if (e.key === "End") n = btns.length - 1;
      else return;
      e.preventDefault();
      btns[n].focus();
      btns[n].click(); // radio 语义：移动即选中
    });
  }
  formSeg.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-form]");
    if (!b || b.dataset.form === shelfForm) return;
    shelfForm = b.dataset.form!;
    shelfStore.set("kb-shelf-form-v2", shelfForm);
    paint();
    switchForm();
  });
  matSeg.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-mat]");
    if (!b) return;
    switchMaterial(b.dataset.mat!, b);
    paint();
  });
  document.documentElement.dataset.material = shelfStore.get("kb-material", "paper");
  paint();
  renderShelf();
  // 架内容量按可用宽度算：窗口宽度变化超过一档就重排（否则桌面→窄窗会横向溢出）
  let rackWidth = byId("shelf-host")?.clientWidth ?? 0;
  let resizeTimer = 0;
  window.addEventListener("resize", () => {
    if (shelfForm !== "spine") return;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      const w = byId("shelf-host")?.clientWidth ?? 0;
      if (!w || Math.abs(w - rackWidth) < 40) return;
      rackWidth = w;
      renderShelf();
      filterShelf();
    }, 150) as unknown as number;
  });
}
// 书柜（服务端 <a>）与首页书架条（.spine-s 同语义）点击：先翻开，再挂名 morph。
// 必须走捕获阶段并 stopPropagation —— ClientRouter 在 document 冒泡阶段拦截内部链接，
// 若让它先跑，它会立刻启动一次 VT 并导航，我们的「翻开 310ms」就白等了（还会报
// “Transition was skipped. New ViewTransition started”）。书架条是平面小书脊，
// openBook 的翻开分支按类名跳过，直接挂名导航（vt-morph 通道下根不动，书脊长成页头）。
document.addEventListener("click", (e) => {
  const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>("a.bk[data-book-domain], a.spine-s[data-book-domain]") : null;
  if (!a || reduceMotion() || !("startViewTransition" in document)) return; // 放行默认导航（无 VT / RM）
  const b = data.books.find((x) => x.domain === a.dataset.bookDomain);
  if (!b) return;
  e.preventDefault();
  e.stopPropagation();
  openBook(b, a);
}, true);

document.addEventListener("click", (event) => {
  const target = event.target instanceof Element ? event.target.closest<HTMLElement>("button,a") : null;
  if (!target) return;
  if (target.dataset.thread !== undefined) selectThread(Number(target.dataset.thread));
  if (target.dataset.threadPick !== undefined) selectThread(Number(target.dataset.threadPick));
  if (target.dataset.action === "clear-shelf") { byId<HTMLInputElement>("shelf-query").value = ""; filterShelf(); }
});
// vt-note（转场方案 ②）：列表行/卡 → 阅读页共享元素 morph。点击时经 lib/vt 给出发元素挂名，
// 目标页标题在 after-swap 动态挂同名（notes 页 h1 不再静态挂，B13/B14）；page-load 统一摘名。
// 修饰键/非左键放行给浏览器（Ctrl 点=新开标签页，挂名只会造成下一次转场判重）。
document.addEventListener("click", (event) => {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const a = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[data-vt]") : null;
  if (!a) return;
  const svt = (document as Document & { startViewTransition?: unknown }).startViewTransition;
  if (svt && !reduceMotion()) vtStart("vt-note", a);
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
  // 顺序有讲究（B2）：traverse 后退时 Astro 在 swap 后按 state 恢复滚动，page-load 随后到——
  // 若先 route() 切视图，shelf 视图此刻书柜仍 hidden 等 renderShelf 填充，文档瞬态塌缩，
  // 恢复的滚动位置被钳到 0；先 wireShelf()（renderShelf 撑起书架）再切视图，塌缩窗口不存在
  wireShelf();
  route(true); // force：ClientRouter 换页回来 DOM 是新的，模块内 currentView 可能是旧值
  selectThread(0);
  initHome();
});
// scrollRestoration 由 Astro ClientRouter 自己管理（router.js 按状态恢复 traverse 滚动），
// 全局手动设置是多余的死代码，已删（S2）
wireShelf();
route(true);
selectThread(0);
initHome();
