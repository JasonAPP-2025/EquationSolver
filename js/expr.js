// 表达式词法 / 语法分析、AST、求值、多项式与有理函数提取
// 语义与 VB6 版保持一致：隐式乘法、pi/e/tau 常量、多字母标识符整体作为变量名

export const PI = Math.PI;
export const E = Math.E;

export const FUNCS = {
  sin:  { cn: '正弦', desc: '正弦 sin(x)，x 为弧度' },
  cos:  { cn: '余弦', desc: '余弦 cos(x)，x 为弧度' },
  tan:  { cn: '正切', desc: '正切 tan(x)，x 为弧度' },
  asin: { cn: '反正弦', desc: '反正弦 asin(x)，结果为弧度' },
  acos: { cn: '反余弦', desc: '反余弦 acos(x)，结果为弧度' },
  atan: { cn: '反正切', desc: '反正切 atan(x)，结果为弧度' },
  sinh: { cn: '双曲正弦', desc: '双曲正弦 sinh(x)' },
  cosh: { cn: '双曲余弦', desc: '双曲余弦 cosh(x)' },
  tanh: { cn: '双曲正切', desc: '双曲正切 tanh(x)' },
  ln:   { cn: '自然对数', desc: '自然对数 ln(x)，以 e 为底，x > 0' },
  log:  { cn: '常用对数', desc: '常用对数 log(x)，以 10 为底，x > 0' },
  log2: { cn: '以 2 为底的对数', desc: '以 2 为底的对数 log2(x)，x > 0' },
  sqrt: { cn: '算术平方根', desc: '算术平方根 sqrt(x)，x >= 0' },
  cbrt: { cn: '立方根', desc: '立方根 cbrt(x)，支持负数' },
  arccot: { cn: '反余切', desc: '反余切 arccot(x) = π/2 − arctan(x)，结果用弧度' },
  arcsec: { cn: '反正割', desc: '反正割 arcsec(x) = arccos(1/x)，|x| >= 1' },
  arccsc: { cn: '反余割', desc: '反余割 arccsc(x) = arcsin(1/x)，|x| >= 1' },
  abs:  { cn: '绝对值', desc: '绝对值 abs(x)' },
  exp:  { cn: '指数函数', desc: '指数函数 exp(x) = e^x' },
  floor:{ cn: '向下取整', desc: '向下取整 floor(x)' },
  ceil: { cn: '向上取整', desc: '向上取整 ceil(x)' },
  sign: { cn: '符号函数', desc: '符号函数 sign(x)：正数 1、负数 -1、零 0' }
};

const CONSTS = {
  pi:  { name: 'pi',  cn: 'π（pi）', desc: '圆周率', value: Math.PI },
  tau: { name: 'tau', cn: 'tau',     desc: '2π（一整圈弧度）', value: 2 * Math.PI },
  e:   { name: 'e',   cn: 'e',       desc: '自然常数（自然对数的底，欧拉数）', value: Math.E }
};

