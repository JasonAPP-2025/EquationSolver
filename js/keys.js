// 四组小键盘定义与中文说明（可由 Node 测试直接导入）
export const KIND_NUM = 'num';
export const KIND_OP = 'op';
export const KIND_VAR = 'var';
export const KIND_FUNC = 'func';
export const KIND_SPECIAL = 'special';

export const FUNC_TIPS = {
  sin:  ['sin 正弦', '正弦 sin(x)，x 为弧度；点击插入 sin()，选中内容后点击可直接套用'],
  cos:  ['cos 余弦', '余弦 cos(x)，x 为弧度；点击插入 cos()，选中内容后点击可直接套用'],
  tan:  ['tan 正切', '正切 tan(x)，x 为弧度；点击插入 tan()，选中内容后点击可直接套用'],
  asin: ['asin 反正弦', '反正弦 asin(x)，定义域 [-1, 1]，结果为弧度；点击插入 asin()'],
  acos: ['acos 反余弦', '反余弦 acos(x)，定义域 [-1, 1]，结果为弧度；点击插入 acos()'],
  atan: ['atan 反正切', '反正切 atan(x)，结果为弧度；点击插入 atan()'],
  sinh: ['sinh 双曲正弦', '双曲正弦 sinh(x)；点击插入 sinh()'],
  cosh: ['cosh 双曲余弦', '双曲余弦 cosh(x)；点击插入 cosh()'],
  tanh: ['tanh 双曲正切', '双曲正切 tanh(x)；点击插入 tanh()'],
  ln:   ['ln 自然对数', '以 e 为底的对数 ln(x)，x 需大于 0；点击插入 ln()，选中内容后点击可直接套用'],
  log:  ['log 常用对数', '以 10 为底的对数 log(x)，x 需大于 0；点击插入 log()'],
  log2: ['log2 对数', '以 2 为底的对数 log2(x)，x 需大于 0；点击插入 log2()'],
  abs:  ['abs 绝对值', '取 x 的非负值 abs(x)；点击插入 abs()'],
  exp:  ['exp 指数函数', 'e 的 x 次方 exp(x)；点击插入 exp()'],
  floor:['floor 向下取整', '不超过 x 的最大整数；点击插入 floor()'],
  ceil: ['ceil 向上取整', '不小于 x 的最小整数；点击插入 ceil()'],
  sign: ['sign 符号函数', 'x > 0 得 1，x < 0 得 -1，x = 0 得 0；点击插入 sign()']
};

function makeKey(cap, ins, back, kind, tipTitle, tipDesc, icon = null) {
  return { cap, ins, back, kind, tipTitle, tipDesc, icon };
}

