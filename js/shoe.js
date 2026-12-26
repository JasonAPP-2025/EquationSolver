// 鞋码换算（PWA，与 VB6 modShoe.bas 同规则、同文本；仿 unitconv.org/zh/tools/shoe-size）
// 口径：门店尺码（Nike / adidas / Brannock 常见码）：US男 = 3*F[in]-22、UK = US男-1、US女 = US男+1.5、
//       EU = 4/3*US男+30.5、日/韩/中 cm·mm = US男+18（不小于脚长），四舍五入到最近半码。
// 童款：US童 = 3*F[in]-9.75、英码童款 = 3*F[in]-10；C = 儿童码(<=13.5)，Y = 青少年码(数字同男款 1..7)。
// 单位顺序（0..10）：脚长(mm)(Mondopoint)、欧码(EU)、英码(UK)、英码童款(UK Kids)、美码男款(US Men)、
//   美码女款(US Women)、美码童款(US Kids)、日码(cm)(JP)、韩国(mm)(KR)、中国鞋号(mm)(GB/T)、中国“码”
import { unitLabel, unitFmt, unitShoeCat } from './units.js?v=1.10';

export const SHOE_F_MIN = 85;
export const SHOE_F_MAX = 350;
const KIDS_C_MAX = 13.5;

function L(idx) { return unitLabel(unitShoeCat(), idx); }

function rnd(v, step) {
  if (step <= 0) return v;
  return v >= 0 ? Math.floor(v / step + 0.5) * step : -Math.floor(-v / step + 0.5) * step;
}
function fmtHalf(v) {
  const s = (Math.round(v * 2) / 2).toFixed(1);
  return s.endsWith('.0') ? s.slice(0, -2) : s;
}
export function shoeFmtFmm(v) {
  const s = Number(v).toFixed(1);
  return s.endsWith('.0') ? s.slice(0, -2) : s;
}
function fvalid(F) { return Number.isFinite(F) && F >= SHOE_F_MIN && F <= SHOE_F_MAX; }

// 输入 -> 脚长 mm（失败返回 -1；除脚长外反算结果四舍五入到整数 mm）
export function shoeFootFrom(inIdx, v) {
  if (typeof v !== 'number' || Number.isNaN(v)) return -1;
  let F = 0;
  switch (inIdx) {
    case 0:
      F = v; break;
    case 1:
      if (v <= 0) return -1;
      F = Math.floor(((v - 30.5) * 0.75 + 22) / 3 * 25.4 + 0.5); break;
    case 2:
      if (v <= 0) return -1;
      F = Math.floor((v + 23) / 3 * 25.4 + 0.5); break;
    case 3:
      if (v < 0 || v > KIDS_C_MAX) return -1;
      F = Math.floor((v + 10) / 3 * 25.4 + 0.5); break;
    case 4:
      if (v <= 0) return -1;
      F = Math.floor((v + 22) / 3 * 25.4 + 0.5); break;
    case 5:
      if (v <= 0) return -1;
      F = Math.floor((v + 20.5) / 3 * 25.4 + 0.5); break;
    case 6:
      if (v < 0 || v > KIDS_C_MAX) return -1;
      F = Math.floor((v + 9.75) / 3 * 25.4 + 0.5); break;
    case 7:
      if (v <= 0) return -1;
      F = v < 22 ? Math.floor(v * 10 + 0.5) : Math.floor((v + 4) / 3 * 25.4 + 0.5); break;
    case 8:
    case 9:
      if (v <= 0) return -1;
      F = v < 220 ? Math.floor(v + 0.5) : Math.floor((v / 10 + 4) / 3 * 25.4 + 0.5); break;
    case 10:
      if (v <= 0) return -1;
      F = Math.floor((v + 10) * 5 + 0.5); break;
    default:
      return -1;
  }
  return fvalid(F) ? F : -1;
}

export function shoeInputValid(inIdx, v) { return shoeFootFrom(inIdx, v) >= 0; }

function jpRawOf(F) {
  const Fin = F / 25.4, Fcm = F / 10;
  return Math.max(3 * Fin - 22 + 18, Fcm);
}

