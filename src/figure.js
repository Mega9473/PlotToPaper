import { svgToEmf } from './emf.js';
import { mathLabelRuns } from './math-labels.js';

const PT_PER_MM = 72 / 25.4;
const INK = '#212726';
const SERIES_COLORS = ['#225952', '#ae613e', '#456c99', '#8d4f68', '#776336', '#494e6a'];
const FONT_STACKS = {
  'Times New Roman': '"Times New Roman", "Yu Mincho", "MS Mincho", serif',
  'MS Mincho': '"MS Mincho", "ＭＳ 明朝", "Hiragino Mincho ProN", "Noto Serif CJK JP", serif',
  'ＭＳ 明朝': '"ＭＳ 明朝", "MS Mincho", "Hiragino Mincho ProN", "Noto Serif CJK JP", serif',
  'Arial': 'Arial, Helvetica, "Yu Gothic", sans-serif',
  'Helvetica': 'Helvetica, Arial, "Yu Gothic", sans-serif',
  'Yu Mincho': '"Yu Mincho", "游明朝", "Hiragino Mincho ProN", serif',
  'Yu Gothic': '"Yu Gothic", "游ゴシック", "Hiragino Sans", sans-serif',
  'MS Gothic': '"MS Gothic", "ＭＳ ゴシック", "Hiragino Sans", sans-serif',
  'Georgia': 'Georgia, "Yu Mincho", serif',
  'Cambria': 'Cambria, "Times New Roman", "Yu Mincho", serif',
  'Courier New': '"Courier New", "MS Gothic", monospace',
  'serif': 'serif', 'sans-serif': 'sans-serif', 'monospace': 'monospace'
};

export const defaultFigureSettings = Object.freeze({
  widthMm: 120, heightMm: 82, fontFamily: 'Times New Roman', fontSizePt: 10, layoutFontSizePt: null, fontLayoutMode: 'text',
  axisWidthPt: 0.75, lineWidthPt: 1.25, frame: 'axes', tickDirection: 'in',
  grid: false, gridDirection: 'both', legendPosition: 'top', legendColumns: 0,
  marginLeftMm: 3, marginRightMm: 3, marginTopMm: 3, marginBottomMm: 3,
  xMin: 0, xMax: 10, yMin: null, yMax: null, xStep: null, yStep: null,
  y2Min: null, y2Max: null, y2Step: null, y2Label: '', yLabelDirection: 'up', y2LabelDirection: 'up',
  xLabel: 'x', yLabel: 'y', xLabelGapMm: 2, yLabelGapMm: 2, legendAlign: 'center', title: '', titlePosition: 'top', titleAlign: 'center', dpi: 600
});

let measurementContext, measuredFont;
function textMetrics(fontFamily, fontSize, scale=1) {
  if (typeof document !== 'undefined') {
    measurementContext ??= document.createElement('canvas').getContext('2d');
    if (measurementContext) {
      const fontSizeAndFamily=fontSize*scale+'px '+fontFamily;
      const regular=new Map(), italic=new Map(), math=new Map();
      const toPoints=value=>Number.isFinite(value)?value/scale:undefined;
      const read=(value,slanted=false)=>{
        const cache=slanted?italic:regular;
        if(cache.has(value))return cache.get(value);
        const font=(slanted?'italic ':'')+fontSizeAndFamily;
        if(measuredFont!==font){measurementContext.font=font;measuredFont=font;}
        const raw=measurementContext.measureText(value);
        const metrics=scale===1?raw:{
          width:raw.width/scale,
          actualBoundingBoxLeft:toPoints(raw.actualBoundingBoxLeft),
          actualBoundingBoxRight:toPoints(raw.actualBoundingBoxRight),
          actualBoundingBoxAscent:toPoints(raw.actualBoundingBoxAscent),
          actualBoundingBoxDescent:toPoints(raw.actualBoundingBoxDescent)
        };
        cache.set(value,metrics);
        return metrics;
      };
      const measure=value=>read(value).width;
      measure.metrics=read;
      const readMath=value=>{
        if(math.has(value))return math.get(value);
        const runs=mathLabelRuns(value);
        if(!runs.some(run=>run.italic))return read(value);
        let width=0,left=Infinity,right=-Infinity,ascent=0,descent=0;
        for(const run of runs){
          const ink=read(run.value,run.italic);
          left=Math.min(left,width-ink.actualBoundingBoxLeft);
          right=Math.max(right,width+ink.actualBoundingBoxRight);
          ascent=Math.max(ascent,ink.actualBoundingBoxAscent);
          descent=Math.max(descent,ink.actualBoundingBoxDescent);
          width+=ink.width;
        }
        const bounds={width,actualBoundingBoxLeft:-left,actualBoundingBoxRight:right,actualBoundingBoxAscent:ascent,actualBoundingBoxDescent:descent};
        math.set(value,bounds);
        return bounds;
      };
      measure.math=value=>readMath(value).width;
      measure.math.metrics=readMath;
      return measure;
    }
  }
  const measure=text=>Array.from(text).reduce((w,c)=>w+(c.codePointAt(0)>255?1:.57)*fontSize,0);
  measure.math=measure;
  return measure;
}

function wrapLabel(value, width, measure) {
  if (!value) return [];
  const lines = [];
  for (const paragraph of String(value).split(/\r?\n/)) {
    if (measure(paragraph) <= width) { lines.push(paragraph); continue; }
    let lineText = '';
    // Wrap whole words where possible; split long unspaced names and Japanese labels by character.
    for (const token of paragraph.match(/\S+|\s+/gu) || []) {
      if (lineText && measure(lineText + token) > width) {
        lines.push(lineText.trimEnd()); lineText = '';
      }
      if (!lineText && !token.trim()) continue;
      for (const letter of token) {
        if (lineText && measure(lineText + letter) > width) { lines.push(lineText.trimEnd()); lineText = ''; }
        lineText += letter;
      }
    }
    if (lineText) lines.push(lineText.trimEnd());
  }
  return lines;
}


let figureSerial = 0;

function escapeXml(value) {
  return String(value).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&apos;' })[c]);
}



function niceStep(span, count) {
  const raw = span / Math.max(1, count);
  const power = 10 ** Math.floor(Math.log10(raw));
  if (!power || !Number.isFinite(power)) return span;
  const f = raw / power;
  return (f <= 1.35 ? 1 : f <= 2.2 ? 2 : f <= 3.6 ? 2.5 : f <= 7.2 ? 5 : 10) * power;
}

function formatTick(value, precision) {
  if (value === 0) return '0';
  const rounded = Number(value.toPrecision(precision));
  if (Math.abs(value) >= 1e4 || Math.abs(value) < 1e-3) {
    const [coefficient, exponent] = value.toExponential(precision - 1).split('e');
    return (String(Number(coefficient)) + 'e' + Number(exponent)).replace(/-/g, '−');
  }
  return String(rounded).replace('-', '−');
}

function labelTicks(values) {
  let labels;
  for (let precision = 4; precision <= 17; precision++) {
    labels = values.map(value => formatTick(value, precision));
    if (new Set(labels).size === labels.length) break;
  }
  return values.map((value, i) => ({ value, label: labels[i] }));
}

function decimalUnit(min, max) {
  const peak = Math.max(Math.abs(min), Math.abs(max));
  return 10 ** Math.floor(Math.log10(peak)) || peak || 1;
}

// The half-scaled fallback also handles ranges from -MAX_VALUE to +MAX_VALUE.
function fraction(value, low, high) {
  const span = high - low;
  if (Number.isFinite(span)) return (value - low) / span;
  return (value / 2 - low / 2) / (high / 2 - low / 2);
}

function axisTicks(min, max, count, auto = false) {
  const unit = decimalUnit(min, max);
  const low = min / unit;
  const high = max / unit;
  const step = niceStep(high - low, count);
  let lowTick = Math.floor(low / step);
  let highTick = Math.ceil(high / step);
  if (!(step > 0) || !Number.isSafeInteger(lowTick) || !Number.isSafeInteger(highTick)) {
    return { min, max, ticks: labelTicks([min, max]) };
  }
  if (auto) {
    const lower = lowTick * step * unit;
    const upper = highTick * step * unit;
    if (Number.isFinite(lower)) min = Math.min(min, lower);
    if (Number.isFinite(upper)) max = Math.max(max, upper);
  }
  const values = [min];
  for (let i = lowTick + 1; i < highTick; i++) {
    const v = Number((i * step * unit).toPrecision(14));
    if (!Number.isFinite(v)) continue;
    const rel = fraction(v, min, max);
    if (rel > 0.45 / count && rel < 1 - 0.45 / count && v > values.at(-1)) values.push(v);
  }
  values.push(max);
  return { min, max, ticks: labelTicks(values) };
}



function validPoint(p) {
  return p && Number.isFinite(p.x) && Number.isFinite(p.y);
}

function intersect(a, b, key, boundary) {
  const t = fraction(boundary, a[key], b[key]);
  const other = key === 'x' ? 'y' : 'x';
  const first = a[other];
  const last = b[other];
  // Weighted interpolation avoids the overflowing difference between opposite extremes.
  const value = Math.sign(first) === Math.sign(last)
    ? first + (last - first) * t
    : first * (1 - t) + last * t;
  return { [key]: boundary, [other]: value };
}

function clipAxis(pair, key, min, max) {
  if (!pair) return null;
  let [a, b] = pair;
  if ((a[key] < min && b[key] < min) || (a[key] > max && b[key] > max)) return null;
  if (a[key] < min) a = intersect(a, b, key, min);
  else if (a[key] > max) a = intersect(a, b, key, max);
  if (b[key] < min) b = intersect(a, b, key, min);
  else if (b[key] > max) b = intersect(a, b, key, max);
  return [a, b];
}



const fixed = n => String(Number(n.toFixed(4)));

function line(x1, y1, x2, y2, attrs = '') {
  return '<line x1="' + fixed(x1) + '" y1="' + fixed(y1) + '" x2="' + fixed(x2) + '" y2="' + fixed(y2) + '" ' + attrs + '/>';
}

function isMathText(attrs) {
  return /^class="(?:x-label|y-label|y2-label|formula-legend-label)"/.test(attrs);
}

function textAt(x, y, text, anchor = 'middle', attrs = '') {
  const body=isMathText(attrs)
    ?mathLabelRuns(text).map(run=>run.italic?'<tspan font-style="italic">'+escapeXml(run.value)+'</tspan>':escapeXml(run.value)).join('')
    :escapeXml(text);
  return '<text x="' + fixed(x) + '" y="' + fixed(y) + '" text-anchor="' + anchor + '" ' + attrs + '>' + body + '</text>';
}



function seriesPath(curve, x, y, tx, ty) {
  let path = '';
  let previous = null;
  let previousEnd = '';
  for (const point of curve.points || []) {
    if (!validPoint(point)) {
      previous = null;
      previousEnd = '';
      continue;
    }
    if (previous) {
      const pair = clipAxis(clipAxis([previous, point], 'x', x.min, x.max), 'y', y.min, y.max);
      if (pair) {
        const start = fixed(tx(pair[0].x)) + ' ' + fixed(ty(pair[0].y));
        const end = fixed(tx(pair[1].x)) + ' ' + fixed(ty(pair[1].y));
        if (previousEnd !== start) path += 'M' + start;
        path += 'L' + end;
        previousEnd = end;
      } else {
        previousEnd = '';
      }
    }
    previous = point;
  }
  return path;
}



