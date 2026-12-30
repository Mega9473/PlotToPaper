// PowerPoint's widescreen and standard pages, in millimetres.
// The page, figure position and handles are preview state, outside the exported SVG.
const pages = {wide:{width:338.67,height:190.5}, standard:{width:254,height:190.5}};
const clamp = (n,min,max)=>Math.max(min,Math.min(max,n));
const mm = n=>Number(n.toFixed(2));
const centered = (n,space)=>clamp(n,-Math.max(0,space)/2,Math.max(0,space)/2);

// One SVG unit is one PowerPoint point. The whole reference scales with the
// slide, independently of the browser's text size and the chart's font settings.
function slideReference(p,mode) {
  if(mode==="blank")return "";
  const w=Math.round(p.width*72/25.4),h=Math.round(p.height*72/25.4);
  const heading=mode!=="type";
  const sizes=[[24,"見出し"],[20,"本文"],[18,"注釈"]];
  const positions=[w-310,w-156,w-32];
  const examples=sizes.map(([pt,label],i)=>{
    const x=heading?positions[i]:w*(i+.5)/3;
    return `<text x="${x}" y="33" text-anchor="${heading?"end":"middle"}" font-size="${pt}" font-weight="${i===0?700:400}">${label} ${pt} pt</text>`;
  }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" fill="#202124" aria-hidden="true">
    ${heading?`<rect width="${w}" height="49" fill="#f7f7f7"/>
      <rect y="49" width="${w}" height="5" fill="#903"/>
      <text x="31" y="35" font-size="28" font-weight="700">実験結果</text>`:""}
    ${mode==="heading"?"":examples}
  </svg>`;
}

export function mountSlidePreview({getTab,canResize,onViewChange,resize,finish}) {
  const $=id=>document.getElementById(id);
  const art=$("artboard"),page=$("preview-page"),figure=$("sheet"),frame=$("slide-frame");
  const move=$("slide-move"),grip=$("slide-grip"),select=$("slide-size");
  const reference=$("slide-reference"),referenceMode=$("slide-reference-mode");
  const coverage=$("slide-coverage"),home=$("slide-center");
  const state=()=>getTab().slide;
  const active=()=>state().enabled;
  let geometry,drag,raf=0,moved=false;

  function toggle(enabled,automatic=false) {
    state().automatic=automatic;
    if(enabled===active())return;
    stop(false);
    state().enabled=enabled;
    onViewChange(enabled);
  }
  $("view-figure").onclick=()=>toggle(false);
  $("view-slide").onclick=()=>toggle(true);
  function updateReference() {
    const s=state(),key=s.size+"-"+s.reference;
    referenceMode.value=s.reference;
    if(reference.dataset.layout===key)return;
    reference.dataset.layout=key;
    reference.innerHTML=slideReference(pages[s.size],s.reference);
  }
  referenceMode.onchange=()=>{
    state().reference=referenceMode.value;
    updateReference();
  };
  select.onchange=()=>{
    stop(false);
    Object.assign(state(),{size:select.value,x:0,y:0});
    onViewChange(false);
  };
  home.onclick=()=>{
    const s=state();
    s.x=s.y=0;
    if(geometry.overflow&&canResize()){
      const {w,h,p}=geometry;
      const fit=Math.min(p.width/w,p.height/h);
      resize(Math.max(45,mm(w*fit)),Math.max(40,mm(h*fit)));
      finish(true);
    }
    position();
  };

  function layout(settings,availableWidth,availableHeight,zoom) {
    const s=state(),w=settings.widthMm,h=settings.heightMm;
    const p=s.enabled?pages[s.size]:{width:w,height:h};
    const scale=Math.max(0,Math.min(availableWidth/p.width,availableHeight/p.height))*zoom;
    geometry={w,h,p,scale,overflow:w>p.width+.001||h>p.height+.001};
    art.closest(".preview").classList.toggle("slide-mode",s.enabled);
    art.setAttribute("aria-label",s.enabled?"PowerPointスライドのプレビュー":"図のプレビュー");
    $("view-figure").setAttribute("aria-pressed",String(!s.enabled));
    $("view-slide").setAttribute("aria-pressed",String(s.enabled));
    frame.hidden=reference.hidden=$("slide-tools").hidden=!s.enabled;
    page.style.width=p.width*scale+"px";
    page.style.height=p.height*scale+"px";
    figure.style.width=w*scale+"px";
    figure.style.height=h*scale+"px";
    if(!s.enabled)return;
    updateReference();
    select.value=s.size;
    select.title=p.width+" × "+p.height+" mm";
    grip.hidden=!canResize()||geometry.overflow;
    grip.setAttribute("aria-valuemin",String(mm(Math.max(45,40*w/h))));
    grip.setAttribute("aria-valuemax",String(mm(Math.min(300,p.width,p.height*w/h))));
    grip.setAttribute("aria-valuenow",String(mm(w)));
    grip.setAttribute("aria-valuetext",mm(w)+" × "+mm(h)+" mm");
    const percent=n=>Number((100*n).toFixed(1))+"%";
    coverage.textContent=(geometry.overflow?"はみ出し　":"")+"幅 "+percent(w/p.width)+"　高さ "+percent(h/p.height);
    coverage.title="スライド "+select.title+" に対する図の比率";
    coverage.classList.toggle("over-page",geometry.overflow);
    home.textContent=geometry.overflow?"枠内に収める":"中央に戻す";
    position();
  }

  function position() {
    const {w,h,p,scale,overflow}=geometry,s=state();
    const x=centered(s.x,p.width-w),y=centered(s.y,p.height-h);
    const left=(p.width-w)/2+x,top=(p.height-h)/2+y;
    Object.assign(geometry,{x,y,left,top});
    page.style.setProperty("--figure-left",left*scale+"px");
    page.style.setProperty("--figure-top",top*scale+"px");
    frame.style.width=w*scale+"px";
    frame.style.height=h*scale+"px";
    home.disabled=overflow?!canResize():!x&&!y;
    move.setAttribute("aria-label","図の位置　左から "+mm(left)+" mm　上から "+mm(top)+" mm");
  }

  // The corner keeps the current aspect ratio. Independent width and height
  // remain available through the regular figure inspector.
  function resizeBy(factor,w,h) {
    const p=geometry.p,low=Math.max(45/w,40/h);
    const high=Math.min(300/w,300/h,p.width/w,p.height/h);
    if(low>high)return;
    const k=clamp(factor,low,high);
    resize(mm(w*k),mm(h*k));
  }
  function begin(e) {
    if(!active()||drag||!e.isPrimary||e.button!==0||!geometry.scale)return;
    const handle=e.currentTarget;
    if(handle===grip&&!canResize())return;
    moved=false;
    drag={...geometry,handle,id:e.pointerId,startX:e.clientX,startY:e.clientY};
    handle.setPointerCapture(e.pointerId);
    frame.classList.add("adjusting");
  }
  function update() {
    raf=0;
    if(!drag||drag.dx===undefined)return;
    const {w,h,scale,dx,dy,handle,x,y}=drag;
    if(handle===grip){
      resizeBy(1+2*(dx*w+dy*h)/(scale*(w*w+h*h)),w,h);
    }else{
      const snap=value=>Math.abs(value*scale)<4?0:value;
      const s=state();
      s.x=centered(snap(x+dx/scale),geometry.p.width-w);
      s.y=centered(snap(y+dy/scale),geometry.p.height-h);
      position();
    }
  }
  function stop(commit) {
    if(!drag)return;
    if(raf){
      cancelAnimationFrame(raf);raf=0;
      if(commit)update();
    }
    const {handle,id,x,y}=drag;
    drag=null;
    frame.classList.remove("adjusting");
    if(handle.hasPointerCapture(id))handle.releasePointerCapture(id);
    if(handle===grip)finish(commit);
    else if(!commit){Object.assign(state(),{x,y});position();}
  }
  for(const handle of [move,grip]){
    handle.addEventListener("pointerdown",begin);
    // Keep the compatibility click after a drag from selecting a data series.
    handle.addEventListener("click",e=>{
      if(handle===grip||moved)e.preventDefault();
      moved=false;
    });
    handle.addEventListener("pointermove",e=>{
      if(drag?.id!==e.pointerId)return;
      drag.dx=e.clientX-drag.startX;
      drag.dy=e.clientY-drag.startY;
      if(!moved&&Math.hypot(drag.dx,drag.dy)<(e.pointerType==="touch"?7:4))return;
      moved=true;
      if(!raf)raf=requestAnimationFrame(update);
    });
    for(const name of ["pointerup","pointercancel","lostpointercapture"]){
      handle.addEventListener(name,e=>{if(drag?.id===e.pointerId)stop(name==="pointerup");});
    }
    handle.addEventListener("keydown",e=>{
      if(e.ctrlKey||e.metaKey||e.altKey||drag)return;
      const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
      if(!delta)return;
      e.preventDefault();
      const {x,y,w,h,p}=geometry,step=e.shiftKey?5:1;
      if(handle===grip){
        resizeBy(1+step*(delta[0]-delta[1])/w,w,h);
        finish(true);
      }else{
        state().x=centered(x+step*delta[0],p.width-w);
        state().y=centered(y+step*delta[1],p.height-h);
        position();
      }
    });
  }
  document.addEventListener("keydown",e=>{if(drag&&e.key==="Escape"){e.preventDefault();stop(false);}});
  window.addEventListener("blur",()=>stop(false));

  function expanded(svg) {
    const {w,h,p,left,top}=geometry;
    return `<div class="slide-expanded" style="aspect-ratio:${p.width}/${p.height};max-width:${66*p.width/p.height}dvh">
      <div class="slide-chart" style="left:${100*left/p.width}%;top:${100*top/p.height}%;width:${100*w/p.width}%;height:${100*h/p.height}%">${svg}</div>
      <div class="slide-reference" aria-hidden="true">${slideReference(p,state().reference)}</div>
    </div>`;
  }
  return {active,layout,expanded,toggle,cancel:()=>stop(false)};
}
