// 书架的三种视图。跨页导航和搜索由全站顶栏接管。
import { navigate } from "astro:transitions/client";
import { vtStart } from "../../lib/vt";
type ShelfBook = { id: string; title: string; domain: string; count: number; latest: string; color: string; href: string };
const dataEl = document.getElementById("free-data");
const data: {
  books: ShelfBook[];
} = dataEl
  ? JSON.parse(dataEl.textContent!)
  : { books: [] };

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const many = <T extends HTMLElement = HTMLElement>(s: string) => Array.from(document.querySelectorAll<T>(s));
const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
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
  byId("shelf-count").textContent = `${count} 个领域`;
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
  const controller = new AbortController();
  document.addEventListener("astro:before-swap", () => {
    controller.abort();
    clearTimeout(resizeTimer);
  }, { once:true });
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
  }, { signal:controller.signal });
}
document.addEventListener("click", (e) => {
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>("a.bk[data-book-domain]") : null;
  if (!a || reduceMotion() || !("startViewTransition" in document)) return;
  const b = data.books.find((x) => x.domain === a.dataset.bookDomain);
  if (!b) return;
  e.preventDefault();
  e.stopPropagation();
  openBook(b, a);
}, true);

document.addEventListener("click", (e) => {
  if (e.target instanceof Element && e.target.closest('[data-action="clear-shelf"]')) {
    const input = byId<HTMLInputElement>("shelf-query");
    input.value = "";
    input.focus();
    filterShelf();
  }
});
document.addEventListener("input", (e) => {
  if ((e.target as HTMLElement)?.id === "shelf-query") filterShelf();
});
document.addEventListener("astro:page-load", wireShelf);
wireShelf();
