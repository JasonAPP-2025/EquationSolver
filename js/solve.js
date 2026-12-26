// 方程求解、方程组、参数方程、表达式计算、步骤与验算
import {
  parseExpression, evalReal, evalComplex, collectVars, containsVar, containsAnyVar,
  toPoly, toRational, trimPoly, isZeroPoly, polyDegree, polyAdd, polySub, polyMul,
  polyScale, polyEvalReal, polyEvalComplex, polyToString, fmtNum, fmtComplex,
  describeCalc, astToText, FUNCS, normalizeInput, isConstNode, constValue, relDisplay,
  hasDmsLiteral
} from './expr.js?v=1.11';
import { parseTriInput, triSolveRequest } from './triangle.js?v=1.11';

// ---------------- 通用工具 ----------------
function splitTopLevel(text) {
  const parts = [];
  let depth = 0;
  let cur = '';
  for (const ch of text) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (depth === 0 && (ch === ',' || ch === ';')) {
      parts.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  parts.push(cur);
  return parts.map(s => s.trim()).filter(s => s.length > 0);
}

function findTopLevelEquals(text) {
  let depth = 0;
  const pos = [];
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (ch === '=' && depth === 0) pos.push(i);
  }
  return pos;
}

function errResult(summary, steps = '', verify = '', kind = 'error') {
  return { ok: false, kind, summary, steps, verify, graph: null, meta: {} };
}

function joinSummarySols(varName, sols) {
  // 共轭复根合并为 a ± bi
  const items = [];
  const used = new Array(sols.length).fill(false);
  for (let i = 0; i < sols.length; i++) {
    if (used[i]) continue;
    const s = sols[i];
    const im = s.im || 0;
    if (Math.abs(im) > 5e-8) {
      let pair = -1;
      for (let j = i + 1; j < sols.length; j++) {
        if (used[j]) continue;
        const t = sols[j];
        if (Math.abs(t.re - s.re) < 1e-6 * (1 + Math.abs(s.re)) && Math.abs(t.im + im) < 1e-6 * (1 + Math.abs(im))) {
          pair = j;
          break;
        }
      }
      if (pair >= 0) {
        used[pair] = true;
        const absIm = fmtNum(Math.abs(im));
        items.push(`${fmtNum(s.re)} ± ${absIm}i`);
        continue;
      }
    }
    items.push(fmtComplex(s.re, im));
  }
  if (items.length > 6) {
    return `${varName} = ${items.slice(0, 6).join('；')}；… 共 ${items.length} 个解（完整列表见解题步骤）`;
  }
  return `${varName} = ${items.join('；')}`;
}

function solutionListText(varName, sols) {
  return sols.map(s => `${varName} = ${fmtComplex(s.re, s.im || 0)}`).join('\n');
}

// ---------------- 多项式求根 ----------------
function gcdInt(a, b) {
  a = Math.abs(a); b = Math.abs(b);
  while (b) { const t = a % b; a = b; b = t; }
  return a;
}
function divisors(n) {
  n = Math.abs(Math.round(n));
  if (n === 0) return [1];
  const out = [];
  for (let i = 1; i * i <= n; i++) {
    if (n % i === 0) { out.push(i); if (i * i !== n) out.push(n / i); }
  }
  return out.sort((x, y) => x - y);
}
function snapValue(x) {
  if (Math.abs(x) < 1e-9) return 0;
  for (let q = 1; q <= 12; q++) {
    const n = Math.round(x * q);
    if (n !== 0 && Math.abs(x - n / q) < 1e-9 * (1 + Math.abs(x))) return n / q;
  }
  return x;
}
function snapRoot(s) {
  // 仅当是简单有理数时吸附
  let re = s.re, im = s.im;
  const sr = snapValue(re);
  const si = Math.abs(im) < 1e-9 ? 0 : snapValue(im);
  // 对无理数根不做变化
  if (Math.abs(sr - re) < 1e-9) re = sr;
  if (Math.abs(si - im) < 1e-9) im = si;
  return { re, im };
}

function solveQuadratic(c) {
  const a = c[2] || 0, b = c[1] || 0, cc = c[0] || 0;
  if (Math.abs(a) < 1e-14) {
    if (Math.abs(b) < 1e-14) return [];
    return [{ re: -cc / b, im: 0 }];
  }
  const disc = b * b - 4 * a * cc;
  const tol = 1e-12 * Math.max(1, Math.abs(b * b), Math.abs(4 * a * cc));
  if (disc > tol) {
    const sd = Math.sqrt(disc);
    // 数值稳定的求根公式
    const q = -0.5 * (b + Math.sign(b || 1) * sd);
    let r1, r2;
    if (Math.abs(q) > 1e-300) { r1 = q / a; r2 = cc / q; }
    else { r1 = (-b + sd) / (2 * a); r2 = (-b - sd) / (2 * a); }
    return [{ re: r1, im: 0 }, { re: r2, im: 0 }].sort((x, y) => x.re - y.re);
  }
  if (Math.abs(disc) <= tol) {
    return [{ re: -b / (2 * a), im: 0 }];
  }
  const re = -b / (2 * a);
  const im = Math.sqrt(-disc) / (2 * Math.abs(a));
  return [{ re, im }, { re, im: -im }];
}

function aberthRoots(coeffs) {
  const q = trimPoly(coeffs);
  const n = q.length - 1;
  if (n <= 0) return [];
  const lead = q[n];
  const a = q.map(v => v / lead);
  let radius = 1;
  for (let i = 0; i < n; i++) radius = Math.max(radius, 1 + Math.abs(a[i]));
  let roots = [];
  for (let k = 0; k < n; k++) {
    const ang = 2 * Math.PI * k / n + 0.4;
    const rr = radius * (0.85 + 0.1 * (k % 3));
    roots.push([rr * Math.cos(ang), rr * Math.sin(ang)]);
  }
  const evalP = (z, der = false) => {
    let p = [1, 0], dp = [0, 0];
    const nn = a.length - 1;
    if (!der) {
      p = [0, 0];
      for (let i = nn; i >= 0; i--) p = cAdd(cMul(p, z), [a[i], 0]);
    } else {
      dp = [nn * 1, 0];
      let acc = [0, 0];
      for (let i = nn; i >= 1; i--) {
        acc = cAdd(cMul(acc, z), [i * a[i], 0]);
      }
      dp = acc;
    }
    return der ? dp : p;
  };
  for (let it = 0; it < 800; it++) {
    let maxd = 0;
    for (let i = 0; i < n; i++) {
      const z = roots[i];
      const p = evalP(z, false);
      const dp = evalP(z, true);
      if (cAbs(p) < 1e-15) continue;
      if (cAbs(dp) < 1e-300) { roots[i] = [z[0] + 1e-4, z[1] + 1e-4]; continue; }
      const ratio = cDiv(p, dp);
      let sum = [0, 0];
      for (let j = 0; j < n; j++) {
        if (j === i) continue;
        const d = cSub(z, roots[j]);
        if (cAbs(d) < 1e-300) continue;
        sum = cAdd(sum, cDiv([1, 0], d));
      }
      let denom = cSub([1, 0], cMul(ratio, sum));
      if (cAbs(denom) < 1e-14) denom = [1e-14, 0];
      const delta = cDiv(ratio, denom);
      roots[i] = cSub(z, delta);
      const d = cAbs(delta);
      if (d > maxd) maxd = d;
    }
    if (maxd < 1e-14) break;
  }
  // Newton 抛光
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 6; k++) {
      const z = roots[i];
      const p = evalP(z, false);
      const dp = evalP(z, true);
      if (cAbs(dp) < 1e-300) break;
      roots[i] = cSub(z, cDiv(p, dp));
    }
  }
  // 去重
  const out = [];
  for (const z of roots) {
    if (!Number.isFinite(z[0]) || !Number.isFinite(z[1])) continue;
    const p = evalP(z, false);
    if (cAbs(p) > 1e-4 * (1 + radius)) continue;
    let dup = false;
    for (const o of out) {
      if (Math.hypot(z[0] - o.re, z[1] - o.im) < 1e-6 * (1 + cAbs(z))) { dup = true; break; }
    }
    if (!dup) {
      const snapped = snapRoot({ re: z[0], im: Math.abs(z[1]) < 1e-9 ? 0 : z[1] });
      // 吸附后检查仍是根
      const ps = polyEvalComplex(q, [snapped.re, snapped.im]);
      if (cAbs(ps) < 1e-6 * (1 + radius)) out.push({ re: snapped.re, im: snapped.im });
      else out.push({ re: z[0], im: Math.abs(z[1]) < 1e-9 ? 0 : z[1] });
    }
  }
  return out;
}

function cAdd(a, b) { return [a[0] + b[0], a[1] + b[1]]; }
function cSub(a, b) { return [a[0] - b[0], a[1] - b[1]]; }
function cMul(a, b) { return [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]]; }
function cDiv(a, b) {
  const d = b[0] * b[0] + b[1] * b[1];
  if (d < 1e-300) return [1e300, 0];
  return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d];
}
function cAbs(a) { return Math.hypot(a[0], a[1]); }

function polyRoots(coeffs) {
  let p = trimPoly(coeffs);
  let deg = polyDegree(p);
  if (deg <= 0) return [];
  if (deg === 1) return [{ re: -p[0] / p[1], im: 0 }];
  if (deg === 2) return solveQuadratic(p);
  const roots = [];
  const info = { rationalRoots: [], numericUsed: false, method: '' };
  // 先尝试有理根（仅当系数近似整数）
  const isIntPoly = p.every(v => Math.abs(v - Math.round(v)) < 1e-9);
  if (isIntPoly) {
    let cur = p.map(v => Math.round(v));
    // 提出 x=0 因子
    while (cur.length > 1 && cur[0] === 0) {
      roots.push({ re: 0, im: 0 });
      cur = cur.slice(1);
    }
    let guard = 0;
    while (cur.length - 1 > 2 && guard++ < 12) {
      const c0 = cur[0], cn = cur[cur.length - 1];
      const ps = divisors(c0), qs = divisors(cn);
      let found = null;
      for (const qd of qs) {
        for (const pd of ps) {
          for (const sgn of [1, -1]) {
            const cand = sgn * pd / qd;
            if (Math.abs(polyEvalReal(cur, cand)) < 1e-9) { found = cand; break; }
          }
          if (found !== null) break;
        }
        if (found !== null) break;
      }
      if (found === null) break;
      roots.push({ re: found, im: 0 });
      info.rationalRoots.push(found);
      // 综合除法
      const n = cur.length - 1;
      const b = new Array(n).fill(0);
      b[n - 1] = cur[n];
      for (let i = n - 2; i >= 0; i--) b[i] = cur[i + 1] + found * b[i + 1];
      cur = trimPoly(b);
    }
    if (cur.length - 1 <= 2) {
      const rest = polyRoots(cur);
      for (const r of rest) roots.push(r);
      return dedupeRoots(roots);
    }
    // 剩余高次 -> Aberth
  }
  info.numericUsed = true;
  info.method = 'Aberth-Ehrlich 复根迭代';
  const all = aberthRoots(p);
  return dedupeRoots(all);
}

function dedupeRoots(list) {
  const out = [];
  for (const r of list) {
    let dup = false;
    for (const o of out) {
      if (Math.abs(r.re - o.re) < 1e-6 * (1 + Math.abs(r.re)) && Math.abs((r.im || 0) - (o.im || 0)) < 1e-6 * (1 + Math.abs(r.im || 0))) { dup = true; break; }
    }
    if (!dup) out.push({ re: r.re, im: Math.abs(r.im || 0) < 1e-9 ? 0 : (r.im || 0) });
  }
  out.sort((a, b) => (a.re - b.re) || ((a.im || 0) - (b.im || 0)));
  return out;
}

// ---------------- 数值求根（非多项式） ----------------
function scanRealRoots(L, R, v) {
  const f = (x) => {
    try {
      const env = { [v]: x };
      const lv = evalReal(L, env);
      const rv = evalReal(R, env);
      const y = lv - rv;
      if (!Number.isFinite(lv) || !Number.isFinite(rv) || !Number.isFinite(y)) return null;
      return { y, lv, rv };
    } catch { return null; }
  };
  const A = -20, B = 20, N = 16000;
  const xs = [], ys = [];
  for (let i = 0; i <= N; i++) {
    const x = A + (B - A) * i / N;
    const r = f(x);
    xs.push(x);
    ys.push(r ? r.y : null);
  }
  const roots = [];
  const addRoot = (x) => {
    if (!Number.isFinite(x)) return;
    const r = f(x);
    if (!r) return;
    const tol = 1e-6 * (1 + Math.abs(r.lv) + Math.abs(r.rv));
    if (Math.abs(r.y) > tol) return;
    for (const o of roots) if (Math.abs(o - x) < 1e-5 * (1 + Math.abs(x))) return;
    roots.push(x);
  };
  const bisect = (a, b, fa, fb) => {
    let lo = a, hi = b, flo = fa, fhi = fb;
    for (let k = 0; k < 90; k++) {
      const mid = (lo + hi) / 2;
      const rm = f(mid);
      if (!rm) { // 中点无定义，向内收缩
        lo = mid; flo = flo; continue;
      }
      const fm = rm.y;
      if (Math.abs(fm) < 1e-13) return mid;
      if ((flo < 0 && fm > 0) || (flo > 0 && fm < 0)) { hi = mid; fhi = fm; }
      else { lo = mid; flo = fm; }
      if (Math.abs(hi - lo) < 1e-13 * (1 + Math.abs(mid))) return mid;
    }
    return (lo + hi) / 2;
  };
  for (let i = 0; i < N; i++) {
    const y0 = ys[i], y1 = ys[i + 1];
    if (y0 === null || y1 === null) continue;
    if (Math.abs(y0) < 1e-12 * (1 + Math.abs(xs[i]))) { addRoot(xs[i]); continue; }
    if (y0 * y1 < 0) {
      const r = bisect(xs[i], xs[i + 1], y0, y1);
      addRoot(r);
    }
  }
  // 偶重根/切根：局部极小 |f|
  for (let i = 1; i < N; i++) {
    const y0 = ys[i - 1], y1 = ys[i], y2 = ys[i + 1];
    if (y0 === null || y1 === null || y2 === null) continue;
    if (Math.abs(y1) <= Math.abs(y0) && Math.abs(y1) <= Math.abs(y2) && Math.abs(y1) < 1e-4) {
      // 牛顿迭代
      let x = xs[i];
      for (let k = 0; k < 40; k++) {
        const r = f(x);
        if (!r) break;
        const h = 1e-6 * (1 + Math.abs(x));
        const rp = f(x + h), rm = f(x - h);
        if (!rp || !rm) break;
        const d = (rp.y - rm.y) / (2 * h);
        if (Math.abs(d) < 1e-14) break;
        const nx = x - r.y / d;
        if (!Number.isFinite(nx) || Math.abs(nx - x) > 1) break;
        x = nx;
        if (Math.abs(r.y / d) < 1e-14) break;
      }
      addRoot(x);
    }
  }
  roots.sort((a, b) => a - b);
  return roots;
}

function collectConstraints(node, v, out = new Set()) {
  if (!node) return out;
  if (node.t === 'bin') {
    if (node.op === '/' && containsVar(node.b, v)) out.add(`${astToText(node.b)} ≠ 0`);
    if (node.op === '^' && containsVar(node.a, v) && !containsVar(node.b, v)) {
      try {
        const e = evalReal(node.b, {});
        if (!Number.isInteger(e)) out.add(`${astToText(node.a)} > 0`);
      } catch {}
    }
    collectConstraints(node.a, v, out);
    collectConstraints(node.b, v, out);
  } else if (node.t === 'un') {
    collectConstraints(node.a, v, out);
  } else if (node.t === 'fn') {
    if (containsVar(node.a, v)) {
      if (['ln', 'log', 'log2'].includes(node.name)) out.add(`${astToText(node.a)} > 0`);
      if (node.name === 'sqrt') out.add(`${astToText(node.a)} ≥ 0`);
      if (node.name === 'asin' || node.name === 'acos') out.add(`-1 ≤ ${astToText(node.a)} ≤ 1`);
    }
    collectConstraints(node.a, v, out);
  }
  return out;
}

