// 界面交互：小键盘、2D 预览、求解结果、提示卡片、复制、函数图像
import { solveRequest } from './solve.js?v=1.11';
import { renderPreview, renderKeyIcon } from './preview.js?v=1.11';
import { GraphController } from './graph.js?v=1.11';
import { buildKeyDefs, ACTION_TIPS as ACTION_TIPS_IMPORT } from './keys.js?v=1.11';
import { applyToken, isSimpleSelection as isSimpleSel } from './input-ops.js?v=1.11';
import { parseTriInput, triSolveRequest } from './triangle.js?v=1.11';
import {
  unitCatCount, unitCatName, unitCatRgb, unitCatNum, unitLabel, unitDefaultState, unitShoeCat,
  unitConvert, unitFmt, unitParseVal, unitSummary, unitStepsText, unitVerifyText, drawUnitIcon, UNIT_CATS
} from './units.js?v=1.11';
import {
  shoeFootFrom, shoeOutValid, shoeOutText, shoeFormulaText,
  shoeSummary, shoeStepsText, shoeVerifyText
} from './shoe.js?v=1.11';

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
  formulaCaret: 0,
  triHidden: false,
  triHiddenRaw: '',
  triSol: 1,
  triData: null,
  // 单位换算（第 7 页签）
  unit: { on: false, inited: false, cat: 0, inIdx: 0, resIdx: 0, valStr: '1', cols: 1, rows: 1, visRows: 1 }
};

let graphCtl = null;
let updaterApi = null;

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
  bindUnitLive();
  updatePreview();
  initUpdate();
  observeResize();
}

function buildTabs() {
  document.querySelectorAll('.tab').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.tab);
      if (idx === state.activeTab) return;
      setActiveTab(idx);
    });
  });
}

