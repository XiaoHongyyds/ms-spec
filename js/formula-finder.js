/* ============================================================================
 * 碎片峰精确质量元素组成推算引擎 (js/formula-finder.js)
 * 支持：有母体分子式时做受限子分子式穷举；无母体分子式时做轻量 CHNOPS 推算
 * ============================================================================ */
window.MSSpec = window.MSSpec || {};

window.MSSpec.MONO_MASS = {
  C: 12.0,
  H: 1.00782503223,
  N: 14.00307400443,
  O: 15.99491461957,
  S: 31.9720711744,
  P: 30.97376199842,
  F: 18.99840316273,
  Cl: 34.968852682,
  Br: 78.9183376,
  I: 126.9044719,
  Si: 27.97692653465,
  Se: 79.9165218,
  B: 11.00930536
};

window.MSSpec.ELECTRON_MASS = 0.000548579909;

/** 将分子式字符串解析为元素原子计数字典，例如 C22H23FN2O5S -> {C:22, H:23, F:1, N:2, O:5, S:1} */
window.MSSpec.parseFormulaCounts = function (formulaStr) {
  const counts = {};
  const s = (formulaStr || "").trim();
  if (!s) return null;
  const re = /([A-Z][a-z]?)(\d*)/g;
  let m;
  let matchedAny = false;
  while ((m = re.exec(s)) !== null) {
    const el = m[1];
    if (!(el in window.MSSpec.MONO_MASS)) continue;
    const cnt = m[2] ? parseInt(m[2], 10) : 1;
    counts[el] = (counts[el] || 0) + cnt;
    matchedAny = true;
  }
  return matchedAny ? counts : null;
};

window.MSSpec.countsToFormulaStr = function (counts) {
  // 按 Hill 系统顺序输出: C, H, 其余元素按字母表排序
  const parts = [];
  if (counts.C) parts.push("C" + (counts.C > 1 ? counts.C : ""));
  if (counts.H) parts.push("H" + (counts.H > 1 ? counts.H : ""));
  const others = Object.keys(counts)
    .filter(k => k !== "C" && k !== "H" && counts[k] > 0)
    .sort();
  for (const el of others) {
    parts.push(el + (counts[el] > 1 ? counts[el] : ""));
  }
  return parts.join("");
};

window.MSSpec.calcDBE = function (counts) {
  const c = counts.C || 0;
  const h = counts.H || 0;
  const n = counts.N || 0;
  const p = counts.P || 0;
  const hal = (counts.F || 0) + (counts.Cl || 0) + (counts.Br || 0) + (counts.I || 0);
  const si = counts.Si || 0;
  return (c + si) - (h + hal) / 2 + (n + p) / 2 + 1;
};

/**
 * 针对给定碎片峰 m/z 推算可能的元素组成
 * @param {number} targetMz - 目标碎片峰 m/z
 * @param {object} opts - { parentFormula, ionMode, tolDa, maxHits }
 * @returns {Array<{ formula, exactMz, errDa, errPpm, dbe }>}
 */
window.MSSpec.findFragmentFormulas = function (targetMz, opts = {}) {
  const { MONO_MASS, ELECTRON_MASS, parseFormulaCounts, countsToFormulaStr, calcDBE } = window.MSSpec;
  const tolDa = opts.tolDa || 0.01;
  const maxHits = opts.maxHits || 5;
  const isNeg = String(opts.ionMode || "").toLowerCase().startsWith("n");
  const chargeSign = isNeg ? -1 : 1; // +1 阳离子减电子质量，-1 阴离子加电子质量
  const targetNeutralMass = targetMz + chargeSign * ELECTRON_MASS;

  const parentCounts = parseFormulaCounts(opts.parentFormula);
  let bounds;
  if (parentCounts) {
    bounds = { ...parentCounts };
    // 正离子碎裂可能伴随质子化/重排，H 上限放宽 +2
    bounds.H = (bounds.H || 0) + 2;
  } else {
    // 无母体分子式时采用常见有机小分子默认界限
    const maxC = Math.min(32, Math.floor(targetMz / 12) + 1);
    bounds = {
      C: maxC,
      H: Math.min(64, maxC * 2 + 4),
      N: 6,
      O: 8,
      S: 2,
      P: 1,
      F: 2,
      Cl: 2
    };
  }

  // 按原子质量降序搜索（把 H 留到叶子节点 O(1) 求解）
  const heavyElems = Object.keys(bounds)
    .filter(el => el !== "H" && bounds[el] > 0)
    .sort((a, b) => MONO_MASS[b] - MONO_MASS[a]);

  const maxH = bounds.H || 0;
  const mH = MONO_MASS.H;
  const hits = [];
  const cur = {};
  let visited = 0;
  const MAX_VISITED = 20000; // 安全上限：无母体分子式大质量碎片时防止阻塞浏览器主线程

  function dfs(idx, massSoFar) {
    if (++visited > MAX_VISITED) return;
    if (massSoFar > targetNeutralMass + tolDa) return;

    if (idx === heavyElems.length) {
      const rem = targetNeutralMass - massSoFar;
      const hEst = Math.round(rem / mH);
      if (hEst < 0 || hEst > maxH) return;
      const exactNeutral = massSoFar + hEst * mH;
      const exactMz = exactNeutral - chargeSign * ELECTRON_MASS;
      const errDa = targetMz - exactMz;
      if (Math.abs(errDa) > tolDa) return;

      const full = { ...cur };
      if (hEst > 0) full.H = hEst;
      if (Object.keys(full).length === 0) return;

      const dbe = calcDBE(full);
      if (dbe < -0.5) return;

      const fStr = countsToFormulaStr(full);
      if (!fStr) return;
      const errPpm = exactMz > 0 ? (errDa / exactMz) * 1e6 : 0;
      hits.push({ formula: fStr, exactMz, errDa, errPpm, dbe });
      return;
    }

    const el = heavyElems[idx];
    const mEl = MONO_MASS[el];
    const maxCnt = Math.min(bounds[el], Math.floor((targetNeutralMass + tolDa - massSoFar) / mEl));
    for (let c = 0; c <= maxCnt; c++) {
      if (c > 0) cur[el] = c;
      else delete cur[el];
      dfs(idx + 1, massSoFar + c * mEl);
      if (hits.length > 150 || visited > MAX_VISITED) break;
    }
    delete cur[el];
  }

  dfs(0, 0.0);

  // 按质量误差绝对值升序排序（误差越小越靠前）；误差相近时优先非负 DBE
  hits.sort((a, b) => {
    const dErr = Math.abs(a.errDa) - Math.abs(b.errDa);
    if (Math.abs(dErr) > 1e-6) return dErr;
    return Math.abs(a.dbe) - Math.abs(b.dbe);
  });
  return hits.slice(0, maxHits);
};