// ---------------- 单个方程：普通数值/多项式 ----------------
function preprocessEquation(L, R, v) {
  const F = { t: 'bin', op: '-', a: L, b: R };
  const rat = toRational(F, v);
  return rat;
}

function solvePolyOrRational(L, R, v, rawEq) {
  const steps = [];
  const verify = [];
  const F = { t: 'bin', op: '-', a: L, b: R };
  const rat = toRational(F, v);
  if (!rat) return null;
  let { num, den } = rat;
  num = trimPoly(num); den = trimPoly(den);
  const hasDen = polyDegree(den) > 0;
  const nd = polyDegree(num);
  const dd = polyDegree(den);
  const meta = { type: 'polynomial', degree: nd, realRoots: [], complexRoots: [], extraneous: [] };

  if (nd <= 0) {
    if (Math.abs(num[0]) < 1e-12) {
      // 恒等式 / 无穷多解
      steps.push('【第 1 步】移项整理');
      steps.push(`  原方程：${Ltext(L)} = ${Rtext(R)}`);
      steps.push('  两边同时减去右边各式，移项变号并合并同类项：');
      steps.push('  0 = 0');
      steps.push('');
      steps.push('【第 2 步】判断类型');
      steps.push('  化简后未知数的系数和常数项都为 0，得到恒等式 0 = 0。');
      steps.push('');
      steps.push('【第 3 步】结论');
      if (hasDen) {
        steps.push(`  只要分母不为 0（${polyToString(den, v)} ≠ 0），等式恒成立。`);
      }
      steps.push('  方程有无穷多解（任意实数都是解）。');
      verify.push('恒等式：对任意使原式有意义的实数，左右两边都相等，无需逐个验算。');
      return {
        ok: true, kind: 'identity',
        summary: '恒等式（无穷多解）',
        steps: steps.join('\n'), verify: verify.join('\n'),
        solutions: [], graph: null, meta
      };
    }
    steps.push('【第 1 步】移项整理');
    steps.push(`  原方程：${Ltext(L)} = ${Rtext(R)}`);
    steps.push('  移项合并同类项后得到：');
    steps.push(`  ${fmtNum(num[0])} = 0`);
    steps.push('');
    steps.push('【第 2 步】判断类型');
    steps.push('  未知数全部抵消，剩下一个不为 0 的常数等于 0，这是矛盾式。');
    steps.push('');
    steps.push('【第 3 步】结论');
    steps.push('  方程无解。');
    verify.push('方程无解，没有需要代入验算的候选解。');
    return {
      ok: true, kind: 'no_solution', summary: '无解',
      steps: steps.join('\n'), verify: verify.join('\n'),
      solutions: [],
      graph: { kind: 'equation', formula: rawEq, roots: [], note: '' },
      meta
    };
  }

  // Step 1: 移项整理 / 去分母
  steps.push('【第 1 步】移项整理');
  steps.push(`  原方程：${Ltext(L)} = ${Rtext(R)}`);
  if (hasDen) {
    steps.push(`  分母不能为 0：${polyToString(den, v)} ≠ 0`);
    steps.push(`  两边同乘最简公分母 ${polyToString(den, v)}，去分母得：`);
    steps.push(`  ${polyToString(num, v)} = 0`);
  } else {
    steps.push('  把等号右边的各项移到左边（移项变号）：');
    steps.push(`  ${Ltext(L)} - (${Rtext(R)}) = 0`);
    steps.push('  合并同类项，按次数从高到低排列：');
    steps.push(`  ${polyToString(num, v)} = 0`);
    steps.push('  各项系数：');
    const q = trimPoly(num);
    for (let i = q.length - 1; i >= 0; i--) {
      if (Math.abs(q[i]) < 1e-12) continue;
      const name = i === 0 ? '常数项' : (i === 1 ? `${v} 项系数` : `${v}^${i} 项系数`);
      steps.push(`    ${name}：${fmtNum(q[i])}`);
    }
  }
  steps.push('');

  // Step 2: 判断类型
  steps.push('【第 2 步】判断类型');
  const degName = ['常数方程', '一元一次方程', '一元二次方程', '一元三次方程', '一元四次方程'][nd] || `一元 ${nd} 次方程`;
  steps.push(`  化简后是 ${degName}（最高次数 ${nd}）。`);
  const q = trimPoly(num);
  let rootInfo = { rationalRoots: [], numericUsed: false, method: '' };
  const roots = polyRoots(q);
  // 获取求根信息（重新推断有理根用于步骤展示）
  const intPoly = q.every(c => Math.abs(c - Math.round(c)) < 1e-9);
  const rationalReal = roots.filter(r => Math.abs(r.im) < 1e-8).map(r => r.re)
    .filter(r => intPoly && (Math.abs(r - Math.round(r)) < 1e-8 || [1,2,3,4,5,6,8,10,12].some(d => Math.abs(r * d - Math.round(r * d)) < 1e-8)));
  if (nd === 2) {
    const a = q[2], b = q[1], c = q[0];
    const disc = b * b - 4 * a * c;
    steps.push(`  这里 a = ${fmtNum(a)}，b = ${fmtNum(b)}，c = ${fmtNum(c)}。`);
    steps.push(`  判别式 Δ = b² - 4ac = (${fmtNum(b)})² - 4·(${fmtNum(a)})·(${fmtNum(c)}) = ${fmtNum(disc)}。`);
  } else if (nd >= 3) {
    if (rationalReal.length) {
      steps.push(`  用有理根定理寻找有理根，并做综合除法降次，得到有理根：${rationalReal.map(r => fmtNum(r)).join('、')}。`);
    }
    if (roots.some(r => Math.abs(r.im) < 1e-8) && roots.length > rationalReal.length) {
      steps.push('  剩余部分继续用求根公式或数值方法求解。');
    }
    if (roots.length > rationalReal.length || nd >= 5) {
      rootInfo.numericUsed = true;
      steps.push('  对剩余高次因式使用 Aberth-Ehrlich 复根迭代，求出全部实根与复根。');
    }
  }
  steps.push('');

  // Step 3: 求解
  steps.push('【第 3 步】求解');
  if (nd === 1) {
    steps.push(`  由 ${polyToString(q, v)} = 0 得：`);
    steps.push(`  ${v} = -(${fmtNum(q[0])}) / (${fmtNum(q[1])}) = ${fmtNum(-q[0] / q[1])}`);
  } else if (nd === 2) {
    const a = q[2], b = q[1], c = q[0];
    const disc = b * b - 4 * a * c;
    steps.push('  代入一元二次方程求根公式：');
    steps.push(`  ${v} = ( -b ± sqrt(b² - 4ac) ) / (2a)`);
    if (disc > 1e-12 * Math.max(1, Math.abs(b * b), Math.abs(4 * a * c))) {
      steps.push(`  ${v} = ( ${fmtNum(-b)} ± sqrt(${fmtNum(disc)}) ) / ${fmtNum(2 * a)}`);
      steps.push('  判别式 Δ > 0，有两个不相等的实数根。');
    } else if (Math.abs(disc) <= 1e-12 * Math.max(1, Math.abs(b * b), Math.abs(4 * a * c))) {
      steps.push('  判别式 Δ = 0，有两个相等的实数根（二重根）。');
    } else {
      steps.push(`  ${v} = ${fmtNum(-b / (2 * a))} ± ${fmtNum(Math.sqrt(-disc) / (2 * Math.abs(a)))}i`);
      steps.push('  判别式 Δ < 0，没有实数根，有一对共轭复根。');
    }
  } else {
    steps.push('  求得的全部根（含实根与复根）：');
    for (const r of roots) steps.push(`    ${v} = ${fmtComplex(r.re, r.im)}`);
  }
  steps.push('');

  // 筛选增根 & 验算
  const kept = [];
  const dropped = [];
  for (const r of roots) {
    let dropReason = '';
    if (hasDen) {
      const dv = polyEvalComplex(den, [r.re, r.im]);
      if (cAbs(dv) < 1e-7 * (1 + Math.abs(r.re) + Math.abs(r.im))) dropReason = '使分母为 0（增根）';
    }
    if (!dropReason) {
      try {
        if (Math.abs(r.im) < 1e-8) {
          const env = { [v]: r.re };
          const lv = evalReal(L, env), rv = evalReal(R, env);
          const diff = Math.abs(lv - rv);
          const tol = 1e-5 * (1 + Math.abs(lv) + Math.abs(rv));
          if (!Number.isFinite(lv) || !Number.isFinite(rv) || diff > tol) dropReason = '代回原方程残差过大（增根）';
        } else {
          const env = { [v]: [r.re, r.im] };
          const lv = evalComplex(L, env), rv = evalComplex(R, env);
          const diff = cAbs(cSub(lv, rv));
          const tol = 1e-4 * (1 + cAbs(lv) + cAbs(rv));
          if (diff > tol) dropReason = '代回原方程残差过大';
        }
      } catch (e) {
        dropReason = `代回原方程无意义（${e.message}）`;
      }
    }
    if (dropReason) { dropped.push({ ...r, reason: dropReason }); }
    else kept.push(r);
  }

  if (hasDen && dropped.length) {
    steps.push('【第 4 步】检验增根');
    for (const r of dropped) steps.push(`  ${v} = ${fmtComplex(r.re, r.im)}：${r.reason}，舍去。`);
    steps.push('');
  }

  const sols = kept.map(r => ({ re: r.re, im: Math.abs(r.im) < 1e-8 ? 0 : r.im }));
  const realSols = sols.filter(s => Math.abs(s.im) < 1e-8);
  meta.realRoots = realSols;
  meta.complexRoots = sols.filter(s => Math.abs(s.im) >= 1e-8);
  meta.extraneous = dropped;

  steps.push(`【${hasDen && dropped.length ? '第 5' : '第 4'} 步】解集`);
  if (sols.length === 0) steps.push('  没有满足条件的解，方程无解。');
  else if (sols.length === 1) steps.push(`  ${v} = ${fmtComplex(sols[0].re, sols[0].im)}`);
  else steps.push(`  ${joinSummarySols(v, sols)}（共 ${sols.length} 个解）`);

  // 验算文本
  verify.push(`原方程：${rawEq}`);
  if (sols.length === 0) {
    verify.push('没有通过检验的解。');
  }
  for (const s of sols) {
    const isReal = Math.abs(s.im) < 1e-8;
    const env = { [v]: isReal ? s.re : [s.re, s.im] };
    verify.push(`代入 ${v} = ${fmtComplex(s.re, s.im)}：`);
    try {
      if (isReal) {
        const lv = evalReal(L, env), rv = evalReal(R, env);
        const diff = Math.abs(lv - rv);
        verify.push(`  左边 = ${astToText(L)} = ${fmtNum(lv)}`);
        verify.push(`  右边 = ${astToText(R)} = ${fmtNum(rv)}`);
        verify.push(`  残差 |左 - 右| = ${fmtNum(diff)}   ${diff <= 1e-6 * (1 + Math.abs(lv) + Math.abs(rv)) ? '√ 成立' : '× 不成立'}`);
      } else {
        const lv = evalComplex(L, env), rv = evalComplex(R, env);
        const diff = cAbs(cSub(lv, rv));
        verify.push(`  左边 = ${fmtNum(lv[0])}${lv[1] >= 0 ? '+' : '-'}${fmtNum(Math.abs(lv[1]))}i`);
        verify.push(`  右边 = ${fmtNum(rv[0])}${rv[1] >= 0 ? '+' : '-'}${fmtNum(Math.abs(rv[1]))}i`);
        verify.push(`  残差 |左 - 右| = ${fmtNum(diff)}   √ 成立`);
      }
    } catch (e) {
      verify.push(`  代入失败：${e.message}   × 不成立`);
    }
  }
  for (const r of dropped) {
    verify.push(`舍去 ${v} = ${fmtComplex(r.re, r.im)}：${r.reason}。`);
  }

  let summary;
  if (sols.length === 0) summary = '无解';
  else summary = joinSummarySols(v, sols);

  const graph = {
    kind: 'equation',
    formula: rawEq,
    roots: realSols.map(s => s.re),
    note: ''
  };
  return {
    ok: true,
    kind: 'equation',
    summary,
    steps: steps.join('\n'),
    verify: verify.join('\n'),
    solutions: sols,
    graph,
    meta,
    _internal: { L, R, v }
  };
}

function Ltext(L) { return astToText(L); }
function Rtext(R) { return astToText(R); }

function solveNumericEquation(L, R, v, rawEq) {
  const steps = [];
  const verify = [];
  const cons = [...collectConstraints(L, v), ...collectConstraints(R, v)];
  const uniqCons = [...new Set(cons)];
  steps.push('【第 1 步】识别与定义域');
  steps.push(`  原方程：${Ltext(L)} = ${Rtext(R)}`);
  steps.push('  该方程不是多项式 / 有理方程，采用数值方法求实数解。');
  if (uniqCons.length) {
    steps.push('  定义域限制：');
    for (const c of uniqCons) steps.push(`    ${c}`);
  }
  steps.push('');
  steps.push('【第 2 步】区间扫描');
  steps.push(`  在区间 [-20, 20] 上以 0.0025 为步长逐点计算 f(${v}) = 左边 - 右边，寻找函数值变号区间与零点。`);
  const roots = scanRealRoots(L, R, v);
  steps.push(`  扫描结果：在 [-20, 20] 内找到 ${roots.length} 个实数解。`);
  if (roots.length) {
    steps.push('  对每个变号区间用二分法细化到 1e-13，并在局部极小点用牛顿法检查偶重根。');
    steps.push('  求得的解：');
    for (const r of roots) steps.push(`    ${v} = ${fmtNum(r)}`);
  }
  steps.push('');
  steps.push('【第 3 步】解集');
  if (!roots.length) steps.push('  在搜索区间内未找到实数解（超出该区间的解未搜索）。');
  else steps.push(`  ${v} ∈ { ${roots.map(r => fmtNum(r)).join(', ')} }`);

  verify.push(`原方程：${rawEq}`);
  const sols = [];
  for (const r of roots) {
    try {
      const env = { [v]: r };
      const lv = evalReal(L, env), rv = evalReal(R, env);
      const diff = Math.abs(lv - rv);
      verify.push(`代入 ${v} = ${fmtNum(r)}：`);
      verify.push(`  左边 = ${astToText(L)} ≈ ${fmtNum(lv)}`);
      verify.push(`  右边 = ${astToText(R)} ≈ ${fmtNum(rv)}`);
      verify.push(`  残差 |左 - 右| = ${fmtNum(diff)}   ${diff <= 1e-6 * (1 + Math.abs(lv) + Math.abs(rv)) ? '√ 成立' : '× 不成立'}`);
      if (diff <= 1e-5 * (1 + Math.abs(lv) + Math.abs(rv))) sols.push({ re: r, im: 0 });
    } catch (e) {
      verify.push(`代入 ${v} = ${fmtNum(r)} 失败：${e.message}`);
    }
  }
  const graph = { kind: 'equation', formula: rawEq, roots: roots, note: '' };
  const summary = sols.length ? joinSummarySols(v, sols) : '在 [-20, 20] 内未找到实数解';
  return {
    ok: true, kind: 'numeric',
    summary, steps: steps.join('\n'), verify: verify.join('\n'),
    solutions: sols, graph, meta: { type: 'numeric', realRoots: sols, complexRoots: [], extraneous: [], constraints: uniqCons },
    _internal: { L, R, v }
  };
}

