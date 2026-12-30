import { endsWithFormulaFunction } from './math.js';

const unaryFunctions = new Set([
  'sin','cos','tan','asin','acos','atan','sinh','cosh','tanh',
  'exp','ln','log','log2','log10','sqrt','cbrt','abs','sign','floor','ceil','round'
]);
const binaryFunctions = new Set(['pow', 'atan2', 'min', 'max']);
const insertionAliases = new Map([
  ['π', 'pi'], ['√', 'sqrt'], ['×', '*'], ['÷', '/'], ['−', '-'],
  ['²', '^2'], ['x²', '^2'], ['xⁿ', '^'], ['( )', '()']
]);

// Build the replacement before changing the DOM, so button edits and keyboard edits
// share the same selection and undo history.
function tokenEdit(text, start, end, token, independent) {
  const selected = text.slice(start, end);
  const left = text.slice(0, start).trimEnd();
  const right = text.slice(end).trimStart();
  const leftIsValue = /[\w\p{L}.)²³]$/u.test(left);
  const rightIsValue = /^[\w\p{L}.(√]/u.test(right);
  const arg = selected.trim();
  const atom = /^(?:\p{L}|(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)$/iu.test(arg);
  let replacement = '';
  let caret = 0;
  let isOperand = false;
  if (token === '()' || unaryFunctions.has(token) || binaryFunctions.has(token)) {
    const prefix = token === '()' ? '(' : token + '(';
    const binary = binaryFunctions.has(token);
    replacement = prefix + selected + (binary ? ', ' : '') + ')';
    caret = !selected ? prefix.length : binary ? replacement.length-1 : replacement.length;
    isOperand = true;
  } else if (token === '^2' || token === '^3' || token === '^') {
    const base = arg ? (atom ? arg : '('+arg+')') : leftIsValue ? '' : independent;
    replacement = base + (token === '^' ? '^()' : token);
    caret = replacement.length - (token === '^' ? 1 : 0);
    isOperand = Boolean(base);
  } else {
    replacement = token;
    caret = token.length;
    isOperand = /^[\p{L}][\p{L}\d_]*$/u.test(token);
  }
  const attachesToFunction = token === '()' && endsWithFormulaFunction(left);
  if (isOperand && leftIsValue && !attachesToFunction) { replacement = '*' + replacement; caret++; }
  if (rightIsValue && (isOperand || token.startsWith('^'))) replacement += '*';
  return {replacement, caret:start + caret};
}

export function insertExpressionToken(field, requested) {
  let token = insertionAliases.get(requested) ?? requested;
  if (token !== '()' && token.endsWith('()')) token = token.slice(0,-2);
  const start = field.selectionStart ?? field.value.length;
  const end = field.selectionEnd ?? start;
  const {replacement,caret} = tokenEdit(field.value,start,end,token,field.dataset?.independent || 'x');
  if (field.maxLength >= 0 && field.value.length - (end-start) + replacement.length > field.maxLength) {
    field.focus({preventScroll:true});
    return;
  }
  field.focus({preventScroll:true});
  field.setSelectionRange(start,end);
  // The native text editing command adds a single undo step where supported.
  if (!field.ownerDocument.execCommand?.('insertText', false, replacement)) {
    field.setRangeText(replacement,start,end,'end');
    field.dispatchEvent(new Event('input',{bubbles:true}));
  }
  field.setSelectionRange(caret,caret);
}

export function bindExpressionInput(field, toolbar, onPlot) {
  const buttonFor = event => event.target.closest?.('[data-insert]');
  const pointerDown = event => {
    if (event.button === 0 && buttonFor(event)) event.preventDefault();
  };
  const click = event => {
    const button = buttonFor(event);
    if (button && !button.disabled) insertExpressionToken(field, button.dataset.insert);
  };
  const keydown = event => {
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      if (!event.repeat) onPlot();
    }
  };
  const beforeInput = event => {
    if (!event.isComposing && event.inputType === 'insertText' && event.data === ')' &&
        field.selectionStart === field.selectionEnd && field.value[field.selectionStart] === ')') {
      event.preventDefault();
      const next=field.selectionStart+1;
      field.setSelectionRange(next,next);
    }
  };
  toolbar.addEventListener('pointerdown',pointerDown);
  toolbar.addEventListener('click',click);
  field.addEventListener('keydown',keydown);
  field.addEventListener('beforeinput',beforeInput);
  return () => {
    toolbar.removeEventListener('pointerdown',pointerDown);
    toolbar.removeEventListener('click',click);
    field.removeEventListener('keydown',keydown);
    field.removeEventListener('beforeinput',beforeInput);
  };
}

