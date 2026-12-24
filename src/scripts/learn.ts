import { setupBackup } from './backup';
import { openDialog } from './desk-shell';
import { get, elem, recent, questions, questionHref, placeHref, listenForChanges, toast, list, save } from './personal';

function localDay(){
  const now=new Date();
  return [now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
}
function link(label:string,href:string,context?:string){
  const a=elem('a',label);
  a.href=href;
  if(context)a.append(elem('small',context));
  return a;
}
function setup(){
  if(!get('learning-log'))return;
  setupBackup();
  get('manage-backup')!.onclick=()=>openDialog('learn-backup');
  const validNotes=new Set<string>(JSON.parse(get('learn-notes')!.textContent!));
  const rows=Array.from(document.querySelectorAll<HTMLElement>('[data-review]'));
  let day=localDay();
  const paint=()=>{
    day=localDay();
    const checked=new Set(list<string>('learn-done-'+day));
    let due=0,done=0;
    for(const row of rows){
      const ready=row.dataset.due!<=day;
      const marked=checked.has(row.dataset.review!);
      if(ready)due++;
      if(ready&&marked)done++;
      const btn=row.querySelector('button')!;
      btn.hidden=!ready;
      btn.setAttribute('aria-pressed',String(marked));
      btn.querySelector('span')!.textContent=marked?'撤销':'已复习';
      row.classList.toggle('reviewed',marked);
    }
    get('review-status')!.textContent=due?'今日已复习 '+done+' 项，共 '+due+' 项到期':'今天没有到期的项目';
  };
  for(const row of rows){
    row.querySelector('button')!.onclick=()=>{
      const key='learn-done-'+localDay();
      const id=row.dataset.review!;
      const checked=new Set(list<string>(key));
      if(checked.has(id))checked.delete(id);
      else checked.add(id);
      if(!save(key,[...checked]))toast('未能保存，请检查浏览器存储');
    };
  }
  const refresh=()=>{
    paint();
    const places=recent().filter(p=>validNotes.has(p.note));
    const week=Date.now()-7*86400000;
    const older=places.filter(p=>p.time && p.time<week).slice(-3).reverse();
    const old=get('learn-older')!;
    old.hidden=!older.length;
    old.querySelector('.learn-links')!.replaceChildren(...older.map(p=>link(p.title,placeHref(p),new Date(p.time!).toLocaleDateString('zh-CN')+' 阅读')));
    const last=places.filter(p=>!older.includes(p)).slice(0,5);
    const log=get('learn-recent')!;
    log.replaceChildren(...last.map(p=>link(p.title,placeHref(p),p.label)));
    if(!last.length)log.append(elem('p','最近读过的笔记会显示在这里。'));
    const open=get('learn-open')!;
    open.replaceChildren(...questions().filter(q=>!q.done).slice(0,4).map(q=>link(q.text,questionHref(q.id),q.place?.title)));
    if(!open.childElementCount)open.append(elem('p','目前没有待解决的问题。'));
  };
  listenForChanges(refresh);
  const clock=window.setInterval(()=>{if(localDay()!==day)refresh();},30000);
  const storage=(e:StorageEvent)=>{if(e.key?.startsWith('learn-done-'))paint();};
  window.addEventListener('storage',storage);
  window.addEventListener('focus',paint);
  document.addEventListener('astro:before-swap',()=>{
    clearInterval(clock);
    window.removeEventListener('storage',storage);
    window.removeEventListener('focus',paint);
  },{once:true});
}
document.addEventListener('astro:page-load',setup);