// 切换页签：三角形实时图(5) 与单位换算(6) 互斥，各自覆盖小键盘区
function setActiveTab(idx) {
  const prev = state.activeTab;
  state.activeTab = idx;
  document.querySelectorAll('.tab').forEach(b => {
    const on = Number(b.dataset.tab) === idx;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  hideTip();
  if (idx === 5) { state.triHidden = false; state.triHiddenRaw = ''; }
  else if (prev === 5) { state.triHidden = true; state.triHiddenRaw = $('formula').value.trim(); }
  if (idx === 6) showUnitPanel();
  else if (state.unit.on) hideUnitPanel();
  renderKeypad();
  refreshTriLive();
  updatePreview();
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
// iPad 上聚焦 text input 会弹出系统虚拟键盘；小键盘操作时用 inputmode="none" 聚焦，
// 保留光标与选区但不弹键盘；只有用户直接点输入框（pointerdown）才切回 text 唤起键盘。
function focusFormulaForPad(inp) {
  if (document.activeElement === inp && inp.getAttribute('inputmode') === 'none') return;
  if (document.activeElement === inp) inp.blur();
  inp.setAttribute('inputmode', 'none');
  inp.focus({ preventScroll: true });
}
function formulaSelection(inp) {
  const len = inp.value.length;
  if (document.activeElement === inp) {
    let s = inp.selectionStart;
    let e = inp.selectionEnd;
    if (s === null || s === undefined) s = state.formulaCaret;
    if (e === null || e === undefined) e = s;
    s = Math.max(0, Math.min(len, s));
    e = Math.max(s, Math.min(len, e));
    return [s, e];
  }
  const pos = Math.max(0, Math.min(len, state.formulaCaret));
  return [pos, pos];
}
function setFormulaCaret(inp, start, end) {
  state.formulaCaret = start;
  try { inp.setSelectionRange(start, end === undefined ? start : end); } catch {}
}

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
  const syncCaret = () => {
    if (document.activeElement === inp) {
      const s = inp.selectionStart;
      if (s !== null && s !== undefined) state.formulaCaret = s;
    }
  };
  ['input', 'click', 'keyup', 'select', 'focus', 'touchend'].forEach((ev) => {
    inp.addEventListener(ev, syncCaret, { passive: true });
  });
  // 只有用户直接点输入框时才唤起系统键盘（同步 focus，保留用户手势）
  inp.addEventListener('pointerdown', () => {
    if (inp.getAttribute('inputmode') === 'none') {
      inp.setAttribute('inputmode', 'text');
      if (document.activeElement === inp) {
        inp.blur();
        inp.focus({ preventScroll: true });
      }
    }
  });
  inp.addEventListener('blur', () => hideTip());
  window.addEventListener('scroll', hideTip, { passive: true });
  window.addEventListener('resize', hideTip);
}

function insertToken(slot) {
  const def = state.tabs[state.activeTab][slot];
  if (!def) return;
  const inp = $('formula');
  const text = inp.value;
  const [start, end] = formulaSelection(inp);
  const res = applyToken(text, start, end, def);
  inp.value = res.text;
  focusFormulaForPad(inp);
  setFormulaCaret(inp, res.caret);
  updatePreview();
}

function moveCaret(dir) {
  const inp = $('formula');
  const [s, e] = formulaSelection(inp);
  let pos;
  if (s !== e) pos = dir < 0 ? s : e;
  else pos = Math.max(0, Math.min(inp.value.length, s + dir));
  focusFormulaForPad(inp);
  setFormulaCaret(inp, pos);
}

function backspace() {
  const inp = $('formula');
  const [s0, e0] = formulaSelection(inp);
  let s = s0;
  let e = e0;
  if (s === e) {
    if (s <= 0) return;
    s -= 1;
  }
  inp.value = inp.value.slice(0, s) + inp.value.slice(e);
  focusFormulaForPad(inp);
  setFormulaCaret(inp, s);
  updatePreview();
}

function clearFormula() {
  const inp = $('formula');
  inp.value = '';
  focusFormulaForPad(inp);
  setFormulaCaret(inp, 0);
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
      if (state.unit.on) drawUnitPreviewText(cv);
      else if (triParsed) drawTriPreviewText(cv, rawNow, triParsed);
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
      if (state.unit.on) renderUnitPanel();
    });
    const pf = document.querySelector('.preview-frame');
    if (pf) ro.observe(pf);
    const grid = $('keypadGrid');
    if (grid) ro.observe(grid);
  }
  window.addEventListener('orientationchange', () => {
    setTimeout(() => {
      updatePreview(); drawKeyIcons();
      if (state.unit.on) renderUnitPanel();
      if (graphCtl && graphCtl.isOpen()) graphCtl.draw();
    }, 180);
  });
}

