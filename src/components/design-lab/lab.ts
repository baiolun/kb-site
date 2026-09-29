// Layout prototype only: no production storage, vault writes, network calls or AI.
type Note = { title: string; desc: string; domain: string; status: string; icon: string };
type FixtureData = { notes: Note[]; questions: string[][] };
const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const all = <T extends HTMLElement = HTMLElement>(selector: string) => Array.from(document.querySelectorAll<T>(selector));
const fixtures: FixtureData = JSON.parse(el('lab-fixtures').textContent || '{"notes":[],"questions":[]}');
const knownViews = new Set(['home', 'library', 'domain', 'note', 'questions', 'graph', 'search']);
let currentView = '';
const positions = new Map<string, number>();
let focusedReading = false;
let selectedQuestion = 0;
const readingContext = el('reading-context');
const contextHome = readingContext.parentElement!;
const contextDialog = el<HTMLDialogElement>('lab-context-dialog');

function setPressed(selector: string, attribute: string, value: string) {
  all<HTMLButtonElement>(selector).forEach(button => button.setAttribute('aria-pressed', String(button.getAttribute(attribute) === value)));
}
function setFocusReading(value: boolean) {
  focusedReading = value;
  document.body.classList.toggle('lab-focus', value && currentView === 'note');
  const button = document.querySelector<HTMLButtonElement>('[data-action="focus"]')!;
  button.setAttribute('aria-pressed', String(value));
  button.querySelector('span')!.textContent = value ? '退出专注' : '专注阅读';
}
function route(initial = false) {
  const candidate = location.hash.slice(1);
  const next = knownViews.has(candidate) ? candidate : 'home';
  if (next === currentView) return;
  if (currentView) positions.set(currentView, window.scrollY);
  currentView = next;
  all('[data-view]').forEach(view => { view.hidden = view.dataset.view !== next; });
  const navView = ['domain', 'note', 'search'].includes(next) ? 'library' : next;
  all<HTMLAnchorElement>('[data-nav]').forEach(link => {
    if (link.dataset.nav === navView) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  document.body.classList.toggle('lab-focus', focusedReading && next === 'note');
  const heading = document.querySelector<HTMLElement>(`[data-view="${next}"] h1`)!;
  document.title = `${heading.textContent} · 问野布局提案`;
  if (!initial) heading.focus({ preventScroll: true });
  requestAnimationFrame(() => window.scrollTo({ top: positions.get(next) ?? 0, behavior: 'instant' }));
}
function closeDialogs() {
  all<HTMLDialogElement>('dialog[open]').forEach(dialog => dialog.close());
}
function openDialog(id: string) {
  closeDialogs();
  const dialog = el<HTMLDialogElement>(id);
  dialog.showModal();
}
all<HTMLDialogElement>('dialog').forEach(dialog => {
  dialog.addEventListener('keydown', event => {
    if (event.key !== 'Tab') return;
    const focusables = Array.from(dialog.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input, select, textarea, [tabindex="0"]'))
      .filter(item => item.getClientRects().length > 0);
    const first = focusables[0];
    const last = focusables.at(-1);
    if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault(); last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault(); first.focus();
    }
  });
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
  });
});
contextDialog.addEventListener('close', () => {
  // Move the same panel back, rather than clone IDs, input state and listeners.
  contextHome.append(readingContext);
});
function openContext() {
  openDialog('lab-context-dialog');
  el('context-dialog-slot').append(readingContext);
}
function openPreview(index: number) {
  const note = fixtures.notes[index];
  if (!note) return;
  el('preview-title').textContent = note.title;
  el('preview-domain').textContent = `${note.domain} / ${note.status}（示例状态）`;
  el('preview-desc').textContent = note.desc;
  openDialog('lab-preview');
}
function filterLibrary() {
  const term = el<HTMLInputElement>('library-query').value.trim().toLocaleLowerCase();
  const domain = el<HTMLSelectElement>('library-domain').value;
  let visible = 0;
  all('[data-note-row]').forEach(row => {
    const match = (row.dataset.match || '').toLocaleLowerCase().includes(term) && (!domain || row.dataset.domain === domain);
    row.hidden = !match;
    if (match) visible++;
  });
  el('library-count').textContent = `${visible} 篇示例笔记${domain ? ` / ${domain}` : ''}`;
  el('library-empty').hidden = visible > 0;
}
function renderResults(term: string, containerId: string, countId: string) {
  const needle = term.trim().toLocaleLowerCase();
  const matches = fixtures.notes.map((note, index) => ({ note, index })).filter(({ note }) => `${note.title} ${note.desc} ${note.domain}`.toLocaleLowerCase().includes(needle));
  const container = el(containerId);
  container.replaceChildren();
  el(countId).textContent = `${matches.length} 条示例结果${needle ? ` · “${term.trim()}”` : ' · 输入关键词缩小范围'}`;
  for (const { note, index } of matches) {
    const button = document.createElement('button');
    button.className = 'lab-search-result';
    button.dataset.preview = String(index);
    const title = document.createElement('strong');
    title.textContent = note.title;
    const desc = document.createElement('span');
    desc.textContent = note.desc;
    const domain = document.createElement('small');
    domain.textContent = `${note.domain} · 预览`;
    button.append(title, desc, domain);
    container.append(button);
  }
  if (!matches.length) {
    const message = document.createElement('p');
    message.className = 'lab-search-empty';
    message.textContent = '没有匹配的示例。试试“HTTP”或清空关键词。';
    const clear = document.createElement('button');
    clear.className = 'lab-button';
    clear.textContent = '清空关键词';
    clear.addEventListener('click', () => {
      const input = el<HTMLInputElement>(containerId === 'dialog-results' ? 'dialog-query' : 'page-query');
      input.value = '';
      renderResults('', containerId, countId);
      input.focus();
    });
    container.append(message, clear);
  }
}
function selectQuestion(index: number) {
  const q = fixtures.questions[index];
  if (!q) return;
  selectedQuestion = index;
  ['question-id', 'question-title', 'question-source', 'question-state', 'question-body'].forEach((id, i) => { el(id).textContent = q[i]; });
  all<HTMLButtonElement>('[data-question]').forEach(button => button.setAttribute('aria-pressed', String(Number(button.dataset.question) === index)));
}
function filterQuestions(state: string) {
  setPressed('[data-q-filter]', 'data-q-filter', state);
  const allowed: number[] = [];
  all('[data-question][data-state]').forEach(button => {
    button.hidden = Boolean(state && button.dataset.state !== state);
    if (!button.hidden) allowed.push(Number(button.dataset.question));
  });
  all('[data-map-state]').forEach(button => { button.hidden = Boolean(state && button.dataset.mapState !== state); });
  if (!allowed.includes(selectedQuestion)) selectQuestion(allowed[0]);
}
const nodes = ['npm scripts 机制', 'package.json', '环境变量', 'npm install', 'Vite 与 HMR'];
function selectNode(index: number) {
  if (!nodes[index]) return;
  el('node-title').textContent = nodes[index];
  el('node-description').textContent = index === 0 ? '当前中心笔记。选中相邻节点，在这里看它与中心的关系。' : `这是“${nodes[index]}”的节点详情位置。真实版本显示笔记摘要与链接来源。`;
  el('node-relation').textContent = index === 0 ? '4 条示例连接' : '与 npm scripts 相连（示例）';
  all<HTMLButtonElement>('[data-node]').forEach(button => button.setAttribute('aria-pressed', String(Number(button.dataset.node) === index)));
}

