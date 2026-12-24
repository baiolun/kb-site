import { openDialog } from './desk-shell';
import { get, elem, save, keys, questions, listenForChanges, placeHref, sourceLabel, toast,
  type Place, type Question } from './personal';
import { capture } from './position';

type Draft={place?:Place;quote?:string;text:string;answer:string;done:boolean};
function readDraft(key:string):Draft|undefined{
  try{
    const v=JSON.parse(sessionStorage.getItem(key)||'null');
    if(typeof v?.text==='string' && typeof v.answer==='string')return v;
  }catch{}
}
function discard(key:string){
  try{sessionStorage.removeItem(key);}catch{}
}

type Input = { item?: Question; place?:Place; quote?: string; text?:string; answer?:boolean };

export function editQuestion({item,place,quote,text,answer}: Input={}) {
  const dialog=get<HTMLDialogElement>('wy-editor')!;
  const form=get<HTMLFormElement>('ask-form')!;
  const [field,response]=form.querySelectorAll('textarea');
  const done=get<HTMLInputElement>('ask-done')!;
  const status=form.querySelector('small')!;
  const source=get('ask-source')!;
  const excerpt=get('ask-quote')!;
  const draftKey='wenye:draft:1:'+(item?'edit:'+item.id+':'+(item.updated||0):JSON.stringify([place?.note,quote,text]));
  const draft=readDraft(draftKey);
  const origin=item?.place ?? draft?.place ?? place;
  const selection=item?.quote ?? draft?.quote ?? quote;
  const recovered=get('recovered')!;
  recovered.hidden=!draft;
  get('discard-draft')!.onclick=()=>{
    discard(draftKey);
    editQuestion({item,place,quote,text,answer});
  };
  get('ask-title')!.textContent=item?'编辑问题':'记问题';
  source.textContent=origin?sourceLabel(origin):'';
  source.hidden=!origin;
  excerpt.textContent=selection??'';
  excerpt.hidden=!selection;
  status.textContent='仅保存在当前浏览器';
  const details=get<HTMLDetailsElement>('ask-answer')!;
  field.value=draft?.text ?? item?.text ?? text ?? '';
  field.setCustomValidity('');
  field.oninput=()=>field.setCustomValidity('');
  response.value=draft?.answer ?? item?.answer ?? '';
  done.checked=draft?.done??item?.done??false;
  details.open=!!(answer||response.value||done.checked);
  form.oninput=()=>{
    const value={place:origin,quote:selection,text:field.value,answer:response.value,done:done.checked};
    const unchanged=field.value===(item?.text??text??'') && response.value===(item?.answer??'') && done.checked===(item?.done??false);
    if(unchanged){discard(draftKey);recovered.hidden=true;return;}
    try{sessionStorage.setItem(draftKey,JSON.stringify(value));}
    catch{status.textContent='此浏览器无法暂存草稿';}
  };
  form.onkeydown=e=>{
    if((e.ctrlKey||e.metaKey)&&e.key==='Enter'&&!e.isComposing){e.preventDefault();form.requestSubmit();}
  };
  form.onsubmit=e=>{
    e.preventDefault();
    const question=field.value.trim();
    if(!question){field.setCustomValidity('请先写下问题');field.reportValidity();return;}
    const list=questions();
    if(item && !list.some(q=>q.id===item.id && q.updated===item.updated)){
      status.textContent='另一页修改了这条问题，请先复制文字再重新打开';return;
    }
    const value:Question={
      id:item?.id ?? crypto.randomUUID?.() ?? String(Date.now()),text:question,place:origin,quote:selection,
      answer:response.value.trim(),done:done.checked,created:item?.created ?? Date.now(),updated:Date.now(),
    };
    const next=item?list.map(q=>q.id===item.id?value:q):[value,...list];
    if(!save(keys.questions,next)){status.textContent='未保存，请先复制文字并检查浏览器存储';return;}
    discard(draftKey);
    if (!item) document.dispatchEvent(new CustomEvent('wy:new-question',{detail:value.done}));
    dialog.close();
    toast(value.done?'已标为解决':item?'已保存修改':'已保存到我的问题');
  };
  openDialog('wy-editor');
  (answer?response:field).focus();
}

function exportQuestions(){
  const items=questions();
  const md=items.map(q=>[
    '- ['+(q.done?'x':' ')+'] '+q.text.replaceAll('\n','\n  '),
    q.place?'  '+sourceLabel(q.place)+' '+new URL(placeHref(q.place),location.href).href:'',
    q.quote?'  > '+q.quote.replaceAll('\n','\n  > '):'',
    q.answer?'  我的理解\n\n  '+q.answer.replaceAll('\n','\n  '):'',
  ].filter(Boolean).join('\n\n')).join('\n\n');
  const a=elem('a');
  a.href=URL.createObjectURL(new Blob([md],{type:'text/markdown;charset=utf-8'}));
  a.download='问野-我的问题.md';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),5000);
}

