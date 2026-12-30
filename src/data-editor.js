import { inspectDataTable, parseStatData, parseXYData } from "./input.js";

// A large source still belongs to the series, but doesn't need a full textarea copy.
const EDITABLE_SOURCE_CHARS = 100_000;
const STAT_EXAMPLES = {
  bar: "群,値\nA,2.1\nB,3.2",
  box: "群,測定値\nA,2.1\nB,3.2",
  emm: "群,emmean,lower.CL,upper.CL\nA,2.1,1.8,2.4\nB,3.0,2.7,3.3",
};
const GROUP_NAMES = /^(?:group(?:name)?|factor|condition|treatment|category|群(?:名)?|条件|グループ|カテゴリ)$/;
const VALUE_NAMES = /^(?:value|measurement|observation|response|mean|height|測定値|観測値|平均値?|値)$/;
const EMM_NAMES = /^(?:emmean|emm|lsmean|estimatedmarginalmean|estimate|mean|推定周辺平均|推定値)$/;
const LOWER_NAMES = /^(?:lower(?:cl|ci|limit)?|low|lcl|asymplcl|cilower|conf(?:int)?low|信頼区間の?下限|下限)$/;
const UPPER_NAMES = /^(?:upper(?:cl|ci|limit)?|high|ucl|asympucl|ciupper|conf(?:int)?high|信頼区間の?上限|上限)$/;

function selectedIndex(select) {
  return select.value === "" ? undefined : Number(select.value);
}

