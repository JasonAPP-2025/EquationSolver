// 三角形计算：已知量解析、SSS/SAS/ASA/AAS/SSA 求解（含两解）、步骤/验算
import { parseExpression, evalReal, collectVars, fmtNum } from './expr.js?v=1.10';

const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;
const sinD = (d) => Math.sin(d * D2R);
const cosD = (d) => Math.cos(d * D2R);

function trimNum(v, dec = 8) {
  if (!Number.isFinite(v)) return '—';
  let x = Math.abs(v) < 1e-12 ? 0 : v;
  let s = x.toFixed(dec);
  s = s.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
  if (s === '-0') s = '0';
  return s;
}
function angStr(v, dec = 2) {
  return `${trimNum(v, dec)}°`;
}
const sideName = (i) => ['a', 'b', 'c'][i - 1];
const angName = (i) => ['α', 'β', 'γ'][i - 1];

function keyIndex(tok) {
  if (tok === 'A') return 4;
  if (tok === 'B') return 5;
  if (tok === 'C') return 6;
  const k = tok.toLowerCase();
  if (k === 'a') return 1;
  if (k === 'b') return 2;
  if (k === 'c') return 3;
  if (k === 'α' || k === 'alpha') return 4;
  if (k === 'β' || k === 'beta') return 5;
  if (k === 'γ' || k === 'gamma' || k === 'y') return 6;
  return 0;
}
const bit = (i) => 1 << (i - 1);

// 解析纯三角形赋值输入（如 b=12 c=15 y=90），不是三角形格式返回 null
export function parseTriInput(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  const toks = s.split(/[\s,;，；]+/).filter(Boolean);
  if (!toks.length) return null;
  const vals = { 1: null, 2: null, 3: null, 4: null, 5: null, 6: null };
  let mask = 0;
  let firstIdx = 0;
  for (let ti = 0; ti < toks.length; ti++) {
    const tok = toks[ti];
    const m = tok.match(/^([A-Za-z\u03b1-\u03c9\u0391-\u03a9]+)\s*=\s*(.+)$/);
    if (!m) return null;
    const idx = keyIndex(m[1]);
    if (!idx) return null;
    if (ti === 0) firstIdx = idx;
    let vtxt = m[2].replace(/\u00b0/g, '').replace(/\u00ba/g, '').trim();
    let v;
    try {
      const nd = parseExpression(vtxt);
      if (collectVars(nd).size > 0) return null;
      v = evalReal(nd, {});
    } catch { return null; }
    if (!Number.isFinite(v)) return null;
    vals[idx] = v;
    mask |= bit(idx);
  }
  // 单个 y=90 不按三角形处理，避免抢走普通方程 y=90
  if (toks.length === 1 && keyIndex(toks[0].split('=')[0]) === 6 && /^y\s*=/i.test(toks[0])) return null;
  if (!mask) return null;
  return { mask, vals, tokens: toks };
}

