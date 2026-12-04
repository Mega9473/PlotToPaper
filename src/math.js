const functions = new Map([
  ...['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'sinh', 'cosh', 'tanh',
    'abs', 'sqrt', 'cbrt', 'exp', 'log', 'log10', 'log2', 'floor', 'ceil',
    'round', 'sign'].map(name => [name, [Math[name], 1]]),
  ['ln', [Math.log, 1]], ['min', [Math.min, 2]], ['max', [Math.max, 2]],
  ['pow', [Math.pow, 2]], ['atan2', [Math.atan2, 2]],
]);
export const formulaFunctionNames = Object.freeze([...functions.keys()]);
const aliases = new Map([
  ['alpha','α'], ['beta','β'], ['gamma','γ'], ['delta','δ'], ['epsilon','ε'],
  ['zeta','ζ'], ['eta','η'], ['theta','θ'], ['iota','ι'], ['kappa','κ'],
  ['λ','lambda'], ['mu','μ'], ['nu','ν'], ['xi','ξ'], ['omicron','ο'],
  ['π','pi'], ['rho','ρ'], ['sigma','σ'], ['tau','τ'], ['upsilon','υ'],
  ['phi','φ'], ['chi','χ'], ['psi','ψ'], ['omega','ω'], ['ς','σ'],
  ['x_min','xmin'], ['x_max','xmax']
]);
const words = [...functions.keys(), ...aliases.keys(), 'lambda', 'xmin', 'xmax', 'pi']
  .sort((a,b) => b.length-a.length).join('|');
const letter = /^[a-zα-ω]/u;

function normalized(text) {
  return text.replace(/²/g,'^2').replace(/³/g,'^3').normalize('NFKC').toLowerCase()
    .replace(/√/g,'sqrt').replace(/−/g,'-').replace(/[×·⋅]/g,'*').replace(/÷/g,'/').replace(/\*\*/g,'^');
}

function tokenize(expression) {
  if (typeof expression !== 'string' || !expression.trim()) throw new Error('式を入力してください。');
  if (expression.length > 512) throw new Error('式は512文字以内で入力してください。');
  const input = normalized(expression);
  // Known names stay intact; adjacent single letters are separate factors (ax²).
  const pattern = new RegExp('\\s+|(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:e[+-]?\\d+)?|'
    + words + '|[a-zα-ω]|[+\\-*/^(),]', 'guy');
  const tokens = [];
  for (let pos = 0; pos < input.length;) {
    pattern.lastIndex = pos;
    const match = pattern.exec(input);
    if (!match) throw new Error('式の「' + input[pos] + '」は使用できません。');
    pos = pattern.lastIndex;
    let token = aliases.get(match[0]) ?? match[0];
    if (letter.test(token) && !functions.has(token)) {
      const suffix = input.slice(pos).match(/^(?:_[a-zα-ω0-9]+|\d+)/u)?.[0];
      if (suffix) { token += suffix; pos += suffix.length; }
    }
    if (token.trim()) tokens.push(token);
  }
  return tokens;
}

export function endsWithFormulaFunction(prefix) {
  const body = prefix.split(/[=＝]/u).at(-1);
  if (!body.trim()) return false;
  try {
    return functions.has(tokenize(body).at(-1));
  } catch {
    return false;
  }
}

