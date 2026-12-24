import { withBase } from '../lib/base';
import { domainName } from '../lib/catalog';
import { get, listenForChanges, saved, recent, isRead, placeHref, syncSaved } from './personal';

// The URL owns the filters. Back from a note restores the same list, in the same order.
function setup(){
  const list=get('lib-rows');
  if(!list)return;
  const rows=Array.from(list.querySelectorAll<HTMLElement>('.lib-row')).map(el=>{
    const link=el.querySelector('a')!;
    const time=el.querySelector('time')!;
    return {el, link, href:link.href, time, date:time.dateTime, title:el.querySelector('strong')!.textContent!,
      id:el.dataset.note!, domain:el.dataset.domain!, unlinked:!!el.dataset.unlinked};
  });
  const area=get<HTMLSelectElement>('lib-area')!;
  const order=get<HTMLSelectElement>('lib-order')!;
  const unlinked=get<HTMLInputElement>('lib-unlinked');
  const domainLink=get<HTMLAnchorElement>('lib-domain')!;
  const views=Array.from(document.querySelectorAll<HTMLButtonElement>('.lib-views button'));
  const areas=Array.from(document.querySelectorAll<HTMLAnchorElement>('.lib-areas a'));
  const params=new URLSearchParams(location.search);
  let view=views.find(v=>v.dataset.view===params.get('view'))?.dataset.view||'';
  area.value=params.get('domain')||'';
  if(!area.value)area.value='';
  const matches=(kind:string,key:string)=>rows.some(r=>r.domain===key&&r.el.dataset.kind===kind);
  if(area.value&&!params.has('view')&&!matches('study',area.value))view=matches('ref',area.value)?'ref':'all';
  order.value=params.get('sort')||'';
  if(!order.value)order.value='';
  if(unlinked)unlinked.checked=params.has('unlinked');
  const empty=get('lib-empty')!;
  const fmt=new Intl.DateTimeFormat('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit'});
  function render(){
    const domain=area.value;
    const queue=saved();
    const study=!view;
    const kind=study?'study':view==='ref'?'ref':'';
    const included=(r:typeof rows[number])=>!kind||r.el.dataset.kind===kind;
    get('lib-extra')!.hidden=view!=='all';
    if(view!=='all'&&unlinked)unlinked.checked=false;
    for(const el of [...areas,...Array.from(area.options)]){
      const key=el.dataset.area??el.getAttribute('value');
      const count=rows.filter(r=>(!key||key===r.domain)&&included(r)).length;
      el.hidden=!count;
      const num=el.querySelector('span');
      if(num)num.textContent=String(count);
    }
    const log=recent();
    const places=new Map(log.map(p=>[p.note,p]));
    const index=new Map((view==='saved'?queue:log.map(p=>p.note)).map((id,i)=>[id,i]));
    const byHistory=view==='saved'||view==='recent';
    order.options[0].textContent=view==='recent'?'最近阅读':view==='saved'?'最近收藏':study?'学习顺序':'默认顺序';
    for(const l of areas){
      if(l.dataset.area===domain)l.setAttribute('aria-current','true');
      else l.removeAttribute('aria-current');
      const url=new URL(location.href);
      if(l.dataset.area)url.searchParams.set('domain',l.dataset.area);
      else url.searchParams.delete('domain');
      l.href=url.href;
    }
    for(const t of views)t.setAttribute('aria-pressed',String(t.dataset.view===view));
    domainLink.hidden=!domain||!matches('study',domain);
    if(domain)domainLink.href=withBase('/books/'+encodeURIComponent(domain)+'/');
    const visible=rows.filter(r=>{
      const done=isRead(r.id);
      const show=included(r)&&(!domain||r.domain===domain)&&(!unlinked?.checked||r.unlinked)
        &&(!byHistory||index.has(r.id))&&(view!=='read'||done);
      r.el.hidden=!show;
      if(show){
        const pos=places.get(r.id);
        const resume=view==='recent' && pos;
        r.el.querySelector<HTMLElement>('.lib-done')!.hidden=!done;
        const section=r.el.querySelector<HTMLElement>('.lib-section')!;
        section.hidden=!resume||!pos.label;
        section.textContent=resume?pos.label:'';
        r.link.href=resume?placeHref(pos):r.href;
        const when=resume && pos.time?new Date(pos.time):null;
        const valid=when && Number.isFinite(when.getTime());
        r.time.dateTime=valid?when.toISOString():r.date;
        r.time.textContent=valid?fmt.format(when).replaceAll('/','-'):r.date;
        r.time.title=valid?'上次阅读':'加入日期';
      }
      return show;
    });
    if(order.value==='name')visible.sort((a,b)=>a.title.localeCompare(b.title,'zh-CN'));
    else if(order.value==='old')visible.reverse();
    else if(!order.value&&study)visible.sort((a,b)=>Number(a.el.dataset.rank)-Number(b.el.dataset.rank)||a.domain.localeCompare(b.domain,'zh-CN'));
    else if(!order.value&&byHistory)visible.sort((a,b)=>index.get(a.id)!-index.get(b.id)!);
    const active=document.activeElement;
    const current=Array.from(list!.querySelectorAll('.lib-row:not([hidden])'));
    if(visible.some((r,i)=>current[i]!==r.el)){
      list!.append(...visible.map(r=>r.el));
      if(active instanceof HTMLElement && list!.contains(active))active.focus({preventScroll:true});
    }
    get('lib-count')!.textContent=(domain?domainName(domain)+'　':'')+visible.length+' 篇';
    empty.hidden=visible.length>0;
    empty.querySelector('p')!.textContent=(domain||unlinked?.checked)?'没有符合这些条件的笔记。':
      view==='saved'?'点击笔记旁的书签，就能留到这里稍后读。':
      view==='read'?'读完一篇后，可以在文末标为已读。':'打开一篇笔记后，这里会保留阅读位置。';
    syncSaved();
  }
  function change(){
    if(view!=='all'&&unlinked)unlinked.checked=false;
    const url=new URL(location.href);
    for (const [key,val] of Object.entries({domain:area.value,view,sort:order.value,unlinked:unlinked?.checked?'1':''})){
      if(val)url.searchParams.set(key,val);
      else url.searchParams.delete(key);
    }
    history.replaceState(history.state,'',url);
    render();
    window.scrollTo(0,0);
  }
  for (const v of views)v.onclick=()=>{view=v.dataset.view!;if((!view||view==='ref')&&!matches(view||'study',area.value))area.value='';change();};
  for (const a of areas)a.onclick=e=>{
    if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
    e.preventDefault();
    area.value=a.dataset.area!;
    change();
  };
  area.onchange=order.onchange=change;
  if(unlinked)unlinked.onchange=change;
  empty.querySelector('button')!.onclick=()=>{
    area.value=order.value='';view='all';
    if(unlinked)unlinked.checked=false;
    change();
    views[0].focus();
  };
  listenForChanges(render);
}
document.addEventListener('astro:page-load',setup);
