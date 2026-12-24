import { elem, get, toast } from './personal';
import { openDialog } from './desk-shell';

function callouts(body:HTMLElement) {
  const labels:Record<string,string>={tip:'提示',note:'笔记',info:'信息',warning:'注意',caution:'注意',danger:'警告',example:'示例',quote:'引用'};
  for(const bq of body.querySelectorAll('blockquote')){
    const node=bq.querySelector('p')?.firstChild;
    if(!node||node.nodeType!==Node.TEXT_NODE)continue;
    const m=node.textContent?.match(/^\s*\[!(\w+)\][+-]?[ \t]*(.*)/);
    if(!m)continue;
    const type=m[1].toLowerCase();
    const title=elem('strong',m[2].trim()||labels[type]||type);
    title.className='callout-title';
    bq.classList.add('callout','callout-'+type);
    node.textContent=node.textContent!.slice(m[0].length);
    bq.prepend(title);
  }
}

function previews(body:HTMLElement,signal:AbortSignal) {
  const pop=get('wiki-popover')!;
  const data:Record<string,{title:string;excerpt?:string;domain:string}>=JSON.parse(get('previews-data')?.textContent||'{}');
  let timer:number;
  const hide=()=>{clearTimeout(timer);pop.hidden=true;};
  function show(a:HTMLAnchorElement){
    if (!a.isConnected || document.querySelector('dialog[open]'))return;
    let id='';
    try {id=decodeURIComponent(a.pathname.split('/notes/')[1]).replace(/\/$/,'');}catch{return;}
    const rec=data[id];
    if (!rec)return;
    pop.replaceChildren(elem('strong',rec.title),elem('small',rec.domain));
    if(rec.excerpt)pop.append(elem('p',rec.excerpt));
    pop.hidden=false;
    const r=a.getBoundingClientRect();
    pop.style.left=Math.max(10,Math.min(r.left,innerWidth-pop.offsetWidth-16))+'px';
    pop.style.top=Math.max(8,r.bottom+pop.offsetHeight+12>innerHeight?r.top-pop.offsetHeight-8:r.bottom+8)+'px';
  }
  const delayHide=()=>{clearTimeout(timer);timer=window.setTimeout(hide,145);};
  for(const a of body.querySelectorAll<HTMLAnchorElement>('a[href*="/notes/"]')){
    const start=()=>{hide();timer=window.setTimeout(()=>show(a),340);};
    a.onmouseenter=()=>{if(matchMedia('(hover:hover)').matches)start();};
    a.onfocus=()=>{if(a.matches(':focus-visible'))start();};
    a.onmouseleave=a.onblur=delayHide;
  }
  pop.onmouseenter=()=>clearTimeout(timer);
  pop.onmouseleave=delayHide;
  document.addEventListener('keydown',e=>{if(e.key==='Escape')hide();},{signal});
  window.addEventListener('scroll',hide,{passive:true,signal});
  signal.addEventListener('abort',hide);
}

function enableGallery(body:HTMLElement){
  const dialog=get<HTMLDialogElement>('figure-viewer')!;
  const stage=get('figure-stage')!;
  function zoom(source:HTMLElement){
    const figure=source.cloneNode(true) as HTMLElement;
    figure.removeAttribute('tabindex');
    figure.removeAttribute('role');
    figure.removeAttribute('title');
    stage.replaceChildren(figure);
    openDialog('figure-viewer');
    let scale=1;
    const art=figure.querySelector('svg') as SVGSVGElement|null;
    const ratio=art?.viewBox.baseVal.width && art.viewBox.baseVal.height?
      art.viewBox.baseVal.width/art.viewBox.baseVal.height:
      source.clientWidth/Math.max(1,source.clientHeight);
    const fit=Math.min(stage.clientWidth-24,(stage.clientHeight-28)*ratio);
    const resize=(next:number)=>{
      const x=(stage.scrollLeft+stage.clientWidth/2)/Math.max(1,stage.scrollWidth);
      const y=(stage.scrollTop+stage.clientHeight/2)/Math.max(1,stage.scrollHeight);
      scale=Math.min(6,Math.max(.5,next));
      figure.style.width=Math.round(fit*scale)+'px';
      stage.scrollLeft=x*stage.scrollWidth-stage.clientWidth/2;
      stage.scrollTop=y*stage.scrollHeight-stage.clientHeight/2;
      get<HTMLButtonElement>('zoom-down')!.disabled=scale<=.5;
      get<HTMLButtonElement>('zoom-up')!.disabled=scale>=6;
      get('zoom-fit')!.textContent=scale===1?'适应窗口':'还原大小';
    };
    resize(1);
    get('zoom-down')!.onclick=()=>resize(scale/1.4);
    get('zoom-up')!.onclick=()=>resize(scale*1.4);
    get('zoom-fit')!.onclick=()=>resize(1);
    stage.onclick=()=>resize(scale===1?2:1);
    dialog.onclose=()=>stage.replaceChildren();
  }
  function enable(node:HTMLElement){
    if(node.closest('a'))return;
    node.tabIndex=0;
    node.setAttribute('role','button');
    node.setAttribute('aria-label',('放大查看 '+(node.getAttribute('alt')||'图示')).trim());
    node.title='放大查看';
    node.onclick=()=>zoom(node);
    node.onkeydown=e=>{
      if(e.key==='Enter'||e.key===' '){e.preventDefault();zoom(node);}
    };
  }
  for(const img of body.querySelectorAll<HTMLImageElement>('img:not(.company-mark)')) enable(img);
  return enable;
}

