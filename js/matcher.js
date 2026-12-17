/* ============================================================================
 * 质谱峰匹配、相似度计算与得分计算细则拆解引擎 (js/matcher.js)
 * ============================================================================ */
window.MSSpec = window.MSSpec || {};

window.MSSpec.getActivePeaks = function (spec, hiddenUidSet) {
  if (!spec) return [];
  const filtered = hiddenUidSet && hiddenUidSet.size > 0
    ? spec.peaks.filter(p => !hiddenUidSet.has(p.uid))
    : spec.peaks;
  if (filtered.length === 0) return [];
  // 删峰后对剩余有效峰重新归一化到 100%
  const maxRel = Math.max(...filtered.map(p => p.rel));
  return filtered.map(p => ({
    uid: p.uid,
    mz: p.mz,
    rel: maxRel > 0 ? (p.rel / maxRel) * 100.0 : 0
  }));
};

window.MSSpec.greedyBipartiteMatch = function (pa, pb, tol, shift = 0.0) {
  const cands = [];
  for (let i = 0; i < pa.length; i++) {
    for (let j = 0; j < pb.length; j++) {
      const err = pa[i].mz - (pb[j].mz + shift);
      if (Math.abs(err) <= tol) {
        cands.push({ prod: pa[i].rel * pb[j].rel, i, j, err });
      }
    }
  }
  cands.sort((x, y) => y.prod - x.prod);
  const usedA = new Set();
  const usedB = new Set();
  const pairs = [];
  let dot = 0, sumSqA = 0, sumSqB = 0;

  for (const c of cands) {
    if (!usedA.has(c.i) && !usedB.has(c.j)) {
      usedA.add(c.i);
      usedB.add(c.j);
      pairs.push({ i: c.i, j: c.j, err: c.err, prod: c.prod });
      dot += c.prod;
      sumSqA += pa[c.i].rel * pa[c.i].rel;
      sumSqB += pb[c.j].rel * pb[c.j].rel;
    }
  }
  return { pairs, usedA, usedB, dot, sumSqA, sumSqB };
};

window.MSSpec.computeSpectralEntropy = function (probs) {
  let s = 0;
  for (const p of probs) {
    if (p > 0) s -= p * Math.log(p);
  }
  return s;
};

