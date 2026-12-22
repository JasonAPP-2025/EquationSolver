// 界面交互：小键盘、2D 预览、求解结果、提示卡片、复制、函数图像
import { solveRequest } from './solve.js?v=1.5';
import { renderPreview, renderKeyIcon } from './preview.js?v=1.5';
import { GraphController } from './graph.js?v=1.5';
import { buildKeyDefs, ACTION_TIPS as ACTION_TIPS_IMPORT } from './keys.js?v=1.5';
import { applyToken, isSimpleSelection as isSimpleSel } from './input-ops.js?v=1.5';
import { parseTriInput, triSolveRequest } from './triangle.js?v=1.5';

const $ = (id) => document.getElementById(id);

const KIND_NUM = 'num', KIND_OP = 'op', KIND_VAR = 'var', KIND_FUNC = 'func', KIND_SPECIAL = 'special';

const ACTION_TIPS = ACTION_TIPS_IMPORT;

const state = {
  tabs: buildKeyDefs(),
  activeTab: 0,
  result: null,
  previewRaf: 0,
  tipTimer: 0,
  tipHideTimer: 0,
  longPressFired: false,
  suppressClickUntil: 0,
  lastResultLabel: '',
  lastPointerType: '',
  triHidden: false,
  triHiddenRaw: '',
  triSol: 1,
  triData: null
};

let graphCtl = null;

// ---------------- 初始化 ----------------
document.addEventListener('pointerdown', (e) => { state.lastPointerType = e.pointerType || ''; }, true);
document.addEventListener('DOMContentLoaded', init);

function init() {
  buildTabs();
  renderKeypad();
  bindFormula();
  bindActions();
  bindExamples();
  bindResultButtons();
  initGraph();
  bindTriLive();
  updatePreview();
  registerSW();
  observeResize();
}

function buildTabs() {
  document.querySelectorAll('.tab').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.tab);
      if (idx === state.activeTab) return;
      state.activeTab = idx;
      document.querySelectorAll('.tab').forEach(b => {
        const on = Number(b.dataset.tab) === idx;
        b.classList.toggle('active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      hideTip();
      if (idx !== 5) { state.triHidden = true; state.triHiddenRaw = $('formula').value.trim(); }
      else { state.triHidden = false; state.triHiddenRaw = ''; }
      renderKeypad();
      refreshTriLive();
    });
  });
}

function renderKeypad() {
  const grid = $('keypadGrid');
  grid.innerHTML = '';
  const defs = state.tabs[state.activeTab];
  defs.forEach((def, slot) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `key kind-${def.kind}${def.icon ? ' icon-key' : ''}`;
    btn.dataset.slot = String(slot);
    btn.setAttribute('aria-label', def.tipTitle);
    const span = document.createElement('span');
    span.className = 'key-label';
    span.textContent = def.cap;
    btn.appendChild(span);
    if (def.icon) {
      const cv = document.createElement('canvas');
      cv.className = 'key-canvas';
      cv.setAttribute('aria-hidden', 'true');
      btn.appendChild(cv);
    }
    grid.appendChild(btn);
    bindKeyEvents(btn, def);
  });
  requestAnimationFrame(drawKeyIcons);
}

function drawKeyIcons() {
  document.querySelectorAll('.key.icon-key').forEach(btn => {
    const def = state.tabs[state.activeTab][Number(btn.dataset.slot)];
    const cv = btn.querySelector('canvas');
    if (def && def.icon && cv) {
      const color = def.kind === KIND_FUNC ? '#9c4620' : '#1b5a61';
      renderKeyIcon(cv, def.icon, color);
    }
  });
}