function withStep(min,max,target,explicit,auto=false) {
  if (explicit==null || explicit==='' || Number(explicit)===0) return axisTicks(min,max,target,auto);
  const step=Number(explicit);
  if(!Number.isFinite(step)||step<=0) throw new Error('目盛り間隔は正の数で指定してください。');
  const lower=min/step, upper=max/step;
  if(!Number.isSafeInteger(Math.trunc(lower)) || !Number.isSafeInteger(Math.trunc(upper)) || upper-lower>250) {
    throw new Error('目盛りが多すぎます。間隔を広げるか、自動を選んでください。');
  }
  const epsilon=8*Number.EPSILON*Math.max(1,Math.abs(lower),Math.abs(upper));
  const first=auto?Math.floor(lower+epsilon):Math.ceil(lower-epsilon);
  const last=auto?Math.ceil(upper-epsilon):Math.floor(upper+epsilon);
  if(auto && Number.isFinite(first*step)) min=Math.min(min,first*step);
  if(auto && Number.isFinite(last*step)) max=Math.max(max,last*step);
  const values=[];
  for(let i=first;i<=last;i++){
    const value=i*step;
    if(!Number.isFinite(value)) continue;
    const rel=fraction(value,min,max);
    if(rel>=-1e-12&&rel<=1+1e-12) values.push(Math.min(max,Math.max(min,value)));
  }
  return { min,max,ticks:labelTicks(values) };
}

function yBounds(series, xmin, xmax) {
  let low=Infinity, high=-Infinity;
  for (const curve of series) {
    let prev=null;
    for(const p of curve.points) {
      if(!validPoint(p)){prev=null;continue;}
      if(p.x>=xmin && p.x<=xmax){low=Math.min(low,p.y);high=Math.max(high,p.y);}
      if(prev && curve.kind!=='scatter' && (p.x<xmin||p.x>xmax||prev.x<xmin||prev.x>xmax)) {
        const pair=clipAxis([prev,p],'x',xmin,xmax);
        if(pair){low=Math.min(low,pair[0].y,pair[1].y);high=Math.max(high,pair[0].y,pair[1].y);}
      }
      prev=p;
    }
  }
  if(low===Infinity) return {range:[0,1],extrema:null};
  if(low===high) {
    const delta=Math.abs(low)*0.05 || 1;
    const range=[Number.isFinite(low-delta)?low-delta:low,Number.isFinite(high+delta)?high+delta:high];
    return {range,extrema:[low,high]};
  }
  return {range:[low,high],extrema:[low,high]};
}

function arrangedLegend(curves,width,columns,font,measure,symbolFont=font) {
  if(!curves.length)return [];
  const marker=symbolFont*1.75, gap=font*1.35, leading=Math.max(font*1.25,symbolFont*.8);
  const minEntryWidth=symbolFont===font?marker+font:Math.min(marker+font,width);
  if(width < minEntryWidth)throw new Error('凡例に必要な幅を確保してください。');
  const labelMeasures=curves.map(curve=>curve.source==='formula'?measure.math:measure);
  const natural=curves.map((curve,i)=>marker+labelMeasures[i](curve.name));
  let widths=[];
  if(columns){
    const n=Math.min(columns,curves.length), available=width-gap*(n-1);
    if(available < n*minEntryWidth)throw new Error('凡例の列数を減らすか、図の幅を広げてください。');
    widths=Array(n).fill(0);
    natural.forEach((w,i)=>{widths[i%n]=Math.max(widths[i%n],w);});
    let left=available;
    const order=widths.map((w,i)=>({w,i})).sort((a,b)=>a.w-b.w);
    order.forEach(({w,i},j)=>{widths[i]=Math.min(w,left/(n-j));left-=widths[i];});
  }
  const rows=[];
  for(let i=0;i<curves.length;i++){
    const itemWidth=widths.length?widths[i%widths.length]:Math.min(width,natural[i]);
    let row=rows.at(-1);
    if(!row || (widths.length?i%widths.length===0:row.used+gap+itemWidth>width)){
      row={used:0,items:[],height:leading};rows.push(row);
    }
    const offset=row.items.length?row.used+gap:0;
    const lines=wrapLabel(curves[i].name,itemWidth-marker,labelMeasures[i]);
    row.items.push({curve:curves[i],offset,lines});row.used=offset+itemWidth;
    row.height=Math.max(row.height,lines.length*leading);
  }
  if(widths.length){
    const block=widths.reduce((a,b)=>a+b,0)+(widths.length-1)*gap;
    rows.forEach(row=>row.used=block);
  }
  return rows;
}

export function strokeFor(curve) {
  const width=curve.widthPt;
  const dashes=({dashed:[4,2.8],dotted:[0.12,2.5],dashdot:[4,2,0.12,2]})[curve.style];
  return `stroke="${curve.color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"${dashes?' stroke-dasharray="'+dashes.map(d=>fixed(d*width)).join(' ')+'"':''}`;
}

function statisticalStroke(curve,widthPt) {
  return strokeFor({color:curve.color,style:curve.style,widthPt:fixed(widthPt)});
}

function barFill(color) {
  const hex=color.slice(1);
  const channels=hex.length===3?Array.from(hex,c=>c+c):hex.match(/../g);
  // An opaque tint keeps the fill consistent when writing EMF.
  return '#'+channels.map(c=>Math.round(255*.53+parseInt(c,16)*.47).toString(16).padStart(2,'0')).join('');
}

function circleAt(x,y,r,color) {
  return `<circle cx="${fixed(x)}" cy="${fixed(y)}" r="${fixed(r)}" fill="${color}"/>`;
}

function drawFigureLegend(rows,left,right,startY,font,alignment,symbolFont=font,inside=false,drawText=textAt,side=null) {
  const flag=inside?' data-inside="true"':side?` data-side="${side}"`:'';
  const parts=[`<g class="plot-legend"${flag}>`];
  let rowTop=startY;
  for(const row of rows){
    const x0=alignment==='left'?left:alignment==='right'?right-row.used:(left+right-row.used)/2;
    for(const {curve,offset,lines} of row.items){
      const x=x0+offset, y=rowTop+font*.81;
      parts.push(`<g data-legend-series-id="${escapeXml(curve.id??'')}">`);
      if(isStatistical(curve)){
        const cx=x+symbolFont*.625, cy=y-font*.31, half=symbolFont*.28;
        const width=Math.min(curve.widthPt,symbolFont*.12);
        const attrs=`stroke="${curve.color}" stroke-width="${fixed(width)}"`;
        const styled=statisticalStroke(curve,width);
        if(curve.kind==='box'){
          parts.push(`<rect x="${fixed(cx-half)}" y="${fixed(cy-half)}" width="${fixed(half*2)}" height="${fixed(half*2)}" fill="none" ${styled}/>`);
          parts.push(line(cx-half,cy,cx+half,cy,attrs));
        }else if(curve.kind==='bar'){
          parts.push(`<rect x="${fixed(cx-half)}" y="${fixed(cy-half)}" width="${fixed(half*2)}" height="${fixed(half*2)}" fill="${barFill(curve.color)}" ${styled}/>`);
        }else{
          parts.push(line(cx,cy-half,cx,cy+half,styled),line(cx-half*.52,cy-half,cx+half*.52,cy-half,attrs),line(cx-half*.52,cy+half,cx+half*.52,cy+half,attrs));
          parts.push(circleAt(cx,cy,Math.min(curve.markerRadius,symbolFont*.16),curve.color));
        }
      }else{
        if(curve.kind!=='scatter')parts.push(line(x,y-.31*font,x+symbolFont*1.25,y-.31*font,strokeFor(curve)));
        if(curve.kind!=='line')parts.push(circleAt(x+symbolFont*.625,y-.31*font,curve.markerRadius,curve.color));
      }
      const attrs=(curve.source==='formula'?'class="formula-legend-label" ':'')+TEXT_ROLE.legend;
      lines.forEach((s,i)=>parts.push(drawText(x+symbolFont*1.75,y+font*1.25*i,s,'start',attrs)));
      parts.push('</g>');
    }
    rowTop+=row.height;
  }
  return parts.join('')+'</g>';
}

function drawFigureTitle(lines,left,right,top,alignment,font,offset=.84,leading=1.25,drawText=textAt) {
  if(!lines.length)return '';
  const anchor=alignment==='left'?'start':alignment==='right'?'end':'middle';
  const x=anchor==='start'?left:anchor==='end'?right:(left+right)/2;
  return '<g class="figure-title">'+lines.map((label,i)=>drawText(x,top+font*offset+i*leading*font,label,anchor,TEXT_ROLE.title)).join('')+'</g>';
}

function drawSideLegend(rows,band,plot,fromY,toY,size,symbolFont=size,drawText=textAt) {
  const height=rows.reduce((sum,row)=>sum+row.height,0);
  if(height>toY-fromY)throw new Error('凡例が図の高さに収まりません。図を高くするか、凡例を上か下へ移動してください。');
  const top=Math.max(fromY,Math.min(toY-height,(plot.top+plot.bottom-height)/2));
  return drawFigureLegend(rows,band.left,band.right,top,size,'left',symbolFont,false,drawText,band.side);
}

function drawInteriorLegend(series,placement,columns,plot,size,symbolFont,measure,artworkSize,getArtworkMeasure,drawText=textAt) {
  if(!series.length)return '';
  const {left,right,top,bottom,strokeWidth}=plot;
  const padding=symbolFont*.48+strokeWidth/2;
  const x1=left+padding,x2=right-padding;
  const width=x2-x1;
  const error=()=>new Error('凡例が描画領域に収まりません。図を大きくするか、凡例を外側に移動してください。');
  if(width<symbolFont*2.75)throw error();
  let rows;
  try{rows=arrangedLegend(series,width,columns,size,measure,symbolFont);}catch{throw error();}
  const height=rows.reduce((sum,row)=>sum+row.height,0);
  if(height>bottom-top-padding*2)throw error();
  const fromRight=placement.endsWith('right');
  const y=placement.startsWith('inside-bottom')?bottom-padding-height:top+padding;
  const measureArtwork=getArtworkMeasure();
  let rowTop=y;
  for(const row of rows){
    const rowLeft=fromRight?x2-row.used:x1;
    for(const {curve,offset,lines} of row.items){
      const measureLabel=curve.source==='formula'?measureArtwork.math:measureArtwork;
      const markerExtent=Math.max(curve.widthPt/2,isStatistical(curve)||curve.kind==='line'?0:curve.markerRadius);
      const halfWidth=curve.kind==='line'||curve.kind==='line-scatter'?Math.max(markerExtent,symbolFont*.625+curve.widthPt/2):markerExtent;
      const markerX=rowLeft+offset+symbolFont*.625, markerY=rowTop+size*.5;
      if(markerX-halfWidth<left||markerX+halfWidth>right||markerY-markerExtent<top||markerY+markerExtent>bottom)throw error();
      for(const [index,label] of lines.entries()){
        const labelX=rowLeft+offset+symbolFont*1.75;
        const labelY=rowTop+size*(.81+index*1.25);
        if(labelX+measureLabel(label)>right-strokeWidth/2||labelY-artworkSize*.92<top+strokeWidth/2||labelY+artworkSize*.23>bottom-strokeWidth/2)throw error();
      }
    }
    rowTop+=row.height;
  }
  return drawFigureLegend(rows,x1,x2,y,size,fromRight?'right':'left',symbolFont,true,drawText);
}