window.MSSpec.analyzeSpectraPair = function (specA, specB, pa, pb, tol) {
  if (!specA || !specB || !pa.length || !pb.length) return null;
  const { greedyBipartiteMatch, computeSpectralEntropy, formatMz } = window.MSSpec;

  const normA = Math.sqrt(pa.reduce((s, p) => s + p.rel * p.rel, 0));
  const normB = Math.sqrt(pb.reduce((s, p) => s + p.rel * p.rel, 0));

  const direct = greedyBipartiteMatch(pa, pb, tol, 0.0);
  const fwdCos = normA > 0 && normB > 0 ? direct.dot / (normA * normB) : 0;
  const revCosA = direct.sumSqA > 0 && normB > 0 ? direct.dot / (Math.sqrt(direct.sumSqA) * normB) : 0;
  const revCosB = normA > 0 && direct.sumSqB > 0 ? direct.dot / (normA * Math.sqrt(direct.sumSqB)) : 0;

  const precDiff = specA.pepmass && specB.pepmass ? specA.pepmass - specB.pepmass : 0.0;
  const modCands = [];
  for (let i = 0; i < pa.length; i++) {
    for (let j = 0; j < pb.length; j++) {
      const errDirect = pa[i].mz - pb[j].mz;
      if (Math.abs(errDirect) <= tol) {
        modCands.push({ prod: pa[i].rel * pb[j].rel, i, j, err: errDirect, type: "Direct" });
      } else if (Math.abs(precDiff) > tol) {
        const errShift = pa[i].mz - (pb[j].mz + precDiff);
        if (Math.abs(errShift) <= tol) {
          modCands.push({ prod: pa[i].rel * pb[j].rel, i, j, err: errShift, type: "Modified" });
        }
      }
    }
  }
  modCands.sort((x, y) => y.prod - x.prod);
  const modUsedA = new Set();
  const modUsedB = new Set();
  const modPairs = [];
  let modDot = 0;
  for (const c of modCands) {
    if (!modUsedA.has(c.i) && !modUsedB.has(c.j)) {
      modUsedA.add(c.i);
      modUsedB.add(c.j);
      modPairs.push(c);
      modDot += c.prod;
    }
  }
  const modCos = normA > 0 && normB > 0 ? modDot / (normA * normB) : 0;

  const sumIntA = pa.reduce((s, p) => s + p.rel, 0);
  const sumIntB = pb.reduce((s, p) => s + p.rel, 0);
  const probA = pa.map(p => (sumIntA > 0 ? p.rel / sumIntA : 0));
  const probB = pb.map(p => (sumIntB > 0 ? p.rel / sumIntB : 0));
  const sA = computeSpectralEntropy(probA);
  const sB = computeSpectralEntropy(probB);
  const probAB = [];
  for (const pr of direct.pairs) probAB.push(0.5 * (probA[pr.i] + probB[pr.j]));
  for (let i = 0; i < pa.length; i++) if (!direct.usedA.has(i)) probAB.push(0.5 * probA[i]);
  for (let j = 0; j < pb.length; j++) if (!direct.usedB.has(j)) probAB.push(0.5 * probB[j]);
  const sAB = computeSpectralEntropy(probAB);
  const entropySim = Math.max(0, Math.min(1, 1 - (2 * sAB - sA - sB) / Math.LN2 / 2));

  const matchedSumA = Array.from(direct.usedA).reduce((s, idx) => s + pa[idx].rel, 0);
  const matchedSumB = Array.from(direct.usedB).reduce((s, idx) => s + pb[idx].rel, 0);
  const covIntA = sumIntA > 0 ? (matchedSumA / sumIntA) * 100 : 0;
  const covIntB = sumIntB > 0 ? (matchedSumB / sumIntB) * 100 : 0;
  const unionCount = pa.length + pb.length - direct.pairs.length;
  const jaccard = unionCount > 0 ? direct.pairs.length / unionCount : 0;

  // ---------- 计算细则拆解 (分方法独立数据，供单击展开) ----------
  const topContributors = direct.pairs
    .slice()
    .sort((x, y) => y.prod - x.prod)
    .slice(0, 5)
    .map(pr => ({
      mzA: pa[pr.i].mz,
      mzB: pb[pr.j].mz,
      relA: pa[pr.i].rel,
      relB: pb[pr.j].rel,
      errDa: pr.err,
      sharePct: direct.dot > 0 ? (pr.prod / direct.dot) * 100 : 0
    }));

  const modTopPairs = modPairs
    .filter(p => p.type === "Modified")
    .slice(0, 5)
    .map(pr => ({
      mzA: pa[pr.i].mz,
      mzB: pb[pr.j].mz,
      relA: pa[pr.i].rel,
      relB: pb[pr.j].rel,
      errDa: pr.err,
      sharePct: modDot > 0 ? (pr.prod / modDot) * 100 : 0
    }));

  const topUnmatchedA = pa
    .filter((_, idx) => !direct.usedA.has(idx))
    .sort((x, y) => y.rel - x.rel)
    .slice(0, 3);
  const topUnmatchedB = pb
    .filter((_, idx) => !direct.usedB.has(idx))
    .sort((x, y) => y.rel - x.rel)
    .slice(0, 3);

  const meanAbsErrDa = direct.pairs.length > 0
    ? direct.pairs.reduce((s, pr) => s + Math.abs(pr.err), 0) / direct.pairs.length
    : 0;
  const maxAbsErrDa = direct.pairs.length > 0
    ? Math.max(...direct.pairs.map(pr => Math.abs(pr.err)))
    : 0;

  // 生成逐峰明细表
  const detailRows = [];
  for (const p of modPairs) {
    const share = modDot > 0 ? (p.prod / modDot) * 100 : 0;
    detailRows.push({
      uidA: pa[p.i].uid, uidB: pb[p.j].uid,
      mzA: pa[p.i].mz, relA: pa[p.i].rel,
      mzB: pb[p.j].mz, relB: pb[p.j].rel,
      errDa: p.err, sharePct: share, type: p.type, sortMz: pa[p.i].mz
    });
  }
  for (let i = 0; i < pa.length; i++) {
    if (!modUsedA.has(i)) {
      detailRows.push({ uidA: pa[i].uid, uidB: null, mzA: pa[i].mz, relA: pa[i].rel, mzB: null, relB: null, errDa: null, sharePct: 0, type: "Only A", sortMz: pa[i].mz });
    }
  }
  for (let j = 0; j < pb.length; j++) {
    if (!modUsedB.has(j)) {
      detailRows.push({ uidA: null, uidB: pb[j].uid, mzA: null, relA: null, mzB: pb[j].mz, relB: pb[j].rel, errDa: null, sharePct: 0, type: "Only B", sortMz: pb[j].mz });
    }
  }
  detailRows.sort((x, y) => x.sortMz - y.sortMz);

  return {
    matchedDirectA: direct.usedA,
    matchedDirectB: direct.usedB,
    matchedModA: modUsedA,
    matchedModB: modUsedB,
    modPairs,
    directCount: direct.pairs.length,
    modCount: modPairs.length,
    modOnlyCount: modPairs.filter(x => x.type === "Modified").length,
    fwdCos,
    modCos,
    revCosA,
    revCosB,
    entropySim,
    covIntA,
    covIntB,
    jaccard,
    precDiff,
    tol,
    nA: pa.length,
    nB: pb.length,
    unionCount,
    breakdown: {
      normA,
      normB,
      matchedNormA: Math.sqrt(direct.sumSqA),
      matchedNormB: Math.sqrt(direct.sumSqB),
      directDot: direct.dot,
      modDot,
      sA,
      sB,
      sAB,
      meanAbsErrDa,
      maxAbsErrDa,
      topContributors,
      modTopPairs,
      topUnmatchedA,
      topUnmatchedB
    },
    detailRows
  };
};
