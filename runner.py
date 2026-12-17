#!/usr/bin/env python3
"""
可选的本地原生 Python / C++ (g++) 打分函数执行桥 (监听 127.0.0.1:8767)
配合网页右侧「自定义打分 -> 勾选 原生 runner.py」使用，可直接调用本机 NumPy / SciPy / g++。
"""
import json
import math
import os
import subprocess
import tempfile
from http.server import BaseHTTPRequestHandler, HTTPServer


CPP_HARNESS = r"""
#include <algorithm>
#include <cmath>
#include <iomanip>
#include <iostream>
#include <set>
#include <sstream>
#include <string>
#include <vector>

struct Peak {
    double mz;
    double intensity;
};

// --- USER CODE ---
{USER_CODE}
// -----------------

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);
    double prec_a = -1.0, prec_b = -1.0, tol = 0.02;
    size_t na = 0, nb = 0;
    if (!(std::cin >> prec_a >> prec_b >> tol >> na >> nb)) return 1;
    std::vector<Peak> peaks_a(na), peaks_b(nb);
    for (size_t i = 0; i < na; ++i) std::cin >> peaks_a[i].mz >> peaks_a[i].intensity;
    for (size_t j = 0; j < nb; ++j) std::cin >> peaks_b[j].mz >> peaks_b[j].intensity;
    double res = score_pair(peaks_a, peaks_b, prec_a, prec_b, tol);
    std::cout << std::setprecision(12) << res << "\n";
    return 0;
}
"""


def run_python_native(code, peaks_a, peaks_b, prec_a, prec_b, tol):
    ns = {"math": math}
    exec(code, ns)
    if "score_pair" not in ns or not callable(ns["score_pair"]):
        raise ValueError("未找到 def score_pair(peaks_a, peaks_b, prec_a, prec_b, tol)")
    return float(ns["score_pair"](peaks_a, peaks_b, prec_a, prec_b, tol))


def run_cpp_native(code, peaks_a, peaks_b, prec_a, prec_b, tol):
    with tempfile.TemporaryDirectory() as tmpdir:
        cpp_path = os.path.join(tmpdir, "scorer.cpp")
        bin_path = os.path.join(tmpdir, "scorer")
        with open(cpp_path, "w", encoding="utf-8") as f:
            f.write(CPP_HARNESS.replace("{USER_CODE}", code))
        comp = subprocess.run(
            ["g++", "-O2", "-std=c++17", cpp_path, "-o", bin_path],
            capture_output=True, text=True, timeout=15
        )
        if comp.returncode != 0:
            raise RuntimeError(f"g++ 编译失败:\n{comp.stderr}")

        lines = [
            f"{prec_a if prec_a is not None else -1.0} {prec_b if prec_b is not None else -1.0} {tol} {len(peaks_a)} {len(peaks_b)}"
        ]
        for p in peaks_a:
            lines.append(f"{p['mz']} {p['intensity']}")
        for p in peaks_b:
            lines.append(f"{p['mz']} {p['intensity']}")
        proc = subprocess.run(
            [bin_path], input="\n".join(lines), capture_output=True, text=True, timeout=5
        )
        if proc.returncode != 0:
            raise RuntimeError(f"C++ 运行失败:\n{proc.stderr}")
        return float(proc.stdout.strip().splitlines()[-1])


class EvalHandler(BaseHTTPRequestHandler):
    def _send_json(self, status, obj):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self._send_json(200, {"ok": True})

    def do_POST(self):
        if self.path != "/eval":
            self._send_json(404, {"error": "Not found"})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            payload = json.loads(self.rfile.read(length).decode("utf-8"))
            lang = payload.get("lang", "python")
            code = payload.get("code", "")
            pa = payload.get("peaks_a", [])
            pb = payload.get("peaks_b", [])
            prec_a = payload.get("prec_a")
            prec_b = payload.get("prec_b")
            tol = float(payload.get("tol", 0.02))

            if lang == "python":
                score = run_python_native(code, pa, pb, prec_a, prec_b, tol)
            elif lang == "cpp":
                score = run_cpp_native(code, pa, pb, prec_a, prec_b, tol)
            else:
                raise ValueError(f"原生桥仅支持 python / cpp，收到: {lang}")
            self._send_json(200, {"score": score})
        except Exception as e:
            self._send_json(400, {"error": str(e)})


if __name__ == "__main__":
    addr = ("127.0.0.1", 8767)
    print(f"Native scoring runner listening on http://{addr[0]}:{addr[1]}/eval (Ctrl+C to stop)")
    HTTPServer(addr, EvalHandler).serve_forever()