function spaceTickLabels(axis,length,horizontal,font,measure) {
  // Thin only text; explicit tick marks and gridlines remain at the selected interval.
  if(axis.ticks.length<=1)return axis.ticks;
  const extent=t=>horizontal?measure(t.label)/2:font*.51;
  const position=t=>fraction(t.value,axis.min,axis.max)*length;
  const first=axis.ticks[0], last=axis.ticks.at(-1);
  const selected=[first];let occupied=position(first)+extent(first);
  const gap=.32*font,limit=position(last)-extent(last)-gap;
  for(const tick of axis.ticks.slice(1,-1)){
    const place=position(tick), half=extent(tick);
    if(place-half>=occupied+gap && place+half<limit){selected.push(tick);occupied=place+half;}
  }
  if(position(last)-extent(last)>=position(first)+extent(first)+gap)selected.push(last);
  return selected;
}

function checkedNumber(value,min,max,label) {
  const n=Number(value);
  if(!Number.isFinite(n)||n<min||n>max)throw new Error(label+'の設定値を確認してください。');
  return n;
}

function isStatistical(curve) {
  return curve.kind==='box'||curve.kind==='emm'||curve.kind==='bar';
}

function categoryLayout(curves) {
  const entriesByLabel=new Map(), placements=new Map();
  for(const curve of curves){
    const groups=Array.isArray(curve.groups)?curve.groups:[];
    placements.set(curve,[]);
    for(const group of groups){
      const label=String(group.label);
      if(!entriesByLabel.has(label))entriesByLabel.set(label,[]);
      entriesByLabel.get(label).push({curve,group});
    }
  }
  const ticks=[];
  for(const [label,entries] of entriesByLabel){
    const value=ticks.length+1, spacing=.78/entries.length;
    ticks.push({value,label});
    entries.forEach(({curve,group},index)=>{
      const center=value+(index-(entries.length-1)/2)*spacing;
      placements.get(curve).push({label,group,center,width:spacing*.72});
    });
  }
  return {axis:{min:.5,max:Math.max(1,ticks.length)+.5,ticks},placements};
}

function categoryBounds(series,includeZero) {
  let low=includeZero?0:Infinity, high=includeZero?0:-Infinity;
  for(const curve of series){
    for(const {group} of curve.placements){
      low=Math.min(low,group.low);
      high=Math.max(high,group.high);
      for(const outlier of group.outliers||[]){
        low=Math.min(low,outlier);
        high=Math.max(high,outlier);
      }
    }
  }
  if(low===Infinity)return [0,1];
  if(low!==high)return [low,high];
  const delta=Math.abs(low)*.05||1;
  return [Number.isFinite(low-delta)?low-delta:low,Number.isFinite(high+delta)?high+delta:high];
}

function paddedCategoryBounds(low,high,clearance,axisHeight) {
  if(!clearance)return [low,high];
  const fraction=Math.min(.22,clearance/axisHeight);
  // Compute padding against half the span to avoid overflow for extreme finite measurements.
  const padding=(high/2-low/2)*(2*fraction/(1-2*fraction));
  return [Math.max(-Number.MAX_VALUE,low-padding),Math.min(Number.MAX_VALUE,high+padding)];
}

function padNumericAxis(axis,extrema,clearance,height) {
  if(!extrema||!clearance)return axis;
  const share=Math.min(.22,clearance/height);
  const [low,high]=extrema;
  const [bothLow,bothHigh]=paddedCategoryBounds(low,high,clearance,height);
  // Keep the tick values. Expand the viewport for ink only where each edge needs room.
  const oneEdge=2*share/(1-share);
  // A zero lower tick is also the horizontal axis. Give its stroke room in
  // the SVG clip instead of introducing a negative range for positive data.
  const zeroBase=axis.min===0&&low>=0;
  const min=zeroBase?0:Math.max(-Number.MAX_VALUE,Math.min(axis.min,bothLow,low-(axis.max/2-low/2)*oneEdge));
  const max=Math.min(Number.MAX_VALUE,Math.max(axis.max,bothHigh,high+(high/2-axis.min/2)*oneEdge));
  return min===axis.min&&max===axis.max?axis:{...axis,min,max};
}

function xyInkClearance(series,axisStroke) {
  if(!series.length)return 0;
  const radius=series.reduce((largest,curve)=>Math.max(largest,
    curve.kind==='scatter'?0:curve.widthPt/2,curve.kind==='line'?0:curve.markerRadius),0);
  return radius+axisStroke/2+.4;
}

function categoryTickLabels(axis,axisWidth,font,measure) {
  const slot=axisWidth/(axis.max-axis.min);
  const step=Math.max(1,Math.ceil(2.5*font/slot));
  const labels=[];
  for(let i=Math.min(Math.floor((step-1)/2),Math.floor((axis.ticks.length-1)/2));i>=0&&i<axis.ticks.length;i+=step){
    const tick=axis.ticks[i];
    const edgeDistance=slot*Math.min(tick.value-axis.min,axis.max-tick.value);
    const width=Math.max(0,Math.min(2*edgeDistance,slot*step)-.36*font);
    if(width<measure('…'))continue;
    const lines=wrapLabel(tick.label,width,measure);
    if(lines.length>3){
      const tail=Array.from(lines[2]);
      while(tail.length&&measure(tail.join('')+'…')>width)tail.pop();
      lines.splice(2,lines.length,tail.join('').trimEnd()+'…');
    }
    labels.push({value:tick.value,label:tick.label,lines});
  }
  return labels;
}

function statisticalMark(curve,placement,tx,y,ty,font) {
  const {group,center,width}=placement;
  const widthLimit={box:1.3,emm:.62,bar:1.85}[curve.kind];
  const cx=tx(center), half=Math.min(font*widthLimit,tx(center+width/2)-cx);
  const strokeWidth=Math.min(curve.widthPt,half*.7);
  const styled=statisticalStroke(curve,strokeWidth);
  const inRange=value=>value>=y.min&&value<=y.max;
  const clamped=value=>ty(Math.max(y.min,Math.min(y.max,value)));
  const vertical=(at,low,high)=>high>=y.min&&low<=y.max?line(at,clamped(low),at,clamped(high),styled):'';
  const horizontal=(value,radius,attrs)=>inRange(value)?line(cx-radius,ty(value),cx+radius,ty(value),attrs):'';
  const parts=[`<g class="plot-${curve.kind}" data-group="${escapeXml(placement.label)}" fill="none" stroke="${curve.color}" stroke-width="${fixed(strokeWidth)}">`];
  if(curve.kind==='box'){
    parts.push(vertical(cx,group.low,group.q1),vertical(cx,group.q3,group.high));
    parts.push(horizontal(group.low,half*.58),horizontal(group.high,half*.58));
    parts.push(vertical(cx-half,group.q1,group.q3),vertical(cx+half,group.q1,group.q3));
    parts.push(horizontal(group.q1,half,styled),horizontal(group.q3,half,styled),horizontal(group.median,half));
    for(const value of group.outliers||[]){
      if(inRange(value))parts.push(`<circle class="plot-outlier" cx="${fixed(cx)}" cy="${fixed(ty(value))}" r="${fixed(Math.min(half*.72,curve.markerRadius*.7))}"/>`);
    }
  }else{
    if(curve.kind==='bar'){
      const low=Math.min(0,group.mean),high=Math.max(0,group.mean);
      const top=clamped(high),height=clamped(low)-top;
      if(height>0){
        const border=inRange(group.mean)?styled:'stroke="none"';
        parts.push(`<rect class="plot-bar-body" x="${fixed(cx-half)}" y="${fixed(top)}" width="${fixed(half*2)}" height="${fixed(height)}" fill="${barFill(curve.color)}" ${border}/>`);
        if(!inRange(group.mean))parts.push(vertical(cx-half,low,high),vertical(cx+half,low,high),horizontal(0,half,styled));
      }else if(group.mean===0){
        parts.push(horizontal(0,half,styled));
      }
    }
    if(curve.kind==='emm'||group.low!==group.high){
      const cap=Math.min(half*.55,font*.36);
      parts.push('<g class="plot-ci">',vertical(cx,group.low,group.high),horizontal(group.low,cap),horizontal(group.high,cap),'</g>');
    }
    if(curve.kind==='emm'&&inRange(group.mean)){
      parts.push(`<circle class="plot-estimate" cx="${fixed(cx)}" cy="${fixed(ty(group.mean))}" r="${fixed(Math.min(half*.8,curve.markerRadius))}" fill="${curve.color}" stroke="none"/>`);
    }
  }
  return parts.join('')+'</g>';
}

function comparisonEndpoints(comparisons,series) {
  const centers=new Map(series.map(curve=>[curve.id,new Map(curve.placements.map(mark=>[mark.label,mark.center]))]));
  const items=[];
  for(const comparison of comparisons){
    const endpoint=point=>centers.get(point?.seriesId)?.get(String(point?.group));
    const from=endpoint(comparison.from), to=endpoint(comparison.to);
    const label=String(comparison.label??'').trim();
    if(from==null||to==null||from===to||!label)continue;
    items.push({from:Math.min(from,to),to:Math.max(from,to),label});
  }
  return items.sort((a,b)=>(a.to-a.from)-(b.to-b.from)||a.from-b.from);
}

function comparisonLayout(items,axis,left,right,textLeft,textRight,font,measure) {
  const levels=[];
  const tx=value=>left+fraction(value,axis.min,axis.max)*(right-left);
  for(const {from,to,label} of items){
    const x1=tx(from), x2=tx(to);
    const lines=wrapLabel(label,textRight-textLeft,measure);
    const half=Math.max(0,...lines.map(measure))/2;
    const center=Math.max(textLeft+half,Math.min(textRight-half,(x1+x2)/2));
    const start=Math.min(x1,center-half)-font*.25, end=Math.max(x2,center+half)+font*.25;
    let level=levels.find(candidate=>candidate.items.every(item=>item.end<start||item.start>end));
    if(!level){
      level={items:[],height:0};
      levels.push(level);
    }
    level.items.push({x1,x2,center,lines,start,end,label});
    level.height=Math.max(level.height,font*(1.22*lines.length+.88));
  }
  return {levels,height:levels.reduce((sum,level)=>sum+level.height,0)};
}

function fitCenter(center,width,left,right) {
  if(width>=right-left)return (left+right)/2;
  return Math.max(left+width/2,Math.min(right-width/2,center));
}

function textInkBox(measure,size,x,y,label,anchor,rotated=false) {
  const metrics=measure.metrics?.(label);
  const width=metrics?.width??measure(label);
  const shift=anchor==='start'?0:anchor==='end'?-width:-width/2;
  const left=shift-(metrics?.actualBoundingBoxLeft??0),right=shift+(metrics?.actualBoundingBoxRight??width);
  const top=-(metrics?.actualBoundingBoxAscent??size*.82),bottom=metrics?.actualBoundingBoxDescent??size*.22;
  if(rotated===90)return {left:x-bottom,right:x-top,top:y+left,bottom:y+right};
  if(rotated)return {left:x+top,right:x+bottom,top:y-right,bottom:y-left};
  return {left:x+left,right:x+right,top:y+top,bottom:y+bottom};
}

