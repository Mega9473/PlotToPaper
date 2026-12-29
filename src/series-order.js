let nextOrderPanel = 0;

export function mountSeriesOrder(list,{onMove}) {
  const doc = list.ownerDocument, view = doc.defaultView;
  const rowSelector = ".series-row[data-id]";
  const rows = () => Array.from(list.children).filter(el=>el.matches(rowSelector));
  const gripFor = row => row?.querySelector(".series-order-grip");
  const nameFor = row => row.querySelector(".row-name")?.textContent.trim() || "系列";
  list.classList.add("series-order-list");

  const panel = doc.createElement("div");
  panel.className = "series-order-menu";
  panel.id = "series-order-menu-" + ++nextOrderPanel;
  panel.setAttribute("role","dialog");
  panel.hidden = true;
  panel.innerHTML = '<button type="button" data-step="-1">↑ 上に移動</button><button type="button" data-step="1">↓ 下に移動</button>';
  const message = doc.createElement("span");
  message.className = "visually-hidden";
  message.setAttribute("role","status");
  const ghost = doc.createElement("span");
  ghost.className = "series-order-ghost";
  ghost.setAttribute("aria-hidden","true");
  ghost.hidden = true;
  doc.body.append(panel,message,ghost);

  let menuGrip = null, drag = null, marker = null, frame = 0, ignoreClick = null;

  function closePanel(restoreFocus = false) {
    if (!menuGrip) return;
    const grip = menuGrip;
    menuGrip = null;
    grip.setAttribute("aria-expanded","false");
    panel.hidden = true;
    if (restoreFocus && grip.isConnected) grip.focus({preventScroll:true});
  }

  function showPanel(grip) {
    if (menuGrip === grip) { closePanel(true); return; }
    closePanel();
    const ordered = rows(), row = grip.closest(rowSelector), i = ordered.indexOf(row);
    if (ordered.length < 2 || i < 0) return;
    menuGrip = grip;
    grip.setAttribute("aria-controls",panel.id);
    grip.setAttribute("aria-expanded","true");
    panel.setAttribute("aria-label",nameFor(row)+"の並べ替え");
    panel.firstElementChild.disabled = i === 0;
    panel.lastElementChild.disabled = i === ordered.length-1;
    panel.hidden = false;
    const r = grip.getBoundingClientRect(), p = panel.getBoundingClientRect();
    panel.style.left = Math.max(6,Math.min(r.left,doc.documentElement.clientWidth-p.width-6))+"px";
    panel.style.top = (r.bottom+p.height+6 <= view.innerHeight ? r.bottom+3 : Math.max(6,r.top-p.height-3))+"px";
    panel.querySelector("button:enabled").focus({preventScroll:true});
  }

  function move(row,beforeId,keyboard) {
    const ordered = rows(), index = ordered.indexOf(row), id = row.dataset.id;
    if (index < 0 || (ordered[index+1]?.dataset.id ?? null) === beforeId) return;
    onMove(id,beforeId);
    const updated = rows(), moved = updated.find(el=>el.dataset.id === id);
    if (!moved) return;
    message.textContent = nameFor(moved)+"、"+updated.length+"件中"+(updated.indexOf(moved)+1)+"番目";
    if (keyboard) {
      const grip = gripFor(moved);
      grip?.focus({preventScroll:true});
      grip?.scrollIntoView({block:"nearest",inline:"nearest"});
    }
  }

  function nudge(row,step) {
    const ordered = rows(), i = ordered.indexOf(row);
    if (i < 0) return;
    const to = Math.min(ordered.length-1,Math.max(0,i+step));
    if (to !== i) move(row,ordered.filter(el=>el!==row)[to]?.dataset.id ?? null,true);
  }

  function clearMarker() {
    if (marker) { marker.classList.remove("order-before","order-after"); marker = null; }
  }

  function finishDrag() {
    if (!drag) return;
    const {source,row,id,active} = drag;
    drag = null;
    if (frame) view.cancelAnimationFrame(frame);
    frame = 0;
    clearMarker();
    row.classList.remove("order-source");
    ghost.hidden = true;
    if (active) ignoreClick = source;
    if (source.hasPointerCapture(id)) source.releasePointerCapture(id);
  }

  function destination() {
    const {x,y,row} = drag, box = list.getBoundingClientRect();
    if (!list.contains(row) || x < box.left-12 || x > box.right+12 || y < box.top-18 || y > box.bottom+18) return;
    const others = rows().filter(el=>el !== row);
    const before = others.find(el=>{
      const r = el.getBoundingClientRect();
      return y < r.top+r.height/2;
    });
    return {beforeId:before?.dataset.id ?? null, target:before ?? others.at(-1), edge:before ? "order-before" : "order-after"};
  }

  function paintDrag() {
    if (!drag?.active) return;
    const drop = destination();
    clearMarker();
    if (drop?.target) { marker = drop.target; marker.classList.add(drop.edge); }
    ghost.style.left = Math.max(4,Math.min(drag.x+14,doc.documentElement.clientWidth-ghost.offsetWidth-4))+"px";
    ghost.style.top = Math.max(4,Math.min(drag.y-ghost.offsetHeight-12,view.innerHeight-ghost.offsetHeight-4))+"px";
  }

  function autoscroll() {
    frame = 0;
    if (!drag?.active) return;
    if (!list.contains(drag.row)) { finishDrag(); return; }
    for (const scroller of drag.scrollers) {
      const root = scroller === doc.scrollingElement;
      const box = root ? {top:0,bottom:view.innerHeight,left:0,right:doc.documentElement.clientWidth} : scroller.getBoundingClientRect();
      if (drag.x < box.left-12 || drag.x > box.right+12) continue;
      const top = Math.max(0,box.top), bottom = Math.min(view.innerHeight,box.bottom);
      const edge = Math.min(30,(bottom-top)/3);
      if (edge <= 0) continue;
      const distance = drag.y < top+edge ? drag.y-top-edge : Math.max(0,drag.y-bottom+edge);
      const speed = Math.sign(distance)*Math.ceil(Math.min(1,Math.abs(distance)/edge)*11);
      if (!speed) continue;
      const previous = scroller.scrollTop;
      scroller.scrollTop += speed;
      if (scroller.scrollTop !== previous) { paintDrag(); frame = view.requestAnimationFrame(autoscroll); break; }
    }
  }

  list.addEventListener("pointerdown",e=>{
    if (!e.isPrimary || e.button !== 0 || drag) return;
    ignoreClick = null;
    // Keep touch scrolling on the row. The grip always starts a drag.
    const source = e.target.closest(".series-order-grip") ||
      (e.pointerType === "mouse" && e.target.closest(".row-name,.row-expression"));
    if (!source || source.disabled || rows().length < 2) return;
    const scrollers = [];
    for (let el=list; el; el=el.parentElement) {
      if (el.scrollHeight > el.clientHeight && (el === doc.scrollingElement || /auto|scroll/.test(view.getComputedStyle(el).overflowY))) scrollers.push(el);
    }
    drag = {id:e.pointerId,row:source.closest(rowSelector),source,fromX:e.clientX,fromY:e.clientY,x:e.clientX,y:e.clientY,active:false,scrollers};
    source.setPointerCapture(e.pointerId);
  });
  list.addEventListener("pointermove",e=>{
    if (!drag || drag.id !== e.pointerId) return;
    drag.x = e.clientX; drag.y = e.clientY;
    if (!drag.active) {
      if (Math.hypot(drag.x-drag.fromX,drag.y-drag.fromY) < 5) return;
      closePanel();
      drag.active = true;
      drag.row.classList.add("order-source");
      ghost.textContent = nameFor(drag.row);
      ghost.hidden = false;
    }
    paintDrag();
    if (!frame) frame = view.requestAnimationFrame(autoscroll);
  });
  list.addEventListener("pointerup",e=>{
    if (!drag || drag.id !== e.pointerId) return;
    drag.x = e.clientX; drag.y = e.clientY;
    const row = drag.row, drop = drag.active && destination();
    finishDrag();
    if (drop) move(row,drop.beforeId,false);
  });
  for (const type of ["pointercancel","lostpointercapture"]) doc.addEventListener(type,e=>{
    if (e.pointerId === drag?.id) finishDrag();
  },true);
  list.addEventListener("click",e=>{
    if (e.detail && ignoreClick?.contains(e.target)) {
      ignoreClick = null;
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    const grip = e.target.closest(".series-order-grip");
    if (grip) showPanel(grip);
  },true);
  list.addEventListener("keydown",e=>{
    const grip = e.target.closest(".series-order-grip");
    if (!grip || e.ctrlKey || e.altKey || e.metaKey || drag?.active) return;
    const distance = {ArrowUp:-1,ArrowDown:1,Home:-Infinity,End:Infinity}[e.key];
    if (distance === undefined) return;
    e.preventDefault(); e.stopPropagation();
    nudge(grip.closest(rowSelector),distance);
  });
  panel.addEventListener("click",e=>{
    const button = e.target.closest("[data-step]");
    if (!button || !menuGrip) return;
    const row = menuGrip.closest(rowSelector);
    closePanel(true);
    nudge(row,Number(button.dataset.step));
  });
  doc.addEventListener("keydown",e=>{
    if (e.key !== "Escape" || (!drag && !menuGrip)) return;
    e.preventDefault(); e.stopPropagation(); finishDrag(); closePanel(true);
  },true);
  doc.addEventListener("pointerdown",e=>{
    if (menuGrip && !menuGrip.contains(e.target) && !panel.contains(e.target)) closePanel();
  },true);
  doc.addEventListener("focusin",e=>{
    if (menuGrip && !panel.contains(e.target) && e.target !== menuGrip) closePanel();
  });
  view.addEventListener("scroll",()=>{if (menuGrip) closePanel(true); if (drag?.active) paintDrag();},true);
  view.addEventListener("resize",()=>{closePanel(true);finishDrag();});
  view.addEventListener("blur",()=>{closePanel();finishDrag();});
}
