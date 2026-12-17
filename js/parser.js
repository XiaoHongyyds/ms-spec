/* ============================================================================
 * 质谱多格式解析器：MGF / MSP / 纯峰表 + 有效数字小数位自适应识别 (js/parser.js)
 * ============================================================================ */
window.MSSpec = window.MSSpec || {};

window.MSSpec.parsePeakTokens = function (line) {
  const out = [];
  const segments = line.split(";");
  for (const seg of segments) {
    const s = seg.trim();
    if (!s) continue;
    const m = s.match(/^(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/);
    if (m) {
      const mzStr = m[1];
      const mz = parseFloat(mzStr);
      const intensity = parseFloat(m[2]);
      if (Number.isFinite(mz) && Number.isFinite(intensity) && intensity > 0) {
        const dotIdx = mzStr.indexOf(".");
        const dec = dotIdx >= 0 ? mzStr.length - dotIdx - 1 : 0;
        out.push({ mz, intensity, dec });
      }
    }
  }
  return out;
};

window.MSSpec.detectMzDecimals = function (rawPeaks, rawPepStr) {
  // 统计该谱图中出现的最大小数位数（如全为 2 位小数则自适应显示 2 位，4 位高精度则显示 4 位）
  let maxDec = 0;
  for (const p of rawPeaks) {
    if (p.dec > maxDec) maxDec = p.dec;
  }
  if (rawPepStr) {
    const m = String(rawPepStr).match(/\d+\.(\d+)/);
    if (m && m[1].length > maxDec) maxDec = m[1].length;
  }
  return Math.max(0, Math.min(4, maxDec));
};

window.MSSpec.finalizeParsedRecord = function (meta, rawPeaks, formatTag, index) {
  if (rawPeaks.length === 0) return null;
  const sorted = rawPeaks.slice().sort((a, b) => a.mz - b.mz);
  const maxInt = Math.max(...sorted.map(p => p.intensity));
  const peaks = sorted.map((p, idx) => ({
    uid: idx,
    mz: p.mz,
    raw: p.intensity,
    rel: maxInt > 0 ? (p.intensity / maxInt) * 100.0 : 0
  }));

  let pepmass = null;
  const rawPep = meta["PEPMASS"] || meta["PRECURSORMZ"] || meta["PRECURSOR_MZ"];
  if (rawPep) {
    const m = String(rawPep).match(/(\d+(?:\.\d+)?)/);
    if (m) pepmass = parseFloat(m[1]);
  }

  const mzDecimals = window.MSSpec.detectMzDecimals(sorted, rawPep);
  const title = meta["NAME"] || meta["TITLE"] || meta["SPECTRUMID"] || `Spectrum #${index + 1}`;
  const basePeak = peaks.reduce((best, cur) => (cur.rel > best.rel ? cur : best), peaks[0]);

  return {
    id: `spec_${index}`,
    index: index + 1,
    format: formatTag,
    title,
    pepmass,
    mzDecimals,
    formula: meta["FORMULA"] || "",
    adduct: meta["ADDUCT"] || meta["PRECURSOR_TYPE"] || "",
    charge: meta["CHARGE"] || "",
    ionMode: meta["ION_MODE"] || meta["IONMODE"] || "",
    inchikey: meta["INCHIKEY"] || "",
    smiles: meta["SMILES"] || "",
    instrument: meta["INSTRUMENT_TYPE"] || meta["INSTRUMENT"] || "",
    ce: meta["COLLISION_ENERGY"] || "",
    spectrumId: meta["SPECTRUMID"] || meta["NIST#"] || meta["DB#"] || "",
    meta,
    peaks,
    basePeakMz: basePeak ? basePeak.mz : null
  };
};

window.MSSpec.parseMultiSpectra = function (rawText) {
  const { parsePeakTokens, finalizeParsedRecord } = window.MSSpec;
  const text = (rawText || "").trim();
  if (!text) return [];

  const lines = text.split(/\r?\n/);
  const results = [];
  let i = 0;

  while (i < lines.length) {
    const trimmed = lines[i].trim();
    if (!trimmed || trimmed.startsWith("#")) {
      i++;
      continue;
    }

    if (/^BEGIN\s+IONS$/i.test(trimmed)) {
      i++;
      const meta = {};
      const peaks = [];
      while (i < lines.length) {
        const l = lines[i].trim();
        i++;
        if (/^END\s+IONS$/i.test(l)) break;
        if (!l || l.startsWith("#")) continue;
        const eq = l.match(/^([A-Za-z0-9_\-\s#]+?)=(.*)$/);
        if (eq && !/^\d/.test(eq[1].trim())) {
          meta[eq[1].trim().toUpperCase()] = eq[2].trim();
          continue;
        }
        const parsed = parsePeakTokens(l);
        if (parsed.length) peaks.push(...parsed);
      }
      const rec = finalizeParsedRecord(meta, peaks, "MGF", results.length);
      if (rec) results.push(rec);
      continue;
    }

    const isMetaLine = l => {
      const mEq = l.match(/^([A-Za-z0-9_\-\s#]+?)=(.*)$/);
      if (mEq && !/^\d/.test(mEq[1].trim())) return { k: mEq[1].trim().toUpperCase(), v: mEq[2].trim() };
      const mCol = l.match(/^([A-Za-z0-9_\-\s#]+?):\s*(.*)$/);
      if (mCol && !/^\d/.test(mCol[1].trim())) return { k: mCol[1].trim().toUpperCase(), v: mCol[2].trim() };
      return null;
    };

    const meta = {};
    const peaks = [];
    let sawPeaks = false;
    let sawHeader = false;

    while (i < lines.length) {
      const l = lines[i].trim();
      if (/^BEGIN\s+IONS$/i.test(l)) break;
      if (!l) {
        i++;
        if (sawPeaks) break;
        continue;
      }
      const kv = isMetaLine(l);
      if (kv) {
        if (sawPeaks && (kv.k === "NAME" || kv.k === "TITLE")) break;
        sawHeader = true;
        if (kv.k !== "NUM PEAKS") {
          meta[kv.k] = meta[kv.k] ? `${meta[kv.k]}; ${kv.v}` : kv.v;
        }
        i++;
        continue;
      }
      const parsed = parsePeakTokens(l);
      if (parsed.length) {
        peaks.push(...parsed);
        sawPeaks = true;
        i++;
        continue;
      }
      i++;
    }

    const rec = finalizeParsedRecord(meta, peaks, sawHeader ? "MSP" : "TXT", results.length);
    if (rec) results.push(rec);
  }

  return results;
};