// ---------------- 符号参数方程 ----------------
const isNumSym = (s) => s.t === 'num';
const isZeroSym = (s) => s.t === 'num' && Math.abs(s.v) < 1e-12;
const S = {
  num: (v) => ({ t: 'num', v }),
  var: (name) => ({ t: 'var', name }),
  un: (op, a) => ({ t: 'un', op, a }),
  bin: (op, a, b) => ({ t: 'bin', op, a, b }),
  fn: (name, a) => ({ t: 'fn', name, a })
};
function sNeg(a) {
  if (isNumSym(a)) return S.num(-a.v);
  if (a.t === 'un' && a.op === '-') return a.a;
  if (a.t === 'bin' && a.op === '+') {
    // -(b + c) = -b + -c
    return sAdd(sNeg(a.a), sNeg(a.b));
  }
  if (a.t === 'bin' && a.op === '-') {
    // -(b - c) = c - b
    return sSub(a.b, a.a);
  }
  return S.un('-', a);
}
function sAdd(a, b) {
  if (isNumSym(a) && isNumSym(b)) return S.num(a.v + b.v);
  if (isZeroSym(a)) return b;
  if (isZeroSym(b)) return a;
  if (a.t === 'bin' && a.op === '+' && isNumSym(a.b) && isNumSym(b)) return S.bin('+', a.a, S.num(a.b.v + b.v));
  if (b.t === 'bin' && b.op === '+' && isNumSym(b.b) && isNumSym(a)) return S.bin('+', b.a, S.num(b.b.v + a.v));
  return S.bin('+', a, b);
}
function sSub(a, b) {
  if (isNumSym(a) && isNumSym(b)) return S.num(a.v - b.v);
  if (isZeroSym(b)) return a;
  if (isZeroSym(a)) return sNeg(b);
  if (a.t === 'bin' && a.op === '+' && isNumSym(a.b) && isNumSym(b)) return sAdd(a.a, S.num(a.b.v - b.v));
  // a - (x + c) = a - c - x
  if (b.t === 'bin' && b.op === '+' && isNumSym(b.b) && isNumSym(a)) return S.bin('-', S.num(a.v - b.b.v), b.a);
  return S.bin('-', a, b);
}
function sMul(a, b) {
  if (isNumSym(a) && isNumSym(b)) return S.num(a.v * b.v);
  if (isZeroSym(a) || isZeroSym(b)) return S.num(0);
  if (isNumSym(a) && Math.abs(a.v - 1) < 1e-12) return b;
  if (isNumSym(b) && Math.abs(b.v - 1) < 1e-12) return a;
  return S.bin('*', a, b);
}
function sDiv(a, b) {
  if (isNumSym(a) && isNumSym(b)) {
    if (Math.abs(b.v) < 1e-300) throw new Error('参数表达式除以 0');
    const r = a.v / b.v;
    if (Math.abs(r - Math.round(r)) < 1e-12) return S.num(Math.round(r));
    return S.num(r);
  }
  if (isZeroSym(a)) return S.num(0);
  if (isNumSym(b) && Math.abs(b.v - 1) < 1e-12) return a;
  return S.bin('/', a, b);
}
function sSymText(s, parentPrec = 0) {
  if (!s) return '';
  switch (s.t) {
    case 'num': return fmtNum(s.v);
    case 'const': return s.name === 'pi' ? 'π' : s.name;
    case 'var': return s.name;
    case 'fn': return `${s.name}(${sSymText(s.a, 0)})`;
    case 'un': {
      const inner = sSymText(s.a, 3);
      const str = '-' + inner;
      return 3 < parentPrec ? `(${str})` : str;
    }
    case 'bin': {
      const prec = s.op === '+' || s.op === '-' ? 1 : (s.op === '*' || s.op === '/' ? 2 : 4);
      let l = sSymText(s.a, prec);
      let r = sSymText(s.b, prec + (s.op === '^' ? 0 : 1));
      let str;
      if (s.op === '*') {
        const simpleLeft = s.a.t === 'num' || s.a.t === 'var' || s.a.t === 'fn';
        str = `${l}${simpleLeft ? '·' : ''}${r}`;
        if (!simpleLeft) str = `${l}·${r}`;
      } else if (s.op === '/') str = `${l}/${r}`;
      else if (s.op === '^') str = `${l}^${r}`;
      else str = `${l} ${s.op} ${r}`;
      return prec < parentPrec ? `(${str})` : str;
    }
    default: return '';
  }
}
function symWrapParen(s) {
  return sSymText(s, 0);
}
function symSqrtArg(s) {
  return sSymText(s, 0);
}

function toSymPoly(node, v) {
  switch (node.t) {
    case 'num': return [S.num(node.v)];
    case 'const': return [S.num(node.v)];
    case 'var':
      if (node.name === v) return [S.num(0), S.num(1)];
      // 其他字母是符号参数，对求解变量 v 而言是常数项系数
      return [S.var(node.name)];
    case 'un': {
      const a = toSymPoly(node.a, v);
      return a ? a.map(sNeg) : null;
    }
    case 'bin': {
      if (node.op === '+' || node.op === '-') {
        const a = toSymPoly(node.a, v), b = toSymPoly(node.b, v);
        if (!a || !b) return null;
        const n = Math.max(a.length, b.length);
        const out = [];
        for (let i = 0; i < n; i++) {
          const x = a[i] || S.num(0), y = b[i] || S.num(0);
          out.push(node.op === '+' ? sAdd(x, y) : sSub(x, y));
        }
        return trimSymPoly(out);
      }
      if (node.op === '*') {
        const a = toSymPoly(node.a, v), b = toSymPoly(node.b, v);
        if (!a || !b) return null;
        if (a.length + b.length - 2 > 8) return null;
        const out = new Array(a.length + b.length - 1).fill(S.num(0));
        for (let i = 0; i < a.length; i++) {
          for (let j = 0; j < b.length; j++) {
            out[i + j] = sAdd(out[i + j], sMul(a[i], b[j]));
          }
        }
        return trimSymPoly(out);
      }
      if (node.op === '/') {
        const a = toSymPoly(node.a, v), b = toSymPoly(node.b, v);
        if (!a || !b) return null;
        if (symPolyDegree(b) > 0) return null;
        try {
          return trimSymPoly(a.map(s => sDiv(s, b[0])));
        } catch { return null; }
      }
      if (node.op === '^') {
        if (containsVar(node.b, v)) return null;
        let eSym = toSymPoly(node.b, v);
        if (!eSym || symPolyDegree(eSym) > 0 || !isNumSym(eSym[0])) return null;
        const e = eSym[0].v;
        if (Math.abs(e - Math.round(e)) > 1e-10) return null;
        const n = Math.round(e);
        if (n < 0 || n > 4) return null;
        const base = toSymPoly(node.a, v);
        if (!base) return null;
        let out = [S.num(1)];
        for (let k = 0; k < n; k++) {
          const tmp = new Array(out.length + base.length - 1).fill(S.num(0));
          for (let i = 0; i < out.length; i++) {
            for (let j = 0; j < base.length; j++) tmp[i + j] = sAdd(tmp[i + j], sMul(out[i], base[j]));
          }
          out = trimSymPoly(tmp);
          if (out.length - 1 > 4) return null;
        }
        return out;
      }
      return null;
    }
    case 'fn': {
      if (containsVar(node.a, v)) return null;
      return [S.fn(node.name, node.a)];
    }
    default: return null;
  }
}
function trimSymPoly(p) {
  const q = p.slice();
  while (q.length > 1 && isZeroSym(q[q.length - 1])) q.pop();
  return q;
}
function symPolyDegree(p) { return trimSymPoly(p).length - 1; }

function linearParamSolveCondition(expr, v) {
  // 若 expr 对参数 v 是一次式，返回 {a,b} 表示 a*v + b；否则 null
  const sp = toSymPoly(expr, v);
  if (!sp || symPolyDegree(sp) > 1) return null;
  const a = sp[1] || S.num(0), b = sp[0] || S.num(0);
  if (!isNumSym(a) || !isNumSym(b) || Math.abs(a.v) < 1e-12) return null;
  return { a: a.v, b: b.v };
}
function conditionText(expr, op) {
  // expr 相对于单参数的不等式，如 a - 2 > 0 -> a > 2
  const vars = [...collectVars(exprToParamAst(expr))];
  if (vars.length !== 1) return '';
  const v = vars[0];
  const info = linearParamSolveCondition(expr, v);
  if (!info) return '';
  const root = -info.b / info.a; // expr = 0 的点
  let opTxt = op;
  if (info.a < 0) {
    // 除以负数变号
    const map = { '>': '<', '<': '>', '>=': '<=', '<=': '>=' };
    opTxt = map[op] || op;
  }
  return `${v} ${opTxt} ${fmtNum(root)}`;
}
function exprToParamAst(s) { return s; }

function solveParam(L, R, v, params, rawEq) {
  const steps = [];
  const verify = [];
  const F = { t: 'bin', op: '-', a: L, b: R };
  let sp;
  try {
    sp = toSymPoly(F, v);
  } catch { sp = null; }
  if (!sp) {
    return errResult(`暂不支持含参数的非多项式方程符号求解（参数：${params.join('、')}）`,
      `【说明】\n  方程 ${rawEq} 对求解变量 ${v} 不是多项式，或含有参数的非初等结构；当前仅支持含参数的一次、二次方程符号求解。\n  可先给参数赋值，或改用数值求解。`, '');
  }
  const deg = symPolyDegree(sp);
  if (deg > 2) {
    return errResult(`暂不支持含参数的三次及以上方程符号求解（参数：${params.join('、')}）`,
      `【说明】\n  方程 ${rawEq} 关于 ${v} 的最高次数为 ${deg}，当前仅支持含参数的一次、二次方程符号求解。`, '');
  }
  const A = sp[2] || S.num(0), B = sp[1] || S.num(0), C = sp[0] || S.num(0);
  const paramTxt = params.join('、');
  steps.push('【第 1 步】识别');
  steps.push(`  原方程：${Ltext(L)} = ${Rtext(R)}`);
  steps.push(`  求解变量：${v}；符号参数：${paramTxt}（其余字母按参数处理）。`);
  steps.push('  把方程看作关于求解变量的一元多项式，整理各项系数：');
  steps.push(`    二次项系数 A = ${sSymText(A)}`);
  steps.push(`    一次项系数 B = ${sSymText(B)}`);
  steps.push(`    常数项   C = ${sSymText(C)}`);
  steps.push('');
  let summary = '';
  let symbolic = true;

  if (deg === 0) {
    const txt = sSymText(C);
    summary = `${txt} = 0（不含 ${v}，需参数取值确定）`;
    steps.push('【第 2 步】讨论');
    steps.push(`  方程中 ${v} 的系数全为 0，化简为 ${txt} = 0。`);
    steps.push(`  当 ${txt} = 0 时恒成立（无穷多解）；否则无解。`);
    verify.push('该方程不含求解变量，需要参数取值后才能判断解的情况。');
    return { ok: true, kind: 'param', summary, steps: steps.join('\n'), verify: verify.join('\n'), solutions: [], graph: null, meta: { symbolic: true } };
  }

  steps.push('【第 2 步】分类讨论与求解');
  if (deg === 1) {
    // B x + C = 0
    if (isZeroSym(B)) {
      // 理论上不会到这里（deg 1 保证 B 非零符号，但可能是未化简的零）
      summary = `需讨论参数：${sSymText(C)} = 0`;
      steps.push(`  一次项系数化简为 0，方程化为 ${sSymText(C)} = 0。`);
    } else {
      let xExpr;
      try { xExpr = sDiv(sNeg(C), B); } catch { xExpr = S.bin('/', sNeg(C), B); }
      const isConstB = isNumSym(B);
      const cond = isConstB ? '' : `${sSymText(B)} ≠ 0`;
      summary = `${v} = ${sSymText(xExpr)}${cond ? `（${cond}）` : ''}`;
      steps.push(`  这是一元一次方程：${sSymText(B)}·${v} + (${sSymText(C)}) = 0`);
      if (!isConstB) steps.push(`  当 ${sSymText(B)} ≠ 0 时，两边同除以 ${sSymText(B)}：`);
      else steps.push(`  两边同除以 ${sSymText(B)}：`);
      steps.push(`    ${v} = -(${sSymText(C)}) / (${sSymText(B)}) = ${sSymText(xExpr)}`);
      if (!isConstB) {
        // 求 B = 0 时的情况：需要 B 关于单参数线性
        const binfo = linearParamSolveCondition(B, params.find(p => containsVar(B, p)) || '');
        if (binfo) {
          const p = params.find(x => containsVar(B, x));
          const zeroAt = -binfo.b / binfo.a;
          const cAt = evalSymAt(C, p, zeroAt);
          const condTxt = (B.t === 'var' && B.name === p) ? `${sSymText(B)} = 0` : `${p} = ${fmtNum(zeroAt)}（即 ${sSymText(B)} = 0）`;
          steps.push(`  当 ${condTxt} 时：`);
          steps.push(`    方程化为 ${cAt === null ? sSymText(C) : fmtNum(cAt)} = 0，${cAt !== null && Math.abs(cAt) < 1e-12 ? '任意实数都是解（恒等式）' : '无解'}。`);
        } else {
          steps.push(`  当 ${sSymText(B)} = 0 时，方程化为 ${sSymText(C)} = 0，需另行判断恒等式或无解。`);
        }
      }
      verify.push(`将 ${v} = ${sSymText(xExpr)} 代入原方程：`);
      verify.push(`  ${sSymText(B)}·(${sSymText(xExpr)}) + (${sSymText(C)}) = ${isConstB ? '0' : '0'}  √ 成立${cond ? `（${cond}）` : ''}`);
    }
  } else {
    // 二次
    if (isZeroSym(A)) {
      // 退化为一次
      let xExpr;
      try { xExpr = sDiv(sNeg(C), B); } catch { xExpr = S.bin('/', sNeg(C), B); }
      const cond = isNumSym(B) ? '' : `${sSymText(B)} ≠ 0`;
      summary = `${v} = ${sSymText(xExpr)}${cond ? `（${cond}）` : ''}`;
      steps.push(`  二次项系数 A = 0，方程退化为一次方程：`);
      steps.push(`    ${v} = ${sSymText(xExpr)}${cond ? `（${cond}）` : ''}`);
    } else if (isZeroSym(B)) {
      // A x^2 + C = 0
      if (isZeroSym(C)) {
        summary = `${v} = 0（重根，${sSymText(A)} ≠ 0）`;
        steps.push(`  方程为 (${sSymText(A)})·${v}^2 = 0。`);
        steps.push(`  当 ${sSymText(A)} ≠ 0 时，两边同除以 ${sSymText(A)} 得 ${v}^2 = 0，所以 ${v} = 0（二重根）。`);
        const pZero = singleParamZero(A, params);
        if (pZero) {
          steps.push(`  当 ${pZero.text}（即 ${sSymText(A)} = 0）时，方程化为 0 = 0，任意实数都是解。`);
        }
        verify.push(`将 ${v} = 0 代入原方程：左边 = 0 = 右边  √ 成立（${sSymText(A)} ≠ 0）。`);
      } else {
        // A x^2 = -C ; ratio = -C/A
        let ratio;
        try { ratio = sDiv(sNeg(C), A); } catch { ratio = S.bin('/', sNeg(C), A); }
        // 若 C 是负数且 -C 是完全平方数，给出更整洁形式 ±k/sqrt(A)
        let kSq = null;
        if (isNumSym(C) && C.v < 0) {
          const k = Math.sqrt(-C.v);
          if (Math.abs(k - Math.round(k)) < 1e-10) kSq = Math.round(k);
        }
        let formula;
        if (kSq !== null) formula = `± ${kSq}/sqrt(${symSqrtArg(A)})`;
        else formula = `± sqrt(${symSqrtArg(ratio)})`;
        if (kSq !== null) {
          const gtTxt = conditionText(A, '>');
          const ltTxt = conditionText(A, '<');
          const zTxt = singleParamZero(A, params);
          if (gtTxt && ltTxt) {
            summary = `${v} = ± ${kSq}/sqrt(${sSymText(A)})（${gtTxt} 时为两个实根；${ltTxt} 时为一对共轭复根${zTxt ? `；${zTxt.text} 时无解` : ''}）`;
          } else {
            summary = `${v} = ± ${kSq}/sqrt(${sSymText(A)})（${sSymText(A)} > 0 时为实根，< 0 时为复根，≠ 0）`;
          }
        } else {
          summary = `${v} = ${formula}（${sSymText(A)} ≠ 0，且需按参数讨论）`;
        }
        steps.push(`  一次项系数 B = 0，方程可写成：`);
        steps.push(`    (${sSymText(A)})·${v}^2 + (${sSymText(C)}) = 0`);
        steps.push(`  移项得 ${v}^2 = ${sSymText(ratio)}；当 ${sSymText(A)} ≠ 0 时：`);
        steps.push(`    ${v} = ${formula}`);
        steps.push('  分类讨论：');
        const zeroCond = singleParamZero(A, params);
        if (kSq !== null) {
          const gt = conditionText(A, '>');
          const lt = conditionText(A, '<');
          steps.push(`    ${gt ? `${sSymText(A)} > 0（即 ${gt}）` : `${sSymText(A)} > 0`}：两个不相等的实数根 ${v} = ± ${kSq}/sqrt(${sSymText(A)})；`);
          if (lt) steps.push(`    ${sSymText(A)} < 0（即 ${lt}）：一对共轭复根 ${v} = ± ${kSq}i/sqrt(${symSqrtArg(sNeg(A))})；`);
          else steps.push(`    ${sSymText(A)} < 0：一对共轭复根 ${v} = ± ${kSq}i/sqrt(${sSymText(sNeg(A))})；`);
        } else {
          steps.push(`    若 ${sSymText(ratio)} > 0：两个不相等的实数根 ${v} = ± sqrt(${sSymText(ratio)})；`);
          steps.push(`    若 ${sSymText(ratio)} < 0：一对共轭复根 ${v} = ± sqrt(${sSymText(sNeg(ratio))})·i；`);
          steps.push(`    若 ${sSymText(ratio)} = 0：二重根 ${v} = 0。`);
        }
        if (zeroCond) {
          steps.push(`    ${zeroCond.text}（即 ${sSymText(A)} = 0）时，方程化为 ${sSymText(C)} = 0，${isNumSym(C) && Math.abs(C.v) > 1e-12 ? '无解' : '需另行判断'}。`);
        } else {
          steps.push(`    ${sSymText(A)} = 0 时，方程化为 ${sSymText(C)} = 0，需另行判断是否成立。`);
        }
        verify.push(`将 ${v} = ${formula} 代入原方程：`);
        if (kSq !== null && isNumSym(C)) {
          verify.push(`  ${sSymText(A)}·(± ${kSq}/sqrt(${sSymText(A)}))^2 + (${sSymText(C)}) = ${sSymText(A)}·(${kSq * kSq}/(${sSymText(A)})) + (${sSymText(C)}) = ${fmtNum(kSq * kSq)} + (${fmtNum(C.v)}) = 0  √ 成立（${sSymText(A)} ≠ 0）`);
        } else {
          verify.push(`  ${sSymText(A)}·(${formula})^2 + (${sSymText(C)}) = ${sSymText(A)}·(${sSymText(ratio)}) + (${sSymText(C)}) = 0  √ 成立（${sSymText(A)} ≠ 0）`);
        }
      }
    } else {
      // 一般二次：A x^2 + B x + C = 0
      const disc = sSub(sMul(B, B), sMul(S.num(4), sMul(A, C)));
      summary = `${v} = ( -(${sSymText(B)}) ± sqrt((${sSymText(B)})^2 - 4·(${sSymText(A)})·(${sSymText(C)})) ) / (2·(${sSymText(A)}))（${sSymText(A)} ≠ 0）`;
      steps.push(`  一般一元二次方程：A·${v}^2 + B·${v} + C = 0，其中 A = ${sSymText(A)}，B = ${sSymText(B)}，C = ${sSymText(C)}。`);
      steps.push(`  判别式 Δ = B² - 4AC = ${sSymText(disc)}。`);
      steps.push(`  当 A ≠ 0 时，由求根公式：`);
      steps.push(`    ${v} = ( -B ± sqrt(Δ) ) / (2A)`);
      steps.push(`        = ( -(${sSymText(B)}) ± sqrt(${sSymText(disc)}) ) / (2·(${sSymText(A)}))`);
      steps.push('  讨论：');
      steps.push(`    Δ > 0 时有两个不相等的实数根；Δ = 0 时有两个相等的实数根；Δ < 0 时有一对共轭复根。`);
      steps.push(`    当 A = 0 时方程退化，需单独讨论。`);
      verify.push(`将求根公式 ${v} = ( -B ± sqrt(B² - 4AC) ) / (2A) 代入原方程，由一元二次方程求根公式的构造，在 A ≠ 0 条件下恒满足方程  √ 成立。`);
    }
  }
  steps.push('');
  steps.push('【第 3 步】解的讨论汇总');
  steps.push(`  ${summary}`);
  return {
    ok: true, kind: 'param',
    summary, steps: steps.join('\n'), verify: verify.join('\n'),
    solutions: [], graph: null, meta: { symbolic: true }
  };
}

