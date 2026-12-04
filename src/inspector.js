import { defaultFigureSettings } from "./figure.js";
import { figureStyles, matchFigureStyle } from "./figure-styles.js";
import { icon } from "./icons.js";

let inspectorCount = 0;
const wordColumnTypography = { fontSizePt: 10, axisWidthPt: 0.75, lineWidthPt: 1.25 };
export const wordColumnSize = { widthMm: 73.25, heightMm: 55, ...wordColumnTypography };

const verticalRanges = {
  yAuto: ["yMin", "yMax", "縦軸"],
  y2Auto: ["y2Min", "y2Max", "右の縦軸"],
};
const tickFields = ["xStep", "yStep", "y2Step"];
const secondAxisFields = ["y2Label", "y2Min", "y2Max", "y2Step"];

const sizePresets = [
  {
    id: "word-column", app: "Word", label: "2段組・片段", widthMm: wordColumnSize.widthMm, heightMm: wordColumnSize.heightMm,
    typography: wordColumnTypography,
  },
  {
    id: "word-full", app: "Word", label: "1段組・本文幅", widthMm: 159.2, heightMm: 90,
    typography: { fontSizePt: 11, axisWidthPt: 0.85, lineWidthPt: 1.4 },
  },
  {
    id: "powerpoint-wide", app: "PowerPoint", label: "スライド中央", widthMm: 240, heightMm: 135,
    typography: { fontSizePt: 20, axisWidthPt: 1.25, lineWidthPt: 2.25 },
  },
  {
    id: "powerpoint-compact", app: "PowerPoint", label: "横に2枚並べる", widthMm: 144, heightMm: 81,
    typography: { fontSizePt: 16, axisWidthPt: 1, lineWidthPt: 1.8 },
  },
  { id: "paper-column", app: "論文の汎用サイズ", label: "片段", widthMm: 80 },
  { id: "paper-full", app: "論文の汎用サイズ", label: "両段幅", widthMm: 160 },
];

function matchesSizePreset(settings, preset) {
  return settings.widthMm === preset.widthMm
    && (preset.heightMm === undefined || settings.heightMm === preset.heightMm)
    && Object.entries(preset.typography ?? {}).every(([key,value]) => settings[key] === value);
}