const NUMERIC_TICK='class="numeric-tick"';
const X_CONTROL='data-axis-control="x"',Y_CONTROL='data-axis-control="y"',Y2_CONTROL='data-axis-control="y2"';
const textRoles=['xLabel','yLabel','y2Label','xTicks','yTicks','y2Ticks','title','legend'];
const TEXT_ROLE=Object.fromEntries(textRoles.map(role=>[role,'data-plot-text="'+role+'"']));
const X_TICK=NUMERIC_TICK+' '+X_CONTROL+' '+TEXT_ROLE.xTicks,Y_TICK=NUMERIC_TICK+' '+Y_CONTROL+' '+TEXT_ROLE.yTicks;
const RIGHT_TICK=NUMERIC_TICK+' data-axis="right" '+Y2_CONTROL+' '+TEXT_ROLE.y2Ticks;
const X_LABEL='class="x-label" '+X_CONTROL+' '+TEXT_ROLE.xLabel,Y_LABEL='class="y-label" '+Y_CONTROL+' '+TEXT_ROLE.yLabel,Y2_LABEL='class="y2-label" '+Y2_CONTROL+' '+TEXT_ROLE.y2Label;

function centeredTickX(measure,size,x,label) {
  const {left,right}=textInkBox(measure,size,0,0,label,'middle');
  return x-(left+right)/2;
}

function alignedTickY(measure,size,x,y,label,anchor='end') {
  const {left,right,top,bottom}=textInkBox(measure,size,0,0,label,anchor);
  return {x:x-(anchor==='start'?left:right),y:y-(top+bottom)/2,label};
}

function positionedText(x,y,label,anchor,attrs,rotation=0) {
  if(!rotation)return textAt(x,y,label,anchor,attrs);
  return textAt(0,0,label,anchor,attrs+' transform="translate('+fixed(x)+' '+fixed(y)+') rotate('+rotation+')"');
}

function textRole(attrs) {
  return attrs.match(/data-plot-text="([^"]+)"/)?.[1];
}

function verticalTitle(lines,edge,center,step,size,measure,angle,right,draw=positionedText,smallInset=.25) {
  const direction=right?1:-1;
  const reversed=angle===direction*90;
  const attrs=right?Y2_LABEL:Y_LABEL;
  return lines.map((label,i)=>{
    const ink=textInkBox(measure,size,0,0,label,'middle',angle);
    const inside=right?-ink.left:ink.right;
    const offset=Math.max(inside,size*(reversed?smallInset:.82));
    const lane=reversed?lines.length-1-i:i;
    return draw(edge+direction*(lane*step+offset),center,label,'middle',attrs,angle);
  }).join('');
}

function layoutText(layout,x,y,label,anchor='middle',attrs='',rotated=false,inside=false) {
  const face=layout.typography[textRole(attrs)]??layout;
  const measure=attrs.startsWith(NUMERIC_TICK)?face.ink:isMathText(attrs)?face.measure.math:face.measure;
  if(label.trim())layout.boxes.push({...textInkBox(measure,face.size,x,y,label,anchor,rotated),inside});
  return layout.drawArtwork(x,y,label,anchor,attrs,rotated);
}

function layoutScore(boxes,plot,width,height) {
  const tolerance=.2;
  // Font hinting and vector/raster alignment can shift ink slightly at a paper edge.
  const inkMargin=.95;
  const overlap=(a,b)=>Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left)-tolerance)
    *Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)-tolerance);
  const sorted=boxes.slice().sort((a,b)=>a.top-b.top);
  let score=0;
  for(const [index,box] of sorted.entries()){
    score+=Math.max(0,inkMargin-box.left,box.right-width+inkMargin,inkMargin-box.top,box.bottom-height+inkMargin)*20;
    if(!box.inside)score+=overlap(box,plot);
    for(let i=index+1;i<sorted.length&&sorted[i].top<box.bottom-tolerance;i++)score+=overlap(box,sorted[i]);
  }
  return score;
}

function drawComparisons(levels,anchor,font,strokeWidth,textLayout) {
  const drawText=textLayout?.draw??textAt;
  const parts=[`<g class="plot-comparisons" stroke-width="${fixed(Math.min(strokeWidth,Math.max(.55,font*.1)))}">`];
  for(const {items,height} of levels){
    const rail=anchor-font*.42;
    for(const {x1,x2,center,lines,label,start,end} of items){
      const path=`M${fixed(x1)} ${fixed(anchor)}V${fixed(rail)}H${fixed(x2)}V${fixed(anchor)}`;
      parts.push(`<path class="comparison-bracket" d="${path}" fill="none" stroke="${INK}"/>`);
      let captions=lines, captionX=center;
      if(textLayout){
        const {page,measure}=textLayout;
        const preceding=items.filter(item=>item.end<start).map(item=>(item.end+start)/2);
        const following=items.filter(item=>item.start>end).map(item=>(item.start+end)/2);
        const left=Math.max(page.left,...preceding),right=Math.min(page.right,...following);
        captions=wrapLabel(label,right-left,measure);
        captionX=fitCenter(center,Math.max(0,...captions.map(measure)),left,right);
      }
      captions.forEach((caption,index)=>{
        const baseline=textLayout
          ?rail-font*.12-textLayout.size*(.21+(captions.length-1-index)*1.16)
          :rail-font*(.35+(lines.length-1-index)*1.22);
        parts.push(drawText(captionX,baseline,caption,'middle','class="comparison-label"'));
      });
    }
    anchor-=height;
  }
  return parts.join('')+'</g>';
}

function adjustedPageText(plotTitle,series,options,columns,firstY,font,layout) {
  const {page,typography}=layout;
  const {size:titleSize,measure:titleMeasure}=typography.title;
  const {size,measure}=typography.legend;
  const {legendPosition,titlePosition,titleAlign,legendAlign}=options;
  const width=page.right-page.left;
  const titleLines=wrapLabel(plotTitle,width,titleMeasure);
  const titleHeight=titleLines.length?(titleLines.length-1)*titleSize*1.16+titleSize*1.04:0;
  const bottomTitle=titlePosition==='bottom';
  const titleTop=bottomTitle?page.bottom-titleHeight:page.top;
  const parts=[drawFigureTitle(titleLines,page.left,page.right,titleTop,titleAlign,titleSize,.82,1.16,layout.draw)];
  const topTitleHeight=bottomTitle?0:titleHeight;
  const upperTextLimit=page.top+topTitleHeight+(topTitleHeight?font*.18:0);
  let lowerTextLimit=bottomTitle&&titleLines.length?titleTop-font*.18:page.bottom;
  if((legendPosition==='top'||legendPosition==='bottom')&&series.length){
    const marker=font*1.75,gap=size*1.35;
    const possibleColumns=Math.max(1,Math.floor((width+gap)/(marker+size+gap)));
    let rows=arrangedLegend(series,width,Math.min(columns,possibleColumns),size,measure,font);
    let legendHeight=rows.reduce((sum,row)=>sum+row.height,0);
    if(columns&&legendPosition==='top'&&page.top+topTitleHeight+legendHeight>firstY){
      const wrapped=arrangedLegend(series,width,0,size,measure,font);
      const wrappedHeight=wrapped.reduce((sum,row)=>sum+row.height,0);
      if(wrappedHeight<legendHeight){rows=wrapped;legendHeight=wrappedHeight;}
    }
    const top=legendPosition==='bottom'?lowerTextLimit-legendHeight:Math.max(page.top,Math.min(upperTextLimit,firstY+font*.17-legendHeight));
    if(legendPosition==='bottom')lowerTextLimit=top-font*.18;
    parts.push(drawFigureLegend(rows,page.left,page.right,top,size,legendAlign,font,false,layout.draw));
  }
  return {parts,lowerTextLimit,upperTextLimit};
}

function wrapCategoryText(labels,left,right,tx,size,measure) {
  return labels.map((tick,index)=>{
    const center=tx(tick.value);
    const before=index?tx(labels[index-1].value):2*left-center;
    const after=index+1<labels.length?tx(labels[index+1].value):2*right-center;
    const width=Math.max(size*.5,Math.min(center-before,after-center)-size*.18);
    return {...tick,center,lines:wrapLabel(tick.label,width,measure)};
  });
}

function adjustedAxisText(geometry,categoryLabels,plot,layout,options) {
  const {x,y,y2,tx,ty,ty2}=geometry;
  const {left,right,top,bottom,axisInk}=plot;
  const {page,typography,lowerTextLimit}=layout;
  const {xLabel,yLabel,y2Label,yAngle,y2Angle,labelGapX,labelGapY,showLeft}=options;
  const {xTicks:xFace,yTicks:yFace,y2Ticks:y2Face}=typography;
  const xTitle=typography.xLabel,yTitle=typography.yLabel,y2Title=typography.y2Label;
  const tickLeading=xFace.size*1.16;
  const axisWidth=right-left,axisHeight=bottom-top;
  const parts=['<g class="tick-labels">'];
  let tickTop=bottom+axisInk.x.outside+axisInk.x.stroke/2+xFace.size*.14;
  const tickRight=left-axisInk.y.outside-axisInk.y.stroke/2-yFace.size*.18;
  const xTickLeft=Math.max(page.left,tickRight+yFace.size*.16);
  const yTicks=showLeft&&layout.sparse?spaceTickLabels({...y,ticks:layout.tickLabels.y},axisHeight,false,yFace.size,yFace.measure):layout.tickLabels.y;
  const yLabels=yTicks.map(tick=>alignedTickY(yFace.ink,yFace.size,tickRight,ty(tick.value),tick.label));
  const yInk=yLabels.map(({x,y,label})=>textInkBox(yFace.ink,yFace.size,x,y,label,'end'));
  const tickLeft=right+axisInk.y2.outside+axisInk.y2.stroke/2+y2Face.size*.18;
  const y2Ticks=y2&&layout.sparse?spaceTickLabels({...y2,ticks:layout.tickLabels.y2},axisHeight,false,y2Face.size,y2Face.measure):layout.tickLabels.y2;
  const rightLabels=y2Ticks.map(tick=>alignedTickY(y2Face.ink,y2Face.size,tickLeft,ty2(tick.value),tick.label,'start'));
  const rightInk=rightLabels.map(({x,y,label})=>textInkBox(y2Face.ink,y2Face.size,x,y,label,'start'));
  const verticalInk=yInk.concat(rightInk);
  const numericTicks=()=>layout.sparse?spaceTickLabels({...x,ticks:layout.tickLabels.x},axisWidth,true,xFace.size,xFace.measure):layout.tickLabels.x;
  const xTicks=categoryLabels
    ?wrapCategoryText(categoryLabels,xTickLeft,page.right,tx,xFace.size,xFace.measure)
    :numericTicks().map(tick=>({label:tick.label,center:centeredTickX(xFace.ink,xFace.size,tx(tick.value),tick.label),lines:[tick.label]}));
  // Keep x numerals centered on the tick marks. Clear a crowded corner vertically.
  const tickBaseline=tickTop+xFace.size*.82;
  let clearance=0;
  for(const {center,lines} of xTicks){
    if(!lines.length)continue;
    const ink=textInkBox(categoryLabels?xFace.measure:xFace.ink,xFace.size,center,tickBaseline,lines[0],'middle');
    for(const yBox of verticalInk){
      if(ink.left<yBox.right+.35&&ink.right>yBox.left-.35)clearance=Math.max(clearance,yBox.bottom+.45-ink.top);
    }
  }
  tickTop+=clearance;
  let xTickRows=0;
  for(const {label,center,lines} of xTicks){
    xTickRows=Math.max(xTickRows,lines.length);
    const attrs=categoryLabels?`data-category="${escapeXml(label)}" ${X_CONTROL} ${TEXT_ROLE.xTicks}`:X_TICK;
    lines.forEach((label,i)=>parts.push(layout.draw(center,tickTop+xFace.size*.82+i*tickLeading,label,'middle',attrs)));
  }
  for(const {x,y,label} of yLabels)parts.push(layout.draw(x,y,label,'end',Y_TICK));
  for(const {x,y,label} of rightLabels)parts.push(layout.draw(x,y,label,'start',RIGHT_TICK));
  parts.push('</g>');
  const centerX=(left+right)/2,centerY=(top+bottom)/2;
  const xLines=wrapLabel(xLabel,2*Math.min(centerX-page.left,page.right-centerX),xTitle.measure.math);
  const belowTicks=tickTop+xTickRows*tickLeading;
  const xLeading=xTitle.size*1.16;
  const xGap=Math.max(0,Math.min(labelGapX,lowerTextLimit-belowTicks-xLines.length*xLeading));
  xLines.forEach((label,i)=>parts.push(layout.draw(centerX,belowTicks+xGap+xTitle.size*.82+i*xLeading,label,'middle',X_LABEL)));
  const yLines=wrapLabel(yLabel,axisHeight,yTitle.measure.math);
  const beforeTicks=tickRight-Math.max(0,...yTicks.map(tick=>yFace.measure(tick.label)));
  const yLeading=yTitle.size*1.16;
  const yGap=Math.max(0,Math.min(labelGapY,beforeTicks-page.left-yLines.length*yLeading));
  parts.push(verticalTitle(yLines,beforeTicks-yGap,centerY,yLeading,yTitle.size,yTitle.measure.math,yAngle,false,layout.draw,.21));
  if(y2Label){
    const rightLines=wrapLabel(y2Label,axisHeight,y2Title.measure.math);
    const afterTicks=Math.max(tickLeft,...rightInk.map(box=>box.right));
    const leading=y2Title.size*1.16;
    const gap=Math.max(0,Math.min(labelGapY,page.right-afterTicks-rightLines.length*leading));
    parts.push(verticalTitle(rightLines,afterTicks+gap,centerY,leading,y2Title.size,y2Title.measure.math,y2Angle,true,layout.draw,.21));
  }
  return parts.join('');
}

