// 界面交互：小键盘、2D 预览、求解结果、提示卡片、复制、函数图像
import { solveRequest } from './solve.js';
import { renderPreview, renderKeyIcon } from './preview.js';
import { GraphController } from './graph.js';
import { buildKeyDefs, ACTION_TIPS as ACTION_TIPS_IMPORT } from './keys.js';
import { applyToken, isSimpleSelection as isSimpleSel } from './input-ops.js';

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
  lastPointerType: ''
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
      renderKeypad();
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
    if (!cv) return;
    renderPreview(cv, $('formula').value);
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
  if (typeof res.graph === 'object' && res.graph && typeof res.graph.evalY === 'function') {
    btnGraph.classList.add('has-graph');
    btnGraph.textContent = '图表显示';
  } else {
    btnGraph.classList.remove('has-graph');
    btnGraph.textContent = '图表显示';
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
    if (g && typeof g.evalY === 'function') {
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
    infoEl: $('graphInfo')
  });
  $('graphClose').addEventListener('click', () => graphCtl.close());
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
  setFormula: (f, v = 'x') => { $('formula').value = f; $('vars').value = v; updatePreview(); },
  updatePreview,
  buildKeyDefs
};