export function repairFunctionCalls(expression) {
  if (typeof expression !== 'string') return expression;
  return expression.replace(/\s*[*×·⋅＊]\s*([（(])/gu, (sequence, parenthesis, index) =>
    endsWithFormulaFunction(expression.slice(0,index)) ? parenthesis : sequence);
}

// Parse arithmetic only; the symbol list comes from exactly the tokens used for evaluation.
function parseMath(expression) {
  const tokens = tokenize(expression);
  const symbols = new Set();
  let pos = 0;
  const peek = () => tokens[pos];
  function expect(token) {
    if (peek() !== token) throw new Error('式に「' + token + '」が必要です。');
    pos++;
  }
  function atom() {
    const token = tokens[pos++];
    if (token === '(') {
      const body = sum();
      expect(')');
      return body;
    }
    if (token && /^[\d.]/.test(token)) {
      const n = Number(token);
      if (!Number.isFinite(n)) throw new Error('式の数値が大きすぎます。');
      return () => n;
    }
    if (functions.has(token)) {
      const [fn, arity] = functions.get(token);
      // Older keypad edits could insert a multiplication sign before a function's arguments.
      if (peek() === '*' && tokens[pos + 1] === '(') pos++;
      expect('(');
      const first = sum();
      if (arity === 1) {
        expect(')');
        return env => fn(first(env));
      }
      expect(',');
      const second = sum();
      expect(')');
      return env => fn(first(env), second(env));
    }
    if (token && letter.test(token)) {
      symbols.add(token);
      return env => env[token];
    }
    throw new Error('数値、変数、または括弧で囲った式を入力してください。');
  }
  function power() {
    const base = atom();
    if (peek() !== '^') return base;
    pos++;
    const exponent = unary();
    return env => base(env) ** exponent(env);
  }
  function unary() {
    if (peek() === '+') { pos++; return unary(); }
    if (peek() === '-') {
      pos++;
      const value = unary();
      return env => -value(env);
    }
    return power();
  }
  function product() {
    let value = unary();
    while (peek()) {
      const op = peek();
      // Multiplication covers conventional notation such as 2x and 2(pi*x).
      if (op === '*' || op === '/') pos++;
      else if (op !== '(' && !letter.test(op)) break;
      const left = value;
      const right = unary();
      value = op === '/' ? env => left(env) / right(env) : env => left(env) * right(env);
    }
    return value;
  }
  function sum() {
    let value = product();
    while (peek() === '+' || peek() === '-') {
      const op = tokens[pos++];
      const left = value;
      const right = product();
      value = op === '+' ? env => left(env) + right(env) : env => left(env) - right(env);
    }
    return value;
  }
  const evaluate = sum();
  if (pos !== tokens.length) throw new Error('式の「' + peek() + '」の前後を確認してください。');
  return {evaluate, symbols: [...symbols]};
}

export function compileExpression(expression) {
  return parseMath(expression).evaluate;
}

function symbolName(input) {
  if (typeof input !== 'string') return '';
  const [name, ...rest] = tokenize(input);
  return name && letter.test(name) && !functions.has(name) && !rest.length ? name : '';
}

function axisName(raw) {
  const name = symbolName(raw);
  if (name === 'lambda' || (/^[a-zα-ω]$/u.test(name) && name !== 'e')) return name;
  throw new Error('横軸の変数には英字またはギリシャ文字を1文字指定してください（e と π は定数です）。');
}

function formulaBody(expression, independent) {
  if (typeof expression !== 'string' || !expression.includes('=') && !expression.includes('＝')) return expression;
  if (expression.length > 512) throw new Error('式は512文字以内で入力してください。');
  const text = normalized(expression);
  const [lhs, ...rhs] = text.split('=');
  const prefix = lhs.trim();
  if (rhs.length !== 1) throw new Error('等号の右側に描画する式を入力してください。');
  const signature = /^([a-zα-ω])\s*\(\s*([a-zα-ω]+)\s*\)$/u.exec(prefix);
  if (signature) {
    if (axisName(signature[2]) !== independent) throw new Error('左辺の変数と「横軸の変数」を揃えてください。');
  } else if (prefix && !/^[a-zα-ω]$/u.test(prefix)) {
    throw new Error('等号の左側には y または f(' + independent + ') の形を指定してください。');
  }
  return rhs[0];
}

export function defaultParameterValue(name) {
  return name === 'lambda' || name === 'λ' ? 0 : 1;
}

function formulaGraph(expression, rawIndependent, rawParameters, editing) {
  const independent = axisName(rawIndependent);
  const reserved = new Set([independent, 'u', 'xmin', 'xmax', 'pi', 'e']);
  const values = new Map();
  if (!rawParameters || typeof rawParameters !== 'object' || Array.isArray(rawParameters) ||
      ![null,Object.prototype].includes(Object.getPrototypeOf(rawParameters))) {
    throw new Error('変数の割り当てを確認してください。');
  }
  for (const [rawName,value] of Object.entries(rawParameters)) {
    let name = '';
    try { name = symbolName(rawName); } catch { /* Invalid names are diagnosed below. */ }
    if (!name || reserved.has(name) || values.has(name)) {
      if (editing) continue;
      throw new Error('変数「' + rawName + '」は割り当てできない名前か、重複した名前です。');
    }
    if (!editing && !(typeof value === 'number' && Number.isFinite(value)) &&
        !(typeof value === 'string' && value.trim() && value.length <= 512)) {
      throw new Error('変数「' + name + '」に数値または式を入力してください。');
    }
    values.set(name,value);
  }
  const root = parseMath(formulaBody(expression,independent));
  const names = new Set(root.symbols.filter(name => !reserved.has(name)));
  const parameters = Object.create(null);
  const definitions = new Map();
  // Set iteration visits names appended by another definition. A shared or cyclic
  // reference only creates one editor field, even while a definition is incomplete.
  for (const name of names) {
    const value = values.has(name) ? values.get(name) : defaultParameterValue(name);
    parameters[name] = value;
    try {
      const definition = parseMath(typeof value === 'number' ? String(value) : value);
      definitions.set(name,definition);
      for (const symbol of definition.symbols) if (!reserved.has(symbol)) names.add(symbol);
    } catch (error) {
      if (!editing) throw new Error('変数「' + name + '」の式を確認してください。' + error.message);
    }
  }
  return {root, definitions, names:[...names], independent, parameters:{...parameters}};
}

export function analyzeFormula(expression, independent='x', parameters={}) {
  const graph = formulaGraph(expression,independent,parameters,true);
  return {names:graph.names,independent:graph.independent};
}

function prepareFormula(expression, independent, parameters, bounds) {
  const graph = formulaGraph(expression,independent,parameters,false);
  const env = Object.assign(Object.create(null),{pi:Math.PI,e:Math.E},bounds);
  const dynamic = new Set([graph.independent,'u']);
  // Bounds become fixed when we sample a range. File validation can check
  // constant bindings without assuming that the active range is their domain.
  if (!bounds) { dynamic.add('xmin'); dynamic.add('xmax'); }
  const visiting = new Set(), ready = new Set(), steps = [];
  function prepare(name) {
    if (ready.has(name)) return;
    if (visiting.has(name)) throw new Error('変数の割り当てが循環しています（' + [...visiting,name].join(' → ') + '）。');
    visiting.add(name);
    const {symbols,evaluate} = graph.definitions.get(name);
    for (const symbol of symbols) if (graph.definitions.has(symbol)) prepare(symbol);
    if (symbols.some(symbol => dynamic.has(symbol))) {
      dynamic.add(name);
      steps.push({name,evaluate});
    } else {
      env[name] = evaluate(env);
      if (!Number.isFinite(env[name])) throw new Error('変数「' + name + '」の値が有限になりません。');
    }
    visiting.delete(name);
    ready.add(name);
  }
  for (const name of graph.names) prepare(name);
  return {graph, env, steps};
}

export function validateFormula(expression, independent='x', parameters={}) {
  const {graph} = prepareFormula(expression,independent,parameters);
  return {names:graph.names,independent:graph.independent,parameters:graph.parameters};
}

function finite(value, name) {
  if (value === '' || value === null || !Number.isFinite(Number(value))) {
    throw new Error(name + 'には有限の数値を指定してください。');
  }
  return Number(value);
}

export function sampleFunction(spec = {}, settings = {}) {
  const xMin = finite(settings.xMin ?? -5, 'xの下限');
  const xMax = finite(settings.xMax ?? 5, 'xの上限');
  if (xMin >= xMax) throw new Error('xの上限は下限より大きくしてください。');
  const segments = finite(settings.segments ?? 600, '描画区間数');
  if (!Number.isInteger(segments) || segments < 2 || segments > 65536) {
    throw new Error('描画区間数は2〜65536の整数にしてください。');
  }
  const independent = spec.independent === undefined ? 'x' : spec.independent;
  let parameters = spec.parameters;
  if (parameters === undefined) {
    parameters = {};
    for (const name of ['a','lambda','p']) {
      if (spec[name] != null && name !== axisName(independent)) parameters[name] = finite(spec[name],name);
    }
  }
  const {graph,env,steps} = prepareFormula(spec.expression,independent,parameters,{xmin:xMin,xmax:xMax});
  function xAt(u) {
    if (u === 0) return xMin;
    if (u === 1) return xMax;
    const span = xMax - xMin;
    return Number.isFinite(span) ? xMin + u * span : (1 - u) * xMin + u * xMax;
  }
  let evaluated = 0;
  function point(u) {
    if (++evaluated > 350000) throw new Error('式が細かく変化しています。描画するxの区間を短くしてください。');
    const x = xAt(u);
    env.u = u;
    env[graph.independent] = x;
    for (const step of steps) {
      const value = step.evaluate(env);
      if (!Number.isFinite(value)) return {u, x, y:null};
      env[step.name] = value;
    }
    const y = graph.root.evaluate(env);
    return { u, x, y: Number.isFinite(y) ? y : null };
  }

  const grid = Array.from({ length: segments + 1 }, (_, i) => point(i / segments));
  // Use a typical change in y for the absolute tolerance. A single huge value
  // beside an asymptote should not erase detail in the rest of the graph.
  const probes = Array.from({ length: segments }, (_, i) => point((i + 0.381966011250105) / segments));
  const sorted = [...grid, ...probes].map(p => p.y).filter(Number.isFinite).sort((a, b) => a - b);
  const lower = sorted[Math.floor((sorted.length - 1) * 0.1)] ?? 0;
  const upper = sorted[Math.ceil((sorted.length - 1) * 0.9)] ?? 0;
  const range = upper - lower;
  const absoluteTolerance = Number.isFinite(range) ? 0.0015 * range : 0.0015 * upper - 0.0015 * lower;
  const points = [];
  function add(p) {
    if (p.y === null && (!points.length || points[points.length - 1].y === null)) return;
    if (points.length > 100000) throw new Error('式が細かく変化しています。描画するxの区間を短くしてください。');
    points.push(p);
  }
  function gap(u) { return { u, x: xAt(u), y: null }; }

  // Return false on persistent interpolation error (e.g. a pole or a jump).
  // The caller then discards the divergent refinement in that coarse interval.
  function trace(left, right, depth, lastLogError = Infinity, shrinking = 0, initialProbe) {
    const width = right.u - left.u;
    const mid = point(left.u + 0.5 * width);
    const t = 0.381966011250105;
    const inner = initialProbe ?? point(left.u + t * width);
    if ([left, right, mid, inner].some(p => p.y === null)) {
      if (left.y === null && mid.y === null && inner.y === null && right.y === null) {
        add(mid);
        return true;
      }
      if (left.y !== null && right.y !== null && (inner.y === null || mid.y === null)) return false;
      if (depth >= 12) {
        add(gap(mid.u));
        add(right);
        return true;
      }
      return trace(left, mid, depth + 1) && trace(mid, right, depth + 1);
    }
    const extent = Math.max(Math.abs(left.y), Math.abs(right.y), Math.abs(inner.y), Math.abs(mid.y));
    // Compare in local units to handle opposite-sign values near floating-point limits.
    const scale = extent || 1;
    const ly = left.y / scale;
    const ry = right.y / scale;
    const middleError = Math.abs(mid.y / scale - (ly * 0.5 + ry * 0.5));
    const innerError = Math.abs(inner.y / scale - (ly * (1 - t) + ry * t));
    const normalized = [ly, ry, mid.y / scale, inner.y / scale];
    const localRange = Math.max(...normalized) - Math.min(...normalized);
    const error = Math.max(middleError, innerError);
    if (error <= 0.0015 * localRange + absoluteTolerance / scale + 8 * Number.EPSILON) {
      add(right);
      return true;
    }
    const logError = Math.log(error) + Math.log(scale);
    const shrinkingCount = logError < lastLogError - 0.02 ? shrinking + 1 : 0;
    if (depth >= 12 || mid.x === left.x || mid.x === right.x) {
      // A continuous cusp such as sqrt(x) has a shrinking interpolation
      // error near its steep endpoint, unlike the divergent error at a pole.
      if (shrinkingCount < 3) return false;
      add(right);
      return true;
    }
    return trace(left, mid, depth + 1, logError, shrinkingCount)
      && trace(mid, right, depth + 1, logError, shrinkingCount);
  }
  add(grid[0]);
  for (let i = 0; i < segments; i++) {
    const left = grid[i];
    const right = grid[i + 1];
    const isolatedInvalid = (left.y === null && i > 0 && grid[i - 1].y !== null && right.y !== null)
      || (right.y === null && i + 2 < grid.length && grid[i + 2].y !== null && left.y !== null);
    const mark = points.length;
    if (isolatedInvalid || !trace(left, right, 0, Infinity, 0, probes[i])) {
      points.length = mark;
      add(gap((left.u + right.u) / 2));
      add(right);
    }
  }
  // Math.tan(pi/2) can be a huge finite approximation exactly between two
  // breaks. An isolated such sample belongs to neither continuous branch.
  const cleaned = points.filter((p, i) => p.y === null
    || !(points.length > 1 && (i === 0 || points[i - 1].y === null) && (i === points.length - 1 || points[i + 1].y === null)));
  const compact = cleaned.filter((p, i) => p.y !== null || (i > 0 && i + 1 < cleaned.length && cleaned[i - 1].y !== null));
  if (!compact.some(p => p.y !== null)) throw new Error('指定したxの区間では式の有限な値を描画できません。');
  return { points: compact };
}