// ---------------- 按键交互（点击插入 + 提示卡片） ----------------
function bindKeyEvents(btn, def) {
  btn.addEventListener('click', (e) => {
    if (Date.now() < state.suppressClickUntil) { e.preventDefault(); return; }
    if (def.slot === undefined && btn.dataset.action) return;
    const slot = Number(btn.dataset.slot);
    if (!Number.isNaN(slot)) {
      insertToken(slot);
      hideTip();
    }
  });
  btn.addEventListener('mouseenter', () => { if (state.lastPointerType !== 'touch') showTip(def.tipTitle, def.tipDesc, btn); });
  btn.addEventListener('mouseleave', () => hideTip());
  btn.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return;
    clearTimeout(state.tipTimer);
    state.longPressFired = false;
    const sx = e.clientX, sy = e.clientY;
    const move = (ev) => {
      if (Math.hypot(ev.clientX - sx, ev.clientY - sy) > 12) cancelLongPress();
    };
    const cancelLongPress = () => {
      clearTimeout(state.tipTimer);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', cancelLongPress);
      window.removeEventListener('pointercancel', cancelLongPress);
    };
    window.addEventListener('pointermove', move, { passive: true });
    window.addEventListener('pointerup', cancelLongPress, { passive: true });
    window.addEventListener('pointercancel', cancelLongPress, { passive: true });
    state.tipTimer = setTimeout(() => {
      state.longPressFired = true;
      state.suppressClickUntil = Date.now() + 500;
      showTip(def.tipTitle, def.tipDesc, btn);
      cancelLongPress();
    }, 420);
  });
}

function bindActions() {
  document.querySelectorAll('[data-action]').forEach(btn => {
    const act = btn.dataset.action;
    const [title, desc] = ACTION_TIPS[act];
    btn.addEventListener('click', () => {
      if (act === 'left') moveCaret(-1);
      else if (act === 'right') moveCaret(1);
      else if (act === 'back') backspace();
      else if (act === 'clear') clearFormula();
      hideTip();
      if (!state.longPressFired) {
        // 仅做插入/光标操作，不自动求解
      }
    });
    btn.addEventListener('mouseenter', () => { if (state.lastPointerType !== 'touch') showTip(title, desc, btn); });
    btn.addEventListener('mouseleave', () => hideTip());
    btn.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') return;
      clearTimeout(state.tipTimer);
      state.longPressFired = false;
      state.tipTimer = setTimeout(() => {
        state.longPressFired = true;
        state.suppressClickUntil = Date.now() + 500;
        showTip(title, desc, btn);
      }, 420);
      const clear = () => {
        clearTimeout(state.tipTimer);
        window.removeEventListener('pointerup', clear);
        window.removeEventListener('pointercancel', clear);
      };
      window.addEventListener('pointerup', clear, { passive: true });
      window.addEventListener('pointercancel', clear, { passive: true });
    });
  });
}

// 若长按动作键后松手，抑制 click 的副作用
document.addEventListener('click', (e) => {
  if (Date.now() < state.suppressClickUntil) {
    const el = e.target.closest('[data-action]');
    if (el) { e.preventDefault(); e.stopPropagation(); }
  }
}, true);

// ---------------- 提示卡片 ----------------
function showTip(title, desc, anchor) {
  const tip = $('tooltip');
  $('tooltipTitle').textContent = title || '';
  $('tooltipDesc').textContent = desc || '';
  tip.classList.remove('hidden');
  tip.setAttribute('aria-hidden', 'false');
  const r = anchor.getBoundingClientRect();
  const tr = tip.getBoundingClientRect();
  const margin = 8;
  let x = r.left + r.width / 2 - tr.width / 2;
  x = Math.max(margin, Math.min(window.innerWidth - tr.width - margin, x));
  let y = r.top - tr.height - 10;
  if (y < margin + 4) y = r.bottom + 10;
  if (y + tr.height > window.innerHeight - margin) y = Math.max(margin, window.innerHeight - tr.height - margin);
  tip.style.left = `${Math.round(x)}px`;
  tip.style.top = `${Math.round(y)}px`;
  clearTimeout(state.tipHideTimer);
}
function hideTip() {
  clearTimeout(state.tipTimer);
  const tip = $('tooltip');
  if (!tip.classList.contains('hidden')) {
    tip.classList.add('hidden');
    tip.setAttribute('aria-hidden', 'true');
  }
}