export function buildKeyDefs() {
  const tabs = [];
  // 123
  let t = [];
  t[0] = makeKey('7', '7', 0, KIND_NUM, '7 数字', '输入数字 7');
  t[1] = makeKey('8', '8', 0, KIND_NUM, '8 数字', '输入数字 8');
  t[2] = makeKey('9', '9', 0, KIND_NUM, '9 数字', '输入数字 9');
  t[3] = makeKey('÷', '/', 0, KIND_OP, '÷ 除号', '除法；点击插入 /（显示为分数）');
  t[4] = makeKey('(', '(', 0, KIND_SPECIAL, '( 左括号', '改变运算顺序或函数参数；点击插入 (');
  t[5] = makeKey(')', ')', 0, KIND_SPECIAL, ') 右括号', '与左括号配对；点击插入 )');
  t[6] = makeKey('4', '4', 0, KIND_NUM, '4 数字', '输入数字 4');
  t[7] = makeKey('5', '5', 0, KIND_NUM, '5 数字', '输入数字 5');
  t[8] = makeKey('6', '6', 0, KIND_NUM, '6 数字', '输入数字 6');
  t[9] = makeKey('×', '*', 0, KIND_OP, '× 乘号', '乘法，也可省略不写（如 2x）；点击插入 *');
  t[10] = makeKey('x', 'x', 0, KIND_VAR, 'x 变量', '未知数或参数；在“变量”框中指定求解变量');
  t[11] = makeKey('y', 'y', 0, KIND_VAR, 'y 变量', '未知数或参数；方程组中可在“变量”框写成 x,y');
  t[12] = makeKey('1', '1', 0, KIND_NUM, '1 数字', '输入数字 1');
  t[13] = makeKey('2', '2', 0, KIND_NUM, '2 数字', '输入数字 2');
  t[14] = makeKey('3', '3', 0, KIND_NUM, '3 数字', '输入数字 3');
  t[15] = makeKey('-', '-', 0, KIND_OP, '- 减号', '减法或取相反数；点击插入 -');
  t[16] = makeKey('x^2', '^2', 0, KIND_OP, 'x² 平方', 'x 的 2 次方；点击插入 ^2；选中内容后自动变为 x^2 或 (式子)^2', 'x^2');
  t[17] = makeKey('x^3', '^3', 0, KIND_OP, 'x³ 立方', 'x 的 3 次方；点击插入 ^3；选中内容后自动套用', 'x^3');
  t[18] = makeKey('0', '0', 0, KIND_NUM, '0 数字', '输入数字 0');
  t[19] = makeKey('.', '.', 0, KIND_NUM, '. 小数点', '输入小数，如 3.14');
  t[20] = makeKey(',', ',', 0, KIND_NUM, ', 逗号', '分隔多个方程或变量，如 x+y=5, x-y=1');
  t[21] = makeKey('+', '+', 0, KIND_OP, '+ 加号', '加法；点击插入 +');
  t[22] = makeKey('π', 'pi', 0, KIND_VAR, 'π 圆周率', 'π ≈ 3.14159265359，也可输入 pi；点击插入 pi');
  t[23] = makeKey('e', 'e', 0, KIND_VAR, 'e 自然常数', '自然对数的底（欧拉数），e ≈ 2.718281828459；点击插入 e');
  tabs.push(t);

  // 三角函数
  t = [];
  const f1 = ['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'sinh', 'cosh', 'tanh', 'ln', 'log', 'log2'];
  f1.forEach((name, i) => {
    const [title, desc] = FUNC_TIPS[name];
    t[i] = makeKey(name, `${name}()`, 1, KIND_FUNC, title, desc);
  });
  t[12] = makeKey('√', 'sqrt()', 1, KIND_FUNC, '√x 算术平方根', '开平方，例如 √9 = 3；点击插入 sqrt()；选中内容后点击可直接套用', 'sqrt(x)');
  t[13] = makeKey('abs', 'abs()', 1, KIND_FUNC, ...FUNC_TIPS.abs);
  t[14] = makeKey('exp', 'exp()', 1, KIND_FUNC, ...FUNC_TIPS.exp);
  t[15] = makeKey('e^x', 'e^()', 1, KIND_FUNC, 'e^x 指数', 'e 的 x 次方，如 e^1 ≈ 2.71828；点击插入 e^()；选中内容后点击可套用');
  t[16] = makeKey('π', 'pi', 0, KIND_VAR, 'π 圆周率', 'π ≈ 3.14159265359；点击插入 pi');
  t[17] = makeKey('e', 'e', 0, KIND_VAR, 'e 自然常数', '自然常数 e ≈ 2.718281828459；点击插入 e');
  t[18] = makeKey('x^2', '^2', 0, KIND_OP, 'x² 平方', 'x 的 2 次方；点击插入 ^2；选中内容后自动套用', 'x^2');
  t[19] = makeKey('x^3', '^3', 0, KIND_OP, 'x³ 立方', 'x 的 3 次方；点击插入 ^3；选中内容后自动套用', 'x^3');
  t[20] = makeKey('^', '^', 0, KIND_OP, '^ 乘方', '乘方：如 x^3 表示 x 的 3 次方；点击插入 ^');
  t[21] = makeKey(',', ',', 0, KIND_SPECIAL, ', 逗号', '分隔多个方程或变量；点击插入 ,');
  t[22] = makeKey('x', 'x', 0, KIND_VAR, 'x 变量', '未知数或参数；点击插入 x');
  t[23] = makeKey('y', 'y', 0, KIND_VAR, 'y 变量', '未知数或参数；点击插入 y');
  tabs.push(t);

  // f(x)
  t = [];
  t[0] = makeKey('√', 'sqrt()', 1, KIND_FUNC, '√x 算术平方根', '开平方，例如 √9 = 3；点击插入 sqrt()；选中内容后点击可直接套用', 'sqrt(x)');
  t[1] = makeKey('abs', 'abs()', 1, KIND_FUNC, ...FUNC_TIPS.abs);
  t[2] = makeKey('exp', 'exp()', 1, KIND_FUNC, ...FUNC_TIPS.exp);
  t[3] = makeKey('ln', 'ln()', 1, KIND_FUNC, ...FUNC_TIPS.ln);
  t[4] = makeKey('log', 'log()', 1, KIND_FUNC, ...FUNC_TIPS.log);
  t[5] = makeKey('log2', 'log2()', 1, KIND_FUNC, ...FUNC_TIPS.log2);
  t[6] = makeKey('asin', 'asin()', 1, KIND_FUNC, ...FUNC_TIPS.asin);
  t[7] = makeKey('acos', 'acos()', 1, KIND_FUNC, ...FUNC_TIPS.acos);
  t[8] = makeKey('atan', 'atan()', 1, KIND_FUNC, ...FUNC_TIPS.atan);
  t[9] = makeKey('sinh', 'sinh()', 1, KIND_FUNC, ...FUNC_TIPS.sinh);
  t[10] = makeKey('cosh', 'cosh()', 1, KIND_FUNC, ...FUNC_TIPS.cosh);
  t[11] = makeKey('tanh', 'tanh()', 1, KIND_FUNC, ...FUNC_TIPS.tanh);
  t[12] = makeKey('sin', 'sin()', 1, KIND_FUNC, ...FUNC_TIPS.sin);
  t[13] = makeKey('cos', 'cos()', 1, KIND_FUNC, ...FUNC_TIPS.cos);
  t[14] = makeKey('tan', 'tan()', 1, KIND_FUNC, ...FUNC_TIPS.tan);
  t[15] = makeKey('floor', 'floor()', 1, KIND_FUNC, ...FUNC_TIPS.floor);
  t[16] = makeKey('ceil', 'ceil()', 1, KIND_FUNC, ...FUNC_TIPS.ceil);
  t[17] = makeKey('sign', 'sign()', 1, KIND_FUNC, ...FUNC_TIPS.sign);
  t[18] = makeKey('x^2', '^2', 0, KIND_OP, 'x² 平方', 'x 的 2 次方；点击插入 ^2；选中内容后自动套用', 'x^2');
  t[19] = makeKey('x^3', '^3', 0, KIND_OP, 'x³ 立方', 'x 的 3 次方；点击插入 ^3；选中内容后自动套用', 'x^3');
  t[20] = makeKey('e^x', 'e^()', 1, KIND_FUNC, 'e^x 指数', 'e 的 x 次方；点击插入 e^()；选中内容后点击可套用');
  t[21] = makeKey('π', 'pi', 0, KIND_VAR, 'π 圆周率', 'π ≈ 3.14159265359；点击插入 pi');
  t[22] = makeKey('e', 'e', 0, KIND_VAR, 'e 自然常数', '自然常数 e ≈ 2.718281828459；点击插入 e');
  t[23] = makeKey('1/(', '1/(', 0, KIND_OP, '1/( 倒数 / 分数', '插入 1/(…)：先插入 1/( 再输入分母；选中内容后点击可包裹为 1/(x)');
  tabs.push(t);

  // 符号
  t = [];
  t[0] = makeKey('=', '=', 0, KIND_OP, '= 等号', '连接方程左右两边，如 2x+3=7；点击插入 =');
  t[1] = makeKey('+', '+', 0, KIND_OP, '+ 加号', '加法；点击插入 +');
  t[2] = makeKey('-', '-', 0, KIND_OP, '- 减号', '减法或取相反数；点击插入 -');
  t[3] = makeKey('×', '*', 0, KIND_OP, '× 乘号', '乘法；点击插入 *');
  t[4] = makeKey('÷', '/', 0, KIND_OP, '÷ 除号', '除法；点击插入 /');
  t[5] = makeKey('^', '^', 0, KIND_OP, '^ 乘方', '乘方：如 x^3；点击插入 ^');
  t[6] = makeKey('(', '(', 0, KIND_SPECIAL, '( 左括号', '左括号；点击插入 (');
  t[7] = makeKey(')', ')', 0, KIND_SPECIAL, ') 右括号', '右括号；点击插入 )');
  t[8] = makeKey(',', ',', 0, KIND_SPECIAL, ', 逗号', '分隔多个方程或变量；点击插入 ,');
  t[9] = makeKey('x', 'x', 0, KIND_VAR, 'x 变量', '未知数或参数；点击插入 x');
  t[10] = makeKey('y', 'y', 0, KIND_VAR, 'y 变量', '未知数或参数；点击插入 y');
  t[11] = makeKey('z', 'z', 0, KIND_VAR, 'z 变量', '未知数或参数；点击插入 z');
  t[12] = makeKey('>', '>', 0, KIND_OP, '> 大于号', '大于：解不等式，如 7-2x>-3；点击插入 >');
  t[13] = makeKey('<', '<', 0, KIND_OP, '< 小于号', '小于：解不等式，如 x<5；点击插入 <');
  t[14] = makeKey('√', 'sqrt()', 1, KIND_FUNC, '√x 算术平方根', '开平方，例如 √9 = 3；点击插入 sqrt()；选中内容后点击可直接套用', 'sqrt(x)');
  t[15] = makeKey('x^2', '^2', 0, KIND_OP, 'x² 平方', 'x 的 2 次方；点击插入 ^2；选中内容后自动套用', 'x^2');
  t[16] = makeKey('x^3', '^3', 0, KIND_OP, 'x³ 立方', 'x 的 3 次方；点击插入 ^3；选中内容后自动套用', 'x^3');
  t[17] = makeKey('a', 'a', 0, KIND_VAR, 'a 变量 / 参数', '未知数或符号参数；点击插入 a');
  t[18] = makeKey('b', 'b', 0, KIND_VAR, 'b 变量 / 参数', '未知数或符号参数；点击插入 b');
  t[19] = makeKey('c', 'c', 0, KIND_VAR, 'c 变量 / 参数', '未知数或符号参数；点击插入 c');
  t[20] = makeKey('≥', '≥', 0, KIND_OP, '≥ 大于或等于', '大于或等于（非严格不等式），如 x^2-5x+6≥0；点击插入 ≥');
  t[21] = makeKey('≤', '≤', 0, KIND_OP, '≤ 小于或等于', '小于或等于（非严格不等式），如 x^2≤4；点击插入 ≤');
  t[22] = makeKey('1/(', '1/(', 0, KIND_OP, '1/( 倒数 / 分数', '插入 1/(…)：选中内容后点击可包裹为 1/(x)');
  t[23] = makeKey('.', '.', 0, KIND_NUM, '. 小数点', '输入小数，如 3.14');
  tabs.push(t);
  return tabs;
}

export const ACTION_TIPS = {
  left: ['← 光标左移', '把插入点向左移动一格；也可用系统键盘方向键'],
  right: ['右移 →', '把插入点向右移动一格'],
  back: ['退格', '删除光标前一个字符（有选中内容时删除选区）'],
  clear: ['清除公式', '清空输入框中的全部内容']
};
