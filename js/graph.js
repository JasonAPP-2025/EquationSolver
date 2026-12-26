// 函数图像：网格、坐标轴、刻度、曲线、根标记；滚轮/双指缩放、拖动平移、复位
import { fmtNum } from './expr.js?v=1.11';
import { unitCatNum, unitCatName, unitLabel, unitConvert, unitFmt, unitSummary, unitShoeCat } from './units.js?v=1.11';
import { shoeFootFrom, shoeOutValid, shoeOutText, shoeFormulaText, shoeSummary, shoeGraphRow } from './shoe.js?v=1.11';

const COL = {
  bg: '#ffffff',
  minor: '#e8f1f8',
  major: '#c9d9e6',
  axis: '#1f2328',
  curve: '#2f73c9',
  root: '#e23c3c',
  text: '#37414b',
  frame: '#dfe6ec',
  shade: 'rgba(110, 185, 130, 0.20)',
  triEdge: '#1f4f8f',
  triFill: '#e8f7fb',
  triGray: '#9aa7b1',
  arc: '#eb6325'
};

export function niceStep(range, target = 8) {
  if (!Number.isFinite(range) || range <= 0) return 1;
  const raw = range / Math.max(1, target);
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const f = raw / pow;
  let m;
  if (f <= 1) m = 1;
  else if (f <= 2) m = 2;
  else if (f <= 5) m = 5;
  else m = 10;
  return m * pow;
}

export function computeDefaultView(graphData) {
  if (graphData.kind === 'unit') {
    return { xmin: -1, xmax: 1, ymin: -1, ymax: 1 };
  }
  if (graphData.kind === 'angle') {
    return { xmin: -1.6, xmax: 1.6, ymin: -1.6, ymax: 1.6 };
  }
  if (graphData.kind === 'triangle') {
    const sols = graphData.tri && graphData.tri.solutions ? graphData.tri.solutions : [];
    if (!sols.length) return { xmin: -1, xmax: 1, ymin: -1, ymax: 1 };
    let xmin = Infinity, xmax = -Infinity, ymax = 0;
    for (const t of sols) {
      const cx = t.b * Math.cos(t.al * Math.PI / 180);
      const cy = t.b * Math.sin(t.al * Math.PI / 180);
      xmin = Math.min(xmin, 0, t.c, cx);
      xmax = Math.max(xmax, 0, t.c, cx);
      ymax = Math.max(ymax, cy);
    }
    const w = xmax - xmin || 1, h = ymax || w;
    const pad = Math.max(w, h) * 0.12;
    return { xmin: xmin - pad, xmax: xmax + pad, ymin: -pad, ymax: ymax + pad };
  }
  const evalY = graphData.evalY;
  const roots = (graphData.roots || []).filter(v => Number.isFinite(v));
  let xmin, xmax;
  const ineqBp = graphData.kind === 'inequality' && Array.isArray(graphData.breakpoints)
    ? graphData.breakpoints.map(b => b.x).filter(v => Number.isFinite(v))
    : [];
  if (ineqBp.length) {
    const lo = Math.min(...ineqBp), hi = Math.max(...ineqBp);
    const span = hi - lo;
    const pad = Math.max(2, span * 0.2);
    xmin = lo - pad; xmax = hi + pad;
  } else if (roots.length) {
    let lo = Math.min(...roots), hi = Math.max(...roots);
    const span = hi - lo;
    if (span < 1e-9) {
      const pad = Math.max(2, Math.abs(lo) * 0.5 + 1);
      xmin = lo - pad; xmax = lo + pad;
    } else {
      const pad = Math.max(0.35, span * 0.10);
      xmin = lo - pad; xmax = hi + pad;
    }
  } else if (graphData.kind === 'calc') {
    xmin = -2; xmax = 2;
  } else {
    xmin = -5; xmax = 5;
  }
  if (!(xmax > xmin)) { xmin = -2; xmax = 2; }
  // 采样求 y 范围
  const N = 480;
  const ys = [];
  let allInvalid = true;
  for (let i = 0; i <= N; i++) {
    const x = xmin + (xmax - xmin) * i / N;
    try {
      const r = typeof evalY === 'function' ? evalY(x) : null;
      if (r && r.ok && Number.isFinite(r.y)) {
        ys.push(r.y);
        allInvalid = false;
      }
    } catch {}
  }
  let ymin, ymax;
  if (ys.length === 0 && allInvalid) {
    ymin = -1; ymax = 1;
  } else if (ys.length === 0) {
    ymin = -1; ymax = 1;
  } else {
    ys.sort((a, b) => a - b);
    const n = ys.length;
    const lo = ys[Math.floor((n - 1) * 0.02)];
    const hi = ys[Math.ceil((n - 1) * 0.98)];
    const min = ys[0], max = ys[n - 1];
    let a = Math.min(lo, min + (max - min) * 0.05);
    let b = Math.max(hi, max - (max - min) * 0.05);
    if (!Number.isFinite(a) || !Number.isFinite(b)) { a = -1; b = 1; }
    const span = b - a;
    if (span < 0.2) {
      const c = (a + b) / 2;
      const half = Math.max(0.6, Math.abs(c) * 0.2 + 0.4);
      a = c - half; b = c + half;
    } else {
      const pad = span * 0.12;
      a -= pad; b += pad;
    }
    ymin = a; ymax = b;
  }
  return { xmin, xmax, ymin, ymax };
}

export class GraphController {
  constructor(refs) {
    this.modal = refs.modal;
    this.canvas = refs.canvas;
    this.statusEl = refs.statusEl;
    this.infoEl = refs.infoEl;
    this.unitBtn = refs.unitBtn || null;
    this.gridBtn = refs.gridBtn || null;
    this.rootsBtn = refs.rootsBtn || null;
    this.data = null;
    this.view = null;
    this.initialView = null;
    this.showGrid = true;
    this.showRoots = true;
    this.pointers = new Map();
    this.dragging = false;
    this.lastPinch = null;
    this.bindEvents();
  }

