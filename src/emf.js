// The plot renderer uses points; EMF logical coordinates and its physical frame use 0.01 mm.
const unit = points => Math.round(points * 2540 / 72);
const align4 = bytes => Math.ceil(bytes / 4) * 4;
const EMR = {
  HEADER: 1, POLYLINE: 4, SETWINDOWEXTEX: 9, SETVIEWPORTEXTEX: 11,
  EOF: 14, SETMAPMODE: 17, SETBKMODE: 18, SETTEXTALIGN: 22,
  SETTEXTCOLOR: 24, INTERSECTCLIPRECT: 30, SAVEDC: 33, RESTOREDC: 34,
  SELECTOBJECT: 37, CREATEBRUSHINDIRECT: 39, ELLIPSE: 42, RECTANGLE: 43,
  EXTCREATEFONTINDIRECTW: 82, EXTTEXTOUTW: 84, EXTCREATEPEN: 95
};
const NULL_BRUSH = 0x80000005;
const NULL_PEN = 0x80000008;

function writeWords(view, offset, numbers) {
  for (const n of numbers) {
    view.setInt32(offset, n, true);
    offset += 4;
  }
}

function writeUtf16(view, offset, string) {
  for (let i = 0; i < string.length; i++) view.setUint16(offset + i * 2, string.charCodeAt(i), true);
}

function colorRef(hex) {
  let rgb = hex.slice(1);
  if (rgb.length === 3) rgb = Array.from(rgb, c => c + c).join('');
  return parseInt(rgb.slice(4) + rgb.slice(2, 4) + rgb.slice(0, 2), 16);
}

class EmfWriter {
  constructor(widthMm, heightMm) {
    this.width = Math.round(widthMm * 100);
    this.height = Math.round(heightMm * 100);
    this.parts = [];
    this.length = 0;
    this.objects = new Map();
    this.selected = {};
    this.header = this.record(EMR.HEADER, 108);
    const pixelWidth = Math.round(widthMm * 96 / 25.4);
    const pixelHeight = Math.round(heightMm * 96 / 25.4);
    writeWords(this.header, 8, [0, 0, pixelWidth - 1, pixelHeight - 1]);
    writeWords(this.header, 24, [0, 0, this.width, this.height, 0x464d4520, 0x10000]);
    // Word also uses the pixel bounds for its initial insertion size. Declare a 96 dpi
    // reference device while retaining high precision for curves, strokes and text.
    writeWords(this.header, 72, [960, 960, 254, 254]);
    writeWords(this.header, 100, [254000, 254000]);
    this.words(EMR.SETMAPMODE, [8]); // MM_ANISOTROPIC
    this.words(EMR.SETWINDOWEXTEX, [25400, 25400]);
    this.words(EMR.SETVIEWPORTEXTEX, [960, 960]);
    this.words(EMR.SETBKMODE, [1]); // TRANSPARENT background for text and dashed strokes
  }

  record(type, size) {
    const buffer = new ArrayBuffer(align4(size));
    const view = new DataView(buffer);
    writeWords(view, 0, [type, buffer.byteLength]);
    this.parts.push(buffer);
    this.length += buffer.byteLength;
    return view;
  }

  words(type, values) {
    writeWords(this.record(type, 8 + values.length * 4), 8, values);
  }

  object(key, create) {
    if (!this.objects.has(key)) {
      const id = this.objects.size + 1;
      create(id);
      this.objects.set(key, id);
    }
    return this.objects.get(key);
  }

  select(type, id) {
    if (this.selected[type] === id) return;
    this.words(EMR.SELECTOBJECT, [id]);
    this.selected[type] = id;
  }

  pen(style) {
    if (style.stroke === 'none') return NULL_PEN;
    const width = Math.max(1, unit(style['stroke-width']));
    const dashArray = style['stroke-dasharray'];
    const dashes = dashArray ? dashArray.split(/[ ,]+/).map(n => Math.max(1, unit(n))) : [];
    // PS_GEOMETRIC, PS_USERSTYLE, PS_ENDCAP_FLAT and PS_JOIN_MITER.
    const flags = 0x10000 | (dashes.length ? 7 : 0) |
      (style['stroke-linecap'] === 'round' ? 0 : 0x200) |
      (style['stroke-linejoin'] === 'round' ? 0 : 0x2000);
    const color = colorRef(style.stroke);
    return this.object('pen/' + [width, flags, color, ...dashes].join('/'), id => {
      this.words(EMR.EXTCREATEPEN, [id, 0, 0, 0, 0, flags, width, 0, color, 0, dashes.length, ...dashes]);
    });
  }