export const MAX_TABLE_BYTES = 50_000_000;
export const MAX_TABLE_CHARS = 50_000_000;
export const MAX_PLOT_POINTS = 20_000;
const MAX_COLUMNS = 4096;
const MAX_STAT_GROUPS = 50;
const MAX_GROUP_LABEL_LENGTH = 100;
const MAX_BOX_OUTLIERS = 128;

function findDelimiter(source,startsWithData=false) {
  // Look for separators outside quotes in the first six complete records.
  const delimiters=['\t',';',','];
  const counts=[0,0,0];
  const whitespaceRows=[];
  let present=[false,false,false], quoted=false, hasValue=false, spaceAfterValue=false, separated=false;
  function finishRow() {
    if (hasValue || present[0]) {
      present.forEach((found,index)=>{if(found) counts[index]++;});
      whitespaceRows.push(separated);
    }
    present=[false,false,false];
    hasValue=false;
    spaceAfterValue=false;
    separated=false;
  }
  for (let i=0;i<source.length && whitespaceRows.length<6;i++) {
    const c=source[i];
    if (c==='"') {
      if (quoted && source[i+1]==='"') i++;
      else {
        quoted=!quoted;
        separated ||= spaceAfterValue;
        hasValue=true;
        spaceAfterValue=false;
      }
    } else if (!quoted) {
      if (c==='\r'||c==='\n') {
        finishRow();
        if (c==='\r' && source[i+1]==='\n') i++;
      } else {
        const delimiter=delimiters.indexOf(c);
        if (delimiter>=0) present[delimiter]=true;
        if (/\s/u.test(c)) spaceAfterValue ||= hasValue;
        else {
          separated ||= spaceAfterValue;
          hasValue=true;
          spaceAfterValue=false;
        }
      }
    }
  }
  finishRow();
  const bestCount=Math.max(...counts);
  if (bestCount) return delimiters[counts.indexOf(bestCount)];
  // A one-channel CSV can have a heading such as "Force (N)" containing spaces.
  const firstCandidate=!startsWithData && whitespaceRows.length>1?1:0;
  return whitespaceRows.slice(firstCandidate).some(Boolean)?' ':null;
}

export async function readDataFile(file) {
  if (file.size>MAX_TABLE_BYTES) throw Error('50 MB 以下の CSV ファイルを選んでください');
  const bytes=new Uint8Array(await file.arrayBuffer());
  if(bytes[0]===0xff && bytes[1]===0xfe)return new TextDecoder('utf-16le').decode(bytes);
  if(bytes[0]===0xfe && bytes[1]===0xff)return new TextDecoder('utf-16be').decode(bytes);
  try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes);}
  catch{return new TextDecoder('shift_jis').decode(bytes);}
}

function scanRecords(source,delimiter,emit,firstLine=1,{keepBlankRows=false}={}) {
  let fields=[], fieldStart=0, quoteStart=-1, quoteEnd=-1;
  let line=firstLine, recordLine=firstLine;
  const whitespace=delimiter===' ';
  const finishField=end=>{
    if (fields.length>=MAX_COLUMNS) throw Error(`${recordLine} 行目は ${MAX_COLUMNS.toLocaleString()} 列以下にしてください`);
    const value=quoteEnd<0?source.slice(fieldStart,end)
      :source.slice(quoteStart,quoteEnd).replace(/""|\r\n?/g,match=>match==='""'?'"':'\n');
    fields.push(value.trim());
    quoteStart=-1;
    quoteEnd=-1;
  };
  const finishRecord=end=>{
    if (fields.length || quoteEnd>=0 || source.slice(fieldStart,end).trim() || keepBlankRows&&end<source.length) {
      if (!whitespace || fieldStart<end || quoteEnd>=0) finishField(end);
      emit({line:recordLine,fields});
    }
    fields=[];
    quoteStart=-1;
    quoteEnd=-1;
  };
  for (let i=0;i<source.length;i++) {
    const c=source[i];
    const newline=c==='\r'||c==='\n';
    if (quoteStart>=0 && quoteEnd<0) {
      if (c==='"') {
        if (source[i+1]==='"') i++;
        else quoteEnd=i;
      } else if (newline) {
        if (c==='\r'&&source[i+1]==='\n') i++;
        line++;
      }
    } else if (newline) {
      finishRecord(i);
      if (c==='\r'&&source[i+1]==='\n') i++;
      fieldStart=i+1;
      recordLine=++line;
    } else if (c===delimiter || (whitespace && /\s/.test(c))) {
      if (!whitespace || fieldStart<i || quoteEnd>=0) finishField(i);
      fieldStart=i+1;
    } else if (c==='"' && quoteStart<0 && !source.slice(fieldStart,i).trim()) {
      quoteStart=i+1;
    } else if (c==='"' || (quoteEnd>=0 && c.trim())) {
      throw Error(line+' 行目の引用符または区切り文字を確認してください。');
    }
  }
  if (quoteStart>=0 && quoteEnd<0) throw Error(recordLine+' 行目から始まる引用符を閉じてください。');
  finishRecord(source.length);
}