document.addEventListener('click', event => {
  const target = event.target instanceof Element ? event.target.closest<HTMLElement>('button,a') : null;
  if (!target) return;
  if (target.classList.contains('lab-skip')) {
    event.preventDefault(); el('lab-main').focus(); return;
  }
  if (target.hasAttribute('data-close')) {
    target.closest<HTMLDialogElement>('dialog')?.close();
    return;
  }
  if (target.hasAttribute('data-close-link')) {
    closeDialogs();
    if (location.hash === target.getAttribute('href')) el('note-title').focus({ preventScroll: true });
  }
  if (target.dataset.preview !== undefined) openPreview(Number(target.dataset.preview));
  if (target.dataset.domainFilter) {
    el<HTMLSelectElement>('library-domain').value = target.dataset.domainFilter;
    el<HTMLInputElement>('library-query').value = '';
    filterLibrary();
  }
  if (target.dataset.pickQuestion !== undefined) {
    filterQuestions('');
    selectQuestion(Number(target.dataset.pickQuestion));
  }
  if (target.dataset.question !== undefined) selectQuestion(Number(target.dataset.question));
  if (target.dataset.qFilter !== undefined) filterQuestions(target.dataset.qFilter);
  if (target.dataset.qMode) {
    setPressed('[data-q-mode]', 'data-q-mode', target.dataset.qMode);
    el('question-list').hidden = target.dataset.qMode !== 'list';
    el('question-map').hidden = target.dataset.qMode !== 'map';
  }
  if (target.dataset.node !== undefined) selectNode(Number(target.dataset.node));
  if (target.dataset.context) {
    setPressed('[data-context]', 'data-context', target.dataset.context);
    all('[data-context-panel]').forEach(panel => { panel.hidden = panel.dataset.contextPanel !== target.dataset.context; });
  }
  if (target.dataset.scroll) {
    event.preventDefault();
    closeDialogs();
    const heading = el(target.dataset.scroll);
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: 'start', behavior: 'instant' });
    all<HTMLAnchorElement>('[data-scroll]').forEach(link => {
      if (link.dataset.scroll === target.dataset.scroll) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
  }
  if (target.dataset.themeChoice) {
    document.documentElement.dataset.theme = target.dataset.themeChoice;
    setPressed('[data-theme-choice]', 'data-theme-choice', target.dataset.themeChoice);
  }
  if (target.dataset.font) {
    document.documentElement.style.setProperty('--font-reading', target.dataset.font === 'serif' ? '"Noto Serif SC", "Songti SC", serif' : 'var(--font-ui)');
    setPressed('[data-font]', 'data-font', target.dataset.font);
  }
  if (target.dataset.size) {
    document.documentElement.style.setProperty('--reading-size', `${target.dataset.size}px`);
    setPressed('[data-size]', 'data-size', target.dataset.size);
  }
  switch (target.dataset.action) {
    case 'search':
      renderResults(el<HTMLInputElement>('dialog-query').value, 'dialog-results', 'dialog-result-count');
      openDialog('lab-search-dialog');
      el('dialog-query').focus();
      break;
    case 'prefs': openDialog('lab-prefs'); break;
    case 'context': openContext(); break;
    case 'focus': setFocusReading(!focusedReading); break;
    case 'density': {
      const compact = document.body.classList.toggle('lab-compact');
      target.setAttribute('aria-pressed', String(compact));
      target.querySelector('span')!.textContent = compact ? '切换舒适列表' : '切换紧凑列表';
      break;
    }
    case 'clear-library':
      el<HTMLInputElement>('library-query').value = '';
      el<HTMLSelectElement>('library-domain').value = '';
      filterLibrary();
      break;
    case 'all-results': {
      const query = el<HTMLInputElement>('dialog-query').value;
      el<HTMLInputElement>('page-query').value = query;
      renderResults(query, 'page-results', 'page-result-count');
      closeDialogs();
      location.hash = 'search';
      break;
    }
  }
});
el('library-query').addEventListener('input', filterLibrary);
el('library-domain').addEventListener('change', filterLibrary);
el('dialog-query').addEventListener('input', () => renderResults(el<HTMLInputElement>('dialog-query').value, 'dialog-results', 'dialog-result-count'));
el('page-query').addEventListener('input', () => renderResults(el<HTMLInputElement>('page-query').value, 'page-results', 'page-result-count'));
document.addEventListener('keydown', event => {
  if (event.isComposing) return;
  if (event.key === 'Escape') {
    const dialog = document.querySelector<HTMLDialogElement>('dialog[open]');
    if (dialog) {
      // Search inputs can consume Escape to clear text; close the tool layer explicitly.
      event.preventDefault();
      dialog.close();
      return;
    }
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    if (!el<HTMLDialogElement>('lab-search-dialog').open) {
      renderResults(el<HTMLInputElement>('dialog-query').value, 'dialog-results', 'dialog-result-count');
      openDialog('lab-search-dialog');
    }
    el('dialog-query').focus();
  }
  if (event.key === 'Escape' && !document.querySelector('dialog[open]') && focusedReading) {
    setFocusReading(false);
    document.querySelector<HTMLButtonElement>('[data-action="focus"]')!.focus();
  }
  if (event.key === 'Enter' && event.target === el('dialog-query')) {
    event.preventDefault();
    el('dialog-results').querySelector<HTMLButtonElement>('.lab-search-result')?.click();
  }
});
window.addEventListener('hashchange', () => route());
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
renderResults('', 'page-results', 'page-result-count');
route(true);