export function mountDataEditor(textarea) {
  const doc = textarea.ownerDocument;
  const get = id => doc.getElementById(id);
  const chartKind = get("data-chart-kind"), mode = get("data-mode"), header = get("header-mode"), rate = get("sample-rate");
  const startRowInput = get("data-start-row"), sourceOptions = get("data-source-options");
  const headerRowOption = header.querySelector('option[value="yes"]');
  const xColumn = get("x-column"), yColumn = get("y-column");
  const groupColumn = get("group-column"), lowerColumn = get("lower-column"), upperColumn = get("upper-column");
  const columnFields = [xColumn, yColumn, groupColumn, lowerColumn, upperColumn];
  const barIntervals = get("bar-intervals");
  const summary = get("data-table-summary"), preview = get("data-preview"), error = get("data-inspect-error");
  const sourceMeta = get("data-source-meta"), dataEntry = get("data-entry");
  const fileStatus = get("data-source-name"), plotStatus = get("data-plot-count");
  const samplePlaceholder = textarea.placeholder;
  let table = null, inspectedText = "", inspectedHeader = "auto", inspectedStartRow;
  let originalText = null, displayedText = "", fileName = "";
  let pinnedMode = false, committed = false;

  function usesIntervals() {
    return chartKind.value === "emm" || chartKind.value === "bar" && barIntervals.checked;
  }

  function placeDataEntry(inDetails = Boolean(fileName)) {
    if (inDetails) {
      if (dataEntry.parentElement === sourceOptions) return;
      sourceOptions.append(dataEntry);
      sourceOptions.open = false;
    } else if (dataEntry.nextElementSibling !== sourceOptions) {
      sourceOptions.before(dataEntry);
    }
  }

  function sourceText() {
    const current = textarea.value;
    return originalText !== null && current === displayedText ? originalText : current;
  }

  function sourceStartRow() {
    if (startRowInput.validity.badInput) return NaN;
    if (startRowInput.value === "") return undefined;
    const row = startRowInput.valueAsNumber;
    return Number.isSafeInteger(row) && row >= 1 ? row : NaN;
  }

  function renderSourceInfo(buffered) {
    fileStatus.textContent = fileName || (buffered ? "読み込んだ表" : "");
    fileStatus.title = fileStatus.textContent;
    fileStatus.hidden = !fileStatus.textContent;
    textarea.placeholder = buffered ? "別の表を貼り付けて入れ替える" : STAT_EXAMPLES[chartKind.value] ?? samplePlaceholder;
  }

  function setSource(text, name) {
    const buffered = text.length > EDITABLE_SOURCE_CHARS;
    originalText = text;
    fileName = name ?? "";
    textarea.value = buffered ? "" : text;
    displayedText = textarea.value;
    renderSourceInfo(buffered);
  }

  function showPlotted(result) {
    const plotted = result?.drawn ?? result?.points?.length ?? 0;
    const original = result?.sourceCount ?? plotted;
    if (result?.groups) {
      plotStatus.textContent = `${result.groups.length.toLocaleString()} 群を描画`;
      const outliers = result.groups.reduce((sum, group) => sum + (group.outlierCount ?? 0), 0);
      const marks = result.groups.reduce((sum, group) => sum + (group.outliers?.length ?? 0), 0);
      if (marks < outliers) plotStatus.textContent += ` · 外れ値 ${outliers.toLocaleString()} 点のうち ${marks.toLocaleString()} 点を表示`;
    } else {
      const available = result?.inRange ?? original;
      plotStatus.textContent = original > plotted
        ? `全${original.toLocaleString()}点`+(available===original?"":` · 範囲内${available.toLocaleString()}点`)+
          (available>plotted?` · ${plotted.toLocaleString()}点に間引いて描画`:" · 間引きなし")
        : "";
    }
    plotStatus.hidden = !plotStatus.textContent;
  }

  function clearPlotted() {
    committed = false;
    showPlotted(null);
  }

  function setColumnOptions(select, labels, selected) {
    const options = doc.createDocumentFragment();
    labels.forEach((label, i) => {
      const option = doc.createElement("option");
      option.value = String(i);
      option.textContent = label;
      options.append(option);
    });
    select.replaceChildren(options);
    select.value = String(selected);
    select.disabled = !labels.length;
  }

  function columnOptions(select, columns, selected) {
    const labels = columns.map((name, i) => name === "列 " + (i + 1) ? name : (i + 1) + " · " + name);
    setColumnOptions(select, labels, selected);
  }

  function renderPreview() {
    const categorical = chartKind.value !== "xy";
    const emm = chartKind.value === "emm";
    const bar = chartKind.value === "bar";
    const intervals = usesIntervals();
    const sampled = !categorical && mode.value === "sampled";
    get("data-mode-label").hidden = categorical;
    get("data-rate-label").hidden = !sampled;
    get("data-x-label").hidden = categorical || sampled;
    get("data-group-label").hidden = !categorical;
    get("data-bar-intervals-label").hidden = !bar;
    get("data-lower-label").hidden = !intervals;
    get("data-upper-label").hidden = !intervals;
    get("data-lower-heading").textContent = bar ? "エラーバーの下限" : "信頼区間の下限";
    get("data-upper-heading").textContent = bar ? "エラーバーの上限" : "信頼区間の上限";
    get("data-y-label").textContent = emm ? "推定周辺平均の列" : bar ? "棒の値の列" : categorical ? "測定値の列" : "縦軸の列";
    get("data-fit-label").hidden = categorical;
    const columnCount = table?.columns.length ?? 0;
    const x = Number(xColumn.value), y = Number(yColumn.value);
    const otherChannel = columnCount > (sampled || x === y ? 1 : 2);
    get("new-data-channel").hidden = categorical || !committed || !otherChannel;
    get("data-mapping").hidden = !columnCount;
    preview.hidden = !columnCount;
    preview.replaceChildren();
    summary.textContent = table ? table.rowCount.toLocaleString() + " 行 × " + columnCount + " 列" : "";
    sourceMeta.hidden = fileStatus.hidden && !summary.textContent;
    if (!table) return;

    const grid = doc.createElement("table");
    const heading = grid.createTHead().insertRow();
    function addHeading(label, axis) {
      const th = doc.createElement("th");
      th.scope = "col";
      if (axis) {
        const mark = doc.createElement("span");
        mark.className = "preview-axis";
        mark.textContent = axis;
        th.append(mark);
        th.className = "mapped";
      }
      th.append(doc.createTextNode(label));
      th.title = label;
      heading.append(th);
    }
    addHeading("行");
    heading.firstElementChild.title = "元の表の行番号";
    if (sampled) addHeading("時間 (s)", "X");
    const roles = categorical ? [[groupColumn, "群"], [yColumn, emm ? "EMM" : "値"]] : [[yColumn, "Y"]];
    if (intervals) roles.push([lowerColumn, "下限"], [upperColumn, "上限"]);
    if (!categorical && !sampled) roles.unshift([xColumn, "X"]);
    const columnRoles = new Map();
    for (const [select, label] of roles) {
      const index = selectedIndex(select);
      if (index === undefined) continue;
      const existing = columnRoles.get(index);
      columnRoles.set(index, existing ? `${existing}/${label}` : label);
    }
    const selected = [...columnRoles.keys()];
    const columns = table.columns.map((_, index) => index);
    const order = [...selected, ...columns.filter(index => !columnRoles.has(index))];
    for (const index of order) {
      const name = table.columns[index];
      addHeading(name === "列 " + (index + 1) ? name : (index + 1) + " · " + name, columnRoles.get(index));
    }
    const body = grid.createTBody();
    const hz = rate.valueAsNumber;
    table.preview.forEach((fields, index) => {
      const row = body.insertRow();
      const rowNumber = doc.createElement("th");
      rowNumber.scope = "row";
      rowNumber.textContent = table.previewLineNumbers[index];
      row.append(rowNumber);
      if (sampled) {
        const cell = row.insertCell();
        const seconds = index / hz;
        cell.textContent = hz > 0 && Number.isFinite(seconds) ? String(Number(seconds.toPrecision(8))) : "—";
        cell.className = "mapped";
      }
      for (const i of order) {
        const cell = row.insertCell();
        cell.textContent = fields[i] || "";
        cell.title = cell.textContent;
        if (columnRoles.has(i)) cell.className = "mapped";
      }
    });
    preview.append(grid);
  }

  function applyStatColumns(columns, mapping) {
    const emm = chartKind.value === "emm";
    const roles = [
      [groupColumn, "groupColumn", GROUP_NAMES],
      [yColumn, "yColumn", emm ? EMM_NAMES : VALUE_NAMES],
    ];
    if (usesIntervals()) {
      roles.push([lowerColumn, "lowerColumn", LOWER_NAMES], [upperColumn, "upperColumn", UPPER_NAMES]);
    } else {
      columnOptions(lowerColumn, [], -1);
      columnOptions(upperColumn, [], -1);
    }
    const names = columns.map(name => name.normalize("NFKC").toLowerCase().replace(/[^\p{L}\d]/gu, ""));
    const used = new Set();
    const indices = roles.map(([select, key]) => {
      const index = mapping ? mapping[key] : selectedIndex(select);
      if (!Number.isInteger(index) || index < 0 || index >= columns.length || used.has(index)) return undefined;
      used.add(index);
      return index;
    });
    // Match recognizable headings before allocating any unused columns in table order.
    roles.forEach(([,, pattern], i) => {
      if (indices[i] !== undefined) return;
      const index = names.findIndex((name, column) => !used.has(column) && pattern.test(name));
      if (index === -1) return;
      indices[i] = index;
      used.add(index);
    });
    roles.forEach(([select], i) => {
      const index = indices[i] ?? names.findIndex((_, column) => !used.has(column));
      used.add(index);
      columnOptions(select, columns, index);
    });
  }

  function applyTable(next, mapping) {
    const columns = next?.columns ?? [];
    const x = mapping?.xColumn ?? (Number(xColumn.value) || 0);
    table = next;
    if (!pinnedMode) mode.value = columns.length === 1 ? "sampled" : "columns";
    columnOptions(xColumn, columns, x < columns.length ? x : 0);
    if (chartKind.value === "xy") {
      const y = mapping?.yColumn ?? selectedIndex(yColumn) ?? 1;
      columnOptions(yColumn, columns, y < columns.length ? y : Math.min(1, columns.length - 1));
    } else {
      applyStatColumns(columns, mapping);
    }
    renderPreview();
  }

  function updateSourceControls(text, row) {
    const hasSource = Boolean(text.trim());
    sourceOptions.hidden = !hasSource && dataEntry.parentElement !== sourceOptions;
    headerRowOption.textContent = row === undefined ? "1 行目" : "直前の行";
    startRowInput.setAttribute("aria-invalid", String(Number.isNaN(row)));
    return hasSource;
  }

  function inspect(mapping, prepared = null) {
    inspectedText = sourceText();
    inspectedHeader = header.value;
    inspectedStartRow = sourceStartRow();
    const hasSource = updateSourceControls(inspectedText, inspectedStartRow);
    error.hidden = true;
    error.textContent = "";
    let next = prepared;
    if (hasSource && !next) {
      try {
        if (Number.isNaN(inspectedStartRow)) {
          sourceOptions.open = true;
          throw Error("データ開始行は 1 以上の整数で入力してください");
        }
        next = inspectDataTable(inspectedText, inspectedHeader, inspectedStartRow);
      } catch (cause) {
        table = null;
        error.textContent = cause.message;
        error.hidden = false;
        renderPreview();
        return;
      }
    }
    applyTable(next, mapping);
  }

  textarea.addEventListener("input", () => {
    const text = textarea.value;
    originalText = null;
    fileName = "";
    if (text.length > EDITABLE_SOURCE_CHARS) setSource(text, "");
    else renderSourceInfo(false);
    clearPlotted();
    inspect();
  });
  header.addEventListener("change", () => { clearPlotted(); inspect(); });
  startRowInput.addEventListener("input", () => { clearPlotted(); inspect(); });
  chartKind.addEventListener("change", () => {
    clearPlotted();
    barIntervals.checked = false;
    renderSourceInfo(originalText?.length > EDITABLE_SOURCE_CHARS);
    applyTable(table, chartKind.value === "xy" ? {yColumn:1} : {});
  });
  barIntervals.addEventListener("change", () => {
    clearPlotted();
    if (barIntervals.checked) applyTable(table);
    else renderPreview();
  });
  mode.addEventListener("change", () => { clearPlotted(); pinnedMode = true; renderPreview(); });
  for (const select of columnFields) {
    select.addEventListener("change", () => { clearPlotted(); renderPreview(); });
  }
  rate.addEventListener("input", () => { clearPlotted(); renderPreview(); });

  function load(text = "", mapping, isCommitted = true, {fileName = "", plot = null} = {}) {
    const kind = mapping?.mode;
    chartKind.value = Object.hasOwn(STAT_EXAMPLES, kind) ? kind : "xy";
    barIntervals.checked = kind === "bar" && Number.isInteger(mapping?.lowerColumn) && Number.isInteger(mapping?.upperColumn);
    setSource(text,fileName);
    placeDataEntry();
    header.value = mapping?.header ?? "auto";
    startRowInput.value = mapping?.startRow ?? "";
    mode.value = kind === "sampled" ? "sampled" : "columns";
    pinnedMode = kind === "sampled" || kind === "columns";
    committed = !!text && isCommitted;
    rate.value = mapping?.sampleRate ?? "";
    const columns = chartKind.value === "xy" ? {xColumn:mapping?.xColumn ?? 0, yColumn:mapping?.yColumn ?? 1} : mapping;
    inspect(columns);
    showPlotted(plot);
  }

  function setSourceText(text, name = "", startRow, kind = "xy") {
    const next = inspectDataTable(text, header.value, startRow);
    chartKind.value = Object.hasOwn(STAT_EXAMPLES, kind) ? kind : "xy";
    barIntervals.checked = false;
    setSource(text,name);
    placeDataEntry();
    if (fileName) sourceOptions.open = false;
    startRowInput.value = startRow ?? "";
    clearPlotted();
    inspect(chartKind.value === "xy" ? {xColumn:0, yColumn:1} : {}, next);
    return next;
  }

  function captureState() {
    return {
      text: sourceText(), fileName, chartKind: chartKind.value, mode: mode.value, pinnedMode,
      header: header.value, startRow: startRowInput.value, sampleRate: rate.value,
      intervals: barIntervals.checked, fit: get("data-fit").checked,
      detailsOpen: sourceOptions.open, entryInDetails: dataEntry.parentElement === sourceOptions,
      columns: columnFields.map(select => ({
        value: select.value, labels: Array.from(select.options, option => option.textContent),
      })),
      table, inspectedText, inspectedHeader, inspectedStartRow,
      inspectError: error.hidden ? "" : error.textContent,
      committed, plotNotice: plotStatus.hidden ? "" : plotStatus.textContent,
    };
  }

  function restoreState(state, plot = null) {
    chartKind.value = state.chartKind;
    mode.value = state.mode;
    pinnedMode = state.pinnedMode;
    header.value = state.header;
    startRowInput.value = state.startRow;
    rate.value = state.sampleRate;
    barIntervals.checked = state.intervals;
    get("data-fit").checked = state.fit;
    setSource(state.text, state.fileName);
    placeDataEntry(state.entryInDetails);
    sourceOptions.open = state.detailsOpen;

    // Restore draft selections even when a source or mapping is temporarily invalid.
    columnFields.forEach((select, i) => {
      const {labels, value} = state.columns[i];
      setColumnOptions(select, labels, value);
    });
    table = state.table;
    inspectedText = state.inspectedText;
    inspectedHeader = state.inspectedHeader;
    inspectedStartRow = state.inspectedStartRow;
    committed = state.committed;
    updateSourceControls(state.text, sourceStartRow());
    error.textContent = state.inspectError;
    error.hidden = !state.inspectError;
    renderPreview();

    if (plot && committed) showPlotted(plot);
    else {
      plotStatus.textContent = committed ? state.plotNotice : "";
      plotStatus.hidden = !plotStatus.textContent;
    }
  }

  function read() {
    const text = sourceText();
    const startRow = sourceStartRow();
    if (text !== inspectedText || header.value !== inspectedHeader || !Object.is(startRow, inspectedStartRow)) inspect();
    if (!error.hidden) throw Error(error.textContent);
    const mapping = { header: header.value, yColumn: selectedIndex(yColumn) };
    if (startRow !== undefined) mapping.startRow = startRow;
    if (chartKind.value !== "xy") {
      mapping.mode = chartKind.value;
      mapping.groupColumn = selectedIndex(groupColumn);
      if (usesIntervals()) {
        mapping.lowerColumn = selectedIndex(lowerColumn);
        mapping.upperColumn = selectedIndex(upperColumn);
        if (mapping.mode === "bar" && (mapping.lowerColumn === undefined || mapping.upperColumn === undefined)) {
          throw Error("エラーバーを付けるには下限と上限の列を選んでください。");
        }
      }
      return parseStatData(text, mapping);
    }
    mapping.mode = mode.value;
    if (mode.value === "sampled") mapping.sampleRate = rate.valueAsNumber;
    else mapping.xColumn = Number(xColumn.value);
    return parseXYData(text, mapping);
  }

  load();
  return {load, read, setSourceText, sourceText, showPlotted, captureState, restoreState};
}