function selectTextLayout(reference,geometryAt,planAt) {
  const geometries=new Map([[0,reference]]);
  let best,firstError;
  const by=amount=>{
    if(!geometries.has(amount)){
      try{geometries.set(amount,geometryAt(amount));}
      catch{geometries.set(amount,null);}
    }
    return geometries.get(amount);
  };
  function trial(amount,sparse) {
    const geometry=by(amount);
    if(!geometry)return null;
    try{
      const result={geometry,...planAt(geometry,sparse)};
      if(!best||result.score<best.score)best=result;
      return result;
    }catch(error){firstError??=error;return null;}
  }
  for(const sparse of [false,true]){
    const start=trial(0,sparse);
    if(start?.score===0)return {...start,stage:sparse?'sparse':'reflowed'};
    // Search from the original geometry toward full reflow, keeping the original domains and ticks.
    for(let step=1;step<=8;step++){
      let high=step/8,low=(step-1)/8;
      let fit=trial(high,sparse);
      if(fit?.score!==0)continue;
      for(let i=0;i<4;i++){
        const midpoint=(low+high)/2;
        const next=trial(midpoint,sparse);
        if(next?.score===0){fit=next;high=midpoint;}else low=midpoint;
      }
      return {...fit,stage:sparse?'sparse':'relaxed'};
    }
  }
  if(best)return {...best,stage:'overflow'};
  throw firstError;
}

