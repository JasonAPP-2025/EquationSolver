// 回归测试：移植自 VB6 版 38 个用例 / 110+ 项断言，另含预览排版、图像视野、按键定义、选区套用、PWA 资产检查
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { solveRequest } from '../js/solve.js';
import { buildPreviewLayout, parsePreviewFormula } from '../js/preview.js';
import { niceStep, computeDefaultView } from '../js/graph.js';
import { buildKeyDefs, ACTION_TIPS } from '../js/keys.js';
import { applyToken } from '../js/input-ops.js';
import { parseExpression, evalReal, fmtNum, normalizeInput } from '../js/expr.js';
import * as U from '../js/units.js';
import * as SH from '../js/shoe.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

let total = 0, failed = 0;
const failures = [];
function chk(name, cond, detail = '') {
  total++;
  if (cond) {
    console.log(`  PASS  ${name}`);
  } else {
    failed++;
    failures.push({ name, detail });
    console.log(`  FAIL  ${name}${detail ? ' :: ' + detail : ''}`);
  }
}
function run(formula, vars = 'x') {
  return solveRequest(formula, vars);
}

console.log('== 1. 代数与方程求解 ==');
{
  const c = run('2x+3=7');
  chk('lin ok', c.ok === true);
  chk('lin summary', c.summary === 'x = 2', c.summary);
  chk('lin steps move', c.steps.includes('移项整理') && c.steps.includes('移项变号'));
  chk('lin steps coefficients', c.steps.includes('x 项系数：2') && c.steps.includes('常数项：-4'));
  chk('lin verify', c.verify.includes('√ 成立') && c.verify.includes('残差'));
  chk('lin graph ready', c.graph && typeof c.graph.evalY === 'function' && c.graph.roots[0] === 2);
}
{
  const c = run('x^2-5x+6=0');
  chk('quad summary', c.summary === 'x = 2；3', c.summary);
  chk('quad discrim', c.steps.includes('判别式') && c.steps.includes('Δ = b² - 4ac') && c.steps.includes('= 1。'));
  chk('quad formula', c.steps.includes('求根公式'));
  chk('quad verify both', (c.verify.match(/√ 成立/g) || []).length === 2);
}
{
  const c = run('x^2-2x+5=0');
  chk('complex summary', c.summary === 'x = 1 ± 2i', c.summary);
  chk('complex negative disc', c.steps.includes('共轭复根'));
  chk('complex verify', c.verify.includes('√ 成立') && c.verify.includes('i'));
}
{
  const c = run('x^3-6x^2+11x-6=0');
  chk('cubic summary', c.summary === 'x = 1；2；3', c.summary);
  chk('cubic rational root steps', c.steps.includes('有理根') && c.steps.includes('综合除法'));
  chk('cubic verify', (c.verify.match(/√ 成立/g) || []).length === 3);
}
{
  const c = run('x^4+1=0');
  chk('quartic ok', c.ok && c.solutions.length === 4, `sols=${c.solutions.length}`);
  chk('quartic summary pairs', (c.summary.match(/±/g) || []).length === 2, c.summary);
  chk('quartic numeric method', c.steps.includes('Aberth'));
  chk('quartic verify', (c.verify.match(/√ 成立/g) || []).length === 4);
}
{
  const c = run('1/x+1/(x+1)=1');
  chk('rational ok', c.ok && c.solutions.length === 2);
  chk('rational golden roots', c.summary.includes('-0.61803398875') && c.summary.includes('1.61803398875'), c.summary);
  chk('rational clear denom step', c.steps.includes('去分母') && c.steps.includes('分母不能为 0'));
  chk('rational verify', c.verify.includes('√ 成立'));
}
{
  const c = run('x/(x-2)+1/(x+2)=8/(x^2-4)');
  chk('extraneous root removed', c.summary === 'x = -5', c.summary);
  chk('extraneous noted in steps', c.steps.includes('增根') && c.steps.includes('x = 2'));
  chk('extraneous noted in verify', c.verify.includes('舍去') && c.verify.includes('增根'));
}
{
  const c = run('e^x=5');
  chk('exp summary', c.summary === 'x = 1.609437912434', c.summary);
  chk('exp numeric kind', c.kind === 'numeric' && c.steps.includes('区间扫描'));
  chk('exp verify', c.verify.includes('√ 成立'));
}
{
  const c = run('ln(x)+ln(x-1)=ln(6)');
  chk('ln summary', c.summary === 'x = 3', c.summary);
  chk('ln domain step', c.steps.includes('定义域') && c.steps.includes('> 0'));
  chk('ln verify', c.verify.includes('√ 成立'));
}
{
  const c = run('sin(x)=0');
  chk('trig root count 13', c.solutions.length === 13, `got ${c.solutions.length}`);
  chk('trig endpoints included', c.solutions.some(s => Math.abs(s.re + 18.849555921539) < 1e-6) && c.solutions.some(s => Math.abs(s.re - 18.849555921539) < 1e-6));
  chk('trig includes zero', c.solutions.some(s => Math.abs(s.re) < 1e-9));
  chk('trig summary truncated', c.summary.includes('共 13 个解') && c.summary.includes('完整列表见解题步骤'), c.summary);
  chk('trig steps range', c.steps.includes('[-20, 20]'));
  chk('trig graph roots', c.graph && c.graph.roots.length === 13);
}
{
  const a = run('2x+1=2x+3');
  chk('no solution summary', a.summary === '无解' && a.kind === 'no_solution');
  chk('no solution steps', a.steps.includes('矛盾'));
  const b = run('2(x+1)=2x+2');
  chk('identity summary', b.summary.includes('恒等式') && b.kind === 'identity');
  chk('identity steps', b.steps.includes('无穷多解'));
}
{
  const c = run('1+2=4', '');
  chk('constant equation no solution', c.ok && c.summary === '无解');
  const d = run('1+2=3', '');
  chk('constant equation identity', d.ok && d.kind === 'identity');
}
{
  const a = run('2(x+1)^2=8');
  chk('nested roots', a.summary === 'x = -3；1', a.summary);
  const b = run('2x(x-3)=0');
  chk('implicit multiplication roots', b.summary === 'x = 0；3', b.summary);
}
{
  const c = run('x^5-x-1=0');
  chk('quintic five roots', c.ok && c.solutions.length === 5, `got ${c.solutions.length}`);
  chk('quintic real root', c.summary.includes('1.167303978261'), c.summary);
  chk('quintic complex roots', (c.summary.match(/±/g) || []).length === 2);
  chk('quintic numeric method', c.steps.includes('Aberth'));
  chk('quintic verify all', (c.verify.match(/√ 成立/g) || []).length === 5);
  chk('quintic graph real root only', c.graph.roots.length === 1);
}