// ---------------- 示例 ----------------
function bindExamples() {
  document.querySelectorAll('#exampleChips .chip').forEach(chip => {
    chip.addEventListener('click', () => {
      if (state.activeTab === 6) setActiveTab(0);
      const fInp = $('formula');
      fInp.value = chip.dataset.formula || '';
      state.formulaCaret = fInp.value.length;
      if (document.activeElement === fInp) {
        try { fInp.setSelectionRange(state.formulaCaret, state.formulaCaret); } catch {}
      }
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
  const res = state.unit.on ? unitSolve() : solveRequest($('formula').value, $('vars').value);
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
    else if (res.kind === 'unit') stateTxt = '换算完成';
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
  btnGraph.disabled = (res.kind === 'unit_error');
  const canGraph = !!(res.graph && (typeof res.graph.evalY === 'function' || res.graph.kind === 'triangle' || res.graph.kind === 'angle' || res.graph.kind === 'inequality' || res.graph.kind === 'unit'));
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
    if (g && (typeof g.evalY === 'function' || g.kind === 'triangle' || g.kind === 'angle' || g.kind === 'inequality' || g.kind === 'unit')) {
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

// ---------------- PWA：仅回到前台时检查更新，发现新版本弹横幅，点击才刷新 ----------------
function initUpdate() {
  const banner = $('updateBanner');
  updaterApi = {
    state: () => ({ banner: !!(banner && !banner.hidden), waiting: false, hasController: false })
  };
  if (!('serviceWorker' in navigator)) return;
  const proto = location.protocol;
  const local = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if (proto !== 'https:' && !local) return; // 局域网 http 下浏览器不允许注册 SW
  if (!banner) return;
  const btnUpdate = banner.querySelector('.ub-action');
  const btnClose = banner.querySelector('.ub-close');
  let reg = null;
  let reloading = false;
  const show = () => { banner.hidden = false; };
  const hide = () => { banner.hidden = true; };
  const watchWorker = (worker) => {
    if (!worker) return;
    const onState = () => {
      if (worker.state === 'installed' && navigator.serviceWorker.controller) show();
    };
    onState();
    worker.addEventListener('statechange', onState);
  };
  const bindRegistration = (r) => {
    reg = r;
    if (r.waiting) show();
    if (r.installing) watchWorker(r.installing);
    r.addEventListener('updatefound', () => watchWorker(r.installing));
  };
  const checkForUpdate = () => {
    if (!navigator.onLine || !reg) return;
    reg.update().then(() => { if (reg.waiting) show(); }).catch(() => {});
  };
  const applyUpdate = () => {
    if (reloading) return;
    const worker = reg && (reg.waiting || reg.installing);
    if (!worker) { reloading = true; location.reload(); return; }
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloading) return;
      reloading = true;
      location.reload();
    }, { once: true });
    const skip = () => worker.postMessage({ type: 'SKIP_WAITING' });
    if (worker.state === 'installed') skip();
    else {
      const onState = () => {
        if (worker.state === 'installed') { worker.removeEventListener('statechange', onState); skip(); }
      };
      worker.addEventListener('statechange', onState);
    }
  };
  btnUpdate.addEventListener('click', applyUpdate);
  btnClose.addEventListener('click', hide);
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' })
      .then(bindRegistration)
      .catch(() => {});
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkForUpdate();
  });
  updaterApi.state = () => ({
    banner: !banner.hidden,
    waiting: !!(reg && reg.waiting),
    hasController: !!navigator.serviceWorker.controller
  });
}

// 暴露调试/自检入口（隐藏测试用，不影响界面）
window.__eqApp = {
  insertToken,
  runSolve,
  getResult: () => state.result,
  getTri: () => state.triData,
  getUnit: () => ({
    on: state.unit.on, cat: state.unit.cat, inIdx: state.unit.inIdx, resIdx: state.unit.resIdx,
    valStr: state.unit.valStr, cols: state.unit.cols, rows: state.unit.rows, visRows: state.unit.visRows
  }),
  setUnitCat: (c) => { unitApplyCat(c); },
  setUnitIn: (i) => { state.unit.inIdx = i; renderUnitPanel(); refreshUnitResult(); updatePreview(); },
  setUnitRes: (i) => { state.unit.resIdx = i; renderUnitPanel(); refreshUnitResult(); updatePreview(); },
  setUnitVal: (s) => { $('unitVal').value = s; state.unit.valStr = s; renderUnitPanel(); updatePreview(); },
  setTab: (idx) => setActiveTab(idx),
  setFormula: (f, v = 'x') => { $('formula').value = f; $('vars').value = v; updatePreview(); },
  updatePreview,
  buildKeyDefs,
  getGraphView: () => (graphCtl && graphCtl.view ? { ...graphCtl.view } : null),
  updater: () => updaterApi && updaterApi.state()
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
  if (state.unit.on) {
    // 单位换算模式下三角形实时图必须保持收起（不能用 hideTriPanel，它会恢复小键盘）
    state.triData = null;
    const tb = $('triLive');
    if (tb) tb.classList.add('hidden');
    const kb = document.querySelector('.keypad-box');
    if (kb) kb.classList.remove('tri-mode');
    return;
  }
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
  drawPreviewLine(cv, text, color);
}

// 单位换算模式的预览行：单位换算 · 类别 · 1024 MiB(兆二进制字节) = 1.073741824 GB(吉字节)
function drawUnitPreviewText(cv) {
  const u = state.unit;
  const parsed = unitParseVal(u.valStr);
  const isShoe = u.cat === unitShoeCat();
  let text, color = '#236c73';
  if (isShoe) {
    const F = parsed.ok ? shoeFootFrom(u.inIdx, parsed.value) : -1;
    if (!parsed.ok) {
      text = '单位换算 · 鞋码换算 · 请输入有效数值'; color = '#b4532a';
    } else if (F < 0) {
      text = '单位换算 · 鞋码换算 · 该值不在换算范围（脚长 85-350 mm；童款 0-13.5）'; color = '#b4532a';
    } else if (!shoeOutValid(u.resIdx, F)) {
      text = '单位换算 · 鞋码换算 · 当前结果单位在该脚长下无对应尺码'; color = '#b4532a';
    } else {
      text = '单位换算 · 鞋码换算 · ' + shoeSummary(u.inIdx, u.resIdx, parsed.value);
    }
  } else if (parsed.ok) {
    text = '单位换算 · ' + unitCatName(u.cat) + ' · ' + unitSummary(u.cat, u.inIdx, u.resIdx, parsed.value);
  } else {
    text = '单位换算 · ' + unitCatName(u.cat) + ' · 请输入有效数值';
    color = '#b4532a';
  }
  drawPreviewLine(cv, text, color);
}

// 预览画布单行文字：自动降字号，仍超宽则截断加省略号
function drawPreviewLine(cv, text, color) {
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
  let fs = 15;
  ctx.font = `600 ${fs}px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif`;
  while (fs > 10 && ctx.measureText(text).width > cssW - 24) {
    fs -= 1;
    ctx.font = `600 ${fs}px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif`;
  }
  let tw = ctx.measureText(text).width;
  if (tw > cssW - 16) {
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

// ---------------- 单位换算（第 7 页签，覆盖小键盘区） ----------------
const UNIT_GRID_MAX_ROWS = 11;   // 网格最多可见 11 行，超出垂直滚动（与 VB6 一致）

function showUnitPanel() {
  const box = $('unitLive');
  if (!box) return;
  hideTriPanel();   // 三角形面板若在显示，先恢复小键盘，随后再隐藏
  if (!state.unit.on) {
    state.unit.on = true;
    if (!state.unit.inited) {
      state.unit.inited = true;
      unitApplyCat(0);   // 首次进入：长度，1 km -> m
    }
  }
  box.classList.remove('hidden');
  $('keypadGrid').classList.add('hidden');
  document.querySelector('.actions-row').classList.add('hidden');
  renderUnitPanel();
}

function hideUnitPanel() {
  const box = $('unitLive');
  if (!box) return;
  state.unit.on = false;
  box.classList.add('hidden');
  $('keypadGrid').classList.remove('hidden');
  document.querySelector('.actions-row').classList.remove('hidden');
}

// 应用类别：输入/结果单位与输入值取该类别默认（数据存储默认 1024 MiB -> GB）
function unitApplyCat(cat) {
  const total = unitCatCount();
  const c = ((Number(cat) | 0) % total + total) % total;
  const d = unitDefaultState(c);
  state.unit.cat = c;
  state.unit.inIdx = d.inIdx;
  state.unit.resIdx = d.resIdx;
  state.unit.valStr = d.valStr;
  $('unitVal').value = d.valStr;
  renderUnitPanel();
  refreshUnitResult();
  updatePreview();
}

// 若当前已显示单位换算结果，改单位/数值后同步刷新步骤与验算
function refreshUnitResult() {
  if (state.result && (state.result.kind === 'unit' || state.result.kind === 'unit_error')) {
    runSolve();
  }
  updatePreview();
}

// 单位换算求解：摘要 + 全单位步骤 + 互逆验算 + 图表 kind='unit'
function unitSolve() {
  const u = state.unit;
  const parsed = unitParseVal(u.valStr);
  const catName = unitCatName(u.cat);
  if (!parsed.ok) {
    return {
      ok: false, kind: 'unit_error',
      summary: '请输入有效的数值（可含小数点、负号或 e 记法）',
      steps: '【单位换算】\n  类别：' + catName + '\n  输入：' + (String(u.valStr || '').trim() || '（空）') + '\n\n请输入有效的数值后再求解，例如 1024、0.5、-40、1e6。',
      verify: '（等待有效数值）',
      graph: null
    };
  }
  if (u.cat === unitShoeCat()) {
    const F = shoeFootFrom(u.inIdx, parsed.value);
    if (F < 0) {
      return {
        ok: false, kind: 'unit_error',
        summary: '该值不在鞋码换算范围内（脚长 85-350 mm；童款 0-13.5）',
        steps: shoeStepsText(u.inIdx, u.resIdx, parsed.value),
        verify: '（等待有效数值）',
        graph: null
      };
    }
    if (!shoeOutValid(u.resIdx, F)) {
      return {
        ok: false, kind: 'unit_error',
        summary: '当前结果单位在该脚长下无对应尺码，请点右侧有数值的行',
        steps: shoeStepsText(u.inIdx, u.resIdx, parsed.value),
        verify: '（等待有效数值）',
        graph: null
      };
    }
    return {
      ok: true, kind: 'unit',
      summary: shoeSummary(u.inIdx, u.resIdx, parsed.value),
      steps: shoeStepsText(u.inIdx, u.resIdx, parsed.value),
      verify: shoeVerifyText(u.inIdx, u.resIdx, parsed.value),
      graph: { kind: 'unit', unit: { cat: u.cat, inIdx: u.inIdx, resIdx: u.resIdx, value: parsed.value } }
    };
  }
  return {
    ok: true, kind: 'unit',
    summary: unitSummary(u.cat, u.inIdx, u.resIdx, parsed.value),
    steps: unitStepsText(u.cat, u.inIdx, u.resIdx, parsed.value),
    verify: unitVerifyText(u.cat, u.inIdx, u.resIdx, parsed.value),
    graph: { kind: 'unit', unit: { cat: u.cat, inIdx: u.inIdx, resIdx: u.resIdx, value: parsed.value } }
  };
}

function bindUnitLive() {
  const box = $('unitLive');
  if (!box) return;
  const val = $('unitVal');
  val.addEventListener('input', () => {
    state.unit.valStr = val.value;
    renderUnitPanel();
    updatePreview();
  });
  val.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); runSolve(); }
  });
  $('unitSwap').addEventListener('click', () => {
    const u = state.unit;
    if (u.cat === unitShoeCat()) return;   // 鞋码换算输入固定为脚长，不支持交换
    const t = u.inIdx; u.inIdx = u.resIdx; u.resIdx = t;
    renderUnitPanel();
    refreshUnitResult();
  });
  $('unitPrev').addEventListener('click', () => scrollUnitChips(-1));
  $('unitNext').addEventListener('click', () => scrollUnitChips(1));
}

