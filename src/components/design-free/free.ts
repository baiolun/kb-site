type Book = {id:string;title:string;short:string;subtitle:string;domain:string;kind:string;chapters:string[]};
type Thread = {id:string;question:string;label:string;book:string;detail:string};
const data: {books:Book[];threads:Thread[]} = JSON.parse(document.getElementById('free-data')!.textContent!);
const byId = <T extends HTMLElement = HTMLElement>(id:string) => document.getElementById(id) as T;
const many = <T extends HTMLElement = HTMLElement>(s:string) => Array.from(document.querySelectorAll<T>(s));
let currentView = '';
let currentBook = 'gpu';
let returnTo = '#desk';
let filter = '';
let largeType = false;
const scrollPositions = new Map<string,number>();
const drafts = new Map<string,string>();
function route() {
  const [raw,id] = location.hash.slice(1).split('/');
  const view = ['desk','shelf','threads','read'].includes(raw) ? raw : 'desk';
  const key = view === 'read' ? `read/${id || 'gpu'}` : view;
  if(currentView) scrollPositions.set(currentView,window.scrollY);
  if(view === 'read') {
    const book = data.books.find(b=>b.id===id) || data.books[0];
    currentBook = book.id;
    byId('reading-title').textContent = book.title;
    byId('reader-subtitle').textContent = book.subtitle;
    byId('reader-category').textContent = book.domain;
    byId('reader-domain').textContent = book.domain;
    many('[data-reader-art]').forEach(a=>a.hidden=a.dataset.readerArt!==book.id);
    book.chapters.forEach((title,i)=>{
      byId(`chapter-${i}`).textContent=title;
      document.querySelector(`[data-chapter-jump="${i}"] strong`)!.textContent=title;
    });
    const intros:Record<string,string>={gpu:'先从屏幕上的图像出发。术语可以稍后再补，眼前更值得追问的是：我们描述的场景，经过了什么，才成为看得见的像素？',http:'点击一个链接，看起来只是一瞬间。把这段时间慢慢展开，你会发现，“发出请求”与“收到结果”之间，还有许多值得辨认的环节。',rank:'先把向量想成方向，把方程想成约束。我们不是急着计算一个数字，而是想知道：哪些信息是新的，哪些只是在重复已经知道的事？',model:'模型、工具、应用，经常出现在同一段讨论里。先把它们分开，再画出连接，很多看似复杂的问题就有了更明确的位置。'};
    byId('reader-intro').textContent=intros[book.id];
    byId<HTMLTextAreaElement>('scratch-draft').value=drafts.get(book.id)||'';
    byId('note-indicator').hidden=!drafts.get(book.id)?.trim();
  }
  many('[data-view]').forEach(p=>p.hidden=p.dataset.view!==view);
  const navKey=view==='read'?(currentView.split('/')[0]||'desk'):view;
  many<HTMLAnchorElement>('[data-nav]').forEach(a=>{
    if(a.dataset.nav===navKey)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
  });
  currentView=key;
  const heading=document.querySelector<HTMLElement>(`[data-view="${view}"] h1`)!;
  document.title=`${heading.textContent} · 问野研究桌`;
  heading.focus({preventScroll:true});
  requestAnimationFrame(()=>{window.scrollTo({top:scrollPositions.get(key)||0,behavior:'instant'});updateProgress();});
}
function closeTools() { many<HTMLDialogElement>('dialog[open]').forEach(d=>d.close()); }
function openBook(id:string) {
  closeTools();
  if(!currentView.startsWith('read/')) returnTo=location.hash||'#desk';
  location.hash=`read/${id}`;
}
function openDialog(id:string) {closeTools();byId<HTMLDialogElement>(id).showModal();}
function tool(mode:'notes'|'contents') {
  byId('tool-notes').hidden=mode!=='notes';
  byId('tool-contents').hidden=mode!=='contents';
  byId('tool-title').textContent=mode==='notes'?'留一张便笺。':'这篇从哪里读起。';
  byId('tool-caption').textContent=data.books.find(b=>b.id===currentBook)!.short;
  openDialog('free-tools');
}
function selectThread(index:number) {
  const t=data.threads[index];if(!t)return;
  many('[data-thread]').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.thread)===index)));
  byId('thread-title').textContent=t.question;byId('thread-detail').textContent=t.detail;
  byId('thread-book-title').textContent=data.books.find(b=>b.id===t.book)!.short;
  byId('thread-book').dataset.openBook=t.book;byId('thread-read').dataset.openBook=t.book;
  const others=data.threads.filter((_,k)=>k!==index);
  many<HTMLButtonElement>('#thread-links .thread-link-chip').forEach((chip,j)=>{
    const other=others[j];if(!other)return;
    chip.dataset.threadPick=String(data.threads.indexOf(other));
    chip.querySelector('span:last-child')!.textContent=other.question;
  });
}
function filterShelf() {
  const q=byId<HTMLInputElement>('shelf-query').value.trim().toLocaleLowerCase();let count=0;
  many('[data-book-domain]').forEach(b=>{
    b.hidden=!!((filter&&b.dataset.bookDomain!==filter)||!b.dataset.bookMatch!.toLocaleLowerCase().includes(q));if(!b.hidden)count++;
  });
  byId('shelf-count').textContent=`${count} 篇样例笔记${filter?` / ${filter}`:''}`;
  byId('shelf-empty').hidden=count>0;
  many('[data-filter]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.filter===filter)));
}
function search() {
  const q=byId<HTMLInputElement>('search-query').value.trim().toLocaleLowerCase();
  const hits=data.books.filter(b=>`${b.title} ${b.short} ${b.subtitle} ${b.domain}`.toLocaleLowerCase().includes(q));
  const host=byId('search-results');host.replaceChildren();
  byId('search-count').textContent=`${hits.length} 篇匹配的样例笔记`;
  hits.forEach(b=>{
    const button=document.createElement('button');button.className='search-hit';button.dataset.openBook=b.id;
    const mark=document.createElement('span');mark.textContent=b.domain.slice(0,1);
    const body=document.createElement('span');const title=document.createElement('strong');title.textContent=b.title;
    const summary=document.createElement('small');summary.textContent=b.subtitle;body.append(title,summary);button.append(mark,body);host.append(button);
  });
  if(!hits.length){const p=document.createElement('p');p.className='search-empty';p.textContent='没有找到。可以试试“GPU”“请求”或“秩”。';const clear=document.createElement('button');clear.className='text-button';clear.textContent='清空关键词';clear.addEventListener('click',()=>{byId<HTMLInputElement>('search-query').value='';search();byId('search-query').focus();});host.append(p,clear);}
}
function updateProgress() {
  if(!currentView.startsWith('read/'))return;
  const article=document.querySelector<HTMLElement>('.reader-paper')!;
  const distance=article.offsetTop+article.offsetHeight-window.innerHeight;
  const fraction=Math.max(0,Math.min(1,window.scrollY/Math.max(1,distance)));
  byId('reading-progress').textContent=`已读 ${Math.round(fraction*100)}%`;
  byId('reading-progress-fill').style.transform=`scaleX(${fraction})`;
}
document.addEventListener('click',event=>{
  const target=event.target instanceof Element?event.target.closest<HTMLElement>('button,a'):null;if(!target)return;
  if(target.classList.contains('free-skip')){event.preventDefault();byId('free-main').focus();return;}
  if(target.hasAttribute('data-close')){target.closest<HTMLDialogElement>('dialog')?.close();return;}
  if(target.dataset.openBook){openBook(target.dataset.openBook);return;}
  if(target.dataset.thread!==undefined)selectThread(Number(target.dataset.thread));
  if(target.dataset.threadPick!==undefined)selectThread(Number(target.dataset.threadPick));
  if(target.dataset.filter!==undefined){filter=target.dataset.filter;filterShelf();}
  if(target.dataset.chapterJump!==undefined){closeTools();const h=byId(`chapter-${target.dataset.chapterJump}`);h.tabIndex=-1;h.focus({preventScroll:true});h.scrollIntoView({block:'start',behavior:'instant'});}
  switch(target.dataset.action){
    case 'search':search();openDialog('free-search');byId('search-query').focus();break;
    case 'notes':tool('notes');break;
    case 'contents':tool('contents');break;
    case 'type':largeType=!largeType;document.documentElement.style.setProperty('--read-size',largeType?'20px':'18px');byId('type-size').textContent=largeType?'20':'18';target.setAttribute('aria-label',`切换正文大小，当前 ${largeType?20:18} 像素`);updateProgress();break;
    case 'return':location.hash=returnTo;break;
    case 'clear-shelf':filter='';byId<HTMLInputElement>('shelf-query').value='';filterShelf();break;
  }
});
many<HTMLDialogElement>('dialog').forEach(d=>{
  d.addEventListener('keydown',event=>{
    if(event.key!=='Tab')return;
    const items=Array.from(d.querySelectorAll<HTMLElement>('button:not([disabled]),input,textarea,a[href]')).filter(e=>e.getClientRects().length);
    const first=items[0],last=items.at(-1);if(!first||!last)return;
    if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
    else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
  });
  d.addEventListener('click',event=>{if(event.target!==d)return;const r=d.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)d.close();});
});
document.addEventListener('keydown',event=>{
  if(event.isComposing)return;
  if(event.key==='Escape'){const d=document.querySelector<HTMLDialogElement>('dialog[open]');if(d){event.preventDefault();d.close();}}
  if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'){event.preventDefault();search();openDialog('free-search');byId('search-query').focus();}
  if(event.key==='Enter'&&event.target===byId('search-query')){event.preventDefault();byId('search-results').querySelector<HTMLButtonElement>('.search-hit')?.click();}
});
byId('shelf-query').addEventListener('input',filterShelf);byId('search-query').addEventListener('input',search);
byId('scratch-draft').addEventListener('input',()=>{const value=byId<HTMLTextAreaElement>('scratch-draft').value;drafts.set(currentBook,value);byId('note-indicator').hidden=!value.trim();});
window.addEventListener('hashchange',route);window.addEventListener('scroll',updateProgress,{passive:true});window.addEventListener('resize',updateProgress);
history.scrollRestoration='manual';route();
