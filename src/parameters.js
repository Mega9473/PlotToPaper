import { analyzeFormula,defaultParameterValue } from "./math.js";

const displayName = name => name === "lambda" ? "λ" : name;

export function mountParameters(expressionField, variableKey) {
  const doc = expressionField.ownerDocument;
  const axis = doc.getElementById("independent");
  const editor = doc.getElementById("parameter-editor");
  const fields = doc.getElementById("parameter-fields");
  const hint = doc.getElementById("parameter-hint");
  const defaultHint = hint.textContent;
  hint.setAttribute("role", "status");
  const squareKey = doc.querySelector('#basic-keys [data-insert="^2"]');
  const powerKey = doc.querySelector('#basic-keys [data-insert="^"]');
  const rows = new Map();
  let values = Object.create(null);

  function setAxisKey(independent) {
    const symbol = displayName(independent);
    expressionField.dataset.independent = symbol;
    expressionField.placeholder = `a${symbol}^2 + b`;
    variableKey.dataset.insert = symbol;
    variableKey.textContent = symbol;
    variableKey.title = `横軸の変数 ${symbol}`;
    variableKey.setAttribute("aria-label", variableKey.title);
    squareKey.textContent = symbol + "²";
    powerKey.textContent = symbol + "ⁿ";
  }

  function createRow(name) {
    const label = doc.createElement("label");
    label.className = "parameter-field";
    const symbol = doc.createElement("span");
    symbol.className = "parameter-name";
    symbol.textContent = displayName(name) + " =";
    symbol.title = displayName(name);
    const input = doc.createElement("input");
    input.type = "text";
    input.dataset.parameter = name;
    input.className = "parameter-value";
    input.autocomplete = "off";
    input.autocapitalize = "off";
    input.spellcheck = false;
    input.maxLength = 500;
    input.value = String(values[name] ?? defaultParameterValue(name));
    input.setAttribute("aria-label", displayName(name) + " の値または式");
    input.setAttribute("aria-describedby", "parameter-hint");
    label.append(symbol, input);
    return label;
  }

  function render(names, error = "") {
    const wanted = new Set(names);
    for (const [name, row] of rows) {
      if (!wanted.has(name)) {
        row.remove();
        rows.delete(name);
      }
    }
    const editingValue = fields.contains(doc.activeElement);
    names.forEach((name, index) => {
      let row = rows.get(name);
      if (!row) {
        row = createRow(name);
        rows.set(name, row);
        fields.append(row);
      }
      if (!editingValue && fields.children[index] !== row) {
        fields.insertBefore(row, fields.children[index]);
      }
    });
    const message = error || defaultHint;
    if (hint.textContent !== message) hint.textContent = message;
    hint.classList.toggle("form-error", Boolean(error));
    fields.hidden = !names.length;
    editor.hidden = !names.length && !error;
  }

  function refresh() {
    if (!expressionField.value.trim()) {
      render([]);
      return;
    }
    try {
      if (!axis.value.trim()) throw Error("横軸の変数を入力してください。");
      const {names} = analyzeFormula(expressionField.value, axis.value, values);
      render(names);
    } catch (error) {
      render([], error.message);
    }
  }

  function axisChanged() {
    try {
      const {independent} = analyzeFormula("0", axis.value);
      setAxisKey(independent);
    } catch {}
    refresh();
  }

  fields.addEventListener("input", event => {
    const name = event.target.dataset.parameter;
    if (name) {
      values[name] = event.target.value;
      refresh();
    }
  });
  expressionField.addEventListener("input", refresh);
  axis.addEventListener("input", axisChanged);
  axis.addEventListener("focus", () => axis.select());

  function load(independent = "x", parameters = {}) {
    values = Object.assign(Object.create(null), parameters);
    rows.clear();
    fields.replaceChildren();
    axis.value = displayName(independent);
    setAxisKey(independent);
    refresh();
  }

  function read({focusErrors = true} = {}) {
    if (!axis.value.trim()) throw Error("横軸の変数を入力してください。");
    const {names, independent} = analyzeFormula(expressionField.value, axis.value, values);
    render(names);
    const parameters = Object.create(null);
    for (const name of names) {
      const input = rows.get(name).querySelector("input");
      const raw = input.value.trim();
      if (!raw) {
        if (focusErrors) input.focus();
        throw Error(`${displayName(name)} に数値または式を入力してください。`);
      }
      const decimal = raw.normalize("NFKC").replace(/−/g, "-");
      if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(decimal)) {
        const value = Number(decimal);
        if (!Number.isFinite(value)) throw Error(`${displayName(name)} に有限の数値を指定してください。`);
        parameters[name] = value;
      } else {
        parameters[name] = raw;
      }
    }
    return {independent, parameters};
  }

  function captureState() {
    return {axis:axis.value, key:expressionField.dataset.independent, values:{...values}};
  }

  function restoreState(state) {
    load(state.key, state.values);
    if (axis.value !== state.axis) {
      axis.value = state.axis;
      axisChanged();
    }
  }

  return {load, read, captureState, restoreState};
}