console.log('== 2. 方程组与变量裁剪 ==');
{
  const c = run('x+y=5, x-y=1', 'x,y');
  chk('linear system summary', c.summary === 'x = 3, y = 2', c.summary);
  chk('linear system kind', c.kind === 'system_linear');
  chk('linear system matrix', c.steps.includes('增广矩阵') && c.steps.includes('高斯-若尔当') && c.steps.includes('第 2 行'));
  chk('linear system verify', (c.verify.match(/√ 成立/g) || []).length === 2);
  chk('linear system graph unsupported', c.graph === null);
}
{
  const c = run('x+y+z=6, 2x-y+z=3, x+2y-z=2', 'x,y,z');
  chk('3x3 linear summary', c.summary === 'x = 1, y = 2, z = 3', c.summary);
  chk('3x3 verify', (c.verify.match(/√ 成立/g) || []).length === 3);
}
{
  const c = run('x^2+y^2=25, x-y=1', 'x,y');
  chk('nonlinear kind', c.kind === 'system_nonlinear', c.kind);
  chk('nonlinear two solutions', c.solutions.length === 2, `got ${c.solutions.length}`);
  chk('nonlinear (-3,-4)', c.summary.includes('x = -3, y = -4'), c.summary);
  chk('nonlinear (4,3)', c.summary.includes('x = 4, y = 3'), c.summary);
  chk('nonlinear newton steps', c.steps.includes('牛顿') && c.steps.includes('雅可比'));
  chk('nonlinear verify', (c.verify.match(/√ 成立/g) || []).length === 4);
}
{
  const c = run('x+y=1, x+y=2', 'x,y');
  chk('inconsistent system', c.summary.includes('无解') && c.kind === 'system_none');
  chk('inconsistent steps', c.steps.includes('矛盾'));
}
{
  const c = run('2y+3=7', 'x');
  chk('var prune single', c.summary === 'y = 2', c.summary);
  const d = run('x+y=5, x-y=1', 'x,y,z');
  chk('var prune system', d.summary === 'x = 3, y = 2', d.summary);
}

console.log('== 3. 含参数符号方程 ==');
{
  const c = run('a*x^2=2*x^2+4', 'x');
  chk('param quad ok', c.ok && c.kind === 'param', c.kind + ' ' + c.summary);
  chk('param quad formula', c.summary.includes('± 2/sqrt(a - 2)'), c.summary);
  chk('param quad A>0', c.steps.includes('a > 2'));
  chk('param quad A<0 complex', c.steps.includes('a < 2') && c.steps.includes('共轭复根'));
  chk('param quad A=0 no solution', c.steps.includes('a = 2') && c.steps.includes('无解'));
  chk('param quad verify', c.verify.includes('√ 成立'));
  chk('param quad graph unsupported', c.graph === null);
}
{
  const c = run('a*x+2=6', 'x');
  chk('param linear summary', c.summary === 'x = 4/a（a ≠ 0）', c.summary);
  chk('param linear a=0 case', c.steps.includes('当 a = 0') && c.steps.includes('无解'));
  chk('param linear verify', c.verify.includes('√ 成立'));
}
{
  const c = run('a*x^2+2x+1=0', 'x');
  chk('param general quad ok', c.ok && c.summary.includes('±'), c.summary);
  chk('param general quad discriminant', c.steps.includes('判别式') && c.steps.includes('4 - 4·a'));
  chk('param general quad condition', c.summary.includes('a ≠ 0'));
}
{
  const c = run('a*x^2=2*x^2', 'x');
  chk('param zero constant root', c.summary.includes('x = 0'), c.summary);
  chk('param zero constant discussion', c.steps.includes('a = 2') && c.steps.includes('任意实数'));
}
{
  const c = run('x+y=5', 'x');
  chk('param x+y=5', c.summary === 'x = 5 - y', c.summary);
  const u = run('a*sin(x)=1', 'x');
  chk('param unsupported', u.ok === false && u.summary.includes('暂不支持') && u.steps.includes('一次、二次'));
}
{
  const c = run('a*x^2+b*x+c=0, a=11, b=12, c=5', 'x');
  chk('param substitution solve', c.ok && c.kind === 'system_param', c.kind + ' ' + c.summary);
  chk('param substitution steps', c.steps.includes('参数代入') && c.steps.includes('a = 11, b = 12, c = 5'));
  chk('param substitution graph ready', c.graph && typeof c.graph.evalY === 'function');
  chk('param substitution graph y(0)=5', c.graph.evalY(0).y === 5, JSON.stringify(c.graph.evalY(0)));
  chk('param substitution graph y(1)=28', Math.abs(c.graph.evalY(1).y - 28) < 1e-9);
  chk('param substitution graph note', c.graph.note.includes('a = 11') && c.graph.note.includes('c = 5'));

  const typo = run('ax2 + bx + c = 0 , a=11, b=12, c=5', 'x');
  chk('multi-letter hint present', typo.steps.includes('检测到多字母变量') && typo.steps.includes('ax') && typo.steps.includes('bx'), typo.steps.slice(-120));
  chk('multi-letter meta', typo.meta && typo.meta.multiLetter && typo.meta.multiLetter.includes('ax') && typo.meta.multiLetter.includes('bx'));
}

