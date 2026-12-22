// 公式输入框的纯文本操作：插入、选区自动套用（可单测）
export function isSimpleSelection(sel) {
  const s = String(sel).trim();
  return /^(?:\d+(?:\.\d+)?|\.\d+|[A-Za-z]+|π|pi|e)$/.test(s);
}

// 在 text 的 [start,end) 区间应用按键定义，返回 {text, caret}
export function applyToken(text, start, end, def) {
  const ins = def.ins;
  if (!ins) return { text, caret: start };
  if (start === null || start === undefined) start = text.length;
  if (end === null || end === undefined) end = start;
  if (start > end) [start, end] = [end, start];
  start = Math.max(0, Math.min(text.length, start));
  end = Math.max(start, Math.min(text.length, end));
  const sel = text.slice(start, end);
  let inserted, caret;
  if (sel.length > 0) {
    if (/^[A-Za-z0-9^\/()]+\(\)$/.test(ins)) {
      // 函数模板包裹：选中 x 点 √ -> sqrt(x)，光标停在 x 后面
      const prefix = ins.slice(0, -1);
      inserted = prefix + sel + ')';
      caret = start + prefix.length + sel.length;
    } else if (ins === '^2' || ins === '^3') {
      // 单个符号/数字不加括号，复合表达式加括号
      inserted = (isSimpleSelection(sel) ? sel : `(${sel})`) + ins;
      caret = start + inserted.length;
    } else if (ins === '1/(') {
      inserted = `1/(${sel})`;
      caret = start + 3 + sel.length;
    } else {
      inserted = ins;
      caret = start + inserted.length;
    }
    return { text: text.slice(0, start) + inserted + text.slice(end), caret };
  }
  inserted = ins;
  caret = start + inserted.length - (def.back || 0);
  return { text: text.slice(0, start) + inserted + text.slice(start), caret };
}