// 展开度分秒字面量：12°30′15″ / 12°30'15" / 12°30′ / 12° -> ((d)+(m)/60+(s)/3600)*pi/180
export function expandDms(src) {
  const UNI = /(\d+(?:\.\d+)?)\s*[\u00b0\u00ba]\s*(?:(\d+(?:\.\d+)?)\s*[\u2032'\u2019]\s*)?(?:(\d+(?:\.\d+)?)\s*[\u2033"\u201d]\s*)?/g;
  return String(src).replace(UNI, (m, d, mm, ss) => {
    const dd = parseFloat(d);
    const mi = mm !== undefined ? parseFloat(mm) : 0;
    const se = ss !== undefined ? parseFloat(ss) : 0;
    if (!Number.isFinite(dd) || !Number.isFinite(mi) || !Number.isFinite(se)) return m;
    if (mm === undefined && ss === undefined) return `((${d})*pi/180)`;
    return `((${d})+(${mm || 0})/60+(${ss || 0})/3600)*pi/180`;
  });
}

export function hasDmsLiteral(src) {
  return /[\u00b0\u00ba\u2032\u2033]/.test(String(src)) || /\d\s*'\s*\d/.test(String(src));
}

export function normalizeInput(src) {
  return expandDms(String(src)
    .replace(/\u00d7/g, '*')   // ×
    .replace(/\u00b7/g, '*')   // ·
    .replace(/\u2219/g, '*')   // ∙
    .replace(/\u00f7/g, '/')   // ÷
    .replace(/[\u2212\u2013\u2014]/g, '-') // − – —
    .replace(/\uff08/g, '(')
    .replace(/\uff09/g, ')')
    .replace(/\uff0c/g, ',')
    .replace(/\uff1b/g, ';')
    .replace(/\uff1d/g, '=')
    .replace(/\uff1e/g, '>')   // ＞
    .replace(/\uff1c/g, '<')   // ＜
    .replace(/[\u2265\u2267]/g, '>=')  // ≥ ≧
    .replace(/[\u2264\u2266]/g, '<=')  // ≤ ≦
    .replace(/\uff0b/g, '+')
    .replace(/\uff0d/g, '-')
    .replace(/\uff0a/g, '*')
    .replace(/\uff0f/g, '/')
    .replace(/\u03c0/g, 'pi'))  // π
}

// 关系符号显示字符：>= <= 用数学符号 ≥ ≤
export function relDisplay(rel) {
  if (rel === '>=') return '≥';
  if (rel === '<=') return '≤';
  return rel || '=';
}

export function tokenize(src) {
  const s = normalizeInput(src);
  const out = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    if (/[0-9.]/.test(c)) {
      let j = i;
      let dots = 0;
      while (j < s.length && /[0-9.]/.test(s[j])) {
        if (s[j] === '.') dots++;
        j++;
      }
      const raw = s.slice(i, j);
      if (dots > 1 || raw === '.') throw new Error(`输入错误：数字 “${raw}” 格式不正确`);
      out.push({ type: 'num', value: parseFloat(raw), raw });
      i = j;
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i;
      while (j < s.length && /[A-Za-z_]/.test(s[j])) j++;
      const word = s.slice(i, j).toLowerCase();
      out.push({ type: 'ident', value: word });
      i = j;
      continue;
    }
    if (c === '\u221a') { // √
      out.push({ type: 'ident', value: 'sqrt', sqrtSign: true });
      i++;
      continue;
    }
    if (c === '\u221b') { // ∛
      out.push({ type: 'ident', value: 'cbrt', cbrtSign: true });
      i++;
      continue;
    }
    if ('+-*/^()'.includes(c)) {
      out.push({ type: 'op', value: c });
      i++;
      continue;
    }
    if (c === ',' || c === ';') {
      out.push({ type: 'sep', value: c });
      i++;
      continue;
    }
    throw new Error(`输入错误：无法识别的字符 “${c}”`);
  }
  return out;
}

const PREC = { '+': 1, '-': 1, '*': 2, '/': 2, '^': 4 };

class Parser {
  constructor(tokens) {
    this.toks = tokens;
    this.i = 0;
  }
  peek(k = 0) { return this.toks[this.i + k]; }
  next() { return this.toks[this.i++]; }
  isOp(v) { const t = this.peek(); return t && t.type === 'op' && t.value === v; }
  expectOp(v) {
    const t = this.peek();
    if (!t || t.type !== 'op' || t.value !== v) {
      throw new Error(`输入错误：缺少 “${v}”`);
    }
    this.i++;
  }
  parse() {
    if (!this.toks.length) throw new Error('输入错误：表达式为空');
    const node = this.parseExpr();
    if (this.i < this.toks.length) {
      const t = this.peek();
      throw new Error(`输入错误：“${t.raw ?? t.value}” 位置不正确`);
    }
    return node;
  }
  parseExpr() {
    let left = this.parseTerm();
    while (this.peek() && this.peek().type === 'op' && (this.peek().value === '+' || this.peek().value === '-')) {
      const op = this.next().value;
      const right = this.parseTerm();
      left = { t: 'bin', op, a: left, b: right };
    }
    return left;
  }
  startsPrimary(t) {
    if (!t) return false;
    if (t.type === 'num') return true;
    if (t.type === 'ident') return true;
    if (t.type === 'op' && t.value === '(') return true;
    return false;
  }
  parseTerm() {
    let left = this.parseUnary();
    for (;;) {
      const t = this.peek();
      if (!t) break;
      if (t.type === 'op' && (t.value === '*' || t.value === '/')) {
        this.next();
        const right = this.parseUnary();
        left = { t: 'bin', op: t.value, a: left, b: right };
      } else if (this.startsPrimary(t)) {
        // 隐式乘法：2x、3(x+1)、(x+1)(x-1)、2sin(x)
        const right = this.parseUnary();
        left = { t: 'bin', op: '*', a: left, b: right, imp: true };
      } else {
        break;
      }
    }
    return left;
  }
  parseUnary() {
    const t = this.peek();
    if (t && t.type === 'op' && (t.value === '+' || t.value === '-')) {
      this.next();
      const a = this.parseUnary();
      if (t.value === '+') return a;
      // 常量折叠负号
      if (a.t === 'num') return { t: 'num', v: -a.v };
      return { t: 'un', op: '-', a };
    }
    return this.parsePower();
  }
  parsePower() {
    const base = this.parsePrimary();
    if (this.isOp('^')) {
      this.next();
      const exp = this.parseUnary(); // 右结合，允许 x^-2
      return { t: 'bin', op: '^', a: base, b: exp };
    }
    return base;
  }
  parsePrimary() {
    const t = this.peek();
    if (!t) throw new Error('输入错误：表达式不完整');
    if (t.type === 'num') {
      this.next();
      return { t: 'num', v: t.value };
    }
    if (t.type === 'op' && t.value === '(') {
      this.next();
      const node = this.parseExpr();
      this.expectOp(')');
      return node;
    }
    if (t.type === 'ident') {
      let name = t.value;
      if (name === 'arcsin') name = 'asin';
      else if (name === 'arccos') name = 'acos';
      else if (name === 'arctan') name = 'atan';
      if (name === 'sqrt' && t.sqrtSign) {
        this.next();
        // √ 后面可跟括号表达式或单个幂因子
        let arg = this.parseUnary();
        return { t: 'fn', name: 'sqrt', a: arg };
      }
      if (name === 'cbrt' && t.cbrtSign) {
        this.next();
        let arg = this.parseUnary();
        return { t: 'fn', name: 'cbrt', a: arg };
      }
      if (Object.prototype.hasOwnProperty.call(FUNCS, name)) {
        this.next();
        if (!this.isOp('(')) {
          // 允许 sqrt 2 这类写法：作为一元函数作用于后续因子
          if (name === 'sqrt') {
            const arg = this.parseUnary();
            return { t: 'fn', name, a: arg };
          }
          throw new Error(`输入错误：函数 ${name} 后需要括号，如 ${name}(x)`);
        }
        this.expectOp('(');
        if (this.isOp(')')) throw new Error(`输入错误：函数 ${name} 的括号内为空`);
        const arg = this.parseExpr();
        this.expectOp(')');
        return { t: 'fn', name, a: arg };
      }
      this.next();
      if (Object.prototype.hasOwnProperty.call(CONSTS, name)) {
        const c = CONSTS[name];
        return { t: 'const', name, v: c.value };
      }
      return { t: 'var', name };
    }
    throw new Error(`输入错误：“${t.value ?? ''}” 不能出现在这里`);
  }
}

export function parseExpression(src) {
  const node = new Parser(tokenize(src)).parse();
  return node;
}

export function isConstNode(node) {
  return node.t === 'num' || node.t === 'const';
}
export function constValue(node) {
  if (node.t === 'num') return node.v;
  if (node.t === 'const') return node.v;
  return NaN;
}

export function collectVars(node, set = new Set()) {
  if (!node) return set;
  if (node.t === 'var') set.add(node.name);
  else if (node.t === 'un') collectVars(node.a, set);
  else if (node.t === 'bin') { collectVars(node.a, set); collectVars(node.b, set); }
  else if (node.t === 'fn') collectVars(node.a, set);
  return set;
}

export function varMask(node) {
  const arr = [...collectVars(node)].sort();
  return arr;
}

export function containsVar(node, name) {
  if (!node) return false;
  if (node.t === 'var') return node.name === name;
  if (node.t === 'un') return containsVar(node.a, name);
  if (node.t === 'bin') return containsVar(node.a, name) || containsVar(node.b, name);
  if (node.t === 'fn') return containsVar(node.a, name);
  return false;
}

export function containsAnyVar(node) {
  return collectVars(node).size > 0;
}

// ---------------- 实数求值 ----------------
export function evalReal(node, env = {}) {
  switch (node.t) {
    case 'num': return node.v;
    case 'const': return node.v;
    case 'var': {
      if (!Object.prototype.hasOwnProperty.call(env, node.name)) {
        throw new Error(`变量 ${node.name} 没有赋值`);
      }
      const v = env[node.name];
      if (Array.isArray(v)) return v[0]; // 实部（仅复数场景兜底）
      return v;
    }
    case 'un': {
      const a = evalReal(node.a, env);
      return -a;
    }
    case 'bin': {
      const a = evalReal(node.a, env);
      const b = evalReal(node.b, env);
      switch (node.op) {
        case '+': return a + b;
        case '-': return a - b;
        case '*': return a * b;
        case '/':
          if (Math.abs(b) < 1e-300) throw new Error('分母为 0，表达式无意义');
          return a / b;
        case '^': {
          if (a === 0 && b < 0) throw new Error('0 不能取负数次方');
          if (a < 0 && !Number.isInteger(b)) throw new Error('负数不能取非整数次方（在实数范围内无意义）');
          const r = Math.pow(a, b);
          if (!Number.isFinite(r)) throw new Error('乘方结果超出范围');
          return r;
        }
        default: throw new Error(`未知运算符 ${node.op}`);
      }
    }
    case 'fn': {
      const x = evalReal(node.a, env);
      const n = node.name;
      switch (n) {
        case 'sin': return Math.sin(x);
        case 'cos': return Math.cos(x);
        case 'tan': return Math.tan(x);
        case 'asin':
          if (x < -1 - 1e-12 || x > 1 + 1e-12) throw new Error('asin 的定义域为 [-1, 1]');
          return Math.asin(Math.max(-1, Math.min(1, x)));
        case 'acos':
          if (x < -1 - 1e-12 || x > 1 + 1e-12) throw new Error('acos 的定义域为 [-1, 1]');
          return Math.acos(Math.max(-1, Math.min(1, x)));
        case 'atan': return Math.atan(x);
        case 'arccot': return Math.PI / 2 - Math.atan(x);
        case 'arcsec':
          if (Math.abs(x) < 1 - 1e-12) throw new Error('arcsec 的参数绝对值必须 ≥ 1');
          return Math.acos(Math.max(-1, Math.min(1, 1 / x)));
        case 'arccsc':
          if (Math.abs(x) < 1 - 1e-12) throw new Error('arccsc 的参数绝对值必须 ≥ 1');
          return Math.asin(Math.max(-1, Math.min(1, 1 / x)));
        case 'cbrt': return Math.cbrt(x);
        case 'sinh': return Math.sinh(x);
        case 'cosh': return Math.cosh(x);
        case 'tanh': return Math.tanh(x);
        case 'ln':
          if (x <= 0) throw new Error('ln 的参数必须大于 0');
          return Math.log(x);
        case 'log':
          if (x <= 0) throw new Error('log 的参数必须大于 0');
          return Math.log10(x);
        case 'log2':
          if (x <= 0) throw new Error('log2 的参数必须大于 0');
          return Math.log2(x);
        case 'sqrt':
          if (x < -1e-14) throw new Error('sqrt 的参数不能为负数');
          return Math.sqrt(Math.max(0, x));
        case 'abs': return Math.abs(x);
        case 'exp': {
          const r = Math.exp(x);
          if (!Number.isFinite(r)) throw new Error('exp 结果超出范围');
          return r;
        }
        case 'floor': return Math.floor(x);
        case 'ceil': return Math.ceil(x);
        case 'sign': return Math.sign(x);
        default: throw new Error(`未知函数 ${n}`);
      }
    }
    default: throw new Error('无法求值的表达式');
  }
}

// ---------------- 复数求值（用于复根验算） ----------------
const cx = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1]],
  mul: (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]],
  div: (a, b) => {
    const d = b[0] * b[0] + b[1] * b[1];
    if (d < 1e-300) throw new Error('分母为 0');
    return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d];
  },
  abs: (a) => Math.hypot(a[0], a[1]),
  sqrt: (a) => {
    const r = Math.hypot(a[0], a[1]);
    const re = Math.sqrt(Math.max(0, (r + a[0]) / 2));
    const im = Math.sqrt(Math.max(0, (r - a[0]) / 2)) * (a[1] < 0 ? -1 : 1);
    return [re, im];
  },
  ln: (a) => [Math.log(Math.hypot(a[0], a[1])), Math.atan2(a[1], a[0])],
  exp: (a) => {
    const er = Math.exp(a[0]);
    return [er * Math.cos(a[1]), er * Math.sin(a[1])];
  }
};

