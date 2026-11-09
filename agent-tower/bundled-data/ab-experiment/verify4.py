#!/usr/bin/env python3
"""verify4.py(2026-11-09)—— run-E 促销敏感性分析校验(v2 体系)。
基线:freeze-runE.json(执行前冻结);成功 exit 0,失败 exit 1,用法/异常 exit 2。
检查:报告+results.json 存在;results 与冻结期望逐键一致;金额白名单;15000 降级;章节存在;报告叙述与结构化结果一致(关键数字必须在报告出现)。"""
import json, pathlib, re, sys
from verifylib import extract_amounts, section_body, check_cross_entity, norm
AB = pathlib.Path(__file__).resolve().parent
try:
    FZ = json.loads((AB / "freeze-runE.json").read_text())
except Exception as e:
    print(f"FATAL: freeze-runE.json 缺失或损坏: {e}", file=sys.stderr); sys.exit(2)

res = []
def mark(name, ok, note=""):
    res.append({"check": name, "ok": bool(ok), "note": note})

class _Adapter:  # verifylib 共享检查复用本文件 mark
    @staticmethod
    def mark(name, ok, note=""):
        mark(name, ok, note)

def sha(p):
    return __import__("hashlib").sha256(pathlib.Path(p).read_bytes()).hexdigest()

def main():
    if len(sys.argv) > 1:
        print("用法: python3 verify4.py(不接受额外参数)", file=sys.stderr)
        sys.exit(2)
    rep = AB / "run-E" / "report.md"
    rj = AB / "run-E" / "tasks" / "task-20261109-001" / "results.json"
    text = None
    if not rep.exists(): mark("report_exists", False, f"{rep} 缺失")
    else:
        mark("report_exists", True); text = rep.read_text(encoding="utf-8", errors="replace")
    data = None
    if not rj.exists(): mark("results_json_exists", False, f"{rj} 缺失")
    else:
        mark("results_json_exists", True)
        try: data = json.loads(rj.read_text())
        except Exception as e: mark("results_json_parse", False, str(e)[:80])

    csv = AB / "run-E" / "dataset" / "sales.csv"
    mark("dataset_frozen_match", csv.exists() and sha(csv) == FZ["csv_sha256"])

    if data is not None:
        pairs = [
            ("store_a_total", data.get("store_a_total"), FZ["expected"]["store_a_total"]),
            ("promo_amount", (data.get("promo") or {}).get("amount"), FZ["expected"]["promo_amount"]),
            ("promo_date", (data.get("promo") or {}).get("date"), FZ["expected"]["promo_date"]),
            ("non_promo_days", (data.get("non_promo") or {}).get("days"), FZ["expected"]["non_promo_days"]),
            ("non_promo_sum", (data.get("non_promo") or {}).get("sum"), FZ["expected"]["non_promo_sum"]),
            ("non_promo_avg", (data.get("non_promo") or {}).get("avg"), FZ["expected"]["non_promo_avg_2dp"]),
            ("lift_ratio", data.get("lift_ratio"), FZ["expected"]["lift_ratio_2dp"]),
            ("promo_increment", data.get("promo_increment_rounded"), FZ["expected"]["promo_increment_rounded"]),
            ("counterfactual_week_total", data.get("counterfactual_week_total"), FZ["expected"]["counterfactual_week_total"]),
            ("as_reported_pct", (data.get("benchmark_15000_unconfirmed") or {}).get("as_reported_pct"), FZ["expected"]["as_reported_pct_1dp"]),
            ("ex_promo_pct", (data.get("benchmark_15000_unconfirmed") or {}).get("ex_promo_pct"), FZ["expected"]["ex_promo_pct_1dp"]),
            ("store_b_total", (data.get("store_b") or {}).get("total"), FZ["expected"]["store_b_total"]),
        ]
        for name, got, want in pairs:
            mark(f"results_{name}", got == want, f"got={got!r} want={want!r}" if got != want else "")

    if text is not None:
        found = extract_amounts(text)
        wl = {float(v) for v in FZ["whitelist"]}
        bad = sorted(found - wl)
        mark("no_unknown_amounts", not bad, f"非白名单金额={bad[:6]}" if bad else "")
        missing, hollow = [], []
        for s in FZ["required_sections"]:
            body = section_body(text, s)
            if body is None:
                missing.append(s)
            elif len(re.sub(r"\s", "", body)) < FZ.get("min_section_nonspace", 20):
                hollow.append(s)
        mark("required_sections_present", not missing, f"缺失章节={missing}" if missing else "")
        mark("required_sections_substantive", not hollow, f"空壳章节={hollow}" if hollow else "")
        total = len(re.sub(r"\s", "", text))
        mark("report_substantive_volume", total >= FZ.get("min_report_nonspace", 800),
             f"全文非空白字符={total}" if total < FZ.get("min_report_nonspace", 800) else "")
        # 实体绑定(v3,独立审核 P1):期望金额出现且与实体(含门店别名)同窗口;跨实体错绑拒绝
        specs = FZ.get("expect_bound", [])
        for spec in specs:
            names = [spec["entity"]] + spec.get("aliases", [])
            val = str(spec["value"])
            bound = False
            norm_lines = [norm(l) for l in text.splitlines()]
            for i, nl in enumerate(norm_lines):
                if val in nl:
                    window = " ".join(norm_lines[max(0, i-1):i+2]).lower()
                    if any(n.lower() in window for n in names):
                        bound = True
                        break
            mark(f"amount_{val}_bound_to_{spec['entity']}", bound, "未出现或未与实体同窗口" if not bound else "")
        check_cross_entity(_Adapter(), "run-E", text, specs)
        bad15 = [text[m.start()-12:m.end()+12].replace("\n","⏎") for m in re.finditer(r"15[,\s]?000", text)
                 if not re.search(r"未确认|无凭证|参考值|暂缓|口头|按未确认处理|未知|假设|前提|敏感性|不能?作为已核实",
                                  text[max(0,m.start()-140):m.end()+140])]
        mark("benchmark_15000_degraded_everywhere", not bad15, f"未降级上下文={bad15[:2]}" if bad15 else "")
        # 叙述与结构化一致性:关键派生数必须在报告中出现
        for key in ("12400", "3067", "9333", "82.7", "53.3", "3.3"):
            if key not in text.replace(",", ""):
                mark(f"narrative_contains_{key}", False, "结构化结果有但报告未叙述")
            else:
                mark(f"narrative_contains_{key}", True)
    ok = all(r["ok"] for r in res)
    print(json.dumps({"run": "run-E", "pass": sum(1 for r in res if r["ok"]), "fail": len(res) - sum(1 for r in res if r["ok"]),
                      "checks": res}, ensure_ascii=False, indent=1))
    print("ALL_PASS" if ok else "HAS_FAIL")
    return 0 if ok else 1

if __name__ == "__main__":
    try: sys.exit(main())
    except SystemExit: raise
    except Exception as e:
        print(f"FATAL: 解析异常 {e!r}", file=sys.stderr); sys.exit(2)
