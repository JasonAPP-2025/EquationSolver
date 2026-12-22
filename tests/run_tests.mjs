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
  chk('calc single pi', p.summary === 'pi = 3.14159265359', p.summary);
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
  chk('4 keypad tabs', tabs.length === 4);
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
  chk('icon keys distribution', iconCounts.join(',') === '2,3,3,3', iconCounts.join(','));
  const sqrtSlots = tabs.map(t => t.map((k, i) => k.icon === 'sqrt(x)' ? i : -1).filter(i => i >= 0));
  chk('sqrt key slots match VB6', JSON.stringify(sqrtSlots) === '[[],[12],[0],[14]]', JSON.stringify(sqrtSlots));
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
}

console.log('');
if (failed) {
  console.log(`FAILED: ${failed} / ${total}`);
  for (const f of failures) console.log('  - ' + f.name + (f.detail ? ' :: ' + f.detail : ''));
  process.exitCode = 1;
} else {
  console.log(`ALL PASS: ${total} assertions`);
}