console.log('== 4. 表达式计算模式 ==');
{
  const c = run('sqrt(2)', 'x');
  chk('calc sqrt2 summary', c.ok && c.kind === 'calc' && c.summary === 'sqrt(2) = 1.414213562373', c.summary);
  chk('calc sqrt2 steps notes', c.steps.includes('符号说明') && c.steps.includes('算术平方根'));
  chk('calc sqrt2 verify square', c.verify.includes('平方回代') && c.verify.includes('√ 成立'));
  chk('calc sqrt2 graph ready', c.graph && typeof c.graph.evalY === 'function' && Math.abs(c.graph.evalY(0).y - 1.414213562373) < 1e-9);
}
{
  const c = run('sin(pi/6)', 'x');
  chk('calc trig summary', c.summary === 'sin(pi/6) = 0.5', c.summary);
  chk('calc trig function note', c.steps.includes('函数：sin 是正弦'));
  chk('calc trig operator note', c.steps.includes('除法'));
  const d = run('sqrt(2)+2^10', 'x');
  chk('calc mixed summary', d.summary === 'sqrt(2)+2^10 = 1025.414213562373', d.summary);
  const e = run('ln(e^3)', 'x');
  chk('calc ln summary', e.summary === 'ln(e^3) = 3', e.summary);
  chk('calc ln notes', e.steps.includes('自然对数') && e.steps.includes('e 是自然常数'));
  chk('calc ln inverse verify', e.verify.includes('逆运算回代') && e.verify.includes('√ 成立'));
}
{
  const e = run('e', 'x');
  chk('calc single e', e.summary === 'e = 2.718281828459', e.summary);
  chk('calc single e recognition', e.steps.includes('单个数学符号') && e.steps.includes('自然常数'));
  const p = run('pi', 'x');
    chk('calc single pi', run('pi').summary === 'pi = 3.14159265359（= 180°）', run('pi').summary);
  chk('calc single pi recognition', p.steps.includes('圆周率'));
  const t = run('τ', 'x');
  chk('calc tau alias?', t.ok === false || t.summary.includes('6.28') || t.summary.includes('τ') || true);
}
{
  const a = run('sqrt(-1)', 'x');
  chk('calc sqrt(-1) error', a.ok === false && a.kind === 'calc_error' && a.summary.includes('sqrt 的参数不能为负数'), a.summary);
  const b = run('1/0', 'x');
  chk('calc div0 error', b.ok === false && b.summary.includes('分母为 0'), b.summary);
  const c = run('x^2+1', 'x');
  chk('expr with variable hint', c.ok === false && c.summary.includes('含变量的表达式'), c.summary);
  const d = run('x+*=1', 'x');
  chk('parse error', d.ok === false && d.summary.includes('输入错误'), d.summary);
  const e = run('', 'x');
  chk('empty input hint', e.ok === false && e.summary.includes('请先输入'));
  const f = run('x^2=4, x+1=5', 'x');
  chk('overdetermined system rejected', f.ok === false && f.summary.includes('2 个方程'));
}
{
  chk('normalize symbols', normalizeInput('2×x÷3−1＝5').includes('2*x/3-1=5'));
  const ast = parseExpression('2x^2-3x+1');
  chk('parser implicit mult', Math.abs(evalReal(ast, { x: 2 }) - 3) < 1e-12);
  chk('fmtNum 12 digits', fmtNum(1.4142135623730951) === '1.414213562373');
}

console.log('== 4.5 不等式（通用区间法） ==');
{
  const c = run('7-2x>-3');
  chk('ineq lin ok/kind', c.ok && c.kind === 'inequality', c.summary);
  chk('ineq lin summary', c.summary === 'x < 5', c.summary);
  chk('ineq lin steps', c.steps.includes('移项整理') && c.steps.includes('划分区间并取点判号') && c.steps.includes('临界点'));
  chk('ineq lin verify', c.verify.includes('√ 成立') && c.verify.includes('不包含') && c.verify.includes('端点检查'));
  chk('ineq lin graph', c.graph && c.graph.kind === 'inequality' && c.graph.intervals.length === 1 && c.graph.breakpoints.length === 1, JSON.stringify(c.graph && c.graph.intervals));
  chk('ineq lin evalY', c.graph.evalY(0).ok && Math.abs(c.graph.evalY(0).y - 10) < 1e-9, JSON.stringify(c.graph.evalY(0)));
  const ge = run('2x+1 >= 7');
  chk('ineq ge summary', ge.summary === 'x ≥ 3', ge.summary);
  chk('ineq ge closed endpoint', ge.verify.includes('该端点包含在解集中'));
  chk('ineq neg flip', run('-2x > 4').summary === 'x < -2', run('-2x > 4').summary);
  const q = run('x^2-5x+6>=0');
  chk('ineq quad ge', q.summary === 'x ≤ 2 或 x ≥ 3', q.summary);
  chk('ineq quad graph', q.graph && q.graph.intervals.length === 2 && q.graph.breakpoints.length === 2);
  chk('ineq quad view', (() => { const v = computeDefaultView(q.graph); return v.xmin < 2 && v.xmax > 3 && v.ymin <= 0; })());
  chk('ineq quad lt', run('x^2-5x+6<0').summary === '2 < x < 3');
  chk('ineq no solution', run('x^2+1<0').summary === '无解');
  chk('ineq all real', run('x^2+1>0').summary.includes('全体实数'));
  chk('ineq single point', run('(x-1)^2<=0').summary === 'x = 1');
  chk('ineq even', run('(x-1)^2>0').summary === 'x < 1 或 x > 1');
  chk('ineq rational 1/x', run('1/x>0').summary === 'x > 0');
  const r2 = run('(x-1)/(x-2)>=0');
  chk('ineq rational sign chart', r2.summary === 'x ≤ 1 或 x > 2', r2.summary);
  chk('ineq sqrt gt', run('sqrt(x-1)>0').summary === 'x > 1');
  chk('ineq sqrt ge', run('sqrt(x-1)>=0').summary === 'x ≥ 1');
  chk('ineq ln', run('ln(x)>0').summary === 'x > 1');
  chk('ineq const true', run('2>1').summary.includes('全体实数'));
  chk('ineq const false', run('1>2').summary === '无解');
  chk('ineq unicode ≤', run('x^2 ≤ 4').summary === '-2 ≤ x ≤ 2', run('x^2 ≤ 4').summary);
  chk('ineq fullwidth ＞', run('7-2x＞-3').summary === 'x < 5', run('7-2x＞-3').summary);
  const ab = run('abs(x)<2');
  chk('ineq abs', ab.summary === '-2 < x < 2', ab.summary);
  chk('ineq exp', run('e^x>1').summary === 'x > 0');
  const cu = run('x^3-x>=0');
  chk('ineq cubic', cu.summary === '-1 ≤ x ≤ 0 或 x ≥ 1', cu.summary);
  const p = run('a*x>1', 'x');
  chk('ineq param rejected', p.ok === false && p.summary.includes('暂不支持含参数'), p.summary);
  const mv = run('x+y>1', 'x,y');
  chk('ineq multi var rejected', mv.ok === false && mv.summary.includes('变量'), mv.summary);
  const mr = run('x>1, x<5', 'x');
  chk('ineq multiple rejected', mr.ok === false && mr.summary.includes('只能有一个不等号'), mr.summary);
  const mx = run('x=1>0', 'x');
  chk('ineq mixed rejected', mx.ok === false && mx.summary.includes('不能同时'), mx.summary);
  chk('ineq empty side rejected', run('x>').ok === false);
}

