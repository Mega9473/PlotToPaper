const positions = [
  {value:"top", label:"上（枠外）"},
  {value:"bottom", label:"下（枠外）"},
  {value:"left", label:"左（枠外）"},
  {value:"right", label:"右（枠外）"},
];

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function mountFigurePlacement({stage, sheet, getSettings, change, onSelect, previewPosition, isEnabled = () => true}) {
  const doc = stage.ownerDocument;
  const view = doc.defaultView;
  function create(tag, className) {
    const node = doc.createElement(tag);
    node.className = className;
    return node;
  }

  const layer = create("div", "figure-placement-layer");
  const handle = create("button", "figure-placement-handle");
  handle.type = "button";
  handle.dataset.placementHandle = "legend";
  handle.title = "クリックで凡例を編集、ドラッグで移動";
  handle.setAttribute("aria-label", "凡例を編集");
  function setSelected(selected) {
    handle.setAttribute("aria-pressed", String(Boolean(selected)));
  }
  setSelected(false);
  const guides = create("div", "figure-placement-guides");
  guides.hidden = true;
  guides.setAttribute("aria-hidden", "true");
  const snapPreview = create("div", "figure-placement-preview");
  snapPreview.hidden = true;
  guides.append(snapPreview);
  const label = create("span", "figure-placement-target-label");
  label.hidden = true;
  const dots = positions.map(position => {
    const dot = create("span", "figure-placement-dot");
    dot.dataset.legendSnap = position.value;
    guides.append(dot);
    return dot;
  });
  guides.append(label);
  layer.append(guides, handle);

  let svg, legend, drag = null, suppressClick = false;
  let touchPoint;
  const touchPointer = view.matchMedia("(pointer: coarse)");

  function positionElement(node, x, y) {
    node.style.left = x + "px";
    node.style.top = y + "px";
  }

  function layoutHandle() {
    if (!legend || !isEnabled()) { handle.hidden = true; return; }
    const figure = sheet.getBoundingClientRect(), bounds = legend.getBoundingClientRect();
    handle.hidden = !bounds.width || !bounds.height || !figure.width || !figure.height;
    if (handle.hidden) return;
    const width = Math.min(figure.width, Math.max(34, bounds.width + 7));
    const height = Math.min(figure.height, Math.max(touchPointer.matches ? 40 : 27, bounds.height + 5));
    const left = clamp(bounds.left - (width - bounds.width) / 2, figure.left, figure.right - width);
    const top = clamp(bounds.top - (height - bounds.height) / 2, figure.top, figure.bottom - height);
    const hitBox = {left, top, right:left + width, bottom:top + height};
    // Preserve the visible legend while leaving nearby editable text uncovered.
    for (const text of svg.querySelectorAll('text[data-plot-text]:not([data-plot-text="legend"])')) {
      const nearby = text.getBoundingClientRect();
      if (nearby.bottom <= hitBox.top || nearby.top >= hitBox.bottom ||
          nearby.right <= hitBox.left || nearby.left >= hitBox.right) continue;
      if (nearby.bottom <= bounds.top) hitBox.top = Math.max(hitBox.top, Math.min(bounds.top, nearby.bottom + 1));
      else if (nearby.top >= bounds.bottom) hitBox.bottom = Math.min(hitBox.bottom, Math.max(bounds.bottom, nearby.top - 1));
      else if (nearby.right <= bounds.left) hitBox.left = Math.max(hitBox.left, Math.min(bounds.left, nearby.right + 1));
      else if (nearby.left >= bounds.right) hitBox.right = Math.min(hitBox.right, Math.max(bounds.right, nearby.left - 1));
    }
    handle.style.width = (hitBox.right - hitBox.left) + "px";
    handle.style.height = (hitBox.bottom - hitBox.top) + "px";
    positionElement(handle, (hitBox.left + hitBox.right) / 2 - figure.left, (hitBox.top + hitBox.bottom) / 2 - figure.top);
  }

  function refresh() {
    const next = sheet.querySelector(":scope > svg");
    const nextLegend = next?.querySelector(".plot-legend");
    if (svg !== next || !nextLegend || !isEnabled()) endDrag();
    svg = next;
    legend = nextLegend;
    if (!legend || !isEnabled()) { layer.remove(); return; }
    if (layer.parentElement !== sheet) sheet.append(layer);
    layoutHandle();
  }

  function nearestEntry(point) {
    if (!point || !legend) return null;
    let closest = null, distance = Infinity;
    for (const entry of legend.querySelectorAll("[data-legend-series-id]")) {
      const rect = entry.getBoundingClientRect();
      const dx = Math.max(rect.left-point.clientX, point.clientX-rect.right, 0);
      const dy = Math.max(rect.top-point.clientY, point.clientY-rect.bottom, 0);
      const gap = dx*dx+dy*dy;
      if (gap < distance) { closest = entry.dataset.legendSeriesId; distance = gap; }
    }
    return closest;
  }

  function commit(position) {
    if (!isEnabled()) return false;
    return getSettings().legendPosition === position || change({legendPosition:position});
  }

  function makeTargets() {
    const figure = sheet.getBoundingClientRect();
    const frame = svg.querySelector(".plot-frame")?.getBoundingClientRect();
    if (!frame?.width || !frame.height) return [];
    const bounds = legend.getBoundingClientRect();
    const centerX = bounds.left - figure.left + bounds.width / 2;
    const centerY = bounds.top - figure.top + bounds.height / 2;
    const halfWidth = Math.min(bounds.width / 2 + 3, figure.width / 2);
    const halfHeight = Math.min(bounds.height / 2 + 3, figure.height / 2);
    const left = clamp(frame.left - figure.left, 0, figure.width);
    const right = clamp(frame.right - figure.left, 0, figure.width);
    const top = clamp(frame.top - figure.top, 0, figure.height);
    const bottom = clamp(frame.bottom - figure.top, 0, figure.height);
    const midX = (left + right) / 2, midY = (top + bottom) / 2;
    // When a margin is very narrow, let the guide extend into the artboard gutter.
    const before = edge => Math.min(edge / 2, edge - 8);
    const after = (edge, extent) => Math.max((edge + extent) / 2, edge + 8);
    const outside = {
      top:[midX, before(top)],
      bottom:[midX, after(bottom, figure.height)],
      left:[before(left), midY],
      right:[after(right, figure.width), midY],
    };
    return positions.map(({value, label:caption}, index) => {
      const dot = dots[index];
      const [x, y] = outside[value];
      positionElement(dot, x, y);
      return {
        value, caption, dot, x, y,
        dx:clamp(x, halfWidth, figure.width - halfWidth) - centerX,
        dy:clamp(y, halfHeight, figure.height - halfHeight) - centerY,
      };
    });
  }

  function startGhost() {
    const ghost = svg.cloneNode(false);
    ghost.classList.add("figure-placement-ghost");
    ghost.removeAttribute("role");
    const graphic = legend.cloneNode(true);
    ghost.append(graphic);
    guides.prepend(ghost);
    guides.hidden = false;
    legend.classList.add("figure-placement-source");
    stage.classList.add("is-legend-dragging");
    drag.ghost = ghost;
    drag.graphic = graphic;
  }

  function nearestTarget(clientX, clientY) {
    const stageBounds = stage.getBoundingClientRect();
    if (clientX < stageBounds.left || clientX > stageBounds.right || clientY < stageBounds.top || clientY > stageBounds.bottom) return null;
    const figure = sheet.getBoundingClientRect();
    const x = clientX - figure.left, y = clientY - figure.top;
    let best = null;
    let distance = clamp(Math.min(figure.width, figure.height) * 0.17, 21, 48);
    for (const target of drag.targets) {
      const gap = Math.hypot(target.x - x, target.y - y);
      if (gap < distance) { best = target; distance = gap; }
    }
    return best;
  }

  function updateSnapPreview(target) {
    view.clearTimeout(drag.previewTimer);
    snapPreview.hidden = true;
    snapPreview.replaceChildren();
    if (!drag.ghost) return;
    const unchanged = target?.value === getSettings().legendPosition;
    drag.ghost.toggleAttribute("hidden", unchanged);
    drag.legend.classList.toggle("figure-placement-source", !unchanged);
    if (!target || unchanged || !previewPosition) return;

    const pending = drag;
    function showResult() {
      if (drag !== pending || pending.target !== target) return;
      if (!pending.previews.has(target.value)) {
        let result = null;
        try {
          const markup = previewPosition(target.value);
          if (typeof markup === "string") {
            const template = doc.createElement("template");
            template.innerHTML = markup;
            if (template.content.firstElementChild?.localName === "svg") result = template.content.firstElementChild;
          }
        } catch {
          // Keep the floating legend if the destination cannot be rendered.
        }
        pending.previews.set(target.value, result);
      }
      const result = pending.previews.get(target.value);
      if (!result) return;
      snapPreview.replaceChildren(result);
      snapPreview.hidden = false;
      pending.ghost.setAttribute("hidden", "");
    }
    if (pending.previews.has(target.value)) showResult();
    else pending.previewTimer = view.setTimeout(showResult, 60);
  }

  function showTarget(target) {
    if (drag.target === target) return;
    drag.target?.dot.classList.remove("is-drop-target");
    drag.target = target;
    updateSnapPreview(target);
    label.hidden = !target;
    if (!target) return;
    const figureWidth = sheet.clientWidth;
    const inset = Math.min(46, figureWidth / 2);
    label.textContent = target.caption;
    positionElement(label, clamp(target.x, inset, figureWidth - inset), target.y);
    label.classList.toggle("is-below", target.y < 32);
    target.dot.classList.add("is-drop-target");
  }

  function endDrag() {
    if (!drag) return;
    suppressClick = Boolean(drag.ghost);
    drag.ghost?.remove();
    showTarget(null);
    guides.hidden = true;
    drag.legend.classList.remove("figure-placement-source");
    stage.classList.remove("is-legend-dragging");
    const {pointerId} = drag;
    drag = null;
    if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId);
  }

  handle.addEventListener("pointerdown", event => {
    touchPoint = null;
    suppressClick = false;
    if (!legend || drag || !isEnabled() || !event.isPrimary || event.button !== 0 || event.pointerType === "touch") return;
    const matrix = svg.getScreenCTM();
    const targets = makeTargets();
    if (!matrix?.a || !matrix.d || !targets.length) return;
    drag = {
      legend, targets, pointerId:event.pointerId, x:event.clientX, y:event.clientY,
      unitX:matrix.a, unitY:matrix.d, target:null, ghost:null, previews:new Map(),
    };
    handle.setPointerCapture(event.pointerId);
  });

  handle.addEventListener("pointermove", event => {
    if (drag?.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (!drag.ghost) {
      if (Math.hypot(dx, dy) < 5) return;
      startGhost();
    }
    const target = nearestTarget(event.clientX, event.clientY);
    showTarget(target);
    drag.ghost.classList.toggle("is-snapped", Boolean(target));
    drag.graphic.style.translate = ((target?.dx ?? dx) / drag.unitX) + "px " + ((target?.dy ?? dy) / drag.unitY) + "px";
  });

  handle.addEventListener("pointerup", event => {
    if (event.isPrimary && event.pointerType === "touch") touchPoint = {clientX:event.clientX,clientY:event.clientY};
    if (drag?.pointerId !== event.pointerId) return;
    const target = drag.ghost && nearestTarget(event.clientX, event.clientY);
    const restoreFocus = doc.activeElement === handle;
    endDrag();
    if (target && commit(target.value) && restoreFocus && handle.isConnected) handle.focus({preventScroll:true});
  });

  for (const type of ["pointercancel", "lostpointercapture"]) {
    handle.addEventListener(type, event => { if (drag?.pointerId === event.pointerId) endDrag(); });
  }
  handle.addEventListener("click", event => {
    if (suppressClick && event.detail) return;
    const id = event.detail ? nearestEntry(touchPoint ?? event) : null;
    touchPoint = null;
    if (isEnabled()) onSelect?.(id);
  });
  doc.addEventListener("keydown", event => {
    if (drag && event.key === "Escape") {
      event.preventDefault();
      endDrag();
    }
  });
  view.addEventListener("blur", endDrag);
  new view.ResizeObserver(() => {
    endDrag();
    layoutHandle();
  }).observe(sheet);

  refresh();
  return {refresh, setSelected};
}

