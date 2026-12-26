// 2D 数学排版：公式预览、按键图标、多方程预览
// 使用 Canvas 2D 自绘：折线根号 + 横线、上下分数、上标、斜体变量、多段自动换行
import { parseExpression, fmtNum, normalizeInput, FUNCS, relDisplay } from './expr.js?v=1.10';

const FONT_FAMILY = 'Cambria, "Cambria Math", "Times New Roman", "Songti SC", serif';
const BASE_SIZE = 30; // 排版基准字号（px），绘制时整体缩放

const PREC = { '+': 1, '-': 1, '*': 2, '/': 2, '^': 4 };

// 解析单个预览公式：支持顶层 , ; 分段，每段最多一个等号
export function parsePreviewFormula(formula) {
  const f = normalizeInput(String(formula || '').trim());
  if (!f) return { ok: false, error: '空输入' };
  const parts = [];
  let depth = 0, cur = '';
  for (const ch of f) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (depth < 0) return { ok: false, error: '括号不匹配' };
    if (depth === 0 && (ch === ',' || ch === ';')) {
      parts.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  if (depth !== 0) return { ok: false, error: '括号不匹配' };
  parts.push(cur.trim());
  if (parts.some(p => !p)) return { ok: false, error: '存在空段' };
  if (parts.length > 8) return { ok: false, error: '最多预览 8 段' };
  const segs = [];
  for (const part of parts) {
    const rels = [];
    let d = 0;
    for (let i = 0; i < part.length; i++) {
      const ch = part[i];
      if (ch === '(') d++;
      else if (ch === ')') d--;
      else if (d === 0) {
        if (ch === '>' || ch === '<') {
          if (part[i + 1] === '=') { rels.push({ pos: i, len: 2, rel: ch + '=' }); i++; }
          else rels.push({ pos: i, len: 1, rel: ch });
        } else if (ch === '=') {
          rels.push({ pos: i, len: 1, rel: '=' });
        }
      }
    }
    if (rels.length > 1) return { ok: false, error: '每段最多一个关系符号' };
    try {
      if (rels.length === 1) {
        const rel = rels[0];
        const l = part.slice(0, rel.pos).trim();
        const r = part.slice(rel.pos + rel.len).trim();
        if (!l || !r) return { ok: false, error: '关系符号两侧不能为空' };
        segs.push({ hasEq: true, rel: rel.rel, L: parseExpression(l), R: parseExpression(r) });
      } else {
        segs.push({ hasEq: false, rel: '', L: parseExpression(part), R: null });
      }
    } catch (e) {
      return { ok: false, error: e.message };
    }
  }
  return { ok: true, segments: segs };
}

// ---------------- 排版节点 ----------------
class Layout {
  constructor() {
    this.stats = { radicals: 0, fractions: 0, supers: 0 };
  }
  text(str, size, italic = false, color = null) {
    const w = this.measure(str, size, italic);
    return {
      type: 'text', str, size, italic, color, w,
      asc: size * 0.76, desc: size * 0.26,
      draw(ctx, x, y, defColor) {
        ctx.font = `${italic ? 'italic ' : ''}${size}px ${FONT_FAMILY}`;
        ctx.fillStyle = color || defColor;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        ctx.fillText(str, x, y);
      }
    };
  }
  row(items) {
    let x = 0, asc = 0, desc = 0;
    const placed = items.map(it => {
      if (it === null || it === undefined) return null;
      const p = { item: it, x };
      x += it.w;
      asc = Math.max(asc, it.asc);
      desc = Math.max(desc, it.desc);
      return p;
    }).filter(Boolean);
    const w = x;
    return {
      type: 'row', placed, w, asc, desc,
      draw(ctx, x0, y, color) {
        for (const p of placed) p.item.draw(ctx, x0 + p.x, y, color);
      }
    };
  }
  space(w) {
    return { type: 'space', w, asc: 0, desc: 0, draw() {} };
  }
  frac(num, den) {
    const gap = BASE_SIZE * 0.16;
    const pad = BASE_SIZE * 0.14;
    const w = Math.max(num.w, den.w) + pad * 2;
    const barThick = Math.max(1.2, BASE_SIZE * 0.055);
    const asc = num.asc + num.desc + gap + barThick * 0.5;
    const desc = den.asc + den.desc + gap + barThick * 0.5;
    this.stats.fractions++;
    return {
      type: 'frac', w, asc, desc,
      draw(ctx, x, y, color) {
        const cx = x + w / 2;
        ctx.fillStyle = color;
        const barY = y - barThick * 0.5;
        ctx.fillRect(x + pad * 0.25, barY, w - pad * 0.5, barThick);
        const ny = barY - gap - num.desc;
        num.draw(ctx, cx - num.w / 2, ny, color);
        const dy = y + gap + den.asc;
        den.draw(ctx, cx - den.w / 2, dy, color);
      }
    };
  }
  sqrt(arg, index = 2) {
    const radW = BASE_SIZE * 0.52;
    const topGap = BASE_SIZE * 0.12;
    const tail = BASE_SIZE * 0.10;
    const idxTxt = index === 2 ? '' : String(index);
    const idxSize = BASE_SIZE * 0.42;
    const idxW = idxTxt ? this.measure(idxTxt, idxSize, false) : 0;
    const idxPad = idxTxt ? BASE_SIZE * 0.06 : 0;
    const leftPad = idxTxt ? idxW + idxPad : 0;
    const w = leftPad + radW + arg.w + tail;
    const asc = arg.asc + topGap;
    const desc = arg.desc + BASE_SIZE * 0.04;
    this.stats.radicals++;
    return {
      type: 'sqrt', w, asc, desc,
      draw(ctx, x, y, color) {
        const topY = y - asc;
        const bottomY = y + Math.max(desc * 0.55, BASE_SIZE * 0.16);
        ctx.strokeStyle = color;
        ctx.lineWidth = Math.max(1.4, BASE_SIZE * 0.065);
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        const bx = x + leftPad;
        ctx.beginPath();
        ctx.moveTo(bx + radW * 0.04, y - BASE_SIZE * 0.30);
        ctx.lineTo(bx + radW * 0.22, y - BASE_SIZE * 0.36);
        ctx.lineTo(bx + radW * 0.48, bottomY);
        ctx.lineTo(bx + radW * 0.96, topY);
        ctx.lineTo(bx + w - leftPad - tail * 0.2, topY);
        ctx.stroke();
        if (idxTxt) {
          ctx.fillStyle = color;
          ctx.font = `${idxSize}px ${FONT_FAMILY}`;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'alphabetic';
          ctx.fillText(idxTxt, x + idxW * 0.5, topY + idxSize * 0.22);
        }
        arg.draw(ctx, bx + radW, y, color);
      }
    };
  }
  power(base, exp) {
    const raise = BASE_SIZE * 0.44;
    const gap = BASE_SIZE * 0.04;
    const w = base.w + gap + exp.w;
    const asc = Math.max(base.asc, exp.asc + raise);
    const desc = Math.max(base.desc, exp.desc - raise, 0);
    this.stats.supers++;
    return {
      type: 'power', w, asc, desc,
      draw(ctx, x, y, color) {
        base.draw(ctx, x, y, color);
        exp.draw(ctx, x + base.w + gap, y - raise, color);
      }
    };
  }
  parens(content) {
    const h = content.asc + content.desc;
    const fs = Math.max(BASE_SIZE, h / 0.92);
    const lw = this.measure('(', fs, false);
    const rw = this.measure(')', fs, false);
    const pad = BASE_SIZE * 0.08;
    const w = lw + rw + content.w + pad * 2;
    const asc = Math.max(content.asc, fs * 0.76 - (fs * 0.76 - content.asc));
    const desc = Math.max(content.desc, fs * 0.24);
    // 垂直对齐：大括号顶部与内容顶部对齐
    const shift = fs * 0.76 - content.asc;
    const top = Math.max(content.asc, fs * 0.76);
    const bottom = Math.max(content.desc, fs * 0.24);
    const self = this;
    return {
      type: 'parens', w, asc: top, desc: bottom,
      draw(ctx, x, y, color) {
        ctx.fillStyle = color;
        ctx.font = `${fs}px ${FONT_FAMILY}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        ctx.fillText('(', x, y + shift);
        ctx.fillText(')', x + w - rw, y + shift);
        content.draw(ctx, x + lw + pad, y, color);
      }
    };
  }
}

// 把 AST 排成布局节点
function layoutAst(node, L, parentPrec = 0, ctxInfo = {}) {
  const size = ctxInfo.size || BASE_SIZE;
  const italic = ctxInfo.italic || false;
  switch (node.t) {
    case 'num':
      return L.text(fmtNum(node.v), size, false);
    case 'const':
      if (node.name === 'pi') return L.text('π', size, false);
      if (node.name === 'tau') return L.text('τ', size, false);
      return L.text(node.name, size, italic);
    case 'var':
      return L.text(node.name, size, true);
    case 'un': {
      const minus = L.text('−', size, false);
      const inner = layoutAst(node.a, L, 3, { size, italic });
      const needP = node.a.t === 'bin' && (node.a.op === '+' || node.a.op === '-');
      return L.row([minus, needP ? L.parens(inner) : inner]);
    }
    case 'fn': {
      const fname = node.name;
      const arg = layoutAst(node.a, L, 0, { size });
      if (fname === 'sqrt') {
        return L.sqrt(arg);
      }
      if (fname === 'cbrt') {
        return L.sqrt(arg, 3);
      }
      if (fname === 'abs') {
        const bar = L.text('|', size, false);
        return L.row([bar, arg, bar]);
      }
      const nm = L.text(fname, size, false);
      // 参数是复合表达式时用括号，单个简单项也用括号（与常见数学写法一致）
      const isSimple = ['num', 'const', 'var'].includes(node.a.t);
      let inner;
      if (isSimple) {
        const open = L.text('(', size, false);
        const close = L.text(')', size, false);
        inner = L.row([open, arg, close]);
      } else {
        inner = L.parens(arg);
      }
      return L.row([nm, inner]);
    }
    case 'bin': {
      const op = node.op;
      const prec = PREC[op];
      if (op === '/' ) {
        const num = layoutAst(node.a, L, 0, { size });
        const den = layoutAst(node.b, L, 0, { size });
        const frac = L.frac(num, den);
        return prec < parentPrec ? L.parens(frac) : frac;
      }
      if (op === '*') {
        let left = layoutAst(node.a, L, 2, { size });
        let right = layoutAst(node.b, L, 3, { size });
        let res;
        if (node.imp) {
          res = L.row([left, L.space(size * 0.06), right]);
        } else {
          const dot = L.text('·', size, false);
          res = L.row([left, L.space(size * 0.14), dot, L.space(size * 0.14), right]);
        }
        return prec < parentPrec ? L.parens(res) : res;
      }
      if (op === '^') {
        // 整数次根：a^(1/n)（n≥2 整数）显示为 n 次根号；a^(1/3) 显示为立方根
        let rootN = 0;
        if (node.b && node.b.t === 'bin' && node.b.op === '/' && node.b.a && node.b.a.t === 'num' && Math.abs(node.b.a.v - 1) < 1e-12 && node.b.b && node.b.b.t === 'num') {
          const nv = node.b.b.v;
          if (Number.isInteger(nv) && nv >= 2 && nv <= 12) rootN = nv;
        }
        if (rootN >= 2) {
          let base = layoutAst(node.a, L, 4, { size });
          if (node.a.t === 'bin' || node.a.t === 'un') base = L.parens(base);
          const res = L.sqrt(base, rootN);
          return prec < parentPrec ? L.parens(res) : res;
        }
        let base = layoutAst(node.a, L, 4, { size });
        if (node.a.t === 'bin' || (node.a.t === 'un')) base = L.parens(base);
        const expSize = size * 0.66;
        let exp = layoutAst(node.b, L, 0, { size: expSize });
        if (node.b.t === 'bin' || (node.b.t === 'un' && node.b.op === '-') || node.b.t === 'const') {
          // 常量负数等：x^-2 显示为上标带括号
          if (node.b.t === 'bin' || node.b.t === 'un') exp = L.parens(exp);
        }
        let res = L.power(base, exp);
        return prec < parentPrec ? L.parens(res) : res;
      }
      // + -
      const left = layoutAst(node.a, L, prec, { size });
      let right = layoutAst(node.b, L, prec + 1, { size });
      const opTxt = L.text(op === '-' ? '−' : '+', size, false);
      const sp = L.space(size * 0.16);
      let res = L.row([left, sp, opTxt, sp, right]);
      if (prec < parentPrec) res = L.parens(res);
      return res;
    }
    default:
      return L.text('?', size, false);
  }
}

function buildSegLayout(seg, L) {
  if (!seg.hasEq) return layoutAst(seg.L, L, 0, { size: BASE_SIZE });
  const lw = layoutAst(seg.L, L, 0, { size: BASE_SIZE });
  const eq = L.text(relDisplay(seg.rel), BASE_SIZE, false);
  const rw = layoutAst(seg.R, L, 0, { size: BASE_SIZE });
  const sp = L.space(BASE_SIZE * 0.24);
  return L.row([lw, sp, eq, sp, rw]);
}

function measureWith(measure) {
  const cache = new Map();
  return (str, size, italic) => {
    const k = `${italic ? 1 : 0}|${size}|${str}`;
    if (cache.has(k)) return cache.get(k);
    const w = measure(str, size, italic);
    cache.set(k, w);
    return w;
  };
}

// 构建整段预览布局：按分段流式排布，返回 {ok, root, lines, stats, ...}
export function buildPreviewLayout(formula, rawMeasure) {
  const parsed = parsePreviewFormula(formula);
  if (!parsed.ok) return { ok: false, error: parsed.error };
  const L = { measure: measureWith(rawMeasure), stats: { radicals: 0, fractions: 0, supers: 0 } };
  // 为 Layout 类绑定 measure/stats 方法（复用原型方法）
  Object.setPrototypeOf(L, Layout.prototype);
  L.measure = measureWith(rawMeasure);
  L.stats = { radicals: 0, fractions: 0, supers: 0 };

  const segLayouts = parsed.segments.map(s => buildSegLayout(s, L));
  const sepW = L.measure('，', BASE_SIZE, false);
  const maxLineW = BASE_SIZE * 22; // 单行软上限，超过后换行（最终还会整体缩放）
  const lines = [];
  let cur = [], curW = 0, curAsc = 0, curDesc = 0;
  const pushLine = () => {
    if (!cur.length) return;
    lines.push({ items: cur, w: curW, asc: curAsc, desc: curDesc });
    cur = []; curW = 0; curAsc = 0; curDesc = 0;
  };
  segLayouts.forEach((sl, idx) => {
    const addW = (idx === 0 ? 0 : sepW) + sl.w;
    if (cur.length && curW + addW > maxLineW) pushLine();
    if (cur.length) {
      const sep = L.text('，', BASE_SIZE, false);
      cur.push({ item: sep, x: curW });
      curW += sepW;
    }
    cur.push({ item: sl, x: curW });
    curW += sl.w;
    curAsc = Math.max(curAsc, sl.asc);
    curDesc = Math.max(curDesc, sl.desc);
  });
  pushLine();
  const lineGap = BASE_SIZE * 0.45;
  let totalW = 0, totalH = 0;
  lines.forEach((ln, i) => {
    totalW = Math.max(totalW, ln.w);
    if (i > 0) totalH += lineGap;
    ln.yOffset = totalH; // 后续加上 asc
    totalH += ln.asc + ln.desc;
  });
  const root = {
    type: 'block', lines, w: totalW, h: totalH, stats: L.stats,
    draw(ctx, x0, y0, color) {
      let cy = y0;
      for (let i = 0; i < lines.length; i++) {
        const ln = lines[i];
        const baseY = cy + ln.asc;
        const offsetX = x0 + (totalW - ln.w) / 2; // 多行居中
        for (const p of ln.items) p.item.draw(ctx, offsetX + p.x, baseY, color);
        cy += ln.asc + ln.desc + lineGap;
      }
    }
  };
  return {
    ok: true,
    root,
    lines,
    stats: { ...L.stats },
    segments: parsed.segments.length,
    hasEq: parsed.segments.some(s => s.hasEq),
    width: totalW,
    height: totalH
  };
}

function prepCanvas(canvas) {
  const rect = canvas.getBoundingClientRect();
  let cssW = Math.round(rect.width || canvas.clientWidth || parseFloat(canvas.getAttribute('width')) || 300);
  let cssH = Math.round(rect.height || canvas.clientHeight || parseFloat(canvas.getAttribute('height')) || 80);
  if (cssW < 1) cssW = 300;
  if (cssH < 1) cssH = 80;
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const pw = Math.max(1, Math.round(cssW * dpr));
  const ph = Math.max(1, Math.round(cssH * dpr));
  if (canvas.width !== pw || canvas.height !== ph) {
    canvas.width = pw;
    canvas.height = ph;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, cssW, cssH, dpr };
}

function drawPlaceholder(ctx, cssW, cssH, color) {
  ctx.fillStyle = color;
  const y = Math.round(cssH / 2);
  ctx.fillRect(Math.round(cssW * 0.04), y, Math.min(80, cssW * 0.25), 2);
}

// 渲染主预览
export function renderPreview(canvas, formula, opts = {}) {
  const { ctx, cssW, cssH } = prepCanvas(canvas);
  const color = opts.color || '#2f2a26';
  const placeholderColor = opts.placeholderColor || '#b9ada2';
  const bg = opts.background;
  ctx.clearRect(0, 0, cssW, cssH);
  if (bg) {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, cssW, cssH);
  }
  const trimmed = String(formula || '').trim();
  if (!trimmed) {
    drawPlaceholder(ctx, cssW, cssH, placeholderColor);
    return { ok: false, empty: true, radicals: 0, fractions: 0, supers: 0 };
  }
  const measure = (str, size, italic) => {
    ctx.font = `${italic ? 'italic ' : ''}${size}px ${FONT_FAMILY}`;
    return ctx.measureText(str).width;
  };
  const layout = buildPreviewLayout(trimmed, measure);
  if (!layout.ok) {
    drawPlaceholder(ctx, cssW, cssH, placeholderColor);
    return { ok: false, error: layout.error, radicals: 0, fractions: 0, supers: 0 };
  }
  const padX = Math.max(10, cssW * 0.025);
  const padY = Math.max(6, cssH * 0.08);
  const availW = cssW - padX * 2;
  const availH = cssH - padY * 2;
  let scale = Math.min(availW / layout.width, availH / layout.height, opts.maxScale || 1);
  if (!Number.isFinite(scale) || scale <= 0) scale = 1;
  if (scale < 0.28) scale = 0.28;
  const drawW = layout.width * scale;
  const drawH = layout.height * scale;
  const startX = (cssW - drawW) / 2;
  const startY = (cssH - drawH) / 2;
  ctx.save();
  ctx.translate(startX, startY);
  ctx.scale(scale, scale);
  ctx.fillStyle = color;
  layout.root.draw(ctx, 0, 0, color);
  ctx.restore();
  return {
    ok: true,
    segments: layout.segments,
    hasEq: layout.hasEq,
    radicals: layout.stats.radicals,
    fractions: layout.stats.fractions,
    supers: layout.stats.supers,
    width: layout.width,
    height: layout.height,
    scale
  };
}

// 渲染按键 2D 图标（√x、x²、x³）
export function renderKeyIcon(canvas, expr, color = '#3f362f') {
  const { ctx, cssW, cssH } = prepCanvas(canvas);
  ctx.clearRect(0, 0, cssW, cssH);
  const measure = (str, size, italic) => {
    ctx.font = `${italic ? 'italic ' : ''}${size}px ${FONT_FAMILY}`;
    return ctx.measureText(str).width;
  };
  const parsed = parsePreviewFormula(expr);
  if (!parsed.ok) return { ok: false };
  const L = { measure: measureWith(measure), stats: { radicals: 0, fractions: 0, supers: 0 } };
  Object.setPrototypeOf(L, Layout.prototype);
  const root = layoutAst(parsed.segments[0].L, L, 0, { size: BASE_SIZE });
  const pad = 6;
  let scale = Math.min((cssW - pad * 2) / root.w, (cssH - pad * 2) / (root.asc + root.desc));
  if (!Number.isFinite(scale) || scale <= 0) scale = 1;
  const dw = root.w * scale, dh = (root.asc + root.desc) * scale;
  const x = (cssW - dw) / 2;
  const y = (cssH - dh) / 2 + root.asc * scale;
  ctx.save();
  ctx.translate(x - 0, y);
  ctx.scale(scale, scale);
  // 以基线为原点绘制：draw(x0, baseline)
  root.draw(ctx, 0, 0, color);
  ctx.restore();
  return { ok: true, scale, stats: { ...L.stats } };
}
