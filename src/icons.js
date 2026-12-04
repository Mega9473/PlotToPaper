const paths = {
  "chevron": "M6 9l6 6 6-6",
  "document": "M6 3h8l4 4v14H6z M14 3v5h5 M9 12h6m-6 4h6",
  "filePlus": "M6 3h9l3 3v15H6z M9 13h6m-3-3v6",
  "folder": "M3 8V6h7l2 2h9v11H3z",
  "save": "M4 4h13l3 3v13H4z M8 4v5h8V4 M8 20v-7h8v7",
  "undo": "M8 5 3 10l5 5 M4 10h9a6 6 0 0 1 6 6v2",
  "redo": "m16 5 5 5-5 5 M20 10h-9a6 6 0 0 0-6 6v2",
  "help": "M11.99 16.5h.02 M9.4 9a2.7 2.7 0 1 1 4.2 2.1c-1.1.7-1.6 1.1-1.6 2.3 M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0",
  "download": "M12 3v12m-5-5 5 5 5-5 M4 16v4h16v-4",
  "edit": "M4 20l5-1L20 8l-4-4L5 15z M14 6l4 4",
  "saved": "M3 16 5 8h13l3 8v4H3z M7 15l2 2 4-4",
  "preview": "M3 4h18v16H3z M7 15l3-5 3 3 4-6",
  "expand": "M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5",
  "type": "M3 6h12m-6 0v13m-3 0h6m2-7h7m-3.5 0v7",
  "font": "M2.5 18l5-12 5 12m-8.3-4h6.6M21 18v-5a3 3 0 0 0-5.6-1.5m5.6 2.4h-2.6a2.1 2.1 0 0 0 0 4.2c1.2 0 2.6-.8 2.6-2",
  "dimensions": "M4 6h16v13H4zM8 6v4m4-4v3m4-3v4M4 11h3m-3 4h3",
  "axes": "M5 4v15h15M5 8h3m-3 5h3m3 6v-3m5 3v-3",
  "axisRange": "M4 5v14m16-14v14M7 12h10m-7-3-3 3 3 3m4-6 3 3-3 3",
  "margins": "M4 4h16v16H4zM8 8h8v8H8z",
  "lineWeights": "M4 7h16M4 12h16M4 17h16v1H4z",
  "legend": "M3 7h5m4 0h9m-9 5h9m-9 5h9M5 12h1m-1 5h1",
  "minus": "M5 12h14",
  "plus": "M12 5v14 M5 12h14",
  "layers": "m3 8 9-5 9 5-9 5z M3 12l9 5 9-5 M3 16l9 5 9-5",
  "function": "M15 4c-4-1-5 2-6 9l-1 5c-.3 2-2 3-4 2 M6 10h8m1 2 6 7m-6 0 6-7",
  "sliders": "M4 7h4m5 0h7M4 17h10m4 0h2 M12 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0 M18 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0",
  "check": "m4 12 5 5L20 6",
  "close": "m6 6 12 12m0-12L6 18",
  "trash": "M4 7h16M9 7V4h6v3m-9 0 1 14h10l1-14m-8 3v8m4-8v8"
};
export function icon(name){
  const body = name==="eye" ? '<path d="M2 12s3.5-6.7 10-6.7S22 12 22 12s-3.5 6.7-10 6.7S2 12 2 12Z"/><path class="eye-fill" fill="currentColor" fill-rule="evenodd" stroke="none" d="M2 12s3.5-6.7 10-6.7S22 12 22 12s-3.5 6.7-10 6.7S2 12 2 12Z M8 12a4 4 0 1 0 8 0 4 4 0 1 0-8 0Z"/><circle class="eye-fill" cx="12" cy="12" r="1.8" fill="currentColor"/><path class="eye-slash" pathLength="1" d="m3 3 18 18"/>' : '<path d="'+(paths[name]||'')+'"/>';
  return '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+body+'</svg>';
}
export function icons(scope=document){scope.querySelectorAll('[data-i]').forEach(el=>{el.innerHTML=icon(el.dataset.i);});}
