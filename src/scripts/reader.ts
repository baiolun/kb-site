import { get, elem, isRead, listenForChanges, syncSaved, questions, questionHref, toast } from './personal';
import { setupPosition } from './position';
import { openDialog } from './desk-shell';
import { enhanceStudy } from './study';
import { insertStudyImages } from './optics';
import { setupContent } from './reading-content';
import { setupAnnotations } from './annotations';

const prefsKey='wenye:reader:1';
type Preferences={typeface?:number;size:number;spacing:number;measure:number};
const defaults:Preferences={typeface:0,size:18,spacing:1,measure:1};
function loadOptions():Preferences{
  try {
    const v=JSON.parse(localStorage.getItem(prefsKey)||'{}');
    if (Number.isInteger(v.size)&&v.size>=16&&v.size<=23&&[0,1,2].includes(v.spacing)&&[0,1,2].includes(v.measure))return v;
  }catch{}
  return {...defaults};
}

// Keep the same passage in sight when the line length or type changes.
function keepLine(body:HTMLElement, change:()=>void) {
  const y=Math.min(innerHeight*.22,175);
  const block=Array.from(body.children).find(n=>n.getBoundingClientRect().bottom>=y);
  const before=block?.getBoundingClientRect();
  change();
  if (!before||!block||scrollY<60)return;
  const after=block.getBoundingClientRect();
  const ratio=before.height?Math.max(0,(y-before.top)/before.height):0;
  window.scrollBy({top:after.top-before.top+ratio*(after.height-before.height),behavior:'instant'});
}

function setupOptions(body:HTMLElement,signal:AbortSignal){
  const view=get('reading-start')!;
  let options=loadOptions();
  const minus=get<HTMLButtonElement>('size-down')!,plus=get<HTMLButtonElement>('size-up')!;
  const spacing=[...document.querySelectorAll<HTMLButtonElement>('[data-spacing]')];
  const measure=[...document.querySelectorAll<HTMLButtonElement>('[data-measure]')];
  const fonts=[...document.querySelectorAll<HTMLButtonElement>('[data-typeface]')];
  fonts.forEach((b,i)=>b.onclick=()=>update({typeface:i}));
  function apply(){
    const selected=options.typeface??0;
    view.dataset.typeface=String(selected);
    fonts.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===selected)));
    view.style.setProperty('--reading-size',options.size+'px');
    view.style.setProperty('--leading',String([1.64,1.85,2.08][options.spacing]));
    view.style.setProperty('--measure',[660,804,892][options.measure]+'px');
    get('font-size')!.textContent=options.size+' px';
    minus.disabled=options.size<=16;
    plus.disabled=options.size>=23;
    spacing.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===options.spacing)));
    measure.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===options.measure)));
  }
  function update(changes:Partial<Preferences>){
    options={...options,...changes};
    keepLine(body,apply);
    try {localStorage.setItem(prefsKey,JSON.stringify(options));}
    catch {toast('本次设置仅在当前页面生效');}
  }
  minus.onclick=()=>update({size:options.size-1});
  plus.onclick=()=>update({size:options.size+1});
  spacing.forEach((b,i)=>b.onclick=()=>update({spacing:i}));
  measure.forEach((b,i)=>b.onclick=()=>update({measure:i}));
  get('reader-reset')!.onclick=()=>update(defaults);
  apply();
  const toggle=get('immersive-btn')!;
  const setFocus=(on:boolean)=>{
    keepLine(body,()=>{
      document.documentElement.toggleAttribute('data-immersive',on);
      toggle.setAttribute('aria-pressed',String(on));
      toggle.title=on?'退出专注 (Esc)':'专注阅读';
      toggle.setAttribute('aria-label',on?'退出专注':'专注阅读');
    });
  };
  document.querySelector<HTMLButtonElement>('[data-compact-focus]')!.onclick=()=>{setFocus(true);toggle.focus();};
  toggle.onclick=()=>setFocus(!document.documentElement.hasAttribute('data-immersive'));
  document.addEventListener('keydown',e=>{
    if(e.key!=='Escape'||e.isComposing||e.defaultPrevented||!document.documentElement.hasAttribute('data-immersive'))return;
    if(document.querySelector('dialog[open],.wy-more[open]'))return;
    setFocus(false);
  },{signal});
  signal.addEventListener('abort',()=>document.documentElement.removeAttribute('data-immersive'));
  for(const b of document.querySelectorAll<HTMLButtonElement>('[data-reader-dialog]'))b.onclick=()=>{
    const id=b.dataset.readerDialog!;
    openDialog(id);
    const target=id==='drawer-tree'?'.tree-note.current':'.toc-item[aria-current]';
    get(id)?.querySelector(target)?.scrollIntoView({block:'nearest'});
  };
}