// ---------------- 公式输入与选区套用 ----------------
function bindFormula() {
  const inp = $('formula');
  inp.addEventListener('input', updatePreview);
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      runSolve();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      clearFormula();
    }
  });
  $('vars').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); runSolve(); }
  });
  $('formula').addEventListener('blur', () => hideTip());
  window.addEventListener('scroll', hideTip, { passive: true });
  window.addEventListener('resize', hideTip);
}

function insertToken(slot) {
  const def = state.tabs[state.activeTab][slot];
  if (!def) return;
  const inp = $('formula');
  const text = inp.value;
  let start = inp.selectionStart;
  let end = inp.selectionEnd;
  if (start === null || start === undefined) start = text.length;
  if (end === null || end === undefined) end = start;
  const res = applyToken(text, start, end, def);
  inp.value = res.text;
  inp.focus({ preventScroll: true });
  try { inp.setSelectionRange(res.caret, res.caret); } catch {}
  updatePreview();
}

function moveCaret(dir) {
  const inp = $('formula');
  let s = inp.selectionStart ?? inp.value.length;
  let e = inp.selectionEnd ?? s;
  if (s !== e) {
    const pos = dir < 0 ? s : e;
    try { inp.setSelectionRange(pos, pos); } catch {}
  } else {
    const pos = Math.max(0, Math.min(inp.value.length, s + dir));
    try { inp.setSelectionRange(pos, pos); } catch {}
  }
  inp.focus({ preventScroll: true });
}

function backspace() {
  const inp = $('formula');
  let s = inp.selectionStart ?? inp.value.length;
  let e = inp.selectionEnd ?? s;
  if (s === e) {
    if (s <= 0) return;
    s -= 1;
  }
  inp.value = inp.value.slice(0, s) + inp.value.slice(e);
  inp.focus({ preventScroll: true });
  try { inp.setSelectionRange(s, s); } catch {}
  updatePreview();
}

function clearFormula() {
  const inp = $('formula');
  inp.value = '';
  inp.focus({ preventScroll: true });
  try { inp.setSelectionRange(0, 0); } catch {}
  updatePreview();
}

// ---------------- 预览 ----------------
function updatePreview() {
  if (state.previewRaf) cancelAnimationFrame(state.previewRaf);
  state.previewRaf = requestAnimationFrame(() => {
    state.previewRaf = 0;
    const cv = $('previewCanvas');
    const rawNow = $('formula').value.trim();
    const triParsed = parseTriInput(rawNow);
    if (cv) {
      if (triParsed) drawTriPreviewText(cv, rawNow, triParsed);
      else renderPreview(cv, rawNow);
    }
    refreshTriLive();
  });
}

function observeResize() {
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => {
      updatePreview();
      drawKeyIcons();
    });
    const pf = document.querySelector('.preview-frame');
    if (pf) ro.observe(pf);
    const grid = $('keypadGrid');
    if (grid) ro.observe(grid);
  }
  window.addEventListener('orientationchange', () => {
    setTimeout(() => { updatePreview(); drawKeyIcons(); if (graphCtl && graphCtl.isOpen()) graphCtl.draw(); }, 180);
  });
}

// ---------------- 示例 ----------------
function bindExamples() {
  document.querySelectorAll('#exampleChips .chip').forEach(chip => {
    chip.addEventListener('click', () => {
      $('formula').value = chip.dataset.formula || '';
      $('vars').value = chip.dataset.vars || 'x';
      updatePreview();
      runSolve();
    });
  });
  $('btnSolve').addEventListener('click', () => runSolve());
}

// ---------------- 求解与结果 ----------------
function renderSummary(el, text) {
  el.textContent = '';
  const parts = String(text).split('；');
  parts.forEach((part, idx) => {
    if (idx > 0) el.appendChild(document.createTextNode('；'));
    const span = document.createElement('span');
    span.className = 'sol-seg';
    span.textContent = part;
    el.appendChild(span);
  });
}

