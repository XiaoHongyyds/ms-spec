/* ============================================================================
 * SVG 质谱图渲染引擎：单谱 / 镜像、自适应纵坐标、智能标签防重叠与 Times New Roman 分子式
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

window.MSSpec.computeLabelPlacements = function (peaks, xScale, yZero, yDir, plotH, yMax, topN, minX, maxX, plotLeft, plotRight) {
  if (topN <= 0) return [];
  const visiblePeaks = peaks.filter(p => p.mz >= minX && p.mz <= maxX);
  const minShowRel = yMax * 0.02;
  const inView = visiblePeaks
    .filter(p => p.rel >= minShowRel)
    .sort((a, b) => b.rel - a.rel)
    .slice(0, topN);

  const placed = [];
  const labelW = 46;
  const labelH = 14;
  const stems = visiblePeaks.map(p => ({
    x: xScale(p.mz),
    tipY: yZero + yDir * Math.min(1, p.rel / yMax) * plotH
  }));

  const clampX = x => Math.max(plotLeft + 25, Math.min(plotRight - 25, x));

  for (const p of inView) {
    const cx = xScale(p.mz);
    const tipY = yZero + yDir * Math.min(1, p.rel / yMax) * plotH;
    const ly = yDir < 0 ? tipY - 6 : tipY + 13;

    const offsets = [0, -18, 18, -32, 32];
    let chosenX = null;

    for (const dx of offsets) {
      const candX = clampX(cx + dx);
      const overlapsLabel = placed.some(
        q => Math.abs(q.x - candX) < labelW && Math.abs(q.y - ly) < labelH
      );
      if (overlapsLabel) continue;

      const hitsOtherStem = stems.some(st => {
        if (Math.abs(st.x - cx) < 0.5) return false;
        const nearHoriz = Math.abs(st.x - candX) < 23;
        const stemCrossesY = yDir < 0 ? st.tipY <= ly + 2 : st.tipY >= ly - 10;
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
      placed.push({ x: chosenX, y: ly, text: p.mz.toFixed(4), mz: p.mz, rel: p.rel });
    }
  }
  return placed;
};

window.MSSpec.renderSvgPlot = function (svgEl, specA, specB, options, state) {
  const {
    DEFAULT_SETTINGS,
    PRESET_THEMES,
    escapeXml,
    formatFormulaSvgTspans,
    analyzeSpectraPair,
    niceTicks,
    niceYMax,
    computeLabelPlacements
  } = window.MSSpec;

  const isMirror = !!(specA && specB);
  const singleSpec = specA || specB;
  const W = DEFAULT_SETTINGS.svgWidth;

  if (!singleSpec) {
    svgEl.setAttribute("viewBox", `0 0 ${W} 260`);
    svgEl.setAttribute("width", String(W));
    svgEl.setAttribute("height", "260");
    svgEl.innerHTML = `
      <rect x="0" y="0" width="${W}" height="260" fill="#ffffff"/>
      <text x="${W / 2}" y="130" text-anchor="middle" fill="#94a3b8" font-size="14.5">
        请在上方输入质谱（MGF / MSP）并在右侧目录选择 1 张（单谱）或 2 张（上下对照）
      </text>`;
    return { isMirror: false, analysis: null, yMaxA: 100, yMaxB: 100 };
  }

  const { tol, topN, theme, showPrec, autoY, manualMin, manualMax } = options;
  const analysis = isMirror ? analyzeSpectraPair(specA, specB, tol) : null;

  const allMzs = [];
  if (specA) {
    specA.peaks.forEach(p => allMzs.push(p.mz));
    if (specA.pepmass) allMzs.push(specA.pepmass);
  }
  if (specB) {
    specB.peaks.forEach(p => allMzs.push(p.mz));
    if (specB.pepmass) allMzs.push(specB.pepmass);
  }
  const dataMin = Math.min(...allMzs);
  const dataMax = Math.max(...allMzs);
  const pad = Math.max(15, (dataMax - dataMin) * 0.06);

  let xMin = state.zoomRange ? state.zoomRange[0] : (Number.isFinite(manualMin) ? manualMin : Math.max(0, Math.floor((dataMin - pad) / 10) * 10));
  let xMax = state.zoomRange ? state.zoomRange[1] : (Number.isFinite(manualMax) ? manualMax : Math.ceil((dataMax + pad) / 10) * 10);
  if (xMax <= xMin) { xMin = 0; xMax = dataMax + 20; }

  const visPeaksA = specA ? specA.peaks.filter(p => p.mz >= xMin && p.mz <= xMax) : [];
  const visPeaksB = specB ? specB.peaks.filter(p => p.mz >= xMin && p.mz <= xMax) : [];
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

  const margin = { left: 74, right: 34, top: isMirror ? 58 : 48, bottom: 54 };
  const plotW = W - margin.left - margin.right;
  const plotH = H - margin.top - margin.bottom;

  const xScale = mz => margin.left + ((mz - xMin) / (xMax - xMin)) * plotW;
  state.renderedBounds = { left: margin.left, right: W - margin.right, top: margin.top, bottom: H - margin.bottom, xMin, xMax };

  const palette = theme === "custom"
    ? {
        a: state.customColors.a, aMatch: state.customColors.a, aMod: state.customColors.mod,
        b: state.customColors.b, bMatch: state.customColors.b, bMod: state.customColors.mod,
        axis: "#0f172a"
      }
    : (PRESET_THEMES[theme] || PRESET_THEMES.classic);

  const parts = [];
  parts.push(`<rect x="0" y="0" width="${W}" height="${H}" fill="#ffffff"/>`);
  parts.push(`<rect x="${margin.left}" y="${margin.top}" width="${plotW}" height="${plotH}" fill="#ffffff" stroke="${palette.axis}" stroke-width="1.4"/>`);

  const xTicks = niceTicks(xMin, xMax, 8);
  for (const xt of xTicks) {
    const px = xScale(xt);
    parts.push(`<line x1="${px.toFixed(2)}" y1="${margin.top}" x2="${px.toFixed(2)}" y2="${margin.top + plotH}" stroke="#f1f5f9" stroke-width="1"/>`);
    parts.push(`<line x1="${px.toFixed(2)}" y1="${margin.top + plotH}" x2="${px.toFixed(2)}" y2="${margin.top + plotH + 5}" stroke="${palette.axis}" stroke-width="1.3"/>`);
    parts.push(`<text x="${px.toFixed(2)}" y="${margin.top + plotH + 20}" text-anchor="middle" font-size="11.5" fill="#1e293b">${xt}</text>`);
  }

  parts.push(`<text x="${(margin.left + plotW / 2).toFixed(1)}" y="${H - 12}" text-anchor="middle" font-size="13" font-weight="700" font-style="italic" fill="#0f172a">m/z</text>`);
  parts.push(`<text x="20" y="${(margin.top + plotH / 2).toFixed(1)}" text-anchor="middle" font-size="13" font-weight="700" fill="#0f172a" transform="rotate(-90 20 ${(margin.top + plotH / 2).toFixed(1)})">Relative Intensity (%)</text>`);

  if (isMirror) {
    const yMid = margin.top + plotH / 2;
    const halfH = plotH / 2 - 30;

    for (const frac of [1.0, 0.5]) {
      const val = Number((yMaxA * frac).toFixed(1));
      const py = yMid - frac * halfH;
      parts.push(`<line x1="${margin.left}" y1="${py.toFixed(2)}" x2="${margin.left + plotW}" y2="${py.toFixed(2)}" stroke="#f1f5f9" stroke-width="1"/>`);
      parts.push(`<line x1="${margin.left - 5}" y1="${py.toFixed(2)}" x2="${margin.left}" y2="${py.toFixed(2)}" stroke="${palette.axis}" stroke-width="1.3"/>`);
      parts.push(`<text x="${margin.left - 9}" y="${(py + 4).toFixed(2)}" text-anchor="end" font-size="11.5" fill="#1e293b">${val}</text>`);
    }
    parts.push(`<line x1="${margin.left - 5}" y1="${yMid.toFixed(2)}" x2="${margin.left}" y2="${yMid.toFixed(2)}" stroke="${palette.axis}" stroke-width="1.3"/>`);
    parts.push(`<text x="${margin.left - 9}" y="${(yMid + 4).toFixed(2)}" text-anchor="end" font-size="11.5" fill="#1e293b">0</text>`);
    for (const frac of [0.5, 1.0]) {
      const val = Number((yMaxB * frac).toFixed(1));
      const py = yMid + frac * halfH;
      parts.push(`<line x1="${margin.left}" y1="${py.toFixed(2)}" x2="${margin.left + plotW}" y2="${py.toFixed(2)}" stroke="#f1f5f9" stroke-width="1"/>`);
      parts.push(`<line x1="${margin.left - 5}" y1="${py.toFixed(2)}" x2="${margin.left}" y2="${py.toFixed(2)}" stroke="${palette.axis}" stroke-width="1.3"/>`);
      parts.push(`<text x="${margin.left - 9}" y="${(py + 4).toFixed(2)}" text-anchor="end" font-size="11.5" fill="#1e293b">${val}</text>`);
    }

    parts.push(`<line x1="${margin.left}" y1="${yMid.toFixed(2)}" x2="${margin.left + plotW}" y2="${yMid.toFixed(2)}" stroke="${palette.axis}" stroke-width="1.4"/>`);

    const titleA = `${specA.title}${specA.pepmass ? ` (m/z ${specA.pepmass.toFixed(4)})` : ""}`;
    const titleB = `${specB.title}${specB.pepmass ? ` (m/z ${specB.pepmass.toFixed(4)})` : ""}`;
    const fA = specA.formula ? `  ·  Formula: ${formatFormulaSvgTspans(specA.formula, 14.5, 10.5)}` : "";
    const fB = specB.formula ? `  ·  Formula: ${formatFormulaSvgTspans(specB.formula, 14.5, 10.5)}` : "";
    parts.push(`<rect x="${margin.left}" y="11" width="11" height="11" fill="${palette.aMatch}"/>`);
    parts.push(`<text x="${margin.left + 16}" y="21" font-size="12.5" font-weight="600" fill="#0f172a">Top (A): ${escapeXml(titleA)}${fA}</text>`);
    parts.push(`<rect x="${margin.left}" y="31" width="11" height="11" fill="${palette.bMatch}"/>`);
    parts.push(`<text x="${margin.left + 16}" y="41" font-size="12.5" font-weight="600" fill="#0f172a">Bottom (B): ${escapeXml(titleB)}${fB}</text>`);

    if (analysis) {
      parts.push(`<text x="${W - margin.right}" y="21" text-anchor="end" font-size="11.5" font-weight="700" fill="#334155">Cos: ${analysis.fwdCos.toFixed(3)}  |  ModCos: ${analysis.modCos.toFixed(3)}  |  RevCos(A): ${analysis.revCosA.toFixed(3)}</text>`);
    }

    parts.push(`<defs><clipPath id="plot-clip"><rect x="${margin.left}" y="${margin.top}" width="${plotW}" height="${plotH}"/></clipPath></defs>`);
    parts.push(`<g clip-path="url(#plot-clip)">`);

    specA.peaks.forEach((p, idx) => {
      if (p.mz < xMin || p.mz > xMax) return;
      const px = xScale(p.mz);
      const py = yMid - Math.min(1, p.rel / yMaxA) * halfH;
      const isDirect = analysis && analysis.matchedDirectA.has(idx);
      const isMod = analysis && !isDirect && analysis.matchedModA.has(idx);
      const col = isDirect ? palette.aMatch : isMod ? palette.aMod : palette.a;
      const mState = isDirect ? "direct" : isMod ? "mod" : "none";
      parts.push(`<line class="peak-stem" x1="${px.toFixed(2)}" y1="${yMid.toFixed(2)}" x2="${px.toFixed(2)}" y2="${py.toFixed(2)}" stroke="${col}" stroke-width="${isDirect || isMod ? 2.0 : 1.5}"/>`);
      parts.push(`<line class="peak-hit" data-side="A" data-idx="${idx}" data-mstate="${mState}" x1="${px.toFixed(2)}" y1="${yMid.toFixed(2)}" x2="${px.toFixed(2)}" y2="${py.toFixed(2)}" stroke="transparent" stroke-width="8"/>`);
    });

    specB.peaks.forEach((p, idx) => {
      if (p.mz < xMin || p.mz > xMax) return;
      const px = xScale(p.mz);
      const py = yMid + Math.min(1, p.rel / yMaxB) * halfH;
      const isDirect = analysis && analysis.matchedDirectB.has(idx);
      const isMod = analysis && !isDirect && analysis.matchedModB.has(idx);
      const col = isDirect ? palette.bMatch : isMod ? palette.bMod : palette.b;
      const mState = isDirect ? "direct" : isMod ? "mod" : "none";
      parts.push(`<line class="peak-stem" x1="${px.toFixed(2)}" y1="${yMid.toFixed(2)}" x2="${px.toFixed(2)}" y2="${py.toFixed(2)}" stroke="${col}" stroke-width="${isDirect || isMod ? 2.0 : 1.5}"/>`);
      parts.push(`<line class="peak-hit" data-side="B" data-idx="${idx}" data-mstate="${mState}" x1="${px.toFixed(2)}" y1="${yMid.toFixed(2)}" x2="${px.toFixed(2)}" y2="${py.toFixed(2)}" stroke="transparent" stroke-width="8"/>`);
    });

    if (showPrec) {
      if (specA.pepmass && specA.pepmass >= xMin && specA.pepmass <= xMax) {
        const px = xScale(specA.pepmass);
        parts.push(`<polygon points="${px - 5},${margin.top + 1} ${px + 5},${margin.top + 1} ${px},${margin.top + 8}" fill="${palette.aMatch}"/>`);
      }
      if (specB.pepmass && specB.pepmass >= xMin && specB.pepmass <= xMax) {
        const px = xScale(specB.pepmass);
        parts.push(`<polygon points="${px - 5},${margin.top + plotH - 1} ${px + 5},${margin.top + plotH - 1} ${px},${margin.top + plotH - 8}" fill="${palette.bMatch}"/>`);
      }
    }

    const labelsA = computeLabelPlacements(specA.peaks, xScale, yMid, -1, halfH, yMaxA, topN, xMin, xMax, margin.left, W - margin.right);
    for (const lb of labelsA) {
      parts.push(`<text x="${lb.x.toFixed(1)}" y="${lb.y.toFixed(1)}" text-anchor="middle" font-size="10.5" fill="#0f172a" paint-order="stroke" stroke="#ffffff" stroke-width="3.5" stroke-linejoin="round">${lb.text}</text>`);
    }
    const labelsB = computeLabelPlacements(specB.peaks, xScale, yMid, +1, halfH, yMaxB, topN, xMin, xMax, margin.left, W - margin.right);
    for (const lb of labelsB) {
      parts.push(`<text x="${lb.x.toFixed(1)}" y="${lb.y.toFixed(1)}" text-anchor="middle" font-size="10.5" fill="#0f172a" paint-order="stroke" stroke="#ffffff" stroke-width="3.5" stroke-linejoin="round">${lb.text}</text>`);
    }
    parts.push(`</g>`);
  } else {
    const sideLabel = specA ? "A" : "B";
    const yBottom = margin.top + plotH;
    const usableH = plotH - 32;
    const yMaxS = yMaxA;

    for (const frac of [0, 0.25, 0.5, 0.75, 1.0]) {
      const val = Number((yMaxS * frac).toFixed(1));
      const py = yBottom - frac * usableH;
      if (frac > 0) {
        parts.push(`<line x1="${margin.left}" y1="${py.toFixed(2)}" x2="${margin.left + plotW}" y2="${py.toFixed(2)}" stroke="#f1f5f9" stroke-width="1"/>`);
      }
      parts.push(`<line x1="${margin.left - 5}" y1="${py.toFixed(2)}" x2="${margin.left}" y2="${py.toFixed(2)}" stroke="${palette.axis}" stroke-width="1.3"/>`);
      parts.push(`<text x="${margin.left - 9}" y="${(py + 4).toFixed(2)}" text-anchor="end" font-size="11.5" fill="#1e293b">${val}</text>`);
    }

    const titleText = `${singleSpec.title}${singleSpec.pepmass ? `  |  Precursor m/z ${singleSpec.pepmass.toFixed(4)}` : ""}`;
    const fSingle = singleSpec.formula ? `  |  Formula: ${formatFormulaSvgTspans(singleSpec.formula, 16, 11.5)}` : "";
    parts.push(`<text x="${margin.left}" y="29" font-size="13" font-weight="600" fill="#0f172a">${escapeXml(titleText)}${fSingle}</text>`);
    parts.push(`<text x="${W - margin.right}" y="29" text-anchor="end" font-size="12" fill="#475569">${singleSpec.format} · ${singleSpec.peaks.length} peaks</text>`);

    parts.push(`<defs><clipPath id="plot-clip"><rect x="${margin.left}" y="${margin.top}" width="${plotW}" height="${plotH}"/></clipPath></defs>`);
    parts.push(`<g clip-path="url(#plot-clip)">`);

    const stemCol = specA ? palette.aMatch : palette.bMatch;
    singleSpec.peaks.forEach((p, idx) => {
      if (p.mz < xMin || p.mz > xMax) return;
      const px = xScale(p.mz);
      const py = yBottom - Math.min(1, p.rel / yMaxS) * usableH;
      parts.push(`<line class="peak-stem" x1="${px.toFixed(2)}" y1="${yBottom.toFixed(2)}" x2="${px.toFixed(2)}" y2="${py.toFixed(2)}" stroke="${stemCol}" stroke-width="1.7"/>`);
      parts.push(`<line class="peak-hit" data-side="${sideLabel}" data-idx="${idx}" data-mstate="none" x1="${px.toFixed(2)}" y1="${yBottom.toFixed(2)}" x2="${px.toFixed(2)}" y2="${py.toFixed(2)}" stroke="transparent" stroke-width="8"/>`);
    });

    if (showPrec && singleSpec.pepmass && singleSpec.pepmass >= xMin && singleSpec.pepmass <= xMax) {
      const px = xScale(singleSpec.pepmass);
      parts.push(`<polygon points="${px - 5},${margin.top + 1} ${px + 5},${margin.top + 1} ${px},${margin.top + 8}" fill="${stemCol}"/>`);
    }

    const labels = computeLabelPlacements(singleSpec.peaks, xScale, yBottom, -1, usableH, yMaxS, topN, xMin, xMax, margin.left, W - margin.right);
    for (const lb of labels) {
      parts.push(`<text x="${lb.x.toFixed(1)}" y="${lb.y.toFixed(1)}" text-anchor="middle" font-size="10.5" fill="#0f172a" paint-order="stroke" stroke="#ffffff" stroke-width="3.5" stroke-linejoin="round">${lb.text}</text>`);
    }
    parts.push(`</g>`);
  }

  parts.push(`<rect id="zoom-rect" x="0" y="${margin.top}" width="0" height="${plotH}" fill="rgba(29, 78, 216, 0.12)" stroke="#1d4ed8" stroke-dasharray="4,3" display="none"/>`);
  svgEl.innerHTML = parts.join("\n");

  return { isMirror, analysis, yMaxA, yMaxB };
};
