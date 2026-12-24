export function insertStudyImages(body:HTMLElement){
 const samples=body.querySelector<HTMLTemplateElement>('#local-samples');
 if(!samples)return;
 const img=(i:number)=>samples.content.querySelector<HTMLImageElement>('[data-sample="'+i+'"]');
 const table=body.querySelector('table');
 if(!table)return;
 if(body.closest('[data-compare]')){
   for(const [i,name] of ['辰显光电','新易盛'].entries()){
     const a=[...table.querySelectorAll('a')].find(a=>a.textContent===name);
     const art=img(i);
     if(a&&art){
       art.alt='';art.className='company-mark';a.prepend(art);
     }
   }
 }else if(img(0)&&img(1)){
   const art=document.createElement('figure');art.className='parts';
   art.innerHTML='<div><b>直连铜缆</b><small>两端固定在同一根缆线上</small></div><div><b>可插拔光模块</b><small>橙色拉环这一端接光纤</small></div><figcaption>图源　Cisco 400G QSFP-DD 规格书　·　两图比例不同</figcaption>';
   const pictures=[img(0)!,img(1)!];
   pictures.forEach((picture,i)=>{picture.alt=i?'QDD-400G-DR4-S 光模块':'QDD-400-CUxM 铜缆';art.children[i].prepend(picture)});
   table.before(art);
 }
 samples.remove();
}

// Same mean, different decoded symbols. Values are normalized levels, not a measured operating margin.
export function slicer(body:HTMLElement){
 const target=[...body.querySelectorAll('p')].find(p=>p.textContent?.startsWith('假设两次都发'));
 if(!target)return;
 const demo=document.createElement('figure');demo.className='slicer';
 demo.innerHTML=`
  <figcaption><b>平均值没变，读出的比特变了吗？</b><small>归一化电平</small></figcaption>
  <svg viewBox="0 0 640 222" aria-hidden="true">
    <g stroke="var(--line)"><path d="M80 30H609M80 84H609M80 138H609M80 192H609"/></g>
    <g fill="var(--ink-3)" font-size="15" text-anchor="end"><text x="64" y="35">3</text><text x="64" y="89">2</text><text x="64" y="143">1</text><text x="64" y="197">0</text></g>
    <path stroke="var(--ink-3)" stroke-dasharray="6 5" d="M80 111H609"/>
    <text x="495" y="102" fill="var(--ink-2)" font-size="15">判决门槛 1.5</text>
    <path d="M110 138H308V84H481" fill="none" stroke="var(--line-strong)" stroke-width="4"/>
    <path class="received" fill="none" stroke="var(--brand)" stroke-width="3"/>
    <g class="sample" fill="var(--brand)" text-anchor="middle" font-size="18"><circle r="6"/><text/></g>
    <g class="sample" fill="var(--brand)" text-anchor="middle" font-size="18"><circle r="6"/><text/></g>
  </svg>
  <div class="sample-out"><span>发送 <b>01　11</b></span><span>读出 <b></b></span><span>均值 <b>1.5</b></span></div>
  <div class="loss-actions"><button type="button">第一次采样</button><button type="button">第二次采样</button><span role="status"></span></div>`;
 const buttons=demo.querySelectorAll('button');
 function show(i:number){
   const first=i===0,values=first?[1.1,1.9]:[1.6,1.4];
   const ys=values.map(v=>192-v*54);
   demo.querySelector('.received')!.setAttribute('d',`M110 ${ys[0]}H308V${ys[1]}H481`);
   demo.querySelectorAll('g.sample').forEach((g,j)=>{
     g.setAttribute('transform','translate('+(j?400:195)+' '+ys[j]+')');
     const text=g.querySelector('text')!;
     text.setAttribute('y',values[j]>1.5?'-18':'30');text.textContent=String(values[j]);
   });
   buttons.forEach((btn,j)=>btn.setAttribute('aria-pressed',String(i===j)));
   demo.querySelector('.sample-out span:nth-child(2) b')!.textContent=first?'01　11':'11　01';
   demo.querySelector('[role=status]')!.textContent=first?'两次都读对了':'两个符号都跨过了门槛';
   demo.classList.toggle('miss',!first);
 }
 buttons.forEach((b,i)=>b.onclick=()=>show(i));show(0);target.after(demo);
}

export function channelBudget(body:HTMLElement){
 const target=[...body.querySelectorAll('p')].find(p=>p.textContent?.startsWith('给四条通道各发'));
 if(!target)return;
 const demo=document.createElement('figure');demo.className='budget';
 demo.innerHTML=`<figcaption><b>每一路都要单独过关</b><small>虚线为 3 dB 限值</small></figcaption>
 ${[1,2,3,4].map((i)=>`<div class="budget-row"><span>通道 ${i}</span><div><i></i></div><output></output></div>`).join('')}
 <label>第四路接收功率 <b></b><input type="range" min="0.2" max="1" step="0.01" value="0.3"/></label>
 <div class="budget-compare" role="status" aria-live="polite">
  <div><small>合看四路</small><strong></strong><span></span></div>
  <div><small>逐路检查</small><strong></strong><span></span></div>
 </div>
 <div class="budget-fix"><button type="button">调至 0.51 mW</button><button type="button" class="wy-link">复位</button></div>`;
 const input=demo.querySelector('input')!;
 const [fix,reset]=demo.querySelectorAll('button');
 const [total,worst]=demo.querySelectorAll<HTMLElement>('.budget-compare>div');
 const update=()=>{
   const value=Number(input.value);
   const db=(v:number)=>-10*Math.log10(v);
   demo.querySelector('label b')!.textContent=value.toFixed(2)+' mW';
   demo.querySelectorAll<HTMLElement>('.budget-row').forEach((row,i)=>{
    const loss=db(i===3?value:.8);
    row.querySelector('i')!.style.width=loss/7*100+'%';
    row.querySelector('output')!.textContent=loss.toFixed(2)+' dB';
    row.classList.toggle('miss',loss>3);
   });
   const fail=db(value)>3;
   const margin=Math.abs(db(value)-3).toFixed(2);
   total.querySelector('strong')!.textContent=db((2.4+value)/4).toFixed(2)+' dB';
   total.querySelector('span')!.textContent='发出 4 mW，收到 '+(2.4+value).toFixed(2)+' mW';
   worst.classList.toggle('miss',fail);
   worst.querySelector('strong')!.textContent=fail?'第四路超限':'四路均合格';
   worst.querySelector('span')!.textContent='第四路'+(fail?'超出':'还剩')+' '+margin+' dB'+(fail?'，下一合格刻度为 0.51 mW':'');
   fix.hidden=!fail;
   reset.disabled=value===0.3;
 };
 input.oninput=update;
 fix.onclick=()=>{input.value='0.51';update();input.focus({preventScroll:true})};
 reset.onclick=()=>{input.value='0.3';update()};
 update();target.after(demo);
}