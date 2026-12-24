import {withBase} from './base';
import {domainName, type Note} from './catalog';
import {optical,jobs,explore} from './study';

export const opticalBook = '光电与就业';
export const bookHref=(domain:string)=>withBase('/books/'+encodeURIComponent(domain)+'/');
export const graphHref=(domain:string)=>withBase('/graph/?domain='+encodeURIComponent(domain));
export const focusHref=(id:string)=>withBase('/graph/?focus='+encodeURIComponent(id));

type Guide={title:string; subtitle:string; intro:string; ink:string; accent:string; sections:[string,string[]][]};
export const guides:Record<string,Guide>={
  [opticalBook]:{
    title:'光通信与就业',subtitle:'从一束光到一份工作',ink:'#10315b',accent:'#8ad8fc',
    intro:'从两台交换机之间的 200 米光纤开始。看懂模块，再去读成都的招聘要求，判断自己想试哪一种工作。',
    sections:[['原理与实验',[optical]],['成都岗位',[jobs]]]
  },
  '光学工程':{
    title:'光学工程',subtitle:'成像、像差与光学设计',ink:'#174938',accent:'#f3d996',
    intro:'先看一束光在什么地方成像，再问真实镜头偏离理想情况有多远。最后对照像质评价指标，判断镜头能否分开两个细节。',
    sections:[['光如何成像',['近轴成像与光焦度']],['镜头为什么拍不清',['像差理论','像质评价']]]
  },
  '芯片半导体':{
    title:'芯片与半导体',subtitle:'晶体管、制造与封装',ink:'#883727',accent:'#ffcf8c',
    intro:'先拆开晶体管，看看芯片如何一层层做出来。光刻决定图案怎样转移到晶圆上，封装解决裸片怎样与外界连接。',
    sections:[['从器件到芯片',['晶体管结构与制程工艺','光刻技术','封装技术']]]
  },
  '大模型':{
    title:'大语言模型',subtitle:'理解模型如何处理语言',ink:'#3b326b',accent:'#e6c3fc',
    intro:'先理解注意力如何把上下文带进一次预测，再看对话越长，显存为什么越紧张。',
    sections:[['模型的结构',['注意力机制','Transformer架构']],['推理的代价',['KV Cache与推理显存','数值精度与数据类型','大模型量化']]]
  }
};
export const featured=Object.keys(guides);
export function volumes(notes:Note[]){
  const domains=[...new Set(notes.map(n=>n.domain))];
  const priority=(d:string)=>featured.includes(d)?featured.indexOf(d):/^\d\d-|^考研$/.test(d)?6:5;
  return domains.sort((a,b)=>priority(a)-priority(b)||a.localeCompare(b,'zh-CN')).map((domain)=>{
    const guide=guides[domain];
    const pool=notes.filter(n=>n.domain===domain);
    const groups= (guide?.sections??[]).map(([label,titles])=>({
      label,items:titles.flatMap(title=>pool.filter(n=>n.title===title))
    })).filter(g=>g.items.length);
    const placed=new Set(groups.flatMap(g=>g.items));
    const other=pool.filter(n=>!placed.has(n));
    if(!guide&&other.length)groups.push({label:'原始笔记',items:other});
    return {domain, references:guide?other:[], title:guide?.title??domainName(domain),guide,groups,items:groups.flatMap(g=>g.items)};
  });
}
export const chapterText:Record<string,string>={
  [optical]:'为什么光纤只有 200 米，信号仍可能不合格？',
  [jobs]:'对照四家企业的产品、工作地点和学历要求。',
  '近轴成像与光焦度':'物体向镜头靠近，像面会往哪边移？',
  '像差理论':'同一点发出的光，为什么没会聚到一点？',
  '像质评价':'从点扩散到 MTF，判断镜头能保留多少细节。',
  '晶体管结构与制程工艺':'为什么栅极要包住沟道？',
  '光刻技术':'波长和数值孔径怎样限制最小线宽？',
  '封装技术':'裸片怎样接到电路板上？',
  '注意力机制':'模型怎样决定前文中哪些词更重要？',
  'Transformer架构':'一次预测要经过哪些计算？',
  'KV Cache与推理显存':'对话变长后，哪些中间结果一直留在显存里？',
  '数值精度与数据类型':'同样是 16 位，取值范围为什么不同？',
  '大模型量化':'用更少的比特存权重，误差从哪来？',
  [explore]:'把职位要求和手头能做的验证联系起来。'
};