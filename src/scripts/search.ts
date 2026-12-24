import { withBase } from '../lib/base';
import { noteHref } from '../lib/noteHref';
import { get,elem,questions,questionHref,recent,jumpTo,placeHref } from './personal';
import { openDialog } from './desk-shell';
import { editQuestion } from './questions';

type Entry = {
  id:string; title:string; domain:string; keys:string; sections:[string,string][]; body?:string;
};
type Hit = { href:string; title:string; meta:string; score:number };
type Pagefind = { search:(term:string)=>Promise<{results:{data:()=>Promise<{
  url:string; excerpt:string; meta:{title?:string}; sub_results?:{url:string;title:string}[]
}>}[]}> };

let index:Promise<Entry[]> | undefined;
let pagefind:Promise<Pagefind> | undefined;
let queryId=0;
let selected=0;
let searchTimer:number;

const normalized=(s:string) => s.normalize('NFKC').toLowerCase().replace(/\s/g,'');
const load=()=>index??=fetch(withBase('/catalog.json'))
  .then(res=>{ if(!res.ok)throw Error('catalog'); return res.json(); })
  .catch(e=>{index=undefined; throw e;});

function highlight(text:string, term:string, el:HTMLElement) {
  const start=text.toLowerCase().indexOf(term.toLowerCase());
  if (start<0 || !term) el.textContent=text;
  else el.append(text.slice(0,start),elem('mark',text.slice(start,start+term.length)),text.slice(start+term.length));
}

function localHits(entries:Entry[],term:string) {
  const q=normalized(term);
  const hits:Hit[]=[];
  for (const item of questions()) {
    if(normalized([item.text,item.answer,item.quote].join(' ')).includes(q)) {
      hits.push({title:item.text.slice(0,120),href:questionHref(item.id),meta:'我的问题'+(item.place?' · '+item.place.title:''),score:2});
    }
  }
  for (const n of entries) {
    const title=normalized(n.title);
    let score=title===q ? 0 : title.includes(q)?1:normalized(n.keys).includes(q)?4:normalized(n.domain).includes(q)?5:10;
    const section=n.sections.find(([s])=>normalized(s).includes(q));
    const href=noteHref(n.id);
    if(score<10) hits.push({title:n.title,href,meta:n.domain,score});
    if(section) hits.push({title:section[0],href:href+jumpTo(section[1]),meta:n.title+' · 小节',score:3});
    else if (score===10 && n.body) {
      const start=n.body.toLowerCase().indexOf(term.toLowerCase());
      if(start>=0) hits.push({title:n.title,href,meta:n.body.slice(Math.max(0,start-24),start+62),score:6});
    }
  }
  return hits.sort((a,b)=>a.score-b.score);
}

async function fullText(term:string) {
  const src=withBase('/pagefind/pagefind.js');
  pagefind??=import(/* @vite-ignore */src).catch(err=>{pagefind=undefined; throw err;});
  const result=await (await pagefind).search(term);
  const pages=await Promise.all(result.results.slice(0,30).map(hit=>hit.data()));
  return pages.map(hit=>{
    const section=hit.sub_results?.find(s=>s.url.includes('#'));
    const excerpt=hit.excerpt.replace(/<[^>]*>/g,'').replaceAll('&amp;','&').replaceAll('&quot;','"').replace(/​/g,'');
    return {href:section?.url||hit.url,title:hit.meta.title||section?.title||'笔记',meta:excerpt,score:6};
  });
}

function renderHits(hits:Hit[],term:string,status:string) {
  const list=get('search-results');
  if (!list) return;
  selected=0;
  list.replaceChildren();
  list.scrollTop=0;
  get('search-count')!.textContent=status;
  const fragment=document.createDocumentFragment();
  for(const [i,hit] of hits.entries()){
    const a=elem('a');
    a.href=hit.href;
    a.className='search-hit'+(i===0?' selected':'');
    const label=elem('strong'),meta=elem('small');
    highlight(hit.title,term,label);
    highlight(hit.meta,term,meta);
    a.append(label,meta);
    fragment.append(a);
  }
  if (!hits.length && term) {
    const box=elem('div');
    box.className='search-empty';
    const button=elem('button','把「'+term.slice(0,36)+'」记为问题');
    button.className='wy-link';
    button.onclick=()=>{get<HTMLDialogElement>('free-search')?.close();editQuestion({text:term});};
    box.append(elem('p','可以缩短关键词，或先把它记下来。'),button);
    fragment.append(box);
  }
  list.append(fragment);
}

async function search(){
  const input=get<HTMLInputElement>('search-query');
  if (!input) return;
  const term=input.value.trim();
  const id=++queryId;
  let entries:Entry[]=[];
  if (!term) {
    const items=recent().slice(0,5).map(p=>({href:placeHref(p),title:p.title,meta:p.label||'从头阅读',score:0}));
    renderHits(items,term,items.length?'最近阅读':'可以输入标题、别名、标签或正文内容');
    void load().catch(()=>undefined);
    return;
  }
  let partial=false;
  try{entries=await load();}catch{partial=true;}
  if (id!==queryId) return;
  const hits=localHits(entries,term);
  if(import.meta.env.PROD){
    if (hits.length) renderHits(hits,term,'正在查找正文…');
    try {
      const more=await fullText(term);
      if(id!==queryId)return;
      const seen=new Set(hits.map(h=>new URL(h.href,location.href).pathname));
      for(const h of more) {
        const url=new URL(h.href,location.href);
        if(url.origin===location.origin && !seen.has(url.pathname)) hits.push(h);
      }
    } catch {partial=true;}
  }
  if (id!==queryId) return;
  renderHits(hits,term,(hits.length?'搜索结果':'没有找到匹配的内容')+(partial?'，部分索引暂不可用':''));
}

function openSearch() {
  if(get<HTMLDialogElement>('free-search')?.open) return;
  openDialog('free-search');
  get<HTMLInputElement>('search-query')?.select();
  void search();
}

document.addEventListener('input',e=>{
  if((e.target as HTMLElement)?.id!=='search-query') return;
  queryId++;
  clearTimeout(searchTimer);
  get('search-results')?.replaceChildren();
  get('search-count')!.textContent='正在查找…';
  searchTimer=window.setTimeout(search,90);
});
document.addEventListener('click',event=>{
  if (!(event.target instanceof Element)) return;
  if (event.target.closest('[data-action="search"]')) openSearch();
  if (event.target.closest('.search-hit')) get<HTMLDialogElement>('free-search')?.close();
});
document.addEventListener('keydown',event=>{
  if(event.isComposing || event.defaultPrevented) return;
  if ((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k') {
    event.preventDefault();
    if (!document.querySelector('dialog[open]')) openSearch();
    return;
  }
  if(event.target!==get('search-query'))return;
  const links=Array.from(document.querySelectorAll<HTMLAnchorElement>('#search-results a'));
  if (event.key==='Enter'){
    event.preventDefault();
    links[selected]?.click();
    return;
  }
  if(!links.length||!['ArrowUp','ArrowDown'].includes(event.key)) return;
  event.preventDefault();
  links[selected].classList.remove('selected');
  selected=(selected+(event.key==='ArrowDown'?1:-1)+links.length)%links.length;
  links[selected].classList.add('selected');
  links[selected].scrollIntoView({block:'nearest'});
});
document.addEventListener('astro:before-swap',()=>{queryId++;clearTimeout(searchTimer);});