export function renderFigure(curves,settings={},comparisons=[]) {
  const o={...defaultFigureSettings,...settings};
  const widthMm=checkedNumber(o.widthMm,1,1200,'図の幅'), heightMm=checkedNumber(o.heightMm,1,1200,'図の高さ');
  const width=widthMm*PT_PER_MM,height=heightMm*PT_PER_MM;
  const artworkFont=checkedNumber(o.fontSizePt,1,140,'フォントサイズ');
  // Keep tick selection, text wrapping and plot geometry tied to the captured size.
  const font=o.layoutFontSizePt==null?artworkFont:checkedNumber(o.layoutFontSizePt,1,140,'配置を固定したときの文字サイズ');
  const strokeWidth=checkedNumber(o.axisWidthPt,0.05,30,'軸線の太さ');
  const seriesWidth=checkedNumber(o.lineWidthPt,0.05,30,'曲線の太さ');
  const fontName=String(o.fontFamily||'Times New Roman');
  const family=Object.hasOwn(FONT_STACKS,fontName)?FONT_STACKS[fontName]:'"'+fontName.replace(/["\\\u0000-\u001F]/g,'').slice(0,120)+'", "Yu Mincho", serif';
  const measure=textMetrics(family,font);
  const textSizes=Object.fromEntries(textRoles.filter(role=>o.textSizes?.[role]!=null).map(role=>[
    role,checkedNumber(o.textSizes[role],1,140,'フォントサイズ')
  ]));
  function typographyAt(size,baseMeasure,amount){
    // Measuring numeric ink at a larger scale limits pixel rounding as the slider moves.
    const face=(pt,measure)=>({size:pt,measure,ink:textMetrics(family,pt,16)});
    const base=face(size,baseMeasure);
    const faces=new Map([[size,base]]);
    const entries=textRoles.map(role=>{
      const pt=size+((textSizes[role]??artworkFont)-artworkFont)*amount;
      if(!faces.has(pt))faces.set(pt,face(pt,textMetrics(family,pt)));
      return [role,faces.get(pt)];
    });
    return Object.fromEntries([['base',base],...entries]);
  }
  const artwork=typographyAt(artworkFont,textMetrics(family,artworkFont),1);
  const drawArtwork=(x,y,label,anchor,attrs='',angle=0)=>{
    const size=artwork[textRole(attrs)]?.size??artworkFont;
    return positionedText(x,y,label,anchor,attrs+(size===artworkFont?'':' font-size="'+fixed(size)+'"'),angle);
  };
  const marginLeft=checkedNumber(o.marginLeftMm,0,widthMm,'左余白')*PT_PER_MM;
  const marginRight=checkedNumber(o.marginRightMm,0,widthMm,'右余白')*PT_PER_MM;
  const marginTop=checkedNumber(o.marginTopMm,0,heightMm,'上余白')*PT_PER_MM;
  const marginBottom=checkedNumber(o.marginBottomMm,0,heightMm,'下余白')*PT_PER_MM;
  const labelGapX=checkedNumber(o.xLabelGapMm,0,200,'横軸ラベルの距離')*PT_PER_MM;
  const labelGapY=checkedNumber(o.yLabelGapMm,0,200,'縦軸ラベルの距離')*PT_PER_MM;
  const innerWidth=width-marginLeft-marginRight,innerHeight=height-marginTop-marginBottom;
  if(innerWidth<font*4 || innerHeight<font*4)throw new Error('用紙に描画領域が収まりません。図の寸法または余白を調整してください。');
  const categorical=curves.some(isStatistical);
  if(categorical&&!curves.every(isStatistical))throw new Error('カテゴリ軸の図と XY 系列は同じ図に描けません。');
  const categories=categorical?categoryLayout(curves):null;
  const xMin=Number(o.xMin),xMax=Number(o.xMax);
  if(!categorical&&(!Number.isFinite(xMin)||!Number.isFinite(xMax)||xMin>=xMax))throw new Error('横軸の上限を下限より大きくしてください。');
  const series=curves.filter(c=>c.visible!==false&&!c.hidden).map((c,i)=>{
    const lineWidth=c.widthPt==null?seriesWidth:checkedNumber(c.widthPt,.05,30,'曲線の太さ');
    return {...c,name:String(c.name||('Series '+(i+1))),points:Array.isArray(c.points)?c.points:[],
      color:/^#(?:[a-f\d]{3}|[a-f\d]{6})$/i.test(c.color)?c.color:SERIES_COLORS[i%SERIES_COLORS.length],
      kind:categorical||['scatter','line-scatter'].includes(c.kind)?c.kind:'line',widthPt:lineWidth,
      ...(categorical?{placements:categories.placements.get(c)}:{}),
      markerRadius:c.markerSizePt==null?Math.max(1.5,lineWidth*1.4):checkedNumber(c.markerSizePt,.25,40,'点の大きさ')/2};
  });
  const visibleBars=series.some(c=>c.kind==='bar');
  const onlyBars=visibleBars&&series.every(c=>c.kind==='bar');
  const rightSeries=categorical?[]:series.filter(c=>c.yAxis==='right');
  const leftSeries=rightSeries.length?series.filter(c=>c.yAxis!=='right'):series;
  const showLeft=!rightSeries.length||leftSeries.length>0;
  const rangeAuto=!showLeft||o.yMin==null||o.yMin==='';
  if(showLeft&&rangeAuto!==(o.yMax==null||o.yMax===''))throw new Error('縦軸の上限と下限を両方指定してください。');
  const leftData=rangeAuto&&!categorical?yBounds(leftSeries,xMin,xMax):null;
  const [minY,maxY]=rangeAuto?(leftData?.range??categoryBounds(series,visibleBars)):[Number(o.yMin),Number(o.yMax)];
  if(!Number.isFinite(minY)||!Number.isFinite(maxY)||minY>=maxY)throw new Error('縦軸の上限を下限より大きくしてください。');
  if(!rangeAuto&&curves.some(c=>c.kind==='bar')&&(minY>0||maxY<0))throw new Error('棒グラフの縦軸範囲には 0 を含めてください。');
  let secondary=null;
  if(rightSeries.length){
    const auto=o.y2Min==null||o.y2Min==='';
    if(auto!==(o.y2Max==null||o.y2Max===''))throw new Error('右縦軸の上限と下限を両方指定してください。');
    const data=auto?yBounds(rightSeries,xMin,xMax):null;
    const [min,max]=data?.range??[Number(o.y2Min),Number(o.y2Max)];
    if(!Number.isFinite(min)||!Number.isFinite(max)||min>=max)throw new Error('右縦軸の上限を下限より大きくしてください。');
    secondary={min,max,auto,extrema:data?.extrema};
  }
  const plotTitle=String(o.title||'').trim();
  const legendPos=o.legendPosition;
  const insideLegend=/^inside-(?:top|bottom)-(?:left|right)$/.test(legendPos);
  const sideLegend=legendPos==='left'||legendPos==='right';
  const bottomTitle=o.titlePosition==='bottom';
  const columns=checkedNumber(o.legendColumns,0,6,'凡例の列数');
  if(!Number.isInteger(columns))throw new Error('凡例の列数を整数で指定してください。');
  const tickStroke=Math.min(strokeWidth,Math.max(.55,.1*font));
  const axisInk=Object.fromEntries(['x','y','y2'].map(axis=>{
    const stroke=o.axisWidths?.[axis]==null?strokeWidth:checkedNumber(o.axisWidths[axis],.05,30,'軸線の太さ');
    const tick=Math.min(stroke,Math.max(.55,.1*font));
    // Clear the visible edge of a thick axis before reserving space for ticks and labels.
    const clearance=(stroke-tick)/2,length=clearance+Math.max(.32*font,1.6*tick);
    return [axis,{stroke,tick,length,outside:o.tickDirection==='out'?length:clearance}];
  }));
  const horizontalStroke=Math.max(strokeWidth,axisInk.x.stroke);
  const leftClearance=leftData?.extrema?xyInkClearance(leftSeries,horizontalStroke):0;
  const rightClearance=secondary?.extrema?xyInkClearance(rightSeries,horizontalStroke):0;
  const endpoints=categorical&&comparisons.length?comparisonEndpoints(comparisons,series):[];
  const markerClearance=categorical&&rangeAuto&&series.length
    ?series.reduce((largest,c)=>Math.max(largest,Math.min(font*1.45,c.markerRadius+c.widthPt/2)),0)+Math.min(strokeWidth/2,font*.5)+.4
    :0;
  const xLabel=String(o.xLabel||''),yLabel=showLeft?String(o.yLabel||''):'',y2Label=secondary?String(o.y2Label||''):'';
  const yAngle=o.yLabelDirection==='down'?90:-90,y2Angle=o.y2LabelDirection==='down'?90:-90;
  function geometryAt(size,measureText,frozen,amount=0) {
    const typography=typographyAt(size,measureText,amount);
    const {xTicks:xFace,yTicks:yFace,y2Ticks:y2Face,title:titleFace,legend:legendFace}=typography;
    const xTitle=typography.xLabel,yTitle=typography.yLabel,y2Title=typography.y2Label;
    const titleLines=wrapLabel(plotTitle,innerWidth,titleFace.measure);
    const titleHeight=titleLines.length?titleFace.size*(titleLines.length*1.25+.38):0;
    const rows=legendPos==='none'||insideLegend||sideLegend?[]:arrangedLegend(series,innerWidth,columns,legendFace.size,legendFace.measure,size);
    const sideLimit=Math.min(innerWidth*.48,Math.max(innerWidth*.42,font*1.75+legendFace.size));
    const sideRows=sideLegend?arrangedLegend(series,sideLimit,1,legendFace.size,legendFace.measure,font):[];
    const sideWidth=sideRows[0]?.used??0;
    const sideInset=sideWidth?sideWidth+legendFace.size*.72:0;
    const axisMarginLeft=marginLeft+(legendPos==='left'?sideInset:0);
    const axisMarginRight=width-marginRight-(legendPos==='right'?sideInset:0);
    const sideBand=sideWidth?{
      side:legendPos,
      left:legendPos==='left'?marginLeft:width-marginRight-sideWidth,
      right:legendPos==='left'?marginLeft+sideWidth:width-marginRight
    }:null;
    const legendHeight=rows.reduce((sum,row)=>sum+row.height,0);
    const legendBlock=rows.length?legendHeight+.48*legendFace.size:0;
    const legendTop=marginTop+(bottomTitle?0:titleHeight);
    const outsideBottom=height-marginBottom-(bottomTitle?titleHeight:0);
    const firstY=legendTop+(legendPos==='top'?legendBlock:0);
    const lastY=outsideBottom-(legendPos==='bottom'?legendBlock:0);
    const baseTop=firstY+size*.58+strokeWidth/2;
    const compareAt=(left,right)=>comparisonLayout(endpoints,categories.axis,left,right,axisMarginLeft,axisMarginRight,size,measureText);
    // Reserve text space iteratively because less space on either axis can add wrapped lines.
    let left=axisMarginLeft,right=axisMarginRight,bottom=lastY,top=baseTop;
    let x,y,y2=null,xLines,yLines,y2Lines=[],yTickWidth,y2TickWidth=0,categoryLabels=[],xTickTextHeight=0;
    for(let iteration=0;iteration<8;iteration++){
      if(endpoints.length)top=baseTop+compareAt(left,right).height;
      const axisWidth=right-left,axisHeight=bottom-top;
      if(axisWidth<font*2.1||axisHeight<font*1.95)throw new Error('ラベルと凡例が図に収まりません。図を大きくするか文字・余白を小さくしてください。');
      x=frozen?.x??(categorical?categories.axis:withStep(xMin,xMax,Math.max(2,Math.min(10,Math.floor(axisWidth/(size*3.2)))),o.xStep));
      const [bottomY,topY]=paddedCategoryBounds(minY,maxY,markerClearance,axisHeight);
      const yTickTarget=Math.max(2,Math.min(8,Math.floor(axisHeight/(size*2.25))));
      y=frozen?.y??withStep(onlyBars&&minY===0?0:bottomY,onlyBars&&maxY===0?0:topY,yTickTarget,showLeft?o.yStep:null,rangeAuto);
      if(secondary){
        y2=frozen?.y2??withStep(secondary.min,secondary.max,yTickTarget,o.y2Step,secondary.auto);
        y2TickWidth=Math.max(0,...y2.ticks.map(t=>y2Face.measure(t.label)));
        y2Lines=wrapLabel(y2Label,axisHeight,y2Title.measure.math);
      }
      yTickWidth=showLeft?Math.max(0,...y.ticks.map(t=>yFace.measure(t.label))):0;
      xLines=wrapLabel(xLabel,axisWidth,xTitle.measure.math);
      yLines=wrapLabel(yLabel,axisHeight,yTitle.measure.math);
      const firstTick=categorical?null:x.ticks[0],lastTick=x.ticks.at(-1);
      if(categorical){
        categoryLabels=frozen?wrapCategoryText(frozen.categoryLabels,left,right,value=>left+fraction(value,x.min,x.max)*axisWidth,xFace.size,xFace.measure)
          :categoryTickLabels(x,axisWidth,xFace.size,xFace.measure);
      }
      const categoryDepth=categoryLabels.reduce((depth,t)=>Math.max(depth,t.lines.length),0);
      xTickTextHeight=categorical?(categoryDepth?xFace.size*(1.3+(categoryDepth-1)*1.22):0):(x.ticks.length?xFace.size*1.3:0);
      const leftNeed=showLeft?axisInk.y.outside+(y.ticks.length?yFace.size*.35+yTickWidth:0)+(yLines.length?labelGapY+yLines.length*yTitle.size*1.22:0):0;
      const leftStroke=showLeft?axisInk.y.stroke:strokeWidth;
      const nextLeft=Math.max(left,axisMarginLeft+Math.max(leftNeed,firstTick?xFace.measure(firstTick.label)/2:0)+leftStroke/2);
      const lastTickHalf=!categorical&&lastTick?xFace.measure(lastTick.label)/2:0;
      const rightNeed=y2?axisInk.y2.outside+(y2.ticks.length?y2Face.size*.35+y2TickWidth:0)+(y2Lines.length?labelGapY+y2Lines.length*y2Title.size*1.22:0):0;
      const rightInset=y2?Math.max(rightNeed,lastTickHalf)+axisInk.y2.stroke/2:Math.max(lastTickHalf,strokeWidth/2);
      const nextRight=Math.min(right,axisMarginRight-rightInset);
      const xTextSpace=axisInk.x.outside+xTickTextHeight+(xLines.length?labelGapX+xLines.length*xTitle.size*1.22:0);
      const nextBottom=Math.min(bottom,lastY-xTextSpace-axisInk.x.stroke/2);
      const changed=nextLeft-left+right-nextRight+bottom-nextBottom;
      left=nextLeft;right=nextRight;bottom=nextBottom;
      if(changed<.02)break;
    }
    const comparisonBlocks=endpoints.length?compareAt(left,right):null;
    if(comparisonBlocks)top=baseTop+comparisonBlocks.height;
    const axisWidth=right-left,axisHeight=bottom-top;
    if(axisWidth<font*2.1||axisHeight<font*1.95)throw new Error('描画領域が小さすぎます。用紙の寸法か文字サイズを調整してください。');
    if(leftClearance)y=padNumericAxis(y,leftData.extrema,leftClearance,axisHeight);
    if(rightClearance)y2=padNumericAxis(y2,secondary.extrema,rightClearance,axisHeight);
    return {left,right,top,bottom,axisWidth,axisHeight,x,y,y2,xLines,yLines,y2Lines,yTickWidth,y2TickWidth,xTickTextHeight,categoryLabels,typography,
      comparisonBlocks,titleLines,rows,legendHeight,legendTop,outsideBottom,firstY,size,sideBand,sideRows,axisMarginLeft,axisMarginRight,
      tx:value=>left+fraction(value,x.min,x.max)*axisWidth,ty:value=>bottom-fraction(value,y.min,y.max)*axisHeight,
      ty2:y2?value=>bottom-fraction(value,y2.min,y2.max)*axisHeight:null};
  }
  const layoutMode=settings.fontLayoutMode??(o.layoutFontSizePt!=null&&!settings.adjustTextLayout?'fixed':'text');
  const reference=geometryAt(font,measure,null,layoutMode==='auto'?1:0);
  const activeRoles=['xTicks',...(xLabel?['xLabel']:[]),...(showLeft?['yTicks']:[]),...(yLabel?['yLabel']:[]),
    ...(secondary?['y2Ticks']:[]),...(y2Label?['y2Label']:[]),...(plotTitle?['title']:[]),...(legendPos!=='none'&&series.length?['legend']:[])];
  const hasCustomText=activeRoles.some(role=>artwork[role].size!==artworkFont);
  let textPlan;
  if(layoutMode==='text'&&(artworkFont!==font||hasCustomText)){
    const tickLabels={
      x:categorical?[]:spaceTickLabels(reference.x,reference.axisWidth,true,font,measure),
      y:showLeft?spaceTickLabels(reference.y,reference.axisHeight,false,font,measure):[],
      y2:reference.y2?spaceTickLabels(reference.y2,reference.axisHeight,false,font,measure):[]
    };
    const page={left:marginLeft,right:width-marginRight,top:marginTop,bottom:height-marginBottom};
    const axisLabels={xLabel,yLabel,y2Label,yAngle,y2Angle,labelGapX,labelGapY,showLeft};
    textPlan=selectTextLayout(reference,amount=>{
      const size=font+(artworkFont-font)*amount;
      return geometryAt(size,textMetrics(family,size),reference,amount);
    },(geometry,sparse)=>{
      const layout={...artwork.base,typography:artwork,drawArtwork,page,tickLabels,sparse,boxes:[]};
      layout.draw=(...args)=>layoutText(layout,...args);
      const plot={left:geometry.left,right:geometry.right,top:geometry.top,bottom:geometry.bottom,axisInk,strokeWidth};
      const pageText=adjustedPageText(plotTitle,series,o,columns,geometry.firstY,font,layout);
      const sideBand=geometry.sideBand;
      const axisBoxStart=layout.boxes.length;
      const legendFace=artwork.legend;
      if(sideBand)layout.page={...page,left:geometry.axisMarginLeft,right:geometry.axisMarginRight};
      layout.lowerTextLimit=pageText.lowerTextLimit;
      const axisText=adjustedAxisText(geometry,categorical?geometry.categoryLabels:null,plot,layout,axisLabels);
      const bracketText=geometry.comparisonBlocks
        ?drawComparisons(geometry.comparisonBlocks.levels,plot.top-strokeWidth/2-geometry.size*.24,geometry.size,strokeWidth,layout)
        :'';
      let sideOverlap=0;
      if(sideBand){
        for(const box of layout.boxes.slice(axisBoxStart)){
          sideOverlap+=Math.max(0,sideBand.side==='left'?sideBand.right+.4-box.left:box.right-sideBand.left+.4);
        }
        const bandRows=arrangedLegend(series,sideBand.right-sideBand.left,1,legendFace.size,legendFace.measure,font);
        pageText.parts.push(drawSideLegend(bandRows,sideBand,plot,pageText.upperTextLimit,pageText.lowerTextLimit,legendFace.size,font,layout.draw));
      }
      const interiorText=insideLegend
        ?drawInteriorLegend(series,legendPos,columns,plot,legendFace.size,font,legendFace.measure,legendFace.size,()=>legendFace.measure,
          (x,y,label,anchor,attrs)=>layoutText(layout,x,y,label,anchor,attrs,false,true))
        :'';
      return {pageParts:pageText.parts,axisText,bracketText,interiorText,score:layoutScore(layout.boxes,plot,width,height)+sideOverlap};
    });
  }
  const {left,right,top,bottom,axisWidth,axisHeight,x,y,y2,tx,ty,ty2,xLines,yLines,y2Lines,yTickWidth,y2TickWidth,xTickTextHeight,categoryLabels,
    comparisonBlocks,titleLines,rows,legendHeight,legendTop,outsideBottom,sideRows,sideBand,typography}=textPlan?.geometry??reference;
  const parts=['<rect width="100%" height="100%" fill="#ffffff"/>'];
  if(textPlan){
    parts.push(...textPlan.pageParts);
  }else{
    parts.push(drawFigureTitle(titleLines,marginLeft,width-marginRight,bottomTitle?outsideBottom:marginTop,o.titleAlign,typography.title.size,.84,1.25,drawArtwork));
    if(rows.length)parts.push(drawFigureLegend(rows,marginLeft,width-marginRight,legendPos==='bottom'?outsideBottom-legendHeight:legendTop,
      typography.legend.size,o.legendAlign,font,false,drawArtwork));
    if(sideBand)parts.push(drawSideLegend(sideRows,sideBand,{top,bottom},legendTop,outsideBottom,typography.legend.size,font,drawArtwork));
  }
  if(o.grid){
    parts.push('<g class="plot-grid" fill="none" stroke="#cbd1cf" stroke-width="'+fixed(Math.max(.22,tickStroke*.43))+'" stroke-dasharray="1.8 2.6">');
    if(o.gridDirection!=='horizontal'){
      for(const t of x.ticks)if(t.value>x.min&&t.value<x.max)parts.push(line(tx(t.value),top,tx(t.value),bottom));
    }
    if(!categorical||o.gridDirection!=='vertical'){
      const gridAxis=showLeft?y:y2,gridY=showLeft?ty:ty2;
      for(const t of gridAxis.ticks)if(t.value>gridAxis.min&&t.value<gridAxis.max)parts.push(line(left,gridY(t.value),right,gridY(t.value)));
    }
    parts.push('</g>');
  }
  if(visibleBars&&y.min<0&&y.max>=0){
    parts.push(line(left,ty(0),right,ty(0),`class="plot-zero-baseline" stroke="#74817f" stroke-width="${fixed(Math.max(.45,tickStroke*.6))}"`));
  }
  // On an automatic zero baseline, show the lower half of the stroke over
  // the axis. Keep a manual range on the other scale clipped to its frame.
  function reachesBaseline(axis,data,clearance){
    return axis?.min===0&&data?.extrema&&data.extrema[0]>=0&&fraction(data.extrema[0],0,axis.max)*axisHeight<clearance;
  }
  const leftBase=Boolean(reachesBaseline(y,leftData,leftClearance));
  const rightBase=Boolean(reachesBaseline(y2,secondary,rightClearance));
  const onBase=leftBase||rightBase;
  const splitClip=showLeft&&y2&&leftBase!==rightBase;
  const extra=onBase?Math.min(axisInk.x.outside+artwork.xTicks.size*.25,
    Math.max(leftBase?leftClearance:0,rightBase?rightClearance:0)-horizontalStroke/2):0;
  const clipId='figure-clip-'+(++figureSerial);
  const clip=(id,extend)=>`<clipPath id="${id}"><rect x="${fixed(left)}" y="${fixed(top)}" width="${fixed(axisWidth)}" height="${fixed(axisHeight+extend)}"/></clipPath>`;
  parts.push(`<defs>${clip(clipId,extra)}${splitClip?clip(clipId+'-frame',0):''}</defs>`);
  const data=[`<g class="plot-data" clip-path="url(#${clipId})">`];
  for(const curve of series){
    const useRight=y2&&curve.yAxis==='right';
    const strict=splitClip&&!(useRight?rightBase:leftBase)?` clip-path="url(#${clipId}-frame)"`:'';
    data.push('<g class="plot-series" data-name="'+escapeXml(curve.name)+'" data-series-id="'+escapeXml(curve.id??'')+'"'+strict+'>');
    if(categorical){
      for(const placement of curve.placements)data.push(statisticalMark(curve,placement,tx,y,ty,font));
    }else{
      const valueAxis=useRight?y2:y,projectY=useRight?ty2:ty;
      if(curve.kind!=='scatter'){
        const d=seriesPath(curve,x,valueAxis,tx,projectY);
        if(d)data.push('<path fill="none" d="'+d+'" '+strokeFor(curve)+'/>');
      }
      if(curve.kind!=='line'){
        for(const p of curve.points){
          if(validPoint(p)&&p.x>=x.min&&p.x<=x.max&&p.y>=valueAxis.min&&p.y<=valueAxis.max)data.push(circleAt(tx(p.x),projectY(p.y),curve.markerRadius,curve.color));
        }
      }
    }
    data.push('</g>');
  }
  data.push('</g>');
  if(!onBase)parts.push(data.join(''));
  if(textPlan)parts.push(textPlan.bracketText);
  else if(comparisonBlocks)parts.push(drawComparisons(comparisonBlocks.levels,top-strokeWidth/2-font*.24,font,strokeWidth));
  const axisGroup='<g class="plot-axes" fill="none" stroke="'+INK+'" stroke-width="'+fixed(strokeWidth)+'"'+(showLeft?' data-axis-left=""':'')+'>';
  parts.push(axisGroup);
  const frame=o.frame==='box';
  const customAxes=axisInk.x.stroke!==strokeWidth||showLeft&&axisInk.y.stroke!==strokeWidth||y2&&axisInk.y2.stroke!==strokeWidth;
  parts.push(`<rect class="plot-frame" data-axis-frame="" x="${fixed(left)}" y="${fixed(top)}" width="${fixed(axisWidth)}" height="${fixed(axisHeight)}"${frame&&!customAxes?'':' stroke="none"'}/>`);
  if(customAxes){
    const leftHalf=showLeft?axisInk.y.stroke/2:frame?strokeWidth/2:0;
    const rightHalf=y2?axisInk.y2.stroke/2:frame?strokeWidth/2:0;
    const rail=(axis,width)=>`data-axis-frame="" ${axis} stroke-width="${fixed(width)}"`;
    if(frame)parts.push(line(left-leftHalf,top,right+rightHalf,top,'data-axis-frame=""'));
    parts.push(line(left-leftHalf,bottom,right+rightHalf,bottom,rail(X_CONTROL,axisInk.x.stroke)));
    const railTop=frame?top-strokeWidth/2:top;
    const railBottom=bottom+axisInk.x.stroke/2;
    if(showLeft||frame)parts.push(line(left,railTop,left,railBottom,rail(showLeft?Y_CONTROL:'',leftHalf*2)));
    if(y2||frame)parts.push(line(right,railTop,right,railBottom,rail(y2?Y2_CONTROL:'',rightHalf*2)));
  }else if(!frame){
    const origin=showLeft?`${fixed(top)}V${fixed(bottom)}`:fixed(bottom);
    parts.push(`<path data-axis-frame="" d="M${fixed(left)} ${origin}H${fixed(right)}"/>`);
  }
  if(onBase)parts.push('</g>',data.join(''),axisGroup);
  const marks=o.tickDirection!=='none',tickSign=o.tickDirection==='out'?-1:1;
  const tickAttrs=(control,ink)=>control+(ink.tick===tickStroke?'':' stroke-width="'+fixed(ink.tick)+'"');
  if(marks){
    if(tickStroke!==strokeWidth)parts.push('<g class="plot-ticks" stroke-width="'+fixed(tickStroke)+'">');
    for(const t of (categorical?categoryLabels:x.ticks))
      parts.push(line(tx(t.value),bottom,tx(t.value),bottom-tickSign*axisInk.x.length,tickAttrs(X_CONTROL,axisInk.x)));
    if(showLeft)for(const t of y.ticks)
      parts.push(line(left,ty(t.value),left+tickSign*axisInk.y.length,ty(t.value),tickAttrs(Y_CONTROL,axisInk.y)));
    if(tickStroke!==strokeWidth)parts.push('</g>');
  }
  if(y2){
    parts.push(`<g class="plot-right-axis" ${Y2_CONTROL}>`);
    if(!frame&&!customAxes)parts.push(line(right,top,right,bottom));
    if(marks){
      parts.push(`<g class="plot-right-ticks" stroke-width="${fixed(axisInk.y2.tick)}">`);
      for(const t of y2.ticks)parts.push(line(right,ty2(t.value),right-tickSign*axisInk.y2.length,ty2(t.value),Y2_CONTROL));
      parts.push('</g>');
    }
    parts.push('</g>');
  }
  parts.push('</g>');
  const plot={left,right,top,bottom,axisInk,strokeWidth};
  if(textPlan){
    parts.push(textPlan.axisText,textPlan.interiorText);
  }else{
    const {xTicks:xFace,yTicks:yFace,y2Ticks:y2Face}=typography;
    const {xLabel:xTitle,yLabel:yTitle,y2Label:y2Title}=typography;
    parts.push('<g class="tick-labels">');
    if(categorical){
      for(const tick of categoryLabels){
        const attrs=`data-category="${escapeXml(tick.label)}" ${X_CONTROL} ${TEXT_ROLE.xTicks}`;
        tick.lines.forEach((label,i)=>parts.push(drawArtwork(tx(tick.value),bottom+axisInk.x.outside+xFace.size*(1.07+i*1.22),label,'middle',attrs)));
      }
    }else{
      for(const t of spaceTickLabels(x,axisWidth,true,xFace.size,xFace.measure)){
        const center=centeredTickX(artwork.xTicks.ink,artwork.xTicks.size,tx(t.value),t.label);
        parts.push(drawArtwork(center,bottom+axisInk.x.outside+xFace.size*1.07,t.label,'middle',X_TICK));
      }
    }
    if(showLeft){
      for(const t of spaceTickLabels(y,axisHeight,false,yFace.size,yFace.measure)){
        const {x,y,label}=alignedTickY(artwork.yTicks.ink,artwork.yTicks.size,left-axisInk.y.outside-yFace.size*.35,ty(t.value),t.label);
        parts.push(drawArtwork(x,y,label,'end',Y_TICK));
      }
    }
    if(y2){
      for(const t of spaceTickLabels(y2,axisHeight,false,y2Face.size,y2Face.measure)){
        const {x,y,label}=alignedTickY(artwork.y2Ticks.ink,artwork.y2Ticks.size,right+axisInk.y2.outside+y2Face.size*.35,ty2(t.value),t.label,'start');
        parts.push(drawArtwork(x,y,label,'start',RIGHT_TICK));
      }
    }
    parts.push('</g>');
    const xLabelTop=bottom+axisInk.x.outside+xTickTextHeight+labelGapX;
    xLines.forEach((s,i)=>parts.push(drawArtwork((left+right)/2,xLabelTop+xTitle.size*(.83+i*1.22),s,'middle',X_LABEL)));
    const centerY=(top+bottom)/2;
    const yLabelRight=left-axisInk.y.outside-(y.ticks.length?yFace.size*.35+yTickWidth:0)-labelGapY;
    parts.push(verticalTitle(yLines,yLabelRight,centerY,yTitle.size*1.22,yTitle.size,artwork.yLabel.measure.math,yAngle,false,drawArtwork));
    if(y2){
      const yLabelLeft=right+axisInk.y2.outside+(y2.ticks.length?y2Face.size*.35+y2TickWidth:0)+labelGapY;
      parts.push(verticalTitle(y2Lines,yLabelLeft,centerY,y2Title.size*1.22,y2Title.size,artwork.y2Label.measure.math,y2Angle,true,drawArtwork));
    }
  }
  if(insideLegend&&!textPlan){
    const actual=artwork.legend,layout=textSizes.legend==null?typography.legend:actual;
    parts.push(drawInteriorLegend(series,legendPos,columns,plot,layout.size,font,layout.measure,actual.size,()=>actual.measure,drawArtwork));
  }
  const name=plotTitle||[yLabel,y2Label,xLabel].filter(Boolean).join(' / ')||'Figure';
  const layoutState=textPlan?` data-text-layout="${textPlan.stage}"`:'';
  const rightRange=y2?` data-y2-min="${y2.min}" data-y2-max="${y2.max}"`:'';
  return `<svg xmlns="http://www.w3.org/2000/svg" role="img" width="${widthMm}mm" height="${heightMm}mm" viewBox="0 0 ${fixed(width)} ${fixed(height)}" data-y-min="${y.min}" data-y-max="${y.max}"${rightRange}${layoutState} font-family="${escapeXml(family)}" font-size="${artworkFont}" fill="${INK}"><title>${escapeXml(name)}</title><desc>${escapeXml(series.map(c=>c.name).join(', '))}</desc>${parts.join('')}</svg>`;
}

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function resolutionChunk(dpi) {
  const chunk = new Uint8Array(21);
  const data = new DataView(chunk.buffer);
  data.setUint32(0,9);
  chunk.set([112,72,89,115],4); // pHYs chunk type
  const pixelsPerMetre = Math.round(dpi / 0.0254);
  data.setUint32(8,pixelsPerMetre);
  data.setUint32(12,pixelsPerMetre);
  chunk[16] = 1;
  let crc = 0xffffffff;
  for (const byte of chunk.subarray(4,17)) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  data.setUint32(17,(crc ^ 0xffffffff) >>> 0);
  return chunk;
}

async function tagPngResolution(blob, dpi) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const data = new DataView(bytes.buffer);
  const parts = [bytes.subarray(0,8)];
  for (let i = 8; i < bytes.length;) {
    const size = data.getUint32(i) + 12;
    const tag = String.fromCharCode(...bytes.subarray(i+4,i+8));
    if (tag !== 'pHYs') parts.push(bytes.subarray(i,i+size));
    if (tag === 'IHDR') parts.push(resolutionChunk(dpi));
    i += size;
  }
  return new Blob(parts,{type:'image/png'});
}

async function tagJpegResolution(blob, dpi) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const view = new DataView(bytes.buffer);
  // JFIF APP0 density in pixels per inch. Canvas encoders normally default to 96.
  const jfif = Uint8Array.of(0xff,0xe0,0,16,74,70,73,70,0,1,2,1,0,0,0,0,0,0);
  const header = new DataView(jfif.buffer);
  header.setUint16(12,dpi);
  header.setUint16(14,dpi);
  const parts = [bytes.subarray(0,2),jfif];
  let pos = 2;
  while (pos + 4 <= bytes.length && bytes[pos] === 0xff) {
    const marker = bytes[pos + 1];
    if (marker === 0xda || marker === 0xd9) break;
    const length = view.getUint16(pos+2);
    if (length < 2 || pos+2+length > bytes.length) break;
    const signature = String.fromCharCode(...bytes.subarray(pos+4,pos+9));
    // Remove encoder-created density metadata while retaining color profiles and scan data.
    const hasDensity = (marker === 0xe0 && signature === 'JFIF\0') || (marker === 0xe1 && signature === 'Exif\0');
    if (!hasDensity) parts.push(bytes.subarray(pos,pos+2+length));
    pos += 2+length;
  }
  parts.push(bytes.subarray(pos));
  return new Blob(parts,{type:'image/jpeg'});
}