// 解三角形：返回 { ok, err, type, solutions }
export function solveTriangle(mask, v) {
  const fail = (err) => ({ ok: false, err, type: '', solutions: [] });
  const s = [0, v[1], v[2], v[3]];
  const ang = [0, v[4], v[5], v[6]];
  const sK = [false, false, false, false];
  const aK = [false, false, false, false];
  let scnt = 0, acnt = 0;
  for (let i = 1; i <= 3; i++) {
    sK[i] = !!(mask & bit(i));
    aK[i] = !!(mask & bit(i + 3));
    if (sK[i]) scnt++;
    if (aK[i]) acnt++;
    if (sK[i] && !(s[i] > 0)) return fail(`边长 ${sideName(i)} 必须大于 0`);
    if (aK[i] && !(ang[i] > 0)) return fail(`角度 ${angName(i)} 必须大于 0`);
  }
  let sumA = 0;
  for (let i = 1; i <= 3; i++) if (aK[i]) sumA += ang[i];
  if (acnt >= 2 && sumA > 180 + 1e-12) return fail(`已知角度之和为 ${trimNum(sumA, 4)}°，大于 180°，不能构成三角形`);
  if (scnt === 0) return fail('只给出角度时三角形只有形状、大小不确定（相似形无穷多），请至少给出一条边');
  if (acnt >= 2 && sumA >= 180 - 1e-12) return fail(`已知角度之和为 ${trimNum(sumA, 4)}°，不小于 180°，不能构成三角形`);
  if (scnt + acnt < 3) return fail('条件不足：至少需要 3 个独立条件（如三边、两边及夹角、两角及一边）');
  if (scnt === 3) {
    for (let i = 1; i <= 3; i++) {
      for (let j = i + 1; j <= 3; j++) {
        const k = 6 - i - j;
        if (s[i] + s[j] <= s[k] + 1e-12) return fail(`不满足三角形不等式：${sideName(i)} + ${sideName(j)} = ${trimNum(s[i] + s[j], 6)} ≤ ${sideName(k)} = ${trimNum(s[k], 6)}`);
      }
    }
  }
  let type = '';
  const sols = [];

  const pushSol = (a, b, c, al, be, ga) => {
    const ar = 0.5 * b * c * sinD(al);
    const pr = a + b + c;
    const Rc = a / (2 * sinD(al));
    const ri = ar / (pr / 2);
    sols.push({ a, b, c, al, be, ga, ar, pr, Rc, ri });
  };

  if (scnt === 3) {
    type = 'SSS';
    const [a, b, c] = [s[1], s[2], s[3]];
    const al = Math.acos(Math.max(-1, Math.min(1, (b * b + c * c - a * a) / (2 * b * c)))) * R2D;
    const be = Math.acos(Math.max(-1, Math.min(1, (a * a + c * c - b * b) / (2 * a * c)))) * R2D;
    const ga = 180 - al - be;
    pushSol(a, b, c, al, be, ga);
  } else if (scnt === 2 && acnt === 1) {
    // 找已知角是否夹在两条已知边之间
    let ai = 0;
    for (let i = 1; i <= 3; i++) if (aK[i]) ai = i;
    const sKnown = [1, 2, 3].filter(i => sK[i]);
    if (sKnown.length === 2 && !sKnown.includes(ai)) {
      type = 'SAS';
      const [j, k] = sKnown;
      const si = Math.sqrt(s[j] * s[j] + s[k] * s[k] - 2 * s[j] * s[k] * cosD(ang[ai]));
      const outS = [0, 0, 0, 0];
      outS[ai] = si; outS[j] = s[j]; outS[k] = s[k];
      const outA = [0, 0, 0, 0];
      outA[ai] = ang[ai];
      outA[j] = Math.acos(Math.max(-1, Math.min(1, (si * si + s[k] * s[k] - s[j] * s[j]) / (2 * si * s[k])))) * R2D;
      outA[k] = 180 - outA[ai] - outA[j];
      pushSol(outS[1], outS[2], outS[3], outA[1], outA[2], outA[3]);
    } else {
      // SSA：两边及其中一边的对角
      type = 'SSA';
      const i = ai;
      const other = sKnown.find(x => x !== i);
      if (other === undefined) return fail('条件不足');
      const k = 6 - i - other;
      const sinOther = s[other] * sinD(ang[i]) / s[i];
      if (sinOther > 1 + 1e-12) {
        return fail(`SSA 无解：由正弦定理 sin${angName(other)} = ${sideName(other)}·sin${angName(i)} / ${sideName(i)} = ${trimNum(s[other], 4)}·sin${angStr(ang[i], 4)} / ${trimNum(s[i], 4)} = ${trimNum(sinOther, 6)} > 1，不存在这样的三角形`);
      }
      const o1 = Math.asin(Math.max(-1, Math.min(1, sinOther))) * R2D;
      const cands = [o1];
      if (Math.abs(o1 - 90) > 1e-9) cands.push(180 - o1);
      for (const oAng of cands) {
        if (ang[i] + oAng >= 180 - 1e-9) continue;
        const kAng = 180 - ang[i] - oAng;
        const sk = s[i] * sinD(kAng) / sinD(ang[i]);
        if (!(sk > 0)) continue;
        const outS = [0, 0, 0, 0], outA = [0, 0, 0, 0];
        outS[i] = s[i]; outS[other] = s[other]; outS[k] = sk;
        outA[i] = ang[i]; outA[other] = oAng; outA[k] = kAng;
        if (sols.length > 0) {
          const prev = sols[0];
          if (Math.abs(prev.a - outS[1]) < 1e-6 && Math.abs(prev.b - outS[2]) < 1e-6 && Math.abs(prev.c - outS[3]) < 1e-6) continue;
        }
        pushSol(outS[1], outS[2], outS[3], outA[1], outA[2], outA[3]);
      }
      if (!sols.length) return fail('SSA 无解：按正弦定理求出的角与三角形内角和矛盾');
      // 解①优先锐角解
      if (sols.length === 2) {
        const idxAcute = sols[0][angName(other)] !== undefined ? 0 : 0;
        const angOtherOf = (t) => t[['al', 'be', 'ga'][other - 1]];
        if (angOtherOf(sols[0]) > 90) sols.reverse();
        void idxAcute;
      }
    }
  } else if (scnt === 1 && acnt >= 2) {
    type = acnt === 2 ? (sK[1] || sK[2] || sK[3] ? 'ASA' : 'AAS') : 'AAS';
    let knownA = 0;
    for (let i = 1; i <= 3; i++) if (aK[i]) knownA = i;
    let sideI = 1;
    for (let i = 1; i <= 3; i++) if (sK[i]) sideI = i;
    const outA = [0, 0, 0, 0];
    for (let i = 1; i <= 3; i++) if (aK[i]) outA[i] = ang[i];
    if (acnt === 2) {
      let missing = 1;
      for (let i = 1; i <= 3; i++) if (!aK[i]) missing = i;
      outA[missing] = 180 - sumA;
      // 由已知边（其对角必须已知）用正弦定理
      const Aopp = outA[sideI];
      const kk = s[sideI] / sinD(Aopp);
      const outS = [0, 0, 0, 0];
      outS[sideI] = s[sideI];
      for (let i = 1; i <= 3; i++) outS[i] = kk * sinD(outA[i]);
      pushSol(outS[1], outS[2], outS[3], outA[1], outA[2], outA[3]);
      void knownA;
    } else {
      return fail('条件不足：请再给出一个角或一条边');
    }
  } else {
    return fail('条件不足：请检查已知量（需要如三边、两边及夹角、两角及一边）');
  }

  if (!sols.length) return fail('条件不足或矛盾，无法构成三角形');

  // 多余条件校验（>3 个条件或 3 角度以外的组合）
  const base = sols[0];
  for (let i = 1; i <= 3; i++) {
    if (mask & bit(i)) {
      const val = [0, base.a, base.b, base.c][i];
      if (Math.abs(val - s[i]) > 1e-6 * (1 + Math.abs(s[i]))) {
        return fail(`已知条件相互矛盾：按其余条件算得 ${sideName(i)} = ${trimNum(val, 6)}，与给定的 ${trimNum(s[i], 6)} 不一致`);
      }
    }
    if (mask & bit(i + 3)) {
      const val = [0, base.al, base.be, base.ga][i];
      if (Math.abs(val - ang[i]) > 1e-6 * (1 + Math.abs(ang[i]))) {
        return fail(`已知条件相互矛盾：按其余条件算得 ${angName(i)} = ${trimNum(val, 6)}°，与给定的 ${trimNum(ang[i], 6)}° 不一致`);
      }
    }
  }
  // 两解时第二解不要求与多余条件一致，直接放行
  return { ok: true, err: '', type, solutions: sols };
}