function setupOutline(body:HTMLElement,signal:AbortSignal) {
  const rail=document.querySelector<HTMLElement>('.note-meta')!;
  const links=[...rail.querySelectorAll<HTMLAnchorElement>('[data-heading]')];
  const compact=links.length>17;
  const popup=[...document.querySelectorAll<HTMLAnchorElement>('#drawer-meta [data-heading]')];
  const heads=links.map(a=>get(a.dataset.heading!));

  const bar=document.querySelector<HTMLElement>('.studio-header')!;
  let current=-2;
  let showAll=false;
  let group=-1;
  const parents=heads.map((node,i)=>node && ['H1','H2'].includes(node.tagName)?(group=i):group);
  const setActive=(idx:number)=>{
    current=idx;
    links.forEach((link,i)=>{
      link.hidden=compact&&!showAll&&link.classList.contains('toc-sub')&&parents[i]!==parents[Math.max(idx,0)];
      for(const a of [link,popup[i]]){
        if (i===idx)a?.setAttribute('aria-current','location');
        else a?.removeAttribute('aria-current');
      }
    });
    const active=links[idx];
    if(!active)return;
    const scroller=active.parentElement!;
    const a=active.getBoundingClientRect(), container=scroller.getBoundingClientRect();
    if (a.bottom>container.bottom || a.top<container.top)scroller.scrollTop+=a.top-container.top-container.height*.32;
  };
  if(compact){
    const button=elem('button','展开全部');
    button.className='outline-toggle';
    button.setAttribute('aria-expanded','false');
    button.onclick=()=>{
      showAll=!showAll;
      button.textContent=showAll?'收起子节':'展开全部';
      button.setAttribute('aria-expanded',String(showAll));
      setActive(current);
    };
    rail.querySelector('.reader-label')!.append(button);
  }
  let frame=0;
  const paint=()=>{
    frame=0;
    const y=bar.clientHeight+Math.min(98,innerHeight*.13);
    let idx=-1;
    for(let i=0;i<heads.length;i++){
      const h=heads[i];
      if(!h)continue;
      if(h.getBoundingClientRect().top>y)break;
      idx=i;
    }
    if(idx!==current)setActive(idx);

  };
  const update=()=>{if(!frame)frame=requestAnimationFrame(paint);};
  window.addEventListener('scroll',update,{signal,passive:true});
  window.addEventListener('resize',update,{signal});
  const observer=new ResizeObserver(update);
  observer.observe(body);
  signal.addEventListener('abort',()=>{observer.disconnect();cancelAnimationFrame(frame);});
  paint();
}

function setup(){
  const body=get('note-body');
  if(!body)return;
  const note=body.dataset.note!;
  const controller=new AbortController();
  const signal=controller.signal;
  document.addEventListener('astro:before-swap',()=>controller.abort(),{once:true});
  setupOptions(body,signal);
  insertStudyImages(body);
  setupContent(body,signal);
  enhanceStudy(body);
  setupPosition();
  setupOutline(body,signal);
  setupAnnotations(body,signal);
  const mark=get('rc-mark')!;
  const readTime='kb-read-'+note;
  const timer=window.setInterval(()=>{
    if (document.hidden)return;
    try {
      const old=parseInt(localStorage.getItem(readTime)||'0',10)||0;
      localStorage.setItem(readTime,String(old+60));
    }catch{}
  },60_000);
  signal.addEventListener('abort',()=>clearInterval(timer));
  function refresh(){
    syncSaved();
    const done=isRead(note);
    mark.setAttribute('aria-pressed',String(done));
    mark.querySelector('span')!.textContent=done?'已读，点击撤销':'标为已读';
    const related=questions().filter(q=>q.place?.note===note);
    const list=get('related-questions')!;
    list.replaceChildren();
    const jump=get('note-question-jump')!;
    jump.hidden=!related.length;
    jump.textContent='我的问题　'+related.length;
    if(!related.length)list.append(elem('p','选中正文中的一句话，可以连同原句一起记下问题。'));
    for(const q of related){
      const a=elem('a');
      a.href=questionHref(q.id);
      a.append(elem('span',q.text),elem('small',q.done?'已解决':'待解决'));
      list.append(a);
    }
  }
  mark.onclick=()=>{
    const done=isRead(note);
    try {
      const key='kb-done-'+note;
      const now=new Date();
      if(done)localStorage.removeItem(key);
      else localStorage.setItem(key,[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-'));
      refresh();
      toast(done?'已撤销已读标记':'已标为已读');
    } catch {toast('未能保存已读状态');}
  };
  listenForChanges(refresh);
}
document.addEventListener('astro:page-load',setup);