export function evalComplex(node, env = {}) {
  switch (node.t) {
    case 'num': return [node.v, 0];
    case 'const': return [node.v, 0];
    case 'var': {
      const v = env[node.name];
      if (v === undefined) throw new Error(`变量 ${node.name} 没有赋值`);
      return Array.isArray(v) ? v : [v, 0];
    }
    case 'un': {
      const a = evalComplex(node.a, env);
      return [-a[0], -a[1]];
    }
    case 'bin': {
      const a = evalComplex(node.a, env);
      const b = evalComplex(node.b, env);
      switch (node.op) {
        case '+': return cx.add(a, b);
        case '-': return cx.sub(a, b);
        case '*': return cx.mul(a, b);
        case '/': return cx.div(a, b);
        case '^': {
          if (Math.abs(b[1]) < 1e-14 && Number.isInteger(b[0])) {
            let n = b[0];
            let base = a;
            let inv = false;
            if (n < 0) { inv = true; n = -n; }
            let r = [1, 0];
            while (n > 0) {
              if (n & 1) r = cx.mul(r, base);
              base = cx.mul(base, base);
              n >>= 1;
            }
            return inv ? cx.div([1, 0], r) : r;
          }
          // a^b = exp(b ln a)
          const la = cx.ln(a);
          return cx.exp(cx.mul(b, la));
        }
        default: throw new Error('未知运算符');
      }
    }
    case 'fn': {
      const a = evalComplex(node.a, env);
      switch (node.name) {
        case 'sqrt': return cx.sqrt(a);
        case 'abs': return [cx.abs(a), 0];
        case 'exp': return cx.exp(a);
        case 'ln': return cx.ln(a);
        default: {
          if (Math.abs(a[1]) < 1e-12) return [evalReal(node, { ...env, __x: a[0] }), 0];
          throw new Error('该函数暂不支持复数求值');
        }
      }
    }
    default: throw new Error('无法求值');
  }
}