const numberPattern=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
function dataNumber(text, decimalComma) {
  if (numberPattern.test(text)) return Number(text);
  const cleaned=text.normalize('NFKC').replace(/−/g,'-');
  const normalized=decimalComma ? cleaned.replace(',','.') : cleaned;
  return numberPattern.test(normalized)?Number(normalized):NaN;
}

export function readPastedCells(text,firstNumeric,maxColumns) {
  const rows=[];
  scanRecords(text,"\t",({fields,line})=>{
    if(fields.length>maxColumns)throw Error("貼り付け先の列が足りません。左側のセルから貼り付けてください");
    rows.push(fields.map((value,i)=>{
      if(!value)return "";
      if(i<firstNumeric){
        if(value.length>100)throw Error(`貼り付けた表の ${line} 行目の群名は100文字以内で入力してください`);
        if(value.includes("\n"))throw Error(`貼り付けた表の ${line} 行目の群名を1行にまとめてください`);
        return value;
      }
      const number=dataNumber(value,false);
      if(!Number.isFinite(number))throw Error(`貼り付けた表の ${line} 行目・${i+1} 列目に数値を入力してください`);
      return String(number);
    }));
  },1,{keepBlankRows:true});
  return rows;
}

function looksLikeHeader(fields) {
  const nonblank=fields.filter(Boolean);
  return nonblank.length>0 && nonblank.every(label=>{
    const value=label.normalize('NFKC');
    return /\p{L}/u.test(value) && !/^(?:[+-]?infinity|nan|n\/a|na|null)$/i.test(value) &&
      !/^[−+-]?(?:\d|\.)/.test(value);
  });
}

function sourceFromRow(source,startRow) {
  const lineBreak=/\r\n?|\n/g;
  let offset=0, precedingLine='';
  // Find physical lines before interpreting CSV quotes or delimiters.
  for (let line=1;line<startRow;line++) {
    const boundary=lineBreak.exec(source);
    if (!boundary) throw Error(`データ開始行の ${startRow} 行目がありません`);
    if (line===startRow-1) precedingLine=source.slice(offset,boundary.index);
    offset=lineBreak.lastIndex;
  }
  return {source:source.slice(offset),precedingLine};
}

function precedingLabels(source,delimiter,startRow,header,firstDataWidth) {
  let fields;
  try {
    scanRecords(source,delimiter,record=>{fields=record.fields;},startRow-1);
  } catch (error) {
    if (header==='yes') throw error;
    return [];
  }
  if (header==='yes') {
    if (!fields?.some(Boolean)) throw Error(`見出しに使う ${startRow-1} 行目が空です`);
    return fields;
  }
  return fields?.length===firstDataWidth && looksLikeHeader(fields)?fields:[];
}