async function typeset(body:HTMLElement,signal:AbortSignal){
  if(!/\\\(|\\\[|\$\$/.test(body.textContent||'')) return;
  try{
    const {default:math}=await import('katex/contrib/auto-render');
    if(signal.aborted)return;
    const delimiters=[
      {left:'$$',right:'$$',display:true},
      {left:'\\[',right:'\\]',display:true},
      {left:'\\(',right:'\\)',display:false},
    ];
    // Only enable single dollars on maths pages. Prices elsewhere must remain literal.
    if(body.dataset.noteTitle?.includes('考研数学'))delimiters.push({left:'$',right:'$',display:false});
    math(body,{delimiters,throwOnError:false});
  }catch{/* The original expression stays selectable if the renderer fails to load. */}
}

// Some old flowcharts contain unquoted inch marks or parentheses in labels.
// Only retry a failed render, keeping the original code intact for fallback.
function legacyDiagram(source:string) {
  if(!/^\s*(?:graph|flowchart)\s+/i.test(source))return source;
  let group=0;
  return source
    .replace(/^(\s*)subform\s+/gm,'$1subgraph ')
    .replace(/^(\s*)subgraph\s+([^\n[\]]*[()][^\n[\]]*)$/gm,(_,space,label)=>
      space+'subgraph wyGroup'+(++group)+'["'+label.trim().replaceAll('"','#quot;')+'"]')
    .replace(/\[([^\[\]\n]+)\]/g,(raw,label:string)=>{
      if(label.startsWith('"') || !/[()"]/.test(label))return raw;
      return '["'+label.replaceAll('"','#quot;')+'"]';
    });
}

function setupFigures(body:HTMLElement,signal:AbortSignal) {
  const enable=enableGallery(body);
  const blocks=[...body.querySelectorAll<HTMLElement>('pre[data-language="mermaid"]')].map((pre)=>{
    const fig=elem('div');
    fig.className='diagram-slot';
    fig.dataset.anchorText=pre.dataset.anchorText;
    pre.replaceWith(fig);
    fig.classList.add('diagram-loading');
    fig.append(pre);
    return {fig,pre,src:pre.textContent??''};
  });
  if(!blocks.length)return;
  let seq=0;
  const render=async()=>{
    const run=++seq;
    const stale=()=>run!==seq||signal.aborted;
    try{
      const {default:mermaid}=await import('mermaid');
      if(stale())return;
      const night=document.documentElement.dataset.theme==='night';
      const tokens=getComputedStyle(body);
      const color=(key:string)=>tokens.getPropertyValue('--'+key).trim();
      mermaid.initialize({
        theme:'base',startOnLoad:false,securityLevel:'strict',suppressErrorRendering:true,
        fontFamily:tokens.fontFamily,
        themeVariables:{
          darkMode:night,background:color('surface'),primaryColor:color('brand-soft'),
          primaryTextColor:color('ink'),primaryBorderColor:color('brand-line'),
          secondaryColor:color('surface-2'),secondaryTextColor:color('ink'),
          tertiaryColor:color('surface'),lineColor:color('ink-3'),textColor:color('ink'),
          clusterBkg:color('surface-2'),clusterBorder:color('line-strong'),edgeLabelBackground:color('surface'),
        },
        flowchart:{nodeSpacing:28,rankSpacing:38,padding:12,diagramPadding:10}
      });
      for(const [i,{src,fig,pre}] of blocks.entries()){
        if(stale())break;
        try{
          const id='mmd-'+Date.now()+'-'+i;
          const res=await mermaid.render(id,src).catch(error=>{
            const fixed=legacyDiagram(src);
            if(fixed===src||stale())throw error;
            return mermaid.render(id+'-retry',fixed);
          });
          if(stale())break;
          const art=elem('div');
          art.className='mermaid-figure';
          art.innerHTML=res.svg;
          enable(art);
          fig.replaceChildren(art);
        } catch{
          if(stale())break;
          const details=elem('details');
          details.append(elem('summary','图示暂时无法显示，查看原文'),pre);
          fig.replaceChildren(details);
        }finally{
          if(!stale())fig.classList.remove('diagram-loading');
        }
      }
    }catch{
      if(!stale())for(const {fig} of blocks)fig.classList.remove('diagram-loading');
    }
  };
  document.addEventListener('kb-theme-change',render,{signal});
  void render();
}

export function setupContent(body:HTMLElement,signal:AbortSignal){
  // Preserve stable anchors across math rendering, code controls and diagram theme changes.
  for (const block of body.children) {
    block.setAttribute('data-anchor-text',(block.textContent??'').trim().replace(/\s+/g,' ').slice(0,72));
  }
  callouts(body);
  previews(body,signal);
  for (const node of body.querySelectorAll<HTMLElement>('table,pre:not([data-language="mermaid"])')){
    const wrapper=elem('div');
    wrapper.dataset.anchorText=node.dataset.anchorText;
    const table=node.tagName==='TABLE';
    wrapper.className=table?'table-frame':'code-frame';
    node.replaceWith(wrapper);
    wrapper.append(node);
    if(!table){
      const btn=elem('button','复制');
      btn.setAttribute('aria-label','复制代码');
      btn.onclick=async()=>{
        try {
          await navigator.clipboard.writeText(node.textContent||'');
          btn.textContent='已复制';
          setTimeout(()=>btn.textContent='复制',1600);
        }catch{toast('浏览器未能复制，请选中代码手动复制');}
      };
      wrapper.append(btn);
    }
  }
  setupFigures(body,signal);
  void typeset(body,signal);
}