  brush(color) {
    if (color === 'none') return NULL_BRUSH;
    return this.object('brush/' + color, id => {
      this.words(EMR.CREATEBRUSHINDIRECT, [id, 0, colorRef(color), 0]);
    });
  }

  font(face, size, angle, italic) {
    const generic = { 'serif': 'Times New Roman', 'sans-serif': 'Arial', 'monospace': 'Courier New' };
    face = generic[face] || face;
    return this.object('font/' + [face, size, angle, italic].join('/'), id => {
      const rec = this.record(EMR.EXTCREATEFONTINDIRECTW, 332);
      writeWords(rec, 8, [id, -unit(size), 0, angle, angle, 400]);
      rec.setUint8(32, italic ? 1 : 0);
      rec.setUint8(35, 1); // DEFAULT_CHARSET
      writeUtf16(rec, 40, face.slice(0, 31));
    });
  }

  polyline(points, penWidth) {
    if (points.length < 4) return;
    const view = this.record(EMR.POLYLINE, 28 + points.length * 4);
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (let i = 0; i < points.length; i += 2) {
      const x = points[i], y = points[i + 1];
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
      view.setInt32(28 + i * 4, x, true);
      view.setInt32(32 + i * 4, y, true);
    }
    const pad = Math.ceil(penWidth / 2);
    writeWords(view, 8, [left - pad, top - pad, right + pad, bottom + pad, points.length / 2]);
  }

