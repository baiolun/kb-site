import {isRead, recent, placeHref} from './personal';

function init(){
 const history=recent();
 document.querySelectorAll<HTMLAnchorElement>('[data-resume]').forEach(link=>{
   const ids:string[]=JSON.parse(link.dataset.ids!);
   const last=history.find(n=>ids.includes(n.note));
   for(const chapter of document.querySelectorAll<HTMLAnchorElement>('[data-chapter]')){
     const id=chapter.dataset.chapter!;
     chapter.querySelector('span')!.textContent=isRead(id)?'已读':id===last?.note?'上次读到':'';
   }
   if(!last)return;
   link.href=placeHref(last);
   const title=link.querySelector('b');
   if(title){
     link.querySelector('span')!.textContent='接着读';
     title.textContent=last.label||last.title;
   }else{
     link.textContent='继续阅读';
     link.title=[last.title,last.label].filter(Boolean).join(' · ');
   }

 });
 const field=document.querySelector<HTMLInputElement>('#book-search');
 if(!field)return;
 const books=[...document.querySelectorAll<HTMLElement>('[data-volume]')];
 const empty=document.querySelector<HTMLElement>('#no-books')!;
 const update=()=>{
   const q=field.value.trim().toLowerCase();
   for(const el of books)el.hidden=![el.dataset.volume,el.dataset.search,el.textContent].join(' ').toLowerCase().includes(q);
   empty.hidden=books.some(el=>!el.hidden);
   document.querySelectorAll<HTMLElement>('.volumes section').forEach(section=>{
      section.hidden=!section.querySelector('[data-volume]:not([hidden])');
   });
 };
 empty.querySelector('button')!.onclick=()=>{field.value='';update();field.focus()};
 field.oninput=update;
 update();
}
document.addEventListener('astro:page-load',init);