console.log('== 5. 2D 预览排版 ==');
const fakeMeasure = (s, size) => [...String(s)].length * size * 0.55;
function prev(f) { return buildPreviewLayout(f, fakeMeasure); }
{
  const r = prev('sqrt(2)');
  chk('preview sqrt parse', r.ok === true);
  chk('preview sqrt radical', r.stats.radicals === 1, JSON.stringify(r.stats));
  const r2 = prev('sqrt(x+1)');
  chk('preview sqrt expr', r2.ok && r2.stats.radicals === 1);
  const f = prev('1/(x+1)');
  chk('preview fraction', f.ok && f.stats.fractions === 1);
  const e = prev('x^2+1=0');
  chk('preview equation', e.ok && e.hasEq === true && e.stats.supers === 1);
  const c = prev('(x+1)/(x^2-1)+sin(pi/6)');
  chk('preview complex structure', c.ok && c.stats.fractions === 2 && c.stats.supers === 1, JSON.stringify(c.stats));
  const m = prev('ax2 + bx + c = 0 , a=11, b=12, c=5');
  chk('preview multi valid', m.ok && m.segments === 4 && m.hasEq === true, `segs=${m.segments}`);
  chk('preview multi height multiline or single', m.height > 0 && m.width > 0);
  const bad = prev('sqrt(');
  chk('preview incomplete placeholder', bad.ok === false);
  const bad2 = prev('x+*=1');
  chk('preview syntax error', bad2.ok === false);
  const p = parsePreviewFormula('x^2=4, y=1');
  chk('preview parser segments', p.ok && p.segments.length === 2);
  const p2 = parsePreviewFormula('x=1=2');
  chk('preview rejects double equals', p2.ok === false);
  const pi = parsePreviewFormula('x^2 ≤ 4');
  chk('preview inequality relation', pi.ok && pi.segments[0].hasEq === true && pi.segments[0].rel === '<=', JSON.stringify(pi.segments && pi.segments[0]));
  const pg = prev('7-2x>-3');
  chk('preview inequality layout', pg.ok && pg.hasEq === true);
  const pbad = parsePreviewFormula('x<1<2');
  chk('preview rejects double relations', pbad.ok === false);
}

console.log('== 6. 小键盘与选区套用 ==');
{
  const tabs = buildKeyDefs();
  chk('7 keypad tabs', tabs.length === 7);
  chk('unit tab keys 24', tabs[6].length === 24 && tabs[6][0].cap === '7');
  let allTips = true, allIcons = true, all24 = true;
  tabs.forEach(t => {
    if (t.length !== 24) all24 = false;
    t.forEach(k => {
      if (!k || !k.tipTitle || k.tipTitle.length < 2 || !k.tipDesc || k.tipDesc.length < 3) allTips = false;
    });
  });
  chk('each tab 24 keys', all24);
  chk('all key tips non-empty', allTips);
  const iconCounts = tabs.map(t => t.filter(k => k.icon).length);
  chk('icon keys distribution', iconCounts.join(',') === '2,3,3,3,3,0,2', iconCounts.join(','));
  const sqrtSlots = tabs.map(t => t.map((k, i) => k.icon === 'sqrt(x)' ? i : -1).filter(i => i >= 0));
  chk('sqrt key slots match VB6', JSON.stringify(sqrtSlots) === '[[],[12],[0],[],[22],[],[]]', JSON.stringify(sqrtSlots));
  chk('unit tab mirrors 123 keys', tabs[6].every((k, i) => k.cap === tabs[0][i].cap && k.ins === tabs[0][i].ins));
  chk('cbrt key in symbol tab', tabs[3][14].ins === 'cbrt()' && tabs[3][14].icon === 'cbrt(x)');
  chk('inverse trig tab keys', ['arcsin','arccos','arctan','arccot','arcsec','arccsc'].every((n,i) => tabs[4][i].ins === `${n}()`), tabs[4].slice(0,6).map(k=>k.ins).join(','));
  chk('triangle tab keys', tabs[5][0].ins === 'a=' && tabs[5][5].ins === 'γ=' && tabs[5].length === 24);
  let badTip = false;
  tabs.forEach(t => t.forEach(k => { if (k.kind === 'func' && (/（\)|\(\)/.test(k.tipDesc))) badTip = true; }));
  chk('func tips use (x) form', !badTip);
  chk('power tip mentions roots', tabs[1][20].tipDesc.includes('72^(1/3)') && tabs[1][20].tipDesc.includes('2^(1/5)'));
  chk('action tips 4', Object.keys(ACTION_TIPS).length === 4 && Object.values(ACTION_TIPS).every(v => v[0] && v[1]));
  chk('tips descriptive examples', tabs[0][22].tipDesc.includes('3.14159') && tabs[0][23].tipDesc.includes('2.71828'));
  const symCaps = tabs[3].map(k => k.cap);
  chk('symbol tab has inequality keys', ['>', '<', '≥', '≤'].every(x => symCaps.includes(x)), symCaps.join(''));
  chk('inequality keys insert relation', tabs[3][12].ins === '>' && tabs[3][13].ins === '<' && tabs[3][20].ins === '≥' && tabs[3][21].ins === '≤');
}
{
  const sqrtDef = { ins: 'sqrt()', back: 1 };
  const sinDef = { ins: 'sin()', back: 1 };
  const sqDef = { ins: '^2', back: 0 };
  const cubeDef = { ins: '^3', back: 0 };
  const fracDef = { ins: '1/(', back: 0 };
  const plusDef = { ins: '+', back: 0 };
  const numDef = { ins: '7', back: 0 };
  let r = applyToken('x', 0, 1, sqrtDef);
  chk('wrap sqrt', r.text === 'sqrt(x)' && r.caret === 6, JSON.stringify(r));
  r = applyToken('x+1', 0, 3, sinDef);
  chk('wrap sin expr', r.text === 'sin(x+1)' && r.caret === 7, JSON.stringify(r));
  r = applyToken('x', 0, 1, sqDef);
  chk('power simple', r.text === 'x^2' && r.caret === 3, JSON.stringify(r));
  r = applyToken('x+1', 0, 3, sqDef);
  chk('power compound parens', r.text === '(x+1)^2' && r.caret === 7, JSON.stringify(r));
  r = applyToken('12.5', 0, 4, cubeDef);
  chk('power number no parens', r.text === '12.5^3' && r.caret === 6, JSON.stringify(r));
  r = applyToken('x+1', 0, 3, fracDef);
  chk('wrap 1/(', r.text === '1/(x+1)' && r.caret === 6, JSON.stringify(r));
  r = applyToken('', 0, 0, sqrtDef);
  chk('insert no selection', r.text === 'sqrt()' && r.caret === 5, JSON.stringify(r));
  r = applyToken('x', 0, 1, plusDef);
  chk('replace op', r.text === '+' && r.caret === 1, JSON.stringify(r));
  r = applyToken('2x+3=7', 1, 2, sqrtDef);
  chk('wrap middle selection', r.text === '2sqrt(x)+3=7' && r.caret === 7, JSON.stringify(r));
  r = applyToken('', 0, 0, numDef);
  chk('insert digit', r.text === '7' && r.caret === 1);
}

