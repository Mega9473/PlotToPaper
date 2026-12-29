export function mountPreviewPan(stage, { onWheelZoom } = {}) {
  const view = stage.ownerDocument.defaultView;
  const sheet = stage.querySelector("#preview-page");
  const plane = stage.ownerDocument.createElement("div");
  plane.className = "preview-pan-plane";
  plane.append(sheet);
  stage.append(plane);
  stage.setAttribute("role", "region");
  stage.setAttribute("aria-label", "図のプレビュー");

  let drag = null;
  let previousBounds = [0, 0];
  const scrollBounds = () => [
    stage.scrollWidth - stage.clientWidth,
    stage.scrollHeight - stage.clientHeight,
  ];

  function layout(zoom) {
    if (zoom <= 1) {
      plane.style.removeProperty("width");
      plane.style.removeProperty("height");
      stage.removeAttribute("tabindex");
      stage.scrollLeft = 0;
      stage.scrollTop = 0;
      previousBounds = [0, 0];
      endDrag();
      return;
    }

    const style = getComputedStyle(stage);
    const width = stage.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const height = stage.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    if (width <= 0 || height <= 0) return;

    const oldX = previousBounds[0] ? stage.scrollLeft / previousBounds[0] : 0.5;
    const oldY = previousBounds[1] ? stage.scrollTop / previousBounds[1] : 0.5;
    // Leave room to move even along the axis where a narrow or wide figure already fits.
    const gutter = size => Math.min(96, Math.max(24, Math.round(size * (zoom - 1) * 0.38)));
    const figure = sheet.getBoundingClientRect();
    plane.style.width = Math.ceil(Math.max(width, figure.width) + 2 * gutter(width)) + "px";
    plane.style.height = Math.ceil(Math.max(height, figure.height) + 2 * gutter(height)) + "px";
    stage.tabIndex = 0;
    previousBounds = scrollBounds();
    stage.scrollLeft = previousBounds[0] * oldX;
    stage.scrollTop = previousBounds[1] * oldY;
  }

  function center() {
    endDrag();
    const [x, y] = scrollBounds();
    stage.scrollLeft = x / 2;
    stage.scrollTop = y / 2;
  }

  function endDrag() {
    if (!drag) return;
    const { pointerId } = drag;
    drag = null;
    stage.classList.remove("preview-panning");
    if (stage.hasPointerCapture(pointerId)) stage.releasePointerCapture(pointerId);
  }

  function zoomAt(x, y, factor) {
    const before = sheet.getBoundingClientRect();
    if (!before.width || !before.height) return;
    const sheetX = (x - before.left) / before.width;
    const sheetY = (y - before.top) / before.height;
    const left = stage.scrollLeft, top = stage.scrollTop;
    if (onWheelZoom(factor) === false) return;

    // The layout may center or clamp the scroll position as the plane grows.
    // Correct it from the actual rendered figure position after resizing.
    const after = sheet.getBoundingClientRect();
    stage.scrollLeft += after.left + sheetX * after.width - x;
    stage.scrollTop += after.top + sheetY * after.height - y;
    if (drag) {
      drag.left += stage.scrollLeft - left;
      drag.top += stage.scrollTop - top;
    }
  }

  if (onWheelZoom) {
    let frame = 0, delta = 0, pointer;
    stage.addEventListener("wheel", event => {
      // Keep the browser's own zoom and horizontal scrolling gestures available.
      if (event.ctrlKey || event.metaKey || event.shiftKey) return;
      const mode = event.deltaMode;
      if (!event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      const unit = mode === 1 ? 16 : mode === 2 ? stage.clientHeight : 1;
      event.preventDefault();
      delta += event.deltaY * unit;
      pointer = { x: event.clientX, y: event.clientY };
      if (frame) return;
      frame = view.requestAnimationFrame(() => {
        const step = Math.max(-240, Math.min(240, delta));
        frame = 0;
        delta = 0;
        if (step) zoomAt(pointer.x, pointer.y, Math.exp(-step * 0.002));
      });
    }, { passive: false });
  }

  stage.addEventListener("pointerdown", event => {
    if (event.pointerType !== "mouse" || event.button !== 1) return;
    event.preventDefault();
    if (!previousBounds.some(max => max > 0)) return;
    drag = {
      pointerId: event.pointerId,
      x: event.clientX, y: event.clientY,
      left: stage.scrollLeft, top: stage.scrollTop,
    };
    stage.setPointerCapture(event.pointerId);
    stage.classList.add("preview-panning");
  });

  // Some browsers start middle-button autoscroll from mouse events.
  for (const type of ["mousedown", "auxclick"]) {
    stage.addEventListener(type, event => {
      if (event.button === 1) event.preventDefault();
    });
  }
  stage.addEventListener("pointermove", event => {
    if (drag?.pointerId !== event.pointerId) return;
    if (!(event.buttons & 4)) {
      endDrag();
      return;
    }
    stage.scrollLeft = drag.left + drag.x - event.clientX;
    stage.scrollTop = drag.top + drag.y - event.clientY;
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    stage.addEventListener(type, event => {
      if (drag?.pointerId === event.pointerId) endDrag();
    });
  }
  stage.addEventListener("mouseup", event => {
    if (event.button === 1) endDrag();
  });
  view.addEventListener("blur", endDrag);

  return { layout, center };
}
