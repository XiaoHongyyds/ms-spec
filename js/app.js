/* ============================================================================
 * 应用主控制器：全屏可拖拽三栏、区间/点按删峰、元素组成推算、计算细则与导出
 * ============================================================================ */
(function () {
  const {
    DEFAULT_SETTINGS,
    CUSTOM_SCORE_TEMPLATES,
    DEMO_SINGLE_MGF,
    DEMO_BATCH_TEXT,
    escapeXml,
    formatMz,
    wavelengthToHex,
    parseColorInput,
    formatFormulaHtml,
    findFragmentFormulas,
    parseMultiSpectra,
    getActivePeaks,
    evaluateCustomScore,
    renderSvgPlot,
    initDockingLayout
  } = window.MSSpec;

  const state = {
    catalog: [],
    selectedAId: null,
    selectedBId: null,
    activeTab: "overview",
    analysis: null,
    activePeaksA: [],
    activePeaksB: [],
    hiddenPeaks: {}, // { specId: Set<uid> }
    deleteMode: false,
    formulaTolDa: 0.01,
    zoomRange: null,
    dragStart: null, // { x, y }
    renderedBounds: null,
    customColors: { ...DEFAULT_SETTINGS.customColors },
    activeColorTarget: "a",
    customScoreResult: null,
    customLang: "python"
  };

  const svgEl = document.getElementById("spectrum-svg");
  const tooltipEl = document.getElementById("tooltip");

  function getSelectedA() {
    return state.catalog.find(s => s.id === state.selectedAId) || null;
  }
  function getSelectedB() {
    return state.catalog.find(s => s.id === state.selectedBId) || null;
  }
  function getHiddenSet(specId) {
    if (!specId) return new Set();
    if (!state.hiddenPeaks[specId]) state.hiddenPeaks[specId] = new Set();
    return state.hiddenPeaks[specId];
  }

  function showToast(msg) {
    const t = document.getElementById("toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => t.classList.remove("show"), 2600);
  }

  // ---------- 目录渲染 ----------
  function renderCatalog() {
    const listEl = document.getElementById("catalog-list");
    const query = document.getElementById("catalog-search").value.trim().toLowerCase();
    const filtered = state.catalog.filter(s => {
      if (!query) return true;
      return (
        s.title.toLowerCase().includes(query) ||
        s.formula.toLowerCase().includes(query) ||
        s.spectrumId.toLowerCase().includes(query) ||
        (s.pepmass && formatMz(s.pepmass, s.mzDecimals).includes(query))
      );
    });

    document.getElementById("catalog-count").textContent = `${filtered.length} / ${state.catalog.length} 张谱`;

    if (filtered.length === 0) {
      listEl.innerHTML = `<div class="catalog-empty">${state.catalog.length ? "没有匹配过滤条件的谱图" : "请在上方粘贴 MGF / MSP 质谱文本"}</div>`;
      return;
    }

    listEl.innerHTML = filtered
      .map(s => {
        const isA = s.id === state.selectedAId;
        const isB = s.id === state.selectedBId;
        const cls = isA && isB ? "active-ab" : isA ? "active-a" : isB ? "active-b" : "";
        const fmtCls = s.format === "MSP" ? "fmt-msp" : "fmt-mgf";
        const hiddenCnt = getHiddenSet(s.id).size;
        return `
          <div class="spec-item ${cls}">
            <div class="spec-info" onclick="MSSpecApp.quickSelect('${s.id}')">
              <div class="spec-name" title="${escapeXml(s.title)}">#${s.index} ${escapeXml(s.title)}</div>
              <div class="spec-sub">
                <span class="fmt-tag ${fmtCls}">${s.format}</span>
                <span>${s.pepmass ? `m/z ${formatMz(s.pepmass, s.mzDecimals)}` : "无母离子"}</span>
                <span>${s.peaks.length - hiddenCnt}/${s.peaks.length}p</span>
                ${s.formula ? `<span>${formatFormulaHtml(s.formula)}</span>` : ""}
              </div>
            </div>
            <div class="spec-actions">
              <button class="role-btn ${isA ? "on-a" : ""}" onclick="MSSpecApp.setRoleA('${s.id}')">A (上)</button>
              <button class="role-btn ${isB ? "on-b" : ""}" onclick="MSSpecApp.setRoleB('${s.id}')">B (下)</button>
            </div>
          </div>
        `;
      })
      .join("");
  }

  // ---------- 隐去峰控制条 ----------
  function renderHiddenBar(specA, specB) {
    const bar = document.getElementById("hidden-peaks-bar");
    const chips = [];
    for (const [label, spec] of [["A", specA], ["B", specB]]) {
      if (!spec) continue;
      const hset = getHiddenSet(spec.id);
      for (const uid of hset) {
        const pk = spec.peaks.find(p => p.uid === uid);
        if (pk) {
          chips.push(
            `<span class="hidden-chip" onclick="MSSpecApp.restorePeak('${spec.id}', ${uid})" title="点击恢复此峰">${label}: ${formatMz(pk.mz, spec.mzDecimals)} ×</span>`
          );
        }
      }
    }
    if (chips.length === 0) {
      bar.style.display = "none";
      bar.innerHTML = "";
    } else {
      bar.style.display = "flex";
      const shownChips = chips.slice(0, 12).join("");
      const moreTxt = chips.length > 12 ? `<span>…等共 ${chips.length} 峰</span>` : "";
      bar.innerHTML = `
        <strong>已隐去 ${chips.length} 根峰：</strong>
        ${shownChips}${moreTxt}
        <button class="btn btn-xs" onclick="MSSpecApp.restoreAllPeaks()">全部恢复</button>
      `;
    }
  }

  // ---------- 主渲染与计算调度 ----------
  async function runCustomScorerIfPossible(specA, specB, pa, pb, tol) {
    if (!specA || !specB || !pa.length || !pb.length) {
      state.customScoreResult = null;
      return;
    }
    const code = document.getElementById("custom-code-editor").value;
    const lang = document.getElementById("custom-lang-select").value;
    const useNative = document.getElementById("custom-use-native").checked;
    if (!code.trim()) {
      state.customScoreResult = null;
      return;
    }
    try {
      const res = await evaluateCustomScore(lang, code, pa, pb, specA.pepmass, specB.pepmass, tol, useNative);
      state.customScoreResult = { ok: true, score: res.score, engine: res.engine };
      const outEl = document.getElementById("custom-score-out");
      if (outEl) {
        outEl.textContent = `运行成功 [${res.engine}]\n自定义得分: ${res.score.toFixed(6)}`;
        outEl.style.color = "var(--accent-green)";
      }
    } catch (err) {
      state.customScoreResult = { ok: false, error: err.message };
      const outEl = document.getElementById("custom-score-out");
      if (outEl) {
        outEl.textContent = `运行出错: ${err.message}`;
        outEl.style.color = "var(--accent-red)";
      }
    }
  }

  function renderAll() {
    const specA = getSelectedA();
    const specB = getSelectedB();
    const pa = getActivePeaks(specA, specA ? getHiddenSet(specA.id) : null);
    const pb = getActivePeaks(specB, specB ? getHiddenSet(specB.id) : null);
    state.activePeaksA = pa;
    state.activePeaksB = pb;

    const options = {
      tol: parseFloat(document.getElementById("opt-tol").value) || DEFAULT_SETTINGS.toleranceDa,
      topN: parseInt(document.getElementById("opt-topn").value, 10) || 0,
      theme: document.getElementById("opt-theme").value,
      showPrec: document.getElementById("opt-prec").checked,
      autoY: document.getElementById("opt-autoy").checked,
      showPeakFormula: document.getElementById("opt-peak-formula").checked,
      formulaTol: state.formulaTolDa,
      manualMin: parseFloat(document.getElementById("opt-xmin").value),
      manualMax: parseFloat(document.getElementById("opt-xmax").value)
    };

    const { isMirror, analysis, yMaxA, yMaxB } = renderSvgPlot(svgEl, specA, specB, pa, pb, options, state);
    state.analysis = analysis;

    bindPeakEvents();
    renderHiddenBar(specA, specB);
    updateMetricsBar(isMirror, specA, specB, pa, pb, analysis, yMaxA, yMaxB);
    renderAnalysisPanel(specA, specB, analysis);
    renderFormulasTab(specA, specB, pa, pb);
  }

  function updateMetricsBar(isMirror, specA, specB, pa, pb, analysis, yMaxA, yMaxB) {
    const box = document.getElementById("metrics-pills");
    if (!specA && !specB) {
      box.innerHTML = "";
      return;
    }
    if (isMirror && analysis) {
      const yNote = yMaxA === 100 && yMaxB === 100 ? "100%" : `A:${yMaxA}% / B:${yMaxB}%`;
      box.innerHTML = `
        <span class="pill">模式：<strong>上下镜像对照</strong></span>
        <span class="pill">Cos：<strong>${analysis.fwdCos.toFixed(4)}</strong></span>
        <span class="pill">ModCos：<strong>${analysis.modCos.toFixed(4)}</strong></span>
        <span class="pill">RevCos(A)：<strong>${analysis.revCosA.toFixed(4)}</strong></span>
        <span class="pill">Y 轴：<strong>${yNote}</strong></span>
      `;
    } else {
      const s = specA || specB;
      const act = specA ? pa : pb;
      box.innerHTML = `
        <span class="pill">模式：<strong>单张谱图 (${s.format})</strong></span>
        <span class="pill">有效峰：<strong>${act.length}/${s.peaks.length}</strong></span>
        ${s.pepmass ? `<span class="pill">Precursor m/z：<strong>${formatMz(s.pepmass, s.mzDecimals)}</strong></span>` : ""}
        <span class="pill">小数位：<strong>${s.mzDecimals} 位</strong></span>
        <span class="pill">Y 轴：<strong>0–${yMaxA}%</strong></span>
      `;
    }
  }

  function renderMetaCard(spec, activePeaks, roleName, dotClass) {
    if (!spec) {
      return `<div class="meta-box" style="color:var(--muted); text-align:center; padding:18px;">未选择 ${roleName}</div>`;
    }
    return `
      <div class="meta-box">
        <div class="meta-box-title"><span class="dot ${dotClass}"></span>${roleName} · ${escapeXml(spec.title)}</div>
        <table class="meta-table">
          <tr><th>格式 / ID</th><td>${spec.format}${spec.spectrumId ? ` · ${escapeXml(spec.spectrumId)}` : ""}</td></tr>
          <tr><th>Precursor m/z</th><td>${spec.pepmass ? formatMz(spec.pepmass, spec.mzDecimals) : "—"} ${spec.adduct ? `(${escapeXml(spec.adduct)})` : ""} ${spec.charge ? `[${escapeXml(spec.charge)}]` : ""}</td></tr>
          <tr><th>分子式 / 极性</th><td>${spec.formula ? formatFormulaHtml(spec.formula) : "—"} ${spec.ionMode ? `· ${escapeXml(spec.ionMode)}` : ""}</td></tr>
          <tr><th>有效峰数</th><td>${activePeaks.length} / ${spec.peaks.length} peaks（小数自适应 ${spec.mzDecimals} 位）</td></tr>
          <tr><th>仪器 / 能量</th><td>${spec.instrument ? escapeXml(spec.instrument) : "—"} ${spec.ce ? `· ${escapeXml(spec.ce)}` : ""}</td></tr>
          ${spec.inchikey ? `<tr><th>InChIKey</th><td>${escapeXml(spec.inchikey)}</td></tr>` : ""}
        </table>
      </div>
    `;
  }

  function renderAnalysisPanel(specA, specB, analysis) {
    const ov = document.getElementById("analysis-body-overview");
    const pk = document.getElementById("analysis-body-peaks");

    if (!specA && !specB) {
      ov.innerHTML = `<div style="color:var(--muted); font-size:13.5px;">选择谱图后此处将展示评分结果、计算细则与基本信息。</div>`;
      pk.innerHTML = "";
      return;
    }

    let scoreCardsHtml = "";
    let breakdownHtml = "";

    if (analysis) {
      const dmzPpm = specA.pepmass && specB.pepmass && specB.pepmass > 0
        ? (((specA.pepmass - specB.pepmass) / specB.pepmass) * 1e6).toFixed(1)
        : null;
      const customCard = state.customScoreResult && state.customScoreResult.ok
        ? `<div class="score-card custom-card">
             <div class="score-label">Custom Score</div>
             <div class="score-val">${state.customScoreResult.score.toFixed(4)}</div>
             <div class="score-sub">${escapeXml(state.customScoreResult.engine)}</div>
           </div>`
        : "";

      scoreCardsHtml = `
        <div class="scores-grid">
          <div class="score-card">
            <div class="score-label">Cosine Similarity</div>
            <div class="score-val">${analysis.fwdCos.toFixed(4)}</div>
            <div class="score-sub">直接匹配 ${analysis.directCount} 峰</div>
          </div>
          <div class="score-card">
            <div class="score-label">Modified Cosine</div>
            <div class="score-val">${analysis.modCos.toFixed(4)}</div>
            <div class="score-sub">含前体偏移 ${analysis.modOnlyCount} 峰</div>
          </div>
          <div class="score-card">
            <div class="score-label">Reverse Cosine (A / B)</div>
            <div class="score-val">${analysis.revCosA.toFixed(3)} <span style="font-size:14px;color:var(--muted);">/ ${analysis.revCosB.toFixed(3)}</span></div>
            <div class="score-sub">仅计匹配峰范数</div>
          </div>
          <div class="score-card">
            <div class="score-label">Spectral Entropy</div>
            <div class="score-val">${analysis.entropySim.toFixed(4)}</div>
            <div class="score-sub">强度解释 A ${analysis.covIntA.toFixed(1)}% / B ${analysis.covIntB.toFixed(1)}%</div>
          </div>
          <div class="score-card">
            <div class="score-label">ΔPrecursor (A−B)</div>
            <div class="score-val">${specA.pepmass && specB.pepmass ? `${analysis.precDiff >= 0 ? "+" : ""}${analysis.precDiff.toFixed(4)}` : "—"}</div>
            <div class="score-sub">${dmzPpm !== null ? `${dmzPpm} ppm · Jaccard ${(analysis.jaccard * 100).toFixed(1)}%` : "缺少母离子"}</div>
          </div>
          ${customCard}
        </div>
      `;

      const bd = analysis.breakdown;
      const contribBars = bd.topContributors.map(c => `
        <div class="contrib-bar-row">
          <span style="min-width:110px;">${formatMz(c.mzA, specA.mzDecimals)} ↔ ${formatMz(c.mzB, specB.mzDecimals)}</span>
          <div class="contrib-track"><div class="contrib-fill" style="width:${Math.min(100, c.sharePct).toFixed(1)}%"></div></div>
          <span style="min-width:48px; text-align:right;">${c.sharePct.toFixed(1)}%</span>
        </div>
      `).join("");

      breakdownHtml = `
        <div class="breakdown-box">
          <h4>计算细则与得分归因（Why this score?）</h4>
          <ul class="breakdown-list">
            <li>向量模长：||A|| = ${bd.normA.toFixed(1)}，||B|| = ${bd.normB.toFixed(1)}，直接点积 = ${bd.directDot.toFixed(0)}</li>
            ${bd.notes.map(n => `<li>${escapeXml(n)}</li>`).join("")}
          </ul>
          ${bd.topContributors.length ? `<div style="margin-top:8px; font-weight:700; font-size:12px;">Top 贡献峰对（占 Cosine 分子点积百分比）：</div>${contribBars}` : ""}
        </div>
      `;
    }

    ov.innerHTML = `
      ${scoreCardsHtml}
      ${breakdownHtml}
      <div class="meta-compare-grid">
        ${renderMetaCard(specA, state.activePeaksA, "谱图 A（上方 / 主谱）", "dot-a")}
        ${renderMetaCard(specB, state.activePeaksB, "谱图 B（下方 / 对照）", "dot-b")}
      </div>
    `;

    if (!analysis) {
      pk.innerHTML = `<div style="color:var(--muted); font-size:13.5px;">选择 A 与 B 两张谱图后，此处将展示逐峰匹配、得分贡献占比与一键隐去操作。</div>`;
      return;
    }

    const rowsHtml = analysis.detailRows.map(r => {
      const badgeCls = r.type === "Direct" ? "mb-direct" : r.type === "Modified" ? "mb-mod" : r.type === "Only A" ? "mb-a" : "mb-b";
      const hideBtns = [];
      if (r.uidA !== null) hideBtns.push(`<button class="btn btn-xs" onclick="MSSpecApp.hidePeak('${specA.id}', ${r.uidA})">隐A</button>`);
      if (r.uidB !== null) hideBtns.push(`<button class="btn btn-xs" onclick="MSSpecApp.hidePeak('${specB.id}', ${r.uidB})">隐B</button>`);
      return `
        <tr>
          <td><span class="match-badge ${badgeCls}">${r.type}</span></td>
          <td>${r.mzA !== null ? formatMz(r.mzA, specA.mzDecimals) : "—"}</td>
          <td>${r.relA !== null ? r.relA.toFixed(1) + "%" : "—"}</td>
          <td>${r.mzB !== null ? formatMz(r.mzB, specB.mzDecimals) : "—"}</td>
          <td>${r.relB !== null ? r.relB.toFixed(1) + "%" : "—"}</td>
          <td>${r.sharePct > 0 ? r.sharePct.toFixed(1) + "%" : "—"}</td>
          <td>${hideBtns.join(" ")}</td>
        </tr>
      `;
    }).join("");

    pk.innerHTML = `
      <div class="peak-table-wrap">
        <table class="peak-table">
          <thead>
            <tr>
              <th>类型</th>
              <th>A m/z</th>
              <th>A 强度</th>
              <th>B m/z</th>
              <th>B 强度</th>
              <th>贡献%</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    `;
  }

  // ---------- 一次性批量推算碎片元素组成面板 ----------
  function renderFormulasTab(specA, specB, pa, pb) {
    const container = document.getElementById("analysis-body-formulas");
    if (!container) return;
    if (!specA && !specB) {
      container.innerHTML = `<div style="color:var(--muted); font-size:13.5px;">选择谱图后此处将批量推算全部碎片峰的可能元素组成。</div>`;
      return;
    }

    const buildRows = (label, spec, peaks) => {
      if (!spec || !peaks.length) return "";
      const sorted = peaks.slice().sort((a, b) => b.rel - a.rel);
      return sorted.map(p => {
        const hits = findFragmentFormulas(p.mz, {
          parentFormula: spec.formula,
          ionMode: spec.ionMode,
          tolDa: state.formulaTolDa,
          maxHits: 2
        });
        const formulaCell = hits.length
          ? hits.map(h => `${formatFormulaHtml(h.formula)} <span style="color:var(--muted); font-size:11px;">(${h.errDa >= 0 ? "+" : ""}${(h.errDa * 1000).toFixed(1)}mDa, DBE ${h.dbe})</span>`).join("<br/>")
          : `<span style="color:var(--muted);">±${state.formulaTolDa} Da 无匹配</span>`;
        const sideTag = label === "A"
          ? `<span class="match-badge mb-a">A</span>`
          : `<span class="match-badge mb-b">B</span>`;
        return `
          <tr>
            <td>${sideTag}</td>
            <td>${formatMz(p.mz, spec.mzDecimals)}</td>
            <td>${p.rel.toFixed(1)}%</td>
            <td>${formulaCell}</td>
          </tr>
        `;
      }).join("");
    };

    const modeHint = [
      specA ? `A(${specA.formula ? `母体子式 ${specA.formula}` : "通用CHNOPS"})` : "",
      specB ? `B(${specB.formula ? `母体子式 ${specB.formula}` : "通用CHNOPS"})` : ""
    ].filter(Boolean).join(" · ");

    container.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:8px; flex-wrap:wrap;">
        <span style="font-size:12px; color:var(--muted);">模式：${escapeXml(modeHint)}（按强度降序）</span>
        <label class="field" style="font-size:12px;">
          容差(Da)
          <input type="number" id="formula-tol-input" value="${state.formulaTolDa}" step="0.002" min="0.001" max="0.05" style="width:72px;" />
        </label>
      </div>
      <div class="peak-table-wrap">
        <table class="peak-table">
          <thead>
            <tr>
              <th>谱</th>
              <th>m/z</th>
              <th>强度</th>
              <th>候选离子元素组成（误差 / DBE）</th>
            </tr>
          </thead>
          <tbody>
            ${buildRows("A", specA, pa)}
            ${buildRows("B", specB, pb)}
          </tbody>
        </table>
      </div>
    `;

    const tolInput = document.getElementById("formula-tol-input");
    if (tolInput) {
      tolInput.addEventListener("change", () => {
        state.formulaTolDa = parseFloat(tolInput.value) || 0.01;
        renderAll();
      });
    }
  }

  // ---------- 交互（悬停含候选分子式、点按删峰、区间删峰、拖拽框选） ----------
  function bindPeakEvents() {
    svgEl.querySelectorAll(".peak-hit").forEach(el => {
      el.addEventListener("mouseenter", () => {
        const side = el.getAttribute("data-side");
        const idx = parseInt(el.getAttribute("data-idx"), 10);
        const mstate = el.getAttribute("data-mstate");
        const spec = side === "A" ? getSelectedA() : getSelectedB();
        const peaks = side === "A" ? state.activePeaksA : state.activePeaksB;
        const p = peaks[idx];
        if (!p || !spec) return;

        const tag = state.deleteMode
          ? " · [点击隐去此峰 / 拖拽隐去区间]"
          : state.analysis
            ? (mstate === "direct" ? " · [直接匹配]" : mstate === "mod" ? " · [修饰偏移匹配]" : " · [未匹配]")
            : "";

        const hits = findFragmentFormulas(p.mz, {
          parentFormula: spec.formula,
          ionMode: spec.ionMode,
          tolDa: state.formulaTolDa,
          maxHits: 2
        });
        const fHtml = hits.length
          ? hits.map(h => `<div>元素组成: <strong>${h.formula}</strong> (${h.errDa >= 0 ? "+" : ""}${(h.errDa * 1000).toFixed(1)} mDa, DBE ${h.dbe})</div>`).join("")
          : `<div style="color:#94a3b8;">±${state.formulaTolDa} Da 内无候选分子式</div>`;

        tooltipEl.innerHTML = `
          <div><strong>谱图 ${side}</strong>${tag}</div>
          <div>m/z: <strong>${formatMz(p.mz, spec.mzDecimals)}</strong> · 相对强度: <strong>${p.rel.toFixed(2)}%</strong></div>
          ${fHtml}
        `;
        tooltipEl.style.display = "block";
      });
      el.addEventListener("mousemove", e => {
        tooltipEl.style.left = `${e.clientX + 14}px`;
        tooltipEl.style.top = `${e.clientY - 12}px`;
      });
      el.addEventListener("mouseleave", () => {
        tooltipEl.style.display = "none";
      });
      el.addEventListener("click", e => {
        if (!state.deleteMode) return;
        e.stopPropagation();
        const side = el.getAttribute("data-side");
        const uid = parseInt(el.getAttribute("data-uid"), 10);
        const spec = side === "A" ? getSelectedA() : getSelectedB();
        if (spec && Number.isFinite(uid)) {
          tooltipEl.style.display = "none";
          window.MSSpecApp.hidePeak(spec.id, uid);
        }
      });
    });
  }

  function clientToSvgPoint(clientX, clientY) {
    const rect = svgEl.getBoundingClientRect();
    const vb = svgEl.viewBox.baseVal;
    return {
      x: ((clientX - rect.left) / rect.width) * vb.width,
      y: ((clientY - rect.top) / rect.height) * vb.height
    };
  }

  svgEl.addEventListener("mousedown", e => {
    if (!state.renderedBounds) return;
    const pt = clientToSvgPoint(e.clientX, e.clientY);
    const { left, right } = state.renderedBounds;
    if (pt.x >= left && pt.x <= right) {
      state.dragStart = pt;
    }
  });

  window.addEventListener("mousemove", e => {
    if (!state.dragStart || !state.renderedBounds) return;
    const { left, right, top, plotH, yMid, isMirror } = state.renderedBounds;
    const cur = clientToSvgPoint(e.clientX, e.clientY);
    const curX = Math.max(left, Math.min(right, cur.x));
    const rectX = Math.min(state.dragStart.x, curX);
    const rectW = Math.abs(curX - state.dragStart.x);

    if (state.deleteMode) {
      const dr = document.getElementById("delete-rect");
      if (!dr) return;
      if (rectW > 8) {
        dr.setAttribute("x", rectX.toFixed(1));
        dr.setAttribute("width", rectW.toFixed(1));
        // 根据拖拽纵向位置自动高亮 上半区(A)、下半区(B) 或 跨基线双区(A+B)
        if (isMirror) {
          const y1 = state.dragStart.y;
          const y2 = cur.y;
          if (y1 <= yMid && y2 <= yMid) {
            dr.setAttribute("y", top);
            dr.setAttribute("height", plotH / 2);
          } else if (y1 >= yMid && y2 >= yMid) {
            dr.setAttribute("y", yMid);
            dr.setAttribute("height", plotH / 2);
          } else {
            dr.setAttribute("y", top);
            dr.setAttribute("height", plotH);
          }
        } else {
          dr.setAttribute("y", top);
          dr.setAttribute("height", plotH);
        }
        dr.setAttribute("display", "block");
      } else {
        dr.setAttribute("display", "none");
      }
    } else {
      const zr = document.getElementById("zoom-rect");
      if (!zr) return;
      zr.setAttribute("x", rectX.toFixed(1));
      zr.setAttribute("width", rectW.toFixed(1));
      zr.setAttribute("display", "block");
    }
  });

  window.addEventListener("mouseup", e => {
    if (!state.dragStart || !state.renderedBounds) return;
    const { left, right, xMin, xMax, yMid, isMirror } = state.renderedBounds;
    const endPt = clientToSvgPoint(e.clientX, e.clientY);
    const endX = Math.max(left, Math.min(right, endPt.x));
    const dx = Math.abs(endX - state.dragStart.x);

    const zr = document.getElementById("zoom-rect");
    if (zr) zr.setAttribute("display", "none");
    const dr = document.getElementById("delete-rect");
    if (dr) dr.setAttribute("display", "none");

    if (dx > 12) {
      const x1 = Math.min(state.dragStart.x, endX);
      const x2 = Math.max(state.dragStart.x, endX);
      const mz1 = xMin + ((x1 - left) / (right - left)) * (xMax - xMin);
      const mz2 = xMin + ((x2 - left) / (right - left)) * (xMax - xMin);

      if (state.deleteMode) {
        const specA = getSelectedA();
        const specB = getSelectedB();
        let targetA = true, targetB = true;
        if (isMirror) {
          const y1 = state.dragStart.y;
          const y2 = endPt.y;
          if (y1 <= yMid && y2 <= yMid) targetB = false;
          else if (y1 >= yMid && y2 >= yMid) targetA = false;
        }
        let hiddenCount = 0;
        if (targetA && specA) {
          const setA = getHiddenSet(specA.id);
          for (const p of state.activePeaksA) {
            if (p.mz >= mz1 && p.mz <= mz2) {
              setA.add(p.uid);
              hiddenCount++;
            }
          }
        }
        if (targetB && specB) {
          const setB = getHiddenSet(specB.id);
          for (const p of state.activePeaksB) {
            if (p.mz >= mz1 && p.mz <= mz2) {
              setB.add(p.uid);
              hiddenCount++;
            }
          }
        }
        renderCatalog();
        renderAll();
        showToast(`已在区间 m/z ${mz1.toFixed(2)} ~ ${mz2.toFixed(2)} 内隐去 ${hiddenCount} 根峰`);
      } else if (mz2 - mz1 > 0.3) {
        state.zoomRange = [Number(mz1.toFixed(2)), Number(mz2.toFixed(2))];
        renderAll();
      }
    }
    state.dragStart = null;
  });

  svgEl.addEventListener("dblclick", () => {
    if (state.deleteMode) return;
    state.zoomRange = null;
    renderAll();
  });

  // ---------- PNG/SVG 导出 ----------
  function getCleanSvgString() {
    const clone = svgEl.cloneNode(true);
    clone.querySelectorAll(".peak-hit").forEach(el => el.remove());
    ["zoom-rect", "delete-rect"].forEach(id => {
      const r = clone.getElementById(id);
      if (r) r.remove();
    });
    return new XMLSerializer().serializeToString(clone);
  }

  function svgToPngBlob(scale = DEFAULT_SETTINGS.pngExportScale) {
    return new Promise((resolve, reject) => {
      const svgStr = getCleanSvgString();
      const svgBlob = new Blob([svgStr], { type: "image/svg+xml;charset=utf-8" });
      const url = URL.createObjectURL(svgBlob);
      const img = new Image();
      img.onload = () => {
        const vb = svgEl.viewBox.baseVal;
        const canvas = document.createElement("canvas");
        canvas.width = vb.width * scale;
        canvas.height = vb.height * scale;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.scale(scale, scale);
        ctx.drawImage(img, 0, 0);
        URL.revokeObjectURL(url);
        canvas.toBlob(blob => {
          if (blob) resolve({ blob, dataUrl: canvas.toDataURL("image/png") });
          else reject(new Error("Canvas toBlob failed"));
        }, "image/png");
      };
      img.onerror = reject;
      img.src = url;
    });
  }

  // ---------- 解析与全局触发 ----------
  function onInputParsed(keepSelection = false) {
    const text = document.getElementById("input-raw").value;
    const parsed = parseMultiSpectra(text);
    const prevAIdx = state.catalog.findIndex(s => s.id === state.selectedAId);
    const prevBIdx = state.catalog.findIndex(s => s.id === state.selectedBId);

    state.catalog = parsed;
    state.zoomRange = null;

    if (!keepSelection) {
      state.hiddenPeaks = {};
      if (parsed.length === 0) {
        state.selectedAId = null;
        state.selectedBId = null;
      } else if (parsed.length === 1) {
        state.selectedAId = parsed[0].id;
        state.selectedBId = null;
      } else {
        state.selectedAId = parsed[0].id;
        state.selectedBId = parsed[1].id;
      }
    } else {
      state.selectedAId = parsed[prevAIdx] ? parsed[prevAIdx].id : (parsed[0] ? parsed[0].id : null);
      state.selectedBId = parsed[prevBIdx] ? parsed[prevBIdx].id : (parsed[1] ? parsed[1].id : null);
    }

    const mgfCnt = parsed.filter(x => x.format === "MGF").length;
    const mspCnt = parsed.filter(x => x.format === "MSP").length;
    const txtCnt = parsed.filter(x => x.format === "TXT").length;
    const sumEl = document.getElementById("parse-summary");
    if (parsed.length === 0) {
      sumEl.textContent = "等待输入...";
      sumEl.style.color = "var(--muted)";
    } else {
      const parts = [];
      if (mgfCnt) parts.push(`MGF ${mgfCnt}`);
      if (mspCnt) parts.push(`MSP ${mspCnt}`);
      if (txtCnt) parts.push(`峰表 ${txtCnt}`);
      sumEl.textContent = `已识别 ${parsed.length} 张谱图（${parts.join(" · ")}）`;
      sumEl.style.color = "var(--accent-green)";
    }

    renderCatalog();
    renderAll();
  }

  async function explicitAnalyze() {
    onInputParsed(true);
    const specA = getSelectedA();
    const specB = getSelectedB();
    if (specA && specB) {
      const tol = parseFloat(document.getElementById("opt-tol").value) || DEFAULT_SETTINGS.toleranceDa;
      await runCustomScorerIfPossible(specA, specB, state.activePeaksA, state.activePeaksB, tol);
      renderAnalysisPanel(specA, specB, state.analysis);
    }
    showToast("已完成全谱解析、母离子标记刷新与评分计算！");
  }

  window.MSSpecApp = {
    setRoleA(id) {
      state.selectedAId = state.selectedAId === id && state.selectedBId ? null : id;
      if (!state.selectedAId && !state.selectedBId) state.selectedAId = id;
      state.zoomRange = null;
      renderCatalog();
      renderAll();
    },
    setRoleB(id) {
      state.selectedBId = state.selectedBId === id ? null : id;
      state.zoomRange = null;
      renderCatalog();
      renderAll();
    },
    quickSelect(id) {
      state.selectedAId = id;
      state.zoomRange = null;
      renderCatalog();
      renderAll();
    },
    hidePeak(specId, uid) {
      getHiddenSet(specId).add(uid);
      renderCatalog();
      renderAll();
    },
    restorePeak(specId, uid) {
      getHiddenSet(specId).delete(uid);
      renderCatalog();
      renderAll();
    },
    restoreAllPeaks() {
      state.hiddenPeaks = {};
      renderCatalog();
      renderAll();
      showToast("已恢复全部被隐去的峰");
    }
  };

  // ---------- 控件绑定 ----------
  document.getElementById("btn-analyze-top").addEventListener("click", explicitAnalyze);
  document.getElementById("btn-analyze-bar").addEventListener("click", explicitAnalyze);

  const btnDelMode = document.getElementById("btn-delete-mode");
  const modeHint = document.getElementById("canvas-mode-hint");
  btnDelMode.addEventListener("click", () => {
    state.deleteMode = !state.deleteMode;
    btnDelMode.classList.toggle("btn-warning-active", state.deleteMode);
    svgEl.classList.toggle("delete-mode", state.deleteMode);
    btnDelMode.textContent = state.deleteMode ? "✂ 删峰模式：开启 (点按/框选区间)" : "✂ 删峰 (点按/框选区间)";
    modeHint.textContent = state.deleteMode
      ? "删峰模式：点击单根峰隐去，或横向拖拽框选一个 m/z 区间批量隐去（上半区仅删A，下半区仅删B，跨基线全删）"
      : "拖拽框选放大 · 双击重置 · 悬停查看候选分子式";
    showToast(state.deleteMode ? "已进入删峰模式：支持点按单峰或框选 m/z 区间批量隐去" : "已退出删峰模式，恢复拖拽缩放");
  });

  document.getElementById("btn-copy-png").addEventListener("click", async () => {
    try {
      const { blob } = await svgToPngBlob();
      if (navigator.clipboard && window.ClipboardItem) {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        showToast("已将高清 PNG 谱图复制到剪贴板！");
      } else throw new Error("ClipboardItem unavailable");
    } catch {
      try {
        const { dataUrl } = await svgToPngBlob(2);
        document.getElementById("png-fallback-img").src = dataUrl;
        document.getElementById("png-fallback-box").style.display = "block";
        showToast("已在下方生成 PNG 图像供右键复制！");
      } catch {
        showToast("生成 PNG 失败，请改用下载");
      }
    }
  });

  document.getElementById("btn-copy-svg").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(getCleanSvgString());
      showToast("已复制 SVG 矢量代码到剪贴板！");
    } catch {
      showToast("复制 SVG 失败，请使用下载 SVG");
    }
  });

  document.getElementById("btn-dl-png").addEventListener("click", async () => {
    const { dataUrl } = await svgToPngBlob();
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = "ms_spectrum.png";
    a.click();
    showToast(`已下载 ${DEFAULT_SETTINGS.pngExportScale}x 高清 PNG`);
  });

  document.getElementById("btn-dl-svg").addEventListener("click", () => {
    const blob = new Blob([getCleanSvgString()], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "ms_spectrum.svg";
    a.click();
    URL.revokeObjectURL(url);
    showToast("已下载 SVG 矢量图");
  });

  document.getElementById("input-raw").addEventListener("input", () => onInputParsed(false));
  document.getElementById("catalog-search").addEventListener("input", renderCatalog);

  ["opt-theme", "opt-tol", "opt-topn", "opt-xmin", "opt-xmax", "opt-autoy", "opt-prec", "opt-peak-formula"].forEach(id => {
    const el = document.getElementById(id);
    const handler = () => {
      if (id === "opt-xmin" || id === "opt-xmax") state.zoomRange = null;
      renderAll();
    };
    el.addEventListener("input", handler);
    el.addEventListener("change", handler);
  });

  document.getElementById("btn-reset-zoom").addEventListener("click", () => {
    state.zoomRange = null;
    document.getElementById("opt-xmin").value = "";
    document.getElementById("opt-xmax").value = "";
    renderAll();
  });

  document.getElementById("btn-clear-input").addEventListener("click", () => {
    document.getElementById("input-raw").value = "";
    onInputParsed(false);
  });

  document.getElementById("btn-clear-b").addEventListener("click", () => {
    state.selectedBId = null;
    state.zoomRange = null;
    renderCatalog();
    renderAll();
  });

  document.getElementById("btn-swap-ab").addEventListener("click", () => {
    const tmp = state.selectedAId;
    state.selectedAId = state.selectedBId;
    state.selectedBId = tmp;
    if (!state.selectedAId && state.selectedBId) {
      state.selectedAId = state.selectedBId;
      state.selectedBId = null;
    }
    state.zoomRange = null;
    renderCatalog();
    renderAll();
  });

  document.getElementById("btn-demo-single").addEventListener("click", () => {
    document.getElementById("input-raw").value = DEMO_SINGLE_MGF;
    onInputParsed(false);
  });

  document.getElementById("btn-demo-batch").addEventListener("click", () => {
    document.getElementById("input-raw").value = DEMO_BATCH_TEXT;
    onInputParsed(false);
  });

  document.querySelectorAll(".tab-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      const tab = btn.getAttribute("data-tab");
      state.activeTab = tab;
      document.getElementById("analysis-body-overview").style.display = tab === "overview" ? "block" : "none";
      document.getElementById("analysis-body-peaks").style.display = tab === "peaks" ? "block" : "none";
      document.getElementById("analysis-body-formulas").style.display = tab === "formulas" ? "block" : "none";
      document.getElementById("analysis-body-custom").style.display = tab === "custom" ? "block" : "none";
    });
  });

  // 自定义打分函数控件绑定
  const langSelect = document.getElementById("custom-lang-select");
  const codeEditor = document.getElementById("custom-code-editor");
  langSelect.addEventListener("change", () => {
    state.customLang = langSelect.value;
    codeEditor.value = CUSTOM_SCORE_TEMPLATES[state.customLang];
  });
  document.getElementById("btn-reset-custom-code").addEventListener("click", () => {
    codeEditor.value = CUSTOM_SCORE_TEMPLATES[langSelect.value];
  });
  document.getElementById("btn-run-custom").addEventListener("click", async () => {
    const specA = getSelectedA();
    const specB = getSelectedB();
    if (!specA || !specB) {
      showToast("请先在目录选择 A 与 B 两张谱图再运行自定义打分");
      return;
    }
    const tol = parseFloat(document.getElementById("opt-tol").value) || DEFAULT_SETTINGS.toleranceDa;
    await runCustomScorerIfPossible(specA, specB, state.activePeaksA, state.activePeaksB, tol);
    renderAnalysisPanel(specA, specB, state.analysis);
    if (state.customScoreResult && state.customScoreResult.ok) {
      showToast(`自定义打分: ${state.customScoreResult.score.toFixed(4)}`);
    }
  });

  // 自定义配色绑定
  function syncCustomColor(role, hex) {
    state.customColors[role] = hex;
    document.getElementById(`col-${role}-picker`).value = hex;
    document.getElementById("opt-theme").value = "custom";
    renderAll();
  }

  ["a", "b", "mod"].forEach(role => {
    const picker = document.getElementById(`col-${role}-picker`);
    const txt = document.getElementById(`col-${role}-text`);
    txt.addEventListener("focus", () => { state.activeColorTarget = role; });
    picker.addEventListener("input", () => {
      state.activeColorTarget = role;
      txt.value = "0x" + picker.value.slice(1).toUpperCase();
      txt.classList.remove("invalid");
      syncCustomColor(role, picker.value);
    });
    txt.addEventListener("input", () => {
      state.activeColorTarget = role;
      const parsed = parseColorInput(txt.value);
      if (parsed) {
        txt.classList.remove("invalid");
        syncCustomColor(role, parsed);
      } else {
        txt.classList.add("invalid");
      }
    });
  });

  const specStrip = document.getElementById("spectrum-strip");
  const specHoverNm = document.getElementById("spectrum-hover-nm");
  specStrip.addEventListener("mousemove", e => {
    const r = specStrip.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    specHoverNm.textContent = `${Math.round(380 + ratio * (750 - 380))}nm`;
  });
  specStrip.addEventListener("mouseleave", () => { specHoverNm.textContent = "—"; });
  specStrip.addEventListener("click", e => {
    const r = specStrip.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    const nm = Math.round(380 + ratio * (750 - 380));
    const hex = wavelengthToHex(nm);
    const role = state.activeColorTarget || "a";
    const txt = document.getElementById(`col-${role}-text`);
    txt.value = `${nm}nm`;
    txt.classList.remove("invalid");
    syncCustomColor(role, hex);
    showToast(`已将 ${nm}nm (${hex}) 应用到 ${role === "a" ? "谱图 A" : role === "b" ? "谱图 B" : "修饰匹配色"}`);
  });

  // 文件拖拽
  async function loadFiles(fileList) {
    const texts = [];
    for (const file of fileList) texts.push(await file.text());
    if (texts.length) {
      document.getElementById("input-raw").value = texts.join("\n\n");
      onInputParsed(false);
      showToast(`已导入 ${fileList.length} 个文件，识别到 ${state.catalog.length} 张谱图`);
    }
  }

  document.getElementById("file-input").addEventListener("change", e => {
    if (e.target.files.length) loadFiles(e.target.files);
    e.target.value = "";
  });

  const dropZone = document.getElementById("drop-zone");
  dropZone.addEventListener("dragover", e => { e.preventDefault(); dropZone.classList.add("dragover"); });
  dropZone.addEventListener("dragleave", () => dropZone.classList.remove("dragover"));
  dropZone.addEventListener("drop", e => {
    e.preventDefault();
    dropZone.classList.remove("dragover");
    if (e.dataTransfer.files && e.dataTransfer.files.length) loadFiles(e.dataTransfer.files);
  });

  // 初始化
  initDockingLayout();
  document.getElementById("opt-tol").value = DEFAULT_SETTINGS.toleranceDa;
  document.getElementById("opt-topn").value = DEFAULT_SETTINGS.topNLabels;
  document.getElementById("opt-theme").value = DEFAULT_SETTINGS.defaultTheme;
  document.getElementById("opt-autoy").checked = DEFAULT_SETTINGS.autoScaleY;
  document.getElementById("opt-prec").checked = DEFAULT_SETTINGS.showPrecursorMarker;
  codeEditor.value = CUSTOM_SCORE_TEMPLATES.python;

  document.getElementById("input-raw").value = DEMO_BATCH_TEXT;
  onInputParsed(false);
})();
