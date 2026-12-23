// 七组小键盘定义与中文说明（可由 Node 测试直接导入）
export const KIND_NUM = 'num';
export const KIND_OP = 'op';
export const KIND_VAR = 'var';
export const KIND_FUNC = 'func';
export const KIND_SPECIAL = 'special';

export const FUNC_TIPS = {
  sin:  ['sin 正弦', '求角 x（弧度）的正弦值；点击插入 sin(x)，选中内容后点击可直接套用'],
  cos:  ['cos 余弦', '求角 x（弧度）的余弦值；点击插入 cos(x)，选中内容后点击可直接套用'],
  tan:  ['tan 正切', '求角 x（弧度）的正切值；点击插入 tan(x)，选中内容后点击可直接套用'],
  asin: ['arcsin 反正弦', '求正弦值为 x 的角（弧度），|x| ≤ 1；点击插入 arcsin(x)；结果会同时给出度与度分秒'],
  acos: ['arccos 反余弦', '求余弦值为 x 的角（弧度），|x| ≤ 1；点击插入 arccos(x)；结果会同时给出度与度分秒'],
  atan: ['arctan 反正切', '求正切值为 x 的角（弧度）；点击插入 arctan(x)；结果会同时给出度与度分秒'],
  arccot: ['arccot 反余切', '求余切值为 x 的角（弧度），arccot(x) = π/2 − arctan(x)；点击插入 arccot(x)'],
  arcsec: ['arcsec 反正割', '求正割值为 x 的角（弧度），|x| ≥ 1；点击插入 arcsec(x)'],
  arccsc: ['arccsc 反余割', '求余割值为 x 的角（弧度），|x| ≥ 1；点击插入 arccsc(x)'],
  cbrt: ['cbrt 立方根', '开立方，例如 8 的立方根 = 2、27 的立方根 = 3；也可写成 27^(1/3)；点击插入 cbrt(x)'],
  sinh: ['sinh 双曲正弦', '双曲正弦函数；点击插入 sinh(x)'],
  cosh: ['cosh 双曲余弦', '双曲余弦函数；点击插入 cosh(x)'],
  tanh: ['tanh 双曲正切', '双曲正切函数；点击插入 tanh(x)'],
  ln:   ['ln 自然对数', '以 e 为底的对数 ln(x)，x 需大于 0；点击插入 ln(x)，选中内容后点击可直接套用'],
  log:  ['log 常用对数', '以 10 为底的对数 log(x)，x 需大于 0；点击插入 log(x)'],
  log2: ['log2 对数', '以 2 为底的对数 log2(x)，x 需大于 0；点击插入 log2(x)'],
  abs:  ['abs 绝对值', '取 x 的非负值 abs(x)；点击插入 abs(x)'],
  exp:  ['exp 指数函数', 'e 的 x 次方 exp(x)；点击插入 exp(x)'],
  floor:['floor 向下取整', '不超过 x 的最大整数；点击插入 floor(x)'],
  ceil: ['ceil 向上取整', '不小于 x 的最小整数；点击插入 ceil(x)'],
  sign: ['sign 符号函数', 'x > 0 得 1，x < 0 得 -1，x = 0 得 0；点击插入 sign(x)'],
  sqrt: ['√x 算术平方根', '开平方，例如 √9 = 3；点击插入 sqrt(x)；选中内容后点击可直接套用']
};

function makeKey(cap, ins, back, kind, tipTitle, tipDesc, icon = null) {
  return { cap, ins, back, kind, tipTitle, tipDesc, icon };
}