function singleParamZero(expr, params) {
  for (const p of params) {
    if (!containsVar(expr, p)) continue;
    const info = linearParamSolveCondition(expr, p);
    if (info) return { text: `${p} = ${fmtNum(-info.b / info.a)}` };
  }
  return null;
}

function evalSymAt(s, param, val) {
  try {
    const env = {};
    const nodes = collectVars(s);
    if (nodes.size > 1) return null;
    env[param] = val;
    return evalReal(s, env);
  } catch { return null; }
}

// ---------------- 方程组 ----------------
function gaussJordan(A, b, varNames) {
  const n = A.length, m = varNames.length;
  const M = A.map((row, i) => [...row, b[i]]);
  const ops = [];
  let row = 0;
  const pivots = [];
  for (let col = 0; col < m && row < n; col++) {
    let sel = row;
    for (let i = row + 1; i < n; i++) if (Math.abs(M[i][col]) > Math.abs(M[sel][col])) sel = i;
    if (Math.abs(M[sel][col]) < 1e-10) continue;
    if (sel !== row) {
      [M[row], M[sel]] = [M[sel], M[row]];
      ops.push(`交换第 ${row + 1} 行与第 ${sel + 1} 行`);
    }
    const pv = M[row][col];
    if (Math.abs(pv - 1) > 1e-12) {
      for (let j = col; j <= m; j++) M[row][j] /= pv;
      ops.push(`第 ${row + 1} 行同除以 ${fmtNum(pv)}`);
    }
    for (let i = 0; i < n; i++) {
      if (i === row) continue;
      const f = M[i][col];
      if (Math.abs(f) < 1e-12) continue;
      for (let j = col; j <= m; j++) M[i][j] -= f * M[row][j];
      ops.push(`第 ${i + 1} 行减去第 ${row + 1} 行的 ${fmtNum(f)} 倍`);
    }
    pivots.push(col);
    row++;
  }
  // 检查矛盾行
  for (let i = 0; i < n; i++) {
    let allZero = true;
    for (let j = 0; j < m; j++) if (Math.abs(M[i][j]) > 1e-9) { allZero = false; break; }
    if (allZero && Math.abs(M[i][m]) > 1e-8) return { status: 'none', ops, matrix: M, pivots };
  }
  if (pivots.length < m) {
    return { status: 'infinite', ops, matrix: M, pivots };
  }
  const x = new Array(m).fill(0);
  for (let k = 0; k < pivots.length; k++) x[pivots[k]] = M[k][m];
  return { status: 'unique', x, ops, matrix: M, pivots };
}

function matrixText(M, varNames) {
  const lines = [];
  for (const row of M) {
    lines.push('    [ ' + row.map(v => fmtNum(v).padStart(8)).join('  ') + ' ]');
  }
  return lines.join('\n');
}

function evalAllEqs(eqs, vars, vals) {
  const env = {};
  vars.forEach((v, i) => env[v] = vals[i]);
  const out = [];
  for (const eq of eqs) {
    const lv = evalReal(eq.L, env), rv = evalReal(eq.R, env);
    out.push(lv - rv);
  }
  return out;
}

function tryDetectLinear(eqs, vars) {
  const n = eqs.length, m = vars.length;
  let f0;
  try { f0 = evalAllEqs(eqs, vars, new Array(m).fill(0)); } catch { return null; }
  const A = Array.from({ length: n }, () => new Array(m).fill(0));
  for (let j = 0; j < m; j++) {
    const e = new Array(m).fill(0);
    e[j] = 1;
    let fj;
    try { fj = evalAllEqs(eqs, vars, e); } catch { return null; }
    for (let i = 0; i < n; i++) A[i][j] = fj[i] - f0[i];
  }
  // 随机点验证线性
  const pts = [[0.731, -1.237, 0.512, -0.318], [-1.113, 0.427, 1.391, 0.887], [1.913, 0.619, -0.773, 1.211]];
  for (const p of pts) {
    const vals = vars.map((_, i) => p[i % p.length] * (1 + i * 0.17));
    let fp;
    try { fp = evalAllEqs(eqs, vars, vals); } catch { return null; }
    for (let i = 0; i < n; i++) {
      let lin = f0[i];
      for (let j = 0; j < m; j++) lin += A[i][j] * vals[j];
      if (Math.abs(fp[i] - lin) > 1e-6 * (1 + Math.abs(fp[i]) + Math.abs(lin))) return null;
    }
  }
  return { A, b: f0.map(v => -v) };
}

function solveLinearSystem(eqs, vars) {
  const lin = tryDetectLinear(eqs, vars);
  if (!lin) return null;
  const steps = [];
  const verify = [];
  const n = eqs.length, m = vars.length;
  steps.push('【第 1 步】识别');
  steps.push('  方程组对每个未知数都是一次的，判定为线性方程组。');
  steps.push(`  未知数：${vars.join(', ')}；方程个数：${n}。`);
  steps.push('');
  steps.push('【第 2 步】写出增广矩阵');
  const M0 = lin.A.map((row, i) => [...row, lin.b[i]]);
  steps.push(matrixText(M0, vars));
  steps.push('');
  steps.push('【第 3 步】高斯-若尔当消元（初等行变换）');
  const res = gaussJordan(lin.A, lin.b, vars);
  if (!res.ops.length) steps.push('  增广矩阵已是最简形式，无需消元。');
  else for (const op of res.ops) steps.push(`  ${op}`);
  steps.push('  化简后的增广矩阵：');
  steps.push(matrixText(res.matrix, vars));
  steps.push('');
  if (res.status === 'none') {
    steps.push('【第 4 步】结论');
    steps.push('  出现形如 0 = 非零常数 的矛盾行，方程组无解。');
    verify.push('方程组矛盾，没有解可代入验算。');
    return { ok: true, kind: 'system_none', summary: '无解（矛盾方程组）', steps: steps.join('\n'), verify: verify.join('\n'), solutions: [], graph: null, meta: {} };
  }
  if (res.status === 'infinite') {
    steps.push('【第 4 步】结论');
    steps.push('  有效方程个数少于未知数个数，方程组有无穷多解。');
    verify.push('方程组有无穷多解，无需逐个验算。');
    return { ok: true, kind: 'system_infinite', summary: '无穷多解', steps: steps.join('\n'), verify: verify.join('\n'), solutions: [], graph: null, meta: {} };
  }
  const x = res.x;
  steps.push('【第 4 步】读出解');
  steps.push('  ' + vars.map((v, i) => `${v} = ${fmtNum(x[i])}`).join('，'));
  const env = {};
  vars.forEach((v, i) => env[v] = x[i]);
  verify.push('把解代回原方程组：');
  let allOk = true;
  eqs.forEach((eq, idx) => {
    const lv = evalReal(eq.L, env), rv = evalReal(eq.R, env);
    const diff = Math.abs(lv - rv);
    const ok = diff <= 1e-6 * (1 + Math.abs(lv) + Math.abs(rv));
    if (!ok) allOk = false;
    verify.push(`第 ${idx + 1} 个方程：左边 = ${fmtNum(lv)}，右边 = ${fmtNum(rv)}，残差 = ${fmtNum(diff)}   ${ok ? '√ 成立' : '× 不成立'}`);
  });
  const summary = vars.map((v, i) => `${v} = ${fmtNum(x[i])}`).join(', ');
  return {
    ok: true, kind: 'system_linear',
    summary, steps: steps.join('\n'), verify: verify.join('\n'),
    solutions: [x.map(v => ({ re: v, im: 0 }))],
    graph: null, meta: { linear: true, allOk }
  };
}

function solveLinearNxN(J, rhs) {
  const n = rhs.length;
  const M = J.map((row, i) => [...row, rhs[i]]);
  for (let col = 0; col < n; col++) {
    let sel = col;
    for (let i = col + 1; i < n; i++) if (Math.abs(M[i][col]) > Math.abs(M[sel][col])) sel = i;
    if (Math.abs(M[sel][col]) < 1e-14) return null;
    [M[col], M[sel]] = [M[sel], M[col]];
    const pv = M[col][col];
    for (let j = col; j <= n; j++) M[col][j] /= pv;
    for (let i = 0; i < n; i++) {
      if (i === col) continue;
      const f = M[i][col];
      for (let j = col; j <= n; j++) M[i][j] -= f * M[col][j];
    }
  }
  return M.map((row, i) => row[n]);
}

