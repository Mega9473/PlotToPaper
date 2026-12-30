const svgNamespace = "http://www.w3.org/2000/svg";
const axisTitles = {x:"横軸", y:"左の縦軸", y2:"右の縦軸"};
const textParts = {
  xLabel:{title:"横軸ラベル", axis:"x"},
  yLabel:{title:"左の縦軸ラベル", axis:"y"},
  y2Label:{title:"右の縦軸ラベル", axis:"y2"},
  xTicks:{title:"横軸の目盛", axis:"x"},
  yTicks:{title:"左の縦軸の目盛", axis:"y"},
  y2Ticks:{title:"右の縦軸の目盛", axis:"y2"},
  title:{title:"図タイトル"},
};
const axisTolerance = 8;

function axisTarget(axis,role="line") {
  const suffix = {line:"", label:"Label", ticks:"Ticks"}[role];
  if (!Object.hasOwn(axisTitles,axis) || suffix === undefined) return null;
  return {type:"axis",id:axis,role,key:axis + suffix};
}

function textPartTarget(part) {
  if (!Object.hasOwn(textParts,part)) return null;
  if (part === "title") return {type:"title",key:"title"};
  return axisTarget(textParts[part].axis,part.endsWith("Ticks") ? "ticks" : "label");
}

export function mountPreviewEdit({stage,sheet,getSeries,onSelect,onHover,isEnabled=()=>true}) {
  const doc = stage.ownerDocument;
  const view = doc.defaultView;
  const layer = doc.createElement("div");
  layer.className = "preview-edit-layer";
  layer.setAttribute("aria-hidden", "true");
  const hitSvg = doc.createElementNS(svgNamespace,"svg");
  hitSvg.setAttribute("focusable", "false");
  const highlight = doc.createElement("span");
  highlight.className = "preview-edit-highlight";
  highlight.hidden = true;
  const hoverHighlight = highlight.cloneNode();
  hoverHighlight.className = "preview-edit-hover";
  layer.append(hitSvg,highlight,hoverHighlight);
  let svg, frame, picked = null, touchPoint;
  let axisNodes = new Set();
  let selectedStrokes = [];
  let selectedSeries;
  let selectedText;

  function updateHits() {
    const viewBox = svg.getAttribute("viewBox");
    hitSvg.replaceChildren();
    if (!viewBox || !frame) return;
    hitSvg.setAttribute("viewBox",viewBox);
    if (svg.hasAttribute("preserveAspectRatio")) hitSvg.setAttribute("preserveAspectRatio",svg.getAttribute("preserveAspectRatio"));
    else hitSvg.removeAttribute("preserveAspectRatio");
    const defs = doc.createElementNS(svgNamespace,"defs");
    const clip = doc.createElementNS(svgNamespace,"clipPath");
    clip.id = "preview-edit-hit-clip";
    const rect = doc.createElementNS(svgNamespace,"rect");
    for (const key of ["x","y","width","height"]) rect.setAttribute(key,frame.getAttribute(key));
    clip.append(rect);
    defs.append(clip);
    const hits = doc.createElementNS(svgNamespace,"g");
    hits.setAttribute("clip-path", "url(#" + clip.id + ")");
    function addHit(series,path,width) {
      const hit = doc.createElementNS(svgNamespace,"path");
      hit.setAttribute("data-preview-hit-series",series.dataset.seriesId);
      hit.setAttribute("d",path);
      hit.setAttribute("fill","none");
      hit.setAttribute("stroke","transparent");
      hit.setAttribute("stroke-width",width);
      hit.setAttribute("stroke-linecap","round");
      hit.setAttribute("stroke-linejoin","round");
      hit.setAttribute("vector-effect","non-scaling-stroke");
      hits.append(hit);
    }
    for (const series of svg.querySelectorAll(".plot-series[data-series-id]")) {
      const paths=series.querySelectorAll(":scope > path[d][fill='none']");
      for(const source of paths)addHit(series,source.getAttribute("d"),"12");
      if(paths.length)continue;
      // Round caps make scatter points easier to tap. Group the targets in
      // one overlay path, separate from the printed marks.
      const dots=Array.from(series.querySelectorAll(":scope > circle"),
        point=>"M"+point.getAttribute("cx")+" "+point.getAttribute("cy")+"h.01").join("");
      if(dots)addHit(series,dots,"20");
    }
    hitSvg.append(defs,hits);
  }

  function refresh() {
    const next = sheet.querySelector(":scope > svg");
    const chartChanged = next !== svg;
    svg = next;
    if (!svg || !isEnabled()) {
      layer.remove();
      stage.classList.remove("has-preview-edit");
      return;
    }
    if (chartChanged || layer.parentElement !== sheet) {
      frame = svg.querySelector(".plot-frame");
      axisNodes = new Set(Array.from(svg.querySelectorAll("[data-axis-control]"),node=>node.dataset.axisControl));
      if (svg.querySelector(".plot-axes[data-axis-left]")) axisNodes.add("y");
      if (svg.querySelector(".plot-right-axis")) axisNodes.add("y2");
      const triggers = new Set();
      for (const node of svg.querySelectorAll("text[data-plot-text]")) {
        const part = node.dataset.plotText;
        if (!Object.hasOwn(textParts,part) || triggers.has(part)) continue;
        triggers.add(part);
        node.dataset.previewTextTrigger = part;
        node.setAttribute("tabindex","0");
        node.setAttribute("role","button");
        node.setAttribute("aria-label",textParts[part].title+"を編集");
      }
      updateHits();
      sheet.append(layer);
    }
    stage.classList.add("has-preview-edit");
    paintSelection();
  }

  function nearAxis(x,y,tolerance=axisTolerance) {
    if (!frame) return null;
    const bounds = frame.getBoundingClientRect();
    const withinX = x >= bounds.left - tolerance && x <= bounds.right + tolerance;
    const withinY = y >= bounds.top - tolerance && y <= bounds.bottom + tolerance;
    const distances = [["x",withinX ? Math.abs(bounds.bottom-y) : Infinity],
      ["y",withinY && axisNodes.has("y") ? Math.abs(bounds.left-x) : Infinity],
      ["y2",withinY && axisNodes.has("y2") ? Math.abs(bounds.right-x) : Infinity]];
    return distances.sort((a,b)=>a[1]-b[1]).find(([,distance])=>distance<=tolerance)?.[0] ?? null;
  }

  function textTarget(node) {
    const part = node?.closest("[data-plot-text]")?.dataset.plotText;
    return textPartTarget(part);
  }

  function pick(event) {
    const node = event.target;
    if (!svg || !isEnabled() || node.closest(".figure-placement-layer,.plot-legend") ||
      stage.matches(".preview-panning,.is-legend-dragging,[data-graph-drop]")) return null;
    if(node.closest("#slide-grip"))return null;
    const slide=node.closest("#slide-move");
    const stack = slide || node.closest("[data-preview-hit-series]") ? doc.elementsFromPoint(event.clientX,event.clientY) : [node];
    const proxy=stack.find(el=>el.hasAttribute("data-preview-hit-series"));
    if(slide&&stack.some(el=>svg.contains(el)&&el.closest(".plot-legend")))return {type:"legend"};
    let realAxis, realSeries;
    // A wide hit path helps in a dash gap, but must not cover another painted series or tick.
    for (const hit of stack) {
      if (!svg.contains(hit)) continue;
      const text = textTarget(hit);
      if (text) return text;
      realAxis ??= hit.closest("[data-axis-control]");
      realSeries ??= hit.closest(".plot-series[data-series-id]")?.dataset.seriesId;
      if (realAxis && realSeries) break;
    }
    const axis = realAxis?.dataset.axisControl ?? nearAxis(event.clientX,event.clientY,realSeries ? 2 : axisTolerance);
    if (Object.hasOwn(axisTitles,axis)) return axisTarget(axis);
    const id = realSeries ?? proxy?.dataset.previewHitSeries;
    return id !== undefined && (!getSeries || getSeries(id)) ? {type:"series",id} : null;
  }

  function highlightBounds(target) {
    if (target.type === "title" || (target.type === "axis" && target.role !== "line")) {
      const rects = Array.from(svg.querySelectorAll(`text[data-plot-text="${target.key}"]`),node=>node.getBoundingClientRect())
        .filter(rect=>rect.width && rect.height);
      if (!rects.length) return null;
      return {
        left:Math.min(...rects.map(rect=>rect.left)), top:Math.min(...rects.map(rect=>rect.top)),
        right:Math.max(...rects.map(rect=>rect.right)), bottom:Math.max(...rects.map(rect=>rect.bottom)),
      };
    }
    if (frame && target.type === "axis" && (target.id === "x" || axisNodes.has(target.id))) {
      const plot = frame.getBoundingClientRect();
      const x = target.id === "y2" ? plot.right : plot.left;
      return target.id === "x"
        ? {left:plot.left,top:plot.bottom,right:plot.right,bottom:plot.bottom}
        : {left:x,top:plot.top,right:x,bottom:plot.bottom};
    }
    return null;
  }

  function outline(box,target) {
    const bounds = target && svg && highlightBounds(target);
    box.hidden = !bounds;
    if (!bounds) return;
    const layerBounds = layer.getBoundingClientRect();
    if (!layerBounds.width || !layerBounds.height) { box.hidden = true; return; }
    const pad = target.role === "line" ? 4 : 3;
    const x = value => ((value-layerBounds.left)/layerBounds.width)*100 + "%";
    const y = value => ((value-layerBounds.top)/layerBounds.height)*100 + "%";
    box.style.inset = `calc(${y(bounds.top)} - ${pad}px) calc(100% - ${x(bounds.right)} - ${pad}px) calc(100% - ${y(bounds.bottom)} - ${pad}px) calc(${x(bounds.left)} - ${pad}px)`;
  }

  function paintSelection() {
    for (const hit of selectedStrokes) hit.removeAttribute("data-preview-series-selected");
    selectedSeries?.removeAttribute("data-preview-series-focus");
    selectedText?.removeAttribute("aria-pressed");
    selectedStrokes = [];
    selectedSeries = null;
    selectedText = null;
    if (svg && (picked?.type === "title" || (picked?.type === "axis" && picked.role !== "line"))) {
      selectedText = svg.querySelector(`[data-preview-text-trigger="${picked.key}"]`);
      selectedText?.setAttribute("aria-pressed","true");
    }
    if (svg && picked?.type === "series") {
      const id = view.CSS.escape(String(picked.id));
      selectedStrokes = hitSvg.querySelectorAll(`[data-preview-hit-series="${id}"]`);
      for (const hit of selectedStrokes) hit.setAttribute("data-preview-series-selected","");
      if (!selectedStrokes.length) {
        selectedSeries = svg.querySelector(`.plot-series[data-series-id="${id}"]`);
        selectedSeries?.setAttribute("data-preview-series-focus","");
      }
    }
    layer.toggleAttribute("data-preview-selection",Boolean(picked));
    outline(highlight,picked);
    hoverHighlight.hidden = true;
    stage.classList.remove("is-preview-edit-target");
  }

  function select(target) {
    if (target?.type === "series" && target.id != null) picked = {type:"series",id:String(target.id)};
    else if (target?.type === "axis") picked = axisTarget(target.id,target.role);
    else if (target?.type === "title") picked = textPartTarget("title");
    else picked = null;
    paintSelection();
  }

  function showHover(target) {
    onHover?.(target);
    const same = target?.type === picked?.type && target?.id === picked?.id && target?.role === picked?.role;
    const hovering = same ? null : target;
    outline(picked ? hoverHighlight : highlight,hovering);
    stage.classList.toggle("is-preview-edit-target",Boolean(hovering));
  }

  stage.addEventListener("pointerup",event=>{
    if (event.isPrimary && event.pointerType === "touch") touchPoint = {clientX:event.clientX,clientY:event.clientY};
  });
  stage.addEventListener("pointercancel",()=>{touchPoint=null;});
  stage.addEventListener("click",event=>{
    const tap = event.pointerType === "touch" || event.sourceCapabilities?.firesTouchEvents ? touchPoint : null;
    touchPoint = null;
    if (event.defaultPrevented || event.button !== 0 || !svg || !isEnabled() || event.target.closest("#slide-grip") ||
        event.target.closest(".figure-placement-layer,.plot-legend") ||
        stage.matches(".preview-panning,.is-legend-dragging,[data-graph-drop]")) return;
    // Touch compatibility clicks can snap to a neighbouring label or marker.
    const hit = tap && doc.elementFromPoint(tap.clientX,tap.clientY);
    const point = hit && stage.contains(hit) ? {...tap,target:hit} : event;
    onSelect?.(pick(point) ?? {type:"figure"});
  });
  stage.addEventListener("pointermove",event=>{
    showHover(event.pointerType !== "touch" && !event.buttons ? pick(event) : null);
  });
  stage.addEventListener("pointerleave",()=>showHover(null));
  stage.addEventListener("focusin",event=>{
    const id = event.target.dataset?.previewTextTrigger;
    if (id && event.target.matches(":focus-visible")) showHover(textPartTarget(id));
  });
  stage.addEventListener("focusout",()=>showHover(null));
  stage.addEventListener("keydown",event=>{
    const id = event.target.dataset?.previewTextTrigger;
    if (!id || !isEnabled() || !["Enter"," "].includes(event.key)) return;
    event.preventDefault();
    onSelect?.(textPartTarget(id));
  });
  new view.ResizeObserver(()=>{if (svg && isEnabled()) paintSelection();}).observe(sheet);
  const clearSelection = ()=>select(null);
  refresh();
  return {refresh,select,clearSelection,close:clearSelection};
}
