/* ============================================================================
 * 质谱多格式解析器：兼容多条 MGF + 多条 MSP + 纯峰表 (js/parser.js)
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
      const mz = parseFloat(m[1]);
      const intensity = parseFloat(m[2]);
      if (Number.isFinite(mz) && Number.isFinite(intensity) && intensity > 0) {
        out.push({ mz, intensity });
      }
    }
  }
  return out;
};

window.MSSpec.finalizeParsedRecord = function (meta, rawPeaks, formatTag, index) {
  if (rawPeaks.length === 0) return null;
  const sorted = rawPeaks.slice().sort((a, b) => a.mz - b.mz);
  const maxInt = Math.max(...sorted.map(p => p.intensity));
  const peaks = sorted.map(p => ({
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

  const title = meta["NAME"] || meta["TITLE"] || meta["SPECTRUMID"] || `Spectrum #${index + 1}`;
  const basePeak = peaks.reduce((best, cur) => (cur.rel > best.rel ? cur : best), peaks[0]);

  return {
    id: `spec_${index}_${Math.random().toString(36).slice(2, 7)}`,
    index: index + 1,
    format: formatTag,
    title,
    pepmass,
    formula: meta["FORMULA"] || "",
    adduct: meta["ADDUCT"] || meta["PRECURSOR_TYPE"] || "",
    charge: meta["CHARGE"] || "",
    ionMode: meta["ION_MODE"] || meta["IONMODE"] || "",
    inchikey: meta["INCHIKEY"] || "",
    smiles: meta["SMILES"] || "",
    instrument: meta["INSTRUMENT_TYPE"] || meta["INSTRUMENT"] || "",
    ce: meta["COLLISION_ENERGY"] || "",
    spectrumId: meta["SPECTRUMID"] || meta["NIST#"] || meta["DB#"] || "",
    comments: meta["COMMENTS"] || "",
    meta,
    peaks,
    maxInt,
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