export function shoeOutValid(outIdx, F) {
  if (!fvalid(F)) return false;
  const Fin = F / 25.4;
  const usMRaw = 3 * Fin - 22;
  const usM = rnd(usMRaw, 0.5);
  switch (outIdx) {
    case 0: case 1: case 2: case 7: case 8: case 9: case 10:
      return true;
    case 3: {
      const childUK = rnd(3 * Fin - 10, 0.5);
      return childUK <= KIDS_C_MAX || (usM >= 1 && usM <= 7);
    }
    case 4:
      return usM >= 1;
    case 5:
      return rnd(usMRaw + 1.5, 0.5) >= 1;
    case 6: {
      const childUS = rnd(3 * Fin - 9.75, 0.5);
      return childUS <= KIDS_C_MAX || (usM >= 1 && usM <= 7);
    }
    default:
      return false;
  }
}

export function shoeOutNum(outIdx, F) {
  if (!shoeOutValid(outIdx, F)) return 0;
  const Fin = F / 25.4, Fcm = F / 10;
  const usMRaw = 3 * Fin - 22;
  const usM = rnd(usMRaw, 0.5);
  const ukAd = rnd(usMRaw - 1, 0.5);
  switch (outIdx) {
    case 0: return F;
    case 1: return rnd(4 / 3 * usMRaw + 30.5, 0.5);
    case 2: return ukAd < 1 ? rnd(3 * Fin - 10, 0.5) : ukAd;
    case 3: {
      const child = rnd(3 * Fin - 10, 0.5);
      return child <= KIDS_C_MAX ? child : usM - 1;
    }
    case 4: return usM;
    case 5: return rnd(usMRaw + 1.5, 0.5);
    case 6: {
      const child = rnd(3 * Fin - 9.75, 0.5);
      return child <= KIDS_C_MAX ? child : usM;
    }
    case 7: return rnd(jpRawOf(F), 0.5);
    case 8: case 9: return rnd(jpRawOf(F) * 10, 5);
    case 10: return Math.floor(2 * Fcm - 10 + 0.5);
    default: return 0;
  }
}

export function shoeOutText(outIdx, F) {
  if (!shoeOutValid(outIdx, F)) return '—';
  const Fin = F / 25.4, Fcm = F / 10;
  const usMRaw = 3 * Fin - 22;
  const usM = rnd(usMRaw, 0.5);
  const ukAd = rnd(usMRaw - 1, 0.5);
  switch (outIdx) {
    case 0: return shoeFmtFmm(F);
    case 1: return fmtHalf(rnd(4 / 3 * usMRaw + 30.5, 0.5));
    case 2: return ukAd < 1 ? fmtHalf(rnd(3 * Fin - 10, 0.5)) + ' C' : fmtHalf(ukAd);
    case 3: {
      const child = rnd(3 * Fin - 10, 0.5);
      return child <= KIDS_C_MAX ? fmtHalf(child) + ' C' : fmtHalf(usM - 1) + ' Y';
    }
    case 4: return fmtHalf(usM);
    case 5: return fmtHalf(rnd(usMRaw + 1.5, 0.5));
    case 6: {
      const child = rnd(3 * Fin - 9.75, 0.5);
      return child <= KIDS_C_MAX ? fmtHalf(child) + ' C' : fmtHalf(usM) + ' Y';
    }
    case 7: return fmtHalf(rnd(jpRawOf(F), 0.5));
    case 8: case 9: return String(Math.round(rnd(jpRawOf(F) * 10, 5)));
    case 10: return String(Math.floor(2 * Fcm - 10 + 0.5));
    default: return '—';
  }
}