function runSolve() {
  hideTip();
  const formula = $('formula').value;
  const vars = $('vars').value;
  const res = solveRequest(formula, vars);
  state.result = res;
  const card = $('summaryCard');
  const sumEl = $('summary');
  const stateEl = $('summaryState');
  card.classList.remove('is-ok', 'is-error');
  renderSummary(sumEl, res.summary || (res.ok ? '完成' : '无法求解'));
  $('steps').textContent = res.steps || '（无步骤）';
  $('verify').textContent = res.verify || '（无验算内容）';
  let stateTxt = '已求出';
  if (!res.ok) {
    stateTxt = res.kind === 'calc_error' ? '计算错误' : '输入有误';
    card.classList.add('is-error');
  } else {
    card.classList.add('is-ok');
    if (res.kind === 'calc') stateTxt = '计算完成';
    else if (res.kind === 'triangle') stateTxt = '三角形的解';
    else if (res.kind === 'inequality') stateTxt = '解集';
    else if (res.kind === 'identity') stateTxt = '恒等式';
    else if (res.kind === 'no_solution' || res.kind === 'system_none') stateTxt = '无解';
    else if (res.kind === 'param') stateTxt = '符号解';
    else if (res.kind === 'numeric') stateTxt = '数值解';
    else if (res.kind && res.kind.startsWith('system')) stateTxt = res.kind === 'system_nonlinear' ? '数值解' : '方程组的解';
    else if (res.kind === 'equation') stateTxt = '精确解';
  }
  stateEl.textContent = stateTxt;
  const btnGraph = $('btnGraph');
  btnGraph.disabled = false;
  const canGraph = !!(res.graph && (typeof res.graph.evalY === 'function' || res.graph.kind === 'triangle' || res.graph.kind === 'angle' || res.graph.kind === 'inequality'));
  if (canGraph) btnGraph.classList.add('has-graph');
  else btnGraph.classList.remove('has-graph');
  btnGraph.textContent = '图表显示';
  if (res.kind === 'triangle' || res.kind === 'triangle_error') {
    state.triHidden = false;
    state.triHiddenRaw = '';
    state.triSol = 1;
    refreshTriLive();
  }
  // 移动端把结果滚入视野
  if (window.matchMedia('(max-width: 1040px)').matches) {
    setTimeout(() => {
      document.querySelector('.result-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  }
}

function bindResultButtons() {
  $('btnCopySteps').addEventListener('click', () => copyText($('steps').textContent, '已复制解题步骤'));
  $('btnCopyVerify').addEventListener('click', () => copyText($('verify').textContent, '已复制验算过程'));
  $('btnGraph').addEventListener('click', () => {
    hideTip();
    const res = state.result;
    if (!res) { showToast('请先输入方程并求解'); return; }
    const g = res.graph;
    if (g && (typeof g.evalY === 'function' || g.kind === 'triangle' || g.kind === 'angle' || g.kind === 'inequality')) {
      graphCtl.open(g);
    } else {
      let reason = '当前内容暂不支持函数图像：仅支持单变量方程、可代入常数的方程、单变量不等式与算术表达式。';
      if (!res.ok) reason = '输入有误，无法绘制函数图像；请先修正输入的公式。';
      else if (res.kind === 'inequality') reason = '该不等式不含未知数（或解集为空），没有可绘制的单变量函数图像。';
      else if (res.kind && res.kind.startsWith('system')) {
        reason = '当前为方程组（多方程 / 多变量），无法绘制单变量函数图像。';
        if (res.meta && res.meta.multiLetter && res.meta.multiLetter.length) {
          reason += `检测到多字母变量 ${res.meta.multiLetter.join('、')}；若要表示相乘请写 *，平方请写 ^2。`;
        }
      }
      else if (res.kind === 'param') reason = '当前为含参数的符号解，暂不支持函数图像；可先给参数赋值。';
      else if (res.kind === 'identity' || res.kind === 'no_solution') reason = '该方程整理后不含未知数或为恒等式，无法绘制单变量函数图像。';
      showToast(reason, 3600);
      // 同时在结果摘要下方提示
      $('graphInfo').textContent = reason;
    }
  });
}

async function copyText(text, okMsg) {
  if (!text) { showToast('没有可复制的内容'); return; }
  let ok = false;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      ok = true;
    }
  } catch {}
  if (!ok) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      ok = document.execCommand('copy');
      document.body.removeChild(ta);
    } catch { ok = false; }
  }
  showToast(ok ? okMsg : '复制失败，请长按文本手动选择复制');
}

