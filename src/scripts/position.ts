import {noteHref} from '../lib/noteHref';
import { get, recent, keys, save, type Place } from './personal';

const headingSelector = 'h1[id]:not(:first-child),h2[id],h3[id],h4[id]';
// A short content fingerprint protects old links when an earlier paragraph was inserted.
// Never include the text of the selection or the question in the URL.
function fingerprint(node: Element) {
  const text=node.getAttribute('data-anchor-text')??(node.textContent||'').trim().replace(/\s+/g,' ').slice(0,72);
  let hash=0;
  for (let i=0;i<text.length;i++) hash=(31*hash+text.charCodeAt(i))|0;
  return (hash>>>0).toString(36);
}

const blocksOf = (body:HTMLElement) => Array.from(body.children).filter(n=>!n.matches('h1:first-child,hr,script,style'));
function findBlock(body: HTMLElement, node:Node | null) {
  let child=node instanceof Element?node:node?.parentElement;
  while (child && child.parentElement!==body) child=child.parentElement;
  return child;
}

export function capture(node?:Node):Place|undefined {
  const body=get('note-body');
  if(!body?.dataset.note) return;
  const blocks=blocksOf(body);
  const line=(document.querySelector('.studio-header')?.clientHeight||64)+26;
  const selected=node?findBlock(body,node):blocks.find(b=>b.getBoundingClientRect().bottom>=line-1);
  const index=selected && (node || scrollY>60)?blocks.indexOf(selected):-1;
  const heading=blocks.slice(0,index+1).reverse().find(el=>el.matches(headingSelector));
  const pos:Place={
    note:body.dataset.note,title:body.dataset.noteTitle||'',
    heading:heading?.id||'', label:heading?.textContent?.trim()||'', time:Date.now()
  };
  if(index>=0 && selected && (node || scrollY>60)) {
    pos.block=index;
    pos.sample=fingerprint(selected);
    if(node){
      const el=node instanceof Element?node:node.parentElement;
      const item=el?.closest('li,tr');
      if(item && selected.contains(item))pos.item=fingerprint(item);
    }else{
      const rect=selected.getBoundingClientRect();
      const delta=line-rect.top;
      if(delta>0)pos.offset=Math.round(Math.min(1,delta/Math.max(1,rect.height))*1000);
      else pos.gap=Math.min(120,Math.round(-delta));
    }
  }
  return pos;
}

function remember(){
  const place=capture();
  // Scrolling beyond a long article to its links should not reset the last passage.
  if (place && place.block===undefined && scrollY>60 && get('note-body')!.getBoundingClientRect().bottom<100)return;
  if (!place) return;
  const old=recent().filter(n=>n.note!==place.note);
  save(keys.recent,[place,...old].slice(0,120));
}

export function setupPosition() {
  const body=get('note-body');
  if (!body) return;
  const controller=new AbortController();
  const signal=controller.signal;
  let userMoved=false;
  const stop=()=>{userMoved=true;};
  for (const type of ['wheel','pointerdown','touchstart','keydown']) window.addEventListener(type,stop,{signal,passive:true});
  const url=new URL(location.href);
  const pos=url.searchParams;
  let heading:HTMLElement|null=null;
  try {heading=get(decodeURIComponent(url.hash.slice(1)));}catch{}
  const mention=pos.get('mention');
  if(mention) {
    const link=Array.from(body.querySelectorAll('a')).find(a=>a.pathname===noteHref(mention));
    if(link)heading=link.closest('p,li,tr') as HTMLElement || link;
  }
  const index=Number(pos.get('at'));
  const key=pos.get('ref');
  const part=pos.get('part');
  const gap=Math.max(0,Math.min(120,Number(pos.get('dy'))||0));
  const offset=Math.max(0,Math.min(1000,Number(pos.get('offset'))||0))/1000;
  let reached=false;
  function restore() {
    if (!body?.isConnected || userMoved || location.href!==url.href || signal.aborted) return;
    let el:Element|null=heading;
    if (pos.has('at') && Number.isInteger(index) && index>=0) {
      const blocks=blocksOf(body);
      const exact=blocks[index];
      const match=exact && (!key || fingerprint(exact)===key)?exact:blocks.find(node=>fingerprint(node)===key);
      el=match||heading;
      if(part){
        const row=Array.from((match||body).querySelectorAll('li,tr')).find(node=>fingerprint(node)===part);
        if(row)el=row;
      }
    }
    if (!el || !body.contains(el)) return;
    const rect=el.getBoundingClientRect();
    const top=(document.querySelector('.studio-header')?.clientHeight||64)+26;
    const delta=rect.top+rect.height*offset-top-gap;
    if(Math.abs(delta)>1) window.scrollBy(0,delta);
    if(!reached && (pos.has('at')||mention) && !pos.has('offset') && !gap){
      el.classList.add('wy-located');
      setTimeout(()=>el?.classList.remove('wy-located'),1850);
      reached=true;
    }
  }
  if ((pos.has('at') || heading) && !wasTraversal) {
    restore();
    document.fonts.ready.then(restore);
    const observer=new ResizeObserver(restore);
    observer.observe(body);
    const timer=setTimeout(()=>observer.disconnect(),5000);
    signal.addEventListener('abort',()=>{observer.disconnect();clearTimeout(timer);});
  }
  let timer:number|undefined=window.setTimeout(remember,1500);
  window.addEventListener('scroll',()=>{
    clearTimeout(timer);
    timer=window.setTimeout(remember,650);
  },{passive:true,signal});
  document.addEventListener('astro:before-swap',()=>{
    clearTimeout(timer);
    controller.abort();
    remember();
  },{once:true});
}
let wasTraversal=false;
document.addEventListener('astro:before-preparation',ev=>{
  wasTraversal=(ev as unknown as {navigationType?:string}).navigationType==='traverse';
});
window.addEventListener('pagehide',remember);
document.addEventListener('visibilitychange',()=>{if (document.hidden)remember();});