function scrollUnitChips(dir) {
  const el = $('unitChips');
  if (!el) return;
  const step = Math.max(140, el.clientWidth * 0.8);
  el.scrollBy({ left: dir * step, behavior: 'smooth' });
}

function buildUnitChips() {
  const host = $('unitChips');
  if (host.dataset.built === '1') return;
  host.innerHTML = '';
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  for (let c = 0; c < unitCatCount(); c++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'uc-chip';
    btn.dataset.cat = String(c);
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-selected', 'false');
    const cv = document.createElement('canvas');
    cv.width = Math.round(20 * dpr);
    cv.height = Math.round(20 * dpr);
    cv.setAttribute('aria-hidden', 'true');
    const lb = document.createElement('span');
    lb.textContent = unitCatName(c);
    btn.appendChild(cv);
    btn.appendChild(lb);
    btn.addEventListener('click', () => {
      if (state.unit.cat !== c) unitApplyCat(c);
    });
    host.appendChild(btn);
  }
  host.dataset.built = '1';
  $('unitTotal').textContent = '共 ' + unitCatCount() + ' 类';
}

function renderUnitChips() {
  const host = $('unitChips');
  if (!host) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  host.querySelectorAll('.uc-chip').forEach(btn => {
    const c = Number(btn.dataset.cat);
    const on = c === state.unit.cat;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-selected', on ? 'true' : 'false');
    const cv = btn.querySelector('canvas');
    if (cv) {
      const ctx = cv.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cv.width / dpr, cv.height / dpr);
      const rgb = unitCatRgb(c);
      drawUnitIcon(ctx, c, 10, 10, 18, on ? '#ffffff' : `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`);
    }
  });
  // 选中类别滚入可见区（仅当当前不可见时，尽量居中）
  const act = host.querySelector('.uc-chip.active');
  if (act) {
    const l = act.offsetLeft, w = act.offsetWidth;
    if (l < host.scrollLeft || l + w > host.scrollLeft + host.clientWidth) {
      host.scrollLeft = Math.max(0, l - Math.max(0, (host.clientWidth - w) / 2));
    }
  }
}