let toastTimer = 0;
function showToast(msg, ms = 2000) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), ms);
}

// ---------------- 函数图像 ----------------
function initGraph() {
  const modal = $('graphModal');
  graphCtl = new GraphController({
    modal,
    canvas: $('graphCanvas'),
    statusEl: $('graphStatus'),
    infoEl: $('graphInfo'),
    unitBtn: $('graphUnit'),
    gridBtn: $('graphGrid'),
    rootsBtn: $('graphRoots')
  });
  $('graphClose').addEventListener('click', () => graphCtl.close());
  $('graphUnit').addEventListener('click', () => graphCtl.toggleCircle());
  modal.addEventListener('click', (e) => { if (e.target === modal) graphCtl.close(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && graphCtl && graphCtl.isOpen()) graphCtl.close();
  });
  $('graphZoomIn').addEventListener('click', () => graphCtl.zoom(1.3));
  $('graphZoomOut').addEventListener('click', () => graphCtl.zoom(1 / 1.3));
  $('graphReset').addEventListener('click', () => graphCtl.reset());
  $('graphGrid').addEventListener('click', (e) => {
    graphCtl.showGrid = !graphCtl.showGrid;
    e.currentTarget.setAttribute('aria-pressed', graphCtl.showGrid ? 'true' : 'false');
    graphCtl.draw();
  });
  $('graphRoots').addEventListener('click', (e) => {
    graphCtl.showRoots = !graphCtl.showRoots;
    e.currentTarget.setAttribute('aria-pressed', graphCtl.showRoots ? 'true' : 'false');
    graphCtl.draw();
  });
}

// ---------------- PWA ----------------
function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  const proto = location.protocol;
  const local = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if (proto !== 'https:' && !local) return; // 局域网 http 下浏览器不允许注册 SW
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

// 暴露调试/自检入口（隐藏测试用，不影响界面）
window.__eqApp = {
  insertToken,
  runSolve,
  getResult: () => state.result,
  getTri: () => state.triData,
  setTab: (idx) => {
    document.querySelectorAll('.tab').forEach(b => {
      const on = Number(b.dataset.tab) === idx;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    state.activeTab = idx;
    renderKeypad();
    refreshTriLive();
  },
  setFormula: (f, v = 'x') => { $('formula').value = f; $('vars').value = v; updatePreview(); },
  updatePreview,
  buildKeyDefs
};

// ---------------- 三角形实时图（覆盖小键盘区） ----------------
function bindTriLive() {
  $('triCanvasWrap').addEventListener('click', () => {
    if (!state.triData) return;
    state.triHidden = true;
    state.triHiddenRaw = $('formula').value.trim();
    refreshTriLive();
  });
  document.querySelectorAll('#triSolTabs .tri-sol-tab').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      state.triSol = Number(btn.dataset.sol) === 2 ? 2 : 1;
      refreshTriLive();
    });
  });
}

function hideTriPanel() {
  const box = $('triLive');
  if (!box) return;
  box.classList.add('hidden');
  $('keypadGrid').classList.remove('hidden');
  document.querySelector('.actions-row').classList.remove('hidden');
  const wrap = document.querySelector('.keypad-box');
  if (wrap) wrap.classList.remove('tri-mode');
}

function refreshTriLive() {
  const box = $('triLive');
  if (!box) return;
  const raw = $('formula').value.trim();
  const parsed = parseTriInput(raw);
  if (parsed && state.triHidden && state.triHiddenRaw !== raw) {
    state.triHidden = false;
    state.triHiddenRaw = '';
  }
  if (!parsed || state.triHidden) {
    state.triData = null;
    hideTriPanel();
    return;
  }
  const res = triSolveRequest(raw, parsed);
  state.triData = res;
  if (res.ok && res.solutions.length >= 2) state.triSol = Math.min(2, Math.max(1, state.triSol));
  else state.triSol = 1;
  fillTriPanel(res, parsed);
  $('keypadGrid').classList.add('hidden');
  document.querySelector('.actions-row').classList.add('hidden');
  box.classList.remove('hidden');
  requestAnimationFrame(drawTriLiveCanvas);
}

