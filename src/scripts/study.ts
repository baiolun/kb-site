import {slicer,channelBudget} from './optics';
import {optical,jobs,explore} from '../lib/study';

function lossLab(before:Element){
  const lab=document.createElement('section');
  lab.className='loss-lab';
  lab.setAttribute('aria-label','单通道损耗实验');
  lab.innerHTML=`
    <div class="loss-head"><b>接头 B 的损耗</b><output for="loss-b"></output></div>
    <input id="loss-b" type="range" min="0" max="4" step=".1" value="2.4" aria-label="接头 B 损耗，单位 dB">
    <div class="loss-scale"><span>0 dB</span><span>2 dB</span><span>4 dB</span></div>
    <div class="loss-result" role="status">
      <div>总损耗<strong></strong></div><div>接收功率<strong></strong></div><div>相对原值<strong></strong></div>
    </div>
    <div class="loss-actions"><button>换接头</button><button>复位</button><span></span></div>`;
  const slider=lab.querySelector('input')!;
  const [total,power,change]=lab.querySelectorAll('strong');
  const limit=lab.querySelector('.loss-actions span')!;
  const update=()=>{
    const b=Number(slider.value);
    const loss=1+b;
    lab.querySelector('output')!.textContent=b.toFixed(1)+' dB';
    total.textContent=loss.toFixed(1)+' dB';
    power.textContent=Math.pow(10,-loss/10).toFixed(3)+' mW';
    change.textContent=(Math.pow(10,(3.4-loss)/10)-1).toLocaleString('zh-CN',{style:'percent',signDisplay:'exceptZero'});
    limit.textContent=loss>3?'超出预算 '+(loss-3).toFixed(1)+' dB':'剩余预算 '+(3-loss).toFixed(1)+' dB';
    limit.className=loss>3?'over':'';
  };
  slider.oninput=update;
  lab.querySelectorAll('button').forEach((btn,i)=>btn.onclick=()=>{slider.value=i?'2.4':'0.5';update()});
  before.before(lab);
  update();
}

function compareJobs(body:HTMLElement){
  const frame=body.querySelector('.table-frame');
  const rows=[...body.querySelectorAll<HTMLTableRowElement>('table:first-of-type tbody tr')];
  if(!frame||!rows.length)return;
  const control=document.createElement('div');
  control.className='jobs-filter';
  control.setAttribute('role','group');
  control.setAttribute('aria-label','按产品筛选公司');
  const filters=['全部','光模块与光通信','显示','镜头'];
  const patterns=[/.*/,/光模块|光通信/,/显示/,/镜头/];
  const buttons=filters.map((label,i)=>{
    const button=document.createElement('button');
    button.textContent=label;
    button.onclick=()=>{
      buttons.forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
      for(const row of rows)row.hidden=!patterns[i].test(row.cells[0].textContent||'');
    };
    button.setAttribute('aria-pressed',String(!i));
    if(rows.some(row=>patterns[i].test(row.cells[0].textContent||'')))control.append(button);
    return button;
  });
  frame.before(control);
}
export function enhanceStudy(body:HTMLElement){
  const title=body.dataset.noteTitle;
  if(title===optical){
    const paragraph=[...body.querySelectorAll('p')].find(p=>p.textContent?.includes('四条并行'));
    if(paragraph&&!body.querySelector('.channels')){
      const figure=document.createElement('figure');
      figure.className='channels';
      figure.innerHTML=`
        <div><b>DR4 · 四条并行通道</b>
          <div class="lanes">${[1,2,3,4].map(i=>'<span>通道 '+i+'<i></i>100G</span>').join('')}</div>
          <small>四路同时传输，合计 400G</small>
        </div>
        <div><b>PAM4 · 一条通道内的信号</b>
          <div class="signal">
            <div><span>高</span><span>低</span></div>
            <svg viewBox="0 0 240 110" preserveAspectRatio="none" role="img" aria-label="示意波形按时间依次取第 1、3、2、4、3、1、4、2 档">
              <path d="M0 10H240 M0 40H240 M0 70H240 M0 100H240" stroke="currentColor" stroke-dasharray="4 4" opacity=".42"/>
              <path d="M0 100H30V40H60V70H90V10H120V40H150V100H180V10H210V70H240" stroke="var(--brand)" stroke-width="3" fill="none"/>
            </svg>
          </div>
          <small>从左往右看，每个符号取四档中的一档</small>
        </div>`;
      paragraph.after(figure);
    }
    slicer(body);
    channelBudget(body);
    const target=body.querySelector('details');
    if(target&&!body.querySelector('.loss-lab'))lossLab(target);
  }
  if(title===jobs){
    compareJobs(body);
    const heading=[...body.querySelectorAll('h2')].find(h=>h.textContent==='展示与更新');
    if(heading){
      heading.hidden=true;
      for(let n=heading.nextElementSibling;n instanceof HTMLElement&&n.tagName!=='H2';n=n.nextElementSibling)n.hidden=true;
      document.querySelectorAll<HTMLElement>('[data-heading]').forEach(a=>{if(a.dataset.heading===heading.id)a.hidden=true});
    }
  }
  if(title===explore){
    for(const p of body.querySelectorAll('p'))if(/^(展示建议|工具核查)/.test(p.textContent||''))p.hidden=true;
  }
}