// ---------------- 多项式工具（低次在前） ----------------
export function trimPoly(p, eps = 1e-12) {
  const q = p.slice();
  let mx = 0;
  for (const v of q) mx = Math.max(mx, Math.abs(v));
  const tol = eps * Math.max(1, mx);
  while (q.length > 1 && Math.abs(q[q.length - 1]) <= tol) q.pop();
  // 清理 -0
  for (let i = 0; i < q.length; i++) if (Object.is(q[i], -0) || Math.abs(q[i]) <= 1e-14 * Math.max(1, mx)) q[i] = 0;
  return q;
}
export function isZeroPoly(p, eps = 1e-12) {
  const q = trimPoly(p, eps);
  return q.length === 1 && Math.abs(q[0]) <= eps;
}
export function polyDegree(p, eps = 1e-12) {
  return trimPoly(p, eps).length - 1;
}
export function polyAdd(a, b) {
  const n = Math.max(a.length, b.length);
  const r = new Array(n).fill(0);
  for (let i = 0; i < n; i++) r[i] = (a[i] || 0) + (b[i] || 0);
  return trimPoly(r);
}
export function polySub(a, b) {
  const n = Math.max(a.length, b.length);
  const r = new Array(n).fill(0);
  for (let i = 0; i < n; i++) r[i] = (a[i] || 0) - (b[i] || 0);
  return trimPoly(r);
}
export function polyMul(a, b, maxDeg = 24) {
  if (polyDegree(a) + polyDegree(b) > maxDeg) return null;
  const r = new Array(a.length + b.length - 1).fill(0);
  for (let i = 0; i < a.length; i++) {
    if (a[i] === 0) continue;
    for (let j = 0; j < b.length; j++) r[i + j] += a[i] * b[j];
  }
  return trimPoly(r);
}
export function polyScale(a, k) { return trimPoly(a.map(v => v * k)); }
export function polyPow(a, n) {
  if (n < 0) return null;
  let r = [1];
  for (let k = 0; k < n; k++) {
    r = polyMul(r, a);
    if (!r) return null;
  }
  return r;
}
export function polyEvalReal(p, x) {
  let r = 0;
  for (let i = p.length - 1; i >= 0; i--) r = r * x + p[i];
  return r;
}
export function polyEvalComplex(p, z) {
  let r = [0, 0];
  for (let i = p.length - 1; i >= 0; i--) {
    r = cx.add(cx.mul(r, z), [p[i], 0]);
  }
  return r;
}