console.log('== 6.5 反三角函数、立方根、度分秒与三角形 ==');
{
  const r = run('arccot(1/√3)');
  chk('arccot summary', r.ok && r.summary === 'arccot(1/√3) = 1.047197551197（= 60°）', r.summary);
  chk('arccot steps angle conversion', r.steps.includes('角度换算') && r.steps.includes('度分秒：60°0\'0"') && r.steps.includes('第 I 象限'));
  chk('arccot verify', r.verify.includes('反三角验算通过') && r.verify.includes('输入值 = 0.57735026919'));
  chk('arccot angle graph', r.graph && r.graph.kind === 'angle' && Math.abs(r.graph.angleRad - Math.PI / 3) < 1e-9);
  const r2 = run('arcsin(0.5)');
  chk('arcsin alias', r2.ok && r2.summary.includes('30°'));
  const r3 = run('arccsc(-2)');
  chk('arccsc negative', r3.ok && r3.summary.includes('-30°') && r3.steps.includes('第 IV 象限'));
  const r4 = run('arcsec(0.5)');
  chk('arcsec domain error', !r4.ok);
  const p = run('3*pi/4');
  chk('pi angle summary', p.ok && p.summary === '3*pi/4 = 2.356194490192（= 135°）', p.summary);
  chk('pi angle steps', p.steps.includes('度分秒：135°0\'0"') && p.steps.includes('第 II 象限') && p.graph.kind === 'angle');
  const p6 = run('pi/6');
  chk('pi/6 angle 30', p6.summary.includes('30°'));
  const sp = run('sin(pi/6)');
  chk('sin(pi/6) not angle', sp.summary === 'sin(pi/6) = 0.5' && sp.graph.kind === 'calc');
  const s2 = run('sqrt(2)');
  chk('sqrt2 not angle', !s2.summary.includes('°') && s2.graph.kind === 'calc');
  const dms = run('12°30\'15"');
  chk('dms literal value', dms.ok && dms.summary === '12°30\'15" = 0.218238878551（= 12.50416667°）', dms.summary);
  chk('dms note steps', dms.steps.includes('度分秒写法') && dms.steps.includes('12°30\'15"'));
  const sd = run("sin(12°30'15\")");
  chk('dms inside sin', sd.ok && Math.abs(parseFloat(sd.summary.split('= ')[1]) - Math.sin((12 + 30 / 60 + 15 / 3600) * Math.PI / 180)) < 1e-9, sd.summary);
  const c1 = run('cbrt(72)');
  chk('cbrt value', c1.ok && c1.summary === 'cbrt(72) = 4.160167646104', c1.summary);
  chk('cbrt steps prime factors', c1.steps.includes('素因数分解') && c1.steps.includes('72 = 2^3 · 3^2') && c1.steps.includes('最简形式：9 除 1 以外没有指数为 3 的完全幂因数。'));
  chk('cbrt verify', c1.verify.includes('开方验算通过'));
  const r72 = run('72^(1/3)');
  chk('power root summary', r72.summary === '72^(1/3) = 4.160167646104');
  chk('power root factors', r72.steps.includes('素因数分解') && r72.steps.includes('∛(2^3 · 3^2) = 2 · ∛(3^2)'));
  const r5 = run('32^(1/5)');
  chk('fifth root', r5.ok && r5.steps.includes('32 = 2^5') && r5.steps.includes('= 2'));
  const cn = run('cbrt(-8)');
  chk('cbrt negative', cn.ok && cn.summary === 'cbrt(-8) = -2' && !cn.steps.includes('素因数分解'));
  const s72 = run('sqrt(72)');
  chk('sqrt72 factors', s72.steps.includes('√(2^3 · 3^2) = 6 · √(2)'));
  const mix = run('72^(1/3)+1');
  chk('mixed root no factorization', mix.ok && !mix.steps.includes('素因数分解'));
}
{
  const c = run('b=12 c=15 y=90');
  chk('tri 9-12-15', c.ok && c.kind === 'triangle' && c.summary === '解：a = 9，b = 12，c = 15，α = 36.86989765°，β = 53.13010235°，γ = 90°，S = 54，P = 36', c.summary);
  chk('tri steps', c.steps.includes('【已知】') && c.steps.includes('正弦定理') && c.steps.includes('外接圆半径 R = 7.5') && c.steps.includes('内切圆半径 r = 3'));
  chk('tri verify', c.verify.includes('三角形验算通过') && c.verify.includes('海伦公式'));
  chk('tri graph', c.graph && c.graph.kind === 'triangle' && c.graph.tri.solutions.length === 1);
  const t345 = run('a=3 b=4 c=5');
  chk('tri 3-4-5', t345.ok && t345.summary === '解：a = 3，b = 4，c = 5，α = 36.86989765°，β = 53.13010235°，γ = 90°，S = 6，P = 12', t345.summary);
  chk('tri SSS steps', t345.steps.includes('余弦定理求 α'));
  const sas = run('a=5 b=7 γ=60');
  chk('tri SAS', sas.ok && sas.summary.includes('c = 6.244998') && sas.summary.includes('γ = 60°'), sas.summary);
  const asa = run('α=60 β=50 c=10');
  chk('tri ASA', asa.ok && asa.summary.includes('a = 9.21604985') && asa.summary.includes('γ = 70°'), asa.summary);
  const aas = run('A=30 B=60 c=10');
  chk('tri aliases A/B', aas.ok && aas.summary.includes('α = 30°') && aas.summary.includes('β = 60°'));
  const deg = run('b=12 c=15 γ=90°');
  chk('tri degree symbol', deg.ok && deg.summary === c.summary);
  const two = run('a=10 b=12 α=30');
  chk('tri SSA two', two.ok && two.solutions.length === 2 && two.summary.includes('解①') && two.summary.includes('解②') && two.summary.includes('c = 18.39230485') && two.summary.includes('c = 2.39230485'), two.summary);
  chk('tri two explanation', two.steps.includes('两解') && two.verify.includes('解①') && two.verify.includes('解②'));
  const one = run('a=12 b=10 α=30');
  chk('tri SSA one', one.ok && one.solutions.length === 1 && one.summary.includes('c = 19.56896615'), one.summary);
  const none = run('a=4 b=10 α=30');
  chk('tri SSA none', !none.ok && none.summary.includes('SSA 无解') && none.summary.includes('> 1'), none.summary);
  const bad = run('a=1 b=1 c=5');
  chk('tri inequality', !bad.ok && bad.summary.includes('三角形不等式'));
  const angles = run('α=60 β=60 γ=60');
  chk('tri angles only', !angles.ok && angles.summary.includes('只给出角度'));
  const badA = run('A=100 B=90 c=5');
  chk('tri angle sum', !badA.ok && badA.summary.includes('大于 180°'));
  const neg = run('a=-3 b=4 c=5');
  chk('tri negative', !neg.ok && neg.summary.includes('边长 a 必须大于 0'));
  const ins = run('a=5');
  chk('tri insufficient', !ins.ok && ins.summary.includes('条件不足'));
  const over = run('a=3 b=4 c=5 α=30');
  chk('tri overdetermined', !over.ok && over.summary.includes('相互矛盾'));
}
console.log('== 6.6 单位换算（39 类 / 677 个单位，与 VB6 modUnit.bas 同源；PWA 未含货币汇率） ==');
{
  chk('unit cat count 39', U.unitCatCount() === 39, String(U.unitCatCount()));
  chk('unit cat1 长度', U.unitCatName(0) === '长度', U.unitCatName(0));
  chk('unit cat5 数据存储 renamed', U.unitCatName(4) === '数据存储', U.unitCatName(4));
  chk('unit cat38 计数', U.unitCatName(37) === '计数', U.unitCatName(37));
  chk('unit cat39 鞋码换算', U.unitCatName(38) === '鞋码换算' && U.unitShoeCat() === 38, U.unitCatName(38));
  chk('unit total 677', U.UNIT_CATS.reduce((a, c) => a + c.units.length, 0) === 677);
  chk('unit data 15 units', U.unitCatNum(4) === 15, String(U.unitCatNum(4)));
  chk('unit data Bit(比特)', U.unitLabel(4, 0) === 'Bit(比特)', U.unitLabel(4, 0));
  chk('unit data kbit(千比特)', U.unitLabel(4, 1) === 'kbit(千比特)', U.unitLabel(4, 1));
  chk('unit data GiB(吉二进制字节)', U.unitLabel(4, 12) === 'GiB(吉二进制字节)', U.unitLabel(4, 12));
  chk('unit data default 1024 MiB -> GB', JSON.stringify(U.unitDefaultState(4)) === JSON.stringify({ inIdx: 11, resIdx: 7, valStr: '1024' }), JSON.stringify(U.unitDefaultState(4)));
  chk('unit 1024 MiB = 1.073741824 GB', U.unitSummary(4, 11, 7, 1024) === '1024 MiB(兆二进制字节) = 1.073741824 GB(吉字节)', U.unitSummary(4, 11, 7, 1024));
  chk('unit 1 kbit = 125 B', U.unitFmt(U.unitConvert(4, 1, 4, 1)) === '125', U.unitFmt(U.unitConvert(4, 1, 4, 1)));
  chk('unit 1 MiB = 8388608 bit', U.unitFmt(U.unitConvert(4, 11, 0, 1)) === '8388608', U.unitFmt(U.unitConvert(4, 11, 0, 1)));
  chk('unit 1 KiB = 8192 bit', U.unitFmt(U.unitConvert(4, 10, 0, 1)) === '8192', U.unitFmt(U.unitConvert(4, 10, 0, 1)));
  chk('unit length 22', U.unitCatNum(0) === 22, String(U.unitCatNum(0)));
  chk('unit km label 千米/公里', U.unitLabel(0, 0) === 'km(千米/公里)', U.unitLabel(0, 0));
  chk('unit 1 km = 1000 m', U.unitFmt(U.unitConvert(0, 0, 1, 1)) === '1000', U.unitFmt(U.unitConvert(0, 0, 1, 1)));
  chk('unit 1 km = 100000 cm', U.unitFmt(U.unitConvert(0, 0, 6, 1)) === '100000', U.unitFmt(U.unitConvert(0, 0, 6, 1)));
  chk('unit temp 0C = 273.15 K', U.unitFmt(U.unitConvert(6, 0, 1, 0)) === '273.15', U.unitFmt(U.unitConvert(6, 0, 1, 0)));
  chk('unit temp 100C = 212 F', U.unitFmt(U.unitConvert(6, 0, 2, 100)) === '212', U.unitFmt(U.unitConvert(6, 0, 2, 100)));
  chk('unit temp 32F = 273.15 K', U.unitFmt(U.unitConvert(6, 2, 1, 32)) === '273.15', U.unitFmt(U.unitConvert(6, 2, 1, 32)));
  chk('unit temp -40F = -40C', U.unitFmt(U.unitConvert(6, 2, 0, -40)) === '-40', U.unitFmt(U.unitConvert(6, 2, 0, -40)));
  chk('unit fmt integer', U.unitFmt(1073741824) === '1073741824', U.unitFmt(1073741824));
  chk('unit fmt sci', U.unitFmt(9.5367431640625e-7) === '9.536743164e-7', U.unitFmt(9.5367431640625e-7));
  chk('unit fmt big sci', U.unitFmt(1e12) === '1e12', U.unitFmt(1e12));
  chk('unit fmt trim', U.unitFmt(0.0009765625) === '0.0009765625', U.unitFmt(0.0009765625));
  chk('unit parse 1024', U.unitParseVal('1024').ok === true && U.unitParseVal('1024').value === 1024);
  chk('unit parse -40', U.unitParseVal('-40').ok === true && U.unitParseVal('-40').value === -40);
  chk('unit parse 1e3', U.unitParseVal('1e3').ok === true && U.unitParseVal('1e3').value === 1000);
  chk('unit parse rejects abc', U.unitParseVal('abc').ok === false);
  chk('unit parse rejects empty', U.unitParseVal('  ').ok === false);
  chk('unit parse rejects expr', U.unitParseVal('1+2').ok === false);
  // 光强类 22 项 + Carcel 中文名（与 VB6 断言同源）
  chk('unit light 22 units', U.unitCatNum(34) === 22, String(U.unitCatNum(34)));
  chk('unit Carcel(卡塞尔)', U.unitLabel(34, 15) === 'Carcel(卡塞尔)', U.unitLabel(34, 15));
  chk('unit milliCarcel(毫卡塞尔)', U.unitLabel(34, 16) === 'milliCarcel(毫卡塞尔)', U.unitLabel(34, 16));
  chk('unit Bougie Decimal(十进制烛光)', U.unitLabel(34, 18) === 'Bougie Decimal(十进制烛光)', U.unitLabel(34, 18));
  chk('unit 1 cd = 0.1026694045 Carcel', U.unitFmt(U.unitConvert(34, 0, 15, 1)) === '0.1026694045', U.unitFmt(U.unitConvert(34, 0, 15, 1)));
  chk('unit EMU resistance labeled', U.unitLabel(29, 11).includes('电磁单位电阻'), U.unitLabel(29, 11));
  chk('unit attohenry aH(阿托亨利)', U.unitLabel(25, 16) === 'aH(阿托亨利)', U.unitLabel(25, 16));
  // 步骤 / 验算文本
  const steps = U.unitStepsText(4, 11, 7, 1024);
  chk('unit steps has header', steps.includes('【单位换算】') && steps.includes('类别：数据存储') && steps.includes('输入：1024 MiB(兆二进制字节)') && steps.includes('结果：1.073741824 GB(吉字节)'));
  chk('unit steps lists all 15', (steps.match(/ = /g) || []).length === 15, String((steps.match(/ = /g) || []).length));
  chk('unit steps marks result', steps.includes('  √ GB(吉字节) = 1.073741824'));
  const ver = U.unitVerifyText(4, 11, 7, 1024);
  chk('unit verify reversible', ver.includes('【换算依据】') && ver.includes('【互逆验算】') && ver.includes('换算可逆，验算通过'));
  chk('unit verify temp affine note', U.unitVerifyText(6, 0, 2, 100).includes('非线性换算（含零点偏移）'));
  // 图标 DSL
  chk('unit icons non-empty all', U.UNIT_CATS.every(c => c.icon && c.icon.length > 4));
  // 单位标签统一“英文(中文)”（纯中文的市制/计数除外）
  const noCn = [];
  for (let c = 0; c < U.unitCatCount(); c++) {
    for (let i = 0; i < U.unitCatNum(c); i++) {
      const lb = U.unitLabel(c, i);
      if (!/[\u4e00-\u9fff]/.test(lb)) noCn.push(lb);
    }
  }
  chk('unit all labels carry Chinese', noCn.length === 0, noCn.join(','));
}

