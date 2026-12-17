/* ============================================================================
 * 用户默认配置、示例质谱库与自定义打分函数模板 (js/config.js)
 * ============================================================================ */
window.MSSpec = window.MSSpec || {};

window.MSSpec.DEFAULT_SETTINGS = {
  toleranceDa: 0.02,
  topNLabels: 8,
  defaultTheme: "classic",
  autoScaleY: true,
  showPrecursorMarker: true,
  customColors: {
    a: "#2563eb",
    b: "#dc2626",
    mod: "#d97706"
  },
  pngExportScale: 3,
  svgWidth: 980,
  svgHeightSingle: 400,
  svgHeightMirror: 585,
  localRunnerUrl: "http://127.0.0.1:8767/eval"
};

window.MSSpec.PRESET_THEMES = {
  classic: {
    a: "#2563eb", aMatch: "#2563eb", aMod: "#2563eb",
    b: "#dc2626", bMatch: "#dc2626", bMod: "#dc2626",
    axis: "#0f172a"
  },
  match: {
    a: "#94a3b8", aMatch: "#047857", aMod: "#d97706",
    b: "#94a3b8", bMatch: "#047857", bMod: "#d97706",
    axis: "#0f172a"
  },
  mono: {
    a: "#0f172a", aMatch: "#0f172a", aMod: "#0f172a",
    b: "#475569", bMatch: "#475569", bMod: "#475569",
    axis: "#0f172a"
  }
};

window.MSSpec.CUSTOM_SCORE_TEMPLATES = {
  python: `# 输入:
#   peaks_a, peaks_b: 列表，每个元素为字典 {"mz": float, "intensity": float} (已按 mz 升序，最高峰=100.0)
#   prec_a, prec_b: 前体 m/z (可能为 None)
#   tol: 质量容差 (Da)
# 返回: float 相似度得分 (如 0.0 ~ 1.0)
def score_pair(peaks_a, peaks_b, prec_a, prec_b, tol):
    # 示例: 平方根加权 (Sqrt-weighted) Greedy Cosine
    cands = []
    for i, pa in enumerate(peaks_a):
        for j, pb in enumerate(peaks_b):
            if abs(pa["mz"] - pb["mz"]) <= tol:
                wa = math.sqrt(pa["intensity"])
                wb = math.sqrt(pb["intensity"])
                cands.append((wa * wb, i, j))
    cands.sort(reverse=True)
    used_a = set()
    used_b = set()
    dot = 0.0
    for prod, i, j in cands:
        if i not in used_a and j not in used_b:
            used_a.add(i)
            used_b.add(j)
            dot += prod
    norm_a = math.sqrt(sum(p["intensity"] for p in peaks_a))
    norm_b = math.sqrt(sum(p["intensity"] for p in peaks_b))
    return dot / (norm_a * norm_b) if (norm_a > 0 and norm_b > 0) else 0.0`,

  cpp: `// 输入:
//   peaks_a, peaks_b: std::vector<Peak>，每个 Peak 含 .mz 与 .intensity (最高峰=100.0)
//   prec_a, prec_b: 前体 m/z (无前体时为 -1.0)
//   tol: 质量容差 (Da)
// 返回: double 相似度得分
double score_pair(const std::vector<Peak>& peaks_a, const std::vector<Peak>& peaks_b, double prec_a, double prec_b, double tol) {
    // 示例: 平方根加权匹配得分 (仅统计 1-to-1 最近峰)
    double dot = 0.0;
    double sum_a = 0.0;
    double sum_b = 0.0;
    for (const auto& pa : peaks_a) sum_a += pa.intensity;
    for (const auto& pb : peaks_b) sum_b += pb.intensity;

    std::vector<bool> used_b(peaks_b.size(), false);
    for (size_t i = 0; i < peaks_a.size(); ++i) {
        int best_j = -1;
        double best_err = tol + 1.0;
        for (size_t j = 0; j < peaks_b.size(); ++j) {
            if (used_b[j]) continue;
            double err = std::fabs(peaks_a[i].mz - peaks_b[j].mz);
            if (err <= tol && err < best_err) {
                best_err = err;
                best_j = (int)j;
            }
        }
        if (best_j >= 0) {
            used_b[best_j] = true;
            dot += std::sqrt(peaks_a[i].intensity) * std::sqrt(peaks_b[best_j].intensity);
        }
    }
    double denom = std::sqrt(sum_a) * std::sqrt(sum_b);
    return denom > 0.0 ? dot / denom : 0.0;
}`,

  js: `// 输入:
//   peaks_a, peaks_b: [{ mz, intensity }, ...] (最高峰=100.0，已过滤隐去峰)
//   prec_a, prec_b: 前体 m/z (可能为 null)
//   tol: 质量容差 (Da)
function score_pair(peaks_a, peaks_b, prec_a, prec_b, tol) {
  // 示例: Jaccard * sqrt(Cosine) 复合打分
  const usedB = new Set();
  let dot = 0, normA = 0, normB = 0, matched = 0;
  for (const p of peaks_a) normA += p.intensity * p.intensity;
  for (const p of peaks_b) normB += p.intensity * p.intensity;
  for (const pa of peaks_a) {
    let bestJ = -1, bestProd = -1;
    for (let j = 0; j < peaks_b.length; j++) {
      if (!usedB.has(j) && Math.abs(pa.mz - peaks_b[j].mz) <= tol) {
        const prod = pa.intensity * peaks_b[j].intensity;
        if (prod > bestProd) { bestProd = prod; bestJ = j; }
      }
    }
    if (bestJ >= 0) { usedB.add(bestJ); dot += bestProd; matched++; }
  }
  const cos = (normA > 0 && normB > 0) ? dot / (Math.sqrt(normA) * Math.sqrt(normB)) : 0;
  const jaccard = matched / (peaks_a.length + peaks_b.length - matched || 1);
  return 0.7 * cos + 0.3 * jaccard;
}`
};