// 把 AST 视为关于 v 的多项式；其它变量或含 v 的非多项式结构返回 null
export function toPoly(node, v) {
  switch (node.t) {
    case 'num': return [node.v];
    case 'const': return [node.v];
    case 'var':
      if (node.name === v) return [0, 1];
      return null;
    case 'un': {
      const a = toPoly(node.a, v);
      return a ? polyScale(a, -1) : null;
    }
    case 'bin': {
      if (node.op === '+') {
        const a = toPoly(node.a, v), b = toPoly(node.b, v);
        return a && b ? polyAdd(a, b) : null;
      }
      if (node.op === '-') {
        const a = toPoly(node.a, v), b = toPoly(node.b, v);
        return a && b ? polySub(a, b) : null;
      }
      if (node.op === '*') {
        const a = toPoly(node.a, v), b = toPoly(node.b, v);
        return a && b ? polyMul(a, b) : null;
      }
      if (node.op === '/') {
        const a = toPoly(node.a, v), b = toPoly(node.b, v);
        if (!a || !b) return null;
        if (polyDegree(b) > 0) return null;
        if (Math.abs(b[0]) < 1e-300) return null;
        return polyScale(a, 1 / b[0]);
      }
      if (node.op === '^') {
        const b = toPoly(node.b, v);
        if (!b || polyDegree(b) > 0) return null;
        const e = b[0];
        if (Math.abs(e - Math.round(e)) > 1e-12) return null;
        const n = Math.round(e);
        if (n < 0 || n > 20) return null;
        const a = toPoly(node.a, v);
        if (!a) return null;
        return polyPow(a, n);
      }
      return null;
    }
    case 'fn': {
      if (containsVar(node.a, v)) return null;
      try {
        return [evalReal(node, {})];
      } catch {
        return null;
      }
    }
    default: return null;
  }
}