function lzwStrip(rgb) {
  const clear = 256, end = 257;
  let width = 9, next = 258, buffered = 0, bits = 0;
  const entries = new Map();
  const packed = [];
  function emit(code) {
    buffered = (buffered << width) | code;
    bits += width;
    while (bits >= 8) {
      bits -= 8;
      packed.push((buffered >>> bits) & 255);
    }
  }
  emit(clear);
  let prefix = rgb[0];
  for (let i = 1; i < rgb.length; i++) {
    const sample = rgb[i], key = prefix * 256 + sample;
    const match = entries.get(key);
    if (match !== undefined) { prefix = match; continue; }
    emit(prefix);
    entries.set(key,next++);
    if (next === 4094) {
      emit(clear);
      entries.clear();
      next = 258;
      width = 9;
    } else if (next === (1 << width)) {
      width++;
    }
    prefix = sample;
  }
  emit(prefix);
  // The reader adds one last dictionary entry when it consumes the final prefix.
  if (width < 12 && next + 1 === (1 << width)) width++;
  emit(end);
  if (bits) packed.push((buffered << (8-bits)) & 255);
  return Uint8Array.from(packed);
}

async function encodeTiff(context, width, height, dpi) {
  // Compress complete scanlines in independent strips to bound working memory.
  const rowsPerStrip = Math.min(height, Math.max(1,Math.floor(262144/(3*width))));
  const strips = [];
  for (let y = 0; y < height; y += rowsPerStrip) {
    const rows = Math.min(rowsPerStrip,height-y);
    const rgba = context.getImageData(0,y,width,rows).data;
    const rgb = new Uint8Array(width*rows*3);
    for (let src = 0, dst = 0; src < rgba.length; src += 4) {
      rgb[dst++] = rgba[src];
      rgb[dst++] = rgba[src+1];
      rgb[dst++] = rgba[src+2];
    }
    strips.push(lzwStrip(rgb));
    if (strips.length % 8 === 0) await new Promise(resolve => setTimeout(resolve,0));
  }
  // Classic little-endian TIFF. Both axes refer to the same rational DPI value.
  const tagCount = 13, count = strips.length;
  const bitsOffset = 8+2+12*tagCount+4;
  const resolutionOffset = bitsOffset+6;
  const stripOffsets = resolutionOffset+8;
  const stripSizes = stripOffsets+4*count;
  const firstPixel = count === 1 ? stripOffsets : stripSizes+4*count;
  const header = new Uint8Array(firstPixel);
  const view = new DataView(header.buffer);
  const u16 = (offset,value) => view.setUint16(offset,value,true);
  const u32 = (offset,value) => view.setUint32(offset,value,true);
  header.set([73,73,42,0,8,0,0,0]);
  u16(8,tagCount);
  let cursor = 10;
  function tag(id,type,length,value) {
    u16(cursor,id);
    u16(cursor+2,type);
    u32(cursor+4,length);
    if (type === 3 && length === 1) u16(cursor+8,value);
    else u32(cursor+8,value);
    cursor += 12;
  }
  tag(256,4,1,width);                         // ImageWidth
  tag(257,4,1,height);                        // ImageLength
  tag(258,3,3,bitsOffset);                    // BitsPerSample
  tag(259,3,1,5);                             // LZW
  tag(262,3,1,2);                             // RGB
  tag(273,4,count,count === 1 ? firstPixel : stripOffsets);
  tag(277,3,1,3);                             // SamplesPerPixel
  tag(278,4,1,rowsPerStrip);
  tag(279,4,count,count === 1 ? strips[0].length : stripSizes);
  tag(282,5,1,resolutionOffset);
  tag(283,5,1,resolutionOffset);
  tag(284,3,1,1);                             // Interleaved RGB
  tag(296,3,1,2);                             // Inches
  for (let i = 0; i < 3; i++) u16(bitsOffset+2*i,8);
  u32(resolutionOffset,dpi);
  u32(resolutionOffset+4,1);
  let offset = firstPixel;
  const parts = [header];
  strips.forEach((strip,i) => {
    if (count > 1) {
      u32(stripOffsets+4*i,offset);
      u32(stripSizes+4*i,strip.length);
    }
    parts.push(strip);
    offset += strip.length;
    if (offset % 2) { parts.push(Uint8Array.of(0)); offset++; }
  });
  return new Blob(parts,{type:'image/tiff'});
}