// 灰字公式值（网格每行内 / 图表大图）
export function shoeFormulaText(outIdx, F) {
  if (!fvalid(F)) return '';
  const Fin = F / 25.4, Fcm = F / 10;
  const usMRaw = 3 * Fin - 22;
  const ukAd = rnd(usMRaw - 1, 0.5);
  switch (outIdx) {
    case 0: return 'Mondopoint = 脚长';
    case 1: return '公式 ' + (1.5 * Fcm + 2).toFixed(2);
    case 2: return '公式 ' + (ukAd < 1 ? 3 * Fin - 10 : 3 * Fin - 23).toFixed(2);
    case 3: return '公式 ' + (3 * Fin - 10).toFixed(2);
    case 4: return '公式 ' + usMRaw.toFixed(2);
    case 5: return '公式 ' + (3 * Fin - 20.5).toFixed(2);
    case 6: return '公式 ' + (3 * Fin - 9.75).toFixed(2);
    case 7: return 'JIS 脚长 ' + Fcm.toFixed(2);
    case 8: return '公式 ' + (jpRawOf(F) * 10).toFixed(2);
    case 9: return 'GB/T 脚长 ' + shoeFmtFmm(F);
    case 10: return '公式 ' + (2 * Fcm - 10).toFixed(2);
    default: return '';
  }
}

export function shoeConvert(inIdx, resIdx, v) {
  const F = shoeFootFrom(inIdx, v);
  return F < 0 ? NaN : shoeOutNum(resIdx, F);
}

export function shoeDefault() {
  return { inIdx: 0, resIdx: 1, valStr: '265' };
}

export function shoeSummary(inIdx, resIdx, v) {
  const F = shoeFootFrom(inIdx, v);
  if (F < 0 || !shoeOutValid(resIdx, F)) return '-';
  return unitFmt(v) + ' ' + L(inIdx) + ' = ' + shoeOutText(resIdx, F) + ' ' + L(resIdx);
}

export function shoeStepsText(inIdx, resIdx, v) {
  const cat = unitShoeCat();
  const n = 11;
  const F = shoeFootFrom(inIdx, v);
  if (F < 0) {
    return ['【单位换算】' + '鞋码换算',
      '  输入：' + unitFmt(v) + ' ' + L(inIdx),
      '  该数值不在鞋码换算范围内（脚长 85-350 mm；童款 0-13.5），无法换算。',
      '  请检查输入，或改选其它单位 / 脚长(mm) 后再求解。'].join('\n');
  }
  const lines = [];
  lines.push('【单位换算】' + '鞋码换算');
  lines.push('  输入：' + unitFmt(v) + ' ' + L(inIdx));
  if (shoeOutValid(resIdx, F)) lines.push('  结果：' + shoeOutText(resIdx, F) + ' ' + L(resIdx));
  else lines.push('  结果：—（' + L(resIdx) + ' 无对应尺码）');
  lines.push('  基准脚长：F = ' + shoeFmtFmm(F) + ' mm = ' + (F / 10).toFixed(2).replace(/0+$/, '').replace(/\.$/, '') + ' cm = ' + (F / 25.4).toFixed(3) + ' in');
  lines.push('');
  lines.push('【换算口径】门店尺码（Nike、adidas、Brannock 常见码）');
  lines.push('  US男 = 3×F[in] - 22（Brannock）');
  lines.push('  UK = US男 - 1；US女 = US男 + 1.5');
  lines.push('  EU = 4/3×US男 + 30.5');
  lines.push('  日/韩/中 cm·mm = US男 + 18（不小于脚长）');
  lines.push('  数值四舍五入到最近半码');
  lines.push('  童款：US童 = 3×F[in] - 9.75；英码童款 = 3×F[in] - 10');
  lines.push('        C = 儿童码(<=13.5)；Y = 青少年码(数字同男款)');
  lines.push('');
  lines.push('【全部体系换算结果】（共 ' + n + ' 个单位）');
  for (let i = 0; i < n; i++) {
    const mark = i === resIdx ? '  √ ' : '    ';
    const val = shoeOutValid(i, F) ? shoeOutText(i, F) : '—（无对应尺码）';
    lines.push(mark + L(i) + ' = ' + val);
  }
  return lines.join('\n');
}