let lastTable;
function inspectTable(text,header,startRow) {
  if (typeof text!=='string' || !/\S/u.test(text)) throw Error('表データを入力してください。');
  if (text.length>MAX_TABLE_CHARS) throw Error('表データを 5,000 万文字以下にしてください');
  if (!['auto','yes','no'].includes(header)) throw Error('先頭行を見出しに使うか指定してください。');
  const explicit=startRow!=null;
  if (explicit && (!Number.isSafeInteger(startRow) || startRow<1)) throw Error('データ開始行には 1 以上の整数を指定してください');
  if (startRow===1 && header==='yes') throw Error('1 行目の前に見出し行はありません');
  const firstLine=startRow??1;
  if (lastTable?.text===text && lastTable.header===header && lastTable.startRow===(startRow??null)) return lastTable.metadata;
  const raw=text.charCodeAt(0)===0xfeff?text.slice(1):text;
  const {source,precedingLine}=explicit?sourceFromRow(raw,startRow):{source:raw};
  const delimiter=findDelimiter(source,explicit);
  let width=0, rowCount=0, hasHeader=false, labels=[];
  const preview=[], previewLineNumbers=[];
  scanRecords(source,delimiter,({fields,line})=>{
    const first=width===0;
    width=Math.max(width,fields.length);
    if (!explicit && first && (header==='yes' || (header==='auto' && looksLikeHeader(fields)))) {
      hasHeader=true;
      labels=fields;
    } else {
      rowCount++;
      if (preview.length<4) {
        preview.push(fields);
        previewLineNumbers.push(line);
      }
    }
  },firstLine);
  if (!width) throw Error(explicit?'データ開始行以降にデータがありません':'表データを入力してください。');
  if (explicit && startRow>1 && header!=='no') {
    labels=precedingLabels(precedingLine,delimiter,startRow,header,preview[0].length);
    hasHeader=labels.length>0;
    width=Math.max(width,labels.length);
  }
  const metadata={source,delimiter,labels,width,rowCount,hasHeader,preview,previewLineNumbers,firstLine};
  lastTable={text,header,startRow:startRow??null,metadata};
  return metadata;
}

export function inspectDataTable(text,header='auto',startRow) {
  const {preview,previewLineNumbers,width,labels,hasHeader,rowCount}=inspectTable(text,header,startRow);
  const columns=Array.from({length:width},(_,i)=>labels[i]||'列 '+(i+1));
  return {columns,preview:preview.map(fields=>fields.slice()),previewLineNumbers:previewLineNumbers.slice(),rowCount,hasHeader};
}

function selectedColumn(index,width,axis) {
  if (!Number.isInteger(index) || index<0 || index>=width) {
    throw Error(axis+'に使う列を選んでください。');
  }
  return index;
}

function cellLocation(row,index) {
  return `${row.line} 行目の ${index+1} 列目`;
}

function numericCell(row,index,decimalComma) {
  const value=dataNumber(row.fields[index]??'',decimalComma);
  if (!Number.isFinite(value)) {
    throw Error(`${cellLocation(row,index)}を数値で入力してください。`);
  }
  return value;
}

function pointCollector(count,sampled) {
  const points=[];
  if (count<=MAX_PLOT_POINTS) return {points,add:(x,y)=>points.push({x,y})};

  // Retain the endpoints and the extrema of contiguous groups in row order.
  // Arbitrary X columns also need X extrema to preserve the plotted range.
  const bucketCount=Math.floor((MAX_PLOT_POINTS-2)/(sampled?2:4));
  let bucket=-1, minX,maxX,minY,maxY;
  function flush() {
    if (bucket<0) return;
    const extrema=sampled?[minY,maxY]:[minX,maxX,minY,maxY];
    let previous=-1;
    for (const point of extrema.sort((a,b)=>a.index-b.index)) {
      if (point.index!==previous) points.push({x:point.x,y:point.y});
      previous=point.index;
    }
  }
  function add(x,y,index) {
    if (index===0 || index===count-1) {
      flush();
      points.push({x,y});
      return;
    }
    const nextBucket=Math.floor((index-1)*bucketCount/(count-2));
    const point={x,y,index};
    if (bucket!==nextBucket) {
      flush();
      bucket=nextBucket;
      minX=maxX=minY=maxY=point;
      return;
    }
    if (x<minX.x) minX=point;
    if (x>maxX.x) maxX=point;
    if (y<minY.y) minY=point;
    if (y>maxY.y) maxY=point;
  }
  return {points,add};
}

// Keep the full-domain sample for "fit to data". Rescan the original rows only
// when the plotted domain changes, without allocating one object per CSV row.
const plotWindows=new WeakMap();
export function plotWindow(table,{xMin,xMax},kind) {
  const data=plotWindows.get(table);
  if (!data || xMin<=data.min && xMax>=data.max) return table;
  const lines=kind!=='scatter';
  const cached=data.last;
  if (cached && cached.xMin===xMin && cached.xMax===xMax && cached.lines===lines) return cached;

  function visit(add) {
    let previousX,previousY,added=false,index=0,inRange=0;
    data.scan((x,y)=>{
      const inside=x>=xMin && x<=xMax;
      // Keep both endpoints of every segment crossing the window, even for
      // descending X or a trace that leaves and re-enters the same side.
      const crosses=lines && ((previousX<xMin && x>xMin) || (previousX>xMax && x<xMax) ||
        (x<xMin && previousX>xMin) || (x>xMax && previousX<xMax));
      // A trace can leave and return at the exact same X boundary. Keep
      // the intervening outside point so those samples aren't joined.
      if (!added && (crosses || lines && inside && index>0)) add(previousX,previousY,index++);
      if (inside) inRange++;
      added=inside || crosses;
      if (added) add(x,y,index++);
      previousX=x;previousY=y;
    });
    return {count:index,inRange};
  }
  let points=[];
  const {count,inRange}=visit((x,y,i)=>{if (i<MAX_PLOT_POINTS) points.push({x,y});});
  if (count>MAX_PLOT_POINTS) {
    const collector=pointCollector(count,table.mapping.mode==='sampled');
    visit(collector.add);
    points=collector.points;
  }
  const drawn=points.reduce((n,p)=>n+Number(p.x>=xMin && p.x<=xMax),0);
  data.last={xMin,xMax,lines,points,sourceCount:table.sourceCount,inRange,drawn};
  return data.last;
}