export function rasterDimensions(widthMm, heightMm, dpi) {
  const resolution = Number(dpi);
  if (!Number.isInteger(resolution) || resolution < 1 || resolution > 65535) throw new Error('解像度を確認してください。');
  const dimensions = [Number(widthMm),Number(heightMm)];
  if (dimensions.some(mm => !Number.isFinite(mm) || mm <= 0)) throw new Error('図の幅と高さを確認してください。');
  const [width,height] = dimensions.map(mm => Math.max(1,Math.round(mm*resolution/25.4)));
  if (width*height > 40e6 || width > 16384 || height > 16384) throw new Error('画像が大きすぎます。図のサイズか解像度を下げてください。');
  return {width,height};
}

export async function saveFigure(curves, options = {}, format = 'svg', filename = 'figure', comparisons = []) {
  const svg = renderFigure(curves,options,comparisons);
  const stem = String(filename || 'figure').replace(/\.(?:svg|png|jpe?g|emf|tiff?|pdf)$/i,'') || 'figure';
  if (format === 'jpg') format = 'jpeg';
  if (format === 'tif') format = 'tiff';
  if (format === 'svg') {
    download(new Blob([svg],{type:'image/svg+xml;charset=utf-8'}),stem+'.svg');
    return;
  }
  if (format === 'emf') {
    download(await svgToEmf(svg),stem+'.emf');
    return;
  }
  if (!['png','jpeg','tiff'].includes(format)) throw new Error('保存形式を選び直してください。');
  const dpi = Number(options.dpi ?? 600);
  const root = new DOMParser().parseFromString(svg,'image/svg+xml').documentElement;
  const {width,height} = rasterDimensions(parseFloat(root.getAttribute('width')),parseFloat(root.getAttribute('height')),dpi);
  root.setAttribute('width',String(width));
  root.setAttribute('height',String(height));
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(root)],{type:'image/svg+xml;charset=utf-8'}));
  try {
    const img = new Image();
    await new Promise((resolve,reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error('図を画像に変換できませんでした。'));
      img.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d',{alpha:false,willReadFrequently:true});
    if (!context) throw new Error('画像を保存できませんでした。');
    context.fillStyle = '#ffffff';
    context.fillRect(0,0,width,height);
    context.drawImage(img,0,0,width,height);
    if (format === 'tiff') {
      download(await encodeTiff(context,width,height,dpi),stem+'.tif');
    } else {
      const mime = 'image/'+format;
      const encoded = await new Promise(resolve => canvas.toBlob(resolve,mime,0.98));
      if (encoded?.type !== mime) throw new Error('このブラウザーで画像を保存できませんでした。');
      if (format === 'png') download(await tagPngResolution(encoded,dpi),stem+'.png');
      else download(await tagJpegResolution(encoded,dpi),stem+'.jpg');
    }
  } finally {
    URL.revokeObjectURL(url);
  }
}
