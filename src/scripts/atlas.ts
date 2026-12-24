import {navigate} from 'astro:transitions/client';
import {nodes,index,mentions,expand,arrange,color,links,hubs,hubLinks,neighbours,outgoing,type Vertex,type Point,type Link} from '../lib/network';
import {bookHref,guides} from '../lib/books';
import {domainName,libraryHref} from '../lib/catalog';
import {noteHref} from '../lib/noteHref';
import {optical} from '../lib/study';
import {elem,recent} from './personal';
import previews from '../data/previews.json';

const svg=<T extends keyof SVGElementTagNameMap>(name:T)=>document.createElementNS('http://www.w3.org/2000/svg',name);
function button(text:string,fn:()=>void){
 const b=elem('button',text); b.type='button';b.onclick=fn;return b;
}
function anchor(text:string,url:string){
 const a=elem('a',text);a.href=url;return a;
}
const dot=(d:string)=>{const i=elem('i');i.style.background=color(d);return i};
const description=(id:string)=>(previews as Record<string,{excerpt:string}>)[id]?.excerpt?.replace(/\*\*|^[-#] /g,'')||'';

function areaLink(domain:string){return guides[domain]?bookHref(domain):libraryHref(domain)+'&view=all'}
function init(){
 const atlas=document.querySelector<HTMLElement>('.atlas');
 if(!atlas||!nodes.length)return;
 const map=atlas.querySelector<SVGSVGElement>('#atlas-map')!;
 const get=(s:string)=>atlas.querySelector<HTMLElement>('#atlas-'+s)!;
 const count=get('count'),side=get('side'),depthBar=get('depth'),results=get('results');
 const field=get('search') as HTMLInputElement,book=get('book') as HTMLSelectElement;
 const qs=new URLSearchParams(location.search);
 const last=recent().map(p=>p.note).filter(id=>index.has(id));
 const ordered=[...nodes].sort((a,b)=>(b.created??'').localeCompare(a.created??''));
 const fallback=last[0]||nodes.find(n=>n.title===optical)?.id||ordered[0].id;
 let root=qs.get('focus')||'',domain=qs.get('domain')||'';
 if(!index.has(root))root='';
 if(!hubs.some(h=>h.domain===domain))domain='';
 let mode=root?'local':domain?'domain':['recent','hubs'].includes(qs.get('mode')||'')?qs.get('mode')!:'full';
 let selected=root,depth=[1,2,3].find(i=>i===Number(qs.get('depth')))||1;
 let w=0,h=0,k=1,tx=0,ty=0;
 let items:Vertex[]=[],edges:Link[]=[],positions=new Map<string,Point>();
 let circles=new Map<string,SVGGElement>(),lines:SVGLineElement[]=[];
 let focus='',hover='',drag:{id:string;x:number;y:number;moved:boolean}|undefined;
 const point=(id:string)=>{
   const p=positions.get(id)!;
   return {x:p.x*k+tx,y:p.y*k+ty};
 };
 // Save only deliberate node moves, relative to the viewport. Do not overwrite legacy coordinates.
 const key=()=>['wy-atlas-v1',mode,domain,root,depth,items.length].join(':');
 function pins():Record<string,[number,number]>{
   try{return JSON.parse(localStorage.getItem(key())||'{}')||{}}catch{return {}}
 }
 function pin(id:string){
   if(!positions.has(id))return;
   const p=positions.get(id)!;
   const changes=pins();
   changes[id]=[Math.max(.04,Math.min(.96,p.x/w)),Math.max(.08,Math.min(.92,p.y/h))];
   try{localStorage.setItem(key(),JSON.stringify(changes))}catch{/* optional storage */}
 }
 const size=(id:string)=>mode==='hubs'?11+2.4*Math.sqrt(hubs.find(n=>n.id===id)?.count||1):
   (id===root?13:items.length<11?9:3.8+Math.min(9,Math.sqrt(neighbours.get(id)?.size||0)*1.4));
 const inView=(id:string)=>positions.has(id);
 function updateURL(){
   const url=new URL(location.href);url.search='';
   if(mode==='local'){url.searchParams.set('focus',root);if(depth!==1)url.searchParams.set('depth',String(depth))}
   else if(mode==='domain')url.searchParams.set('domain',domain);
   else if(mode!=='full')url.searchParams.set('mode',mode);
   history.replaceState(history.state,'',url);
 }
 function switchTo(next:string,id=''){
   if(next==='local')root=id||selected||root||fallback;
   else root='';
   domain=next==='domain'?id:'';
   mode=next;selected=root;hover=focus='';
   field.value='';results.hidden=true;updateURL();render();
 }
 function select(id:string){
   if(mode==='hubs'&&id){switchTo('domain',id);return}
   selected=id;panel();paint();
 }
 function open(id:string){
   if(mode==='hubs'){switchTo('domain',id);return}
   if(index.has(id))navigate(noteHref(id));
 }
 function panel(){
   side.replaceChildren();
   const item=index.get(selected);
   if(item){
     const bar=elem('div');bar.className='atlas-group';
     const label=anchor(domainName(item.domain),areaLink(item.domain));label.prepend(dot(item.domain));
     const close=button('×',()=>select(''));close.setAttribute('aria-label','关闭详情');
     bar.append(label,close);side.append(bar,elem('h2',item.title));
     const summary=elem('p',description(item.id));side.append(summary);
     const actions=elem('div');actions.className='atlas-actions';
     const read=anchor('打开笔记',noteHref(item.id));read.className='wy-primary';
     actions.append(read,root===selected?button('看全库',()=>switchTo('full')):button('以此为中心',()=>switchTo('local',item.id)));
     side.append(actions);
     const related=[...neighbours.get(selected)!];
     side.append(elem('h3','直接关联 · '+related.length));
     if(!related.length)side.append(elem('p','还没有链接。可以先看同领域的其他笔记。'),anchor('打开目录',areaLink(item.domain)));
     related.forEach(id=>{
       const n=index.get(id)!;
       const out=outgoing.get(selected)!.has(id),back=outgoing.get(id)!.has(selected);
       const row=button(n.title.replace(/^\d{4}-\d{2}-\d{2}-/,''),()=>switchTo('local',id));row.prepend(dot(n.domain));
       row.append(elem('small',out&&back?'互引':out?'提到':'反链'));
       row.title='以这篇为中心查看关联';side.append(row);
       const src=out?selected:id,dest=out?id:selected;
       const sentence=mentions.get(src+'\n'+dest);
       if(sentence){
         const quote=anchor(sentence,noteHref(src)+'?mention='+encodeURIComponent(dest));
         quote.className='atlas-quote';quote.title='回到提及这篇笔记的原文';
         side.append(quote);
       }
     });
   }else if(mode==='domain'||mode==='local'||mode==='recent'){
     side.append(elem('h2',domain?domainName(domain):mode==='local'?'相关笔记':'最近的笔记'));
     if(domain)side.append(anchor('浏览该领域',areaLink(domain)));
     items.forEach(n=>{
       const row=button(n.title,()=>select(n.id));row.prepend(dot(n.domain));side.append(row);
     });
   }else{
     side.append(elem('h2',mode==='hubs'?'领域之间':'按领域探索'));
     side.append(elem('p',mode==='hubs'?'圆越大，收录的笔记越多。线越粗，两个领域互相引用的笔记对越多。':'每个点是一篇笔记，连线来自笔记中的链接。选中一点，查看引用和反向链接。'));
     const top=button('从上次阅读开始',()=>switchTo('local',fallback));
     top.className='atlas-last';
     top.textContent=last.length?'上次阅读':'试试局部图谱';
     top.append(elem('b',index.get(fallback)!.title));
     side.append(top,elem('h3','全部书目'));
     hubs.forEach(n=>{
       const row=button(n.title,()=>switchTo('domain',n.id));row.prepend(dot(n.domain));
       row.append(elem('small',n.count+' 篇'));
       row.onmouseenter=()=>highlightDomain(n.domain);
       row.onmouseleave=()=>paint();side.append(row);
     });
   }
   side.scrollTop=0;
 }
 function highlightDomain(d:string){
   for(const n of items)circles.get(n.id)?.classList.toggle('quiet',n.domain!==d);
   edges.forEach((e,i)=>lines[i].classList.toggle('quiet',index.get(e.a)?.domain!==d&&index.get(e.b)?.domain!==d&&e.a!==d&&e.b!==d));
 }
 function paint(){
   const active=hover||selected;
   const adjacent=new Set<string>();
   for(const [i,e] of edges.entries()){
     const a=point(e.a),b=point(e.b),l=lines[i];
     l.setAttribute('x1',String(a.x));l.setAttribute('y1',String(a.y));l.setAttribute('x2',String(b.x));l.setAttribute('y2',String(b.y));
     const lit=active===e.a||active===e.b;
     if(lit)adjacent.add(e.a===active?e.b:e.a);
     l.classList.toggle('lit',lit);l.classList.toggle('quiet',!!active&&!lit&&active!==root);
   }
   const priority=(id:string)=>id===active?1000:id===root?900:(adjacent.has(id)?100:0)+size(id);
   const placed:{x:number;y:number;width:number}[]=[];
   const ordered=[...items].sort((a,b)=>priority(b.id)-priority(a.id));
   for(const n of ordered){
     const {x,y}=point(n.id),g=circles.get(n.id)!;
     g.setAttribute('transform',`translate(${x},${y})`);
     const quiet=!!active&&n.id!==active&&!adjacent.has(n.id)&&active!==root;
     g.classList.toggle('quiet',quiet);g.classList.toggle('lit',n.id===active||n.id===root);
     const label=g.querySelector('text')!;
     const large=items.length<=12||mode==='hubs';
     const length=n.id===active||n.id===root?23:w<520?8:large?16:12;
     const name=n.title.replace(/^\d{4}-\d{2}-\d{2}-/,'');
     const title=name.length>length?name.slice(0,length)+'…':name;
     if(label.textContent!==title)label.textContent=title;
     const width=Math.min(w-16,title.length*(large?15:13)+12);
     const cx=Math.max(width/2+6,Math.min(w-width/2-6,x)),cy=y+size(n.id)+17;
     const crowded=placed.some(b=>Math.abs(cy-b.y)<23&&Math.abs(cx-b.x)<(width+b.width)/2);
     const show=!quiet&&!crowded&&x>0&&x<w&&y>0&&cy<h-12&&(large||n.id===active||adjacent.has(n.id)||n.id===root||size(n.id)*k>6);
     label.style.display=show?'':'none';
     if(show){
       label.setAttribute('x',String(cx-x));label.setAttribute('y',String(cy-y));
       placed.push({x:cx,y:cy,width});
     }
   }
 }
 function render(){
   w=map.clientWidth;h=map.clientHeight;
   if(!w||!h)return;
   const roots=last.length?last.slice(0,8):ordered.slice(0,8).map(n=>n.id);
   const pool=mode==='local'?expand([root],depth):mode==='recent'?expand(roots,1):null;
   items=mode==='hubs'?hubs:nodes.filter(n=>pool?pool.has(n.id):!domain||n.domain===domain);
   const visible=new Set(items.map(n=>n.id));
   edges=mode==='hubs'?hubLinks:links.filter(e=>visible.has(e.a)&&visible.has(e.b));
   positions=arrange(items,edges,w,h,root,mode==='hubs');
   for(const [id,point] of Object.entries(pins())){
     if(inView(id)&&Array.isArray(point)&&point.length===2&&point.every(v=>Number.isFinite(v)&&v>=0&&v<=1)){
       positions.set(id,{x:w*point[0],y:h*point[1]});
     }
   }
   if(!inView(selected))selected='';
   k=1;tx=ty=0;hover='';focus=selected||items[0]?.id||'';
   map.replaceChildren();circles.clear();
   const frag=document.createDocumentFragment();
   lines=edges.map(e=>{
     const line=svg('line');
     if(mode==='hubs')line.style.strokeWidth=String(Math.min(5,Math.sqrt(e.count)*.86));
     frag.append(line);return line;
   });
   for(const item of items){
     const g=svg('g'),disc=svg('circle'),halo=svg('circle'),label=svg('text'),tip=svg('title');
     g.dataset.id=item.id;g.style.color=color(item.domain);
     g.setAttribute('role','button');g.setAttribute('aria-label',item.title);
     const r=size(item.id);
     disc.setAttribute('r',String(r));halo.setAttribute('r',String(r+6));halo.classList.add('halo');
     tip.textContent=item.title;label.textContent=item.title;label.setAttribute('text-anchor','middle');
     g.append(tip,halo,disc,label);
     g.onpointerenter=()=>{if(!drag){hover=item.id;paint()}};
     g.onpointerleave=()=>{if(!drag){hover='';paint()}};
     
     frag.append(g);circles.set(item.id,g);
   }
   map.classList.toggle('sparse',items.length<=12||mode==='hubs');
   map.append(frag);
   atlas!.querySelectorAll<HTMLElement>('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)));
   depthBar.hidden=mode!=='local';
   depthBar.querySelectorAll<HTMLElement>('button').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.depth)===depth)));
   count.textContent=items.length+(mode==='hubs'?' 个领域':' 篇笔记')+' · '+edges.length+' 组关联';
   book.value=domain;
   panel();paint();
 }
 function zoom(factor:number,x=w/2,y=h/2){
   const next=Math.max(.35,Math.min(6,k*factor));
   tx=x-(x-tx)*next/k;ty=y-(y-ty)*next/k;k=next;paint();
 }
 map.onwheel=e=>{e.preventDefault();const box=map.getBoundingClientRect();zoom(Math.exp(-Math.sign(e.deltaY)*.16),e.clientX-box.left,e.clientY-box.top)};
 map.onpointerdown=e=>{
   if(e.button!==0)return;
   const id=(e.target as Element).closest<SVGGElement>('g')?.dataset.id||'';
   drag={x:e.clientX,y:e.clientY,id,moved:false};
   map.setPointerCapture(e.pointerId);
 };
 map.onpointermove=e=>{
   if(!drag)return;
   const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
   if(!drag.moved&&Math.hypot(dx,dy)<4)return;
   drag.moved=true;drag.x=e.clientX;drag.y=e.clientY;
   if(drag.id){const p=positions.get(drag.id)!;p.x+=dx/k;p.y+=dy/k}
   else{tx+=dx;ty+=dy}
   paint();
 };
 let clickId='',clickTime=0;
 map.onpointerup=()=>{
   if(!drag)return;
   const {id,moved}=drag;drag=undefined;hover='';
   if(!moved){
     if(id&&id===clickId&&performance.now()-clickTime<420){open(id);clickId='';return}
     clickId=id;clickTime=performance.now();focus=id;select(id);
   }else{if(id)pin(id);paint()}
 };
 map.onpointercancel=()=>{drag=undefined;hover='';paint()};
 map.onkeydown=e=>{
   if(e.key==='Escape'){select('');return}
   if(e.key==='Enter'&&focus){e.preventDefault();if(selected===focus)open(focus);else select(focus);return}
   if(!e.key.startsWith('Arrow'))return;
   e.preventDefault();
   const delta=['ArrowDown','ArrowRight'].includes(e.key)?1:-1;
   focus=items[(items.findIndex(n=>n.id===focus)+delta+items.length)%items.length].id;
   hover=focus;paint();map.setAttribute('aria-label',items.find(n=>n.id===focus)!.title+'，回车查看详情');
 };
 map.onblur=()=>{hover='';paint()};
 field.oninput=()=>{
  results.replaceChildren();
  const q=field.value.trim().toLowerCase();
  results.hidden=!q;if(!q)return;
  const matches=nodes.filter(n=>[n.title,n.domain,...n.tags].join(' ').toLowerCase().includes(q)).sort((a,b)=>Number(b.title.toLowerCase().includes(q))-Number(a.title.toLowerCase().includes(q)));
  for(const n of matches.slice(0,10)){
    const row=button(n.title,()=>switchTo('local',n.id));
    row.prepend(dot(n.domain));row.append(elem('small',domainName(n.domain)));results.append(row);
  }
  if(!matches.length)results.append(elem('p','没有匹配的笔记'));
 };
 field.onkeydown=e=>{
   if(e.isComposing)return;
   if(e.key==='Enter'&&!results.hidden)results.querySelector('button')?.click();
   if(e.key==='ArrowDown')results.querySelector('button')?.focus();
   if(e.key==='Escape'){field.value='';results.hidden=true}
 };
 atlas.onpointerdown=e=>{if(!(e.target as Element).closest('.atlas-search,#atlas-results'))results.hidden=true};
 book.onchange=()=>switchTo(book.value?'domain':'full',book.value);
 atlas.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach(b=>b.onclick=()=>switchTo(b.dataset.mode!));
 depthBar.querySelectorAll<HTMLButtonElement>('button').forEach(b=>b.onclick=()=>{depth=Number(b.dataset.depth);updateURL();render()});
 atlas.querySelectorAll<HTMLButtonElement>('[data-zoom]').forEach(b=>b.onclick=()=>{
    if(b.dataset.zoom==='reset'){
      try{localStorage.removeItem(key())}catch{/* optional storage */}
      render();
    }else zoom(b.dataset.zoom==='in'?1.25:.8);
 });
 const observer=new ResizeObserver(()=>{if(w!==map.clientWidth||h!==map.clientHeight)render()});
 observer.observe(map);
 document.addEventListener('astro:before-swap',()=>observer.disconnect(),{once:true});
 render();
}
document.addEventListener('astro:page-load',init);