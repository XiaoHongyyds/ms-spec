/* ============================================================================
 * 自定义打分函数沙箱与本地原生 Python / C++ 桥接执行器 (js/custom-scorer.js)
 * ============================================================================ */
window.MSSpec = window.MSSpec || {};

window.MSSpec.transpilePythonToJs = function (pyCode) {
  // 轻量 Python 算法子集转 JS（支持常见 def / for / if-elif-else / list comp / math）
  const lines = pyCode.replace(/\r\n/g, "\n").split("\n");
  const jsLines = [];
  const indentStack = [0];

  const exprConv = expr => {
    let e = expr.trim();
    // 生成器求和: sum(expr for x in iter) -> (iter).reduce((__a, x) => __a + (expr), 0)
    e = e.replace(/\bsum\(\s*([^()]+?)\s+for\s+([A-Za-z_]\w*)\s+in\s+([^()]+?)\s*\)/g, "($3).reduce((__a, $2) => __a + ($1), 0)");
    // 列表推导: [expr for x in iter] -> iter.map(x => expr)
    e = e.replace(/\[([^\[\]]+?)\s+for\s+([A-Za-z_]\w*)\s+in\s+([^\[\]]+?)\]/g, "($3).map($2 => $1)");
    // 先转换成员运算 (not in / in)，再处理逻辑非 (not)
    e = e.replace(/([A-Za-z_]\w*)\s+not\s+in\s+([A-Za-z_]\w*)/g, "!$2.has($1)");
    e = e.replace(/([A-Za-z_]\w*)\s+in\s+([A-Za-z_]\w*)/g, "$2.has($1)");
    e = e.replace(/\band\b/g, "&&").replace(/\bor\b/g, "||").replace(/\bnot\s+/g, "!");
    e = e.replace(/\bNone\b/g, "null").replace(/\bTrue\b/g, "true").replace(/\bFalse\b/g, "false");
    e = e.replace(/math\.sqrt\(/g, "Math.sqrt(").replace(/math\.log\(/g, "Math.log(")
         .replace(/math\.pow\(/g, "Math.pow(").replace(/math\.exp\(/g, "Math.exp(");
    e = e.replace(/\babs\(/g, "Math.abs(").replace(/\bmin\(/g, "Math.min(").replace(/\bmax\(/g, "Math.max(");
    e = e.replace(/\blen\(([^)]+)\)/g, "($1).length");
    e = e.replace(/\bsum\(([^)]+)\)/g, "($1).reduce((__a, __b) => __a + __b, 0)");
    e = e.replace(/\bset\(\)/g, "new Set()");
    e = e.replace(/\.append\(/g, ".push(").replace(/\.add\(/g, ".add(");
    e = e.replace(/([A-Za-z_]\w*)\.sort\(reverse\s*=\s*true\)/gi, "$1.sort((__x, __y) => Array.isArray(__x) ? __y[0] - __x[0] : __y - __x)");
    e = e.replace(/([A-Za-z_]\w*)\.sort\(\)/g, "$1.sort((__x, __y) => __x - __y)");
    // Ternary: A if cond else B
    e = e.replace(/^(.+?)\s+if\s+(.+?)\s+else\s+(.+)$/, "($2 ? $1 : $3)");
    // Python tuple literal (a, b, c) inside push -> [a, b, c]
    e = e.replace(/\.push\(\(([^)]+)\)\)/g, ".push([$1])");
    return e;
  };

  for (let raw of lines) {
    const noComment = raw.replace(/#.*$/, "");
    if (!noComment.trim()) continue;
    const indent = noComment.match(/^\s*/)[0].length;
    const stmt = noComment.trim();

    while (indent < indentStack[indentStack.length - 1]) {
      indentStack.pop();
      jsLines.push("  ".repeat(indentStack.length) + "}");
    }

    if (stmt.startsWith("def ")) {
      const m = stmt.match(/^def\s+([A-Za-z_]\w*)\s*\(([^)]*)\)\s*:/);
      if (m) {
        jsLines.push(`function ${m[1]}(${m[2]}) {`);
        indentStack.push(indent + 4);
        continue;
      }
    }

    const pad = "  ".repeat(indentStack.length);
    if (/^for\s+/.test(stmt) && stmt.endsWith(":")) {
      const mEnum = stmt.match(/^for\s+([A-Za-z_]\w*)\s*,\s*([A-Za-z_]\w*)\s+in\s+enumerate\(([^)]+)\)\s*:$/);
      const mUnpack = stmt.match(/^for\s+([A-Za-z_]\w*(?:\s*,\s*[A-Za-z_]\w*)+)\s+in\s+([^:]+):$/);
      const mSimple = stmt.match(/^for\s+([A-Za-z_]\w*)\s+in\s+([^:]+):$/);
      if (mEnum) {
        jsLines.push(`${pad}for (let ${mEnum[1]} = 0; ${mEnum[1]} < ${mEnum[3]}.length; ${mEnum[1]}++) { const ${mEnum[2]} = ${mEnum[3]}[${mEnum[1]}];`);
      } else if (mUnpack) {
        jsLines.push(`${pad}for (const [${mUnpack[1]}] of ${exprConv(mUnpack[2])}) {`);
      } else if (mSimple) {
        jsLines.push(`${pad}for (const ${mSimple[1]} of ${exprConv(mSimple[2])}) {`);
      }
      indentStack.push(indent + 4);
    } else if (/^elif\s+/.test(stmt) && stmt.endsWith(":")) {
      jsLines.push(`${pad}} else if (${exprConv(stmt.slice(4, -1))}) {`);
      indentStack.push(indent + 4);
    } else if (stmt === "else:") {
      jsLines.push(`${pad}} else {`);
      indentStack.push(indent + 4);
    } else if (/^if\s+/.test(stmt) && stmt.endsWith(":")) {
      jsLines.push(`${pad}if (${exprConv(stmt.slice(3, -1))}) {`);
      indentStack.push(indent + 4);
    } else if (stmt.startsWith("return ")) {
      jsLines.push(`${pad}return ${exprConv(stmt.slice(7))};`);
    } else {
      const assign = stmt.match(/^([A-Za-z_]\w*)\s*=\s*(.+)$/);
      if (assign && !stmt.includes("==")) {
        jsLines.push(`${pad}var ${assign[1]} = ${exprConv(assign[2])};`);
      } else {
        jsLines.push(`${pad}${exprConv(stmt)};`);
      }
    }
  }
  while (indentStack.length > 1) {
    indentStack.pop();
    jsLines.push("  ".repeat(indentStack.length) + "}");
  }
  return jsLines.join("\n");
};

window.MSSpec.transpileCppToJs = function (cppCode) {
  // 轻量 C++ 算法子集转 JS（支持标准 vector<Peak> / std::math / for 循环）
  let s = cppCode.replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
  s = s.replace(/double\s+score_pair\s*\([^)]*\)\s*\{/, "function score_pair(peaks_a, peaks_b, prec_a, prec_b, tol) {");
  s = s.replace(/std::vector<\s*bool\s*>\s+(\w+)\s*\(\s*([^,]+)\s*,\s*(true|false)\s*\)\s*;/g, "let $1 = new Array($2).fill($3);");
  s = s.replace(/std::vector<[^>]+>\s+(\w+)\s*;/g, "let $1 = [];");
  s = s.replace(/for\s*\(\s*const\s+auto&\s+(\w+)\s*:\s*([^)]+)\)/g, "for (const $1 of $2)");
  s = s.replace(/for\s*\(\s*(?:size_t|int|auto)\s+/g, "for (let ");
  s = s.replace(/\(\s*int\s*\)/g, "");
  s = s.replace(/\b(?:const\s+)?(?:double|float|int|size_t|bool|auto)\s+/g, "let ");
  s = s.replace(/std::(?:fabs|abs)\(/g, "Math.abs(")
       .replace(/std::sqrt\(/g, "Math.sqrt(")
       .replace(/std::pow\(/g, "Math.pow(")
       .replace(/std::log\(/g, "Math.log(")
       .replace(/std::min\(/g, "Math.min(")
       .replace(/std::max\(/g, "Math.max(");
  s = s.replace(/\.size\(\)/g, ".length").replace(/\.push_back\(/g, ".push(");
  return s;
};

window.MSSpec.evaluateCustomScore = async function (lang, code, pa, pb, precA, precB, tol, useLocalRunner) {
  const peaksA = pa.map(p => ({ mz: p.mz, intensity: p.rel }));
  const peaksB = pb.map(p => ({ mz: p.mz, intensity: p.rel }));

  if (useLocalRunner) {
    const resp = await fetch(window.MSSpec.DEFAULT_SETTINGS.localRunnerUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        lang,
        code,
        peaks_a: peaksA,
        peaks_b: peaksB,
        prec_a: precA,
        prec_b: precB,
        tol
      })
    });
    const data = await resp.json();
    if (!resp.ok || data.error) {
      throw new Error(data.error || (window.MSSpec.t ? window.MSSpec.t("errRunnerFail") : "本地 runner.py 执行失败"));
    }
    return { score: Number(data.score), engine: `Native ${lang.toUpperCase()} (runner.py)` };
  }

  let jsBody = code;
  if (lang === "python") jsBody = window.MSSpec.transpilePythonToJs(code);
  else if (lang === "cpp") jsBody = window.MSSpec.transpileCppToJs(code);

  const fn = new Function(
    "peaks_a", "peaks_b", "prec_a", "prec_b", "tol",
    `"use strict";\n${jsBody}\nreturn score_pair(peaks_a, peaks_b, prec_a, prec_b, tol);`
  );
  const val = fn(peaksA, peaksB, precA ?? -1, precB ?? -1, tol);
  if (!Number.isFinite(Number(val))) {
    throw new Error(window.MSSpec.t ? window.MSSpec.t("errNotNumber") : "函数返回值不是有效数值，请检查 return 语句");
  }
  return { score: Number(val), engine: `Browser ${lang.toUpperCase()} Sandbox` };
};