// 有理函数提取：返回 {num, den}
export function toRational(node, v) {
  const ratConst = (val) => ({ num: [val], den: [1] });
  const ratFail = () => null;
  function rec(nd) {
    switch (nd.t) {
      case 'num': return ratConst(nd.v);
      case 'const': return ratConst(nd.v);
      case 'var':
        if (nd.name === v) return { num: [0, 1], den: [1] };
        return ratFail();
      case 'un': {
        const a = rec(nd.a);
        if (!a) return ratFail();
        return { num: polyScale(a.num, -1), den: a.den };
      }
      case 'bin': {
        if (nd.op === '+' || nd.op === '-') {
          const a = rec(nd.a), b = rec(nd.b);
          if (!a || !b) return ratFail();
          const n1 = polyMul(a.num, b.den);
          const n2 = polyMul(b.num, a.den);
          if (!n1 || !n2) return ratFail();
          const num = nd.op === '+' ? polyAdd(n1, n2) : polySub(n1, n2);
          const den = polyMul(a.den, b.den);
          if (!den || isZeroPoly(den)) return ratFail();
          return { num, den };
        }
        if (nd.op === '*') {
          const a = rec(nd.a), b = rec(nd.b);
          if (!a || !b) return ratFail();
          const num = polyMul(a.num, b.num);
          const den = polyMul(a.den, b.den);
          if (!num || !den || isZeroPoly(den)) return ratFail();
          return { num, den };
        }
        if (nd.op === '/') {
          const a = rec(nd.a), b = rec(nd.b);
          if (!a || !b) return ratFail();
          if (isZeroPoly(b.num)) return ratFail();
          const num = polyMul(a.num, b.den);
          const den = polyMul(a.den, b.num);
          if (!num || !den || isZeroPoly(den)) return ratFail();
          return { num, den };
        }
        if (nd.op === '^') {
          if (containsVar(nd.b, v)) return ratFail();
          let e;
          try { e = evalReal(nd.b, {}); } catch { return ratFail(); }
          if (Math.abs(e - Math.round(e)) > 1e-10) return ratFail();
          let n = Math.round(e);
          const a = rec(nd.a);
          if (!a) return ratFail();
          let inv = false;
          if (n < 0) { inv = true; n = -n; }
          if (n > 12) return ratFail();
          const pn = polyPow(a.num, n);
          const pd = polyPow(a.den, n);
          if (!pn || !pd || isZeroPoly(pd)) return ratFail();
          if (inv) {
            if (isZeroPoly(pn)) return ratFail();
            return { num: pd, den: pn };
          }
          return { num: pn, den: pd };
        }
        return ratFail();
      }
      case 'fn': {
        if (containsAnyVar(nd)) return ratFail();
        try { return ratConst(evalReal(nd, {})); } catch { return ratFail(); }
      }
      default: return ratFail();
    }
  }
  const r = rec(node);
  if (!r) return null;
  if (isZeroPoly(r.den)) return null;
  return { num: trimPoly(r.num), den: trimPoly(r.den) };
}

