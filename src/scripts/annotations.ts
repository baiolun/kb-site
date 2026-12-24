import { get, elem, list, save, toast, type Place, placeHref } from './personal';
import { editQuestion } from './questions';
import { capture } from './position';
import { openDialog } from './desk-shell';

const endpoint=/^(localhost|127\.0\.0\.1)$/.test(location.hostname)?'http://127.0.0.1:4322':null;
const key='kb-annotations';
type Annotation={
  note:string; noteTitle:string; anchor:string; excerpt:string; question:string;
  status:string; created:string; explanation?:string; unsynced?:boolean; place?:Place;
};
function dateStamp(){
  const d=new Date();
  const pad=(n:number)=>String(n).padStart(2,'0');
  return [d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-')+' '+pad(d.getHours())+':'+pad(d.getMinutes());
}

export function setupAnnotations(body:HTMLElement,signal:AbortSignal){
  const note=body.dataset.note!;
  const tools=get('selection-tools')!;
  const dialog=get<HTMLDialogElement>('annotation-editor')!;
  const form=get<HTMLFormElement>('anno-form')!;
  const status=form.querySelector('small')!;
  const remote=form.querySelector('details')!;
  remote.hidden=!endpoint;
  const copy=get<HTMLButtonElement>('export-annotations')!;
  const load=get<HTMLButtonElement>('load-annotations')!;
  load.hidden=!endpoint;
  const container=get('annotation-list')!;
  let fromService:Annotation[]=[];
  const mine=()=>[...fromService,...list<Annotation>(key).filter(n=>n?.note===note)];
  function render(){
    const records=mine();
    container.replaceChildren();
    copy.hidden=records.length===0;
    get('annotation-count')!.textContent=records.length?String(records.length):'';
    if(!records.length)container.append(elem('p','选中文字后点「批注」，可以在这里留下自己的理解。'));
    for(const rec of records){
      const item=elem('div');
      if(rec.place?.note===note){
        const ref=elem('a',rec.excerpt);
        ref.href=placeHref(rec.place);
        ref.title='回到原文';
        item.append(ref);
      }else item.append(elem('blockquote',rec.excerpt));
      item.append(elem('p',rec.question));
      if(rec.explanation)item.append(elem('p',rec.explanation));
      item.append(elem('small',[rec.anchor,rec.created,rec.unsynced?'浏览器':'知识库'].filter(Boolean).join(' · ')));
      container.append(item);
    }
  }
  render();
  window.addEventListener('storage',e=>{if(e.key===key)render();},{signal});
  copy.onclick=async()=>{
    try{
      const md=mine().map(n=>['## '+n.noteTitle,'> '+n.excerpt.replaceAll('\n','\n> '),n.question,n.explanation,n.created].filter(Boolean).join('\n\n')).join('\n\n');
      await navigator.clipboard.writeText(md);
      toast('已复制本篇批注');
    }catch{toast('复制失败，请手动选取文字');}
  };
  load.onclick=async()=>{
    load.disabled=true;
    try{
      const r=await fetch(endpoint+'/annotations?note='+encodeURIComponent(note),{signal:AbortSignal.any([signal,AbortSignal.timeout(4500)])});
      if(!r.ok)throw Error();
      const data=await r.json();
      if(!Array.isArray(data))throw Error();
      fromService=data.filter(a=>a&&typeof a.question==='string');
      if(!signal.aborted){render();toast('已读取 '+fromService.length+' 条知识库批注');}
    }catch{if(!signal.aborted)toast('未能连接本机批注服务');}
    finally{load.disabled=false;}
  };
  let pending=false;
  function annotate(place:Place,excerpt:string){
    if(pending){toast('上一条批注正在保存');return;}
    const input=form.querySelector('textarea')!;
    const draftKey='wenye:annotation-draft:1:'+JSON.stringify([place.note,excerpt]);
    try{input.value=sessionStorage.getItem(draftKey)||'';}catch{input.value='';}
    input.oninput=()=>{try{sessionStorage.setItem(draftKey,input.value);}catch{}};
    remote.open=false;
    status.textContent=input.value?'已恢复本标签页的草稿':'仅保存在当前浏览器';
    form.querySelector('blockquote')!.textContent=excerpt;
    form.onsubmit=async e=>{
      e.preventDefault();
      if(pending)return;
      const question=input.value.trim();
      if(!question){status.textContent='请写下批注';input.focus();return;}
      const mode=(e.submitter as HTMLButtonElement)?.value;
      const rec:Annotation={
        note,noteTitle:place.title,anchor:place.label,excerpt,question,created:dateStamp(),status:'open',
      };
      const local=()=>{
        if(!save(key,[...list<Annotation>(key),{...rec,unsynced:true,place}])){
          status.textContent='未能保存，请先复制文字';return false;
        }
        return true;
      };
      let feedback='批注已保存在浏览器';
      if(!mode||!endpoint){
        if(!local())return;
      }else{
        pending=true;
        const buttons=[...form.querySelectorAll<HTMLButtonElement>('button[type="submit"]')];
        const post=(route:string)=>fetch(endpoint+route,{
          method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(rec),
          signal:AbortSignal.timeout(route==='/explain'?90000:7000),
        });
        status.textContent='正在写入知识库…';
        input.readOnly=true;
        buttons.forEach(b=>b.disabled=true);
        try{
          const result=await post('/annotate');
          if(!result.ok)throw Error();
          feedback='已写入知识库';
          fromService.push(rec);
          if(mode==='explain'){
            status.textContent='已写入，正在请求讲解…';
            try{
              const response=await post('/explain');
              if(!response.ok)throw Error();
              rec.explanation=(await response.json()).explanation;
              feedback='讲解已保存在本篇批注';
            }catch{feedback='已写入知识库，讲解暂不可用';}
          }
        }catch{
          if(!local())return;
          feedback='本机服务未响应，已保存在浏览器';
        }finally{
          pending=false;
          input.readOnly=false;
          buttons.forEach(b=>b.disabled=false);
        }
      }
      try{sessionStorage.removeItem(draftKey);}catch{}
      if(!signal.aborted){render();dialog.close();toast(feedback);}
    };
    openDialog('annotation-editor');
    input.focus();
  }
  const hide=()=>{tools.hidden=true;};
  const show=()=>{
    const selection=window.getSelection();
    if(!selection||selection.isCollapsed||!selection.rangeCount||!body.contains(selection.anchorNode)||!body.contains(selection.focusNode))return hide();
    const range=selection.getRangeAt(0);
    const text=selection.toString().trim();
    const place=capture(range.startContainer);
    if(!text||!place||document.querySelector('dialog[open]'))return hide();
    const rect=range.getBoundingClientRect();
    if(rect.bottom<55||rect.top>innerHeight)return hide();
    tools.hidden=false;
    const left=Math.min(innerWidth-tools.offsetWidth-14,rect.left+rect.width/2-tools.offsetWidth/2);
    const top=rect.bottom+tools.offsetHeight+12<innerHeight?rect.bottom+8:rect.top-tools.offsetHeight-8;
    tools.style.left=Math.max(10,left)+'px';
    tools.style.top=Math.max(8,Math.min(innerHeight-tools.offsetHeight-8,top))+'px';
    const quote=text.length>2000?text.slice(0,2000)+'…':text;
    get('selection-question')!.onclick=()=>{hide();editQuestion({place,quote});};
    get('selection-annotation')!.onclick=()=>{hide();annotate(place,quote);};
  };
  tools.onmousedown=e=>e.preventDefault();
  let timer:number;
  const cancel=()=>{clearTimeout(timer);hide();};
  document.addEventListener('pointerdown',e=>{if(!tools.contains(e.target as Node))cancel();},{signal});
  document.addEventListener('pointerup',e=>{
    if(e.button!==0||tools.contains(e.target as Node))return;
    clearTimeout(timer);
    timer=window.setTimeout(show,e.pointerType==='touch'?300:40);
  },{signal});
  document.addEventListener('keyup',e=>{if(e.shiftKey && e.key.startsWith('Arrow'))show();},{signal});
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&!tools.hidden){e.preventDefault();cancel();}
  },{capture:true,signal});
  window.addEventListener('scroll',cancel,{signal,passive:true});
  window.addEventListener('resize',cancel,{signal});
  signal.addEventListener('abort',cancel);
}