export function parseXYData(text,options) {
  if (options===undefined) options={mode:'columns',header:'auto',xColumn:0,yColumn:1};
  if (!options || typeof options!=='object' || Array.isArray(options) ||
      !['columns','sampled'].includes(options.mode)) throw Error('横軸の指定方法を選んでください。');
  const {mode,header='auto',startRow}=options;
  const {source,delimiter,width,labels,hasHeader,rowCount,firstLine}=inspectTable(text,header,startRow);
  if (!rowCount) throw Error('ヘッダーの後に数値データを1行以上入力してください。');
  const decimalComma=delimiter!==',';
  const yColumn=selectedColumn(options.yColumn===undefined && mode==='sampled'?0:options.yColumn,width,'縦軸');
  const mapping={mode,header,yColumn};
  if (startRow!=null) mapping.startRow=startRow;
  let xLabel;
  if (mode==='sampled') {
    if (!Number.isFinite(options.sampleRate) || options.sampleRate<=0) {
      throw Error('サンプリングレートには 0 より大きい数値を Hz で指定してください。');
    }
    mapping.sampleRate=options.sampleRate;
    xLabel='Time (s)';
  } else {
    mapping.xColumn=selectedColumn(options.xColumn,width,'横軸');
    xLabel=labels[mapping.xColumn]||'';
  }
  const collector=pointCollector(rowCount,mode==='sampled');
  function scan(add) {
    let index=hasHeader && startRow==null?-1:0;
    scanRecords(source,delimiter,row=>{
      const sample=index++;
      if (sample<0) return;
      const x=mode==='columns'?numericCell(row,mapping.xColumn,decimalComma):sample/mapping.sampleRate;
      if (!Number.isFinite(x)) throw Error('時刻を表現できません。サンプリングレートを確認してください。');
      add(x,numericCell(row,yColumn,decimalComma),sample);
    },firstLine);
  }
  scan(collector.add);
  const table={points:collector.points,xLabel,yLabel:labels[yColumn]||'',mapping,sourceCount:rowCount};
  if (rowCount>MAX_PLOT_POINTS) {
    let min=Infinity,max=-Infinity;
    for (const {x} of table.points) {min=Math.min(min,x);max=Math.max(max,x);}
    plotWindows.set(table,{min,max,scan});
  }
  return table;
}

function boxQuantile(sorted,probability) {
  const position=(sorted.length-1)*probability;
  const index=Math.floor(position);
  const fraction=position-index;
  const left=sorted[index];
  if (!fraction) return left;
  const right=sorted[index+1];
  return left<0 && right>0 ? left*(1-fraction)+right*fraction : left+(right-left)*fraction;
}

function appendBoxValue(group,value) {
  if (group.count===group.values.length) {
    const expanded=new Float64Array(group.count*2);
    expanded.set(group.values);
    group.values=expanded;
  }
  group.values[group.count++]=value;
}

function summarizeBox(label,group) {
  const n=group.count;
  const values=group.values.subarray(0,n).sort();
  const q1=boxQuantile(values,0.25), median=boxQuantile(values,0.5), q3=boxQuantile(values,0.75);
  const spread=1.5*(q3-q1);
  // Scaling only when necessary avoids overflow while evaluating the inner fences.
  const scale=Number.isFinite(spread)?1:4;
  const distance=scale===1?spread:1.5*(q3/scale-q1/scale);
  const lowerFence=(q1/scale-distance)*scale, upperFence=(q3/scale+distance)*scale;
  let first=0, last=n-1;
  while (values[first]<lowerFence) first++;
  while (values[last]>upperFence) last--;
  const outlierCount=first+n-1-last;
  const visibleCount=Math.min(outlierCount,MAX_BOX_OUTLIERS);
  // Limit SVG marks by sampling ranks across the sorted tails, including both ends.
  // Quartiles, whiskers and outlier counts always use the full sample.
  const outliers=Array.from({length:visibleCount},(_,index)=>{
    const rank=visibleCount>1?Math.round(index*(outlierCount-1)/(visibleCount-1)):0;
    return values[rank<first?rank:rank+last-first+1];
  });
  return {label,n,q1,median,q3,low:values[first],high:values[last],outliers,outlierCount};
}

