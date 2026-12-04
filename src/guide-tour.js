const guideSteps = [
  {targets:["#new-chart"], title:"新しい図", copy:"グラフの種類を選んで、数式や手入力、CSVから作図"},
  {targets:["#open-csv"], title:"CSVを読み込む", copy:"ファイルを選び、横軸と縦軸に使う列を指定"},
  {targets:["#new-series",".mobile-series-toggle"], title:"系列を重ねる", copy:"別の数式や測定データを同じ図に追加",
    fallback:"「表示」を開き、「系列を追加」で別のデータを重ねる"},
  {targets:["#edit-target"], title:"軸や線を編集", copy:"図の軸や線をクリックすると、対応する設定がここに開く"},
  {targets:["#export"], showDisabled:true, title:"図を出力", copy:"作図後にSVG・EMF・PNGなどの形式を選んで保存"},
  {targets:["#help","#file-open"], title:"使い方", copy:"操作を確認したいときは、ここから手引きを開く",
    fallback:"「ファイル」の「使い方」から手引きを開く"}
];

export function mountGuideTour() {
  const dialog = document.createElement("dialog");
  dialog.className = "guide-tour";
  dialog.setAttribute("aria-label","操作ガイド");
  dialog.innerHTML = `<div class="guide-tour-ring" aria-hidden="true"></div>
    <span class="guide-tour-pointer" aria-hidden="true" hidden></span>
    <div class="guide-tour-card">
      <div aria-live="polite" aria-atomic="true"><div class="guide-tour-step"></div>
        <h2 class="guide-tour-title"></h2><p class="guide-tour-copy"></p></div>
      <div class="guide-tour-actions">
        <button type="button" data-tour-skip>スキップ</button>
        <button type="button" data-tour-prev>戻る</button>
        <button type="button" data-tour-next autofocus>次へ</button>
      </div>
    </div>`;
  document.body.append(dialog);

  const card = dialog.querySelector(".guide-tour-card");
  const ring = dialog.querySelector(".guide-tour-ring");
  const pointer = dialog.querySelector(".guide-tour-pointer");
  const stepLabel = dialog.querySelector(".guide-tour-step");
  const heading = dialog.querySelector(".guide-tour-title");
  const copy = dialog.querySelector(".guide-tour-copy");
  const previous = dialog.querySelector("[data-tour-prev]");
  const next = dialog.querySelector("[data-tour-next]");
  const skip = dialog.querySelector("[data-tour-skip]");
  const scrollPositions = new Map();
  const visible = el => el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
  const available = el => visible(el) && !el.matches(":disabled,[aria-disabled=true]");
  const findTarget = step => step.targets.map(selector=>document.querySelector(selector)).find(step.showDisabled ? visible : available);
  let steps = [], index = 0, frame = 0, activeTarget = null, returnTo = null;
  const observer = new ResizeObserver(schedule);

  function viewport() {
    const view = window.visualViewport;
    const left = view?.offsetLeft ?? 0, top = view?.offsetTop ?? 0;
    return {left,top,right:left+(view?.width ?? document.documentElement.clientWidth),
      bottom:top+(view?.height ?? document.documentElement.clientHeight)};
  }

  function reveal(target) {
    const r = target.getBoundingClientRect(), v = viewport();
    let clipped = r.top < v.top || r.bottom > v.bottom || r.left < v.left || r.right > v.right;
    for (let node=target.parentElement; node; node=node.parentElement) {
      if (node.scrollHeight <= node.clientHeight && node.scrollWidth <= node.clientWidth) continue;
      if (!scrollPositions.has(node)) scrollPositions.set(node,[node.scrollLeft,node.scrollTop]);
      const style = getComputedStyle(node), bounds = node.getBoundingClientRect();
      if (node !== document.scrollingElement && /(auto|scroll|clip|hidden)/.test(style.overflowY)
          && (r.top < bounds.top || r.bottom > bounds.bottom)) clipped = true;
    }
    if (clipped) target.scrollIntoView({block:"center",inline:"nearest",behavior:"instant"});
  }

  function layout() {
    if (!dialog.open) return;
    const step = steps[index], target = findTarget(step);
    if (!target) {
      steps = steps.filter(findTarget);
      if (steps.length) showStep(Math.min(index,steps.length-1));
      else finish();
      return;
    }
    if (target !== activeTarget) {
      if (activeTarget) observer.unobserve(activeTarget);
      activeTarget = target;
      observer.observe(target);
    }
    reveal(target);
    const text = target.matches(step.targets[0]) ? step.copy : step.fallback ?? step.copy;
    if (copy.textContent !== text) copy.textContent = text;
    dialog.dataset.tourTarget = target.id || step.targets.find(selector=>target.matches(selector));
    const v = viewport(), root = dialog.getBoundingClientRect(), r = target.getBoundingClientRect();
    const edge = 8, pad = 4, gap = 11;
    const clamp = (n,low,high) => Math.max(low,Math.min(n,high));
    const left = clamp(r.left-pad,v.left+2,v.right-3), right = clamp(r.right+pad,left+1,v.right-2);
    const top = clamp(r.top-pad,v.top+2,v.bottom-3), bottom = clamp(r.bottom+pad,top+1,v.bottom-2);
    Object.assign(ring.style,{left:left-root.left+"px",top:top-root.top+"px",width:right-left+"px",height:bottom-top+"px"});
    card.style.maxWidth = Math.max(1,v.right-v.left-2*edge)+"px";
    card.style.maxHeight = Math.max(1,v.bottom-v.top-2*edge)+"px";
    const box = card.getBoundingClientRect();
    const below = v.bottom-edge-bottom, above = top-v.top-edge;
    let x = clamp((left+right-box.width)/2,v.left+edge,v.right-edge-box.width);
    let y = below >= box.height+gap || below >= above ? bottom+gap : top-gap-box.height;
    if (Math.max(above,below) < box.height+gap) {
      if (v.right-edge-right >= box.width+gap) { x=right+gap; y=(top+bottom-box.height)/2; }
      else if (left-v.left-edge >= box.width+gap) { x=left-gap-box.width; y=(top+bottom-box.height)/2; }
    }
    y = clamp(y,v.top+edge,v.bottom-edge-box.height);
    card.style.left = x-root.left+"px";
    card.style.top = y-root.top+"px";
    const side = y >= bottom+8 ? "top" : y+box.height <= top-8 ? "bottom"
      : x >= right+8 ? "left" : x+box.width <= left-8 ? "right" : "";
    const vertical = side === "top" || side === "bottom";
    const lo = vertical ? Math.max(x+17,left) : Math.max(y+17,top);
    const hi = vertical ? Math.min(x+box.width-17,right) : Math.min(y+box.height-17,bottom);
    pointer.hidden = !side || lo > hi;
    if (!pointer.hidden) {
      pointer.dataset.side = side;
      pointer.style.left = (vertical ? (lo+hi)/2 : side === "left" ? x : x+box.width)-root.left+"px";
      pointer.style.top = (vertical ? side === "top" ? y : y+box.height : (lo+hi)/2)-root.top+"px";
    }
  }

  function schedule() {
    if (!dialog.open || frame) return;
    frame = requestAnimationFrame(()=>{frame=0;layout();});
  }

  function showStep(position) {
    index = position;
    stepLabel.textContent = "操作ガイド　"+(index+1)+" / "+steps.length;
    heading.textContent = steps[index].title;
    previous.disabled = index === 0;
    next.textContent = index === steps.length-1 ? "完了" : "次へ";
    if (previous.disabled && document.activeElement === previous) next.focus({preventScroll:true});
    layout();
  }

  function finish() {
    if (!dialog.open) return;
    observer.disconnect();
    cancelAnimationFrame(frame); frame = 0;
    window.removeEventListener("scroll",schedule,true);
    window.removeEventListener("resize",schedule);
    window.visualViewport?.removeEventListener("resize",schedule);
    window.visualViewport?.removeEventListener("scroll",schedule);
    dialog.close();
    for (const [node,[left,top]] of scrollPositions) {
      if (node.isConnected) node.scrollTo({left,top,behavior:"instant"});
    }
    scrollPositions.clear();
    const focusTarget = [returnTo,document.getElementById("help"),document.getElementById("new-chart")].find(available);
    focusTarget?.focus({preventScroll:true});
    returnTo = null; activeTarget = null;
  }

  previous.addEventListener("click",()=>showStep(index-1));
  next.addEventListener("click",()=>index === steps.length-1 ? finish() : showStep(index+1));
  skip.addEventListener("click",finish);
  dialog.addEventListener("cancel",e=>{e.preventDefault();finish();});
  dialog.addEventListener("keydown",e=>{
    e.stopPropagation();
    if (e.key === "Escape") { e.preventDefault();finish();return; }
    if (e.key !== "Tab") return;
    if (e.shiftKey && document.activeElement === skip) { e.preventDefault();next.focus(); }
    if (!e.shiftKey && document.activeElement === next) { e.preventDefault();skip.focus(); }
  });

  return {
    start(origin=document.activeElement) {
      if (dialog.open) return;
      steps = guideSteps.filter(findTarget);
      if (!steps.length) return;
      returnTo = origin instanceof HTMLElement && origin !== document.body && available(origin) ? origin :
        [document.getElementById("help"),document.getElementById("new-chart")].find(available);
      scrollPositions.set(document.scrollingElement,[window.scrollX,window.scrollY]);
      dialog.showModal();
      observer.observe(card);
      window.addEventListener("scroll",schedule,true);
      window.addEventListener("resize",schedule);
      window.visualViewport?.addEventListener("resize",schedule);
      window.visualViewport?.addEventListener("scroll",schedule);
      showStep(0);
      next.focus({preventScroll:true});
    }
  };
}
