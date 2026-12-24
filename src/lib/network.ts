import data from '../data/graph.json';
import { topic } from './study';
import { domainName } from './catalog';

export const nodes=data.nodes.map(n=>({...n,domain:topic(n.id,n.domain)}));
export type Vertex={id:string; title:string; domain:string};
export type Link={a:string;b:string;count:number};
export type Point={x:number;y:number};
export const index=new Map(nodes.map(n=>[n.id,n]));
export const neighbours=new Map(nodes.map(n=>[n.id,new Set<string>()]));
export const mentions=new Map<string,string>();
export const outgoing=new Map(nodes.map(n=>[n.id,new Set<string>()]));
const byBook=new Map<string,number>();
nodes.forEach(n=>byBook.set(n.domain,(byBook.get(n.domain)??0)+1));
export const hubs=[...byBook].sort((a,b)=>b[1]-a[1]).map(([domain,count])=>({id:domain,title:domainName(domain),domain,count}));
const direct=new Map<string,Link>(),cross=new Map<string,Link>();
function add(m:Map<string,Link>,a:string,b:string){
  const key=JSON.stringify([a,b].sort());
  const link=m.get(key);
  if(link){link.count++;return false}
  m.set(key,{a,b,count:1});
  return true;
}
for(const {source:a,target:b,context} of data.edges){
  const na=index.get(a),nb=index.get(b);
  if(!na||!nb||a===b)continue;
  if(context&&!mentions.has(a+'\n'+b))mentions.set(a+'\n'+b,context);
  outgoing.get(a)!.add(b);
  neighbours.get(a)!.add(b);
  neighbours.get(b)!.add(a);
  if(add(direct,a,b)&&na.domain!==nb.domain)add(cross,na.domain,nb.domain);
}
export const links=[...direct.values()],hubLinks=[...cross.values()];

export function expand(roots:string[],depth:number){
 const found=new Set(roots);
 let frontier=roots;
 for(let layer=0;layer<depth;layer++){
   const next:string[]=[];
   for(const id of frontier)for(const neighbour of neighbours.get(id)??[]){
     if(!found.has(neighbour)){found.add(neighbour);next.push(neighbour)}
   }
   frontier=next;
 }
 return found;
}
const palette=['#3278c6','#148779','#ce6847','#9970c5','#cb9326','#35758e','#6c9245','#d05c88','#5b68bd','#208888','#8d795e','#a76b56','#9d7dbe','#5c809b','#758797','#d17e3e','#4e9da2'];
const colors=new Map(hubs.map((h,i)=>[h.domain,palette[i%palette.length]]));
export const color=(domain:string)=>colors.get(domain)??'#4a77ba';

// Layout is deterministic. Spring edges reflect explicit wiki links. Proximity alone never creates an edge.
export function arrange(items:Vertex[],edges:Link[],w:number,h:number,center:string,hub:boolean){
 const positions=new Map<string,Point>();
 const num=items.length;
 if(!num)return positions;
 const width=Math.max(110,w-2*Math.min(120,w*.19)),height=Math.max(100,h-175);
 const home={x:w*.5,y:h*.49};
 const anchors=new Map<string,Point>();
 const members=new Map<string,Vertex[]>();
 for(const n of items){
  if(!members.has(n.domain))members.set(n.domain,[]);
  members.get(n.domain)!.push(n);
 }
 const radius=Math.min(width,height)*.42;
 const around=items.filter(n=>n.id!==center);
 if(num<=10&&!hub){
   if(center)positions.set(center,home);
   around.forEach((n,i)=>{
     const a=center&&around.length===2 ? (i?2.54:-.42) : 2*Math.PI*i/around.length+(around.length===2?-.38:-Math.PI/2);
     positions.set(n.id,num===1?home:{x:home.x+Math.cos(a)*Math.min(width*.42,radius*1.25),y:home.y+Math.sin(a)*(w<560?height*.46:radius*.84)});
   });
   return positions;
 }
 const groups=[...members.entries()].sort((a,b)=>b[1].length-a[1].length);
 const compact=!!center||groups.length<3;
 const gap=Math.max(20,Math.min(116,Math.sqrt(width*height/num)*.82));
 groups.forEach(([domain,list],i)=>{
   const angle=i*2.4+.6,dist=Math.sqrt(i/groups.length)*.47;
   const anchor={x:home.x+(compact?0:Math.cos(angle)*width*dist),y:home.y+(compact?0:Math.sin(angle)*height*dist)};
   anchors.set(domain,anchor);
   list.forEach((n,j)=>{
     const r=Math.sqrt(j)*gap*.61;
     positions.set(n.id,{x:anchor.x+Math.cos(j*2.4)*r,y:anchor.y+Math.sin(j*2.4)*r});
   });
 });
 const ps=items.map(n=>positions.get(n.id)!);
 const ids=new Map(items.map((n,i)=>[n.id,i]));
 const springs=edges.map(e=>[ids.get(e.a)!,ids.get(e.b)!]);
 const forces=items.map(()=>({x:0,y:0}));
 const roots=items.map(n=>anchors.get(n.domain)!);
 const k=ids.get(center);
 for(let step=0;step<148;step++){
   const damp=1-step/155;
   for(let i=0;i<num;i++){
     const p=ps[i],f=forces[i];
     f.x=(roots[i].x-p.x)*.057;
     f.y=(roots[i].y-p.y)*.057;
     for(let j=0;j<i;j++){
       const q=ps[j],dx=p.x-q.x||.1,dy=p.y-q.y||.1;
       const d=Math.sqrt(dx*dx+dy*dy);
       const push=(.045*gap*gap/(d*d+16)+Math.max(0,gap*.76-d)*.48/d);
       f.x+=dx*push; f.y+=dy*push;
       forces[j].x-=dx*push;forces[j].y-=dy*push;
     }
   }
   for(const [a,b] of springs){
     const dx=ps[b].x-ps[a].x,dy=ps[b].y-ps[a].y;
     const pull=(1-gap/(Math.hypot(dx,dy)||1))*(hub?.01:compact?.045:items[a].domain===items[b].domain?.052:.009);
     forces[a].x+=dx*pull;forces[a].y+=dy*pull;
     forces[b].x-=dx*pull;forces[b].y-=dy*pull;
   }
   ps.forEach((p,i)=>{
     if(i===k){Object.assign(p,home);return}
     p.x+=Math.max(-16,Math.min(16,forces[i].x))*damp;
     p.y+=Math.max(-16,Math.min(16,forces[i].y))*damp;
   });
 }
 const fx=ps.map(p=>p.x),fy=ps.map(p=>p.y);
 function fit(values:number[],origin:number,range:number){
   const min=Math.min(...values),max=Math.max(...values);
   const mid=center?origin:(min+max)*.5;
   const factor=range/(2*Math.max(max-mid,mid-min,1));
   return (v:number)=>origin+(v-mid)*factor;
 }
 const x=fit(fx,home.x,width),y=fit(fy,home.y,height);
 ps.forEach(p=>{p.x=x(p.x);p.y=y(p.y)});
 return positions;
}