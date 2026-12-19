/* ============================================================================
 * SVG 质谱图渲染引擎：自适应小数位、点按删峰、三行防重叠页眉、自适应 Y 轴与大字号
 * ============================================================================ */
window.MSSpec = window.MSSpec || {};

window.MSSpec.niceTicks = function (min, max, count = 7) {
  const span = max - min;
  if (span <= 0) return [min];
  const roughStep = span / count;
  const pow10 = Math.pow(10, Math.floor(Math.log10(roughStep)));
  const frac = roughStep / pow10;
  let step = pow10;
  if (frac > 5) step = 10 * pow10;
  else if (frac > 2) step = 5 * pow10;
  else if (frac > 1) step = 2 * pow10;

  const start = Math.ceil(min / step) * step;
  const ticks = [];
  for (let v = start; v <= max + 1e-9; v += step) {
    ticks.push(Number(v.toFixed(6)));
  }
  return ticks;
};

window.MSSpec.niceYMax = function (peakMaxRel) {
  if (!Number.isFinite(peakMaxRel) || peakMaxRel <= 0) return 100;
  if (peakMaxRel >= 85) return 100;
  const steps = [1, 2, 5, 10, 15, 20, 25, 30, 40, 50, 60, 75, 80, 100];
  for (const s of steps) {
    if (peakMaxRel <= s) return s;
  }
  return 100;
};

window.MSSpec.computeLabelPlacements = function (peaks, mzDecimals, xScale, yZero, yDir, plotH, yMax, topN, minX, maxX, plotLeft, plotRight) {
  if (topN <= 0 || !peaks.length) return [];
  const { formatMz } = window.MSSpec;
  const visiblePeaks = peaks.filter(p => p.mz >= minX && p.mz <= maxX);
  const minShowRel = yMax * 0.02;
  const inView = visiblePeaks
    .filter(p => p.rel >= minShowRel)
    .sort((a, b) => b.rel - a.rel)
    .slice(0, topN);

  const placed = [];
  const labelW = 52;
  const labelH = 15;
  const stems = visiblePeaks.map(p => ({
    x: xScale(p.mz),
    tipY: yZero + yDir * Math.min(1, p.rel / yMax) * plotH
  }));

  const clampX = x => Math.max(plotLeft + 28, Math.min(plotRight - 28, x));

  for (const p of inView) {
    const cx = xScale(p.mz);
    const tipY = yZero + yDir * Math.min(1, p.rel / yMax) * plotH;
    const ly = yDir < 0 ? tipY - 7 : tipY + 14;

    const offsets = [0, -20, 20, -36, 36];
    let chosenX = null;

    for (const dx of offsets) {
      const candX = clampX(cx + dx);
      const overlapsLabel = placed.some(
        q => Math.abs(q.x - candX) < labelW && Math.abs(q.y - ly) < labelH
      );
      if (overlapsLabel) continue;

      const hitsOtherStem = stems.some(st => {
        if (Math.abs(st.x - cx) < 0.5) return false;
        const nearHoriz = Math.abs(st.x - candX) < 25;
        const stemCrossesY = yDir < 0 ? st.tipY <= ly + 2 : st.tipY >= ly - 11;
        return nearHoriz && stemCrossesY;
      });
      if (!hitsOtherStem) {
        chosenX = candX;
        break;
      }
    }

    if (chosenX === null) {
      const fallbackX = clampX(cx);
      const overlapsLabel = placed.some(
        q => Math.abs(q.x - fallbackX) < labelW && Math.abs(q.y - ly) < labelH
      );
      if (!overlapsLabel) chosenX = fallbackX;
    }

    if (chosenX !== null) {
      placed.push({ x: chosenX, y: ly, text: formatMz(p.mz, mzDecimals), mz: p.mz, rel: p.rel });
    }
  }
  return placed;
};