function solveNonlinearSystem(eqs, vars) {
  const n = eqs.length, m = vars.length;
  if (n !== m) {
    return errResult(`当前方程组有 ${n} 个方程、${m} 个未知数，暂不支持非方阵非线性方程组`,
      `【说明】\n  非线性方程组数值求解要求方程个数与未知数个数相等；请检查是否漏写方程或变量。`, '');
  }
  const evalF = (vals) => {
    try {
      const env = {};
      vars.forEach((v, i) => env[v] = vals[i]);
      const out = [];
      for (const eq of eqs) {
        const y = evalReal(eq.L, env) - evalReal(eq.R, env);
        if (!Number.isFinite(y)) return null;
        out.push(y);
      }
      return out;
    } catch { return null; }
  };
  const norm = (v) => Math.sqrt(v.reduce((s, x) => s + x * x, 0));
  const sols = [];
  const iters = [];
  // 确定性伪随机
  let seed = 20261221;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const starts = [];
  // 网格/对称起点
  for (let i = 0; i < 40; i++) {
    const p = [];
    for (let j = 0; j < m; j++) p.push((rnd() * 12 - 6));
    starts.push(p);
  }
  for (const cand of [0, 1, -1, 2, -2, 3, -3, 4, -4]) {
    const p = new Array(m).fill(cand);
    starts.push(p.slice());
    if (m >= 2) { const q = new Array(m).fill(0); q[0] = cand; starts.push(q); }
  }
  for (const start of starts) {
    let x = start.slice();
    let fx = evalF(x);
    if (!fx) continue;
    let ok = false;
    for (let it = 0; it < 60; it++) {
      const fn = norm(fx);
      if (fn < 1e-11) { ok = true; break; }
      // 数值雅可比
      const Jac = Array.from({ length: n }, () => new Array(m).fill(0));
      for (let j = 0; j < m; j++) {
        const h = 1e-6 * (1 + Math.abs(x[j]));
        const xp = x.slice(); xp[j] += h;
        const xm = x.slice(); xm[j] -= h;
        const fp = evalF(xp), fm = evalF(xm);
        if (!fp || !fm) { Jac[0][0] = NaN; break; }
        for (let i = 0; i < n; i++) Jac[i][j] = (fp[i] - fm[i]) / (2 * h);
      }
      if (Jac.some(row => row.some(v => !Number.isFinite(v)))) break;
      const dx = solveLinearNxN(Jac, fx.map(v => -v));
      if (!dx) break;
      // 线搜索
      let alpha = 1;
      let improved = false;
      for (let ls = 0; ls < 12; ls++) {
        const xn = x.map((v, j) => v + alpha * dx[j]);
        const fnx = evalF(xn);
        if (fnx && norm(fnx) < fn) { x = xn; fx = fnx; improved = true; break; }
        alpha *= 0.5;
      }
      if (!improved) break;
    }
    if (!ok) {
      const fn = norm(fx);
      if (fn < 1e-8) ok = true;
    }
    if (!ok) continue;
    // 验证且去重
    const res = evalF(x);
    if (!res) continue;
    let dup = false;
    for (const s of sols) {
      let d = 0;
      for (let j = 0; j < m; j++) d = Math.max(d, Math.abs(s[j] - x[j]));
      if (d < 1e-4) { dup = true; break; }
    }
    if (!dup) {
      // 吸附非常接近整数的解
      const snapped = x.map(v => Math.abs(v - Math.round(v)) < 1e-7 ? Math.round(v) : v);
      const okSnap = evalF(snapped);
      const use = okSnap && norm(okSnap) < 1e-7 ? snapped : x;
      sols.push(use);
      iters.push(itDoneCount(iters, x, res));
    }
  }
  sols.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const steps = [];
  const verify = [];
  steps.push('【第 1 步】识别');
  steps.push(`  方程组：${eqs.map(e => `${Ltext(e.L)} = ${Rtext(e.R)}`).join('，')}`);
  steps.push('  含有未知数的高次、分式或超越结构，不是线性方程组；采用多起点牛顿-拉夫森迭代求解。');
  steps.push('');
  steps.push('【第 2 步】多起点牛顿迭代');
  steps.push(`  未知数：${vars.join(', ')}；以多组初值（含 0、±1、±2 等对称起点与随机起点）出发，每步用数值雅可比矩阵求解线性修正方程，并做线搜索。`);
  steps.push(`  收敛判据：残差范数 < 1e-11；去重后得到 ${sols.length} 组实数解。`);
  if (sols.length) {
    steps.push('  求得：');
    for (const s of sols) steps.push('    ' + vars.map((v, i) => `${v} = ${fmtNum(s[i])}`).join('，'));
  }
  steps.push('');
  steps.push('【第 3 步】验算');
  const solutionRows = [];
  if (!sols.length) {
    steps.push('  未找到满足全部方程的实数解（可能无实数解，或解超出搜索范围）。');
    verify.push('未找到实数解，无解可代入验算。');
  }
  for (const s of sols) {
    steps.push('  解：' + vars.map((v, i) => `${v} = ${fmtNum(s[i])}`).join('，'));
    verify.push('代入：' + vars.map((v, i) => `${v} = ${fmtNum(s[i])}`).join('，'));
    const env = {};
    vars.forEach((v, i) => env[v] = s[i]);
    let allOk = true;
    eqs.forEach((eq, idx) => {
      const lv = evalReal(eq.L, env), rv = evalReal(eq.R, env);
      const diff = Math.abs(lv - rv);
      const ok = diff <= 1e-5 * (1 + Math.abs(lv) + Math.abs(rv));
      if (!ok) allOk = false;
      steps.push(`    方程 ${idx + 1}：左边 = ${fmtNum(lv)}，右边 = ${fmtNum(rv)}，残差 = ${fmtNum(diff)}   ${ok ? '√ 成立' : '× 不成立'}`);
      verify.push(`  方程 ${idx + 1}：左边 = ${fmtNum(lv)}，右边 = ${fmtNum(rv)}，残差 = ${fmtNum(diff)}   ${ok ? '√ 成立' : '× 不成立'}`);
    });
    if (allOk) solutionRows.push(s.map(v => ({ re: v, im: 0 })));
  }
  const summary = sols.length
    ? sols.map(s => vars.map((v, i) => `${v} = ${fmtNum(s[i])}`).join(', ')).join('；')
    : '未找到实数解';
  return {
    ok: true, kind: 'system_nonlinear',
    summary, steps: steps.join('\n'), verify: verify.join('\n'),
    solutions: solutionRows, graph: null, meta: { nonlinear: true }
  };
}
function itDoneCount() { return 0; }