window.MSSpec.DEMO_SINGLE_MGF = `BEGIN IONS
TITLE=CHIMERA_01 | kaggle_casmi2026/gnps | CASMI26_GNPS_RG10_ROW37120
SPECTRUMID=CASMI26_GNPS_RG10_ROW37120
PEPMASS=447.1380
CHARGE=1+
ADDUCT=[M+H]+
NAME=Nesbuvir [Chimeric]
FORMULA=C22H23FN2O5S
44.0494 0.05427
58.0285 0.08887
70.0648 0.1654
106.0648 0.04351
123.0236 0.20007
173.5216 0.0583
186.0119 0.07997
223.0797 0.0575
224.0866 0.04489
227.0383 0.06517
228.0341 0.14104
229.0537 0.10001
235.0793 0.07204
236.0872 0.06988
237.0955 0.06093
238.1032 0.06645
244.0650 0.28443
245.0606 0.08088
250.1028 0.31367
252.1183 0.40568
254.0497 0.06471
264.0817 0.09152
265.0863 0.04198
268.1135 0.08469
280.1304 0.13557
285.1391 0.05868
295.0906 0.04877
300.1235 0.08505
308.1319 0.07142
318.1450 0.06057
321.1243 0.05104
331.1066 0.05044
333.1245 0.08244
340.1558 0.14764
348.0972 0.06725
356.1100 0.13224
359.1404 0.15609
368.1064 0.0928
369.1157 0.11605
377.1520 0.29524
386.1168 0.05586
404.1292 0.56213
422.1389 0.06316
447.1370 1.0
447.1704 0.57613
END IONS`;

window.MSSpec.DEMO_BATCH_TEXT = `${window.MSSpec.DEMO_SINGLE_MGF}

Name: PI4KIII beta inhibitor 3 (Pure NIST26 Ref B)
NIST#: 4728133
Formula: C22H22N8OS
InChIKey: UWTRKIJAGTTXNM-UHFFFAOYSA-N
Precursor_type: [M+H]+
PrecursorMZ: 447.1710
Instrument_type: HCD
Collision_energy: NCE=40%
Num Peaks: 19
223.0793 47.0
224.0870 13.0
235.0795 16.0
236.0873 79.0
237.0950 28.0
238.1028 24.0
244.0649 17.0
250.1027 298.0
252.1184 261.0
264.0819 36.0
268.1133 49.0
280.1333 11.0
308.1330 22.0
340.1544 103.0
356.1072 15.0
359.1394 128.0
377.1499 126.0
404.1286 588.0
447.1710 999.0

Name: Nesbuvir (Pure NIST26 Ref A)
NIST#: 4353257
Formula: C22H23FN2O5S
InChIKey: WTDWVLJJJOTABN-UHFFFAOYSA-N
Precursor_type: [M+H]+
PrecursorMZ: 447.1384
Instrument_type: HCD
Collision_energy: NCE=54% 50eV
Num Peaks: 17
58.0288 235.4
123.0242 999.0
186.0121 71.0
227.0385 65.0
228.0344 148.0
229.0540 105.0
244.0652 240.0
245.0609 78.0
265.0866 44.0
285.1395 62.0
295.0910 51.0
300.1238 88.0
333.1249 85.0
368.1068 96.0
369.1160 120.0
422.1392 67.0
447.1384 820.0

Name: Caffeine (2-Decimal Low-Res Demo)
Formula: C8H10N4O2
Precursor_type: [M+H]+
PrecursorMZ: 195.09
Num Peaks: 6
83.06 55
110.07 140
123.04 82
138.07 620
167.08 45
195.09 999`;
