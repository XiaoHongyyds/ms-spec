/* ============================================================================
 * 应用主控制器：状态管理、目录选择、分析面板、拖拽缩放、PNG/SVG 导出与事件绑定
 * ============================================================================ */
(function () {
  const {
    DEFAULT_SETTINGS,
    DEMO_SINGLE_MGF,
    DEMO_BATCH_TEXT,
    escapeXml,
    wavelengthToHex,
    parseColorInput,
    formatFormulaHtml,
    parseMultiSpectra,
    renderSvgPlot
  } = window.MSSpec;

  const state = {
    catalog: [],
    selectedAId: null,
    selectedBId: null,
    activeTab: "overview",
    analysis: null,
    zoomRange: null,
    dragStartX: null,
    renderedBounds: null,
    customColors: { ...DEFAULT_SETTINGS.customColors },
    activeColorTarget: "a"
  };

  const svgEl = document.getElementById("spectrum-svg");
  const tooltipEl = document.getElementById("tooltip");

  function getSelectedA() {
    return state.catalog.find(s => s.id === state.selectedAId) || null;
  }
  function getSelectedB() {
    return state.catalog.find(s => s.id === state.selectedBId) || null;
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
        (s.pepmass && s.pepmass.toFixed(4).includes(query))
      );
    });

    document.getElementById("catalog-count").textContent = `${filtered.length} / ${state.catalog.length} 张谱`;

    if (filtered.length === 0) {
      listEl.innerHTML = `<div class="catalog-empty">${state.catalog.length ? "没有匹配过滤条件的谱图" : "请在左侧粘贴 MGF / MSP 质谱文本"}</div>`;
      return;
    }

    listEl.innerHTML = filtered
      .map(s => {
        const isA = s.id === state.selectedAId;
        const isB = s.id === state.selectedBId;
        const cls = isA && isB ? "active-ab" : isA ? "active-a" : isB ? "active-b" : "";
        const fmtCls = s.format === "MSP" ? "fmt-msp" : "fmt-mgf";
        return `
          <div class="spec-item ${cls}">
            <div class="spec-info" onclick="MSSpecApp.quickSelect('${s.id}')">
              <div class="spec-name" title="${escapeXml(s.title)}">#${s.index} ${escapeXml(s.title)}</div>
              <div class="spec-sub">
                <span class="fmt-tag ${fmtCls}">${s.format}</span>
                <span>${s.pepmass ? `m/z ${s.pepmass.toFixed(4)}` : "无母离子"}</span>
                <span>${s.peaks.length} peaks</span>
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

  // ---------- 主渲染调度 ----------
  function renderAll() {
    const specA = getSelectedA();
    const specB = getSelectedB();
    const options = {
      tol: parseFloat(document.getElementById("opt-tol").value) || DEFAULT_SETTINGS.toleranceDa,
      topN: parseInt(document.getElementById("opt-topn").value, 10) || 0,
      theme: document.getElementById("opt-theme").value,
      showPrec: document.getElementById("opt-prec").checked,
      autoY: document.getElementById("opt-autoy").checked,
      manualMin: parseFloat(document.getElementById("opt-xmin").value),
      manualMax: parseFloat(document.getElementById("opt-xmax").value)
    };

    const { isMirror, analysis, yMaxA, yMaxB } = renderSvgPlot(svgEl, specA, specB, options, state);
    state.analysis = analysis;

    bindPeakHoverEvents();
    updateMetricsBar(isMirror, specA, specB, analysis, yMaxA, yMaxB);
    renderAnalysisPanel(specA, specB, analysis);
  }

  function updateMetricsBar(isMirror, specA, specB, analysis, yMaxA, yMaxB) {
    const box = document.getElementById("metrics-pills");
    if (!specA && !specB) {
      box.innerHTML = "";
      return;
    }
    if (isMirror && analysis) {
      const yNote = yMaxA === 100 && yMaxB === 100 ? "100%" : `A:${yMaxA}% / B:${yMaxB}%`;
      box.innerHTML = `
        <span class="pill">模式：<strong>上下镜像对照</strong></span>
        <span class="pill">Cosine：<strong>${analysis.fwdCos.toFixed(4)}</strong></span>
        <span class="pill">ModCos：<strong>${analysis.modCos.toFixed(4)}</strong></span>
        <span class="pill">RevCos(A)：<strong>${analysis.revCosA.toFixed(4)}</strong></span>
        <span class="pill">Entropy：<strong>${analysis.entropySim.toFixed(4)}</strong></span>
        <span class="pill">Y 轴量程：<strong>${yNote}</strong></span>
      `;
    } else {
      const s = specA || specB;
      box.innerHTML = `
        <span class="pill">模式：<strong>单张谱图 (${s.format})</strong></span>
        <span class="pill">总峰数：<strong>${s.peaks.length}</strong></span>
        ${s.pepmass ? `<span class="pill">Precursor m/z：<strong>${s.pepmass.toFixed(4)}</strong></span>` : ""}
        <span class="pill">Y 轴量程：<strong>0–${yMaxA}%</strong></span>
      `;
    }
  }

  function renderMetaCard(spec, roleName, dotClass) {
    if (!spec) {
      return `<div class="meta-box" style="color:var(--muted); display:flex; align-items:center; justify-content:center; min-height:140px;">未选择 ${roleName}</div>`;
    }
    return `
      <div class="meta-box">
        <div class="meta-box-title"><span class="dot ${dotClass}"></span>${roleName} · ${escapeXml(spec.title)}</div>
        <table class="meta-table">
          <tr><th>格式 / ID</th><td>${spec.format}${spec.spectrumId ? ` · ${escapeXml(spec.spectrumId)}` : ""}</td></tr>
          <tr><th>Precursor m/z</th><td>${spec.pepmass ? spec.pepmass.toFixed(4) : "—"} ${spec.adduct ? `(${escapeXml(spec.adduct)})` : ""} ${spec.charge ? `[${escapeXml(spec.charge)}]` : ""}</td></tr>
          <tr><th>分子式 / 极性</th><td>${spec.formula ? formatFormulaHtml(spec.formula) : "—"} ${spec.ionMode ? `· ${escapeXml(spec.ionMode)}` : ""}</td></tr>
          <tr><th>峰数 / 基峰</th><td>${spec.peaks.length} peaks · Base peak ${spec.basePeakMz ? spec.basePeakMz.toFixed(4) : "—"}</td></tr>
          <tr><th>仪器 / 碰撞能量</th><td>${spec.instrument ? escapeXml(spec.instrument) : "—"} ${spec.ce ? `· ${escapeXml(spec.ce)}` : ""}</td></tr>
          ${spec.inchikey ? `<tr><th>InChIKey</th><td>${escapeXml(spec.inchikey)}</td></tr>` : ""}
          ${spec.smiles ? `<tr><th>SMILES</th><td>${escapeXml(spec.smiles)}</td></tr>` : ""}
        </table>
      </div>
    `;
  }

  function renderAnalysisPanel(specA, specB, analysis) {
    const ov = document.getElementById("analysis-body-overview");
    const pk = document.getElementById("analysis-body-peaks");

    if (!specA && !specB) {
      ov.innerHTML = `<div style="color:var(--muted); font-size:13px;">选择谱图后此处将展示基本信息与峰匹配分析结果。</div>`;
      pk.innerHTML = "";
      return;
    }

    let scoreCardsHtml = "";
    if (analysis) {
      const dmzPpm = specA.pepmass && specB.pepmass && specB.pepmass > 0
        ? (((specA.pepmass - specB.pepmass) / specB.pepmass) * 1e6).toFixed(1)
        : null;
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
            <div class="score-sub">总匹配 ${analysis.modCount} 峰（含偏移 ${analysis.modOnlyCount}）</div>
          </div>
          <div class="score-card">
            <div class="score-label">Reverse Cosine (A / B)</div>
            <div class="score-val">${analysis.revCosA.toFixed(3)} <span style="font-size:14px;color:var(--muted);">/ ${analysis.revCosB.toFixed(3)}</span></div>
            <div class="score-sub">嵌合谱核心指标（过滤冗余峰）</div>
          </div>
          <div class="score-card">
            <div class="score-label">Spectral Entropy Sim</div>
            <div class="score-val">${analysis.entropySim.toFixed(4)}</div>
            <div class="score-sub">信息熵相似度 (0–1)</div>
          </div>
          <div class="score-card">
            <div class="score-label">峰强度解释率 (A / B)</div>
            <div class="score-val">${analysis.covIntA.toFixed(1)}% <span style="font-size:14px;color:var(--muted);">/ ${analysis.covIntB.toFixed(1)}%</span></div>
            <div class="score-sub">Jaccard 峰重叠率 ${(analysis.jaccard * 100).toFixed(1)}%</div>
          </div>
          <div class="score-card">
            <div class="score-label">母离子质量差 Δm/z (A−B)</div>
            <div class="score-val">${specA.pepmass && specB.pepmass ? `${analysis.precDiff >= 0 ? "+" : ""}${analysis.precDiff.toFixed(4)}` : "—"}</div>
            <div class="score-sub">${dmzPpm !== null ? `${dmzPpm} ppm` : "缺少母离子信息"}</div>
          </div>
        </div>
      `;
    }

    ov.innerHTML = `
      ${scoreCardsHtml}
      <div class="meta-compare-grid">
        ${renderMetaCard(specA, "谱图 A（上方 / 主谱）", "dot-a")}
        ${renderMetaCard(specB, "谱图 B（下方 / 对照）", "dot-b")}
      </div>
    `;

    if (!analysis) {
      pk.innerHTML = `<div style="color:var(--muted); font-size:13px;">当前为单谱模式；在右侧目录同时选择 A 和 B 后，此处将展示逐峰匹配明细表。</div>`;
      return;
    }

    const rowsHtml = analysis.detailRows.map(r => {
      const badgeCls = r.type === "Direct" ? "mb-direct" : r.type === "Modified" ? "mb-mod" : r.type === "Only A" ? "mb-a" : "mb-b";
      return `
        <tr>
          <td><span class="match-badge ${badgeCls}">${r.type}</span></td>
          <td>${r.mzA !== null ? r.mzA.toFixed(4) : "—"}</td>
          <td>${r.relA !== null ? r.relA.toFixed(2) + "%" : "—"}</td>
          <td>${r.mzB !== null ? r.mzB.toFixed(4) : "—"}</td>
          <td>${r.relB !== null ? r.relB.toFixed(2) + "%" : "—"}</td>
          <td>${r.errDa !== null ? (r.errDa >= 0 ? "+" : "") + r.errDa.toFixed(4) : "—"}</td>
        </tr>
      `;
    }).join("");

    pk.innerHTML = `
      <div class="peak-table-wrap">
        <table class="peak-table">
          <thead>
            <tr>
              <th>匹配类型</th>
              <th>A m/z</th>
              <th>A 相对强度</th>
              <th>B m/z</th>
              <th>B 相对强度</th>
              <th>质量误差 (Da)</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    `;
  }

  // ---------- 交互与导出 ----------
  function bindPeakHoverEvents() {
    svgEl.querySelectorAll(".peak-hit").forEach(el => {
      el.addEventListener("mouseenter", () => {
        const side = el.getAttribute("data-side");
        const idx = parseInt(el.getAttribute("data-idx"), 10);
        const mstate = el.getAttribute("data-mstate");
        const spec = side === "A" ? getSelectedA() : getSelectedB();
        const p = spec.peaks[idx];
        const tag = state.analysis
          ? (mstate === "direct" ? " · [直接匹配]" : mstate === "mod" ? " · [修饰偏移匹配]" : " · [未匹配]")
          : "";
        tooltipEl.innerHTML = `
          <div><strong>谱图 ${side}</strong>${tag}</div>
          <div>m/z: <strong>${p.mz.toFixed(4)}</strong></div>
          <div>相对强度: <strong>${p.rel.toFixed(2)}%</strong></div>
          <div>原始强度: ${p.raw}</div>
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
    });
  }

  function clientXToSvgX(clientX) {
    const rect = svgEl.getBoundingClientRect();
    const vb = svgEl.viewBox.baseVal;
    return ((clientX - rect.left) / rect.width) * vb.width;
  }

  svgEl.addEventListener("mousedown", e => {
    if (!state.renderedBounds) return;
    const sx = clientXToSvgX(e.clientX);
    const { left, right } = state.renderedBounds;
    if (sx >= left && sx <= right) state.dragStartX = sx;
  });

  window.addEventListener("mousemove", e => {
    if (state.dragStartX === null || !state.renderedBounds) return;
    const { left, right } = state.renderedBounds;
    const curX = Math.max(left, Math.min(right, clientXToSvgX(e.clientX)));
    const zr = document.getElementById("zoom-rect");
    if (!zr) return;
    zr.setAttribute("x", Math.min(state.dragStartX, curX).toFixed(1));
    zr.setAttribute("width", Math.abs(curX - state.dragStartX).toFixed(1));
    zr.setAttribute("display", "block");
  });

  window.addEventListener("mouseup", e => {
    if (state.dragStartX === null || !state.renderedBounds) return;
    const { left, right, xMin, xMax } = state.renderedBounds;
    const endX = Math.max(left, Math.min(right, clientXToSvgX(e.clientX)));
    const dx = Math.abs(endX - state.dragStartX);
    const zr = document.getElementById("zoom-rect");
    if (zr) zr.setAttribute("display", "none");

    if (dx > 12) {
      const x1 = Math.min(state.dragStartX, endX);
      const x2 = Math.max(state.dragStartX, endX);
      const mz1 = xMin + ((x1 - left) / (right - left)) * (xMax - xMin);
      const mz2 = xMin + ((x2 - left) / (right - left)) * (xMax - xMin);
      if (mz2 - mz1 > 0.3) {
        state.zoomRange = [Number(mz1.toFixed(2)), Number(mz2.toFixed(2))];
        renderAll();
      }
    }
    state.dragStartX = null;
  });

  svgEl.addEventListener("dblclick", () => {
    state.zoomRange = null;
    renderAll();
  });

  function getCleanSvgString() {
    const clone = svgEl.cloneNode(true);
    clone.querySelectorAll(".peak-hit").forEach(el => el.remove());
    const zr = clone.getElementById("zoom-rect");
    if (zr) zr.remove();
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

  function onInputParsed() {
    const text = document.getElementById("input-raw").value;
    const parsed = parseMultiSpectra(text);
    state.catalog = parsed;
    state.zoomRange = null;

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
      sumEl.textContent = `共识别 ${parsed.length} 张谱图（${parts.join(" · ")}）`;
      sumEl.style.color = "var(--accent-green)";
    }

    renderCatalog();
    renderAll();
  }

  // 对外暴露目录点击方法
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
    }
  };

  // ---------- 事件绑定 ----------
  document.getElementById("btn-copy-png").addEventListener("click", async () => {
    try {
      const { blob } = await svgToPngBlob();
      if (navigator.clipboard && window.ClipboardItem) {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        showToast("已将高清 PNG 谱图复制到剪贴板，可直接 Ctrl+V 粘贴！");
      } else {
        throw new Error("ClipboardItem unavailable");
      }
    } catch {
      try {
        const { dataUrl } = await svgToPngBlob(2);
        document.getElementById("png-fallback-img").src = dataUrl;
        document.getElementById("png-fallback-box").style.display = "block";
        showToast("当前协议限制剪贴板写入，已在下方生成 PNG 图像供右键复制！");
      } catch {
        showToast("生成 PNG 失败，请改用“下载高清 PNG”");
      }
    }
  });

  document.getElementById("btn-copy-svg").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(getCleanSvgString());
      showToast("已复制 SVG 矢量代码到剪贴板！");
    } catch {
      showToast("复制 SVG 失败，请使用“下载 SVG”");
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

  document.getElementById("input-raw").addEventListener("input", onInputParsed);
  document.getElementById("catalog-search").addEventListener("input", renderCatalog);

  ["opt-theme", "opt-tol", "opt-topn", "opt-xmin", "opt-xmax", "opt-autoy", "opt-prec"].forEach(id => {
    document.getElementById(id).addEventListener("input", () => {
      if (id === "opt-xmin" || id === "opt-xmax") state.zoomRange = null;
      renderAll();
    });
  });

  document.getElementById("btn-reset-zoom").addEventListener("click", () => {
    state.zoomRange = null;
    document.getElementById("opt-xmin").value = "";
    document.getElementById("opt-xmax").value = "";
    renderAll();
  });

  document.getElementById("btn-clear-input").addEventListener("click", () => {
    document.getElementById("input-raw").value = "";
    onInputParsed();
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
    onInputParsed();
  });

  document.getElementById("btn-demo-batch").addEventListener("click", () => {
    document.getElementById("input-raw").value = DEMO_BATCH_TEXT;
    onInputParsed();
  });

  document.querySelectorAll(".tab-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      const tab = btn.getAttribute("data-tab");
      state.activeTab = tab;
      document.getElementById("analysis-body-overview").style.display = tab === "overview" ? "block" : "none";
      document.getElementById("analysis-body-peaks").style.display = tab === "peaks" ? "block" : "none";
    });
  });

  // 自定义配色控制绑定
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
  specStrip.addEventListener("mouseleave", () => {
    specHoverNm.textContent = "—";
  });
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

  // 文件导入与拖拽支持
  async function loadFiles(fileList) {
    const texts = [];
    for (const file of fileList) texts.push(await file.text());
    if (texts.length) {
      document.getElementById("input-raw").value = texts.join("\n\n");
      onInputParsed();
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

  // 根据 DEFAULT_SETTINGS 初始化控件并加载示例
  document.getElementById("opt-tol").value = DEFAULT_SETTINGS.toleranceDa;
  document.getElementById("opt-topn").value = DEFAULT_SETTINGS.topNLabels;
  document.getElementById("opt-theme").value = DEFAULT_SETTINGS.defaultTheme;
  document.getElementById("opt-autoy").checked = DEFAULT_SETTINGS.autoScaleY;
  document.getElementById("opt-prec").checked = DEFAULT_SETTINGS.showPrecursorMarker;

  document.getElementById("input-raw").value = DEMO_BATCH_TEXT;
  onInputParsed();
})();