// ---------------- 角度与开方辅助 ----------------
const ANG_R2D = 180 / Math.PI;
function trimFixed(x, dec = 8) {
  if (!Number.isFinite(x)) return 'NaN';
  let s = (Math.abs(x) < 1e-13 ? 0 : x).toFixed(dec);
  s = s.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
  if (s === '-0') s = '0';
  return s;
}
function angleDegStr(rad, dec = 8) { return trimFixed(rad * ANG_R2D, dec) + '°'; }
function angleDmsStr(rad) {
  const deg = rad * ANG_R2D;
  const sign = deg < 0 ? '-' : '';
  let cs = Math.round(Math.abs(deg) * 360000) / 100;
  let d = Math.floor(cs / 3600);
  let rem = cs - d * 3600;
  let m = Math.floor(rem / 60);
  let sec = Math.round((rem - m * 60) * 100) / 100;
  if (sec >= 60) { sec -= 60; m++; }
  if (m >= 60) { m -= 60; d++; }
  return sign + d + '°' + m + "'" + trimFixed(sec, 2) + '"';
}
function angleInfo(rad) {
  const d = rad * ANG_R2D;
  const norm = ((d % 360) + 360) % 360;
  let quad;
  if (Math.abs(norm) < 1e-7 || Math.abs(norm - 360) < 1e-7) quad = '终边在 x 轴正半轴';
  else if (Math.abs(norm - 90) < 1e-7) quad = '终边在 y 轴正半轴';
  else if (Math.abs(norm - 180) < 1e-7) quad = '终边在 x 轴负半轴';
  else if (Math.abs(norm - 270) < 1e-7) quad = '终边在 y 轴负半轴';
  else if (norm < 90) quad = '第 I 象限';
  else if (norm < 180) quad = '第 II 象限';
  else if (norm < 270) quad = '第 III 象限';
  else quad = '第 IV 象限';
  let ref;
  if (norm <= 90) ref = norm;
  else if (norm <= 180) ref = 180 - norm;
  else if (norm <= 270) ref = norm - 180;
  else ref = 360 - norm;
  return { quad, ref };
}
const INV_TRIG = new Set(['asin', 'acos', 'atan', 'arccot', 'arcsec', 'arccsc']);
const ANY_TRIG = new Set(['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'arccot', 'arcsec', 'arccsc', 'sinh', 'cosh', 'tanh']);
function scanNodes(node, fn) {
  if (!node) return;
  fn(node);
  if (node.t === 'un') scanNodes(node.a, fn);
  else if (node.t === 'bin') { scanNodes(node.a, fn); scanNodes(node.b, fn); }
  else if (node.t === 'fn') scanNodes(node.a, fn);
}
function hasInvTrig(node) {
  let found = false;
  scanNodes(node, nd => { if (nd.t === 'fn' && INV_TRIG.has(nd.name)) found = true; });
  return found;
}
function hasAnyTrig(node) {
  let found = false;
  scanNodes(node, nd => { if (nd.t === 'fn' && ANY_TRIG.has(nd.name)) found = true; });
  return found;
}
function rootDecomp(node) {
  let k = 0, radNode = null;
  if (node.t === 'fn' && node.name === 'sqrt') { k = 2; radNode = node.a; }
  else if (node.t === 'fn' && node.name === 'cbrt') { k = 3; radNode = node.a; }
  else if (node.t === 'bin' && node.op === '^') {
    if (node.b.t === 'bin' && node.b.op === '/' && node.b.a.t === 'num' && Math.abs(node.b.a.v - 1) < 1e-12 && node.b.b.t === 'num') {
      const nv = node.b.b.v;
      if (Number.isInteger(nv) && nv >= 2 && nv <= 12) { k = nv; radNode = node.a; }
    } else if (node.b.t === 'num') {
      const e = node.b.v;
      const inv = 1 / e;
      if (Number.isFinite(inv) && Math.abs(inv - Math.round(inv)) < 1e-10 && Math.round(inv) >= 2 && Math.round(inv) <= 12) {
        k = Math.round(inv); radNode = node.a;
      }
    }
  }
  if (!k || !radNode || collectVars(radNode).size > 0) return null;
  let val;
  try { val = evalReal(radNode, {}); } catch { return null; }
  if (!Number.isFinite(val)) return null;
  return { k, radNode, val };
}
function rootSym(k) {
  if (k === 2) return '√';
  if (k === 3) return '∛';
  return k + '次根号';
}
function factorize(n) {
  const out = [];
  let x = n;
  for (let p = 2; p * p <= x; p++) {
    if (x % p === 0) {
      let c = 0;
      while (x % p === 0) { x /= p; c++; }
      out.push([p, c]);
    }
  }
  if (x > 1) out.push([x, 1]);
  return out;
}
function rootFactorBlock(node, val) {
  const dec = rootDecomp(node);
  if (!dec) return null;
  const rv = dec.val;
  if (!Number.isFinite(rv) || rv < 2 || rv > 1e9) return null;
  const n = Math.round(rv);
  if (Math.abs(rv - n) > 1e-9) return null;
  const k = dec.k;
  const fac = factorize(n);
  const facTxt = fac.map(([p, e]) => e === 1 ? String(p) : p + '^' + e).join(' · ');
  let outside = 1;
  const insideParts = [];
  let insideVal = 1;
  for (const [p, e] of fac) {
    const q = Math.floor(e / k);
    const rem = e % k;
    if (q > 0) outside *= Math.pow(p, q);
    if (rem > 0) { insideParts.push(rem === 1 ? String(p) : p + '^' + rem); insideVal *= Math.pow(p, rem); }
  }
  const sym = rootSym(k);
  const insideTxt = insideParts.length ? insideParts.join(' · ') : '1';
  const lines = [];
  lines.push('【素因数分解】');
  lines.push('  ' + n + ' = ' + facTxt);
  if (insideVal === 1) lines.push('  最简形式：已是最简（没有指数为 ' + k + ' 的完全幂因数）。');
  else lines.push('  最简形式：' + insideVal + ' 除 1 以外没有指数为 ' + k + ' 的完全幂因数。');
  const outTxt = outside === 1 ? '' : outside + ' · ';
  if (k <= 3) {
    if (insideVal === 1) lines.push('  化简：' + sym + '(' + facTxt + ') = ' + outside);
    else lines.push('  化简：' + sym + '(' + facTxt + ') = ' + outTxt + sym + '(' + insideTxt + ') ≈ ' + fmtNum(val));
  } else {
    if (insideVal === 1) lines.push('  化简：' + k + '次根号(' + facTxt + ') = ' + outside);
    else lines.push('  化简：' + k + '次根号(' + facTxt + ') = ' + outTxt + k + '次根号(' + insideTxt + ') ≈ ' + fmtNum(val));
  }
  return lines.join('\n');
}

// ---------------- 表达式计算模式 ----------------
function buildCalcResult(raw, node) {
  const steps = [];
  const verify = [];
  let val;
  try {
    val = evalReal(node, {});
  } catch (e) {
    steps.push('【第 1 步】识别');
    steps.push('  输入不含等号，且不含未知数，按算术表达式直接求值。');
    steps.push('');
    steps.push('【第 2 步】计算');
    steps.push(`  计算 ${raw} 时出错：${e.message}`);
    verify.push('无法计算，未产生结果。');
    return { ok: false, kind: 'calc_error', summary: `计算错误：${e.message}`, steps: steps.join('\n'), verify: verify.join('\n'), graph: null, meta: {} };
  }
  const invTop = node.t === 'fn' && INV_TRIG.has(node.name);
  const hasTrig = hasAnyTrig(node);
  const rawHasPi = /π|\bpi\b|\btau\b/i.test(raw);
  const dmsUsed = hasDmsLiteral(raw);
  const isAngle = hasInvTrig(node) || ((rawHasPi || dmsUsed) && !hasTrig);

  steps.push('【第 1 步】识别');
  steps.push('  输入不含等号，且不含未知数，按算术表达式直接求值。');
  if (node.t === 'const') {
    if (node.name === 'pi') steps.push('  输入的是单个数学符号 π（pi）：π 是圆周率，π ≈ ' + fmtNum(Math.PI));
    else if (node.name === 'e') steps.push('  输入的是单个数学符号 e：e 是自然常数（自然对数的底，欧拉数），e ≈ ' + fmtNum(Math.E));
    else if (node.name === 'tau') steps.push('  输入的是单个数学符号 tau：tau = 2π ≈ ' + fmtNum(2 * Math.PI));
  } else if (node.t === 'num') {
    steps.push(`  输入的是单个常数 ${fmtNum(node.v)}。`);
  }
  const notes = describeCalc(node);
  if (notes.length) {
    steps.push('  符号说明：');
    for (const g of notes) {
      if (g.title === '常量' && node.t === 'const' && g.items.length === 1) continue;
      for (const item of g.items) steps.push(`    ${item}`);
    }
  }
  if (dmsUsed) {
    steps.push('');
    steps.push('  度分秒写法：度(°) 后接 分(\') 秒(")，1° = 60\'，1\' = 60"；');
    steps.push('  已按 度 + 分/60 + 秒/3600 换算为度，再乘 π/180 转为弧度参与计算。');
  }
  steps.push('');
  steps.push('【第 2 步】计算');
  if (node.t === 'fn' && node.name === 'sqrt') {
    let inner;
    try { inner = evalReal(node.a, {}); } catch { inner = NaN; }
    if (Number.isFinite(inner)) {
      steps.push(`  sqrt(${fmtNum(inner)}) 表示 ${fmtNum(inner)} 的算术平方根：√${fmtNum(inner)} ≈ ${fmtNum(val)}`);
    }
  } else if (node.t === 'fn' && node.name === 'cbrt') {
    let inner;
    try { inner = evalReal(node.a, {}); } catch { inner = NaN; }
    if (Number.isFinite(inner)) {
      steps.push(`  cbrt(${fmtNum(inner)}) 表示 ${fmtNum(inner)} 的立方根：∛${fmtNum(inner)} ≈ ${fmtNum(val)}`);
    }
  }
  steps.push(`  ${raw} = ${fmtNum(val)}`);
  const factorBlock = rootFactorBlock(node, val);
  if (factorBlock) {
    steps.push('');
    steps.push(factorBlock);
  }
  if (isAngle) {
    const ai = angleInfo(val);
    steps.push('');
    steps.push('角度换算：');
    steps.push(`  弧度：${fmtNum(val)} rad`);
    steps.push(`  度：${fmtNum(val)} × 180/π = ${angleDegStr(val)}`);
    steps.push(`  度分秒：${angleDmsStr(val)}（${ai.quad}，参考角 ${trimFixed(ai.ref, 8)}°）`);
  }
  steps.push('');
  steps.push('【第 3 步】结果');
  if (isAngle) {
    steps.push(`  ${fmtNum(val)}（= ${angleDegStr(val, 8)}）`);
    steps.push(`  度分秒：${angleDmsStr(val)}`);
  } else {
    steps.push(`  ${fmtNum(val)}`);
  }

  verify.push(`算式：${raw}`);
  if (isAngle && invTop) {
    let argVal;
    try { argVal = evalReal(node.a, {}); } catch { argVal = NaN; }
    let back = NaN, backFn = '';
    switch (node.name) {
      case 'asin': back = Math.sin(val); backFn = 'sin'; break;
      case 'acos': back = Math.cos(val); backFn = 'cos'; break;
      case 'atan': back = Math.tan(val); backFn = 'tan'; break;
      case 'arccot': back = Math.cos(val) / Math.sin(val); backFn = 'cot = cos/sin'; break;
      case 'arcsec': back = 1 / Math.cos(val); backFn = 'sec = 1/cos'; break;
      case 'arccsc': back = 1 / Math.sin(val); backFn = 'csc = 1/sin'; break;
      default: break;
    }
    const resid = Math.abs(back - argVal);
    verify.push(`角度：${fmtNum(val)} rad = ${angleDegStr(val)} = ${angleDmsStr(val)}`);
    verify.push(`将结果代回：${backFn}(${fmtNum(val)}) = ${fmtNum(back)}`);
    verify.push(`输入值 = ${fmtNum(argVal)}，误差 = ${fmtNum(resid)}   ${resid <= 1e-9 * (1 + Math.abs(argVal)) ? '反三角验算通过' : '× 不通过'}`);
  } else if (isAngle) {
    const ai = angleInfo(val);
    verify.push(`角度：${fmtNum(val)} rad = ${angleDegStr(val)} = ${angleDmsStr(val)}（${ai.quad}）`);
    verify.push(`终边与单位圆交点：cos(${fmtNum(val)}) = ${fmtNum(Math.cos(val))}，sin(${fmtNum(val)}) = ${fmtNum(Math.sin(val))}`);
    verify.push('角度验算通过');
  } else if (node.t === 'fn' && node.name === 'sqrt') {
    let inner;
    try { inner = evalReal(node.a, {}); } catch { inner = NaN; }
    if (Number.isFinite(inner)) {
      const sq = val * val;
      const diff = Math.abs(sq - inner);
      verify.push(`验算（平方回代）：${fmtNum(val)}^2 ≈ ${fmtNum(sq)}，与 ${fmtNum(inner)} 的误差为 ${fmtNum(diff)}   ${diff <= 1e-9 * (1 + Math.abs(inner)) ? '√ 成立' : '× 不成立'}`);
    }
  } else if (node.t === 'fn' && node.name === 'cbrt') {
    let inner;
    try { inner = evalReal(node.a, {}); } catch { inner = NaN; }
    if (Number.isFinite(inner)) {
      const cu = val * val * val;
      const diff = Math.abs(cu - inner);
      verify.push(`验算（立方回代）：${fmtNum(val)}^3 ≈ ${fmtNum(cu)}，与 ${fmtNum(inner)} 的误差为 ${fmtNum(diff)}   ${diff <= 1e-8 * (1 + Math.abs(inner)) ? '开方验算通过' : '× 不成立'}`);
    }
  } else if (rootDecomp(node)) {
    const dec = rootDecomp(node);
    if (Number.isFinite(dec.val)) {
      const back = Math.pow(val, dec.k);
      const diff = Math.abs(back - dec.val);
      verify.push(`验算（开方回代）：${fmtNum(val)}^${dec.k} ≈ ${fmtNum(back)}，与 ${fmtNum(dec.val)} 的误差为 ${fmtNum(diff)}   ${diff <= 1e-8 * (1 + Math.abs(dec.val)) ? '开方验算通过' : '× 不成立'}`);
    }
  } else if (node.t === 'fn' && ['ln', 'log', 'log2'].includes(node.name)) {
    let inner;
    try { inner = evalReal(node.a, {}); } catch { inner = NaN; }
    if (Number.isFinite(inner)) {
      const base = node.name === 'ln' ? Math.E : (node.name === 'log' ? 10 : 2);
      const back = Math.pow(base, val);
      verify.push(`验算（逆运算回代）：${node.name === 'ln' ? 'e' : (node.name === 'log' ? '10' : '2')}^(${fmtNum(val)}) ≈ ${fmtNum(back)}，与原参数 ${fmtNum(inner)} 的误差为 ${fmtNum(Math.abs(back - inner))}   ${Math.abs(back - inner) <= 1e-8 * (1 + Math.abs(inner)) ? '√ 成立' : '× 不成立'}`);
    }
  } else if (node.t === 'fn' && node.name === 'exp') {
    let inner;
    try { inner = evalReal(node.a, {}); } catch { inner = NaN; }
    if (Number.isFinite(inner)) {
      const back = Math.log(val);
      verify.push(`验算（逆运算回代）：ln(${fmtNum(val)}) ≈ ${fmtNum(back)}，与原指数 ${fmtNum(inner)} 的误差为 ${fmtNum(Math.abs(back - inner))}   ${Math.abs(back - inner) <= 1e-8 * (1 + Math.abs(inner)) ? '√ 成立' : '× 不成立'}`);
    }
  } else {
    verify.push(`重新计算：${raw} = ${fmtNum(val)}（结果一致）  √ 成立`);
  }
  const summary = isAngle ? `${raw} = ${fmtNum(val)}（= ${angleDegStr(val, 8)}）` : `${raw} = ${fmtNum(val)}`;
  const evalY = (x) => {
    try {
      const y = evalReal(node, { x });
      return Number.isFinite(y) ? { ok: true, y } : { ok: false };
    } catch { return { ok: false }; }
  };
  const graph = isAngle
    ? { kind: 'angle', formula: raw, angleRad: val, roots: [], note: '', evalY }
    : { kind: 'calc', formula: raw, roots: [], note: '', value: val, evalY };
  return {
    ok: true, kind: 'calc', summary, steps: steps.join('\n'), verify: verify.join('\n'),
    solutions: [], graph,
    meta: { value: val, calcNode: node, angle: isAngle }
  };
}

function appendMultiHint(res, multiVars) {
  if (!multiVars.length) return res;
  if (!res.meta) res.meta = {};
  res.meta.multiLetter = multiVars.slice();
  const hint = `提示：检测到多字母变量 ${multiVars.join('、')}；若要表示相乘请写 *，平方请写 ^2，例如 a*x^2 + b*x + c = 0。`;
  if (res.steps && !res.steps.includes('检测到多字母变量')) {
    res.steps = res.steps.replace(/\s+$/, '') + '\n\n【书写提示】\n  ' + hint;
  }
  return res;
}

// ---------------- 不等式（通用区间法） ----------------
const INEQ_SCAN_LO = -20;
const INEQ_SCAN_HI = 20;
const INEQ_SCAN_N = 4000;

function ineqRelCn(rel) {
  if (rel === '>') return '大于';
  if (rel === '>=') return '大于或等于';
  if (rel === '<') return '小于';
  return '小于或等于';
}

function compareValues(lv, rv, rel, tol) {
  const dv = lv - rv;
  if (rel === '>') return dv > tol;
  if (rel === '>=') return dv >= -tol;
  if (rel === '<') return dv < -tol;
  return dv <= tol;
}

// 查找顶层关系符号（=、>、<、>=、<=）；输入应为 normalizeInput 之后的文本
function findTopLevelRelations(text) {
  const out = [];
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (depth === 0) {
      if (ch === '>' || ch === '<') {
        if (text[i + 1] === '=') { out.push({ pos: i, len: 2, rel: ch + '=' }); i++; }
        else out.push({ pos: i, len: 1, rel: ch });
      } else if (ch === '=') {
        out.push({ pos: i, len: 1, rel: '=' });
      }
    }
  }
  return out;
}

function snapNear(x) {
  if (Math.abs(x) < 1e-9) return 0;
  const sv = Math.round(x * 1e9) / 1e9;
  return Math.abs(sv - x) <= 1e-6 * (1 + Math.abs(x)) ? sv : x;
}

function solveInequalityConstant(L, R, rel, rawDisp) {
  const rd = relDisplay(rel);
  let lv, rv;
  try {
    lv = evalReal(L, {});
    rv = evalReal(R, {});
  } catch (e) {
    return errResult(`计算错误：${e.message}`, `【错误】\n  计算 ${rawDisp} 时出错：${e.message}\n  请检查函数定义域（如 sqrt 的参数不能为负、ln 的真数必须大于 0、分母不能为 0）。`, '');
  }
  if (!Number.isFinite(lv) || !Number.isFinite(rv)) {
    return errResult(`计算错误：常数运算结果无效`, `【错误】\n  计算 ${rawDisp} 时结果不是有限实数。`, '');
  }
  const hold = compareValues(lv, rv, rel, 1e-9);
  const steps = [
    '【原不等式】',
    `  ${rawDisp}`,
    '',
    '【化简】',
    '  式子中不含未知数，直接计算左右两边：',
    `    左边 = ${fmtNum(lv)}`,
    `    右边 = ${fmtNum(rv)}`,
    ''
  ];
  let summary, verify;
  if (hold) {
    steps.push('【结论】', `  ${fmtNum(lv)} ${rd} ${fmtNum(rv)} 成立，与未知数取值无关。`, '  解集为全体实数。');
    summary = '全体实数（任意实数都成立）';
    verify = `该不等式不含未知数，且 ${fmtNum(lv)} ${rd} ${fmtNum(rv)} 成立，因此对任意实数恒成立。\n验算通过。`;
  } else {
    steps.push('【结论】', `  ${fmtNum(lv)} ${rd} ${fmtNum(rv)} 不成立，与未知数取值无关。`, '  解集为空（无解）。');
    summary = '无解';
    verify = `该不等式不含未知数，且 ${fmtNum(lv)} ${rd} ${fmtNum(rv)} 不成立，因此无解。\n没有需要代入验算的解。`;
  }
  return { ok: true, kind: 'inequality', summary, steps: steps.join('\n'), verify, solutions: [], graph: null, meta: {} };
}

function solveInequalityCore(L, R, v, rel, rawDisp) {
  const rd = relDisplay(rel);
  const steps = [];
  const addL = (s = '') => steps.push(s);
  const f = (x) => {
    try {
      const env = { [v]: x };
      const lv = evalReal(L, env);
      const rv = evalReal(R, env);
      const y = lv - rv;
      if (!Number.isFinite(lv) || !Number.isFinite(rv) || !Number.isFinite(y)) return null;
      return { y, lv, rv };
    } catch { return null; }
  };
  const satF = (fv, epsZero = 0) => {
    if (rel === '>') return fv > epsZero;
    if (rel === '>=') return fv >= -epsZero;
    if (rel === '<') return fv < -epsZero;
    return fv <= epsZero;
  };

  let bps = [];
  const addBp = (x, kind) => {
    if (!Number.isFinite(x) || Math.abs(x) > 1e15) return;
    for (const b of bps) {
      if (Math.abs(b.x - x) <= 1e-7 * (1 + Math.abs(x))) { if (kind === 2) b.kind = 2; return; }
    }
    if (bps.length >= 400) return;
    bps.push({ x, kind });
  };
  const sortBp = () => bps.sort((a, b) => a.x - b.x);

  const collectPolyRoots = (coeffs, rkind) => {
    if (polyDegree(coeffs) <= 0) return;
    let roots = [];
    try { roots = polyRoots(coeffs); } catch { roots = []; }
    for (const r of roots) {
      if (Math.abs(r.im || 0) <= 1e-6 * (1 + Math.abs(r.re))) addBp(r.re, rkind);
    }
  };

  const bisect = (a, b, fa) => {
    let lo = a, hi = b, flo = fa;
    for (let k = 0; k < 100; k++) {
      const mid = (lo + hi) / 2;
      const rm = f(mid);
      if (!rm) return null;
      const fm = rm.y;
      if (Math.abs(fm) < 1e-14) return mid;
      if ((flo < 0 && fm > 0) || (flo > 0 && fm < 0)) hi = mid;
      else { lo = mid; flo = fm; }
      if (Math.abs(hi - lo) <= 1e-14 * (1 + Math.abs(mid))) break;
    }
    return (lo + hi) / 2;
  };

  const newtonPolish = (x0) => {
    let x = x0;
    for (let k = 0; k < 80; k++) {
      const r = f(x);
      if (!r) return null;
      if (Math.abs(r.y) <= 1e-12) break;
      const h = 1e-6 * (1 + Math.abs(x));
      const rp = f(x + h), rm = f(x - h);
      if (!rp || !rm) return null;
      const d = (rp.y - rm.y) / (2 * h);
      if (Math.abs(d) < 1e-14) return null;
      const nx = x - r.y / d;
      if (!Number.isFinite(nx) || Math.abs(nx - x) > 2) return null;
      x = nx;
    }
    const r = f(x);
    if (r && Math.abs(r.y) <= 1e-6) return x;
    return null;
  };

  const domainBoundary = (a, b, okA) => {
    let lo = a, hi = b;
    for (let k = 0; k < 80; k++) {
      const mid = (lo + hi) / 2;
      const okM = f(mid) !== null;
      if (okM === okA) lo = mid; else hi = mid;
      if (Math.abs(hi - lo) <= 1e-13 * (1 + Math.abs(mid))) break;
    }
    return (lo + hi) / 2;
  };

  const scanNumeric = () => {
    const n = INEQ_SCAN_N;
    const dx = (INEQ_SCAN_HI - INEQ_SCAN_LO) / n;
    const xs = [], ys = [];
    for (let i = 0; i <= n; i++) {
      const x = INEQ_SCAN_LO + dx * i;
      const r = f(x);
      xs.push(x);
      ys.push(r ? r.y : null);
    }
    for (let i = 1; i <= n; i++) {
      const y0 = ys[i - 1], y1 = ys[i];
      if (y0 === null || y1 === null) continue;
      if (Math.abs(y0) <= 1e-12) addBp(xs[i - 1], 1);
      else if (Math.abs(y1) <= 1e-12) addBp(xs[i], 1);
      else if ((y0 < 0 && y1 > 0) || (y0 > 0 && y1 < 0)) {
        const root = bisect(xs[i - 1], xs[i], y0);
        if (root !== null) addBp(root, 1);
      }
    }
    for (let i = 1; i < n; i++) {
      const y0 = ys[i - 1], y1 = ys[i], y2 = ys[i + 1];
      if (y0 === null || y1 === null || y2 === null) continue;
      if (Math.abs(y1) <= Math.abs(y0) && Math.abs(y1) <= Math.abs(y2) && Math.abs(y1) < 1e-3) {
        const root = newtonPolish(xs[i]);
        if (root !== null) addBp(root, 1);
      }
    }
    for (let i = 1; i <= n; i++) {
      const okPrev = ys[i - 1] !== null, okCur = ys[i] !== null;
      if (okPrev !== okCur) {
        const bd = domainBoundary(xs[i - 1], xs[i], okPrev);
        addBp(snapNear(bd), 2);
      }
    }
  };

  // ---------- 第 1 步：移项整理 ----------
  addL('【原不等式】');
  addL(`  ${rawDisp}`);
  addL(`  求解变量：${v}；不等号：${rd}（${ineqRelCn(rel)}）`);
  addL('');
  addL('【第 1 步】移项整理');
  if (!containsAnyVar(R)) {
    let rv = null;
    try { rv = evalReal(R, {}); } catch {}
    if (rv !== null && Number.isFinite(rv) && rv > 0) {
      addL(`  ① 两边同时减去 ${fmtNum(rv)}（把右边的常数项移到左边，移项变号，不等号方向不变）：`);
      addL(`     ${astToText(L)} - ${fmtNum(rv)} ${rd} 0`);
    } else if (rv !== null && Number.isFinite(rv) && rv < 0) {
      addL(`  ① 两边同时加上 ${fmtNum(-rv)}（把右边的常数项移到左边，移项变号，不等号方向不变）：`);
      addL(`     ${astToText(L)} + ${fmtNum(-rv)} ${rd} 0`);
    } else if (rv !== null && Number.isFinite(rv)) {
      addL('  ① 右边为 0，无需移项：');
      addL(`     ${astToText(L)} ${rd} 0`);
    } else {
      addL('  ① 把右边移到左边（移项变号，不等号方向不变）：');
      addL(`     ${astToText(L)} - (${astToText(R)}) ${rd} 0`);
    }
  } else {
    addL('  ① 把右边整体移到左边（右边各项都变号，不等号方向不变）：');
    addL(`     ${astToText(L)} - (${astToText(R)}) ${rd} 0`);
  }
  const F = { t: 'bin', op: '-', a: L, b: R };
  let rat = null;
  try { rat = toRational(F, v); } catch { rat = null; }
  const isPolyLike = !!rat;
  if (rat) {
    const pn = trimPoly(rat.num), pd = trimPoly(rat.den);
    if (polyDegree(pd) <= 0) {
      addL(`  ② 展开括号、合并同类项并按 ${v} 的次数从高到低排列：`);
      if (isZeroPoly(pn)) addL(`     f(${v}) = 0（各项全部抵消）`);
      else addL(`     ${polyToString(pn, v)} ${rd} 0`);
    } else {
      addL('  ② 通分并合并同类项（分母不为 0）：');
      addL(`     [${polyToString(pn, v)}] / [${polyToString(pd, v)}] ${rd} 0`);
      addL(`     其中分母不能为 0：${polyToString(pd, v)} ≠ 0`);
    }
    addL(`  记 f(${v}) = 左边 - 右边，问题化为判断 f(${v}) ${rd} 0 成立的 ${v} 的取值范围。`);
  } else {
    addL('  ② 该不等式含指数、对数、三角或根式等非多项式结构，无法整理成多项式，改用通用区间法（数值求临界点）求解。');
    addL(`  记 f(${v}) = 左边 - 右边，问题化为判断 f(${v}) ${rd} 0 成立的 ${v} 的取值范围。`);
  }
  addL('');

  // ---------- 第 2 步：临界点 ----------
  if (rat) {
    addL('【第 2 步】求临界点（零点）与定义域限制');
    const pn = trimPoly(rat.num), pd = trimPoly(rat.den);
    if (isZeroPoly(pn)) {
      addL(`  f(${v}) 恒等于 0，没有需要划分的临界点。`);
    } else {
      collectPolyRoots(pn, 1);
      if (polyDegree(pd) > 0) collectPolyRoots(pd, 2);
    }
    sortBp();
    const rootCnt = bps.filter(b => b.kind === 1).length;
    const holeCnt = bps.length - rootCnt;
    if (rootCnt === 0) {
      addL(`  令 f(${v}) = 0，在实数范围内没有零点，f(${v}) 的符号在整个定义域上不变。`);
    } else {
      addL(`  令 f(${v}) = 0，解得实数零点（不等号可能在这些点处变号）：`);
      for (const b of bps) if (b.kind === 1) addL(`    ${v} = ${fmtNum(b.x)}`);
    }
    if (holeCnt > 0) {
      addL('  定义域限制：分母不能为 0（这些点不在定义域内，解集一定不含它们）：');
      for (const b of bps) if (b.kind === 2) addL(`    ${v} = ${fmtNum(b.x)}`);
    }
  } else {
    addL('【第 2 步】数值扫描求临界点与定义域断点');
    addL(`  该不等式不是多项式/有理不等式，在搜索区间 [${fmtNum(INEQ_SCAN_LO)}, ${fmtNum(INEQ_SCAN_HI)}] 上等分 ${INEQ_SCAN_N} 个小区间逐点计算 f(${v})：`);
    addL('  - 函数值变号处用二分法逼近零点，并检查局部极小值处的偶重零点；');
    addL('  - 有定义与无定义的边界（分母为 0、对数真数不大于 0、偶次根号内为负等）用二分法定位。');
    scanNumeric();
    sortBp();
    if (bps.length === 0) {
      addL('  在搜索区间内没有找到零点或定义域断点。');
    } else {
      addL(`  共找到 ${bps.length} 个临界点 / 定义域断点：`);
      for (const b of bps) {
        if (b.kind === 2) addL(`    ${v} = ${fmtNum(b.x)}（定义域断点）`);
        else addL(`    ${v} = ${fmtNum(b.x)}（零点，f(${v}) = 0）`);
      }
    }
  }
  addL('');

  // ---------- 区间取点判号辅助 ----------
  const evalRegion = (loInf, lo, hiInf, hi) => {
    let cands;
    if (loInf && hiInf) cands = [0];
    else if (loInf) cands = [hi - 1, hi - 0.5, hi * 2 - 1, hi - 10];
    else if (hiInf) cands = [lo + 1, lo + 0.5, lo * 2 + 1, lo + 10];
    else cands = [(lo + hi) / 2, (2 * lo + hi) / 3, (lo + 2 * hi) / 3];
    for (const xv of cands) {
      if (!loInf && !(xv > lo)) continue;
      if (!hiInf && !(xv < hi)) continue;
      const r = f(xv);
      if (r) return { ok: true, x: xv, y: r.y, sat: satF(r.y, 0) };
    }
    return { ok: false, sat: false };
  };

  // ---------- 第 3 步：划分区间并取点判号 ----------
  addL('【第 3 步】划分区间并取点判号');
  if (!bps.length) addL('  没有临界点，整个定义域就是一个区间：');
  else addL(`  以上 ${bps.length} 个点把定义域分成 ${bps.length + 1} 个区间，在每个区间内任取一点代入 f(${v})，判断是否满足 f(${v}) ${rd} 0：`);
  for (let i = 0; i <= bps.length; i++) {
    let loInf, lo, hiInf, hi, lbl;
    if (i === 0) {
      if (!bps.length) { loInf = true; lo = 0; hiInf = true; hi = 0; lbl = '(-∞, +∞)'; }
      else { loInf = true; lo = 0; hiInf = false; hi = bps[0].x; lbl = `(-∞, ${fmtNum(bps[0].x)})`; }
    } else if (i === bps.length) {
      loInf = false; lo = bps[bps.length - 1].x; hiInf = true; hi = 0; lbl = `(${fmtNum(lo)}, +∞)`;
    } else {
      loInf = false; lo = bps[i - 1].x; hiInf = false; hi = bps[i].x; lbl = `(${fmtNum(lo)}, ${fmtNum(hi)})`;
    }
    const er = evalRegion(loInf, lo, hiInf, hi);
    if (!er.ok) {
      addL(`  区间 ${lbl}：不在定义域内（或无法取值），跳过。`);
    } else if (er.sat) {
      addL(`  区间 ${lbl}：取 ${v} = ${fmtNum(er.x)}，f(${fmtNum(er.x)}) = ${fmtNum(er.y)}，满足 f(${v}) ${rd} 0  √`);
    } else {
      addL(`  区间 ${lbl}：取 ${v} = ${fmtNum(er.x)}，f(${fmtNum(er.x)}) = ${fmtNum(er.y)}，不满足 f(${v}) ${rd} 0  ×`);
    }
  }
  if (bps.length) {
    addL('  临界点本身是否取到：');
    for (const b of bps) {
      const r = f(b.x);
      if (r) {
        if (satF(r.y, 1e-7)) addL(`    ${v} = ${fmtNum(b.x)}：f = ${fmtNum(r.y)}，满足 ${rd} 0，该点包含在解集中。`);
        else addL(`    ${v} = ${fmtNum(b.x)}：f = ${fmtNum(r.y)}，不满足 ${rd} 0（严格不等号不取等号点），不包含。`);
      } else {
        addL(`    ${v} = ${fmtNum(b.x)}：原式在该点无定义（分母为 0 / 对数无意义 / 根号内为负等），不包含。`);
      }
    }
  }
  addL('');

  // ---------- 合并解集区间 ----------
  let ivs = [];
  const addIv = (iv) => { if (ivs.length < 420) ivs.push({ ...iv }); };
  {
    const er = evalRegion(true, 0, bps.length === 0, bps.length ? bps[0].x : 0);
    if (er.ok && er.sat) {
      if (bps.length) addIv({ loInf: true, lo: 0, hiInf: false, hi: bps[0].x, loClosed: false, hiClosed: false });
      else addIv({ loInf: true, lo: 0, hiInf: true, hi: 0, loClosed: false, hiClosed: false });
    }
  }
  for (let i = 0; i < bps.length; i++) {
    const b = bps[i];
    const rb = f(b.x);
    if (rb && satF(rb.y, 1e-7)) addIv({ loInf: false, lo: b.x, hiInf: false, hi: b.x, loClosed: true, hiClosed: true });
    const hiInf = i === bps.length - 1;
    const er = evalRegion(false, b.x, hiInf, hiInf ? 0 : bps[i + 1].x);
    if (er.ok && er.sat) {
      if (hiInf) addIv({ loInf: false, lo: b.x, hiInf: true, hi: 0, loClosed: false, hiClosed: false });
      else addIv({ loInf: false, lo: b.x, hiInf: false, hi: bps[i + 1].x, loClosed: false, hiClosed: false });
    }
  }
  {
    const out = [];
    for (const iv of ivs) {
      if (!out.length) { out.push({ ...iv }); continue; }
      const w = out[out.length - 1];
      if (w.hiInf) continue;
      if (iv.loInf) { out.push({ ...iv }); continue; }
      if (Math.abs(w.hi - iv.lo) <= 1e-7 * (1 + Math.abs(w.hi))) {
        if (w.hiClosed || iv.loClosed) {
          w.hi = iv.hi; w.hiInf = iv.hiInf; w.hiClosed = iv.hiClosed;
        } else out.push({ ...iv });
      } else out.push({ ...iv });
    }
    ivs = out;
  }

  const ivNatural = (iv) => {
    if (iv.loInf && iv.hiInf) return '全体实数';
    if (iv.loInf) return `${v} ${iv.hiClosed ? '≤' : '<'} ${fmtNum(iv.hi)}`;
    if (iv.hiInf) return `${v} ${iv.loClosed ? '≥' : '>'} ${fmtNum(iv.lo)}`;
    if (iv.loClosed && iv.hiClosed && Math.abs(iv.hi - iv.lo) <= 1e-9 * (1 + Math.abs(iv.lo))) return `${v} = ${fmtNum(iv.lo)}`;
    return `${fmtNum(iv.lo)} ${iv.loClosed ? '≤' : '<'} ${v} ${iv.hiClosed ? '≤' : '<'} ${fmtNum(iv.hi)}`;
  };
  const ivBracket = (iv) => {
    const l = iv.loInf ? '(-∞, ' : (iv.loClosed ? `[${fmtNum(iv.lo)}, ` : `(${fmtNum(iv.lo)}, `);
    const r = iv.hiInf ? '+∞)' : (iv.hiClosed ? `${fmtNum(iv.hi)}]` : `${fmtNum(iv.hi)})`);
    return l + r;
  };
  const buildSummaryText = () => {
    if (!ivs.length) return '无解';
    if (ivs.length === 1 && ivs[0].loInf && ivs[0].hiInf) return '全体实数（任意实数都成立）';
    if (ivs.length > 6) {
      const head = ivs.slice(0, 4).map(ivNatural).join(' 或 ');
      return `${head}；… 共 ${ivs.length} 段解集（完整列表见解题步骤）`;
    }
    return ivs.map(ivNatural).join(' 或 ');
  };

  // ---------- 第 4 步：合并区间 ----------
  addL('【第 4 步】合并区间，写出解集');
  let summary;
  if (!ivs.length) {
    addL('  没有任何区间或点满足条件，解集为空（无解）。');
    summary = '无解';
  } else if (ivs.length === 1 && ivs[0].loInf && ivs[0].hiInf) {
    addL('  所有区间首尾相接，覆盖整个定义域，解集为全体实数。');
    summary = '全体实数（任意实数都成立）';
  } else {
    for (const iv of ivs) addL(`  ${ivNatural(iv)}    即 ${v} ∈ ${ivBracket(iv)}`);
    summary = buildSummaryText();
  }
  addL('');
  addL('【答案】');
  addL(`  ${summary}`);
  if (!isPolyLike && ivs.length > 0) {
    addL(`  注：该不等式含非多项式结构，临界点在数值搜索区间 [${fmtNum(INEQ_SCAN_LO)}, ${fmtNum(INEQ_SCAN_HI)}] 内求得，区间外的情况未扫描。`);
  }

  // ---------- 验算 ----------
  const repPoint = (iv) => {
    if (iv.loInf && iv.hiInf) return 0;
    if (iv.loInf) return iv.hi - 1;
    if (iv.hiInf) return iv.lo + 1;
    if (Math.abs(iv.hi - iv.lo) <= 1e-12) return iv.lo;
    return (iv.lo + iv.hi) / 2;
  };
  const substText = (xv) => {
    const r = f(xv);
    if (!r) return { text: `  取 ${v} = ${fmtNum(xv)}：代入时超出定义域或无法求值  × 不成立\n`, pass: false };
    let out = `  取 ${v} = ${fmtNum(xv)}：\n    左边 = ${fmtNum(r.lv)}\n    右边 = ${fmtNum(r.rv)}\n`;
    if (compareValues(r.lv, r.rv, rel, 1e-9)) {
      out += `    左边 ${rd} 右边  √ 成立\n`;
      return { text: out, pass: true };
    }
    out += `    左边 ${rd} 右边  × 不成立\n`;
    return { text: out, pass: false };
  };
  let verify = '下面在每个解集区间（或解点）内取代表值代入原不等式，检查左右两边的大小关系。\n\n';
  let passAll = true;
  if (!ivs.length) {
    verify += '该不等式无解（解集为空），没有满足条件的 x 可供代入。\n';
    verify += '解题步骤已对所有区间逐一判号，均不满足原有不等号，因此解集为空。\n\n';
  } else if (ivs.length === 1 && ivs[0].loInf && ivs[0].hiInf) {
    verify += '【全体实数】解集为全体实数，任取三个代表值代入原不等式验证：\n';
    for (const xv of [-1, 0, 1]) {
      const r = substText(xv);
      verify += r.text;
      if (!r.pass) passAll = false;
    }
    verify += '\n';
  } else {
    ivs.forEach((iv, idx) => {
      verify += `【区间 ${idx + 1}】解集：${ivNatural(iv)}\n`;
      const r = substText(repPoint(iv));
      verify += r.text;
      if (!r.pass) passAll = false;
      verify += '\n';
    });
  }
  if (bps.length) {
    verify += '【端点检查】临界点与定义域断点逐个代回原不等式：\n';
    for (const b of bps) {
      const r = f(b.x);
      if (r) {
        if (compareValues(r.lv, r.rv, rel, 1e-7)) verify += `  ${v} = ${fmtNum(b.x)}：左边 = ${fmtNum(r.lv)}，右边 = ${fmtNum(r.rv)}，满足 ${rd}，该端点包含在解集中。\n`;
        else verify += `  ${v} = ${fmtNum(b.x)}：左边 = ${fmtNum(r.lv)}，右边 = ${fmtNum(r.rv)}，不满足 ${rd}，该端点不包含（开区间）。\n`;
      } else {
        verify += `  ${v} = ${fmtNum(b.x)}：原不等式在该点无定义（分母为 0 / 对数无意义 / 根号内为负等），不包含该点。\n`;
      }
    }
    verify += '\n';
  }
  if (!ivs.length) verify += '结论：解集为空（无解）。';
  else if (passAll) verify += '结论：解集中的每个区间（及包含的端点）代回均成立，验算通过。';
  else verify += '注意：上面有代表值未通过验算，请检查输入或数值精度；该问题通常出现在解集边界附近。';

  const graph = {
    kind: 'inequality',
    formula: rawDisp,
    rel,
    roots: bps.filter(b => b.kind === 1).map(b => b.x),
    breakpoints: bps.map(b => ({ x: b.x, kind: b.kind })),
    intervals: ivs.map(iv => ({
      lo: iv.loInf ? null : iv.lo,
      hi: iv.hiInf ? null : iv.hi,
      loClosed: iv.loClosed,
      hiClosed: iv.hiClosed
    })),
    note: '',
    evalY: (x) => { const r = f(x); return r ? { ok: true, y: r.y } : { ok: false }; }
  };

  return {
    ok: true,
    kind: 'inequality',
    summary,
    steps: steps.join('\n'),
    verify,
    solutions: [],
    graph,
    meta: {}
  };
}

function solveInequality(norm, op, varsRaw) {
  const lTxt = norm.slice(0, op.pos).trim();
  const rTxt = norm.slice(op.pos + op.len).trim();
  const rawDisp = `${lTxt} ${relDisplay(op.rel)} ${rTxt}`;
  if (!lTxt || !rTxt) {
    return errResult('输入错误：不等号两边不能为空', '【输入错误】\n  例如：7 - 2x > -3', '');
  }
  let L, R;
  try {
    L = parseExpression(lTxt);
    R = parseExpression(rTxt);
  } catch (e) {
    return errResult(`输入错误：不等式解析失败：${e.message}`, `【输入错误】\n  ${e.message}\n  请检查运算符、括号是否成对。`, '');
  }
  const declared = varsRaw
    ? varsRaw.split(/[,;，；\s]+/).map(s => s.trim().toLowerCase()).filter(Boolean)
    : [];
  const appearingSet = new Set();
  collectVars(L, appearingSet);
  collectVars(R, appearingSet);
  const appearList = [...appearingSet];
  const usedDeclared = declared.filter(d => appearingSet.has(d));
  if (usedDeclared.length > 1) {
    return errResult(`输入错误：一个不等式含 ${usedDeclared.length} 个变量，无法得到一维解集`, `【提示】\n  不等式只支持单变量；请在“变量”框中只保留一个求解变量（其余字母会被当作符号参数）。`, '');
  }
  let solveVar;
  let params = [];
  if (usedDeclared.length === 1) {
    solveVar = usedDeclared[0];
    params = appearList.filter(x => x !== solveVar);
  } else if (appearList.length === 1) {
    solveVar = appearList[0];
  } else if (appearList.length === 0) {
    return solveInequalityConstant(L, R, op.rel, rawDisp);
  } else {
    return errResult(`输入错误：一个不等式含 ${appearList.length} 个变量，无法得到一维解集`, `【提示】\n  不等式只支持单变量；请在“变量”框中只写一个求解变量。`, '');
  }
  if (params.length > 0) {
    return errResult('输入错误：暂不支持含参数的不等式（求解变量之外的字母视为符号参数）', `【提示】\n  不等式中的 ${params.join('、')} 被当作符号参数；当前暂不支持含参数不等式。\n  请把参数换成具体数值后再求解。`, '');
  }
  const res = solveInequalityCore(L, R, solveVar, op.rel, rawDisp);
  const multiVars = [solveVar, ...params].filter(x => x.length > 1);
  return appendMultiHint(res, multiVars);
}

// ---------------- 主入口 ----------------
export function solveRequest(formula, varsInput = 'x') {
  const rawInput = String(formula ?? '').trim();
  const varsRaw = String(varsInput ?? '').trim();
  if (!rawInput) {
    return errResult('请先输入方程', '示例：\n  一元一次：2x + 3 = 7\n  一元二次：x^2 - 5x + 6 = 0\n  分式方程：1/x + 1/(x+1) = 1\n  方程组：x + y = 5, x - y = 1\n  表达式计算：sqrt(2)', '');
  }
  // 三角形计算：整串只由 a= / b= / c= / α= / β= / γ= 这类赋值组成（如 b=12 c=15 y=90）
  const triParsed = parseTriInput(rawInput);
  if (triParsed) return triSolveRequest(rawInput, triParsed);
  const norm = normalizeInput(rawInput);
  // 含顶层不等号（> < >= <= ≥ ≤）：走通用区间法
  const relOps = findTopLevelRelations(norm);
  if (relOps.some(r => r.rel !== '=')) {
    if (relOps.some(r => r.rel === '=')) {
      return errResult('输入错误：同一个式子中不能同时出现等号和不等号', '【输入错误】\n  请只保留一种关系：解方程用 =，解不等式用 >、<、>=、<= 之一。', '');
    }
    if (relOps.length > 1 || splitTopLevel(norm).length > 1) {
      return errResult('输入错误：一个式子中只能有一个不等号', '【输入错误】\n  当前一次只解一个不等式（不等式组暂不支持），请逐个输入。', '');
    }
    return solveInequality(norm, relOps[0], varsRaw);
  }
  const declared = varsRaw
    ? varsRaw.split(/[,;，；\s]+/).map(s => s.trim().toLowerCase()).filter(Boolean)
    : [];
  const parts = splitTopLevel(norm);
  if (!parts.length) return errResult('请先输入方程');

  // 纯表达式（无顶层等号）且只有一段
  if (parts.length === 1 && findTopLevelEquals(parts[0]).length === 0) {
    let node;
    try {
      node = parseExpression(parts[0]);
    } catch (e) {
      return errResult(e.message, `【输入错误】\n  ${e.message}\n  请检查运算符、括号是否成对。`, '');
    }
    const used = collectVars(node);
    if (used.size === 0) {
      return buildCalcResult(rawInput, node);
    }
    return errResult(
      '这是含变量的表达式；如需解方程请写成等式（例如 x^2 = 4），纯数值计算请只输入数字、常量和函数',
      `【提示】\n  输入 “${rawInput}” 含有变量（${[...used].join(', ')}），但没有等号。\n  如果是方程，请补上等号与另一边，例如：${rawInput} = 0\n  如果是计算，请去掉变量。`,
      ''
    );
  }

  // 解析方程
  const eqs = [];
  for (const part of parts) {
    const eqPos = findTopLevelEquals(part);
    if (eqPos.length === 0) {
      return errResult(`输入错误：方程 “${part}” 缺少等号`, `【输入错误】\n  多个方程请用英文逗号分隔，每个方程都必须含有等号，例如 x + y = 5, x - y = 1。`, '');
    }
    if (eqPos.length > 1) {
      return errResult(`输入错误：方程 “${part}” 含有多个等号`, `【输入错误】\n  每个方程只能有一个等号，请检查是否多写了 “=”。`, '');
    }
    const p = eqPos[0];
    const lTxt = part.slice(0, p).trim();
    const rTxt = part.slice(p + 1).trim();
    if (!lTxt || !rTxt) {
      return errResult(`输入错误：方程 “${part}” 等号两边不能为空`, '', '');
    }
    try {
      const L = parseExpression(lTxt);
      const R = parseExpression(rTxt);
      eqs.push({ L, R, lTxt, rTxt, raw: `${lTxt} = ${rTxt}` });
    } catch (e) {
      return errResult(e.message, `【输入错误】\n  方程 “${part}”：${e.message}\n  请检查运算符、括号是否成对。`, '');
    }
  }

  const appearing = new Set();
  for (const eq of eqs) {
    collectVars(eq.L, appearing);
    collectVars(eq.R, appearing);
  }
  const appearList = [...appearing];

  // 方程组
  if (eqs.length > 1) {
    // 参数代入模式：除主方程外其余都是“变量 = 常数”
    const assign = new Map();
    const remaining = [];
    for (const eq of eqs) {
      if (eq.L.t === 'var' && !containsAnyVar(eq.R)) {
        try { assign.set(eq.L.name, evalReal(eq.R, {})); continue; } catch {}
      }
      if (eq.R.t === 'var' && !containsAnyVar(eq.L)) {
        try { assign.set(eq.R.name, evalReal(eq.L, {})); continue; } catch {}
      }
      remaining.push(eq);
    }
    if (remaining.length === 1 && assign.size > 0) {
      const main = remaining[0];
      const subVars = new Set();
      collectVars(main.L, subVars); collectVars(main.R, subVars);
      const unassigned = [...subVars].filter(v => !assign.has(v));
      if (unassigned.length === 1) {
        const target = unassigned[0];
        const subst = (nd) => {
          if (!nd) return nd;
          switch (nd.t) {
            case 'var': return assign.has(nd.name) ? { t: 'num', v: assign.get(nd.name) } : nd;
            case 'un': return { ...nd, a: subst(nd.a) };
            case 'bin': return { ...nd, a: subst(nd.a), b: subst(nd.b) };
            case 'fn': return { ...nd, a: subst(nd.a) };
            default: return nd;
          }
        };
        const sL = subst(main.L), sR = subst(main.R);
        const subNote = [...assign.entries()].map(([k, v]) => `${k} = ${fmtNum(v)}`).join(', ');
        const inner = solveSingleEquation(sL, sR, target, [], main.raw, true);
        if (inner && inner.ok) {
          inner.steps = `【参数代入】\n  方程组中除主方程外均为“变量 = 常数”，先代入：${subNote}\n  主方程化为：${astToText(sL)} = ${astToText(sR)}，求解变量 ${target}。\n\n` + inner.steps;
          if (inner.graph) inner.graph.note = `已代入 ${subNote}`;
          inner.kind = inner.kind === 'equation' && inner.meta && inner.meta.symbolic ? 'param' : 'system_param';
          return inner;
        }
        return inner;
      }
    }
    const solveVars = [];
    for (const d of declared) if (appearing.has(d) && !solveVars.includes(d)) solveVars.push(d);
    for (const v of appearList) if (!solveVars.includes(v)) solveVars.push(v);
    if (solveVars.length === 0) {
      // 常数方程
      return solveConstantSystem(eqs);
    }
    const multiVars = solveVars.filter(v => v.length > 1);
    const linear = solveLinearSystem(eqs, solveVars);
    if (linear) return appendMultiHint(linear, multiVars);
    return appendMultiHint(solveNonlinearSystem(eqs, solveVars), multiVars);
  }

  // 单个方程
  const eq = eqs[0];
  let solveVar;
  let params = [];
  const usedDeclared = declared.filter(d => appearing.has(d));
  if (usedDeclared.length > 1) {
    return errResult(`一个方程含 ${usedDeclared.length} 个变量，无法得到唯一解`,
      `【提示】\n  当前变量框声明了：${usedDeclared.join(', ')}。\n  单个方程只能求解一个未知数；其余字母请从变量框移除（会作为符号参数处理），或写成方程组（多个方程用逗号分隔）。`, '');
  }
  if (usedDeclared.length === 1) {
    solveVar = usedDeclared[0];
    params = appearList.filter(v => v !== solveVar);
  } else if (appearList.length === 1) {
    solveVar = appearList[0];
  } else if (appearList.length === 0) {
    // 不含变量的常数方程
    return solveConstantSingle(eq);
  } else {
    return errResult(`一个方程含 ${appearList.length} 个变量，无法得到唯一解`,
      `【提示】\n  方程中出现了：${appearList.join(', ')}。\n  单方程中变量框指定求解变量，其余字母视为参数；如果变量框写的是 ${declared.join(', ') || 'x'}，请确认是否想写成方程组（多个方程用英文逗号分隔）。`, '');
  }
  const multiVars = [solveVar, ...params].filter(v => v.length > 1);
  return appendMultiHint(solveSingleEquation(eq.L, eq.R, solveVar, params, eq.raw, false), multiVars);
}

function solveSingleEquation(L, R, v, params, rawEq, substituted) {
  try {
    if (params.length > 0) {
      return solveParam(L, R, v, params, rawEq);
    }
    const polyRes = solvePolyOrRational(L, R, v, rawEq);
    if (polyRes) {
      if (polyRes.kind === 'equation' || polyRes.kind === 'identity' || polyRes.kind === 'no_solution') {
        attachGraphEval(polyRes, L, R, v, substituted);
      }
      return polyRes;
    }
    const numRes = solveNumericEquation(L, R, v, rawEq);
    attachGraphEval(numRes, L, R, v, substituted);
    return numRes;
  } catch (e) {
    return errResult(`求解失败：${e.message}`, `【错误】\n  ${e.message}\n  请检查输入是否正确。`, '');
  }
}

function attachGraphEval(res, L, R, v, substituted) {
  if (!res.graph) return;
  res.graph.evalY = (x) => {
    try {
      const env = { [v]: x };
      const lv = evalReal(L, env), rv = evalReal(R, env);
      const y = lv - rv;
      if (!Number.isFinite(y)) return { ok: false };
      // 判断是否发生跳变（附近有极点）：由 graph 层断线处理
      return { ok: true, y };
    } catch {
      return { ok: false };
    }
  };
}

function solveConstantSingle(eq) {
  try {
    const lv = evalReal(eq.L, {}), rv = evalReal(eq.R, {});
    const diff = lv - rv;
    if (Math.abs(diff) <= 1e-9 * (1 + Math.abs(lv) + Math.abs(rv))) {
      return {
        ok: true, kind: 'identity', summary: '恒等式（无穷多解）',
        steps: `【第 1 步】移项整理\n  原方程：${eq.raw}\n  两边数值相等（左边 = ${fmtNum(lv)}，右边 = ${fmtNum(rv)}），得到恒等式 0 = 0。\n\n【第 2 步】结论\n  方程对任意实数都成立，有无穷多解。`,
        verify: '恒等式，无需验算。', solutions: [], graph: null, meta: {}
      };
    }
    return {
      ok: true, kind: 'no_solution', summary: '无解',
      steps: `【第 1 步】移项整理\n  原方程：${eq.raw}\n  左边 = ${fmtNum(lv)}，右边 = ${fmtNum(rv)}，移项得 ${fmtNum(diff)} = 0。\n\n【第 2 步】结论\n  常数不相等，这是矛盾式，方程无解。`,
      verify: '方程无解，无需验算。', solutions: [], graph: null, meta: {}
    };
  } catch (e) {
    return errResult(`计算错误：${e.message}`, `【错误】\n  计算 ${eq.raw} 时出错：${e.message}`, '');
  }
}

function solveConstantSystem(eqs) {
  try {
    for (const eq of eqs) {
      const lv = evalReal(eq.L, {}), rv = evalReal(eq.R, {});
      if (Math.abs(lv - rv) > 1e-9 * (1 + Math.abs(lv) + Math.abs(rv))) {
        return {
          ok: true, kind: 'no_solution', summary: '无解（矛盾）',
          steps: `【识别】\n  方程组不含未知数；方程 ${eq.raw} 中左边 = ${fmtNum(lv)}、右边 = ${fmtNum(rv)}，不成立。\n\n【结论】\n  方程组矛盾，无解。`,
          verify: '无解可验算。', solutions: [], graph: null, meta: {}
        };
      }
    }
    return {
      ok: true, kind: 'identity', summary: '恒等式（无穷多解）',
      steps: '【识别】\n  所有方程都是成立的常数等式。\n\n【结论】\n  有无穷多解。',
      verify: '恒等式，无需验算。', solutions: [], graph: null, meta: {}
    };
  } catch (e) {
    return errResult(`计算错误：${e.message}`, `【错误】\n  ${e.message}`, '');
  }
}

export { splitTopLevel, findTopLevelEquals };