function renderUnitPanel() {
  const u = state.unit;
  const box = $('unitLive');
  if (!u.on || !box || box.classList.contains('hidden')) return;
  buildUnitChips();
  renderUnitChips();
  const n = unitCatNum(u.cat);
  const parsed = unitParseVal(u.valStr);
  const val = parsed.ok ? parsed.value : 0;
  const isShoe = u.cat === unitShoeCat();
  if (isShoe) u.inIdx = 0;   // 鞋码换算：输入单位固定为「脚长(mm)」，隐藏输入单位左列
  box.classList.toggle('shoe-mode', isShoe);
  const gh = $('unitGridHead');
  if (gh) gh.textContent = isShoe ? '全部换算结果（输入脚长(mm)，一次显示全部）' : '全部单位换算结果（一次显示全部）';
  const hint = $('unitHint');
  if (hint) hint.textContent = isShoe
    ? '只需修改输入框中的脚长(mm) · 点击右侧任一行设为结果单位 · 点【图表显示】看全部尺码对照表'
    : '数值可直接键入 · 点击左侧选输入单位 · 点击右侧任一行设为结果单位 · 点【图表显示】看全部单位大图';
  const shoeF = (isShoe && parsed.ok) ? shoeFootFrom(u.inIdx, val) : -1;
  const shoeInOk = isShoe && shoeF >= 0;
  const shoeResOk = isShoe && shoeInOk && shoeOutValid(u.resIdx, shoeF);
  $('unitInUnit').textContent = unitLabel(u.cat, u.inIdx);
  $('unitResUnit').textContent = unitLabel(u.cat, u.resIdx);
  const rvEl = $('unitResVal');
  if (isShoe) {
    rvEl.textContent = shoeResOk ? shoeOutText(u.resIdx, shoeF) : '—';
    rvEl.classList.toggle('bad', !shoeResOk);
  } else {
    rvEl.textContent = parsed.ok ? unitFmt(unitConvert(u.cat, u.inIdx, u.resIdx, val)) : '—';
    rvEl.classList.toggle('bad', !parsed.ok);
  }

  // 左列：输入单位（可滚动；鞋码换算固定脚长，不渲染且由 CSS 隐藏）
  const list = $('unitInList');
  list.innerHTML = '';
  for (let i = 0; i < n && !isShoe; i++) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'unit-row' + (i === u.inIdx ? ' sel' : '');
    b.setAttribute('role', 'option');
    b.setAttribute('aria-selected', i === u.inIdx ? 'true' : 'false');
    b.dataset.idx = String(i);
    const nm = document.createElement('span');
    nm.className = 'u-name';
    nm.textContent = unitLabel(u.cat, i);
    b.appendChild(nm);
    if (i === u.inIdx) {
      const mk = document.createElement('span');
      mk.className = 'u-mark';
      mk.textContent = '√';
      b.appendChild(mk);
    }
    b.addEventListener('click', () => {
      if (u.inIdx === i) return;
      u.inIdx = i;
      renderUnitPanel();
      refreshUnitResult();
    });
    list.appendChild(b);
  }

  // 右网格：列数规则同 VB6（≤8 → 1 列；≤16 → 2 列；其余 3 列，但每列 < 240px 回退 2 列）
  // 鞋码类（11 项含灰字公式）：每列可用宽 ≥ 230px 时 2 列（2×6），否则 1 列（1×11，全部可见无需滚动）
  const wrap = $('unitGridWrap');
  const availW = Math.max(200, wrap.clientWidth - 6);
  let cols;
  if (isShoe) {
    cols = availW / 2 >= 230 ? 2 : 1;
  } else if (n <= 8) {
    cols = 1;
  } else if (n <= 16) {
    cols = 2;
  } else {
    cols = availW / 3 >= 240 ? 3 : 2;
  }
  const rows = Math.ceil(n / cols);
  const visRows = Math.min(rows, UNIT_GRID_MAX_ROWS);
  u.cols = cols; u.rows = rows; u.visRows = visRows;
  const grid = $('unitGrid');
  grid.innerHTML = '';
  grid.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
  grid.style.gridTemplateRows = `repeat(${rows}, 28px)`;
  const boxH = visRows * 28 + 10;
  wrap.style.height = boxH + 'px';
  list.style.height = boxH + 'px';
  for (let i = 0; i < n; i++) {
    const rowIdx = i % rows;
    const colIdx = Math.floor(i / rows);
    const b = document.createElement('button');
    b.type = 'button';
    let cls = 'unit-cell';
    if (rowIdx % 2 === 1) cls += ' zebra';
    if (i === u.resIdx) cls += ' sel';
    if (colIdx > 0 && rowIdx === 0) cls += ' col-start';
    const nm = document.createElement('span');
    nm.className = 'u-name';
    nm.textContent = unitLabel(u.cat, i);
    if (isShoe) {
      const cellOk = shoeInOk && shoeOutValid(i, shoeF);
      if (!cellOk) cls += ' na';
      b.className = cls;
      b.dataset.idx = String(i);
      const vals = document.createElement('span');
      vals.className = 'u-vals';
      const vv = document.createElement('span');
      vv.className = 'u-val';
      const vs = cellOk ? shoeOutText(i, shoeF) : '—';
      vv.textContent = (i === u.resIdx && cellOk) ? '√ ' + vs : vs;
      vals.appendChild(vv);
      if (shoeInOk) {
        const fs = document.createElement('span');
        fs.className = 'u-form';
        fs.textContent = shoeFormulaText(i, shoeF);
        vals.appendChild(fs);
      }
      b.appendChild(nm);
      b.appendChild(vals);
      b.addEventListener('click', () => {
        if (!shoeInOk || !shoeOutValid(i, shoeF)) return;
        if (u.resIdx === i) return;
        u.resIdx = i;
        renderUnitPanel();
        refreshUnitResult();
      });
    } else {
      b.className = cls;
      b.dataset.idx = String(i);
      const vv = document.createElement('span');
      vv.className = 'u-val';
      const vs = parsed.ok ? unitFmt(unitConvert(u.cat, u.inIdx, i, val)) : '—';
      vv.textContent = i === u.resIdx ? '√ ' + vs : vs;
      b.appendChild(nm);
      b.appendChild(vv);
      b.addEventListener('click', () => {
        if (u.resIdx === i) return;
        u.resIdx = i;
        renderUnitPanel();
        refreshUnitResult();
      });
    }
    grid.appendChild(b);
  }
}
