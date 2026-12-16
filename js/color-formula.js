/* ============================================================================
 * 颜色格式解析（光谱波长 nm / RGB / 0xFFFFFF / #FFFFFF）与化学分子式下标格式化
 * ============================================================================ */
window.MSSpec = window.MSSpec || {};

window.MSSpec.escapeXml = function (str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
};

/** 可见光波长 (380-780 nm) 转换为 #rrggbb 颜色（Dan Bruton 近似光谱色模型） */
window.MSSpec.wavelengthToHex = function (nm) {
  const w = Math.max(380, Math.min(780, Number(nm)));
  let r = 0, g = 0, b = 0;
  if (w >= 380 && w < 440) {
    r = -(w - 440) / (440 - 380); g = 0; b = 1;
  } else if (w >= 440 && w < 490) {
    r = 0; g = (w - 440) / (490 - 440); b = 1;
  } else if (w >= 490 && w < 510) {
    r = 0; g = 1; b = -(w - 510) / (510 - 490);
  } else if (w >= 510 && w < 580) {
    r = (w - 510) / (580 - 510); g = 1; b = 0;
  } else if (w >= 580 && w < 645) {
    r = 1; g = -(w - 645) / (645 - 580); b = 0;
  } else if (w >= 645 && w <= 780) {
    r = 1; g = 0; b = 0;
  }

  let factor = 1.0;
  if (w >= 380 && w < 420) factor = 0.3 + 0.7 * (w - 380) / (420 - 380);
  else if (w >= 701 && w <= 780) factor = 0.3 + 0.7 * (780 - w) / (780 - 700);

  const gamma = 0.80;
  const toByte = c => (c === 0 ? 0 : Math.max(0, Math.min(255, Math.round(255 * Math.pow(c * factor, gamma)))));
  return "#" + [toByte(r), toByte(g), toByte(b)].map(x => x.toString(16).padStart(2, "0")).join("");
};

/** 解析 485nm / rgb(r,g,b) / r,g,b / 0xFFFFFF / #FFFFFF / FFFFFF */
window.MSSpec.parseColorInput = function (raw) {
  const s = (raw || "").trim();
  if (!s) return null;

  const nmMatch = s.match(/^(?:光谱\s*|λ\s*=?\s*|nm\s*:?\s*)?(\d{3}(?:\.\d+)?)\s*(?:nm)?$/i);
  if (nmMatch && /nm|光谱|λ/i.test(s)) {
    const val = parseFloat(nmMatch[1]);
    if (val >= 380 && val <= 780) return window.MSSpec.wavelengthToHex(val);
  }

  const hexMatch = s.match(/^(?:0x|#)?([0-9a-fA-F]{6}|[0-9a-fA-F]{3})$/);
  if (hexMatch) {
    let h = hexMatch[1];
    if (h.length === 3) h = h.split("").map(c => c + c).join("");
    return "#" + h.toLowerCase();
  }

  const rgbMatch = s.match(/^(?:rgb\s*\(\s*)?(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})\s*\)?$/i);
  if (rgbMatch) {
    const nums = [rgbMatch[1], rgbMatch[2], rgbMatch[3]].map(n => Math.max(0, Math.min(255, parseInt(n, 10))));
    return "#" + nums.map(x => x.toString(16).padStart(2, "0")).join("");
  }

  return null;
};

/** 切分化学分子式中的数字下标（仅元素字母或括号后的数字下标） */
window.MSSpec.tokenizeFormula = function (formula) {
  const f = (formula || "").trim();
  if (!f) return [];
  const tokens = [];
  const re = /([A-Za-z\)\]]+)(\d+)|([A-Za-z0-9\+\-\(\)\[\]·\s]+)/g;
  let m;
  while ((m = re.exec(f)) !== null) {
    if (m[1] && m[2]) {
      tokens.push({ text: m[1], sub: false });
      tokens.push({ text: m[2], sub: true });
    } else if (m[3]) {
      tokens.push({ text: m[3], sub: false });
    }
  }
  return tokens;
};

/** 生成 HTML 带 Times New Roman 与 <sub> 下标的分子式 */
window.MSSpec.formatFormulaHtml = function (formula) {
  const esc = window.MSSpec.escapeXml;
  const toks = window.MSSpec.tokenizeFormula(formula);
  if (!toks.length) return "—";
  return `<span class="chem-formula">${toks.map(tk =>
    tk.sub ? `<sub>${esc(tk.text)}</sub>` : esc(tk.text)
  ).join("")}</span>`;
};

/** 生成 SVG 内置 Times New Roman 与 dy 下标的 <tspan> 序列 */
window.MSSpec.formatFormulaSvgTspans = function (formula, fontSize = 15, subSize = 10.8) {
  const esc = window.MSSpec.escapeXml;
  const toks = window.MSSpec.tokenizeFormula(formula);
  if (!toks.length) return "";
  let out = `<tspan font-family="'Times New Roman', Times, serif" font-weight="700" font-size="${fontSize}">`;
  let inSub = false;
  for (const tk of toks) {
    if (tk.sub && !inSub) {
      out += `<tspan dy="3.3" font-size="${subSize}">`;
      inSub = true;
    } else if (!tk.sub && inSub) {
      out += `</tspan><tspan dy="-3.3" font-size="${fontSize}">`;
      inSub = false;
    }
    out += esc(tk.text);
  }
  if (inSub) out += `</tspan><tspan dy="-3.3" font-size="${fontSize}"> </tspan>`;
  out += `</tspan>`;
  return out;
};
