// Each row uses the same projection parameters at a given position. X is the identity.
const $ = id => document.getElementById(id);
const all = sel => [...document.querySelectorAll(sel)];
const words = ['芯片','温度','升高','了'];
const Q = [[1,1],[1,-1],[1.5,0],[1,0.5]];
const dot = (a,b) => a.reduce((s,x,j)=>s+x*b[j],0);
const fmt = x => Number(x.toFixed(3)).toString();
const vec = a => '['+a.map(fmt).join(', ')+']';
const pct = p => (p*100).toFixed(1)+'%';
const key = 'wenye:transformer:1';
const fields=['key','value','steps','length','heads'];
const ids=['start','math','paper','train','memory','record'];
let state = {pos:2,mask:true,source:1,ask:0,swap:false,part:1,chapter:'start',quiz:[-1,-1]};
let saved;
try { saved=JSON.parse(localStorage.getItem(key)); } catch {}
if(saved?.state && ids.includes(saved.state.chapter)){
 Object.assign(state,saved.state);
 for(const id of fields) $(id).value=saved[id];
 $('scale').checked=saved.scale;
 $('question').value=saved.question||'';
 if(!location.hash && state.chapter!=='start'){
  $('resume').hidden=false;
  $('resumeLink').href='#'+state.chapter;
  $('resumeLink').textContent='接着上次读　'+all('nav a')[ids.indexOf(state.chapter)].textContent+' →';
 }
}
$('hideResume').onclick=()=>{$('resume').hidden=true};
$('resumeLink').onclick=()=>{$('resume').hidden=true};
function save(){
 const snapshot={state,scale:$('scale').checked,question:$('question').value};
 for(const id of fields) snapshot[id]=$(id).value;
 try{
  localStorage.setItem(key,JSON.stringify(snapshot));
  $('status').textContent='已保存到本机';
 }catch{$('status').textContent='本机存储不可用，请导出';}
 $('dot').textContent=snapshot.question.trim()?'●':'';
}
function softmax(row){
 const m=Math.max(...row), exp=row.map(x=>Math.exp(x-m));
 const total=exp.reduce((a,b)=>a+b,0);
 return exp.map(x=>x/total);
}
function attention(){
 const K=[[0,1],[+$('key').value,0],[0,0],[3,0]];
 const V=[[0,1],[+$('value').value,0],[1,-1],[0,2]];
 const divisor=$('scale').checked?Math.SQRT2:1;
 return Q.map((q,i)=>{
  const raw=K.map(k=>dot(q,k));
  const scores=raw.map((s,j)=>state.mask&&j>i?-Infinity:s/divisor);
  const weights=softmax(scores);
  return {q,K,V,raw,scores,weights,y:[0,1].map(c=>dot(weights,V.map(v=>v[c])))};
 });
}
const choose=(query,fn)=>all(query).forEach(b=>b.setAttribute('aria-pressed',String(fn(b))));
function render(){
 const {pos,mask,source:j}=state, rows=attention();
 const {q,K,V,raw,scores,weights:w,y}=rows[pos];
 choose('[data-pos]',b=>+b.dataset.pos===pos);
 choose('[data-mask]',b=>(b.dataset.mask==='on')===mask);
 $('keyVal').textContent=K[1][0].toFixed(1);
 $('vVal').textContent=vec(V[1]);
 $('receiver').textContent='读到「'+words[pos]+'」';
 all('#flow g').forEach((g,i)=>{
  const blocked=scores[i]===-Infinity;
  const color=blocked?'#9aa9a5':i>pos?'#b34a25':'#12675e';
  const path=g.querySelector('path'),x=75+150*i;
  path.setAttribute('d','M'+x+' 56 C'+x+' 115,300 90,300 152');
  path.setAttribute('stroke-width',blocked?1.6:1+w[i]*25);
  path.setAttribute('stroke',color);
  path.setAttribute('stroke-dasharray',blocked?'5 5':'none');
  g.querySelector('circle').setAttribute('fill',color);
  const label=g.querySelector('text');
  label.textContent=blocked?'遮住':pct(w[i]);
  label.setAttribute('fill',blocked?'#52665f':color);
 });
 const future=w.slice(pos+1).reduce((a,b)=>a+b,0);
 $('explain').textContent=pos===3?'这是最后一个位置，左右两种设置都能读到四个词块。选「升高」试试。':
  mask?'只能读前 '+(pos+1)+' 个位置。「'+words[pos+1]+'」的权重为 0。'+(pos===0?'只有一个来源，所以它占 100%。':'') :
  '未来位置分走 '+pct(future)+' 的权重。用这种方式预测「'+words[pos+1]+'」，训练时就泄露了答案。';
 $('qLabel').textContent='「'+words[pos]+'」的 Q = '+vec(q);
 $('maskToggle').textContent=mask?'放开遮罩':'遮住未来';
 $('proj').innerHTML=words.map((t,i)=>'<tr><td>'+t+'</td><td>'+vec(Q[i])+'</td><td>'+vec(K[i])+'</td><td>'+vec(V[i])+'</td></tr>').join('');
 all('#calc tr').forEach((tr,i)=>{
  tr.querySelector('button').setAttribute('aria-pressed',String(i===j));
  [fmt(raw[i]),Number.isFinite(scores[i])?fmt(scores[i]):'−∞',pct(w[i])].forEach((val,k)=>tr.cells[k+1].textContent=val);
 });
 $('equation').textContent='Q · K「'+words[j]+'」 = '+q[0]+' × ('+K[j][0]+') + '+q[1]+' × ('+K[j][1]+') = '+fmt(raw[j]);
 const ex=scores.map(s=>Math.exp(s-Math.max(...scores)));
 $('soft').textContent=Number.isFinite(scores[j])?'本行减去最大值后，取指数再归一化。该项约为 '+fmt(ex[j])+' ÷ ('+ex.map(fmt).join(' + ')+') ≈ '+pct(w[j])+'。':'这个位置在未来。虽然有点积，遮罩后权重为零。';
 $('sum').textContent=w.map((v,i)=>fmt(v)+' × '+vec(V[i])).join(' + ')+'（显示值取近似）';
 $('out').textContent=vec(y);
 const diff=w[1]*(V[1][0]-2);
 $('delta').textContent=w[1]===0?'「温度」已被遮住，怎么改它都不会影响这一行。试着点下面矩阵的「升高」。':
  '与 V = [2, 0] 相比，输出第一项从 '+fmt(y[0]-diff)+' 变为 '+fmt(y[0])+'，变化量为 '+fmt(diff)+'。权重仍为 '+pct(w[1])+'。';
 all('#heat button').forEach((b,i)=>{
  b.setAttribute('aria-pressed',String(i===pos));
  b.querySelectorAll('span').forEach((s,k)=>{
   const a=rows[i].weights[k];
   s.textContent=a===0?'—':a.toFixed(2);
   s.style.backgroundColor='rgba(17,103,91,'+a+')';
   s.style.color=a>0.62?'white':'#102e2a';
  });
 });
 save();
}
$('calc').innerHTML=words.map(t=>'<tr><td><button>'+t+'</button></td><td></td><td></td><td></td></tr>').join('');
$('heat').innerHTML='<div><b>读 ↓</b>'+words.map(t=>'<small>'+t+'</small>').join('')+'</div>'+words.map(t=>'<button><b>'+t+'</b><span></span><span></span><span></span><span></span></button>').join('');
all('#calc button').forEach((b,i)=>b.onclick=()=>{state.source=i;render()});
for(const sel of ['[data-pos]','#heat button']) all(sel).forEach((b,i)=>b.onclick=()=>{state.pos=i;render()});
all('[data-mask]').forEach(b=>b.onclick=()=>{state.mask=b.dataset.mask==='on';render()});
$('maskToggle').onclick=()=>{state.mask=!state.mask;render()};
$('restore').onclick=()=>{
 Object.assign(state,{pos:2,source:1,mask:true});
 $('key').value=$('value').value=2;
 $('scale').checked=true;
 render();
};
for (const id of ['key','value','scale']) $(id).oninput=render;
const parts=[
 ['① 编码器读源句','源句已经给全。每一行都能读取整个源句的 K、V，查询也从本层的源句表示生成。没有必要遮住右边的源词。'],
 ['② 解码器读已经写出的词','Q、K、V 来自目标一侧。训练时输入右移并遮住未来，位置 i 可以读到自身。这正是第一节的实验，只是把目标前缀换成了中文。'],
 ['③ 译文去查源句','查询来自解码器，K 和 V 来自编码器的最终输出。即使只写到 chip，也可以读完整个中文源句，不能因此看见接下来的英文答案。']
];
function part(){
 $('partTitle').textContent=parts[state.part][0];$('partText').textContent=parts[state.part][1];
 choose('[data-part]',b=>+b.dataset.part===state.part);
 save();
}
all('[data-part]').forEach(b=>b.onclick=()=>{state.part=+b.dataset.part;part()});
// Exact full-batch gradient descent on the eight possible sensor/query pairs.
function forward(W,i,v){
 const a=softmax(W[i].map(x=>x/Math.SQRT2));
 const z=dot(a,v),p=1/(1+Math.exp(-4*z));
 return {z,a,p};
}
function train(){
 let W=[[0,0],[0,0]];
 const history=[];
 for(let step=0;step<=100;step++){
  const grad=[[0,0],[0,0]];
  let loss=0;
  for(const i of [0,1])for(const A of [-1,1])for(const B of [-1,1]){
   const v=[A,B], y=(1+v[i])/2;
   const {z,a,p}=forward(W,i,v);
   loss-=Math.log(y?p:1-p)/8;
   for(let j=0;j<2;j++)grad[i][j]+=4*(p-y)*a[j]*(v[j]-z)/Math.SQRT2/8;
  }
  history.push({W,loss});
  W=W.map((row,i)=>row.map((x,j)=>x-grad[i][j]));
 }
 return history;
}
const historyRows=train();
function showTrain(){
 const n=+$('steps').value,{W,loss}=historyRows[n];
 const v=state.swap?[-1,1]:[1,-1],i=state.ask;
 const {a,p}=forward(W,i,v);
 choose('[data-ask]',b=>+b.dataset.ask===i);
 $('av').textContent='A · '+(v[0]===1?'热':'冷');
 $('bv').textContent='B · '+(v[1]===1?'热':'冷');
 $('learned').firstElementChild.style.width=a[0]*100+'%';
 $('aw').textContent='读取 A　'+pct(a[0]);$('bw').textContent='读取 B　'+pct(a[1]);
 $('predict').textContent='预测为热 '+pct(p);
 $('stepN').textContent=n;$('loss').textContent=loss.toFixed(4);
 const points=historyRows.slice(0,n+1).map(({loss},i)=>[8+i*4.2,101-loss*235]);
 $('lossCurve').setAttribute('d','M'+points.map(a=>a.join(' ')).join(' L'));
 $('lossPoint').setAttribute('cx',points[n][0]);$('lossPoint').setAttribute('cy',points[n][1]);
 $('trainInfo').textContent='Q = '+vec(W[i])+'。'+(n===0?'两个权重相同，预测就像猜硬币。':'正确答案为'+(v[i]===1?'热':'冷')+'，模型给它的概率是 '+pct(v[i]===1?p:1-p)+'。');
 $('one').disabled=$('many').disabled=n===100;save();
}
for (const [id,delta] of [['one',1],['many',20],['zero',-100]]) $(id).onclick=()=>{$('steps').value=+$('steps').value+delta;showTrain()};
$('steps').oninput=showTrain;
$('swap').onclick=()=>{state.swap=!state.swap;showTrain()};
all('[data-ask]').forEach((b,i)=>b.onclick=()=>{state.ask=i;showTrain()});
const units=x=>x>=2**30?fmt(x/2**30)+' GiB':fmt(x/2**20)+' MiB';
function memory(){
 const n=2**(+$('length').value),h=+$('heads').value,kv=2*32*n*h*128*2,score=n*n*2;
 $('n').textContent=n.toLocaleString('en-US')+' tokens';
 $('kv').textContent=units(kv);$('score').textContent=units(score);
 $('groupViz').innerHTML=Array.from({length:h},()=>'<span>'+'<i></i>'.repeat(32/h)+'</span>').join('');
 $('share').textContent='每组 '+32/h+' 个查询头共用一对 K、V 头，共 '+h+' 组。';
 $('twice').textContent='长度再翻倍，缓存变为 '+units(2*kv)+'，完整得分表变为 '+units(4*score)+'。两项范围不同，不能直接相加当作显存需求。';save();
}
$('length').oninput=$('heads').onchange=memory;
const feedback=[
 ['再看看公式。V 在归一化之后才参与计算。','对。权重不变，输出的变化量等于该权重乘以 V 的变化量。','把 V 的第一项拖到负数，观察上面那列权重有没有变。'],
 ['对。缓存正比于长度乘以 KV 头数，两个变化刚好抵消。','长度翻倍的同时，KV 头数也减半了。','平方增长的是完整得分表。缓存按每个位置的 K 和 V 存储。']
];
function quiz(i){
 const sel='#quiz'+(i+1)+' button';
 const j=state.quiz[i];
 choose(sel,b=>all(sel).indexOf(b)===j);
 $('fb'+(i+1)).textContent=feedback[i][j]||'';
 all(sel).forEach((b,k)=>b.onclick=()=>{state.quiz[i]=k;quiz(i);save()});
}
$('question').oninput=save;
$('export').onclick=()=>{
 const data=['# 问野 · Transformer 学习记录',new Date().toLocaleString(),'','从 kb-site/src/pages/llm/index.astro 对应的实验继续，先看我的问题。','', '## 我的疑问',$('question').value||'暂未填写','',
 '## 注意力','查询 '+words[state.pos]+'，遮罩 '+state.mask+'，缩放 '+$('scale').checked+'，温度 K 第一项 '+$('key').value+'，V 第一项 '+$('value').value,
 '权重 '+vec(attention()[state.pos].weights)+'，输出 '+$('out').textContent,
 '## 训练与显存','第 '+$('stepN').textContent+' 步，损失 '+$('loss').textContent+'，问 '+['A','B'][state.ask]+'，'+$('av').textContent+'，'+$('bv').textContent+'，'+$('predict').textContent,
 $('n').textContent+'，KV 头数 '+$('heads').value+'，KV '+$('kv').textContent,'## 练习'];
 state.quiz.forEach((j,i)=>data.push(all('#record h3')[i].textContent+' '+(j<0?'未作答':all('#quiz'+(i+1)+' button')[j].textContent+'。'+feedback[i][j])));
 const a=document.createElement('a');
 a.href=URL.createObjectURL(new Blob([data.join('\n\n')],{type:'text/markdown;charset=utf-8'}));a.download='问野-Transformer-学习记录.md';a.click();
 setTimeout(()=>URL.revokeObjectURL(a.href),5000);
};
function chapter(){
 const current=ids.filter(id=>$(id).getBoundingClientRect().top<innerHeight*.34+1).pop()||'start';
 const id=window.scrollY+innerHeight>=document.documentElement.scrollHeight-3?'record':current;
 all('nav a').forEach(a=>{if(a.hash==='#'+id)a.setAttribute('aria-current','location');else a.removeAttribute('aria-current')});
 if(state.chapter!==id && $('resume').hidden){state.chapter=id;save()}
}
let tracker;
function observeChapters(){
 tracker?.disconnect();
 const y=Math.floor(innerHeight*.34);
 tracker=new IntersectionObserver(()=>{
  if(window.scrollY>200)$('resume').hidden=true;
  chapter();
 },{rootMargin:'-'+y+'px 0px -'+(innerHeight-y-1)+'px 0px'});
 ids.forEach(id=>tracker.observe($(id)));
}
observeChapters();
window.addEventListener('resize',observeChapters);
window.addEventListener('hashchange',chapter);
window.addEventListener('pageshow',chapter);
render();part();showTrain();memory();quiz(0);quiz(1);chapter();