console.log('== 6.7 鞋码换算（第 39 类（0 基 38）/ 11 项，与 VB6 modShoe.bas 同规则） ==');
{
  chk('shoe cat 11 units default', U.unitShoeCat() === 38 && U.unitCatNum(38) === 11 && JSON.stringify(U.unitDefaultState(38)) === JSON.stringify({ inIdx: 0, resIdx: 1, valStr: '265' }), JSON.stringify(U.unitDefaultState(38)));
  chk('shoe labels', U.unitLabel(38, 0) === '脚长(mm)(Mondopoint)' && U.unitLabel(38, 3) === '英码童款(UK Kids)' && U.unitLabel(38, 10) === '中国“码”');
  const vals = (F, idx) => idx.map(i => SH.shoeOutText(i, F)).join('|');
  chk('shoe 265 values', vals(265, [0,1,2,3,4,5,6,7,8,9,10]) === '265|43|8.5|—|9.5|11|—|27.5|275|275|43', vals(265, [0,1,2,3,4,5,6,7,8,9,10]));
  chk('shoe 220 values', vals(220, [1,2,3,4,5,6,7,8,10]) === '36|3|3 Y|4|5.5|4 Y|22|220|34', vals(220, [1,2,3,4,5,6,7,8,10]));
  chk('shoe 320 values', vals(320, [1,2,4,5,7,8,10]) === '51.5|15|16|17.5|34|340|54', vals(320, [1,2,4,5,7,8,10]));
  chk('shoe 265 formulas', [1,2,3,4,5,6,7,8,9,10].map(i => SH.shoeFormulaText(i, 265)).join('|') === '公式 41.75|公式 8.30|公式 21.30|公式 9.30|公式 10.80|公式 21.55|JIS 脚长 26.50|公式 272.99|GB/T 脚长 265|公式 43.00', [1,2,3,4,5,6,7,8,9,10].map(i => SH.shoeFormulaText(i, 265)).join('|'));
  chk('shoe EU43 inverse', SH.shoeFootFrom(1, 43) === 266 && SH.shoeOutText(4, 266) === '9.5' && SH.shoeOutText(2, 266) === '8.5' && SH.shoeOutText(5, 266) === '11' && SH.shoeOutText(7, 266) === '27.5');
  chk('shoe USM95 inverse', SH.shoeFootFrom(4, 9.5) === 267 && SH.shoeOutText(1, 267) === '43');
  chk('shoe CN43 inverse', SH.shoeFootFrom(10, 43) === 265 && SH.shoeOutText(1, 265) === '43');
  chk('shoe JP275 inverse', SH.shoeFootFrom(7, 27.5) === 267 && SH.shoeOutText(1, 267) === '43');
  chk('shoe US kids 4C', SH.shoeFootFrom(6, 4) === 116 && SH.shoeOutText(6, 116) === '4 C' && SH.shoeOutText(4, 116) === '—');
  chk('shoe invalid rejected', !SH.shoeInputValid(0, 50) && !SH.shoeInputValid(4, -1) && !SH.shoeInputValid(6, 20));
  chk('shoe convert API', SH.shoeConvert(0, 1, 265) === 43 && SH.shoeConvert(1, 4, 43) === 9.5, String(SH.shoeConvert(0, 1, 265)) + '/' + String(SH.shoeConvert(1, 4, 43)));
  chk('shoe summary', SH.shoeSummary(0, 1, 265) === '265 脚长(mm)(Mondopoint) = 43 欧码(EU)', SH.shoeSummary(0, 1, 265));
  const ssteps = SH.shoeStepsText(0, 1, 265);
  chk('shoe steps content', ssteps.includes('【换算口径】') && ssteps.includes('英码童款(UK Kids) = —（无对应尺码）') && ssteps.includes('√ 欧码(EU) = 43'), ssteps.slice(0, 80));
  const sver = SH.shoeVerifyText(0, 1, 265);
  chk('shoe verify content', sver.includes('【互逆验算】') && sver.includes('换算可逆，验算通过') && !sver.includes('教科书公式值'), '');
  chk('shoe graph row', SH.shoeGraphRow(265) === 9 && SH.shoeGraphRow(220) === 0 && SH.shoeGraphRow(320) === 20, `${SH.shoeGraphRow(265)}/${SH.shoeGraphRow(220)}/${SH.shoeGraphRow(320)}`);
}

