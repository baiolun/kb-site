import { get, keys } from './personal';

const annotations='kb-annotations';
const lists=[keys.questions,keys.recent,keys.saved,annotations];
const daily=/^learn-done-\d{4}-\d{2}-\d{2}$/;
const readPrefix='kb-done-';
type RecordData=Record<string,unknown>;
type LocalData=Record<string,unknown[]|string>;

function assert(ok:unknown):asserts ok {
  if(!ok)throw Error('文件格式不正确，请选择从问野导出的 JSON 备份。');
}
const object=(v:unknown):v is RecordData=>!!v && typeof v==='object' && !Array.isArray(v);
const string=(s:unknown)=>typeof s==='string';
const noteId=(s:unknown)=>typeof s==='string'&&s.length>0&&!s.split('/').some(p=>!p||p==='..'||p==='.');
const optional=(s:unknown)=>s===undefined||string(s);
function validPlace(p:unknown){
  return object(p) && noteId(p.note) && string(p.title) && string(p.heading) && string(p.label)
    && optional(p.sample) && optional(p.item)
    && ['block','time','offset','gap'].every(k=>p[k]===undefined||Number.isFinite(p[k]));
}
function validate(data:unknown):asserts data is LocalData{
  assert(object(data));
  for(const [k,value] of Object.entries(data)){
    if(k.startsWith(readPrefix)){
      assert(noteId(k.slice(readPrefix.length))&&typeof value==='string'&&value.length>0);
      continue;
    }
    assert(Array.isArray(value));
    if(k===keys.saved){assert(value.every(noteId));continue;}
    if(k===keys.recent){assert(value.every(validPlace));continue;}
    if(daily.test(k)){assert(value.every(string));continue;}
    assert(k===keys.questions||k===annotations);
    for(const row of value){
      assert(object(row)&&(!row.place||validPlace(row.place)));
      if(k===keys.questions){
        assert(string(row.id)&&string(row.text)&&typeof row.done==='boolean'&&optional(row.answer)&&optional(row.quote));
      }else{
        assert(noteId(row.note)&&string(row.question)&&string(row.excerpt)&&optional(row.noteTitle)&&optional(row.explanation));
      }
    }
  }
}
function local():LocalData{
  const data:LocalData=Object.create(null);
  for(let i=0;i<localStorage.length;i++){
    const k=localStorage.key(i);
    if(!k)continue;
    if(lists.includes(k)||daily.test(k))data[k]=JSON.parse(localStorage.getItem(k)??'[]');
    else if(k.startsWith(readPrefix))data[k]=localStorage.getItem(k)!;
  }
  validate(data);
  return data;
}
function parse(text:string){
  const file=JSON.parse(text);
  assert(file?.format==='wenye' && file.version===1);
  const data:unknown=file.records;
  validate(data);
  return data;
}
function identity(k:string,value:unknown){
  if(!object(value))return value;
  if(k===keys.questions)return value.id;
  if(k===keys.recent)return value.note;
  return JSON.stringify([value.note,value.created,value.question,value.excerpt]);
}

// Existing entries always win. Compute the complete merge before touching storage.
function plan(incoming:LocalData){
  const before=local();
  const changes=new Map<string,string>();
  let added=0,skipped=0;
  for(const [k,external] of Object.entries(incoming)){
    if(typeof external==='string'){
      if(before[k])skipped++;
      else {changes.set(k,external);added++;}
      continue;
    }
    const rows=before[k]??[];
    assert(Array.isArray(rows));
    const seen=new Set(rows.map(v=>identity(k,v)));
    const next=[...rows];
    for(const item of external){
      const id=identity(k,item);
      if(seen.has(id)){skipped++;continue;}
      seen.add(id);
      next.push(item);
      added++;
    }
    if(next.length!==rows.length)changes.set(k,JSON.stringify(next));
  }
  return {changes,added,skipped};
}
function commit(changes:Map<string,string>){
  const previous=new Map<string,string|null>();
  try {
    for(const [key,value] of changes){
      const old=localStorage.getItem(key);
      localStorage.setItem(key,value);
      previous.set(key,old);
    }
  } catch {
    for(const [key,old] of previous) {
      if(old===null)localStorage.removeItem(key);
      else localStorage.setItem(key,old);
    }
    throw Error('未能导入，请检查浏览器剩余存储空间。');
  }
  document.dispatchEvent(new CustomEvent('wy:change'));
}
export function setupBackup(){
  const download=get<HTMLButtonElement>('backup-save')!;
  const file=get<HTMLInputElement>('backup-file')!;
  const open=get<HTMLButtonElement>('backup-open')!;
  const status=get('backup-status')!;
  const confirm=get<HTMLButtonElement>('backup-confirm')!;
  const cancel=get<HTMLButtonElement>('backup-cancel')!;
  const actions=get('backup-merge')!;
  let incoming:LocalData|undefined;
  const clear=()=>{file.value='';actions.hidden=true;incoming=undefined;};
  download.onclick=()=>{
    try{
      const data={format:'wenye',version:1,exported:new Date().toISOString(),records:local()};
      const link=document.createElement('a');
      link.download='问野-学习记录-'+new Date().toLocaleDateString('sv')+'.json';
      link.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json;charset=utf-8'}));
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),5000);
      status.textContent='备份含有个人内容，请妥善保管。';
    }catch{status.textContent='读取记录失败。请先检查浏览器存储设置。';}
  };
  open.onclick=()=>{clear();status.textContent='';file.click();};
  file.onchange=async()=>{
    const selected=file.files?.[0];
    if(!selected)return;
    try{
      const data=parse(await selected.text());
      const {added,skipped}=plan(data);
      incoming=data;
      status.textContent='可导入 '+added+' 条，跳过 '+skipped+' 条已有记录。';
      actions.hidden=!added;
      if(added)confirm.focus();
    }catch{
      status.textContent='无法读取备份。请选择从问野导出的 JSON 文件，并检查当前浏览器存储。';
      clear();
    }
  };
  confirm.onclick=()=>{
    if(!incoming)return;
    try{
      const {changes,added}=plan(incoming);
      commit(changes);
      status.textContent='已导入 '+added+' 条，原有记录未改动。';
    } catch {status.textContent='导入失败，请检查浏览器的可用存储空间。';}
    clear();
    open.focus();
  };
  cancel.onclick=()=>{clear();status.textContent='已取消导入。';open.focus();};
}