function pushFunc(t, slot, name, ins = `${name}()`) {
  const [title, desc] = FUNC_TIPS[name];
  t[slot] = makeKey(name, ins, 1, KIND_FUNC, title, desc);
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
  f1.forEach((name, i) => pushFunc(t, i, name));
  t[12] = makeKey('√', 'sqrt()', 1, KIND_FUNC, ...FUNC_TIPS.sqrt, 'sqrt(x)');
  pushFunc(t, 13, 'abs');
  pushFunc(t, 14, 'exp');
  t[15] = makeKey('e^x', 'e^()', 1, KIND_FUNC, 'e^x 指数', 'e 的 x 次方，如 e^1 ≈ 2.71828；点击插入 e^(x)；选中内容后点击可套用');
  t[16] = makeKey('π', 'pi', 0, KIND_VAR, 'π 圆周率', 'π ≈ 3.14159265359；点击插入 pi');
  t[17] = makeKey('e', 'e', 0, KIND_VAR, 'e 自然常数', '自然常数 e ≈ 2.718281828459；点击插入 e');
  t[18] = makeKey('x^2', '^2', 0, KIND_OP, 'x² 平方', 'x 的 2 次方；点击插入 ^2；选中内容后自动套用', 'x^2');
  t[19] = makeKey('x^3', '^3', 0, KIND_OP, 'x³ 立方', 'x 的 3 次方；点击插入 ^3；选中内容后自动套用', 'x^3');
  t[20] = makeKey('^', '^', 0, KIND_OP, '^ 乘方', 'x^3 表示 x 的 3 次方；也可以开根：72^(1/3) 表示 72 的立方根（约 4.16），2^(1/5) 表示 2 的 5 次方根；点击插入 ^');
  t[21] = makeKey(',', ',', 0, KIND_SPECIAL, ', 逗号', '分隔多个方程或变量；点击插入 ,');
  t[22] = makeKey('x', 'x', 0, KIND_VAR, 'x 变量', '未知数或参数；点击插入 x');
  t[23] = makeKey('y', 'y', 0, KIND_VAR, 'y 变量', '未知数或参数；点击插入 y');
  tabs.push(t);

  // f(x)
  t = [];
  t[0] = makeKey('√', 'sqrt()', 1, KIND_FUNC, ...FUNC_TIPS.sqrt, 'sqrt(x)');
  pushFunc(t, 1, 'abs');
  pushFunc(t, 2, 'exp');
  pushFunc(t, 3, 'ln');
  pushFunc(t, 4, 'log');
  pushFunc(t, 5, 'log2');
  pushFunc(t, 6, 'asin');
  pushFunc(t, 7, 'acos');
  pushFunc(t, 8, 'atan');
  pushFunc(t, 9, 'sinh');
  pushFunc(t, 10, 'cosh');
  pushFunc(t, 11, 'tanh');
  pushFunc(t, 12, 'sin');
  pushFunc(t, 13, 'cos');
  pushFunc(t, 14, 'tan');
  pushFunc(t, 15, 'floor');
  pushFunc(t, 16, 'ceil');
  pushFunc(t, 17, 'sign');
  t[18] = makeKey('x^2', '^2', 0, KIND_OP, 'x² 平方', 'x 的 2 次方；点击插入 ^2；选中内容后自动套用', 'x^2');
  t[19] = makeKey('x^3', '^3', 0, KIND_OP, 'x³ 立方', 'x 的 3 次方；点击插入 ^3；选中内容后自动套用', 'x^3');
  t[20] = makeKey('e^x', 'e^()', 1, KIND_FUNC, 'e^x 指数', 'e 的 x 次方；点击插入 e^(x)；选中内容后点击可套用');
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
  t[5] = makeKey('^', '^', 0, KIND_OP, '^ 乘方', 'x^3 表示 x 的 3 次方；也可以开根：72^(1/3) 表示 72 的立方根，2^(1/5) 表示 5 次方根；点击插入 ^');
  t[6] = makeKey('(', '(', 0, KIND_SPECIAL, '( 左括号', '左括号；点击插入 (');
  t[7] = makeKey(')', ')', 0, KIND_SPECIAL, ') 右括号', '右括号；点击插入 )');
  t[8] = makeKey(',', ',', 0, KIND_SPECIAL, ', 逗号', '分隔多个方程或变量；点击插入 ,');
  t[9] = makeKey('x', 'x', 0, KIND_VAR, 'x 变量', '未知数或参数；点击插入 x');
  t[10] = makeKey('y', 'y', 0, KIND_VAR, 'y 变量', '未知数或参数；点击插入 y');
  t[11] = makeKey('z', 'z', 0, KIND_VAR, 'z 变量', '未知数或参数；点击插入 z');
  t[12] = makeKey('>', '>', 0, KIND_OP, '> 大于号', '大于：解不等式，如 7-2x>-3；点击插入 >');
  t[13] = makeKey('<', '<', 0, KIND_OP, '< 小于号', '小于：解不等式，如 x<5；点击插入 <');
  t[14] = makeKey('∛', 'cbrt()', 1, KIND_FUNC, ...FUNC_TIPS.cbrt, 'cbrt(x)');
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

  // 反三角函数
  t = [];
  t[0] = makeKey('arcsin', 'arcsin()', 1, KIND_FUNC, ...FUNC_TIPS.asin);
  t[1] = makeKey('arccos', 'arccos()', 1, KIND_FUNC, ...FUNC_TIPS.acos);
  t[2] = makeKey('arctan', 'arctan()', 1, KIND_FUNC, ...FUNC_TIPS.atan);
  pushFunc(t, 3, 'arccot');
  pushFunc(t, 4, 'arcsec');
  pushFunc(t, 5, 'arccsc');
  t[6] = makeKey('π', 'pi', 0, KIND_VAR, 'π 圆周率', 'π ≈ 3.14159265359；点击插入 pi');
  t[7] = makeKey('e', 'e', 0, KIND_VAR, 'e 自然常数', '自然常数 e ≈ 2.718281828459；点击插入 e');
  t[8] = makeKey('(', '(', 0, KIND_SPECIAL, '( 左括号', '左括号；点击插入 (');
  t[9] = makeKey(')', ')', 0, KIND_SPECIAL, ') 右括号', '右括号；点击插入 )');
  t[10] = makeKey(',', ',', 0, KIND_SPECIAL, ', 逗号', '分隔多个方程或变量；点击插入 ,');
  t[11] = makeKey('^', '^', 0, KIND_OP, '^ 乘方', '乘方：如 x^3；也可以开根：72^(1/3)；点击插入 ^');
  t[12] = makeKey('x^2', '^2', 0, KIND_OP, 'x² 平方', 'x 的 2 次方；点击插入 ^2；选中内容后自动套用', 'x^2');
  t[13] = makeKey('x^3', '^3', 0, KIND_OP, 'x³ 立方', 'x 的 3 次方；点击插入 ^3；选中内容后自动套用', 'x^3');
  t[14] = makeKey('x', 'x', 0, KIND_VAR, 'x 变量', '未知数或参数；点击插入 x');
  t[15] = makeKey('y', 'y', 0, KIND_VAR, 'y 变量', '未知数或参数；点击插入 y');
  t[16] = makeKey('+', '+', 0, KIND_OP, '+ 加号', '加法；点击插入 +');
  t[17] = makeKey('-', '-', 0, KIND_OP, '- 减号', '减法或取相反数；点击插入 -');
  t[18] = makeKey('×', '*', 0, KIND_OP, '× 乘号', '乘法；点击插入 *');
  t[19] = makeKey('÷', '/', 0, KIND_OP, '÷ 除号', '除法；点击插入 /');
  t[20] = makeKey('.', '.', 0, KIND_NUM, '. 小数点', '输入小数，如 0.5');
  t[21] = makeKey('1/(', '1/(', 0, KIND_OP, '1/( 倒数 / 分数', '插入 1/(…)：选中内容后点击可包裹为 1/(x)');
  t[22] = makeKey('√', 'sqrt()', 1, KIND_FUNC, ...FUNC_TIPS.sqrt, 'sqrt(x)');
  t[23] = makeKey('=', '=', 0, KIND_OP, '= 等号', '连接方程左右两边；点击插入 =');
  tabs.push(t);

  // 三角形计算
  t = [];
  t[0] = makeKey('a=', 'a=', 0, KIND_VAR, '边长 a', '三角形已知量：边 a（角 α 的对边），例如 a=3；点击插入 a=');
  t[1] = makeKey('b=', 'b=', 0, KIND_VAR, '边长 b', '三角形已知量：边 b（角 β 的对边），例如 b=12；点击插入 b=');
  t[2] = makeKey('c=', 'c=', 0, KIND_VAR, '边长 c', '三角形已知量：边 c（角 γ 的对边），例如 c=15；点击插入 c=');
  t[3] = makeKey('α=', 'α=', 0, KIND_VAR, '角度 α', '三角形已知量：角 α（度），例如 α=60 或 α=30；点击插入 α=');
  t[4] = makeKey('β=', 'β=', 0, KIND_VAR, '角度 β', '三角形已知量：角 β（度），例如 β=50；点击插入 β=');
  t[5] = makeKey('γ=', 'γ=', 0, KIND_VAR, '角度 γ', '三角形已知量：角 γ（度），直角写 γ=90 或 y=90；点击插入 γ=');
  t[6] = makeKey('=', '=', 0, KIND_OP, '= 等号', '连接已知量名称与数值；点击插入 =');
  t[7] = makeKey(',', ',', 0, KIND_SPECIAL, ', 逗号', '分隔多个已知量；也可用空格分隔');
  t[8] = makeKey('7', '7', 0, KIND_NUM, '7 数字', '输入数字 7');
  t[9] = makeKey('8', '8', 0, KIND_NUM, '8 数字', '输入数字 8');
  t[10] = makeKey('9', '9', 0, KIND_NUM, '9 数字', '输入数字 9');
  t[11] = makeKey('4', '4', 0, KIND_NUM, '4 数字', '输入数字 4');
  t[12] = makeKey('5', '5', 0, KIND_NUM, '5 数字', '输入数字 5');
  t[13] = makeKey('6', '6', 0, KIND_NUM, '6 数字', '输入数字 6');
  t[14] = makeKey('1', '1', 0, KIND_NUM, '1 数字', '输入数字 1');
  t[15] = makeKey('2', '2', 0, KIND_NUM, '2 数字', '输入数字 2');
  t[16] = makeKey('3', '3', 0, KIND_NUM, '3 数字', '输入数字 3');
  t[17] = makeKey('0', '0', 0, KIND_NUM, '0 数字', '输入数字 0');
  t[18] = makeKey('.', '.', 0, KIND_NUM, '. 小数点', '输入小数，如 12.5');
  t[19] = makeKey('°', '°', 0, KIND_OP, '度符号 °', '角度单位，例如 γ=90°；也可以直接写数字（如 y=90）；点击插入 °');
  t[20] = makeKey('(', '(', 0, KIND_SPECIAL, '( 左括号', '左括号；点击插入 (');
  t[21] = makeKey(')', ')', 0, KIND_SPECIAL, ') 右括号', '右括号；点击插入 )');
  t[22] = makeKey('×', '*', 0, KIND_OP, '× 乘号', '乘法；点击插入 *');
  t[23] = makeKey('÷', '/', 0, KIND_OP, '÷ 除号', '除法；点击插入 /');
  tabs.push(t);

  // 单位换算（第 7 页签）：面板覆盖小键盘区，键位沿用 123 页，便于收起面板后仍可用
  tabs.push(tabs[0].map(k => ({ ...k })));
  return tabs;
}

export const ACTION_TIPS = {
  left: ['← 光标左移', '把插入点向左移动一格；也可用系统键盘方向键'],
  right: ['右移 →', '把插入点向右移动一格'],
  back: ['退格', '删除光标前一个字符（有选中内容时删除选区）'],
  clear: ['清除公式', '清空输入框中的全部内容']
};