export function parseStatData(text,options) {
  if (!options || typeof options!=='object' || Array.isArray(options) ||
      !['box','emm','bar'].includes(options.mode)) throw Error('グラフの種類を選んでください。');
  const {mode,header='auto',startRow,lowerColumn,upperColumn}=options;
  const {source,delimiter,width,labels,hasHeader,rowCount,firstLine}=inspectTable(text,header,startRow);
  if (!rowCount) throw Error('ヘッダーの後にデータを 1 行以上入力してください。');
  const decimalComma=delimiter!==',';
  const groupColumn=selectedColumn(options.groupColumn,width,'群');
  const measure=mode==='emm'?'推定平均':'値';
  const yColumn=selectedColumn(options.yColumn,width,measure);
  const mapping={mode,header,groupColumn,yColumn};
  if (startRow!=null) mapping.startRow=startRow;
  const columns=[groupColumn,yColumn];
  if (mode==='bar' && (lowerColumn==null)!==(upperColumn==null)) {
    throw Error('区間を付ける場合は下限と上限の両方の列を選んでください。');
  }
  const hasInterval=mode==='emm' || (mode==='bar' && lowerColumn!=null);
  if (hasInterval) {
    mapping.lowerColumn=selectedColumn(lowerColumn,width,'区間の下限');
    mapping.upperColumn=selectedColumn(upperColumn,width,'区間の上限');
    columns.push(mapping.lowerColumn,mapping.upperColumn);
  }
  if (new Set(columns).size!==columns.length) throw Error('群、値、区間にはそれぞれ別の列を選んでください。');

  const grouped=new Map();
  let skipHeader=hasHeader && startRow==null;
  scanRecords(source,delimiter,row=>{
    if (skipHeader) {
      skipHeader=false;
      return;
    }
    const label=row.fields[groupColumn]??'';
    if (!label) throw Error(`${cellLocation(row,groupColumn)}に群の名前を入力してください。`);
    if (label.length>MAX_GROUP_LABEL_LENGTH &&
        (label.length>2*MAX_GROUP_LABEL_LENGTH || [...label].length>MAX_GROUP_LABEL_LENGTH)) {
      throw Error(`${cellLocation(row,groupColumn)}の群の名前を ${MAX_GROUP_LABEL_LENGTH} 文字以内にしてください。`);
    }
    const group=grouped.get(label);
    if (!group && grouped.size===MAX_STAT_GROUPS) {
      throw Error(`${cellLocation(row,groupColumn)}で群の数が ${MAX_STAT_GROUPS} 個を超えています。`);
    }
    const value=numericCell(row,yColumn,decimalComma);
    if (mode==='box') {
      const sample=group??{values:new Float64Array(16),count:0};
      if (!group) grouped.set(label,sample);
      appendBoxValue(sample,value);
    } else {
      if (group) {
        const chart=mode==='emm'?'推定周辺平均':'棒グラフ';
        throw Error(`${cellLocation(row,groupColumn)}の群は ${group.line} 行目と重複しています。${chart}は各群 1 行にまとめてください。`);
      }
      const low=hasInterval?numericCell(row,mapping.lowerColumn,decimalComma):value;
      const high=hasInterval?numericCell(row,mapping.upperColumn,decimalComma):value;
      if (low>value || high<value) {
        throw Error(`${row.line} 行目は ${mapping.lowerColumn+1} 列目（下限） ≤ ${yColumn+1} 列目（${measure}） ≤ ${mapping.upperColumn+1} 列目（上限）にしてください。`);
      }
      grouped.set(label,{line:row.line,summary:{label,mean:value,low,high,n:1}});
    }
  },firstLine);
  const groups=Array.from(grouped,([label,group])=>mode==='box'?summarizeBox(label,group):group.summary);
  return {mapping,groupLabel:labels[groupColumn]||'',yLabel:labels[yColumn]||'',sourceCount:rowCount,groups};
}