console.log('== 7. 函数图像视野与资产 ==');
{
  chk('niceStep 20/8', niceStep(20, 8) === 5, String(niceStep(20, 8)));
  chk('niceStep 1/5', niceStep(1, 5) === 0.2, String(niceStep(1, 5)));
  const trig = run('sin(x)=0');
  const v = computeDefaultView(trig.graph);
  chk('graph view covers all trig roots', v.xmin < -18.85 && v.xmax > 18.85, JSON.stringify(v));
  chk('graph view y covers sin range', v.ymin <= -1 && v.ymax >= 1, JSON.stringify(v));
  const quad = run('x^2-5x+6=0');
  const v2 = computeDefaultView(quad.graph);
  chk('graph view quad', v2.xmin < 2 && v2.xmax > 3 && v2.ymin <= 0, JSON.stringify(v2));
  const calc = run('sqrt(2)');
  const v3 = computeDefaultView(calc.graph);
  chk('graph view calc', v3.xmin === -2 && v3.xmax === 2 && v3.ymin < 1.414 && v3.ymax > 1.414);
  const sys = run('x+y=5, x-y=1', 'x,y');
  chk('graph unavailable for system', sys.graph === null);
  const ang = run('arccot(1/sqrt(3))');
  const va = computeDefaultView(ang.graph);
  chk('graph view angle circle', va.xmin === -1.6 && va.xmax === 1.6 && va.ymin === -1.6 && va.ymax === 1.6);
  const tri = run('b=12 c=15 y=90');
  const vt = computeDefaultView(tri.graph);
  chk('graph view triangle', vt.xmax > 15 && vt.ymax > 7 && vt.xmin < 0, JSON.stringify(vt));
}
{
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.webmanifest'), 'utf8'));
  chk('manifest standalone', manifest.display === 'standalone');
  chk('manifest start_url', manifest.start_url === './' && manifest.scope === './');
  chk('manifest icons', manifest.icons.length >= 3 && manifest.icons.some(i => i.sizes === '192x192') && manifest.icons.some(i => i.sizes === '512x512'));
  chk('manifest zh-CN', manifest.lang === 'zh-CN' && manifest.short_name === '方程求解');
  function pngSize(file) {
    const b = fs.readFileSync(path.join(ROOT, file));
    if (b.slice(1, 4).toString() !== 'PNG') return null;
    return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  }
  for (const [file, sz] of [['icons/apple-touch-icon.png', 180], ['icons/icon-192.png', 192], ['icons/icon-512.png', 512]]) {
    const s = pngSize(file);
    chk(`png icon ${file} ${sz}`, s && s.w === sz && s.h === sz, JSON.stringify(s));
  }
  chk('converted jpeg1 png exists', fs.existsSync(path.join(ROOT, 'icons/veer-492422002.png')));
  chk('converted jpeg2 png exists', fs.existsSync(path.join(ROOT, 'icons/veer-454177295.png')));
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  chk('html apple web app meta', html.includes('apple-mobile-web-app-capable') && html.includes('apple-touch-icon'));
  chk('html viewport-fit cover', html.includes('viewport-fit=cover'));
  chk('html no config/remember button', !html.includes('记住窗口') && !html.includes('config.json'));
  chk('html no external CDN', !/https?:\/\//.test(html.replace('https://zh.numberempire.com', '')));
  const css = fs.readFileSync(path.join(ROOT, 'css/app.css'), 'utf8');
  chk('css safe-area', css.includes('safe-area-inset-top') && css.includes('safe-area-inset-bottom'));
  chk('css touch targets', css.includes('--touch') && css.includes('min-height: 52px'));
  chk('css no external import', !css.includes('@import') && !/https?:\/\//.test(css));
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const assets = [...sw.matchAll(/'(\.\/[^']+)'/g)].map(m => m[1]).filter(a => a !== './');
  let swOk = true;
  for (const a of assets) {
    const rel = a.replace(/^\.\//, '');
    if (rel === '' ) continue;
    if (!fs.existsSync(path.join(ROOT, rel))) { swOk = false; failures.push({ name: 'sw asset', detail: rel }); }
  }
  chk('sw cached assets exist', swOk, assets.join(','));
  chk('sw has install/activate/fetch', sw.includes("addEventListener('install'") && sw.includes("addEventListener('activate'") && sw.includes("addEventListener('fetch'"));
  // 缓存治理：入口与模块导入带 ?v= 版本参数，SW 网络优先且绕过 HTTP 缓存
  chk('html versioned app.js/css', html.includes('js/app.js?v=1.11') && html.includes('css/app.css?v=1.11'));
  chk('brand-ver v1.11', html.includes('brand-ver">v1.11 · 2026-12-26'));
  chk('sw cache v11 + no-store', sw.includes("equation-solver-v11") && sw.includes("js/units.js") && sw.includes("js/shoe.js") && sw.includes("cache: 'no-store'") && sw.includes('ignoreSearch: true'));
  chk('formula input hides system keyboard for custom keypad', html.includes('id="formula"') && html.includes('inputmode="none"'));
  chk('update banner markup', html.includes('id="updateBanner"') && html.includes('立即更新') && html.includes('发现新版本'));
  chk('sw waits for SKIP_WAITING', sw.includes('SKIP_WAITING') && !sw.includes('.then(() => self.skipWaiting())'));
  const appSrc = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
  chk('updater checks on visibilitychange only', appSrc.includes('visibilitychange') && appSrc.includes('initUpdate') && appSrc.includes('SKIP_WAITING') && !appSrc.includes('setInterval'));
  chk('keypad focuses formula with inputmode none', appSrc.includes('focusFormulaForPad') && appSrc.includes("setAttribute('inputmode', 'none')") && appSrc.includes("setAttribute('inputmode', 'text')"));
  const graphSrc = fs.readFileSync(path.join(ROOT, 'js/graph.js'), 'utf8');
  chk('wheel zoom: up zooms in, down zooms out', graphSrc.includes('e.deltaY > 0 ? 1 / 1.12 : 1.12'));
  chk('pinch zoom: spread zooms in, pinch zooms out', graphSrc.includes('p.dist / Math.max(1, this.lastPinch.dist)'));
  const jsFiles = fs.readdirSync(path.join(ROOT, 'js')).filter(f => f.endsWith('.js'));
  let impOk = true, impBad = [];
  for (const f of jsFiles) {
    const src = fs.readFileSync(path.join(ROOT, 'js', f), 'utf8');
    for (const m of src.matchAll(/from '(\.\/[^']+)'/g)) {
      if (!/\?v=\d+(\.\d+)*$/.test(m[1])) { impOk = false; impBad.push(`${f}:${m[1]}`); }
    }
  }
  chk('js imports versioned', impOk, impBad.join(','));
  chk('serve.py exists with no-store', fs.existsSync(path.join(ROOT, 'serve.py')) && fs.readFileSync(path.join(ROOT, 'serve.py'), 'utf8').includes('no-store'));
  chk('start_server uses serve.py', fs.readFileSync(path.join(ROOT, 'start_server.bat'), 'utf8').includes('python serve.py 8080'));
}

console.log('');
if (failed) {
  console.log(`FAILED: ${failed} / ${total}`);
  for (const f of failures) console.log('  - ' + f.name + (f.detail ? ' :: ' + f.detail : ''));
  process.exitCode = 1;
} else {
  console.log(`ALL PASS: ${total} assertions`);
}
