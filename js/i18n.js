/* ============================================================================
 * 中英双语国际化词典与切换工具 (js/i18n.js)
 * ============================================================================ */
window.MSSpec = window.MSSpec || {};

(function () {
  const LANG_KEY = "ms_spec_lang";
  const LEGACY_DOCS_KEY = "ms_spec_docs_lang";

  const DICT = {
    zh: {
      pageTitle: "质谱匹配打分工作台",
      appTitle: "MS质谱图分析匹配与打分工作台",
      btnLangToggle: "English",
      btnLangToggleTitle: "切换为英文界面 / Switch to English",
      btnAnalyzeTop: "▶  分析 / 刷新",
      btnDemoSingle: "单谱示例",
      btnDemoBatch: "多谱混排示例",
      btnImport: "导入 .mgf / .msp",
      btnResetLayout: "重置布局",
      btnResetLayoutTitle: "恢复默认三栏模块位置与大小",
      btnDocs: "📖 使用说明与接口文档",

      dragTitle: "拖拽模块位置",
      splitterTitle: "宽度调整",
      resizerTitle: "上下拖拽调整此模块高度（双击恢复自适应高度）",

      modInput: "质谱输入区",
      btnAnalyzeBar: "▶ 分析",
      btnClearInput: "清空",
      inputPlaceholder: "粘贴 1 张或多张质谱 (BEGIN IONS ... END IONS 或 Name: ... Num Peaks: ...)，或直接拖入 .mgf / .msp 文件...",
      parseWaiting: "等待输入...",
      parseSummary: "已识别 {n} 张谱图（{parts}）",
      parseTxtLabel: "峰表 {n}",

      modCatalog: "谱图目录",
      btnSwapAB: "交换 A/B",
      btnClearB: "仅单谱",
      catalogSearchPlaceholder: "过滤名称、公式、m/z...",
      catalogCount: "{shown} / {total} 张谱",
      catalogEmptyNone: "请在上方粘贴 MGF / MSP 质谱文本",
      catalogEmptyFilter: "没有匹配过滤条件的谱图",
      noPrecursor: "无母离子",
      roleBtnA: "A (上)",
      roleBtnB: "B (下)",

      modPlot: "谱图画布",
      btnMeasure: "📏 峰间测距",
      btnMeasureOn: "📏 测距模式：开启 (选两峰)",
      btnDelete: "✂ 删峰 (点按/框选区间)",
      btnDeleteOn: "✂ 删峰模式：开启 (点按/框选区间)",
      btnCopyPng: "复制 PNG",
      btnCopySvg: "复制 SVG",
      btnDlPng: "下载 PNG",
      btnDlSvg: "下载 SVG",

      labelTheme: "配色",
      themeClassic: "经典",
      themeMatch: "匹配",
      themeMono: "出版",
      themeCustom: "自定义",
      labelTol: "容差(Da)",
      labelTopN: "Top-N",
      labelMz: "m/z",
      autoPlaceholder: "自动",
      btnResetZoom: "重置",
      labelAutoY: "Y自适应",
      labelPrec: "母离子(▼)",
      labelPeakFormula: "峰顶分子式",
      labelPeakFormulaTitle: "在谱图 Top-N 峰顶旁直接标注推算的最优候选分子式",

      customColorTitle: "自定义",
      colorATitle: "支持 460nm、37,99,235、37 99 235 或 0x2563EB",
      colorBTitle: "支持 640nm、220,38,38、220 38 38 或 0xDC2626",
      colorModLabel: "修饰",
      colorModTitle: "修饰偏移匹配色，支持 217,119,6、217 119 6、460nm 或 0xD97706",
      spectrumTitle: "吸取颜色",
      spectrumLabel: "光谱",

      modeHintDefault: "拖拽框选放大 · 双击重置 · 悬停查看候选分子式",
      modeHintMeasure: "测距模式：依次点击谱图上任意两个峰（支持跨 A/B 测距），即可标出 Δm/z 与常见中性丢失",
      modeHintDelete: "删峰模式：点击单根峰隐去，或横向拖拽框选一个 m/z 区间批量隐去（上半区仅删A，下半区仅删B，跨基线全删）",

      pngFallbackTitle: "已生成 PNG 预览（可右键 → “复制图像”）：",
      btnClose: "关闭",

      modAnalysis: "解析细则与打分函数开发",
      tabOverview: "总览与细则",
      tabPeaks: "逐峰明细",
      tabFormulas: "元素组成",
      tabCustom: "自定义打分",

      customLangLabel: "语言",
      customNativeLabel: "原生 runner.py",
      customNativeTitle: "开启后将向本地 runner.py (127.0.0.1:8767) 发送真实 Python / g++ 编译执行",
      btnResetCustomCode: "重置模板",
      btnRunCustom: "▶ 运行测试",
      customScorePlaceholder: "点击“▶ 运行测试”即可在当前 A/B 有效峰上计算您的自定义打分，结果将同步显示在总览卡片中。详见右上角《📖 使用说明与接口文档》。",
      customRunOk: "运行成功 [{engine}]\n自定义得分: {score}",
      customRunErr: "运行出错: {error}",

      emptyCanvasHint: "请在左侧输入质谱并在目录选择 1 张（单谱）或 2 张（上下对照），或点击“▶  分析 / 刷新”",
      analysisEmpty: "选择谱图后此处将展示评分结果、计算细则与基本信息。",
      peaksEmpty: "选择 A 与 B 两张谱图后，此处将展示逐峰匹配、得分贡献占比与一键隐去操作。",
      formulasEmpty: "选择谱图后此处将批量推算全部碎片峰的可能元素组成。",

      pillMode: "模式：",
      pillMirror: "上下镜像对照",
      pillSingle: "单张谱图 ({fmt})",
      pillActivePeaks: "有效峰：",
      pillPrecision: "小数位：",
      pillPrecisionVal: "{d} 位",
      pillYAxis: "Y 轴：",

      roleNameA: "谱图 A（上方 / 主谱）",
      roleNameB: "谱图 B（下方 / 对照）",
      metaUnselected: "未选择 {role}",
      metaFmtId: "格式 / ID",
      metaFormulaPol: "分子式 / 极性",
      metaActivePeaks: "有效峰数",
      metaActivePeaksVal: "{act} / {total} peaks（小数自适应 {d} 位）",
      metaInstCe: "仪器 / 能量",

      cardDetailOpen: "▾ 细则",
      cardSubDirect: "直接匹配 {n} 峰",
      cardSubMod: "含前体偏移 {n} 峰",
      cardSubRev: "仅计匹配峰范数",
      cardSubEntropy: "强度解释 {a}% / {b}%",
      cardSubNoPrec: "缺少母离子",
      btnCollapse: "收起",

      bdCosTitle: "Cosine Similarity 计算细则",
      bdCosMatched: "直接 1-to-1 匹配峰对：<strong>{n} 对</strong>（容差 ±{tol} Da，平均误差 {mean} Da，最大 {max} Da）。",
      bdCosTop2: "前 2 大强峰贡献了分子点积的 <strong>{pct}%</strong>。",
      bdCosTopList: "Top 贡献峰对占比：",

      bdModTitle: "Modified Cosine 计算细则",
      bdModDiff: "前体质量差 Δm/z = <strong>{diff} Da</strong>。",
      bdModGain: "在直接匹配（{direct} 对）基础上，新增前体偏移匹配 <strong>{mod} 对</strong>，使得分较 Cosine 提升 <strong>+{gain}</strong>。",
      bdModTopList: "新增偏移匹配峰（占总点积%）：",
      bdModNone: "当前无额外的偏移匹配峰。",

      bdRevTitle: "Reverse Cosine (A / B) 计算细则",
      bdRevA: "<strong>RevCos(A) = {val}</strong>：分母剔除了 A 中 <strong>{un}%</strong> 的未匹配强度（可用于判断 B 是否嵌合于 A 中）。",
      bdRevB: "<strong>RevCos(B) = {val}</strong>：||B_matched|| = {norm}，B 未匹配强度占比 {un}%。",
      bdRevTopUnA: "A 最强未匹配峰：{list}",
      bdRevTopUnB: "B 最强未匹配峰：{list}",
      noneText: "无",

      bdEntTitle: "Spectral Entropy Similarity 计算细则",
      bdEntDesc: "将峰强归一化为概率分布（∑p = 1）后计算香农熵：S(A) = {sA}，S(B) = {sB}，1:1 混合谱熵 S(AB) = {sAB}。",
      bdEntNote: "信息熵对多根低丰度峰的分布变化更敏感，不容易被单一母离子基峰完全主导。",

      bdPrecTitle: "前体质量差与 Jaccard 重叠细则",
      bdPrecDiff: "质量差 Δm/z = {diff} Da（{ppm} ppm）。",

      bdCustomTitle: "Custom Score 运行细则",
      bdCustomEngine: "执行引擎：<strong>{engine}</strong>",
      bdCustomNote: "传入峰列表已过滤掉手动隐去的峰，且按 m/z 升序、最高峰=100.0 归一化。",

      thType: "类型",
      thIntA: "A 强度",
      thIntB: "B 强度",
      thContrib: "贡献%",
      thAction: "操作",
      btnHideA: "隐A",
      btnHideB: "隐B",

      formulaGeneric: "通用CHNOPS",
      formulaParent: "母体 {f}",
      formulaHintSuffix: " · 按质量误差升序 · 耗时 {ms} ms",
      formulaNoHit: "±{val} {unit} 无匹配",
      formulaTolLabel: "容差",
      thSpec: "谱",
      thInt: "强度",
      thFormulaCand: "候选离子元素组成（误差 / DBE）",

      measureP1Prompt: "<span><strong>📏 测距起点 P1：</strong>谱图 {side} · m/z <strong>{mz}</strong> ({rel}%) — 请点击第二个峰 P2</span>",
      measureClear: "清除测距",
      measureLabel: "📏 峰间测距：",
      measureRatio: "强度比 {ratio}×",
      measureLossHit: "常见差值匹配：<strong>{name}</strong> ({err} mDa)",
      measureFormulaHit: "差值元素组成候选：{list}",

      hiddenRestoreTitle: "点击恢复此峰",
      hiddenMore: "…等共 {n} 峰",
      hiddenBarLabel: "已隐去 {n} 根峰：",
      btnRestoreAll: "全部恢复",

      ttTagP1: " · [点击设为起点 P1]",
      ttTagP2: " · [点击设为终点 P2]",
      ttTagDel: " · [点击隐去此峰 / 拖拽隐去区间]",
      ttTagDirect: " · [直接匹配]",
      ttTagMod: " · [修饰偏移匹配]",
      ttTagNone: " · [未匹配]",
      ttSpec: "谱图 {side}",
      ttRelInt: "相对强度",
      ttFormulaLabel: "元素组成",
      ttNoFormula: "±{tol} Da 内无候选分子式",

      toastHiddenRange: "已在区间 m/z {z1} ~ {z2} 内隐去 {n} 根峰",
      toastAnalyzed: "已完成全谱解析、母离子标记刷新与评分计算！",
      toastRestoredAll: "已恢复全部被隐去的峰",
      toastMeasureOn: "已进入峰间测距模式：请依次点击两个峰",
      toastMeasureOff: "已退出测距模式",
      toastDeleteOn: "已进入删峰模式：支持点按单峰或框选 m/z 区间批量隐去",
      toastDeleteOff: "已退出删峰模式，恢复拖拽缩放",
      toastCopyPngOk: "已将高清 PNG 谱图复制到剪贴板！",
      toastCopyPngFallback: "已在下方生成 PNG 图像供右键复制！",
      toastCopyPngFail: "生成 PNG 失败，请改用下载",
      toastCopySvgOk: "已复制 SVG 矢量代码到剪贴板！",
      toastCopySvgFail: "复制 SVG 失败，请使用下载 SVG",
      toastDlPng: "已下载 {scale}x 高清 PNG",
      toastDlSvg: "已下载 SVG 矢量图",
      toastSelectABFirst: "请先在目录选择 A 与 B 两张谱图再运行自定义打分",
      toastCustomScore: "自定义打分: {score}",
      toastColorApplied: "已将 {nm}nm ({hex}) 应用到 {target}",
      targetA: "谱图 A",
      targetB: "谱图 B",
      targetMod: "修饰匹配色",
      toastFilesLoaded: "已导入 {files} 个文件，识别到 {specs} 张谱图",
      toastLangSwitched: "已切换为中文界面",
      errRunnerFail: "本地 runner.py 执行失败",
      errNotNumber: "函数返回值不是有效数值，请检查 return 语句"
    },

    en: {
      pageTitle: "MS/MS Matching & Scoring Workbench",
      appTitle: "MS/MS Spectral Analysis, Matching & Scoring Workbench",
      btnLangToggle: "中文",
      btnLangToggleTitle: "Switch to Chinese / 切换为中文界面",
      btnAnalyzeTop: "▶ Analyze / Refresh",
      btnDemoSingle: "Single Demo",
      btnDemoBatch: "Batch Demo",
      btnImport: "Import .mgf / .msp",
      btnResetLayout: "Reset Layout",
      btnResetLayoutTitle: "Restore default 3-column layout and panel sizes",
      btnDocs: "📖 Docs & API",

      dragTitle: "Drag to move module",
      splitterTitle: "Resize column width",
      resizerTitle: "Drag vertically to resize module (double-click to reset)",

      modInput: "Spectrum Input",
      btnAnalyzeBar: "▶ Analyze",
      btnClearInput: "Clear",
      inputPlaceholder: "Paste 1 or more spectra (BEGIN IONS ... END IONS or Name: ... Num Peaks: ...), or drop .mgf / .msp files here...",
      parseWaiting: "Waiting for input...",
      parseSummary: "Parsed {n} spectra ({parts})",
      parseTxtLabel: "Table {n}",

      modCatalog: "Spectrum Catalog",
      btnSwapAB: "Swap A/B",
      btnClearB: "Single Only",
      catalogSearchPlaceholder: "Filter name, formula, m/z...",
      catalogCount: "{shown} / {total}",
      catalogEmptyNone: "Paste MGF / MSP spectra above to begin",
      catalogEmptyFilter: "No spectra match the current filter",
      noPrecursor: "No Prec",
      roleBtnA: "A (Top)",
      roleBtnB: "B (Bot)",

      modPlot: "Spectrum Canvas",
      btnMeasure: "📏 Ruler",
      btnMeasureOn: "📏 Ruler: ON (Pick 2)",
      btnDelete: "✂ Hide Peaks (Click/Drag)",
      btnDeleteOn: "✂ Hide Mode: ON (Click/Drag)",
      btnCopyPng: "Copy PNG",
      btnCopySvg: "Copy SVG",
      btnDlPng: "Save PNG",
      btnDlSvg: "Save SVG",

      labelTheme: "Theme",
      themeClassic: "Classic",
      themeMatch: "Match",
      themeMono: "Mono",
      themeCustom: "Custom",
      labelTol: "Tol (Da)",
      labelTopN: "Top-N",
      labelMz: "m/z",
      autoPlaceholder: "Auto",
      btnResetZoom: "Reset",
      labelAutoY: "Auto Y",
      labelPrec: "Prec (▼)",
      labelPeakFormula: "Peak Formula",
      labelPeakFormulaTitle: "Annotate top candidate molecular formulas directly above Top-N peaks",

      customColorTitle: "Colors",
      colorATitle: "Supports 460nm, 37,99,235, 37 99 235, or 0x2563EB",
      colorBTitle: "Supports 640nm, 220,38,38, 220 38 38, or 0xDC2626",
      colorModLabel: "Mod",
      colorModTitle: "Modified-match color; supports 217,119,6, 217 119 6, 460nm, or 0xD97706",
      spectrumTitle: "Click to pick wavelength color",
      spectrumLabel: "Spectrum",

      modeHintDefault: "Drag to zoom · Double-click to reset · Hover for candidate formulas",
      modeHintMeasure: "Ruler mode: click any two peaks (even across A/B) to show Δm/z and neutral loss",
      modeHintDelete: "Hide mode: click a peak or drag an m/z range to hide (top=A, bottom=B, across=both)",

      pngFallbackTitle: "PNG Preview generated (right-click → Copy Image):",
      btnClose: "Close",

      modAnalysis: "Breakdowns & Scoring Dev",
      tabOverview: "Overview",
      tabPeaks: "Peaks",
      tabFormulas: "Formulas",
      tabCustom: "Custom Score",

      customLangLabel: "Language",
      customNativeLabel: "Native runner.py",
      customNativeTitle: "Send code to local runner.py (127.0.0.1:8767) for native Python / g++ execution",
      btnResetCustomCode: "Reset Template",
      btnRunCustom: "▶ Run Test",
      customScorePlaceholder: "Click \"▶ Run Test\" to evaluate your custom scorer on active A/B peaks. The result syncs into Overview. See Docs & API for details.",
      customRunOk: "Success [{engine}]\nCustom Score: {score}",
      customRunErr: "Error: {error}",

      emptyCanvasHint: "Enter spectra on the left and pick 1 (single) or 2 (mirror), or click \"▶ Analyze / Refresh\"",
      analysisEmpty: "Select spectra to display scores, breakdowns, and metadata.",
      peaksEmpty: "Select both A and B to view peak-by-peak matches, contribution shares, and quick hide actions.",
      formulasEmpty: "Select spectra to batch-predict fragment elemental compositions.",

      pillMode: "Mode: ",
      pillMirror: "Mirror Compare",
      pillSingle: "Single ({fmt})",
      pillActivePeaks: "Active: ",
      pillPrecision: "Precision: ",
      pillPrecisionVal: "{d} dec",
      pillYAxis: "Y-Axis: ",

      roleNameA: "Spectrum A (Top / Query)",
      roleNameB: "Spectrum B (Bottom / Ref)",
      metaUnselected: "{role} not selected",
      metaFmtId: "Format / ID",
      metaFormulaPol: "Formula / Mode",
      metaActivePeaks: "Active Peaks",
      metaActivePeaksVal: "{act} / {total} peaks ({d} decimals)",
      metaInstCe: "Inst / CE",

      cardDetailOpen: "▾ Details",
      cardSubDirect: "{n} direct matches",
      cardSubMod: "{n} shifted matches",
      cardSubRev: "Matched peaks norm only",
      cardSubEntropy: "Explained {a}% / {b}%",
      cardSubNoPrec: "Missing precursor",
      btnCollapse: "Hide",

      bdCosTitle: "Cosine Similarity Breakdown",
      bdCosMatched: "Direct 1-to-1 matched pairs: <strong>{n}</strong> (tol ±{tol} Da, mean err {mean} Da, max {max} Da).",
      bdCosTop2: "Top 2 pairs account for <strong>{pct}%</strong> of the dot product.",
      bdCosTopList: "Top contributing pairs:",

      bdModTitle: "Modified Cosine Breakdown",
      bdModDiff: "Precursor Δm/z = <strong>{diff} Da</strong>.",
      bdModGain: "Added <strong>{mod}</strong> shifted matches on top of {direct} direct matches, gaining <strong>+{gain}</strong> over Cosine.",
      bdModTopList: "Top shifted-match pairs (% of total dot):",
      bdModNone: "No additional shifted-match pairs.",

      bdRevTitle: "Reverse Cosine (A / B) Breakdown",
      bdRevA: "<strong>RevCos(A) = {val}</strong>: excludes <strong>{un}%</strong> unmatched intensity in A (useful for chimeric check).",
      bdRevB: "<strong>RevCos(B) = {val}</strong>: ||B_matched|| = {norm}, unmatched intensity in B is {un}%.",
      bdRevTopUnA: "Top unmatched peaks in A: {list}",
      bdRevTopUnB: "Top unmatched peaks in B: {list}",
      noneText: "None",

      bdEntTitle: "Spectral Entropy Similarity Breakdown",
      bdEntDesc: "Shannon entropies on L1-normalized distributions (∑p = 1): S(A) = {sA}, S(B) = {sB}, merged S(AB) = {sAB}.",
      bdEntNote: "Entropy similarity is more sensitive to low-abundance peak patterns than dot product.",

      bdPrecTitle: "Precursor Δm/z & Jaccard Overlap",
      bdPrecDiff: "Δm/z = {diff} Da ({ppm} ppm).",

      bdCustomTitle: "Custom Score Details",
      bdCustomEngine: "Engine: <strong>{engine}</strong>",
      bdCustomNote: "Active peaks exclude hidden peaks, sorted by m/z with base peak = 100.0.",

      thType: "Type",
      thIntA: "A Int",
      thIntB: "B Int",
      thContrib: "Share%",
      thAction: "Action",
      btnHideA: "Hide A",
      btnHideB: "Hide B",

      formulaGeneric: "Generic CHNOPS",
      formulaParent: "Parent {f}",
      formulaHintSuffix: " · Sorted by |err| · {ms} ms",
      formulaNoHit: "No match within ±{val} {unit}",
      formulaTolLabel: "Tol",
      thSpec: "Spec",
      thInt: "Int",
      thFormulaCand: "Candidate Ion Formula (err / DBE)",

      measureP1Prompt: "<span><strong>📏 Start P1:</strong> Spectrum {side} · m/z <strong>{mz}</strong> ({rel}%) — click peak P2</span>",
      measureClear: "Clear",
      measureLabel: "📏 Ruler: ",
      measureRatio: "Int ratio {ratio}×",
      measureLossHit: "Neutral loss: <strong>{name}</strong> ({err} mDa)",
      measureFormulaHit: "Δmass formulas: {list}",

      hiddenRestoreTitle: "Click to restore this peak",
      hiddenMore: "… ({n} total)",
      hiddenBarLabel: "{n} hidden peak(s):",
      btnRestoreAll: "Restore All",

      ttTagP1: " · [Click as P1]",
      ttTagP2: " · [Click as P2]",
      ttTagDel: " · [Click to hide / drag range]",
      ttTagDirect: " · [Direct match]",
      ttTagMod: " · [Shifted match]",
      ttTagNone: " · [Unmatched]",
      ttSpec: "Spectrum {side}",
      ttRelInt: "Rel. Int",
      ttFormulaLabel: "Formula",
      ttNoFormula: "No formula within ±{tol} Da",

      toastHiddenRange: "Hidden {n} peak(s) in m/z {z1} – {z2}",
      toastAnalyzed: "Parsed spectra, refreshed precursors, and recomputed scores!",
      toastRestoredAll: "Restored all hidden peaks",
      toastMeasureOn: "Ruler mode active: click two peaks to measure Δm/z",
      toastMeasureOff: "Exited ruler mode",
      toastDeleteOn: "Hide mode active: click a peak or drag an m/z range",
      toastDeleteOff: "Exited hide mode; drag-to-zoom restored",
      toastCopyPngOk: "High-res PNG copied to clipboard!",
      toastCopyPngFallback: "PNG preview generated below (right-click to copy)!",
      toastCopyPngFail: "PNG copy failed; please use Save PNG",
      toastCopySvgOk: "SVG vector code copied to clipboard!",
      toastCopySvgFail: "SVG copy failed; please use Save SVG",
      toastDlPng: "Saved {scale}x PNG",
      toastDlSvg: "Saved SVG vector image",
      toastSelectABFirst: "Select both A and B spectra before running custom score",
      toastCustomScore: "Custom Score: {score}",
      toastColorApplied: "Applied {nm}nm ({hex}) to {target}",
      targetA: "Spectrum A",
      targetB: "Spectrum B",
      targetMod: "Modified color",
      toastFilesLoaded: "Imported {files} file(s), parsed {specs} spectra",
      toastLangSwitched: "Switched to English",
      errRunnerFail: "Local runner.py execution failed",
      errNotNumber: "Returned value is not a finite number; check return statement"
    }
  };

  function readInitialLang() {
    try {
      const saved = localStorage.getItem(LANG_KEY) || localStorage.getItem(LEGACY_DOCS_KEY);
      if (saved === "en" || saved === "zh") return saved;
    } catch {
      // ignore storage errors
    }
    return "zh";
  }

  let currentLang = readInitialLang();

  function getLang() {
    return currentLang;
  }

  function setLang(lang) {
    currentLang = lang === "en" ? "en" : "zh";
    try {
      localStorage.setItem(LANG_KEY, currentLang);
      localStorage.setItem(LEGACY_DOCS_KEY, currentLang);
    } catch {
      // ignore storage errors
    }
    document.documentElement.lang = currentLang === "en" ? "en" : "zh-CN";
    document.body.setAttribute("data-lang", currentLang);
    return currentLang;
  }

  function t(key, vars) {
    const table = DICT[currentLang] || DICT.zh;
    let str = Object.prototype.hasOwnProperty.call(table, key)
      ? table[key]
      : (DICT.zh[key] ?? key);
    if (vars) {
      for (const [k, v] of Object.entries(vars)) {
        str = str.replaceAll(`{${k}}`, String(v));
      }
    }
    return str;
  }

  function applyStaticI18n() {
    document.documentElement.lang = currentLang === "en" ? "en" : "zh-CN";
    document.body.setAttribute("data-lang", currentLang);
    document.title = t("pageTitle");

    document.querySelectorAll("[data-i18n]").forEach(el => {
      const key = el.getAttribute("data-i18n");
      el.textContent = t(key);
    });
    document.querySelectorAll("[data-i18n-placeholder]").forEach(el => {
      el.setAttribute("placeholder", t(el.getAttribute("data-i18n-placeholder")));
    });
    document.querySelectorAll("[data-i18n-title]").forEach(el => {
      el.setAttribute("title", t(el.getAttribute("data-i18n-title")));
    });
    document.querySelectorAll(".card-height-resizer").forEach(el => {
      el.setAttribute("title", t("resizerTitle"));
    });
  }

  window.MSSpec.I18N_DICT = DICT;
  window.MSSpec.getLang = getLang;
  window.MSSpec.setLang = setLang;
  window.MSSpec.t = t;
  window.MSSpec.applyStaticI18n = applyStaticI18n;
})();