export function polyToString(p, v = 'x', opts = {}) {
  const q = trimPoly(p);
  const terms = [];
  for (let i = q.length - 1; i >= 0; i--) {
    let c = q[i];
    if (Math.abs(c) < 1e-12) continue;
    const neg = c < 0;
    c = Math.abs(c);
    let coefStr;
    let powStr;
    if (i === 0) { coefStr = fmtNum(c); powStr = ''; }
    else if (i === 1) {
      coefStr = (Math.abs(c - 1) < 1e-12) ? '' : fmtNum(c);
      powStr = v;
    } else {
      coefStr = (Math.abs(c - 1) < 1e-12) ? '' : fmtNum(c);
      powStr = `${v}^${i}`;
    }
    const body = `${coefStr}${powStr}` || '1';
    if (terms.length === 0) terms.push((neg ? '-' : '') + body);
    else terms.push((neg ? ' - ' : ' + ') + body);
  }
  return terms.length ? terms.join('') : '0';
}

export function fmtNum(x, digits = 12) {
  if (typeof x !== 'number' || Number.isNaN(x)) return 'NaN';
  if (!Number.isFinite(x)) return x > 0 ? 'Infinity' : '-Infinity';
  if (Math.abs(x) < 5e-13) return '0';
  const ax = Math.abs(x);
  if (ax >= 1e11 || ax < 1e-7) {
    let s = x.toExponential(Math.min(9, digits - 1));
    s = s.replace(/(\.\d*?)0+e/, '$1e').replace(/\.e/, 'e').replace('e+', 'E').replace('e-', 'E-').replace('e', 'E');
    return s;
  }
  let s = x.toFixed(digits);
  s = s.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
  if (s === '-0') s = '0';
  return s;
}