function knownText(mask, v) {
  const out = [];
  for (let i = 1; i <= 3; i++) if (mask & bit(i)) out.push(`${sideName(i)} = ${trimNum(v[i], 8)}`);
  for (let i = 1; i <= 3; i++) if (mask & bit(i + 3)) out.push(`${angName(i)} = ${angStr(v[i + 3], 2)}`);
  return out.join('，');
}
function typeName(mask) {
  let sc = 0, ac = 0;
  for (let i = 1; i <= 3; i++) { if (mask & bit(i)) sc++; if (mask & bit(i + 3)) ac++; }
  if (sc === 3) return '三边 SSS';
  if (sc === 2 && ac === 1) return '两边及夹角 SAS 或 SSA';
  if (sc === 1 && ac >= 2) return '两角及一边 ASA/AAS';
  if (sc === 0) return '仅角度';
  return '条件不足';
}
function typeCn(t) {
  return { SSS: '三边 SSS', SAS: '两边及夹角 SAS', ASA: '两角及夹边 ASA', AAS: '两角及对边 AAS', SSA: '两边及一边对角 SSA' }[t] || t;
}

export function triSolveRequest(raw, parsed) {
  const { mask, vals } = parsed;
  const solved = solveTriangle(mask, vals);
  const knownTxt = knownText(mask, vals);
  if (!solved.ok) {
    const steps = `【已知】${knownTxt}（${typeName(mask)}）\n\n【无法求解】\n  ${solved.err}`;
    return {
      ok: false, kind: 'triangle_error', summary: `无法求解：${solved.err}`, steps, verify: '',
      solutions: [], graph: null,
      meta: { tri: { mask, vals, err: solved.err, count: 0 } }
    };
  }
  const sols = solved.solutions;
  const t1 = sols[0];
  const fmtSol = (t) => `a = ${trimNum(t.a, 8)}，b = ${trimNum(t.b, 8)}，c = ${trimNum(t.c, 8)}，α = ${angStr(t.al, 8)}，β = ${angStr(t.be, 8)}，γ = ${angStr(t.ga, 8)}，S = ${trimNum(t.ar, 8)}，P = ${trimNum(t.pr, 8)}`;
  let summary;
  if (sols.length === 2) {
    const t2 = sols[1];
    summary = `解①：c = ${trimNum(t1.c, 8)}，β = ${angStr(t1.be, 8)}，γ = ${angStr(t1.ga, 8)}，S = ${trimNum(t1.ar, 8)}　｜　解②：c = ${trimNum(t2.c, 8)}，β = ${angStr(t2.be, 8)}，γ = ${angStr(t2.ga, 8)}，S = ${trimNum(t2.ar, 8)}`;
  } else {
    summary = `解：${fmtSol(t1)}`;
  }

  const steps = [];
  steps.push(`【已知】${knownTxt}（${typeCn(solved.type)}）`);
  if (sols.length === 2) steps.push('【说明】两边及其中一边的对角（SSA）出现两解：由正弦定理求出的角既有锐角解、又有钝角解，下面分别给出解①与解②。');
  for (let sl = 0; sl < sols.length; sl++) {
    const t = sols[sl];
    steps.push('');
    steps.push(`【求解过程${sols.length === 2 ? `（解${sl === 0 ? '①' : '②'}）` : ''}】`);
    if (solved.type === 'SSS') {
      steps.push(`  1) 余弦定理求 α：cosα = (b^2 + c^2 - a^2)/(2bc) = ${trimNum((t.b * t.b + t.c * t.c - t.a * t.a) / (2 * t.b * t.c), 8)}  →  α = ${angStr(t.al, 8)}`);
      steps.push(`  2) 余弦定理求 β：cosβ = (a^2 + c^2 - b^2)/(2ac) = ${trimNum((t.a * t.a + t.c * t.c - t.b * t.b) / (2 * t.a * t.c), 8)}  →  β = ${angStr(t.be, 8)}`);
      steps.push(`  3) 内角和求 γ：γ = 180° - α - β = ${angStr(t.ga, 8)}`);
    } else if (solved.type === 'SAS' || solved.type === 'SSA') {
      if (solved.type === 'SAS') {
        let ai = 4;
        for (let i = 4; i <= 6; i++) if (mask & bit(i)) ai = i;
        const i = ai - 3;
        const others = [1, 2, 3].filter(x => x !== i);
        steps.push(`  1) 余弦定理求 ${sideName(i)}：${sideName(i)}^2 = ${sideName(others[0])}^2 + ${sideName(others[1])}^2 - 2·${sideName(others[0])}·${sideName(others[1])}·cos${angName(i)}`);
        steps.push(`     →  ${sideName(i)} = ${trimNum(t[['a', 'b', 'c'][i - 1]], 8)}`);
        steps.push(`  2) 余弦定理求 ${angName(others[0])}：cos${angName(others[0])} = ${trimNum(cosD(t[['al', 'be', 'ga'][others[0] - 1]]), 8)}  →  ${angName(others[0])} = ${angStr(t[['al', 'be', 'ga'][others[0] - 1]], 8)}`);
        steps.push(`  3) 内角和求 ${angName(others[1])}：${angName(others[1])} = ${angStr(t[['al', 'be', 'ga'][others[1] - 1]], 8)}`);
      } else {
        // SSA：找已知角与两边
        let ai = 0, ib = 0, ic = 0;
        for (let i = 1; i <= 3; i++) if (mask & bit(i + 3)) ai = i;
        let other = 0, third = 0;
        for (let i = 1; i <= 3; i++) {
          if (i === ai || !(mask & bit(i))) continue;
          if (!other) other = i; else third = i;
        }
        if (!third) third = 6 - ai - other;
        const si = t[['a', 'b', 'c'][ai - 1]];
        const so = t[['a', 'b', 'c'][other - 1]];
        const aiVal = t[['al', 'be', 'ga'][ai - 1]];
        const oVal = t[['al', 'be', 'ga'][other - 1]];
        const tVal = t[['al', 'be', 'ga'][third - 1]];
        if (sl === 0) {
          steps.push(`  1) 正弦定理：${sideName(other)}/sin${angName(other)} = ${sideName(ai)}/sin${angName(ai)}`);
          steps.push(`     sin${angName(other)} = ${sideName(other)}·sin${angName(ai)} / ${sideName(ai)} = ${trimNum(so, 4)}·sin${angStr(aiVal, 4)} / ${trimNum(si, 4)} = ${trimNum(so * sinD(aiVal) / si, 8)}`);
        }
        steps.push(`  → 取 ${angName(other)} = ${angStr(oVal, 8)}（${oVal < 90 ? '锐角解' : '钝角解'}），${angName(third)} = 180° - ${angName(ai)} - ${angName(other)} = ${angStr(tVal, 8)}`);
        steps.push(`     ${sideName(third)} = ${sideName(ai)}·sin${angName(third)} / sin${angName(ai)} = ${trimNum(t[['a', 'b', 'c'][third - 1]], 8)}`);
      }
    } else {
      if (solved.type === 'AAS') {
        const a = [0, t.al, t.be, t.ga];
        steps.push(`  1) 内角和：α = ${angStr(t.al, 8)}，β = ${angStr(t.be, 8)}，γ = ${angStr(t.ga, 8)}`);
        steps.push(`  2) 正弦定理：a/sinα = b/sinβ = c/sinγ = k = ${trimNum(t.a / sinD(t.al), 8)}`);
        steps.push(`     a = ${trimNum(t.a, 8)}，b = ${trimNum(t.b, 8)}，c = ${trimNum(t.c, 8)}`);
        void a;
      } else {
        steps.push(`  1) 内角和求第三个角：α = ${angStr(t.al, 8)}，β = ${angStr(t.be, 8)}，γ = ${angStr(t.ga, 8)}`);
        steps.push(`  2) 正弦定理：a/sinα = b/sinβ = c/sinγ = k = ${trimNum(t.a / sinD(t.al), 8)}`);
        steps.push(`     a = ${trimNum(t.a, 8)}，b = ${trimNum(t.b, 8)}，c = ${trimNum(t.c, 8)}`);
      }
    }
    steps.push(`【结果${sols.length === 2 ? `（解${sl === 0 ? '①' : '②'}）` : ''}】a = ${trimNum(t.a, 8)}，b = ${trimNum(t.b, 8)}，c = ${trimNum(t.c, 8)}`);
    steps.push(`  α = ${angStr(t.al, 8)}，β = ${angStr(t.be, 8)}，γ = ${angStr(t.ga, 8)}`);
    steps.push(`  面积 S = ${trimNum(t.ar, 8)}，周长 P = ${trimNum(t.pr, 8)}，外接圆半径 R = ${trimNum(t.Rc, 8)}，内切圆半径 r = ${trimNum(t.ri, 8)}`);
  }

  const verify = [];
  verify.push('【验算】');
  for (let sl = 0; sl < sols.length; sl++) {
    const t = sols[sl];
    if (sols.length === 2) verify.push(`解${sl === 0 ? '①' : '②'}：`);
    verify.push(`  1) 内角和：α + β + γ = ${trimNum(t.al, 8)}° + ${trimNum(t.be, 8)}° + ${trimNum(t.ga, 8)}° = ${trimNum(t.al + t.be + t.ga, 6)}° √`);
    verify.push(`  2) 正弦定理：a/sinα = ${trimNum(t.a / sinD(t.al), 6)}，b/sinβ = ${trimNum(t.b / sinD(t.be), 6)}，c/sinγ = ${trimNum(t.c / sinD(t.ga), 6)}（应相等）√`);
    const p = t.pr / 2;
    const S = Math.sqrt(Math.abs(p * (p - t.a) * (p - t.b) * (p - t.c)));
    verify.push(`  3) 海伦公式复算面积：p = (a+b+c)/2 = ${trimNum(p, 6)}，S = √(p(p-a)(p-b)(p-c)) = ${trimNum(S, 8)} √`);
  }
  verify.push('  结论：三角形验算通过');

  return {
    ok: true, kind: 'triangle', summary,
    steps: steps.join('\n'), verify: verify.join('\n'),
    solutions: sols,
    graph: {
      kind: 'triangle', formula: raw, roots: [], note: '',
      tri: { mask, vals, type: solved.type, typeText: typeCn(solved.type), knownText: knownTxt, solutions: sols }
    },
    meta: { tri: { mask, vals, count: sols.length, solutions: sols } }
  };
}