export function shoeVerifyText(inIdx, resIdx, v) {
  const F = shoeFootFrom(inIdx, v);
  if (F < 0) return '  输入值不在鞋码换算范围内（脚长 85-350 mm；童款 0-13.5），无法验算。';
  const Fin = F / 25.4, Fcm = F / 10;
  const usMRaw = 3 * Fin - 22;
  const ukAd = rnd(usMRaw - 1, 0.5);
  const euRaw = 4 / 3 * usMRaw + 30.5;
  const jpRaw = jpRawOf(F);
  const kr = rnd(jpRaw * 10, 5);
  const lines = [];
  lines.push('【换算依据】');
  lines.push('  F = ' + trimNum(Fcm, 2) + ' cm = ' + (Fin).toFixed(3) + ' in');
  lines.push('  欧码 = 4/3×US男 + 30.5 = ' + euRaw.toFixed(2) + ' → ' + fmtHalf(rnd(euRaw, 0.5)));
  if (ukAd < 1) lines.push('  英码 = 3×F[in] - 10（儿童码）= ' + (3 * Fin - 10).toFixed(2) + ' → ' + shoeOutText(2, F));
  else lines.push('  英码 = US男 - 1 = ' + (usMRaw - 1).toFixed(2) + ' → ' + shoeOutText(2, F));
  lines.push('  美码男款 = 3×F[in] - 22 = ' + usMRaw.toFixed(2) + ' → ' + (shoeOutValid(4, F) ? shoeOutText(4, F) : '—（无对应尺码）'));
  lines.push('  美码女款 = US男 + 1.5 = ' + (usMRaw + 1.5).toFixed(2) + ' → ' + (shoeOutValid(5, F) ? shoeOutText(5, F) : '—（无对应尺码）'));
  lines.push('  美码童款 = 3×F[in] - 9.75 = ' + (3 * Fin - 9.75).toFixed(2) + ' → ' + (shoeOutValid(6, F) ? shoeOutText(6, F) : '—（无对应尺码）'));
  lines.push('  日码 = max(US男 + 18, 脚长) = ' + jpRaw.toFixed(2) + ' → ' + shoeOutText(7, F));
  lines.push('  韩国/中国鞋号 = 10×日码 → ' + Math.round(kr) + ' mm');
  lines.push('  中国“码” = 2×脚长(cm) - 10 → ' + shoeOutText(10, F));
  lines.push('');
  lines.push('【互逆验算】');
  const rvTxt = shoeOutText(resIdx, F);
  if (resIdx === 0) {
    lines.push('  输入即脚长 ' + shoeFmtFmm(F) + ' mm，无需反查');
  } else if (rvTxt === '—') {
    lines.push('  ' + L(resIdx) + ' 在该脚长下无对应尺码，无法互逆验算');
  } else if ((resIdx === 3 || resIdx === 6) && /Y/.test(rvTxt)) {
    lines.push('  ' + rvTxt + '（青少年码，数字同男款），反查从略');
  } else {
    const f2 = shoeFootFrom(resIdx, shoeOutNum(resIdx, F));
    if (f2 < 0) {
      lines.push('  ' + rvTxt + ' 反查脚长超出范围，请核对输入');
    } else {
      const backTxt = shoeOutText(resIdx, f2);
      lines.push('  ' + rvTxt + ' ' + L(resIdx) + ' → 反查脚长 ' + shoeFmtFmm(f2) + ' mm');
      lines.push(backTxt === rvTxt ? '  → 再换算回 ' + backTxt + '，换算可逆，验算通过' : '  → 再换算回 ' + backTxt + '（半码取整，允许约半码误差）');
    }
  }
  lines.push('');
  lines.push('【说明】');
  lines.push('  鞋码无全球统一标准，品牌/楦型可能相差约一码；');
  lines.push('  本表以门店尺码（Nike、adidas、Brannock）为口径，');
  lines.push('  实际请以试穿或品牌尺码表为准。');
  return lines.join('\n');
}

function trimNum(v, dec) {
  let s = v.toFixed(dec);
  if (s.indexOf('.') >= 0) s = s.replace(/0+$/, '').replace(/\.$/, '');
  return s;
}

// 当前脚长在 220-320 mm 对照表中的最近行（0..20；无效返回 -1）
export function shoeGraphRow(F) {
  if (!fvalid(F)) return -1;
  let r = Math.floor((F - 220) / 5 + 0.5);
  if (r < 0) r = 0;
  if (r > 20) r = 20;
  return r;
}