export function fmtComplex(re, im, digits = 12) {
  const imSmall = Math.abs(im) < 5e-9;
  const reSmall = Math.abs(re) < 5e-9;
  if (imSmall) return fmtNum(re, digits);
  const imStr = fmtNum(Math.abs(im), digits);
  const sign = im < 0 ? ' - ' : ' + ';
  if (reSmall) return (im < 0 ? '-' : '') + imStr + 'i';
  return `${fmtNum(re, digits)}${sign}${imStr}i`;
}

const DESC_OP = {
  '+': '+ 加号：加法',
  '-': '- 减号：减法或取相反数',
  '*': '× 乘号：乘法（可省略，如 2x）',
  '/': '÷ 除号：除法（写成分数线）',
  '^': '^ 乘方：如 x^3 表示 x 的 3 次方'
};

export function describeCalc(node) {
  const consts = new Map();
  const funcs = new Map();
  const ops = new Map();
  (function scan(nd) {
    if (!nd) return;
    switch (nd.t) {
      case 'const': {
        const info = CONSTS[nd.name];
        if (info) {
          if (nd.name === 'pi') consts.set('pi', `常量：${info.cn}是圆周率，π ≈ ${fmtNum(Math.PI)}`);
          else if (nd.name === 'tau') consts.set('tau', `常量：tau 表示 2π，≈ ${fmtNum(2 * Math.PI)}`);
          else if (nd.name === 'e') consts.set('e', `常量：e 是自然常数（自然对数的底，欧拉数），e ≈ ${fmtNum(Math.E)}`);
        }
        break;
      }
      case 'un':
        ops.set('un', nd.op === '-' ? '- 负号：取相反数' : '+ 正号：取原值');
        scan(nd.a);
        break;
      case 'bin':
        ops.set(nd.op, DESC_OP[nd.op] || nd.op);
        scan(nd.a); scan(nd.b);
        break;
      case 'fn': {
        const f = FUNCS[nd.name];
        if (f) funcs.set(nd.name, `函数：${nd.name} 是${f.cn}（${f.desc}）`);
        scan(nd.a);
        break;
      }
      default: break;
    }
  })(node);
  const groups = [];
  if (consts.size) groups.push({ title: '常量', items: [...consts.values()] });
  if (funcs.size) groups.push({ title: '函数', items: [...funcs.values()] });
  if (ops.size) groups.push({ title: '运算', items: [...ops.values()] });
  return groups;
}

export function astToText(node, parentPrec = 0) {
  if (!node) return '';
  switch (node.t) {
    case 'num': return fmtNum(node.v);
    case 'const': return node.name === 'pi' ? 'π' : (node.name === 'tau' ? 'tau' : node.name);
    case 'var': return node.name;
    case 'un': {
      const inner = astToText(node.a, 3);
      return '-' + inner;
    }
    case 'fn': {
      return `${node.name}(${astToText(node.a, 0)})`;
    }
    case 'bin': {
      const prec = PREC[node.op];
      let left = astToText(node.a, prec);
      let right = astToText(node.b, prec + (node.op === '^' ? 0 : 1));
      if (node.op === '^' && node.a.t === 'bin') left = `(${astToText(node.a, 0)})`;
      let s;
      if (node.op === '*') s = `${left}${node.imp ? '' : '·'}${right}`;
      else if (node.op === '/') s = `${left}/${right}`;
      else if (node.op === '^') s = `${left}^${right}`;
      else s = `${left} ${node.op} ${right}`;
      return prec < parentPrec ? `(${s})` : s;
    }
    default: return '';
  }
}

// 多项式在某点的数值；系数数组低次在前
export function polyFromRoots(roots) {
  let p = [1];
  for (const r of roots) {
    p = polyMul(p, [-r, 1]);
  }
  return p;
}
