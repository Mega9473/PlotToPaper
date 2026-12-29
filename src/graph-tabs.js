import { icon } from "./icons.js";

let graphTabStripCount = 0;

export function mountGraphTabs(root, {activate, add, rename, duplicate, close, merge, overview, panel, reorder, mergeDrop, previewTarget} = {}) {
  const doc = root.ownerDocument;
  const view = doc.defaultView;
  const prefix = "graph-tabstrip-" + (++graphTabStripCount);
  const rail = doc.createElement("div");
  rail.className = "graph-tab-rail";
  const list = doc.createElement("div");
  list.className = "graph-tab-list";
  list.setAttribute("role", "tablist");
  list.setAttribute("aria-label", "グラフのタブ");
  list.setAttribute("aria-orientation", "horizontal");
  const tools = doc.createElement("div");
  tools.className = "graph-tab-tools";

  const makeButton = (className, label, glyph) => {
    const button = doc.createElement("button");
    button.type = "button";
    button.className = className;
    if (glyph) {
      button.innerHTML = icon(glyph);
      button.setAttribute("aria-label", label);
      button.title = label;
    } else button.textContent = label;
    return button;
  };
  const newTab = makeButton("graph-tab-tool", "新しいグラフ", "plus");
  newTab.dataset.graphAction = "add";
  newTab.setAttribute("aria-haspopup", "dialog");
  const more = makeButton("graph-tab-tool graph-tab-more", "⋯");
  more.dataset.graphAction = "more";
  more.setAttribute("aria-label", "タブの操作");
  more.title = "タブの操作";

  const menu = doc.createElement("div");
  menu.className = "graph-tab-menu";
  menu.id = prefix + "-actions";
  menu.hidden = true;
  menu.setAttribute("role", "menu");
  more.setAttribute("aria-controls", menu.id);
  more.setAttribute("aria-haspopup", "menu");
  more.setAttribute("aria-expanded", "false");
  const menuHeading = doc.createElement("p");
  menuHeading.className = "graph-tab-menu-heading";
  menuHeading.setAttribute("aria-hidden", "true");
  menu.append(menuHeading);

  function command(action, label, callback, opensDialog = false) {
    const button = makeButton("graph-tab-command", label);
    button.dataset.graphAction = action;
    button.setAttribute("role", "menuitem");
    if (opensDialog) button.setAttribute("aria-haspopup", "dialog");
    button.tabIndex = -1;
    button.hidden = !callback;
    button.addEventListener("click", () => {
      if (!openMenu || button.disabled) return;
      const {id} = openMenu;
      hideMenu(true);
      callback(id);
    });
    menu.append(button);
    return button;
  }

  command("overview", "図を一覧", overview, true);
  command("rename", "名前を変更", rename, true);
  command("duplicate", "図を複製", duplicate);
  const mergeTab = command("merge", "別の図と重ねる", merge, true);
  const moveLeft = command("move-left", "タブを左へ", reorder && (id => moveTab(id, -1)));
  const moveRight = command("move-right", "タブを右へ", reorder && (id => moveTab(id, 1)));
  command("close", "タブを閉じる", close);
  rail.append(list, newTab);
  tools.append(more, menu);
  root.classList.add("graph-tabs");
  const dropHint = doc.createElement("span");
  dropHint.className = "graph-tab-drop-hint";
  dropHint.hidden = true;
  dropHint.setAttribute("aria-hidden", "true");
  root.append(rail, tools, dropHint);

  if (panel) {
    if (!panel.id) panel.id = prefix + "-panel";
    panel.setAttribute("role", "tabpanel");
  }

  const entries = new Map();
  let ids = [], activeId, nextButtonId = 0;
  let openMenu = null;
  let drag = null, destination = null, scrollFrame = 0;
  const supportsDrag = Boolean(reorder || mergeDrop);
  const hasCommands = Boolean(overview || rename || duplicate || merge || reorder || close);

  function addEntry(id) {
    const row = doc.createElement("div");
    row.className = "graph-tab";
    row.setAttribute("role", "presentation");
    const graph = makeButton("graph-tab-select", "", "preview");
    graph.id = prefix + "-" + (++nextButtonId);
    graph.dataset.graphTab = id;
    graph.removeAttribute("aria-label");
    graph.setAttribute("role", "tab");
    if (panel) graph.setAttribute("aria-controls", panel.id);
    if (hasCommands) graph.setAttribute("aria-haspopup", "menu");
    const name = doc.createElement("span");
    name.className = "graph-tab-name";
    graph.append(name);
    const remove = makeButton("graph-tab-close", "タブを閉じる", "close");
    remove.dataset.graphClose = id;
    if (supportsDrag) {
      graph.draggable = true;
      graph.addEventListener("pointerdown", event => { graph.draggable = event.pointerType !== "touch"; });
      graph.addEventListener("dragstart", event => beginDrag(event, id, row));
      graph.addEventListener("dragend", finishDrag);
    }
    graph.addEventListener("click", () => activate?.(id));
    remove.addEventListener("click", () => close?.(id));
    row.append(graph, remove);
    const entry = {row, graph, name, remove};
    entries.set(id, entry);
    return entry;
  }

  function keepInView(id) {
    const row = entries.get(id)?.row;
    if (!row) return;
    const visible = rail.getBoundingClientRect(), target = row.getBoundingClientRect();
    const addRight = id === ids.at(-1) ? newTab.getBoundingClientRect().right : target.right;
    const right = addRight - target.left <= visible.width ? addRight : target.right;
    if (target.left < visible.left) rail.scrollLeft += target.left - visible.left - 3;
    else if (right > visible.right) rail.scrollLeft += right - visible.right + 3;
  }

  function setTabStop(id) {
    for (const [key, {graph}] of entries) graph.tabIndex = key === id ? 0 : -1;
  }

  function focusTab(id) {
    setTabStop(id);
    entries.get(id)?.graph.focus({preventScroll:true});
    keepInView(id);
  }

  function render(tabs, selected) {
    const focused = doc.activeElement;
    const focusedId = focused?.dataset.graphTab ?? focused?.dataset.graphClose;
    const wasFocused = focusedId !== undefined && list.contains(focused);
    const previousIndex = ids.indexOf(focusedId);
    const nextIds = tabs.map(tab => tab.id);
    const nextActive = nextIds.includes(selected) ? selected : nextIds[0];
    const changed = nextActive !== activeId;
    activeId = nextActive;
    ids = nextIds;
    if (drag && !ids.includes(drag.id)) finishDrag();
    const liveIds = new Set(ids);
    for (const [id, entry] of entries) {
      if (liveIds.has(id)) continue;
      entry.row.remove();
      entries.delete(id);
    }

    let cursor = list.firstChild;
    for (const tab of tabs) {
      const {row, graph, name, remove} = entries.get(tab.id) ?? addEntry(tab.id);
      if (row !== cursor) list.insertBefore(row, cursor);
      cursor = row.nextSibling;
      const current = tab.id === activeId;
      if (name.textContent !== tab.name) name.textContent = tab.name;
      graph.title = tab.name;
      graph.setAttribute("aria-selected", String(current));
      row.classList.toggle("is-active", current);
      remove.tabIndex = current ? 0 : -1;
      remove.title = tab.name + "を閉じる";
      remove.setAttribute("aria-label", remove.title);
    }
    if (panel) {
      const label = entries.get(activeId)?.graph.id;
      if (label) panel.setAttribute("aria-labelledby", label);
      else panel.removeAttribute("aria-labelledby");
    }
    more.disabled = !hasCommands || !ids.length;
    if (openMenu) {
      if (!liveIds.has(openMenu.id)) hideMenu(true);
      else updateMenu();
    }

    const keepFocus = wasFocused && liveIds.has(focusedId);
    setTabStop(keepFocus && focused.dataset.graphTab !== undefined ? focusedId : activeId);
    if (keepFocus && doc.activeElement !== focused) focused.focus({preventScroll:true});
    if (wasFocused && !keepFocus) {
      const next = ids[Math.min(previousIndex, ids.length - 1)];
      if (next !== undefined) focusTab(next);
      else newTab.focus({preventScroll:true});
    } else if (changed) keepInView(activeId);
  }

  function hideMenu(returnFocus = false) {
    if (!openMenu) return;
    const {id, opener} = openMenu;
    openMenu = null;
    menu.hidden = true;
    if (opener === more) more.setAttribute("aria-expanded", "false");
    entries.get(id)?.row.classList.remove("is-context-target");
    if (!returnFocus) return;
    if (opener === more && !more.disabled) more.focus({preventScroll:true});
    else if (entries.has(id)) focusTab(id);
    else if (entries.has(activeId)) focusTab(activeId);
    else newTab.focus({preventScroll:true});
  }

  function updateMenu() {
    const {id, opener} = openMenu;
    const {name, row} = entries.get(id);
    const index = ids.indexOf(id);
    mergeTab.disabled = ids.length < 2;
    moveLeft.disabled = index <= 0;
    moveRight.disabled = index >= ids.length - 1;
    menu.setAttribute("aria-label", name.textContent + "のタブ操作");
    menuHeading.textContent = name.textContent;
    menuHeading.title = name.textContent;
    menuHeading.hidden = opener === more;
    row.classList.toggle("is-context-target", opener !== more);
    positionMenu();
  }

  function positionMenu() {
    const {opener, point} = openMenu;
    const anchor = opener.getBoundingClientRect();
    const {width, height} = menu.getBoundingClientRect();
    const viewport = doc.documentElement;
    const margin = 8;
    const below = anchor.bottom + 6;
    const x = point?.x ?? (opener === more ? anchor.right - width : anchor.left);
    const y = point?.y ?? (below + height <= viewport.clientHeight - margin ? below : anchor.top - height - 6);
    menu.style.left = Math.max(margin, Math.min(x, viewport.clientWidth - width - margin)) + "px";
    menu.style.top = Math.max(margin, Math.min(y, viewport.clientHeight - height - margin)) + "px";
  }

  function availableCommands() {
    return [...menu.querySelectorAll(".graph-tab-command:not([hidden]):not(:disabled)")];
  }

  function focusCommand(command) {
    if (!command) return;
    command.focus({preventScroll:true});
    const bounds = command.getBoundingClientRect();
    const viewport = menu.getBoundingClientRect();
    if (bounds.top < viewport.top + 5) menu.scrollTop += bounds.top - viewport.top - 5;
    else if (bounds.bottom > viewport.bottom - 5) menu.scrollTop += bounds.bottom - viewport.bottom + 5;
  }

  function showMenu(id, opener, point = null, last = false) {
    if (!hasCommands || !entries.has(id)) return;
    hideMenu();
    openMenu = {id, opener, point};
    if (opener === more) more.setAttribute("aria-expanded", "true");
    menu.hidden = false;
    menu.scrollTop = 0;
    updateMenu();
    const commands = availableCommands();
    if (commands.length) focusCommand(last ? commands.at(-1) : commands[0]);
    else hideMenu(true);
  }

  function moveTab(id, direction) {
    const index = ids.indexOf(id);
    if (!reorder || index < 0 || index + direction < 0 || index + direction >= ids.length) return;
    const beforeId = direction < 0 ? ids[index-1] : ids[index+2] ?? null;
    reorder(id, beforeId);
    keepInView(id);
  }

  function beginDrag(event, id, row) {
    if (!event.dataTransfer || !entries.has(id)) { event.preventDefault(); return; }
    finishDrag();
    hideMenu();
    drag = {id, row, railX:null};
    event.dataTransfer.effectAllowed = reorder && mergeDrop ? "copyMove" : reorder ? "move" : "copy";
    event.dataTransfer.setData("application/x-plotpress-tab", id);
    row.classList.add("is-graph-dragging");
  }

  function showDestination(next) {
    if (destination?.node === next?.node && destination?.edge === next?.edge) return;
    destination?.node.removeAttribute("data-graph-drop");
    destination = next;
    dropHint.hidden = !next;
    if (!next) return;
    next.node.dataset.graphDrop = next.edge;
    dropHint.textContent = next.edge === "merge" ? "重ねる" : "ここに移動";
  }

  function finishDrag() {
    if (!drag) return;
    drag.row.classList.remove("is-graph-dragging");
    drag = null;
    showDestination(null);
    view.cancelAnimationFrame(scrollFrame);
    scrollFrame = 0;
  }

  function insertion(node, edge, beforeId) {
    const currentNext = ids[ids.indexOf(drag.id) + 1] ?? null;
    if (!reorder || beforeId === drag.id || beforeId === currentNext) return null;
    return {node, edge, beforeId};
  }

  function overRail(x) {
    for (const [index, id] of ids.entries()) {
      const row = entries.get(id).row;
      const bounds = row.getBoundingClientRect();
      if (x < bounds.left) return insertion(row, "before", id);
      if (x > bounds.right) continue;
      if (id === drag.id) return null;
      const part = (x - bounds.left) / bounds.width;
      if (mergeDrop && part >= 0.25 && part <= 0.75) return {node:row, edge:"merge", id};
      if (part < 0.5) return insertion(row, "before", id);
      return insertion(row, "after", ids[index+1] ?? null);
    }
    return insertion(entries.get(ids.at(-1))?.row, "after", null);
  }

  function locateDrop(event) {
    if (rail.contains(event.target)) return overRail(event.clientX);
    if (mergeDrop && activeId && activeId !== drag.id && previewTarget?.contains(event.target)) {
      return {node:previewTarget, edge:"merge", id:activeId};
    }
    return null;
  }

  function scrollRail() {
    scrollFrame = 0;
    if (drag?.railX == null) return;
    const {left,right} = rail.getBoundingClientRect();
    const edge = Math.min(26, (right-left)/4);
    const speed = drag.railX < left+edge ? -6 : drag.railX > right-edge ? 6 : 0;
    if (!speed) return;
    const before = rail.scrollLeft;
    rail.scrollLeft += speed;
    if (before === rail.scrollLeft) return;
    showDestination(overRail(drag.railX));
    scrollFrame = view.requestAnimationFrame(scrollRail);
  }

  if (supportsDrag) {
    doc.addEventListener("dragover", event => {
      if (!drag || !event.dataTransfer) return;
      drag.railX = rail.contains(event.target) ? event.clientX : null;
      if (drag.railX !== null && !scrollFrame) scrollFrame = view.requestAnimationFrame(scrollRail);
      const next = locateDrop(event);
      showDestination(next);
      event.dataTransfer.dropEffect = next ? next.edge === "merge" ? "copy" : "move" : "none";
      if (next) event.preventDefault();
    });
    doc.addEventListener("drop", event => {
      if (!drag) return;
      const id = drag.id, next = locateDrop(event);
      event.preventDefault();
      finishDrag();
      if (!next) return;
      if (next.edge === "merge") mergeDrop(id, next.id);
      else reorder(id, next.beforeId);
    });
    doc.addEventListener("dragleave", event => {
      if (!drag || event.relatedTarget || doc.elementFromPoint(event.clientX, event.clientY)) return;
      drag.railX = null;
      showDestination(null);
    });
    doc.addEventListener("keydown", event => {
      if (!drag || event.key !== "Escape") return;
      event.preventDefault();
      finishDrag();
    });
    view.addEventListener("blur", finishDrag);
  }

  list.addEventListener("keydown", event => {
    const id = event.target.dataset.graphTab;
    if (id === undefined) return;
    if (hasCommands && (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10"))) {
      event.preventDefault();
      if (!event.repeat) showMenu(id, event.target);
      return;
    }
    if (event.key === "Delete") {
      event.preventDefault();
      close?.(id);
      return;
    }
    const here = ids.indexOf(id);
    let next;
    if (event.key === "ArrowLeft") next = ids[(here - 1 + ids.length) % ids.length];
    if (event.key === "ArrowRight") next = ids[(here + 1) % ids.length];
    if (event.key === "Home") next = ids[0];
    if (event.key === "End") next = ids.at(-1);
    if (next === undefined) return;
    event.preventDefault();
    focusTab(next);
  });
  list.addEventListener("focusout", event => {
    if (!list.contains(event.relatedTarget)) setTabStop(activeId);
  });
  list.addEventListener("contextmenu", event => {
    const graph = event.target.closest(".graph-tab")?.querySelector("[data-graph-tab]");
    if (!hasCommands || !graph) return;
    event.preventDefault();
    const point = event.clientX || event.clientY ? {x:event.clientX, y:event.clientY} : null;
    showMenu(graph.dataset.graphTab, graph, point);
  });

  newTab.addEventListener("click", () => add?.());
  more.addEventListener("click", () => {
    if (openMenu?.opener === more) hideMenu(true);
    else showMenu(activeId, more);
  });
  more.addEventListener("keydown", event => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    showMenu(activeId, more, null, event.key === "ArrowUp");
  });
  menu.addEventListener("keydown", event => {
    if (event.key === "Tab" || event.key === "Escape") {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
      }
      hideMenu(true);
      return;
    }
    const commands = availableCommands();
    const index = commands.indexOf(doc.activeElement);
    let next;
    if (event.key === "ArrowDown") next = commands[(index + 1) % commands.length];
    if (event.key === "ArrowUp") next = commands[(index - 1 + commands.length) % commands.length];
    if (event.key === "Home") next = commands[0];
    if (event.key === "End") next = commands.at(-1);
    if (!next) return;
    event.preventDefault();
    focusCommand(next);
  });
  doc.addEventListener("pointerdown", event => {
    if (openMenu && !tools.contains(event.target)) hideMenu();
  });
  menu.addEventListener("focusout", event => {
    if (openMenu && !tools.contains(event.relatedTarget)) hideMenu();
  });
  doc.addEventListener("scroll", event => {
    if (openMenu && event.target !== menu) positionMenu();
  }, true);
  view.addEventListener("resize", () => {
    if (openMenu) positionMenu();
  });

  return {render};
}
