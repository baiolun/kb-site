// 研究桌交互（G2 真数据版）：书架=领域册（路由直达领域页）、桌面=最近笔记、线索=相邻问题、
// 搜索=Pagefind 全库。页内阅读视图（read/*）已随 G1 退役——笔记正文阅读归 notes 路由（G4 再评估壳内阅读）。
type ShelfBook = { id: string; title: string; domain: string; count: number; latest: string; color: string; href: string };
type NoteCard = { title: string; domain: string; date: string; href: string; color: string };
type Adjacent = { question: string; from: string; fromHref: string; domain: string; resolved: boolean; targetHref: string | null };
const data: { books: ShelfBook[]; recent: NoteCard[]; current: NoteCard | null; threads: Adjacent[] } =
  JSON.parse(document.getElementById('free-data')!.textContent!);

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const many = <T extends HTMLElement = HTMLElement>(s: string) => Array.from(document.querySelectorAll<T>(s));
let currentView = '';
let filter = '';
const scrollPositions = new Map<string, number>();

function route() {
  const raw = location.hash.slice(1);
  const view = ['desk', 'shelf', 'threads'].includes(raw) ? raw : 'desk';
  if (currentView) scrollPositions.set(currentView, window.scrollY);
  many('[data-view]').forEach((p) => (p.hidden = p.dataset.view !== view));
  many<HTMLAnchorElement>('[data-nav]').forEach((a) => {
    if (a.dataset.nav === view) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  currentView = view;
  const heading = document.querySelector<HTMLElement>(`[data-view="${view}"] h1`)!;
  document.title = `${heading.textContent} · 问野研究桌`;
  heading.focus({ preventScroll: true });
  requestAnimationFrame(() => window.scrollTo({ top: scrollPositions.get(view) || 0, behavior: 'instant' }));
}

function closeTools() {
  many<HTMLDialogElement>('dialog[open]').forEach((d) => d.close());
}
function openDialog(id: string) {
  closeTools();
  byId<HTMLDialogElement>(id).showModal();
}

function selectThread(index: number) {
  const t = data.threads[index];
  if (!t) return;
  many('[data-thread]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.thread) === index)));
  byId('thread-title').textContent = t.question;
  byId('thread-detail').textContent = t.resolved ? '这个追问已经有对应笔记了。' : '这个追问还没有对应的笔记——先回到来源，把那一段讲一遍。';
  byId('thread-from').textContent = t.from;
  byId('thread-source').setAttribute('href', t.fromHref);
  const go = byId('thread-read');
  go.setAttribute('href', t.targetHref ?? t.fromHref);
  go.childNodes[0].textContent = t.resolved ? '打开点亮的笔记' : '回到来源笔记';
  const others = data.threads.filter((_, k) => k !== index);
  many<HTMLButtonElement>('#thread-links .thread-link-chip').forEach((chip, j) => {
    const other = others[j];
    if (!other) return;
    chip.dataset.threadPick = String(data.threads.indexOf(other));
    chip.querySelector('span:last-child')!.textContent = other.question;
  });
}

function filterShelf() {
  const q = byId<HTMLInputElement>('shelf-query').value.trim().toLocaleLowerCase();
  let count = 0;
  many('[data-book-domain]').forEach((b) => {
    b.hidden = !!((filter && b.dataset.bookDomain !== filter) || !b.dataset.bookMatch!.toLocaleLowerCase().includes(q));
    if (!b.hidden) count++;
  });
  byId('shelf-count').textContent = `${count} 个领域${filter ? ` / ${filter}` : ''}`;
  byId('shelf-empty').hidden = count > 0;
  many('[data-filter]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.filter === filter)));
}

// ── 搜索 = Pagefind 全库（与 SearchUI 同一索引；dynamicImport 绕 Vite 打包转换） ──
type Page = { url?: string; meta?: Record<string, string>; excerpt: string };
let pagefind: { search: (q: string) => Promise<{ results: { data: () => Promise<Page> }[] }> } | null = null;
const dynamicImport = new Function('u', 'return import(u)') as (u: string) => Promise<any>;
async function loadPagefind() {
  if (pagefind) return pagefind;
  try {
    pagefind = await dynamicImport(`${document.documentElement.dataset.base ?? ''}/pagefind/pagefind.js`);
  } catch {
    pagefind = null;
  }
  return pagefind;
}
async function search() {
  const q = byId<HTMLInputElement>('search-query').value.trim();
  const host = byId('search-results');
  const count = byId('search-count');
  if (!q) {
    host.replaceChildren();
    count.textContent = '';
    return;
  }
  const pf = await loadPagefind();
  if (!pf) {
    count.textContent = '搜索索引还没就绪，稍后再试。';
    return;
  }
  const res = await pf.search(q);
  const hits = await Promise.all(res.results.slice(0, 8).map((r) => r.data()));
  count.textContent = `${res.results.length} 篇匹配`;
  host.replaceChildren();
  hits.forEach((h) => {
    const a = document.createElement('a');
    a.className = 'search-hit';
    a.href = h.url ?? '#';
    const mark = document.createElement('span');
    mark.textContent = (h.meta?.title ?? '?').slice(0, 1);
    const body = document.createElement('span');
    const title = document.createElement('strong');
    title.textContent = h.meta?.title ?? h.url ?? '';
    const excerpt = document.createElement('small');
    excerpt.innerHTML = h.excerpt;
    body.append(title, excerpt);
    a.append(mark, body);
    host.append(a);
  });
  if (!hits.length) {
    const p = document.createElement('p');
    p.className = 'search-empty';
    p.textContent = '没有找到。换个更短的词试试。';
    host.append(p);
  }
}

document.addEventListener('click', (event) => {
  const target = event.target instanceof Element ? event.target.closest<HTMLElement>('button,a') : null;
  if (!target) return;
  if (target.classList.contains('free-skip')) { event.preventDefault(); byId('free-main').focus(); return; }
  if (target.hasAttribute('data-close')) { target.closest<HTMLDialogElement>('dialog')?.close(); return; }
  if (target.dataset.thread !== undefined) selectThread(Number(target.dataset.thread));
  if (target.dataset.threadPick !== undefined) selectThread(Number(target.dataset.threadPick));
  if (target.dataset.filter !== undefined) { filter = target.dataset.filter; filterShelf(); }
  switch (target.dataset.action) {
    case 'search': search(); openDialog('free-search'); byId('search-query').focus(); break;
    case 'clear-shelf': filter = ''; byId<HTMLInputElement>('shelf-query').value = ''; filterShelf(); break;
  }
});
many<HTMLDialogElement>('dialog').forEach((d) => {
  d.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab') return;
    const items = Array.from(d.querySelectorAll<HTMLElement>('button:not([disabled]),input,textarea,a[href]')).filter((e) => e.getClientRects().length);
    const first = items[0], last = items.at(-1);
    if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  });
  d.addEventListener('click', (event) => { if (event.target !== d) return; const r = d.getBoundingClientRect(); if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) d.close(); });
});
document.addEventListener('keydown', (event) => {
  if (event.isComposing) return;
  if (event.key === 'Escape') { const d = document.querySelector<HTMLDialogElement>('dialog[open]'); if (d) { event.preventDefault(); d.close(); } }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); openDialog('free-search'); byId('search-query').focus(); search(); }
  if (event.key === 'Enter' && event.target === byId('search-query')) { event.preventDefault(); search(); }
});
byId('shelf-query').addEventListener('input', filterShelf);
byId('search-query').addEventListener('input', search);
window.addEventListener('hashchange', route);
history.scrollRestoration = 'manual';
route();
selectThread(0);