window.MSSpec.renderSvgPlot = function (svgEl, specA, specB, pa, pb, options, state) {
  const {
    DEFAULT_SETTINGS,
    PRESET_THEMES,
    escapeXml,
    truncateText,
    formatMz,
    formatFormulaSvgTspans,
    analyzeSpectraPair,
    niceTicks,
    niceYMax,
    computeLabelPlacements
  } = window.MSSpec;

  const hasA = !!(specA && pa.length);
  const hasB = !!(specB && pb.length);
  const isMirror = hasA && hasB;
  const singleSpec = hasA ? specA : hasB ? specB : null;
  const singlePeaks = hasA ? pa : hasB ? pb : [];
  const W = DEFAULT_SETTINGS.svgWidth;

  if (!singleSpec) {
    svgEl.setAttribute("viewBox", `0 0 ${W} 300`);
    svgEl.setAttribute("width", String(W));
    svgEl.setAttribute("height", "300");
    const emptyHint = window.MSSpec.t
      ? window.MSSpec.t("emptyCanvasHint")
      : "请在左侧输入质谱并在目录选择 1 张（单谱）或 2 张（上下对照），或点击“▶  分析 / 刷新”";
    svgEl.innerHTML = `
      <rect x="0" y="0" width="${W}" height="300" fill="#ffffff"/>
      <text x="${W / 2}" y="150" text-anchor="middle" fill="#94a3b8" font-size="16">
        ${escapeXml(emptyHint)}
      </text>`;
    return { isMirror: false, analysis: null, yMaxA: 100, yMaxB: 100 };
  }

  const { tol, topN, theme, showPrec, autoY, showPeakFormula, formulaTol, manualMin, manualMax } = options;
  const analysis = isMirror ? analyzeSpectraPair(specA, specB, pa, pb, tol) : null;

  const allMzs = [];
  if (hasA) {
    pa.forEach(p => allMzs.push(p.mz));
    if (specA.pepmass) allMzs.push(specA.pepmass);
  }
  if (hasB) {
    pb.forEach(p => allMzs.push(p.mz));
    if (specB.pepmass) allMzs.push(specB.pepmass);
  }
  const dataMin = Math.min(...allMzs);
  const dataMax = Math.max(...allMzs);
  const pad = Math.max(15, (dataMax - dataMin) * 0.06);

  let xMin = state.zoomRange ? state.zoomRange[0] : (Number.isFinite(manualMin) ? manualMin : Math.max(0, Math.floor((dataMin - pad) / 10) * 10));
  let xMax = state.zoomRange ? state.zoomRange[1] : (Number.isFinite(manualMax) ? manualMax : Math.ceil((dataMax + pad) / 10) * 10);
  if (xMax <= xMin) { xMin = 0; xMax = dataMax + 20; }

  const visPeaksA = hasA ? pa.filter(p => p.mz >= xMin && p.mz <= xMax) : [];
  const visPeaksB = hasB ? pb.filter(p => p.mz >= xMin && p.mz <= xMax) : [];
  const maxVisA = visPeaksA.length ? Math.max(...visPeaksA.map(p => p.rel)) : 0;
  const maxVisB = visPeaksB.length ? Math.max(...visPeaksB.map(p => p.rel)) : 0;

  let yMaxA = 100;
  let yMaxB = 100;
  if (autoY) {
    if (isMirror) {
      yMaxA = visPeaksA.length ? niceYMax(maxVisA) : 100;
      yMaxB = visPeaksB.length ? niceYMax(maxVisB) : 100;
    } else {
      const singleMax = Math.max(maxVisA, maxVisB);
      yMaxA = yMaxB = singleMax > 0 ? niceYMax(singleMax) : 100;
    }
  }

  const H = isMirror ? DEFAULT_SETTINGS.svgHeightMirror : DEFAULT_SETTINGS.svgHeightSingle;
  svgEl.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svgEl.setAttribute("width", String(W));
  svgEl.setAttribute("height", String(H));

  // 镜像模式下顶部预留 3 行空间（Top A、Bottom B、独立得分行），彻底消除名称过长与评分重叠！
  const margin = { left: 78, right: 36, top: isMirror ? 76 : 56, bottom: 58 };
  const plotW = W - margin.left - margin.right;
  const plotH = H - margin.top - margin.bottom;

  const xScale = mz => margin.left + ((mz - xMin) / (xMax - xMin)) * plotW;
  const yMidVal = isMirror ? margin.top + plotH / 2 : margin.top + plotH;
  state.renderedBounds = {
    left: margin.left,
    right: W - margin.right,
    top: margin.top,
    bottom: H - margin.bottom,
    plotH,
    yMid: yMidVal,
    isMirror,
    xMin,
    xMax
  };

  const palette = theme === "custom"
    ? {
        a: state.customColors.a, aMatch: state.customColors.a, aMod: state.customColors.mod,
        b: state.customColors.b, bMatch: state.customColors.b, bMod: state.customColors.mod,
        axis: "#0f172a"
      }
    : (PRESET_THEMES[theme] || PRESET_THEMES.classic);

  const parts = [];
  parts.push(`<rect x="0" y="0" width="${W}" height="${H}" fill="#ffffff"/>`);
  parts.push(`<rect x="${margin.left}" y="${margin.top}" width="${plotW}" height="${plotH}" fill="#ffffff" stroke="${palette.axis}" stroke-width="1.5"/>`);

  const xTicks = niceTicks(xMin, xMax, 8);
  for (const xt of xTicks) {
    const px = xScale(xt);
    parts.push(`<line x1="${px.toFixed(2)}" y1="${margin.top}" x2="${px.toFixed(2)}" y2="${margin.top + plotH}" stroke="#f1f5f9" stroke-width="1"/>`);
    parts.push(`<line x1="${px.toFixed(2)}" y1="${margin.top + plotH}" x2="${px.toFixed(2)}" y2="${margin.top + plotH + 6}" stroke="${palette.axis}" stroke-width="1.4"/>`);
    parts.push(`<text x="${px.toFixed(2)}" y="${margin.top + plotH + 22}" text-anchor="middle" font-size="13" fill="#1e293b">${xt}</text>`);
  }

  parts.push(`<text x="${(margin.left + plotW / 2).toFixed(1)}" y="${H - 12}" text-anchor="middle" font-size="15" font-weight="700" font-style="italic" fill="#0f172a">m/z</text>`);
  parts.push(`<text x="22" y="${(margin.top + plotH / 2).toFixed(1)}" text-anchor="middle" font-size="14.5" font-weight="700" fill="#0f172a" transform="rotate(-90 22 ${(margin.top + plotH / 2).toFixed(1)})">Relative Intensity (%)</text>`);

  if (isMirror) {
    const yMid = margin.top + plotH / 2;
    const halfH = plotH / 2 - 32;

    for (const frac of [1.0, 0.5]) {
      const val = Number((yMaxA * frac).toFixed(1));
      const py = yMid - frac * halfH;
      parts.push(`<line x1="${margin.left}" y1="${py.toFixed(2)}" x2="${margin.left + plotW}" y2="${py.toFixed(2)}" stroke="#f1f5f9" stroke-width="1"/>`);
      parts.push(`<line x1="${margin.left - 6}" y1="${py.toFixed(2)}" x2="${margin.left}" y2="${py.toFixed(2)}" stroke="${palette.axis}" stroke-width="1.4"/>`);
      parts.push(`<text x="${margin.left - 10}" y="${(py + 4.5).toFixed(2)}" text-anchor="end" font-size="13" fill="#1e293b">${val}</text>`);
    }
    parts.push(`<line x1="${margin.left - 6}" y1="${yMid.toFixed(2)}" x2="${margin.left}" y2="${yMid.toFixed(2)}" stroke="${palette.axis}" stroke-width="1.4"/>`);
    parts.push(`<text x="${margin.left - 10}" y="${(yMid + 4.5).toFixed(2)}" text-anchor="end" font-size="13" fill="#1e293b">0</text>`);
    for (const frac of [0.5, 1.0]) {
      const val = Number((yMaxB * frac).toFixed(1));
      const py = yMid + frac * halfH;
      parts.push(`<line x1="${margin.left}" y1="${py.toFixed(2)}" x2="${margin.left + plotW}" y2="${py.toFixed(2)}" stroke="#f1f5f9" stroke-width="1"/>`);
      parts.push(`<line x1="${margin.left - 6}" y1="${py.toFixed(2)}" x2="${margin.left}" y2="${py.toFixed(2)}" stroke="${palette.axis}" stroke-width="1.4"/>`);
      parts.push(`<text x="${margin.left - 10}" y="${(py + 4.5).toFixed(2)}" text-anchor="end" font-size="13" fill="#1e293b">${val}</text>`);
    }

    parts.push(`<line x1="${margin.left}" y1="${yMid.toFixed(2)}" x2="${margin.left + plotW}" y2="${yMid.toFixed(2)}" stroke="${palette.axis}" stroke-width="1.5"/>`);

    // 页眉三行独立排版：截断超长命名 + 评分独立一行，确保永不重叠
    const nameA = truncateText(specA.title, 46);
    const nameB = truncateText(specB.title, 46);
    const pepA = specA.pepmass ? ` (m/z ${formatMz(specA.pepmass, specA.mzDecimals)})` : "";
    const pepB = specB.pepmass ? ` (m/z ${formatMz(specB.pepmass, specB.mzDecimals)})` : "";
    const fA = specA.formula ? `  ·  ${formatFormulaSvgTspans(specA.formula, 16, 11.5)}` : "";
    const fB = specB.formula ? `  ·  ${formatFormulaSvgTspans(specB.formula, 16, 11.5)}` : "";

    parts.push(`<rect x="${margin.left}" y="11" width="12" height="12" fill="${palette.aMatch}"/>`);
    parts.push(`<text x="${margin.left + 18}" y="22" font-size="14" font-weight="600" fill="#0f172a">Top (A): ${escapeXml(nameA + pepA)}${fA}</text>`);

    parts.push(`<rect x="${margin.left}" y="33" width="12" height="12" fill="${palette.bMatch}"/>`);
    parts.push(`<text x="${margin.left + 18}" y="44" font-size="14" font-weight="600" fill="#0f172a">Bottom (B): ${escapeXml(nameB + pepB)}${fB}</text>`);

    if (analysis) {
      parts.push(`<text x="${margin.left}" y="65" font-size="13" font-weight="700" fill="#334155">Cosine: ${analysis.fwdCos.toFixed(4)}   |   ModCos: ${analysis.modCos.toFixed(4)}   |   RevCos(A): ${analysis.revCosA.toFixed(4)}   |   Entropy: ${analysis.entropySim.toFixed(4)}   |   Matched: ${analysis.directCount}</text>`);
    }

    parts.push(`<defs><clipPath id="plot-clip"><rect x="${margin.left}" y="${margin.top}" width="${plotW}" height="${plotH}"/></clipPath></defs>`);
    parts.push(`<g clip-path="url(#plot-clip)">`);

    // 母离子虚线引导与三角标记（放在峰杆下方层级，保证清晰且实时刷新）
    if (showPrec) {
      if (specA.pepmass && specA.pepmass >= xMin && specA.pepmass <= xMax) {
        const px = xScale(specA.pepmass);
        parts.push(`<line x1="${px.toFixed(2)}" y1="${margin.top}" x2="${px.toFixed(2)}" y2="${yMid.toFixed(2)}" stroke="${palette.aMatch}" stroke-width="1" stroke-dasharray="3,3" opacity="0.35"/>`);
        parts.push(`<polygon points="${px - 6},${margin.top + 1} ${px + 6},${margin.top + 1} ${px},${margin.top + 10}" fill="${palette.aMatch}"/>`);
      }
      if (specB.pepmass && specB.pepmass >= xMin && specB.pepmass <= xMax) {
        const px = xScale(specB.pepmass);
        parts.push(`<line x1="${px.toFixed(2)}" y1="${yMid.toFixed(2)}" x2="${px.toFixed(2)}" y2="${margin.top + plotH}" stroke="${palette.bMatch}" stroke-width="1" stroke-dasharray="3,3" opacity="0.35"/>`);
        parts.push(`<polygon points="${px - 6},${margin.top + plotH - 1} ${px + 6},${margin.top + plotH - 1} ${px},${margin.top + plotH - 10}" fill="${palette.bMatch}"/>`);
      }
    }

    pa.forEach((p, idx) => {
      if (p.mz < xMin || p.mz > xMax) return;
      const px = xScale(p.mz);
      const py = yMid - Math.min(1, p.rel / yMaxA) * halfH;
      const isDirect = analysis && analysis.matchedDirectA.has(idx);
      const isMod = analysis && !isDirect && analysis.matchedModA.has(idx);
      const col = isDirect ? palette.aMatch : isMod ? palette.aMod : palette.a;
      const mState = isDirect ? "direct" : isMod ? "mod" : "none";
      parts.push(`<line class="peak-stem" x1="${px.toFixed(2)}" y1="${yMid.toFixed(2)}" x2="${px.toFixed(2)}" y2="${py.toFixed(2)}" stroke="${col}" stroke-width="${isDirect || isMod ? 2.2 : 1.7}"/>`);
      parts.push(`<line class="peak-hit" data-side="A" data-idx="${idx}" data-uid="${p.uid}" data-mstate="${mState}" x1="${px.toFixed(2)}" y1="${yMid.toFixed(2)}" x2="${px.toFixed(2)}" y2="${py.toFixed(2)}" stroke="transparent" stroke-width="9"/>`);
    });

    pb.forEach((p, idx) => {
      if (p.mz < xMin || p.mz > xMax) return;
      const px = xScale(p.mz);
      const py = yMid + Math.min(1, p.rel / yMaxB) * halfH;
      const isDirect = analysis && analysis.matchedDirectB.has(idx);
      const isMod = analysis && !isDirect && analysis.matchedModB.has(idx);
      const col = isDirect ? palette.bMatch : isMod ? palette.bMod : palette.b;
      const mState = isDirect ? "direct" : isMod ? "mod" : "none";
      parts.push(`<line class="peak-stem" x1="${px.toFixed(2)}" y1="${yMid.toFixed(2)}" x2="${px.toFixed(2)}" y2="${py.toFixed(2)}" stroke="${col}" stroke-width="${isDirect || isMod ? 2.2 : 1.7}"/>`);
      parts.push(`<line class="peak-hit" data-side="B" data-idx="${idx}" data-uid="${p.uid}" data-mstate="${mState}" x1="${px.toFixed(2)}" y1="${yMid.toFixed(2)}" x2="${px.toFixed(2)}" y2="${py.toFixed(2)}" stroke="transparent" stroke-width="9"/>`);
    });

    const { findFragmentFormulas } = window.MSSpec;
    const labelsA = computeLabelPlacements(pa, specA.mzDecimals, xScale, yMid, -1, halfH, yMaxA, topN, xMin, xMax, margin.left, W - margin.right);
    for (const lb of labelsA) {
      let extraF = "";
      if (showPeakFormula && findFragmentFormulas) {
        const hits = findFragmentFormulas(lb.mz, { parentFormula: specA.formula, ionMode: specA.ionMode, tolDa: formulaTol || 0.01, maxHits: 1 });
        if (hits.length) extraF = ` ${formatFormulaSvgTspans(hits[0].formula, 10.5, 8)}`;
      }
      parts.push(`<text x="${lb.x.toFixed(1)}" y="${lb.y.toFixed(1)}" text-anchor="middle" font-size="11.5" font-weight="500" fill="#0f172a" paint-order="stroke" stroke="#ffffff" stroke-width="3.8" stroke-linejoin="round">${lb.text}${extraF}</text>`);
    }
    const labelsB = computeLabelPlacements(pb, specB.mzDecimals, xScale, yMid, +1, halfH, yMaxB, topN, xMin, xMax, margin.left, W - margin.right);
    for (const lb of labelsB) {
      let extraF = "";
      if (showPeakFormula && findFragmentFormulas) {
        const hits = findFragmentFormulas(lb.mz, { parentFormula: specB.formula, ionMode: specB.ionMode, tolDa: formulaTol || 0.01, maxHits: 1 });
        if (hits.length) extraF = ` ${formatFormulaSvgTspans(hits[0].formula, 10.5, 8)}`;
      }
      parts.push(`<text x="${lb.x.toFixed(1)}" y="${lb.y.toFixed(1)}" text-anchor="middle" font-size="11.5" font-weight="500" fill="#0f172a" paint-order="stroke" stroke="#ffffff" stroke-width="3.8" stroke-linejoin="round">${lb.text}${extraF}</text>`);
    }
    parts.push(`</g>`);
  } else {
    const sideLabel = hasA ? "A" : "B";
    const yBottom = margin.top + plotH;
    const usableH = plotH - 34;
    const yMaxS = yMaxA;

    for (const frac of [0, 0.25, 0.5, 0.75, 1.0]) {
      const val = Number((yMaxS * frac).toFixed(1));
      const py = yBottom - frac * usableH;
      if (frac > 0) {
        parts.push(`<line x1="${margin.left}" y1="${py.toFixed(2)}" x2="${margin.left + plotW}" y2="${py.toFixed(2)}" stroke="#f1f5f9" stroke-width="1"/>`);
      }
      parts.push(`<line x1="${margin.left - 6}" y1="${py.toFixed(2)}" x2="${margin.left}" y2="${py.toFixed(2)}" stroke="${palette.axis}" stroke-width="1.4"/>`);
      parts.push(`<text x="${margin.left - 10}" y="${(py + 4.5).toFixed(2)}" text-anchor="end" font-size="13" fill="#1e293b">${val}</text>`);
    }

    const nameS = truncateText(singleSpec.title, 48);
    const pepS = singleSpec.pepmass ? `  |  Precursor m/z ${formatMz(singleSpec.pepmass, singleSpec.mzDecimals)}` : "";
    const fSingle = singleSpec.formula ? `  |  ${formatFormulaSvgTspans(singleSpec.formula, 17, 12)}` : "";
    parts.push(`<text x="${margin.left}" y="26" font-size="14.5" font-weight="700" fill="#0f172a">${escapeXml(nameS + pepS)}${fSingle}</text>`);
    parts.push(`<text x="${margin.left}" y="46" font-size="12.5" font-weight="600" fill="#475569">${singleSpec.format} · ${singlePeaks.length} peaks · Precision: ${singleSpec.mzDecimals} decimals</text>`);

    parts.push(`<defs><clipPath id="plot-clip"><rect x="${margin.left}" y="${margin.top}" width="${plotW}" height="${plotH}"/></clipPath></defs>`);
    parts.push(`<g clip-path="url(#plot-clip)">`);

    const stemCol = hasA ? palette.aMatch : palette.bMatch;
    if (showPrec && singleSpec.pepmass && singleSpec.pepmass >= xMin && singleSpec.pepmass <= xMax) {
      const px = xScale(singleSpec.pepmass);
      parts.push(`<line x1="${px.toFixed(2)}" y1="${margin.top}" x2="${px.toFixed(2)}" y2="${yBottom.toFixed(2)}" stroke="${stemCol}" stroke-width="1" stroke-dasharray="3,3" opacity="0.35"/>`);
      parts.push(`<polygon points="${px - 6},${margin.top + 1} ${px + 6},${margin.top + 1} ${px},${margin.top + 10}" fill="${stemCol}"/>`);
    }

    singlePeaks.forEach((p, idx) => {
      if (p.mz < xMin || p.mz > xMax) return;
      const px = xScale(p.mz);
      const py = yBottom - Math.min(1, p.rel / yMaxS) * usableH;
      parts.push(`<line class="peak-stem" x1="${px.toFixed(2)}" y1="${yBottom.toFixed(2)}" x2="${px.toFixed(2)}" y2="${py.toFixed(2)}" stroke="${stemCol}" stroke-width="1.9"/>`);
      parts.push(`<line class="peak-hit" data-side="${sideLabel}" data-idx="${idx}" data-uid="${p.uid}" data-mstate="none" x1="${px.toFixed(2)}" y1="${yBottom.toFixed(2)}" x2="${px.toFixed(2)}" y2="${py.toFixed(2)}" stroke="transparent" stroke-width="9"/>`);
    });

    const { findFragmentFormulas } = window.MSSpec;
    const labels = computeLabelPlacements(singlePeaks, singleSpec.mzDecimals, xScale, yBottom, -1, usableH, yMaxS, topN, xMin, xMax, margin.left, W - margin.right);
    for (const lb of labels) {
      let extraF = "";
      if (showPeakFormula && findFragmentFormulas) {
        const hits = findFragmentFormulas(lb.mz, { parentFormula: singleSpec.formula, ionMode: singleSpec.ionMode, tolDa: formulaTol || 0.01, maxHits: 1 });
        if (hits.length) extraF = ` ${formatFormulaSvgTspans(hits[0].formula, 10.5, 8)}`;
      }
      parts.push(`<text x="${lb.x.toFixed(1)}" y="${lb.y.toFixed(1)}" text-anchor="middle" font-size="11.5" font-weight="500" fill="#0f172a" paint-order="stroke" stroke="#ffffff" stroke-width="3.8" stroke-linejoin="round">${lb.text}${extraF}</text>`);
    }
    parts.push(`</g>`);
  }

  // 峰间测距标尺叠加层（支持同谱或跨 A/B 两谱测量 Δm/z）
  if (state.measureP1) {
    const p1 = state.measureP1;
    const p2 = state.measureP2;
    const getPeakXY = pk => {
      if (!pk) return null;
      const px = xScale(pk.mz);
      if (isMirror) {
        const yMid = margin.top + plotH / 2;
        const halfH = plotH / 2 - 32;
        const yMaxSide = pk.side === "A" ? yMaxA : yMaxB;
        const dir = pk.side === "A" ? -1 : 1;
        return { x: px, y: yMid + dir * Math.min(1, pk.rel / yMaxSide) * halfH };
      } else {
        const yBottom = margin.top + plotH;
        const usableH = plotH - 34;
        return { x: px, y: yBottom - Math.min(1, pk.rel / yMaxA) * usableH };
      }
    };

    const pt1 = getPeakXY(p1);
    const pt2 = getPeakXY(p2);
    parts.push(`<g clip-path="url(#plot-clip)">`);
    if (pt1) {
      parts.push(`<circle cx="${pt1.x.toFixed(2)}" cy="${pt1.y.toFixed(2)}" r="4.5" fill="#7c3aed" stroke="#ffffff" stroke-width="1.5"/>`);
      if (!pt2) {
        parts.push(`<text x="${pt1.x.toFixed(1)}" y="${(pt1.y - 10).toFixed(1)}" text-anchor="middle" font-size="11.5" font-weight="700" fill="#7c3aed" paint-order="stroke" stroke="#ffffff" stroke-width="3.5">P1: ${formatMz(p1.mz, p1.decimals)}</text>`);
      }
    }
    if (pt1 && pt2) {
      const midX = (pt1.x + pt2.x) / 2;
      const rulerY = isMirror
        ? (p1.side === "A" && p2.side === "A"
            ? Math.max(margin.top + 18, Math.min(pt1.y, pt2.y) - 18)
            : p1.side === "B" && p2.side === "B"
              ? Math.min(margin.top + plotH - 16, Math.max(pt1.y, pt2.y) + 20)
              : margin.top + plotH / 2 - 22)
        : Math.max(margin.top + 18, Math.min(pt1.y, pt2.y) - 18);

      parts.push(`<circle cx="${pt2.x.toFixed(2)}" cy="${pt2.y.toFixed(2)}" r="4.5" fill="#7c3aed" stroke="#ffffff" stroke-width="1.5"/>`);
      // 竖向引线连接峰顶与标尺横线
      parts.push(`<line x1="${pt1.x.toFixed(2)}" y1="${pt1.y.toFixed(2)}" x2="${pt1.x.toFixed(2)}" y2="${rulerY.toFixed(2)}" stroke="#7c3aed" stroke-width="1.2" stroke-dasharray="3,2"/>`);
      parts.push(`<line x1="${pt2.x.toFixed(2)}" y1="${pt2.y.toFixed(2)}" x2="${pt2.x.toFixed(2)}" y2="${rulerY.toFixed(2)}" stroke="#7c3aed" stroke-width="1.2" stroke-dasharray="3,2"/>`);
      // 主测距横线与端点竖杠
      parts.push(`<line x1="${pt1.x.toFixed(2)}" y1="${rulerY.toFixed(2)}" x2="${pt2.x.toFixed(2)}" y2="${rulerY.toFixed(2)}" stroke="#7c3aed" stroke-width="2"/>`);
      parts.push(`<line x1="${pt1.x.toFixed(2)}" y1="${(rulerY - 5).toFixed(2)}" x2="${pt1.x.toFixed(2)}" y2="${(rulerY + 5).toFixed(2)}" stroke="#7c3aed" stroke-width="2"/>`);
      parts.push(`<line x1="${pt2.x.toFixed(2)}" y1="${(rulerY - 5).toFixed(2)}" x2="${pt2.x.toFixed(2)}" y2="${(rulerY + 5).toFixed(2)}" stroke="#7c3aed" stroke-width="2"/>`);

      const dmz = Math.abs(p2.mz - p1.mz);
      const dec = Math.max(p1.decimals || 4, p2.decimals || 4);
      const labelTxt = `Δm/z = ${dmz.toFixed(dec)} Da`;
      const clampedMidX = Math.max(margin.left + 70, Math.min(W - margin.right - 70, midX));
      parts.push(`<text x="${clampedMidX.toFixed(1)}" y="${(rulerY - 7).toFixed(1)}" text-anchor="middle" font-size="12" font-weight="700" fill="#5b21b6" paint-order="stroke" stroke="#ffffff" stroke-width="4" stroke-linejoin="round">${labelTxt}</text>`);
    }
    parts.push(`</g>`);
  }

  parts.push(`<rect id="zoom-rect" x="0" y="${margin.top}" width="0" height="${plotH}" fill="rgba(29, 78, 216, 0.12)" stroke="#1d4ed8" stroke-dasharray="4,3" display="none"/>`);
  parts.push(`<rect id="delete-rect" x="0" y="${margin.top}" width="0" height="${plotH}" fill="rgba(220, 38, 38, 0.14)" stroke="#dc2626" stroke-width="1.5" stroke-dasharray="4,2" display="none"/>`);
  svgEl.innerHTML = parts.join("\n");

  return { isMirror, analysis, yMaxA, yMaxB };
};