export function mountInspector(container, initialSettings, onChange) {
  const prefix = "figure-format-" + (++inspectorCount);
  const base = { ...defaultFigureSettings };
  let current = { ...base, ...initialSettings };
  let draft = { ...current };
  let target = "figure";
  let categorical = false;
  let secondaryAxis = false;
  let lockAspect = false;
  let aspectRatio = current.widthMm / current.heightMm;
  const autoRanges = { yAuto:null, y2Auto:null };
  const manualRanges = {}, manualSteps = {};
  const hasSecondaryAxis = () => secondaryAxis && !categorical;

  function readManualAxes(settings) {
    for (const [key, [low,high]] of Object.entries(verticalRanges)) {
      manualRanges[key] = settings[low] == null ? null : [settings[low],settings[high]];
    }
    for (const key of tickFields) manualSteps[key] = settings[key] ?? 1;
  }
  readManualAxes(current);

  const fields = {
    widthMm: { text: "図の幅", unit: "mm", min: 45, max: 300, step: 0.05 },
    heightMm: { text: "図の高さ", unit: "mm", min: 40, max: 300, step: 0.5 },
    marginTopMm: { text: "上", unit: "mm", min: 0, max: 24, step: 0.25 },
    marginBottomMm: { text: "下", unit: "mm", min: 0, max: 24, step: 0.25 },
    marginLeftMm: { text: "左", unit: "mm", min: 0, max: 24, step: 0.25 },
    marginRightMm: { text: "右", unit: "mm", min: 0, max: 24, step: 0.25 },
    axisWidthPt: { text: "軸線の太さ（共通）", unit: "pt", min: 0.25, max: 4, step: 0.05 },
    lineWidthPt: { text: "系列の線幅（共通）", unit: "pt", min: 0.25, max: 4, step: 0.05 },
    fontSizePt: { text: "共通の文字サイズ", unit: "pt", min: 6, max: 24, step: 0.25 },
    xLabelGapMm: { text: "横軸ラベルの間隔", unit: "mm", min: 0, max: 12, step: 0.25 },
    yLabelGapMm: { text: "縦軸ラベルの間隔", unit: "mm", min: 0, max: 12, step: 0.25 }
  };
  const ids = key => `${prefix}-${key}`;
  const input = (key, label, type = "number", hint = "") => `<label class="fi-field"><span>${label}</span><input type="${type}" data-key="${key}" aria-label="${label}" ${type === "number" ? 'step="any"' : 'maxlength="120"'} ${hint ? `placeholder="${hint}"` : ""}></label>`;
  const select = (key, label, options) => `<label class="fi-field"><span>${label}</span><select data-key="${key}" aria-label="${label}">${options.map(([value, text]) => `<option value="${value}">${text}</option>`).join("")}</select></label>`;
  const switchField = (key, label, accessibleName = label) => `<label class="fi-switch"><input type="checkbox" data-toggle="${key}" aria-label="${accessibleName}"><span class="fi-switch-track" aria-hidden="true"></span><span>${label}</span></label>`;
  const overrideFields = new Map();
  const slider = (key, label = fields[key].text, spec = fields[key]) => {
    const { text, unit, min, max, step } = spec;
    return `<div class="fi-slider"><label for="${ids(key)}">${label}</label>
      <span class="fi-readout"><input id="${ids(key)}" type="number" step="any" min="${min}" max="${max}" data-key="${key}" aria-label="${text} (${unit})"><span>${unit}</span></span>
      <input type="range" data-range="${key}" min="${min}" max="${max}" step="${step}" aria-label="${text} (${unit})"></div>`;
  };
  const override = (group, part, label, caption = label) => {
    const key = group + "." + part;
    const width = group === "axisWidths";
    const spec = {group, part, base: width ? "axisWidthPt" : "fontSizePt", text: label, unit:"pt",
      min:width ? 0.05 : 6, max:width ? 30 : 24, step:width ? 0.05 : 0.25};
    overrideFields.set(key,spec);
    return `<div class="fi-override">${slider(key,caption,spec)}<button type="button" data-inherit="${key}" aria-label="${label}を共通設定に戻す" title="共通設定に戻す">${icon("undo")}</button></div>`;
  };
  const segment = (key, label, choices) => `<div class="fi-field"><span>${label}</span><div class="fi-segment" role="group" aria-label="${label}">${choices.map(([value, text]) => `<button type="button" data-choice="${key}" data-value="${value}" aria-pressed="false">${text}</button>`).join("")}</div></div>`;
  const caption = (title, glyph) => `<span class="fi-caption">${glyph ? icon(glyph) : ""}<span>${title}</span></span>`;
  const section = (title, contents, glyph, key = "") => `<section class="fi-section"${key ? ` data-format-section="${key}"` : ""}><h3>${caption(title,glyph)}</h3>${contents}</section>`;
  const disclosure = (key, label, contents, summary = "詳細") => `<details class="fi-disclosure" data-disclosure="${key}"><summary aria-label="${label}" title="${label}">${summary}</summary><div class="fi-detail-body">${contents}</div></details>`;
  const subhead = text => `<h4 class="fi-subsection">${text}</h4>`;
  const pair = (left, right) => `<div class="fi-pair">${left}${right}</div>`;
  const tick = (key, axis, label = axis) => `<div class="fi-tick-row"><label for="${ids(key)}">${label}</label><input id="${ids(key)}" data-key="${key}" type="number" aria-label="${axis}の目盛間隔" step="any" placeholder="自動">${switchField(key, "自動", axis + "の目盛間隔を自動調整")}</div>`;
  const presetSelect = `<div class="fi-compact-field"><label for="${ids("size-template")}">テンプレート</label>
    <select id="${ids("size-template")}" data-size-template>
      <option value="" disabled>カスタムサイズ</option>
      ${[...new Set(sizePresets.map(preset=>preset.app))].map(app=>`<optgroup label="${app}">${sizePresets.filter(preset=>preset.app===app).map(preset=>{
        const name = app === "論文の汎用サイズ" ? "論文" : app;
        const dimensions = preset.heightMm ? `${preset.widthMm} × ${preset.heightMm} mm・${preset.typography.fontSizePt} pt` : `幅 ${preset.widthMm} mm`;
        return `<option value="${preset.id}" title="${dimensions}">${name} ${preset.label}</option>`;
      }).join("")}</optgroup>`).join("")}
    </select></div><p class="fi-size-feedback" role="status" hidden></p>`;
  const dimensionSlot = (key, label) => `<div data-home="${key}">${slider(key,label)}</div>`;
  const dimensions = `<div class="fi-dimensions">${pair(dimensionSlot("widthMm","幅"),dimensionSlot("heightMm","高さ"))}</div>`;
  const dimensionOptions = `<div class="fi-dimension-foot">${switchField("aspect","縦横比を固定")}<span data-home="plotSize"><span class="fi-plot-size" data-plot-size hidden></span></span></div>`;
  const labelDirections = [["up","下から上"],["down","上から下"]];
  const marginKeys = ["marginTopMm","marginBottomMm","marginLeftMm","marginRightMm"];
  const margins = `<div class="fi-margins">${marginKeys.map(key => slider(key)).join("")}</div>`;
  const fontSize = `<div class="fi-font-controls">${slider("fontSizePt","文字サイズ")}
    <button type="button" class="fi-font-reset" data-reset-text-sizes>${icon("undo")}個別の文字サイズをすべてリセット</button></div>`;
  const fontLayouts = [["text","目盛を優先"],["auto","全体を調整"],["fixed","位置を固定"]];
  const fontLayoutControls = `<div class="fi-font-layout">${segment("fontLayout", "文字サイズ変更時の配置", fontLayouts)}</div>`;
  const fontFamily = select("fontFamily", "フォント", [
    ["Times New Roman","Times New Roman"],["MS Mincho","ＭＳ 明朝"],["Arial","Arial"],
    ["Yu Mincho","游明朝"],["Yu Gothic","游ゴシック"],["MS Gothic","ＭＳ ゴシック"],
    ["Cambria","Cambria"],["Georgia","Georgia"],["Helvetica","Helvetica"],["Courier New","Courier New"],
    ["serif","標準セリフ"],["sans-serif","標準サンセリフ"],["monospace","標準等幅"]
  ]);
  const lineWidths = pair(slider("axisWidthPt", "軸線"), slider("lineWidthPt", "系列"));
  const legendPosition = select("legendPosition", "凡例の位置", [["top","図の外・上"],["bottom","図の外・下"],
    ["left","図の外・左"],["right","図の外・右"],["none","非表示"]]);
  const fieldStyle = `<div class="fi-compact-field"><label for="${ids("style")}">分野のスタイル</label>
    <select id="${ids("style")}" data-figure-style>
      ${figureStyles.map(({id,label,description})=>`<option value="${id}" title="${description}">${label}</option>`).join("")}
      <option value="" disabled>カスタム</option>
    </select></div><p class="fi-style-error" role="status" hidden></p>`;
  const globalAxes = `${select("tickDirection","目盛線の向き",[["in","内向き"],["out","外向き"],["none","目盛線を隠す"]])}
    ${switchField("grid","補助線を表示")}
    ${select("gridDirection","補助線の方向",[["both","縦・横"],["horizontal","横のみ"]])}
    ${segment("frame","枠の形",[["axes","左・下のみ"],["box","四辺"]])}
    ${subhead("共通の線幅")}${lineWidths}`;
  const legendSettings = legendPosition + pair(select("legendAlign","整列",[["left","左揃え"],["center","中央"],["right","右揃え"]]),
    select("legendColumns","1行の項目数",[[0,"自動"], ...[1,2,3,4,5,6].map(n=>[n,`${n} 項目`])]));
  const titleSettings = input("title","図タイトル","text","任意") + pair(
    select("titlePosition","位置",[["top","図の上"],["bottom","図の下"]]),
    select("titleAlign","整列",[["left","左"],["center","中央"],["right","右"]]));
  const axisPanel = axis => {
    const horizontal = axis === "x";
    const name = {x:"横軸",y:"左縦軸",y2:"右縦軸"}[axis];
    const gap = axis === "y2" ? '<div data-slot="yLabelGapMm"></div>'
      : `<div data-home="${axis}LabelGapMm">${slider(axis+"LabelGapMm","ラベル間隔")}</div>`;
    const dimension = horizontal ? "widthMm" : "heightMm";
    const limit = (suffix,label) => input(axis+suffix,label,"number",horizontal ? "" : "自動");
    const label = input(axis+"Label","軸ラベル","text");
    const limits = `<div class="fi-subhead"><span>表示範囲</span>${horizontal ? "" : switchField(axis+"Auto", "自動", name+"の範囲を自動調整")}</div>`
      + pair(limit("Min","最小値"),limit("Max","最大値"));
    const axisGeometry = `<div class="fi-axis-geometry">${gap}<div data-slot="${dimension}"></div></div>
      <div class="fi-plot-readout" data-slot="plotSize"></div>`;
    const appearance = pair(override("textSizes",axis+"Label","ラベルの文字サイズ","ラベルの文字"),
      override("textSizes",axis+"Ticks","目盛の文字サイズ","目盛の文字"))
      + override("axisWidths",axis,"軸線の太さ")
      + (horizontal ? "" : select(axis+"LabelDirection","ラベルの向き",labelDirections));
    const appearanceLabel = horizontal ? "文字サイズと軸線" : "文字サイズ・軸線・向き";
    return section("ラベルと寸法",label + axisGeometry,"dimensions")
      + section("範囲と目盛",`<div class="fi-axis-numeric">${limits}${tick(axis+"Step",name,"目盛間隔")}</div>`,"axes",axis+"-range")
      + disclosure(axis+"-appearance",appearanceLabel,appearance,appearanceLabel);
  };
  const resetScopes = {
    basic: ["widthMm","heightMm",...marginKeys,"xLabel","yLabel","xLabelGapMm","yLabelGapMm","xMin","xMax","yMin","yMax",
      ...secondAxisFields,"fontFamily","fontSizePt","layoutFontSizePt","fontLayoutMode","axisWidthPt","lineWidthPt","legendPosition"],
    axis: ["xLabel","yLabel","yLabelDirection","y2LabelDirection","xMin","xMax","yMin","yMax","xStep","yStep",
      ...secondAxisFields,"tickDirection","grid","gridDirection","frame","axisWidthPt","lineWidthPt"],
    type: ["fontFamily","fontSizePt","layoutFontSizePt","fontLayoutMode","title","titlePosition","titleAlign","xLabelGapMm","yLabelGapMm","legendPosition","legendAlign","legendColumns"],
    paper: ["widthMm","heightMm","marginTopMm","marginBottomMm","marginLeftMm","marginRightMm"]
  };

  container.classList.add("pf-inspector");
  const formatSettings = fieldStyle + `<div class="fi-reset-row">
      <select data-reset-scope aria-label="初期値に戻す設定"><option value="paper">用紙と余白</option><option value="axis">軸</option>
        <option value="type">文字と凡例</option><option value="basic">基本設定</option></select>
      <button type="button" class="fi-reset" data-reset>${icon("undo")}初期値に戻す</button></div>`;
  const paper = section("図のサイズ",presetSelect + dimensions
    + disclosure("margins","縦横比と余白",dimensionOptions + subhead("外側の余白") + margins),"dimensions")
    + section("共通の書体",fontFamily + fontSize + disclosure("text","文字サイズ変更時の配置",fontLayoutControls),"font")
    + disclosure("axes","軸線と補助線",globalAxes,"軸線と補助線")
    + disclosure("style","スタイルとリセット",formatSettings,"スタイルとリセット");
  const panels = {
    figure:paper, x:axisPanel("x"), y:axisPanel("y"), y2:axisPanel("y2"),
    legend:section("配置",legendSettings,"legend") + section("文字",override("textSizes","legend","凡例の文字サイズ"),"font"),
    title:section("タイトル",titleSettings,"type") + section("文字",override("textSizes","title","タイトルの文字サイズ"),"font")
  };
  container.innerHTML = Object.entries(panels).map(([role,body])=>
    `<div class="fi-target-panel" data-target-panel="${role}"${role==="figure" ? "" : " hidden"}>${body}</div>`
  ).join("") + '<p class="fi-layout-warning" role="status" hidden></p><div class="fi-feedback" aria-live="polite" hidden></div>';
  const all = selector => Array.from(container.querySelectorAll(selector));
  const numberValue = el => el.value === "" ? NaN : el.valueAsNumber;
  const exactValue = value => Number.isFinite(value) ? String(Number(value.toPrecision(12))) : "";
  const notifications = container.querySelector(".fi-feedback");
  const layoutWarning = container.querySelector(".fi-layout-warning");
  const textSizesReset = container.querySelector("[data-reset-text-sizes]");
  const templateSelect = container.querySelector("[data-size-template]");
  const resetScope = container.querySelector("[data-reset-scope]");
  const sizeFeedback = container.querySelector(".fi-size-feedback");
  const styleSelect = container.querySelector("[data-figure-style]");
  const styleError = container.querySelector(".fi-style-error");
  const plotSize = container.querySelector("[data-plot-size]");
  const targetPanels = new Map(all("[data-target-panel]").map(el=>[el.dataset.targetPanel,el]));
  const keyInputs = new Map(all("[data-key]").map(el => [el.dataset.key, el]));
  const sharedControls = all("[data-home]").map(home=>({home,control:home.firstElementChild}));
  const readValue = key => {
    const spec = overrideFields.get(key);
    return spec ? draft[spec.group]?.[spec.part] ?? draft[spec.base] : draft[key];
  };
  const disable = (el, yes) => { el.disabled = !!yes; };

  function sync(origin = null) {
    const auto = draft.yMin == null && draft.yMax == null;
    const secondAuto = draft.y2Min == null && draft.y2Max == null;
    const right = hasSecondaryAxis();
    container.querySelector('[data-format-section="x-range"]').hidden = categorical;
    const gapLabel = keyInputs.get("yLabelGapMm").labels[0];
    const gapCaption = right ? "間隔（左右共通）" : "ラベル間隔";
    if (gapLabel.textContent !== gapCaption) gapLabel.textContent = gapCaption;
    for (const button of all("[data-inherit]")) {
      const {group,part} = overrideFields.get(button.dataset.inherit);
      button.disabled = draft[group]?.[part] == null;
    }
    textSizesReset.disabled = Object.keys(draft.textSizes ?? {}).length === 0;
    const fontLayout = draft.fontLayoutMode;
    textSizesReset.hidden = textSizesReset.disabled;
    for (const [key, el] of keyInputs) {
      const value = readValue(key);
      if (el !== origin) {
        const display = el.type === "number" ? exactValue(value) : String(value ?? "");
        if (el.value !== display) el.value = display;
      }
      if (key === "yMin" || key === "yMax") disable(el, auto);
      if (key === "y2Min" || key === "y2Max") disable(el, secondAuto || !right);
      if (key === "xMin" || key === "xMax") disable(el, categorical);
      if (key === "xStep" || key === "yStep") disable(el, value === null || key === "xStep" && categorical);
      if (key === "y2Step") disable(el, value == null || !right);
      if (key === "legendColumns" || key === "legendAlign") disable(el, !["top","bottom"].includes(draft.legendPosition));
      if (key === "gridDirection") {
        el.closest("label").hidden = !draft.grid;
        disable(el, !draft.grid);
      }
    }
    for (const el of all("[data-range]")) {
      const spec = overrideFields.get(el.dataset.range);
      const value = readValue(el.dataset.range);
      if (spec?.group === "axisWidths" && el !== origin && Number.isFinite(value))
        el.max = String(Math.min(spec.max,Math.max(4,Math.ceil(value))));
      if (el !== origin && Number.isFinite(value)) el.value = String(value);
      const pct = (Number(el.value) - Number(el.min)) * 100 / (Number(el.max) - Number(el.min));
      el.style.setProperty("--fi-fill", `${Math.max(0, Math.min(100, pct))}%`);
    }
    for (const el of all("[data-choice]")) {
      const key = el.dataset.choice;
      const value = key === "fontLayout" ? fontLayout : draft[key];
      el.setAttribute("aria-pressed", String(value === el.dataset.value));
    }
    templateSelect.value = sizePresets.find(preset=>matchesSizePreset(draft,preset))?.id ?? "";
    const toggles = { grid:draft.grid, yAuto:auto, y2Auto:secondAuto, xStep:draft.xStep === null, yStep:draft.yStep === null,
      y2Step:draft.y2Step == null, aspect:lockAspect };
    for (const el of all("[data-toggle]")) {
      el.checked = !!toggles[el.dataset.toggle];
      if (el.dataset.toggle === "xStep") disable(el, categorical);
      if (["y2Auto","y2Step"].includes(el.dataset.toggle)) disable(el, !right);
    }
  }

  function setError(message = "", key) {
    sizeFeedback.hidden = true;
    sizeFeedback.textContent = "";
    notifications.textContent = message;
    notifications.hidden = !message;
    for (const [k, el] of keyInputs) {
      if (message && k === key) el.setAttribute("aria-invalid", "true");
      else el.removeAttribute("aria-invalid");
    }
  }

  function syncStyle(error = "") {
    const id = matchFigureStyle(current);
    const match = figureStyles.find(item => item.id === id);
    styleSelect.value = match?.id ?? "";
    styleError.textContent = error;
    styleError.hidden = !error;
  }

  function rejectChange(message, key, group) {
    if (["style","size","font-layout","text-sizes"].includes(group)) {
      draft = { ...current };
      sync();
      setError(group === "font-layout" || group === "text-sizes" ? message : "");
      syncStyle(group === "style" ? message : "");
      if (group === "size") {
        sizeFeedback.textContent = message.replace(/[。．]+$/u, "");
        sizeFeedback.hidden = false;
      }
      return;
    }
    syncStyle();
    setError(message,key);
  }

  function validate(group) {
    const keys = group === "size" ? ["widthMm","heightMm"].filter(key => draft[key] !== current[key]) : Object.keys(fields);
    for (const key of keys) {
      const spec = fields[key];
      if (!Number.isFinite(draft[key]) || draft[key] < spec.min || draft[key] > spec.max) {
        return [key, `${spec.text}は ${spec.min}〜${spec.max} ${spec.unit} で指定してください。`];
      }
    }
    if (group === "size") return null;
    for (const [key, spec] of overrideFields) {
      const value = draft[spec.group]?.[spec.part];
      if (value != null && !(Number.isFinite(value) && value >= spec.min && value <= spec.max)) {
        return [key, `${spec.text}は ${spec.min}〜${spec.max} pt で指定してください。`];
      }
    }
    for (const [low, high, axis] of [["xMin","xMax","横軸"], ...Object.values(verticalRanges)]) {
      if (low !== "xMin" && draft[low] == null && draft[high] == null) continue;
      if (!Number.isFinite(draft[low])) return [low, `${axis}の最小値を入力してください。`];
      if (!Number.isFinite(draft[high])) return [high, `${axis}の最大値を入力してください。`];
      if (!(draft[low] < draft[high]) || !Number.isFinite(draft[high] - draft[low])) {
        return [low, `${axis}の最大値には、最小値より大きい値を入力してください。`];
      }
    }
    for (const key of tickFields) {
      if (draft[key] != null && !(Number.isFinite(draft[key]) && draft[key] > 0)) {
        return [key, "目盛間隔には正の数を入力してください。"];
      }
    }
    return null;
  }

  function publish(origin, group) {
    sync(origin);
    // Presets add trusted values to a committed figure, including figures imported
    // with dimensions outside the bounds of the manual controls.
    const issue = group === "style" || group === "text-sizes" ? null : validate(group);
    if (issue) {
      rejectChange(issue[1],issue[0],group);
      return;
    }
    try {
      const next = { ...draft };
      onChange(next,group);
      current = next;
      if (group === "size") aspectRatio = next.widthMm / next.heightMm;
      for (const [key, [low,high]] of Object.entries(verticalRanges)) {
        if (next[low] != null) manualRanges[key] = [next[low],next[high]];
      }
      for (const key of tickFields) if (next[key] != null) manualSteps[key] = next[key];
      setError();
      syncStyle();
    } catch (error) {
      rejectChange(error instanceof Error ? error.message : "図の設定を確認してください。", origin?.dataset.key, group);
    }
  }

  function setDimension(key, value) {
    draft[key] = value;
    if (Number.isFinite(value) && lockAspect) {
      if (key === "widthMm") draft.heightMm = Number((value / aspectRatio).toFixed(3));
      else draft.widthMm = Number((value * aspectRatio).toFixed(3));
    }
  }

  function applySizePreset() {
    const preset = sizePresets.find(item => item.id === templateSelect.value);
    if (!preset) return;
    const { widthMm, heightMm, typography } = preset;
    draft = { ...current };
    if (matchesSizePreset(current,preset)) {
      setError();
      sync();
      syncStyle();
      return;
    }
    if (heightMm === undefined) {
      if (widthMm !== current.widthMm) setDimension("widthMm", widthMm);
    } else {
      draft.widthMm = widthMm;
      draft.heightMm = heightMm;
    }
    Object.assign(draft,typography);
    if (typography && draft.layoutFontSizePt !== null) draft.layoutFontSizePt = draft.fontSizePt;
    publish(templateSelect,"size");
  }

  function handleInput(el) {
    if (!el.matches("[data-key],[data-range]") || el.disabled) return;
    const key = el.dataset.key || el.dataset.range;
    const value = el.type === "range" || el.type === "number" ? numberValue(el)
      : key === "legendColumns" ? Number(el.value) : el.value;
    if(key==="fontSizePt"&&draft.fontLayoutMode!=="auto"&&draft.layoutFontSizePt==null
      &&Number.isFinite(value)&&value!==current.fontSizePt){
      draft.layoutFontSizePt=current.fontSizePt;
    }
    const spec = overrideFields.get(key);
    if (spec) {
      if (spec.group === "textSizes" && draft.fontLayoutMode !== "auto" && draft.layoutFontSizePt == null)
        draft.layoutFontSizePt = current.fontSizePt;
      draft[spec.group] = {...draft[spec.group], [spec.part]:value};
    } else if (key === "widthMm" || key === "heightMm") setDimension(key, value);
    else draft[key] = value;
    publish(el);
  }

  container.addEventListener("input", e => {
    if (e.isComposing || e.target.tagName === "SELECT") return;
    handleInput(e.target);
  });
  container.addEventListener("compositionend", e => handleInput(e.target));
  container.addEventListener("change", e => {
    const el = e.target;
    if (el === templateSelect) { applySizePreset(); return; }
    if (el === styleSelect) {
      const style = figureStyles.find(item => item.id === el.value);
      if (style && style.id !== matchFigureStyle(current)) {
        draft = { ...current, ...style.settings };
        if (draft.layoutFontSizePt !== null) draft.layoutFontSizePt = draft.fontSizePt;
        publish(el,"style");
      } else syncStyle();
      return;
    }
    if (el.tagName === "SELECT") { handleInput(el); return; }
    if (!el.matches("[data-toggle]")) return;
    const key = el.dataset.toggle;
    if (key === "aspect") {
      lockAspect = el.checked;
      aspectRatio = current.widthMm / current.heightMm;
      return;
    }
    if (Object.hasOwn(verticalRanges,key)) {
      const [low,high] = verticalRanges[key];
      [draft[low],draft[high]] = el.checked ? [null,null] : manualRanges[key] ?? autoRanges[key] ?? [0,1];
    } else if (tickFields.includes(key)) {
      draft[key] = el.checked ? null : manualSteps[key];
    } else draft[key] = el.checked;
    publish(el);
  });
  container.addEventListener("click", e => {
    const button = e.target.closest("button");
    if (!button || !container.contains(button)) return;
    if (button.dataset.inherit) {
      const {group,part} = overrideFields.get(button.dataset.inherit);
      const overrides = {...current[group]};
      delete overrides[part];
      draft = {...current,[group]:overrides};
      publish(button);
      if (e.detail === 0) keyInputs.get(button.dataset.inherit).focus({preventScroll:true});
      return;
    }
    if (button === textSizesReset) {
      draft = { ...current, textSizes:{} };
      publish(button,"text-sizes");
      if (button.disabled && e.detail === 0) keyInputs.get("fontSizePt").focus({preventScroll:true});
      return;
    }
    if (button.dataset.choice === "fontLayout") {
      if (button.getAttribute("aria-pressed") === "true") return;
      const choice = button.dataset.value;
      draft = {
        ...current,
        layoutFontSizePt: choice === "auto" ? null : current.layoutFontSizePt ?? current.fontSizePt,
        fontLayoutMode: choice,
      };
      publish(button,"font-layout");
      return;
    }
    if (button.dataset.choice) {
      draft[button.dataset.choice] = button.dataset.value;
    } else if (button.hasAttribute("data-reset")) {
      const scope = resetScope.value;
      for (const key of resetScopes[scope]) draft[key] = base[key];
      if (scope === "axis") {
        readManualAxes(base);
        draft.axisWidths = {};
        draft.textSizes = Object.fromEntries(Object.entries(draft.textSizes ?? {})
          .filter(([key])=>key === "title" || key === "legend"));
      }
      if (scope === "type" || scope === "basic") draft.textSizes = {};
      if (scope === "basic") {
        draft.axisWidths = {};
        for (const key of Object.keys(verticalRanges)) manualRanges[key] = null;
        manualSteps.y2Step = base.y2Step ?? 1;
      }
      if (scope === "paper" || scope === "basic") { lockAspect = false; aspectRatio = base.widthMm/base.heightMm; }
    } else return;
    publish(button);
  });
  sync();
  syncStyle();

  function setTarget(role, {appearance = false} = {}) {
    if (!targetPanels.has(role)) role = "figure";
    if (role === "y2" && !hasSecondaryAxis()) role = "y";
    const panel = targetPanels.get(role);
    if (appearance) {
      const options = panel.querySelector(`[data-disclosure="${role}-appearance"]`);
      if (options) options.open = true;
    }
    if (role === target) return;
    target = role;
    for (const [key, group] of targetPanels) group.hidden = key !== role;
    for (const {home,control} of sharedControls) {
      const slot = panel.querySelector(`[data-slot="${home.dataset.home}"]`) ?? home;
      if (control.parentElement !== slot) slot.append(control);
      if (home.dataset.home === "widthMm" || home.dataset.home === "heightMm") {
        const label = control.querySelector("label");
        const shortName = home.dataset.home === "widthMm" ? "幅" : "高さ";
        label.textContent = slot === home ? shortName : "図の"+shortName;
      }
    }
    draft = {...current};
    setError(); sync(); syncStyle();
  }

  function setAxisState() {
    if (!hasSecondaryAxis()) {
      for (const key of secondAxisFields) draft[key] = current[key];
      draft.y2LabelDirection = current.y2LabelDirection;
      if (secondAxisFields.some(key => keyInputs.get(key).hasAttribute("aria-invalid"))) setError();
      autoRanges.y2Auto = null;
      if (target === "y2") setTarget("y");
    }
    sync();
  }

  function setAutoRange(key,min,max) {
    const range = Number.isFinite(min) && Number.isFinite(max) && min < max ? [min,max] : null;
    autoRanges[key] = range;
    const [low,high] = verticalRanges[key];
    [low,high].forEach((part,i) => {
      const hint = range ? String(Number(range[i].toPrecision(7))) : "自動";
      if (keyInputs.get(part).placeholder !== hint) keyInputs.get(part).placeholder = hint;
    });
  }
  return {
    setTarget,
    getSettings: () => ({ ...current }),
    setPlotSize(width,height) {
      plotSize.hidden = !Number.isFinite(width) || !Number.isFinite(height);
      if (!plotSize.hidden) {
        const text = `描画枠 ${Number(width.toFixed(1))} × ${Number(height.toFixed(1))} mm`;
        if (plotSize.textContent !== text) plotSize.textContent = text;
      }
    },
    setSettings(next) {
      current = { ...base, ...next }; draft = { ...current };
      readManualAxes(current);
      aspectRatio = current.widthMm / current.heightMm;
      setError(); sync(); syncStyle();
    },
    setAutoRange(min,max) {
      setAutoRange("yAuto",min,max);
    },
    setSecondAutoRange(min,max) {
      setAutoRange("y2Auto",min,max);
    },
    setSecondaryAxis(value) {
      if (value === secondaryAxis) return;
      secondaryAxis = value;
      setAxisState();
    },
    openAxis({secondary = false} = {}) {
      setTarget(secondary && hasSecondaryAxis() ? "y2" : "x");
      keyInputs.get(target+"Label").focus();
    },
    openFont() {
      setTarget("figure");
      keyInputs.get("fontSizePt").focus();
    },
    setLayoutWarning(message) {
      if (layoutWarning.textContent !== message) layoutWarning.textContent = message;
      layoutWarning.hidden = !message;
    },
    setCategorical(value) {
      if (value === categorical) return;
      categorical = value;
      setAxisState();
    }
  };
}

