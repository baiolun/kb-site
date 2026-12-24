import {get,listenForChanges,recent,placeHref,questions} from './personal';
import type {Note} from '../lib/catalog';
document.addEventListener('astro:page-load',()=>{
  const data=get('home-data');
  if(!data)return;
  const notes:Note[]=JSON.parse(data.textContent!);
  listenForChanges(()=>{
    const pos=recent().find(p=>notes.some(n=>n.id===p.note));
    const resume=get<HTMLAnchorElement>('resume')!;
    resume.hidden=!pos;
    if(pos){
      resume.href=placeHref(pos);
      resume.querySelector('span')!.textContent=[notes.find(n=>n.id===pos.note)?.title,pos.label].filter(Boolean).join('　');
    }
    const count=questions().filter(q=>!q.done).length;
    get('mine')!.textContent=count?'待解决问题（'+count+'）':'我的问题';
  });
});