function askRemove(item:Question) {
  const dialog=get<HTMLDialogElement>('delete-question')!;
  dialog.querySelector('p')!.textContent=item.text;
  dialog.returnValue='';
  dialog.onclose=()=>{
    if(dialog.returnValue!=='delete') return;
    if(save(keys.questions,questions().filter(q=>q.id!==item.id))) toast('已删除');
    else toast('删除失败，原记录仍在');
  };
  openDialog('delete-question');
}

function questionCard(q:Question) {
  const card=elem('article');
  card.className='q-entry';
  card.append(elem('h2',q.text));
  if(q.quote)card.append(elem('blockquote',q.quote));
  if(q.answer){
    const details=elem('details');
    details.append(elem('summary','我的理解'),elem('p',q.answer));
    card.append(details);
  }
  const foot=elem('footer');
  if(q.place){
    const a=elem('a',sourceLabel(q.place));
    a.href=placeHref(q.place);
    a.className='q-source';
    a.title='回到阅读位置';
    foot.append(a);
  }
  const actions=elem('div');
  actions.className='q-footer-actions';
  const edit=elem('button',q.answer?'编辑':'编辑与回答');
  edit.onclick=()=>editQuestion({item:q,answer:!q.answer});
  const toggle=elem('button',q.done?'重新打开':'标为已解决');
  toggle.onclick=()=>{
    const items=questions().map(n=>n.id===q.id?{...n,done:!n.done,updated:Date.now()}:n);
    if(!save(keys.questions,items))toast('保存失败，请检查浏览器存储');
    else toast(q.done?'已重新打开':'已移到已解决');
  };
  const remove=elem('button','删除');
  remove.onclick=()=>askRemove(q);
  actions.append(remove,edit,toggle);
  foot.append(actions);
  card.append(foot);
  return card;
}

function setupQuestions(){
  const list=get('personal-questions');
  if(!list)return;
  const tabs=[...document.querySelectorAll<HTMLButtonElement>('[data-tab]')];
  const url=new URL(location.href);
  let id=url.searchParams.get('question');
  const focused=questions().find(q=>q.id===id);
  let tab=focused?(focused.done?'done':'open'):url.searchParams.get('tab')||'open';
  if(!tabs.some(b=>b.dataset.tab===tab))tab='open';
  const render=()=>{
    const all=questions();
    const pending=all.filter(q=>!q.done);
    const done=all.filter(q=>q.done);
    const prompts=tab==='notes';
    get('note-prompts')!.hidden=!prompts;
    list.hidden=prompts;
    get('q-local')!.hidden=prompts;
    get('wy-export')!.hidden=!all.length||prompts;
    tabs.forEach(t=>{
      t.setAttribute('aria-pressed',String(t.dataset.tab===tab));
      const count=t.querySelector('span');
      if(count)count.textContent=String(t.dataset.tab==='done'?done.length:pending.length);
    });
    list.replaceChildren();
    if(prompts)return;
    const items=tab==='open'?pending:done;
    if(!items.length){
      const empty=elem('p',tab==='open'?'还没有待解决的问题。阅读时选中文字，就能连同原句一起记下。':'解决过的问题会留在这里。');
      empty.className='wy-empty';
      list.append(empty);
    }
    for (const q of items) {
      const card=questionCard(q);
      if (id===q.id)card.classList.add('q-highlight');
      list.append(card);
    }
  };
  function switchTab(next:string){
    id=null;
    tab=next;
    url.searchParams.delete('question');
    url.searchParams.set('tab',next);
    history.replaceState(history.state,'',url);
    render();
  }
  tabs.forEach(btn=>btn.onclick=()=>switchTab(btn.dataset.tab!));
  get('wy-export')!.onclick=exportQuestions;
  listenForChanges(render);
  const target=list.querySelector<HTMLElement>('.q-highlight');
  if(target)requestAnimationFrame(()=>target.scrollIntoView({block:'nearest'}));
  const onNew=(e:Event)=>switchTab((e as CustomEvent).detail?'done':'open');
  document.addEventListener('wy:new-question',onNew);
  document.addEventListener('astro:before-swap',()=>document.removeEventListener('wy:new-question',onNew),{once:true});
}

document.addEventListener('astro:page-load',setupQuestions);
document.addEventListener('click',e=>{
  if(e.target instanceof Element && e.target.closest('[data-write-question]')) editQuestion({place:capture()});
});