function fillTriPanel(res, parsed) {
  const tri = res.meta && res.meta.tri ? res.meta.tri : { mask: parsed.mask, vals: parsed.vals };
  const mask = tri.mask || 0;
  const vals = tri.vals || {};
  const sols = res.solutions || [];
  const useSol = sols.length ? sols[Math.min(state.triSol, sols.length) - 1] : null;
  const d = useSol || {};
  const fmt = (v, dec = 4) => {
    if (v === undefined || v === null || !Number.isFinite(v)) return '—';
    let s = (Math.abs(v) < 1e-12 ? 0 : v).toFixed(dec);
    s = s.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
    return s;
  };
  const rows = [
    ['边长(a)', useSol ? fmt(d.a) : '—', !!(mask & 1)],
    ['边长(b)', useSol ? fmt(d.b) : '—', !!(mask & 2)],
    ['边长(c)', useSol ? fmt(d.c) : '—', !!(mask & 4)],
    ['角度(α)', useSol ? fmt(d.al, 2) + '°' : '—', !!(mask & 8)],
    ['角度(β)', useSol ? fmt(d.be, 2) + '°' : '—', !!(mask & 16)],
    ['角度(γ)', useSol ? fmt(d.ga, 2) + '°' : '—', !!(mask & 32)],
    ['面积(S)', useSol ? fmt(d.ar, 2) : '—', false],
    ['周长(P)', useSol ? fmt(d.pr, 2) : '—', false],
    ['外接圆(R)', useSol ? fmt(d.Rc, 2) : '—', false],
    ['内切圆(r)', useSol ? fmt(d.ri, 2) : '—', false]
  ];
  const host = $('triFields');
  host.innerHTML = '';
  for (const [label, val, known] of rows) {
    const div = document.createElement('div');
    div.className = 'tri-field';
    const lb = document.createElement('span');
    lb.className = 'tf-label';
    lb.textContent = label;
    const bx = document.createElement('span');
    bx.className = 'tf-box ' + (known ? 'known' : 'calc');
    bx.textContent = val;
    div.appendChild(lb); div.appendChild(bx);
    host.appendChild(div);
  }
  const tabs = $('triSolTabs');
  if (sols.length === 2) {
    tabs.classList.remove('hidden');
    tabs.querySelectorAll('.tri-sol-tab').forEach(btn => {
      btn.classList.toggle('active', Number(btn.dataset.sol) === state.triSol);
    });
  } else {
    tabs.classList.add('hidden');
  }
}