  bindEvents() {
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => {
      if (!this.data) return;
      c.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 1) {
        this.dragging = true;
        this.dragLast = { x: e.clientX, y: e.clientY };
      } else if (this.pointers.size === 2) {
        this.dragging = false;
        this.lastPinch = this.pinchInfo();
      }
    });
    c.addEventListener('pointermove', (e) => {
      if (!this.data) return;
      const rect = c.getBoundingClientRect();
      if (this.pointers.has(e.pointerId)) {
        this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }
      if (this.pointers.size === 2) {
        const p = this.pinchInfo();
        if (this.lastPinch && p) {
          // 双指张开（dist 变大）→ factor>1 → 放大；捏合 → 缩小
          const factor = p.dist / Math.max(1, this.lastPinch.dist);
          const rectW = rect.width, rectH = rect.height;
          const m = this.margins(rectW, rectH);
          const plotW = rectW - m.l - m.r, plotH = rectH - m.t - m.b;
          const cx = p.cx - rect.left, cy = p.cy - rect.top;
          this.zoomAt(this.view, factor, cx, cy, m, plotW, plotH);
          // 双指平移
          const dxPix = p.cx - this.lastPinch.cx;
          const dyPix = p.cy - this.lastPinch.cy;
          this.panPixels(dxPix, dyPix, plotW, plotH);
          this.draw();
        }
        this.lastPinch = p;
        this.updateStatusFromEvent(e);
        return;
      }
      if (this.dragging && this.dragLast) {
        const dx = e.clientX - this.dragLast.x;
        const dy = e.clientY - this.dragLast.y;
        this.dragLast = { x: e.clientX, y: e.clientY };
        const m = this.margins(rect.width, rect.height);
        this.panPixels(dx, dy, rect.width - m.l - m.r, rect.height - m.t - m.b);
        this.draw();
      }
      this.updateStatusFromEvent(e);
    });
    const end = (e) => {
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.lastPinch = null;
      if (this.pointers.size === 0) { this.dragging = false; this.dragLast = null; }
      else if (this.pointers.size === 1) {
        const [id, p] = [...this.pointers.entries()][0];
        this.dragLast = { x: p.x, y: p.y };
        this.dragging = true;
      }
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
    c.addEventListener('pointerleave', () => {
      if (this.statusEl) this.statusEl.textContent = '拖动平移 · 双指或滚轮缩放 · 双击复位';
    });
    c.addEventListener('wheel', (e) => {
      if (!this.data) return;
      e.preventDefault();
      const rect = c.getBoundingClientRect();
      const x = e.clientX - rect.left, y = e.clientY - rect.top;
      // 滚轮向下（deltaY>0）缩小，向上放大；与地图/浏览器缩放方向一致
      const factor = e.deltaY > 0 ? 1 / 1.12 : 1.12;
      this.zoomAtView(factor, x, y, rect.width, rect.height);
      this.draw();
    }, { passive: false });
    c.addEventListener('dblclick', () => this.reset());
    c.addEventListener('dbltap', () => this.reset());
    window.addEventListener('resize', () => { if (this.isOpen()) this.draw(); });
  }

  pinchInfo() {
    const pts = [...this.pointers.values()];
    if (pts.length < 2) return null;
    const dx = pts[0].x - pts[1].x, dy = pts[0].y - pts[1].y;
    return {
      dist: Math.hypot(dx, dy),
      cx: (pts[0].x + pts[1].x) / 2,
      cy: (pts[0].y + pts[1].y) / 2
    };
  }

  isOpen() {
    return this.modal && !this.modal.classList.contains('hidden');
  }

  margins(w, h) {
    return { l: 54, r: 22, t: 18, b: 34 };
  }

  open(data) {
    this.data = data;
    this.view = data.kind === 'triangle' ? this.fitTriangleView(data)
      : (data.kind === 'angle' ? this.fitAngleView() : computeDefaultView(data));
    this.initialView = { ...this.view };
    this.modal.classList.remove('hidden');
    this.modal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-open');
    this.updateInfo(data);
    this.updateTools();
    requestAnimationFrame(() => {
      this.draw();
      this.updateStatus();
    });
  }

  updateInfo(data) {
    if (!this.infoEl) return;
    const bits = [];
    if (data.kind === 'inequality') {
      bits.push('y = 左式 − 右式');
      if (Array.isArray(data.intervals)) bits.push(`阴影为解集区间（${data.intervals.length} 段）`);
      if (Array.isArray(data.breakpoints) && data.breakpoints.length) bits.push(`临界点 / 断点 ${data.breakpoints.length} 个（红点 / 空心圆）`);
      if (data.formula) bits.push(`不等式：${data.formula}`);
    } else if (data.kind === 'angle') {
      const deg = data.angleRad * 180 / Math.PI;
      bits.push(`角度图：${data.formula || ''} = ${fmtNum(data.angleRad)} rad = ${fmtNum(deg)}°`);
      bits.push('蓝线为角的终边，橙色弧为旋转方向');
    } else if (data.kind === 'unit') {
      const u = data.unit || {};
      const cat = u.cat | 0;
      if (cat === unitShoeCat()) {
        bits.push('单位换算 · 鞋码换算');
        bits.push(shoeSummary(u.inIdx | 0, u.resIdx | 0, u.value));
        bits.push('门店尺码（Nike、adidas、Brannock）· 灰字 = 教科书公式值');
      } else {
        bits.push(`单位换算 · ${unitCatName(cat)}`);
        bits.push(unitSummary(cat, u.inIdx | 0, u.resIdx | 0, u.value));
        bits.push(`共 ${unitCatNum(cat)} 个单位 · 一次显示全部 · 浅蓝行 = 当前结果单位`);
      }
    } else if (data.kind === 'triangle') {
      const tri = data.tri || {};
      bits.push(`三角形：已知 ${tri.knownText || ''}（${tri.typeText || ''}）`);
      if (tri.solutions && tri.solutions.length === 2) bits.push('实线=解①，虚线=解②');
    } else {
      bits.push(`y = ${data.kind === 'calc' ? data.formula : '左式 − 右式'}`);
      if (data.roots && data.roots.length) bits.push(`实根 ${data.roots.length} 个（红点）`);
      if (data.kind === 'calc' && Number.isFinite(data.value)) bits.push(`数值 ${fmtNum(data.value)}，可点「单位圆」查看角度`);
    }
    if (data.note) bits.push(data.note);
    this.infoEl.textContent = bits.join(' · ');
  }

  updateTools() {
    const d = this.data;
    const showUnit = !!d && (d.kind === 'calc' || d.kind === 'angle');
    if (this.unitBtn) {
      this.unitBtn.hidden = !showUnit;
      this.unitBtn.disabled = !showUnit;
      if (showUnit) {
        const on = d.kind === 'angle';
        this.unitBtn.textContent = on ? '单位圆：开' : '单位圆：关';
        this.unitBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
      }
    }
    const flat = !!d && (d.kind === 'triangle' || d.kind === 'angle' || d.kind === 'unit');
    if (this.gridBtn) this.gridBtn.disabled = flat;
    if (this.rootsBtn) this.rootsBtn.disabled = flat;
  }

  // 表达式函数图 ↔ 单位圆角度图 切换
  toggleCircle() {
    const d = this.data;
    if (!d) return;
    if (d.kind === 'angle') {
      const calc = {
        kind: 'calc', formula: d.formula || '', roots: [], note: '',
        value: d.angleRad, evalY: d.evalY
      };
      this.data = calc;
      this.view = computeDefaultView(calc);
    } else if (d.kind === 'calc') {
      let v = d.value;
      if (!Number.isFinite(v) && typeof d.evalY === 'function') {
        try { const r = d.evalY(0); if (r && r.ok) v = r.y; } catch {}
      }
      if (!Number.isFinite(v)) return;
      const angle = {
        kind: 'angle', formula: d.formula || '', angleRad: v, roots: [], note: '', evalY: d.evalY
      };
      this.data = angle;
      this.view = this.fitAngleView();
    } else {
      return;
    }
    this.initialView = { ...this.view };
    this.updateInfo(this.data);
    this.updateTools();
    this.draw();
  }

  fitAngleView() {
    const rect = this.canvas.getBoundingClientRect();
    let cssW = rect.width || 800, cssH = rect.height || 500;
    if (cssW < 10) cssW = 800;
    if (cssH < 10) cssH = 500;
    const m = this.margins(cssW, cssH);
    const plotW = cssW - m.l - m.r, plotH = cssH - m.t - m.b;
    // 等比：半径 1 占绘图区较短边的 36%
    const scale = Math.max(20, Math.min(plotW, plotH) * 0.36);
    const halfX = plotW / 2 / scale, halfY = plotH / 2 / scale;
    return { xmin: -halfX, xmax: halfX, ymin: -halfY, ymax: halfY };
  }

  fitTriangleView(data) {
    const rect = this.canvas.getBoundingClientRect();
    let cssW = rect.width || 800, cssH = rect.height || 500;
    if (cssW < 10) cssW = 800;
    if (cssH < 10) cssH = 500;
    const m = this.margins(cssW, cssH);
    const plotW = cssW - m.l - m.r, plotH = cssH - m.t - m.b;
    const sols = data.tri && data.tri.solutions ? data.tri.solutions : [];
    if (!sols.length) return { xmin: -1, xmax: 1, ymin: -1, ymax: 1 };
    let xmin = Infinity, xmax = -Infinity, ymax = 0;
    for (const t of sols) {
      const cx = t.b * Math.cos(t.al * Math.PI / 180);
      const cy = t.b * Math.sin(t.al * Math.PI / 180);
      xmin = Math.min(xmin, 0, t.c, cx);
      xmax = Math.max(xmax, 0, t.c, cx);
      ymax = Math.max(ymax, cy);
    }
    const spanX = Math.max(1e-9, xmax - xmin);
    const spanY = Math.max(1e-9, ymax);
    const band = Math.min(96, plotH * 0.26);
    const availH = Math.max(40, plotH - band);
    // 像素 / 单位
    const scale = Math.min(plotW * 0.60 / spanX, availH * 0.74 / spanY);
    const cx = (xmin + xmax) / 2;
    const cyContent = ymax / 2;
    const worldCenterY = cyContent + (band / 2) / scale;
    const halfX = plotW / 2 / scale;
    const halfY = plotH / 2 / scale;
    return {
      xmin: cx - halfX, xmax: cx + halfX,
      ymin: worldCenterY - halfY, ymax: worldCenterY + halfY
    };
  }

  close() {
    this.modal.classList.add('hidden');
    this.modal.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('modal-open');
    this.data = null;
  }

  reset() {
    if (!this.initialView) return;
    this.view = { ...this.initialView };
    this.draw();
  }

  zoom(factor) {
    if (!this.data) return;
    const rect = this.canvas.getBoundingClientRect();
    this.zoomAtView(factor, rect.width / 2, rect.height / 2, rect.width, rect.height);
    this.draw();
  }

  zoomAtView(factor, px, py, rectW, rectH) {
    const m = this.margins(rectW, rectH);
    const plotW = rectW - m.l - m.r, plotH = rectH - m.t - m.b;
    this.zoomAt(this.view, factor, px, py, m, plotW, plotH);
  }

  zoomAt(view, factor, px, py, m, plotW, plotH) {
    // 保持光标下的世界坐标不变：factor>1 缩小视野（放大）
    const fx = (px - m.l) / plotW;
    const fy = (py - m.t) / plotH;
    const xAnchor = view.xmin + fx * (view.xmax - view.xmin);
    const yAnchor = view.ymax - fy * (view.ymax - view.ymin);
    const nxSpan = (view.xmax - view.xmin) / factor;
    const nySpan = (view.ymax - view.ymin) / factor;
    view.xmin = xAnchor - fx * nxSpan;
    view.xmax = view.xmin + nxSpan;
    view.ymax = yAnchor + fy * nySpan;
    view.ymin = view.ymax - nySpan;
  }

  panPixels(dx, dy, plotW, plotH) {
    const v = this.view;
    const wx = dx * (v.xmax - v.xmin) / plotW;
    const wy = dy * (v.ymax - v.ymin) / plotH;
    v.xmin -= wx; v.xmax -= wx;
    v.ymin += wy; v.ymax += wy;
  }

  mapX(x, view, m, plotW) {
    return m.l + (x - view.xmin) / (view.xmax - view.xmin) * plotW;
  }
  mapY(y, view, m, plotH) {
    return m.t + (view.ymax - y) / (view.ymax - view.ymin) * plotH;
  }
  invX(px, view, m, plotW) {
    return view.xmin + (px - m.l) / plotW * (view.xmax - view.xmin);
  }
  invY(py, view, m, plotH) {
    return view.ymax - (py - m.t) / plotH * (view.ymax - view.ymin);
  }

  updateStatusFromEvent(e) {
    if (!this.statusEl || !this.view) return;
    const rect = this.canvas.getBoundingClientRect();
    const m = this.margins(rect.width, rect.height);
    const x = this.invX(e.clientX - rect.left, this.view, m, rect.width - m.l - m.r);
    const y = this.invY(e.clientY - rect.top, this.view, m, rect.height - m.t - m.b);
    this.statusEl.textContent = `x = ${fmtNum(x)}， y = ${fmtNum(y)} · 拖动平移 · 双指或滚轮缩放 · 双击复位`;
  }
  updateStatus() {
    if (this.statusEl) this.statusEl.textContent = '拖动平移 · 双指或滚轮缩放 · 双击复位';
  }

  prep() {
    const rect = this.canvas.getBoundingClientRect();
    let cssW = Math.round(rect.width || this.canvas.clientWidth || 800);
    let cssH = Math.round(rect.height || this.canvas.clientHeight || 500);
    if (cssW < 10) cssW = 800;
    if (cssH < 10) cssH = 500;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const pw = Math.round(cssW * dpr), ph = Math.round(cssH * dpr);
    if (this.canvas.width !== pw || this.canvas.height !== ph) {
      this.canvas.width = pw; this.canvas.height = ph;
    }
    const ctx = this.canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, cssW, cssH };
  }

  draw() {
    if (!this.data || !this.view) return;
    const { ctx, cssW, cssH } = this.prep();
    const view = this.view, data = this.data;
    const m = this.margins(cssW, cssH);
    const plotW = cssW - m.l - m.r, plotH = cssH - m.t - m.b;
    ctx.clearRect(0, 0, cssW, cssH);
    ctx.fillStyle = COL.bg;
    ctx.fillRect(0, 0, cssW, cssH);
    const X = (x) => this.mapX(x, view, m, plotW);
    const Y = (y) => this.mapY(y, view, m, plotH);

    if (data.kind === 'triangle') {
      this.drawTriangleScene(ctx, cssW, cssH, view, m, plotW, plotH, X, Y);
      return;
    }
    if (data.kind === 'angle') {
      this.drawAngleScene(ctx, cssW, cssH, view, m, plotW, plotH, X, Y, data);
      return;
    }
    if (data.kind === 'unit') {
      this.drawUnitScene(ctx, cssW, cssH, data);
      return;
    }

    // 不等式解集阴影（最底层）
    if (data.kind === 'inequality' && Array.isArray(data.intervals) && data.intervals.length) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(m.l, m.t, plotW, plotH);
      ctx.clip();
      ctx.fillStyle = COL.shade;
      for (const iv of data.intervals) {
        let x1 = (iv.lo === null || iv.lo === undefined) ? view.xmin : iv.lo;
        let x2 = (iv.hi === null || iv.hi === undefined) ? view.xmax : iv.hi;
        if (x2 < view.xmin || x1 > view.xmax) continue;
        x1 = Math.max(x1, view.xmin);
        x2 = Math.min(x2, view.xmax);
        const px1 = X(x1), px2 = X(x2);
        if (px2 - px1 < 4) ctx.fillRect(px1 - 2, m.t, 4, plotH);
        else ctx.fillRect(px1, m.t, px2 - px1, plotH);
      }
      ctx.restore();
    }

    const xstep = niceStep(view.xmax - view.xmin, Math.max(4, Math.round(plotW / 85)));
    const ystep = niceStep(view.ymax - view.ymin, Math.max(3, Math.round(plotH / 62)));

    if (this.showGrid) {
      // 次网格
      const xMinor = xstep / 5, yMinor = ystep / 5;
      if (plotW / (view.xmax - view.xmin) * xMinor >= 5) {
        ctx.strokeStyle = COL.minor;
        ctx.lineWidth = 1;
        ctx.beginPath();
        const x0 = Math.ceil(view.xmin / xMinor) * xMinor;
        for (let x = x0; x <= view.xmax + xMinor * 0.01; x += xMinor) {
          const px = Math.round(X(x)) + 0.5;
          ctx.moveTo(px, m.t); ctx.lineTo(px, m.t + plotH);
        }
        const y0 = Math.ceil(view.ymin / yMinor) * yMinor;
        for (let y = y0; y <= view.ymax + yMinor * 0.01; y += yMinor) {
          const py = Math.round(Y(y)) + 0.5;
          ctx.moveTo(m.l, py); ctx.lineTo(m.l + plotW, py);
        }
        ctx.stroke();
      }
      // 主网格
      ctx.strokeStyle = COL.major;
      ctx.lineWidth = 1;
      ctx.beginPath();
      const x0m = Math.ceil(view.xmin / xstep) * xstep;
      for (let x = x0m; x <= view.xmax + xstep * 0.01; x += xstep) {
        const px = Math.round(X(x)) + 0.5;
        ctx.moveTo(px, m.t); ctx.lineTo(px, m.t + plotH);
      }
      const y0m = Math.ceil(view.ymin / ystep) * ystep;
      for (let y = y0m; y <= view.ymax + ystep * 0.01; y += ystep) {
        const py = Math.round(Y(y)) + 0.5;
        ctx.moveTo(m.l, py); ctx.lineTo(m.l + plotW, py);
      }
      ctx.stroke();
    }

    // 坐标轴
    const hasXAxis = view.ymin <= 0 && view.ymax >= 0;
    const hasYAxis = view.xmin <= 0 && view.xmax >= 0;
    ctx.strokeStyle = COL.axis;
    ctx.lineWidth = 1.8;
    if (hasXAxis) {
      const py = Y(0);
      ctx.beginPath(); ctx.moveTo(m.l, py); ctx.lineTo(m.l + plotW, py); ctx.stroke();
    }
    if (hasYAxis) {
      const px = X(0);
      ctx.beginPath(); ctx.moveTo(px, m.t); ctx.lineTo(px, m.t + plotH); ctx.stroke();
    }

    // 刻度数字
    ctx.font = '12px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = COL.text;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const x0l = Math.ceil(view.xmin / xstep) * xstep;
    let lastLabelRight = -Infinity;
    for (let x = x0l; x <= view.xmax + xstep * 0.01; x += xstep) {
      if (Math.abs(x) < xstep * 1e-6) continue;
      const px = X(x);
      const txt = fmtTick(x, xstep);
      const tw = ctx.measureText(txt).width;
      if (px - tw / 2 > m.l - 6 && px + tw / 2 < m.l + plotW + 6) {
        if (px - tw / 2 > lastLabelRight + 6) {
          ctx.fillText(txt, px, m.t + plotH + 6);
          lastLabelRight = px + tw / 2;
        }
      }
    }
    // 顶部短刻度
    ctx.strokeStyle = COL.axis;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let x = x0l; x <= view.xmax + xstep * 0.01; x += xstep) {
      if (Math.abs(x) < xstep * 1e-6) continue;
      const px = X(x);
      if (px < m.l - 1 || px > m.l + plotW + 1) continue;
      ctx.moveTo(px, m.t); ctx.lineTo(px, m.t + 5);
    }
    ctx.stroke();

    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    const y0l = Math.ceil(view.ymin / ystep) * ystep;
    for (let y = y0l; y <= view.ymax + ystep * 0.01; y += ystep) {
      if (Math.abs(y) < ystep * 1e-6) continue;
      const py = Y(y);
      if (py < m.t + 4 || py > m.t + plotH - 4) continue;
      ctx.fillText(fmtTick(y, ystep), m.l - 8, py);
    }
    // 右侧短刻度
    ctx.strokeStyle = COL.axis;
    ctx.beginPath();
    for (let y = y0l; y <= view.ymax + ystep * 0.01; y += ystep) {
      if (Math.abs(y) < ystep * 1e-6) continue;
      const py = Y(y);
      if (py < m.t - 1 || py > m.t + plotH + 1) continue;
      ctx.moveTo(m.l + plotW, py); ctx.lineTo(m.l + plotW - 5, py);
    }
    ctx.stroke();

    // 原点 0 标记
    if (hasXAxis && hasYAxis) {
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.fillText('0', X(0) - 6, Y(0) + 5);
    }

    // 曲线裁剪
    ctx.save();
    ctx.beginPath();
    ctx.rect(m.l, m.t, plotW, plotH);
    ctx.clip();
    if (typeof data.evalY === 'function') {
      const stepPx = 1;
      let prev = null;
      let started = false;
      const ySpan = view.ymax - view.ymin;
      ctx.strokeStyle = COL.curve;
      ctx.lineWidth = 2.2;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let px = 0; px <= plotW + stepPx; px += stepPx) {
        const x = view.xmin + (px / plotW) * (view.xmax - view.xmin);
        let res = null;
        try { res = data.evalY(x); } catch { res = null; }
        if (!res || !res.ok || !Number.isFinite(res.y)) {
          started = false; prev = null; continue;
        }
        const y = res.y;
        // 断点判定：跳变（极点/不连续）
        if (prev !== null && Math.abs(y - prev) > ySpan * 3.5) {
          started = false; prev = null; continue;
        }
        const py = Y(y);
        // 极端越界点断开，避免贴边竖线
        if (Math.abs(py - (m.t + plotH / 2)) > plotH * 40) {
          started = false; prev = null; continue;
        }
        if (!started) { ctx.moveTo(m.l + px, py); started = true; }
        else ctx.lineTo(m.l + px, py);
        prev = y;
      }
      ctx.stroke();
    }
    // 不等式临界点 / 定义域断点
    if (this.showRoots && data.kind === 'inequality' && Array.isArray(data.breakpoints) && data.breakpoints.length) {
      let lastLbl = -Infinity;
      for (const b of data.breakpoints) {
        if (!Number.isFinite(b.x) || b.x < view.xmin || b.x > view.xmax) continue;
        const px = X(b.x);
        ctx.strokeStyle = COL.major;
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(px, m.t); ctx.lineTo(px, m.t + plotH); ctx.stroke();
        const hasAxis = view.ymin <= 0 && view.ymax >= 0;
        const py = hasAxis ? Y(0) : m.t + plotH / 2;
        ctx.beginPath();
        ctx.arc(px, py, 4.6, 0, Math.PI * 2);
        if (b.kind === 2) {
          ctx.fillStyle = '#ffffff';
          ctx.fill();
          ctx.strokeStyle = COL.root;
          ctx.lineWidth = 1.8;
          ctx.stroke();
        } else {
          ctx.fillStyle = COL.root;
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
        const label = `x = ${fmtNum(b.x, 6)}`;
        ctx.font = 'bold 12px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
        const tw = ctx.measureText(label).width;
        if (px - tw / 2 > lastLbl + 26 && px - tw / 2 > m.l + 2 && px + tw / 2 < m.l + plotW - 2) {
          const tx = px - tw / 2;
          const ty = Math.max(m.t + 2, Math.min(m.t + plotH - 18, py - 24));
          ctx.fillStyle = 'rgba(255,255,255,0.92)';
          ctx.fillRect(tx - 4, ty - 1, tw + 8, 16);
          ctx.fillStyle = COL.root;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.fillText(label, tx, ty);
          lastLbl = px + tw / 2;
        }
      }
    }
    // 根标记
    if (this.showRoots && data.roots && data.roots.length) {
      let lastLbl = -Infinity;
      for (const r of data.roots) {
        if (!Number.isFinite(r) || r < view.xmin || r > view.xmax) continue;
        const px = X(r), py = Y(0);
        if (py < m.t - 6 || py > m.t + plotH + 6) continue;
        ctx.fillStyle = COL.root;
        ctx.beginPath();
        ctx.arc(px, py, 4.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        const label = `x = ${fmtNum(r, 6)}`;
        ctx.font = 'bold 12px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
        const tw = ctx.measureText(label).width;
        if (px - tw / 2 > lastLbl + 26 && px - tw / 2 > m.l + 2 && px + tw / 2 < m.l + plotW - 2) {
          ctx.fillStyle = '#ffffff';
          const tx = px - tw / 2, ty = Math.max(m.t + 2, py - 24);
          ctx.fillRect(tx - 4, ty - 1, tw + 8, 16);
          ctx.fillStyle = COL.root;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.fillText(label, tx, ty);
          lastLbl = px + tw / 2;
        }
      }
    }
    ctx.restore();

    // 边框
    ctx.strokeStyle = COL.frame;
    ctx.lineWidth = 1;
    ctx.strokeRect(m.l + 0.5, m.t + 0.5, plotW - 1, plotH - 1);
  }
  // 单位换算大图（kind='unit'）：标题 + 摘要 + 全单位 1–3 列大表（与 VB6 frmGraph kind=5 同版式）
  drawUnitScene(ctx, cssW, cssH, data) {
    const FONT = '-apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
    const MONO = 'Consolas, ui-monospace, "SF Mono", monospace';
    const u = data.unit || {};
    const cat = u.cat | 0;
    const n = unitCatNum(cat);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, cssW, cssH);
    if (cat === unitShoeCat()) {
      this.drawShoeScene(ctx, cssW, cssH, data);
      return;
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const centerMsg = (msg, sub) => {
      ctx.fillStyle = '#464646';
      ctx.font = `bold 18px ${FONT}`;
      ctx.fillText(msg, cssW / 2, cssH / 2 - 12);
      if (sub) { ctx.fillStyle = '#7c7167'; ctx.font = `13px ${FONT}`; ctx.fillText(sub, cssW / 2, cssH / 2 + 16); }
    };
    if (!(n > 0)) { centerMsg('暂无单位换算数据'); return; }
    if (!Number.isFinite(u.value)) { centerMsg('请输入有效的数值', '再点【图表显示】查看该类别全部单位换算表'); return; }
    const inIdx = u.inIdx | 0, resIdx = u.resIdx | 0, val = u.value;
    // 顶部标题带（居中）
    ctx.fillStyle = '#464646';
    ctx.font = `bold 20px ${FONT}`;
    ctx.fillText('单位换算 · ' + unitCatName(cat), cssW / 2, 30);
    ctx.fillStyle = '#1e6fc4';
    ctx.font = `bold 14px ${FONT}`;
    ctx.fillText(unitSummary(cat, inIdx, resIdx, val), cssW / 2, 59);
    ctx.fillStyle = '#8a7a6c';
    ctx.font = `11.5px ${FONT}`;
    ctx.fillText(`共 ${n} 个单位 · 一次显示全部 · 浅蓝行 = 当前结果单位`, cssW / 2, 82);

    // 列数：<=14 → 1 列；<=28 → 2 列；其余 3 列
    const cols = n <= 14 ? 1 : (n <= 28 ? 2 : 3);
    const rows = Math.ceil(n / cols);
    const gridL = Math.min(70, cssW * 0.08), gridR = cssW - gridL;
    const gridT = 100, gridB = cssH - 14;
    const cellW = (gridR - gridL) / cols;
    let rowH = (gridB - gridT) / rows;
    if (rowH > 42) rowH = 42;
    const totalH = rowH * rows;
    const top = gridT + ((gridB - gridT) - totalH) / 2;
    // 列间淡灰分隔线
    ctx.strokeStyle = '#e4dcd5';
    ctx.lineWidth = 1;
    for (let c = 1; c < cols; c++) {
      const px = Math.round(gridL + c * cellW) + 0.5;
      ctx.beginPath();
      ctx.moveTo(px, top);
      ctx.lineTo(px, top + totalH);
      ctx.stroke();
    }
    const rr = (x, y, w, h, r) => {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
    };
    const cellH = Math.max(18, rowH - 4);
    const fs = Math.max(11, Math.min(13.5, cellH * 0.52));
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        const i = c * rows + r;
        if (i >= n) continue;
        const x = gridL + c * cellW, y = top + r * rowH + 2;
        const sel = i === resIdx;
        if (sel) {
          ctx.fillStyle = '#eaf4fe';
          rr(x + 5, y, cellW - 14, cellH, 6); ctx.fill();
          ctx.strokeStyle = '#2e9be6'; ctx.lineWidth = 1.5;
          rr(x + 5, y, cellW - 14, cellH, 6); ctx.stroke();
        } else if (r % 2 === 1) {
          ctx.fillStyle = '#fbf9f7';
          rr(x + 5, y, cellW - 14, cellH, 6); ctx.fill();
        }
        const vs = unitFmt(unitConvert(cat, inIdx, i, val));
        const vtxt = sel ? '√ ' + vs : vs;
        const vx = x + cellW - 24;
        ctx.font = `${sel ? 'bold ' : ''}${fs}px ${MONO}`;
        ctx.textAlign = 'right';
        ctx.fillStyle = sel ? '#1e6fc4' : '#2e2823';
        // 数值超宽时略缩字号（极端指数值）
        let vfs = fs;
        while (vfs > 9 && ctx.measureText(vtxt).width > cellW * 0.5) {
          vfs -= 0.5;
          ctx.font = `${sel ? 'bold ' : ''}${vfs}px ${MONO}`;
        }
        ctx.fillText(vtxt, vx, y + cellH / 2);
        const vw = ctx.measureText(vtxt).width;
        let nm = unitLabel(cat, i);
        const maxW = Math.max(24, (vx - vw - 12) - (x + 16));
        ctx.font = `${sel ? 'bold ' : ''}${fs}px ${FONT}`;
        ctx.textAlign = 'left';
        ctx.fillStyle = sel ? '#1e6fc4' : '#5a4c40';
        if (ctx.measureText(nm).width > maxW) {
          while (nm.length > 1 && ctx.measureText(nm + '…').width > maxW) nm = nm.slice(0, -1);
          nm += '…';
        }
        ctx.fillText(nm, x + 16, y + cellH / 2);
      }
    }
  }

  // 鞋码换算大图（kind='unit' 且类别为鞋码换算）：11 项紧凑对照 + 脚长 220-320 mm 每 5 mm 一档对照表
  // 以 772×517 虚拟版式等比缩放居中绘制，随画布大小自适应
  drawShoeScene(ctx, cssW, cssH, data) {
    const FONT = '-apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
    const MONO = 'Consolas, ui-monospace, "SF Mono", monospace';
    const u = data.unit || {};
    const inIdx = u.inIdx | 0, resIdx = u.resIdx | 0;
    const cat = unitShoeCat();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const centerMsg = (msg, sub) => {
      ctx.fillStyle = '#464646';
      ctx.font = `bold 18px ${FONT}`;
      ctx.fillText(msg, cssW / 2, cssH / 2 - 12);
      if (sub) { ctx.fillStyle = '#7c7167'; ctx.font = `13px ${FONT}`; ctx.fillText(sub, cssW / 2, cssH / 2 + 16); }
    };
    const Fmm = shoeFootFrom(inIdx, u.value);
    if (!(Fmm >= 0)) { centerMsg('请输入有效的鞋码/脚长', '再点【图表显示】查看鞋码对照表'); return; }
    if (!shoeOutValid(resIdx, Fmm)) { centerMsg('当前结果单位在该脚长下无对应尺码', '请选择有数值的行后再查看鞋码表'); return; }
    const VW = 772, VH = 517;
    const K = Math.min(cssW / VW, cssH / VH);
    const ox = (cssW - VW * K) / 2, oy = (cssH - VH * K) / 2;
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(K, K);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const rr = (x, y, w, h, r) => {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
    };
    const gL = 14, gR = VW - 14;
    // ---- 顶部标题 3 行 ----
    ctx.fillStyle = '#464646';
    ctx.font = `bold 16px ${FONT}`;
    ctx.fillText('单位换算 · 鞋码换算', VW / 2, 12);
    ctx.fillStyle = '#1e6fc4';
    ctx.font = `bold 12px ${FONT}`;
    ctx.fillText(shoeSummary(inIdx, resIdx, u.value), VW / 2, 30);
    ctx.fillStyle = '#7c5cbf';
    ctx.font = `bold 9.5px ${FONT}`;
    ctx.fillText('口径：门店尺码（Nike、adidas、Brannock 常见码，四舍五入到最近半码）· 灰字 = 教科书公式值', VW / 2, 46);
    // ---- 上部：11 项紧凑对照（2 列 × 6 行，列优先） ----
    const tT = 57, tRowH = 14.3, cols = 2, rows = 6;
    const cellW = (gR - gL) / cols;
    for (let c = 1; c < cols; c++) {
      const px = Math.round(gL + c * cellW) + 0.5;
      ctx.strokeStyle = '#e4dcd5'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(px, tT); ctx.lineTo(px, tT + tRowH * rows); ctx.stroke();
    }
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        const i = c * rows + r;
        if (i >= 11) continue;
        const x = gL + c * cellW, y = tT + r * tRowH;
        const sel = i === resIdx;
        const valid = shoeOutValid(i, Fmm);
        if (sel) {
          ctx.fillStyle = '#eaf4fe';
          rr(x + 2, y + 1, cellW - 8, tRowH - 2, 3); ctx.fill();
          ctx.strokeStyle = '#2e9be6'; ctx.lineWidth = 1.2;
          rr(x + 2, y + 1, cellW - 8, tRowH - 2, 3); ctx.stroke();
        }
        const vt = (sel ? '√ ' : '') + (valid ? shoeOutText(i, Fmm) : '—');
        const ft = shoeFormulaText(i, Fmm);
        ctx.font = '8.5px ' + FONT;
        const fw = ft ? ctx.measureText(ft).width : 0;
        ctx.font = (sel ? 'bold ' : '') + '10.5px ' + FONT;
        const vw = ctx.measureText(vt).width;
        const right = x + cellW - 8;
        if (ft) {
          ctx.font = '8.5px ' + FONT;
          ctx.textAlign = 'right';
          ctx.fillStyle = sel ? '#6c9cc4' : (valid ? '#9a8e84' : '#c0b4a9');
          ctx.fillText(ft, right, y + tRowH / 2);
        }
        ctx.font = (sel ? 'bold ' : '') + '10.5px ' + FONT;
        ctx.textAlign = 'right';
        ctx.fillStyle = sel ? '#1e6fc4' : (valid ? '#3b291e' : '#c0b4a9');
        ctx.fillText(vt, right - fw - (ft ? 4 : 0), y + tRowH / 2);
        let nm = unitLabel(cat, i);
        const maxW = Math.max(30, right - fw - (ft ? 4 : 0) - vw - 6 - (x + 6));
        ctx.font = (sel ? 'bold ' : '') + '10px ' + FONT;
        ctx.textAlign = 'left';
        ctx.fillStyle = sel ? '#1e6fc4' : (valid ? '#5a4c41' : '#c0b4a9');
        if (ctx.measureText(nm).width > maxW) {
          while (nm.length > 1 && ctx.measureText(nm + '…').width > maxW) nm = nm.slice(0, -1);
          nm += '…';
        }
        ctx.fillText(nm, x + 6, y + tRowH / 2);
      }
    }
    // ---- 下部：尺码对照表（脚长 220-320 mm 每 5 mm 一档，当前行高亮） ----
    const secY = tT + tRowH * rows + 5;
    ctx.fillStyle = '#464646';
    ctx.font = `bold 10.5px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText('尺码对照表（脚长每 5 mm 一档，当前脚长 ' + shoeOutText(0, Fmm) + ' mm 行高亮）', gL + 2, secY);
    const colsTxt = ['脚长(mm)', '日码(cm)', '欧码', '英码', '美码男款', '美码女款', '美码童款', '中国“码”'];
    const cw = (gR - gL) / 8;
    const hdrY = secY + 15;
    ctx.fillStyle = '#7c7167';
    ctx.font = `bold 8.5px ${FONT}`;
    ctx.textAlign = 'center';
    for (let ci = 0; ci < 8; ci++) ctx.fillText(colsTxt[ci], gL + ci * cw + cw / 2, hdrY);
    ctx.strokeStyle = '#d9cfc7'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(gL, hdrY + 7.5); ctx.lineTo(gR, hdrY + 7.5); ctx.stroke();
    const bodyT = hdrY + 9;
    const bodyB = VH - 19;
    const rowH = (bodyB - bodyT) / 21;
    const curRow = shoeGraphRow(Fmm);
    for (let k = 0; k < 21; k++) {
      const F = 220 + k * 5;
      const y = bodyT + k * rowH;
      if (k === curRow) {
        ctx.fillStyle = '#eaf4fe';
        ctx.fillRect(gL, y, gR - gL, rowH);
      } else if (k % 2 === 1) {
        ctx.fillStyle = '#fbf9f7';
        ctx.fillRect(gL, y, gR - gL, rowH);
      }
      const vals = [
        shoeOutText(0, F), shoeOutText(7, F), shoeOutText(1, F), shoeOutText(2, F),
        shoeOutText(4, F), shoeOutText(5, F), shoeOutText(6, F), shoeOutText(10, F)
      ];
      ctx.font = (k === curRow ? 'bold ' : '') + '9.5px ' + MONO;
      ctx.fillStyle = k === curRow ? '#1e6fc4' : '#4a4036';
      ctx.textAlign = 'center';
      for (let ci = 0; ci < 8; ci++) ctx.fillText(vals[ci], gL + ci * cw + cw / 2, y + rowH / 2);
    }
    ctx.fillStyle = '#8b8178';
    ctx.font = `8.5px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('C = 儿童码 · Y = 青少年码（数字同男款）· 门店尺码以 Nike / adidas / Brannock 常见码为准', VW / 2, VH - 10);
    ctx.restore();
  }

  drawTriangleScene(ctx, cssW, cssH, view, m, plotW, plotH, X, Y) {
    const data = this.data;
    const tri = data.tri || {};
    const sols = tri.solutions || [];
    if (!sols.length) return;
    const PLOT_FONT = '-apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
    const haloText = (txt, x, y, color, font, align = 'center') => {
      ctx.font = font;
      ctx.textAlign = align;
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3.2;
      ctx.strokeStyle = 'rgba(255,255,255,0.92)';
      ctx.strokeText(txt, x, y);
      ctx.fillStyle = color;
      ctx.fillText(txt, x, y);
    };
    const drawShape = (t, dashed, gray) => {
      const a = [X(0), Y(0)];
      const b = [X(t.c), Y(0)];
      const cw = t.b * Math.cos(t.al * Math.PI / 180);
      const ch = t.b * Math.sin(t.al * Math.PI / 180);
      const c = [X(cw), Y(ch)];
      // 解①填充
      if (!dashed) {
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(c[0], c[1]); ctx.closePath();
        ctx.fillStyle = COL.triFill;
        ctx.fill();
      }
      ctx.save();
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.strokeStyle = dashed ? COL.triGray : COL.triEdge;
      ctx.lineWidth = dashed ? 2 : 2.6;
      if (dashed) ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(c[0], c[1]); ctx.lineTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
      if (!dashed) ctx.lineTo(c[0], c[1]);
      ctx.stroke();
      ctx.restore();
      if (dashed) {
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.strokeStyle = COL.triGray; ctx.lineWidth = 2; ctx.setLineDash([8, 6]); ctx.stroke(); ctx.setLineDash([]);
      }
      const dot = (p, col, r = 4.2) => {
        ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, Math.PI * 2);
        ctx.fillStyle = col; ctx.fill();
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.4; ctx.stroke();
      };
      dot(a, COL.triEdge); dot(b, dashed ? COL.triGray : COL.triEdge); dot(c, COL.triEdge);
      if (!dashed) {
        haloText('A', a[0] - 16, a[1] + 16, COL.triEdge, `bold 16px ${PLOT_FONT}`);
        haloText('B', b[0] + 16, b[1] + 16, COL.triEdge, `bold 16px ${PLOT_FONT}`);
        haloText('C', c[0], c[1] - 18, COL.triEdge, `bold 16px ${PLOT_FONT}`);
      } else {
        haloText('B₂', b[0] - 4, b[1] + 16, COL.triGray, `bold 13px ${PLOT_FONT}`);
      }
      if (dashed) return;
      // 边标注
      const gx = (a[0] + b[0] + c[0]) / 3, gy = (a[1] + b[1] + c[1]) / 3;
      const edgeLabel = (p, q, txt) => {
        const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
        let nx = mx - gx, ny = my - gy;
        const nl = Math.hypot(nx, ny) || 1;
        nx /= nl; ny /= nl;
        haloText(txt, mx + nx * 24, my + ny * 24, COL.triEdge, `bold 14px ${PLOT_FONT}`);
      };
      edgeLabel(a, b, `c = ${fmtTrim(t.c, 4)}`);
      edgeLabel(a, c, `b = ${fmtTrim(t.b, 4)}`);
      edgeLabel(b, c, `a = ${fmtTrim(t.a, 4)}`);
      // 角标注
      const angInfo = [
        { v: a, p: b, q: c, deg: t.al, nm: 'α' },
        { v: b, p: c, q: a, deg: t.be, nm: 'β' },
        { v: c, p: a, q: b, deg: t.ga, nm: 'γ' }
      ];
      for (const it of angInfo) {
        const v1x = it.p[0] - it.v[0], v1y = it.p[1] - it.v[1];
        const v2x = it.q[0] - it.v[0], v2y = it.q[1] - it.v[1];
        const l1 = Math.hypot(v1x, v1y) || 1, l2 = Math.hypot(v2x, v2y) || 1;
        const u1x = v1x / l1, u1y = v1y / l1;
        const u2x = v2x / l2, u2y = v2y / l2;
        const minLeg = Math.min(l1, l2);
        const isRight = Math.abs(it.deg - 90) < 0.6;
        const bx = u1x + u2x, by = u1y + u2y;
        const bl = Math.hypot(bx, by) || 1;
        let dist;
        if (isRight) {
          const s = Math.max(8, Math.min(18, minLeg * 0.11));
          const p1 = [it.v[0] + u1x * s, it.v[1] + u1y * s];
          const p2 = [it.v[0] + u2x * s, it.v[1] + u2y * s];
          const mid = [it.v[0] + (u1x + u2x) * s, it.v[1] + (u1y + u2y) * s];
          ctx.strokeStyle = COL.arc; ctx.lineWidth = 2.6; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(p1[0], p1[1]); ctx.lineTo(mid[0], mid[1]); ctx.lineTo(p2[0], p2[1]); ctx.stroke();
          dist = s * 2.7;
        } else {
          const r = Math.max(10, Math.min(28, minLeg * 0.22));
          const a1 = Math.atan2(u1y, u1x), a2 = Math.atan2(u2y, u2x);
          let d = a2 - a1;
          while (d > Math.PI) d -= Math.PI * 2;
          while (d < -Math.PI) d += Math.PI * 2;
          ctx.strokeStyle = COL.arc; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.arc(it.v[0], it.v[1], r, a1, a1 + d, d < 0);
          ctx.stroke();
          dist = r + 16;
        }
        const lx = it.v[0] + (bx / bl) * dist;
        const ly = it.v[1] + (by / bl) * dist;
        haloText(`${it.nm} = ${fmtTrim(it.deg, 2)}°`, lx, ly, COL.arc, `bold 13px ${PLOT_FONT}`);
      }
      // 面积
      const ccx = (a[0] + b[0] + c[0]) / 3, ccy = (a[1] + b[1] + c[1]) / 3;
      haloText(`S = ${fmtTrim(t.ar, 4)}`, ccx, ccy, COL.triEdge, `bold 14px ${PLOT_FONT}`);
    };
    if (sols.length === 2) drawShape(sols[1], true, true);
    drawShape(sols[0], false, false);
    // 顶部居中说明（2 或 3 行）
    if (!tri.knownText) return;
    const lines = [`三角形：已知 ${tri.knownText}（${tri.typeText || ''}）`];
    if (sols.length === 2) {
      const s1 = sols[0], s2 = sols[1];
      lines.push(`实线 = 解①（c = ${fmtTrim(s1.c, 4)}，β = ${fmtTrim(s1.be, 2)}°，γ = ${fmtTrim(s1.ga, 2)}°）`);
      lines.push(`虚线 = 解②（c = ${fmtTrim(s2.c, 4)}，β = ${fmtTrim(s2.be, 2)}°，γ = ${fmtTrim(s2.ga, 2)}°）`);
    } else {
      const t = sols[0];
      lines.push(`a = ${fmtTrim(t.a, 4)}　b = ${fmtTrim(t.b, 4)}　c = ${fmtTrim(t.c, 4)}　α = ${fmtTrim(t.al, 2)}°　β = ${fmtTrim(t.be, 2)}°　γ = ${fmtTrim(t.ga, 2)}°　S = ${fmtTrim(t.ar, 4)}　P = ${fmtTrim(t.pr, 4)}`);
    }
    const cx = m.l + plotW / 2;
    let ty = m.t + 18;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let i = 0; i < lines.length; i++) {
      ctx.font = i === 0 ? `bold 14px ${PLOT_FONT}` : `13px ${PLOT_FONT}`;
      ctx.fillStyle = i === 0 ? COL.text : '#5a6672';
      ctx.fillText(lines[i], cx, ty);
      ty += i === 0 ? 24 : 21;
    }
  }

  drawAngleScene(ctx, cssW, cssH, view, m, plotW, plotH, X, Y, data) {
    const PLOT_FONT = '-apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
    const ox = X(0), oy = Y(0);
    const rpx = Math.abs(X(1) - X(0));
    // 坐标轴
    ctx.strokeStyle = '#c9d9e6'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(m.l, oy); ctx.lineTo(m.l + plotW, oy);
    ctx.moveTo(ox, m.t); ctx.lineTo(ox, m.t + plotH); ctx.stroke();
    // 单位圆
    ctx.strokeStyle = '#7c8fa6'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.arc(ox, oy, rpx, 0, Math.PI * 2); ctx.stroke();
    const th = data.angleRad;
    const ex = ox + Math.cos(th) * rpx;
    const ey = oy - Math.sin(th) * rpx;
    // 终边
    ctx.strokeStyle = COL.curve; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(ex, ey); ctx.stroke();
    // 角弧（橙色，按正负逆/顺时针）
    const rArc = rpx * 0.34;
    ctx.strokeStyle = COL.arc; ctx.lineWidth = 2.6;
    ctx.beginPath();
    if (th >= 0) ctx.arc(ox, oy, rArc, 0, -th, true);
    else ctx.arc(ox, oy, rArc, 0, -th, false);
    ctx.stroke();
    // 端点
    ctx.beginPath(); ctx.arc(ex, ey, 5, 0, Math.PI * 2);
    ctx.fillStyle = COL.root; ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
    // 原点与坐标标注
    ctx.beginPath(); ctx.arc(ox, oy, 3, 0, Math.PI * 2); ctx.fillStyle = COL.axis; ctx.fill();
    const deg = th * 180 / Math.PI;
    const tx = ex + (Math.cos(th) >= 0 ? 12 : -12);
    const ty = ey + (Math.sin(th) >= 0 ? -14 : 16);
    const txt = `${fmtTrim(deg, 2)}°`;
    ctx.font = `bold 14px ${PLOT_FONT}`;
    ctx.textAlign = Math.cos(th) >= 0 ? 'left' : 'right';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,0.92)'; ctx.strokeText(txt, tx, ty);
    ctx.fillStyle = COL.arc; ctx.fillText(txt, tx, ty);
    ctx.font = `12px ${PLOT_FONT}`;
    ctx.fillStyle = '#6b7885';
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.fillText('1', ox + rpx, oy + 6);
    ctx.fillText('−1', ox - rpx, oy + 6);
  }

}

function fmtTrim(x, dec = 4) {
  if (!Number.isFinite(x)) return '0';
  let s = (Math.abs(x) < 1e-12 ? 0 : x).toFixed(dec);
  s = s.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
  if (s === '-0') s = '0';
  return s;
}

function fmtTick(v, step) {
  if (Math.abs(v) < step * 1e-7) return '0';
  if (Math.abs(v) >= 1e5 || (Math.abs(v) < 1e-3 && v !== 0)) {
    return v.toExponential(1).replace('e+', 'E').replace('e-', 'E-').replace('e', 'E');
  }
  const decimals = Math.max(0, Math.min(6, Math.ceil(-Math.log10(step)) + 1));
  let s = v.toFixed(decimals);
  s = s.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
  if (s === '-0') s = '0';
  return s;
}
