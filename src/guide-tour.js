const guideSteps = [
  {targets:["#new-chart"], title:"新しい図", copy:"グラフの種類を選ぶと、数式や表など使える入力方法が表示されます"},
  {targets:["#open-csv"], title:"CSVを読み込む", copy:"ファイルを選ぶと表が開き、横軸と縦軸に使う列を指定できます"},
  {targets:["#new-series",".mobile-series-toggle"], title:"系列を重ねる", copy:"「系列を追加」を押すと、別の数式や測定データを同じ図に重ねられます",
    fallback:"「表示」を押すと系列の一覧が開きます。「系列を追加」で別のデータを重ねられます"},
  {targets:["#edit-target"], title:"軸や線を編集", copy:"図の線を選ぶと色や太さの設定が、軸を選ぶと目盛や範囲の設定がここに開きます"},
  {targets:["#export"], showDisabled:true, title:"図を出力", copy:"図を描くとこのボタンが使えます。押すと保存形式やファイル名を選べます"},
  {targets:["#help","#file-open"], title:"使い方", copy:"ここからチュートリアルを開くと、作業中の図を残したまま別の図で練習できます",
    fallback:"「ファイル」の「使い方」からチュートリアルを開くと、別の図で操作を練習できます"}
];

function viewport() {
  const view = window.visualViewport;
  const left = view?.offsetLeft ?? 0, top = view?.offsetTop ?? 0;
  return {left,top,right:left+(view?.width ?? document.documentElement.clientWidth),
    bottom:top+(view?.height ?? document.documentElement.clientHeight)};
}

export function placeGuide(dialog,ring,card,pointer,target,keepClear) {
  const v = viewport(), root = dialog.getBoundingClientRect(), r = target.getBoundingClientRect();
  const edge = 9, pad = 6, gap = 14;
  const clamp = (n,low,high) => Math.max(low,Math.min(n,high));
  const left = clamp(r.left-pad,v.left+2,v.right-3), right = clamp(r.right+pad,left+1,v.right-2);
  const top = clamp(r.top-pad,v.top+2,v.bottom-3), bottom = clamp(r.bottom+pad,top+1,v.bottom-2);
  Object.assign(ring.style,{left:left-root.left+"px",top:top-root.top+"px",width:right-left+"px",height:bottom-top+"px"});
  card.style.maxWidth = Math.max(1,v.right-v.left-2*edge)+"px";
  card.style.maxHeight = Math.max(1,v.bottom-v.top-2*edge)+"px";
  const box = card.getBoundingClientRect();
  const below = v.bottom-edge-bottom, above = top-v.top-edge;
  let x = clamp((left+right-box.width)/2,v.left+edge,v.right-edge-box.width);
  // Leave the keypad, table and Apply action below the active field accessible.
  const preferAbove = ["plot","square","color","slide"].includes(dialog.dataset.step) && above >= box.height+gap;
  let y = !preferAbove && (below >= box.height+gap || below >= above) ? bottom+gap : top-gap-box.height;
  // Keep the graph visible by using the editor column whenever the hint fits.
  const editing = ["color","apply"].includes(dialog.dataset.step);
  const submitting = dialog.dataset.step==="draw" || editing;
  const other = keepClear?.getBoundingClientRect();
  const clearAbove = submitting && other ? Math.min(above,other.top-v.top-edge) : above;
  if (Math.max(clearAbove,below) < box.height+gap) {
    if (v.right-edge-right >= box.width+gap) { x=right+gap; y=(top+bottom-box.height)/2; }
    else if (left-v.left-edge >= box.width+gap) { x=left-gap-box.width; y=(top+bottom-box.height)/2; }
  }
  y = clamp(y,v.top+edge,v.bottom-edge-box.height);
  // On narrow screens the field and its submit button share one column.
  // Keep the editor usable after the next action lights up.
  if (other && other.width && x < other.right && x+box.width > other.left &&
      y < other.bottom+gap && y+box.height > other.top-gap) {
    const beside = x >= right || x+box.width <= left;
    const over = (beside ? other.top : Math.min(top,other.top))-gap-box.height;
    const under = (beside ? other.bottom : Math.max(bottom,other.bottom))+gap;
    if (beside && under+box.height <= v.bottom-edge) y=under;
    else if (over >= v.top+edge) y=over;
    else if (under+box.height <= v.bottom-edge) y=under;
  }
  // After selecting a curve, its inspector is itself part of the lesson.
  // Pin the hint over the heading, leaving its editable fields exposed.
  if(editing && other){
    const clearTop=other.top-gap-box.height;
    if(clearTop>=v.top+edge || other.width+box.width+3*edge > v.right-v.left){
      x=clamp((other.left+other.right-box.width)/2,v.left+edge,v.right-edge-box.width);
      y=clamp(clearTop,v.top+edge,v.bottom-edge-box.height);
    }else if(other.left-gap-box.width>=v.left+edge){
      x=other.left-gap-box.width;
      y=clamp((top+bottom-box.height)/2,v.top+edge,v.bottom-edge-box.height);
    }
  }
  card.style.left = x-root.left+"px";
  card.style.top = y-root.top+"px";
  const side = y >= bottom+8 && y <= bottom+gap+1 ? "top"
    : y+box.height <= top-8 && y+box.height >= top-gap-1 ? "bottom"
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
    placeGuide(dialog,ring,card,pointer,target);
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