function drawTriLiveCanvas() {
  const cv = $('triCanvas');
  if (!cv || !state.triData) return;
  const res = state.triData;
  const rect = cv.getBoundingClientRect();
  const cssW = Math.max(200, Math.round(rect.width || 420));
  const cssH = Math.max(200, Math.round(rect.height || 380));
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  if (cv.width !== Math.round(cssW * dpr) || cv.height !== Math.round(cssH * dpr)) {
    cv.width = Math.round(cssW * dpr);
    cv.height = Math.round(cssH * dpr);
  }
  const ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);
  const FONT = '-apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
  if (!res.ok || !res.solutions || !res.solutions.length) {
    ctx.fillStyle = '#b4532a';
    ctx.font = `bold 15px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const msg = (res.summary || '无法求解').replace(/^无法求解：/, '');
    const parts = [];
    let line = '';
    for (const ch of msg) {
      line += ch;
      if (line.length >= 18) { parts.push(line); line = ''; }
    }
    if (line) parts.push(line);
    parts.forEach((ln, i) => ctx.fillText(ln, cssW / 2, cssH / 2 + (i - (parts.length - 1) / 2) * 24));
    return;
  }
  const sols = res.solutions;
  const two = sols.length === 2;
  const top = two ? 34 : 14;
  const padX = 44, padB = 40;
  let xmin = Infinity, xmax = -Infinity, ymax = 0;
  for (const t of sols) {
    const cx = t.b * Math.cos(t.al * Math.PI / 180);
    const cy = t.b * Math.sin(t.al * Math.PI / 180);
    xmin = Math.min(xmin, 0, t.c, cx);
    xmax = Math.max(xmax, 0, t.c, cx);
    ymax = Math.max(ymax, cy);
  }
  const spanX = Math.max(1e-9, xmax - xmin), spanY = Math.max(1e-9, ymax);
  const availW = cssW - padX * 2;
  const availH = cssH - top - padB;
  const sc = Math.min(availW / spanX, availH / spanY) * 0.94;
  const ox = padX + (availW - spanX * sc) / 2 - xmin * sc;
  const oy = top + padB + (availH - spanY * sc) / 2 + ymax * sc;
  const X = (x) => ox + x * sc;
  const Y = (y) => oy - y * sc;
  const halo = (txt, x, y, color, font, align = 'center') => {
    ctx.font = font; ctx.textAlign = align; ctx.textBaseline = 'middle';
    ctx.lineWidth = 3.2; ctx.strokeStyle = 'rgba(255,255,255,0.92)'; ctx.strokeText(txt, x, y);
    ctx.fillStyle = color; ctx.fillText(txt, x, y);
  };
  const drawShape = (t, dashed) => {
    const a = [X(0), Y(0)], b = [X(t.c), Y(0)];
    const c = [X(t.b * Math.cos(t.al * Math.PI / 180)), Y(t.b * Math.sin(t.al * Math.PI / 180))];
    if (!dashed) {
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(c[0], c[1]); ctx.closePath();
      ctx.fillStyle = '#e8f7fb'; ctx.fill();
    }
    ctx.save();
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.strokeStyle = dashed ? '#9aa7b1' : '#1f4f8f';
    ctx.lineWidth = dashed ? 2 : 2.6;
    if (dashed) ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(c[0], c[1]); ctx.lineTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
    if (!dashed) ctx.lineTo(c[0], c[1]);
    ctx.stroke();
    ctx.restore();
    if (dashed) {
      ctx.strokeStyle = '#9aa7b1'; ctx.lineWidth = 2; ctx.setLineDash([8, 6]);
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      ctx.setLineDash([]);
    }
    const dot = (p, col) => {
      ctx.beginPath(); ctx.arc(p[0], p[1], 4, 0, Math.PI * 2);
      ctx.fillStyle = col; ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.4; ctx.stroke();
    };
    dot(a, '#1f4f8f'); dot(b, dashed ? '#9aa7b1' : '#1f4f8f'); dot(c, '#1f4f8f');
    if (dashed) { halo('B₂', b[0] - 4, b[1] + 15, '#8a97a3', `bold 12px ${FONT}`); return; }
    halo('A', a[0] - 14, a[1] + 15, '#1f4f8f', `bold 15px ${FONT}`);
    halo('B', b[0] + 14, b[1] + 15, '#1f4f8f', `bold 15px ${FONT}`);
    halo('C', c[0], c[1] - 16, '#1f4f8f', `bold 15px ${FONT}`);
    const gx = (a[0] + b[0] + c[0]) / 3, gy = (a[1] + b[1] + c[1]) / 3;
    const edgeLabel = (p, q, txt) => {
      const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
      let nx = mx - gx, ny = my - gy;
      const nl = Math.hypot(nx, ny) || 1;
      nx /= nl; ny /= nl;
      halo(txt, mx + nx * 20, my + ny * 20, '#1f4f8f', `bold 13px ${FONT}`);
    };
    edgeLabel(a, b, `c = ${fmtNumLocal(t.c, 4)}`);
    edgeLabel(a, c, `b = ${fmtNumLocal(t.b, 4)}`);
    edgeLabel(b, c, `a = ${fmtNumLocal(t.a, 4)}`);
    const angInfo = [
      { v: a, p: b, q: c, deg: t.al, nm: 'α' },
      { v: b, p: c, q: a, deg: t.be, nm: 'β' },
      { v: c, p: a, q: b, deg: t.ga, nm: 'γ' }
    ];
    for (const it of angInfo) {
      const v1x = it.p[0] - it.v[0], v1y = it.p[1] - it.v[1];
      const v2x = it.q[0] - it.v[0], v2y = it.q[1] - it.v[1];
      const l1 = Math.hypot(v1x, v1y) || 1, l2 = Math.hypot(v2x, v2y) || 1;
      const u1x = v1x / l1, u1y = v1y / l1, u2x = v2x / l2, u2y = v2y / l2;
      const minLeg = Math.min(l1, l2);
      const bxv = u1x + u2x, byv = u1y + u2y, bl = Math.hypot(bxv, byv) || 1;
      let dist;
      if (Math.abs(it.deg - 90) < 0.6) {
        const sq = Math.max(7, Math.min(16, minLeg * 0.11));
        const p1 = [it.v[0] + u1x * sq, it.v[1] + u1y * sq];
        const p2 = [it.v[0] + u2x * sq, it.v[1] + u2y * sq];
        const mid = [it.v[0] + (u1x + u2x) * sq, it.v[1] + (u1y + u2y) * sq];
        ctx.strokeStyle = '#eb6325'; ctx.lineWidth = 2.6; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(p1[0], p1[1]); ctx.lineTo(mid[0], mid[1]); ctx.lineTo(p2[0], p2[1]); ctx.stroke();
        dist = sq * 2.7;
      } else {
        const r = Math.max(9, Math.min(26, minLeg * 0.22));
        const a1 = Math.atan2(u1y, u1x), a2 = Math.atan2(u2y, u2x);
        let d = a2 - a1;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        ctx.strokeStyle = '#eb6325'; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.arc(it.v[0], it.v[1], r, a1, a1 + d, d < 0); ctx.stroke();
        dist = r + 15;
      }
      halo(`${it.nm} = ${fmtNumLocal(it.deg, 2)}°`, it.v[0] + (bxv / bl) * dist, it.v[1] + (byv / bl) * dist, '#eb6325', `bold 12.5px ${FONT}`);
    }
    halo(`S = ${fmtNumLocal(t.ar, 4)}`, gx, gy, '#1f4f8f', `bold 13px ${FONT}`);
  };
  if (two) {
    ctx.fillStyle = '#1f4f8f'; ctx.font = `bold 12.5px ${FONT}`;
    ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.fillText('两解（SSA）：实线 = 解①，灰虚线 = 解②', 10, 6);
    drawShape(sols[1], true);
  }
  drawShape(sols[0], false);
}

function fmtNumLocal(x, dec = 4) {
  if (!Number.isFinite(x)) return '0';
  let s = (Math.abs(x) < 1e-12 ? 0 : x).toFixed(dec);
  s = s.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
  return s === '-0' ? '0' : s;
}
function drawTriPreviewText(cv, raw, parsed) {
  const rect = cv.getBoundingClientRect();
  let cssW = Math.round(rect.width || cv.clientWidth || 300);
  let cssH = Math.round(rect.height || cv.clientHeight || 70);
  if (cssW < 1) cssW = 300;
  if (cssH < 1) cssH = 70;
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  if (cv.width !== Math.round(cssW * dpr) || cv.height !== Math.round(cssH * dpr)) {
    cv.width = Math.round(cssW * dpr); cv.height = Math.round(cssH * dpr);
  }
  const ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);
  const res = triSolveRequest(raw, parsed);
  let text;
  let color = '#5a4a3a';
  if (res.ok) {
    const first = (res.steps || '').split('\n')[0].replace('【已知】', '');
    text = '△ ' + first;
  } else {
    text = '△ ' + (res.summary || '无法求解').replace(/^无法求解：/, '无法求解：');
    color = '#b4532a';
  }
  let fs = 15;
  ctx.font = `600 ${fs}px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif`;
  while (fs > 10 && ctx.measureText(text).width > cssW - 24) {
    fs -= 1;
    ctx.font = `600 ${fs}px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif`;
  }
  let tw = ctx.measureText(text).width;
  if (tw > cssW - 16) {
    // 仍超宽则截断并加省略号
    while (text.length > 4 && tw > cssW - 20) {
      text = text.slice(0, -2) + '…';
      tw = ctx.measureText(text).width;
    }
  }
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, cssW / 2, cssH / 2);
}