  text(element, style) {
    const value = element.textContent;
    if (!value) return;
    let x = Number(element.getAttribute('x')), y = Number(element.getAttribute('y'));
    // The only transformed element in renderFigure is a translated, rotated y label.
    const transform = element.getAttribute('transform');
    let angle = 0;
    if (transform) {
      const [tx, ty, degrees] = transform.match(/[-+\d.eE]+(?=[ ,)])/g).map(Number);
      x += tx; y += ty;
      angle = Math.round(-degrees * 10);
    }
    const anchor = element.getAttribute('text-anchor');
    if (!element.childElementCount) {
      this.textRun(value,x,y,style,angle,anchor);
      return;
    }
    const runs = Array.from(element.childNodes, node => ({
      value:node.textContent,
      style:{...style,'font-style':node.nodeType===1 ? node.getAttribute('font-style') || style['font-style'] : style['font-style']}
    })).filter(run=>run.value);
    if (runs.length === 1) {
      this.textRun(value,x,y,runs[0].style,angle,anchor);
      return;
    }
    // Use a shared anchor and place each run along the same baseline, including rotated axis labels.
    this.textCanvas ??= document.createElement('canvas').getContext('2d');
    const widths = runs.map(run=>{
      if (!this.textCanvas) return Array.from(run.value).length * Number(style['font-size']) * .57;
      this.textCanvas.font = run.style['font-style'] + ' ' + style['font-size'] + 'px ' + style['font-family'];
      return this.textCanvas.measureText(run.value).width;
    });
    const fullWidth=widths.reduce((sum,width)=>sum+width,0);
    let offset=anchor==='middle'?-fullWidth/2:anchor==='end'?-fullWidth:0;
    const rotation=-angle*Math.PI/1800;
    for (const [index,run] of runs.entries()){
      this.textRun(run.value,x+Math.cos(rotation)*offset,y+Math.sin(rotation)*offset,run.style,angle,'start');
      offset+=widths[index];
    }
  }

  textRun(value,x,y,style,angle,anchor){
    const face = style['font-family'].split(',')[0].trim().replace(/^["']|["']$/g, '');
    this.select('font', this.font(face, style['font-size'], angle, style['font-style']==='italic'));
    this.words(EMR.SETTEXTCOLOR, [colorRef(style.fill)]);
    this.words(EMR.SETTEXTALIGN, [24 | (anchor === 'end' ? 2 : anchor === 'middle' ? 6 : 0)]);
    const view = this.record(EMR.EXTTEXTOUTW, 76 + 2 * value.length);
    writeWords(view, 8, [0, 0, -1, -1, 1]); // GM_COMPATIBLE, with natural GDI text advances
    view.setFloat32(28, 1, true);
    view.setFloat32(32, 1, true);
    writeWords(view, 36, [unit(x), unit(y), value.length, 76]);
    writeUtf16(view, 76, value);
  }

  finish() {
    this.words(EMR.EOF, [0, 0, 20]);
    writeWords(this.header, 48, [this.length, this.parts.length]);
    this.header.setUint16(56, this.objects.size + 1, true);
    return new Blob(this.parts, { type: 'image/emf' });
  }
}

function rectangle(element, writer) {
  const x = unit(element.getAttribute('x')), y = unit(element.getAttribute('y'));
  const width = element.getAttribute('width'), height = element.getAttribute('height');
  return [x, y, x + (width === '100%' ? writer.width : unit(width)),
    y + (height === '100%' ? writer.height : unit(height))];
}

function drawPath(element, writer, width) {
  // renderFigure emits absolute M/L for samples and H/V for the two-axis frame.
  const commands = /([MLHV])([-+\d.eE]+)(?:\s+([-+\d.eE]+))?/g;
  const path = element.getAttribute('d');
  let points = [], x = 0, y = 0;
  for (const [, command, first, second] of path.matchAll(commands)) {
    if (command === 'M') { writer.polyline(points, width); points = []; }
    if (command === 'V') y = unit(first);
    else {
      x = unit(first);
      if (command !== 'H') y = unit(second);
    }
    points.push(x, y);
  }
  writer.polyline(points, width);
}

// Accepts only the SVG vocabulary generated by renderFigure.
export function svgToEmf(svgString) {
  const svg = new DOMParser().parseFromString(svgString, 'image/svg+xml').documentElement;
  const writer = new EmfWriter(parseFloat(svg.getAttribute('width')), parseFloat(svg.getAttribute('height')));
  const initialStyle = {
    fill: '#000000', stroke: 'none', 'stroke-width': '1', 'stroke-dasharray': '',
    'stroke-linecap': 'butt', 'stroke-linejoin': 'miter', 'font-family': 'serif', 'font-size': '10', 'font-style': 'normal'
  };

  function draw(element, inherited) {
    const tag = element.localName;
    if (tag === 'defs' || tag === 'title' || tag === 'desc') return;
    const style = { ...inherited };
    for (const attr of element.attributes) {
      if (Object.hasOwn(style, attr.name)) style[attr.name] = attr.value;
    }
    if (tag === 'svg' || tag === 'g') {
      const clip = element.getAttribute('clip-path')?.match(/^url\(#([^)]+)\)$/);
      const saved = writer.selected;
      if (clip) {
        writer.words(EMR.SAVEDC, []);
        writer.selected = { ...saved };
        const box = svg.ownerDocument.getElementById(clip[1]).firstElementChild;
        writer.words(EMR.INTERSECTCLIPRECT, rectangle(box, writer));
      }
      for (const child of element.children) draw(child, style);
      if (clip) {
        writer.words(EMR.RESTOREDC, [-1]);
        writer.selected = saved;
      }
      return;
    }
    if (tag === 'text') { writer.text(element, style); return; }
    const pen = writer.pen(style);
    writer.select('pen', pen);
    const width = unit(style['stroke-width']);
    if (tag === 'line') {
      writer.polyline(['x1', 'y1', 'x2', 'y2'].map(key => unit(element.getAttribute(key))), width);
    } else if (tag === 'path') {
      drawPath(element, writer, width);
    } else {
      const brush = writer.brush(style.fill);
      if (pen === NULL_PEN && brush === NULL_BRUSH) return;
      writer.select('brush', brush);
      if (tag === 'rect') writer.words(EMR.RECTANGLE, rectangle(element, writer));
      if (tag === 'circle') {
        const cx = Number(element.getAttribute('cx')), cy = Number(element.getAttribute('cy'));
        const r = Number(element.getAttribute('r'));
        writer.words(EMR.ELLIPSE, [unit(cx - r), unit(cy - r), unit(cx + r), unit(cy + r)]);
      }
    }
  }
  draw(svg, initialStyle);
  return writer.finish();
}
