const dashNames = {solid:"実線",dashed:"破線",dotted:"点線"};

export function openBulkStyle(series, defaultWidth, {openDialog, preview, apply, cancel}) {
  if (!series.length) return;
  openDialog("系列の線をまとめて編集", `
    <form id="bulk-style-form" novalidate>
      <fieldset class="bulk-targets">
        <legend>対象の系列</legend>
        <div class="bulk-target-head"><label><input type="checkbox" id="bulk-check-all" checked>すべて選択</label><output id="bulk-style-count" aria-live="polite"></output></div>
        <div class="bulk-target-list" id="bulk-target-list"></div>
      </fieldset>
      <fieldset class="bulk-properties">
        <legend>変更する項目</legend>
        <div class="bulk-property">
          <label><input type="checkbox" id="bulk-use-width">線幅</label>
          <div class="bulk-width-fields"><input type="range" id="bulk-width-range" min="0.05" max="4" step="0.05" aria-label="線幅を調整 (pt)">
            <label class="bulk-value-unit"><input type="number" id="bulk-width-value" min="0.05" max="30" step="any" inputmode="decimal" aria-label="線幅の値 (pt)">pt</label>
          </div>
        </div>
        <div class="bulk-property">
          <label><input type="checkbox" id="bulk-use-style">線種</label>
          <select id="bulk-dash-value" aria-label="設定する線種"><option value="">個別の設定</option><option value="solid">実線</option><option value="dashed">破線</option><option value="dotted">点線</option></select>
        </div>
        <div class="bulk-property">
          <label><input type="checkbox" id="bulk-use-color">線の色</label>
          <div class="bulk-color-fields"><input type="color" id="bulk-color-picker" aria-label="線の色を選ぶ"><input type="text" id="bulk-color-value" aria-label="線の色のカラーコード" maxlength="7" spellcheck="false" autocomplete="off"></div>
        </div>
      </fieldset>
      <p class="form-error" id="bulk-style-error" role="alert" hidden></p>
      <div class="dialog-actions"><button type="button" class="text-button" data-close>キャンセル</button><button type="submit" class="action-primary" id="bulk-style-apply" disabled>適用</button></div>
    </form>`);
  const form = document.getElementById("bulk-style-form");
  const dialog = form.closest("dialog");
  const field = id => form.querySelector("#bulk-" + id);
  const all = field("check-all"), list = field("target-list"), count = field("style-count");
  const useWidth = field("use-width"), useDash = field("use-style"), useColor = field("use-color");
  const range = field("width-range"), width = field("width-value"), dash = field("dash-value");
  const picker = field("color-picker"), color = field("color-value");
  const submit = field("style-apply"), error = field("style-error");
  let frame = 0, accepted = false;

  const rows = series.map(curve => {
    const label = document.createElement("label");
    const check = document.createElement("input");
    check.type = "checkbox";
    check.checked = true;
    const sample = document.createElement("span");
    sample.className = "bulk-line-sample";
    sample.setAttribute("aria-hidden","true");
    const title = document.createElement("span");
    title.className = "bulk-target-name";
    title.textContent = curve.name;
    title.title = curve.name;
    const detail = document.createElement("span");
    detail.className = "bulk-target-detail";
    label.append(check,sample,title,detail);
    if (!curve.visible) {
      const state = document.createElement("small");
      state.textContent = "非表示";
      title.append(" ",state);
    }
    list.append(label);
    return {curve,check,sample,detail};
  });

  function syncDefaults() {
    const selected = rows.filter(row => row.check.checked).map(row => row.curve);
    const common = accessor => {
      const value = selected.length ? accessor(selected[0]) : undefined;
      return selected.every(curve => accessor(curve) === value) ? value : undefined;
    };
    if (!useWidth.checked) {
      width.value = common(curve => curve.widthPt ?? defaultWidth) ?? "";
      width.placeholder = "個別";
      range.max = Math.max(4, width.valueAsNumber || defaultWidth);
      range.value = width.value || defaultWidth;
    }
    if (!useDash.checked) dash.value = common(curve => curve.style) || "";
    if (!useColor.checked) {
      const sharedColor = common(curve => curve.color.toUpperCase());
      color.value = sharedColor || "";
      color.placeholder = "個別の設定";
      picker.value = sharedColor || selected[0]?.color || "#000000";
    }
  }

  function patchValues() {
    const patch = {};
    if (useWidth.checked) {
      if (!width.value || !width.validity.valid) throw Error("線幅は 0.05〜30 pt で指定してください。");
      patch.widthPt = width.valueAsNumber;
    }
    if (useDash.checked) patch.style = dash.value;
    if (useColor.checked) {
      const hex = color.value.trim().replace(/^#/,"");
      if (!/^[\da-f]{6}$/i.test(hex)) throw Error("線の色は6桁のカラーコードで指定してください。");
      patch.color = "#" + hex.toUpperCase();
    }
    return patch;
  }

  function collect(patch) {
    const updates = new Map();
    for (const {curve,check} of rows) {
      if (check.checked && Object.entries(patch).some(([key,value]) => curve[key] !== value)) {
        updates.set(curve.id,patch);
      }
    }
    return updates;
  }

  function refresh() {
    cancelAnimationFrame(frame);
    error.hidden = true;
    let patch = {};
    try { patch = patchValues(); }
    catch (cause) { error.textContent = cause.message; error.hidden = false; }
    const updates = collect(patch);
    let selected = 0;
    for (const {curve,check,sample,detail} of rows) {
      if (check.checked) selected++;
      const update = updates.get(curve.id) || {};
      const weight = update.widthPt ?? curve.widthPt ?? defaultWidth;
      const style = update.style || curve.style;
      sample.style.borderTop = Math.min(12, Math.max(.7, weight * 96 / 72)) + "px " + style + " " + (update.color || curve.color);
      detail.textContent = weight + " pt · " + dashNames[style];
      detail.title = detail.textContent + " · " + (update.color || curve.color).toUpperCase();
    }
    all.checked = selected === rows.length;
    all.indeterminate = selected > 0 && selected < rows.length;
    count.textContent = selected + " / " + rows.length + " 系列";
    submit.disabled = updates.size === 0;
    // Coalesce slider input so the graph only redraws once per animation frame.
    frame = requestAnimationFrame(() => {
      if (!dialog.open || !form.isConnected) return;
      try { preview(updates); }
      catch (cause) { error.textContent = cause.message; error.hidden = false; submit.disabled = true; }
    });
  }

  form.addEventListener("input", event => {
    const target = event.target;
    if (target === all || list.contains(target)) {
      if (target === all) for (const row of rows) row.check.checked = all.checked;
      syncDefaults();
    } else if (target === range || target === width) {
      useWidth.checked = true;
      if (target === range) width.value = range.value;
      else if (width.value && width.validity.valid) {
        range.max = Math.max(4, width.valueAsNumber);
        range.value = width.value;
      }
    } else if (target === dash) {
      useDash.checked = !!dash.value;
    } else if (target === picker || target === color) {
      useColor.checked = true;
      if (target === picker) color.value = picker.value.toUpperCase();
      else if (/^#?[\da-f]{6}$/i.test(color.value.trim())) picker.value = "#" + color.value.trim().replace(/^#/,"");
    } else {
      if (target === useWidth && useWidth.checked && !width.value) width.value = range.value;
      if (target === useDash && useDash.checked && !dash.value) dash.value = "solid";
      if (target === useColor && useColor.checked && !color.value) color.value = picker.value.toUpperCase();
      syncDefaults();
    }
    refresh();
  });
  form.addEventListener("submit", event => {
    event.preventDefault();
    if (submit.disabled) return;
    cancelAnimationFrame(frame);
    try {
      apply(collect(patchValues()));
      accepted = true;
      dialog.close();
    } catch (cause) { error.textContent = cause.message; error.hidden = false; }
  });
  dialog.addEventListener("close", () => {
    cancelAnimationFrame(frame);
    if (!accepted) cancel();
  }, {once:true});
  syncDefaults();
  refresh();
}
