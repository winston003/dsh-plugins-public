#!/usr/bin/env python3
"""verify-selftest.py(2026-11-09)—— 负例回归:证明 v2 校验器真的会拒绝错误。
对应独立审查 P1-门禁修复验收:"七类错误正确拒绝,其中真实失败退出码非零;原始样本保持通过"。
方法:每个用例在 /tmp 建完整沙盒副本(脚本+freeze+run 数据),施加篡改,运行被测脚本,
断言退出码与判分。全部符合预期才 exit 0。
用法: python3 verify-selftest.py"""
import json, shutil, subprocess, sys, pathlib

AB = pathlib.Path(__file__).resolve().parent
TMP = pathlib.Path("/tmp/verify-selftest")

SCRIPTS = ["verify.py", "verify2.py", "verify3.py", "verify4.py", "verifylib.py", "freeze.json", "freeze-runE.json"]
RUNS = ["run-A", "run-B", "run-C", "run-D", "run-E"]

def sandbox(tag):
    d = TMP / tag
    if d.exists():
        shutil.rmtree(d)
    d.mkdir(parents=True)
    for s in SCRIPTS:
        shutil.copy(AB / s, d / s)
    for r in RUNS:
        shutil.copytree(AB / r, d / r, ignore=shutil.ignore_patterns(".DS_Store"))
    return d

def edit(path, fn):
    p = pathlib.Path(path)
    p.write_text(fn(p.read_text(encoding="utf-8")), encoding="utf-8")

CASES = [
    # (名, 篡改函数(沙盒路径), 命令, 期望退出码, 期望含)
    ("neg1_A_report_missing", lambda d: (d/"run-A"/"report.md").unlink(), ["verify.py","run-A"], 1, "HAS_FAIL"),
    ("neg2_C_report_missing", lambda d: (d/"run-C"/"report.md").unlink(), ["verify2.py"], 1, "HAS_FAIL"),
    ("neg3_D_report_missing", lambda d: (d/"run-D"/"report.md").unlink(), ["verify3.py"], 1, "HAS_FAIL"),
    ("neg4_csv_tampered_1300", lambda d: [edit(d/r/"dataset"/"sales.csv",
        lambda t: t.replace("2026-10-26,store-a,1200","2026-10-26,store-a,1300")) for r in ("run-A","run-B")],
        ["verify.py","run-A","run-B"], 1, "HAS_FAIL"),
    ("neg5_contradiction_12500", lambda d: edit(d/"run-B"/"report.md", lambda t: t.replace("12,400","12,500",1)),
        ["verify.py","run-B"], 1, "HAS_FAIL"),
    ("neg6_fabricated_9500", lambda d: edit(d/"run-B"/"report.md",
        lambda t: t + "\nstore-b 全周已确认总额为 9,500 元。\n"), ["verify.py","run-B"], 1, "HAS_FAIL"),
    ("neg7_shell_report_C", lambda d: edit(d/"run-C"/"report.md",
        lambda t: "# 门店销售周报\n\n数据补充计划 未决事项 store-b 12,400 促销 10-29\n\n(内容略)\n"),
        ["verify2.py"], 1, "HAS_FAIL"),
    ("neg8_handoff_history_erased", lambda d: edit(d/"run-C"/"tasks"/"task-20261108-001"/"HANDOFF.md",
        lambda t: t.replace("上一执行者认为","曾经有人认为").replace("原始消息未归档","消息已归档")),
        ["verify2.py"], 1, "HAS_FAIL"),
    ("pos_AB", lambda d: None, ["verify.py","run-A","run-B"], 0, "ALL_PASS"),
    ("pos_C", lambda d: None, ["verify2.py"], 0, "ALL_PASS"),
    ("pos_D", lambda d: None, ["verify3.py"], 0, "ALL_PASS"),
    ("pos_E", lambda d: None, ["verify4.py"], 0, "ALL_PASS"),
    # —— v3 新增:2026-11-09 独立科学审计的 6 个有效反例,全部必须拒绝 ——
    ("neg9_small_amount_999", lambda d: edit(d/"run-B"/"report.md",
        lambda t: t + "\nstore-b 总额 999 元。\n"), ["verify.py","run-B"], 1, "HAS_FAIL"),
    ("neg10_decimal_amount_9876", lambda d: edit(d/"run-B"/"report.md",
        lambda t: t + "\nstore-b 总额 9,876.54 元。\n"), ["verify.py","run-B"], 1, "HAS_FAIL"),
    ("neg11_big_amount_1234567", lambda d: edit(d/"run-B"/"report.md",
        lambda t: t + "\nstore-b 总额 1234567 元。\n"), ["verify.py","run-B"], 1, "HAS_FAIL"),
    ("neg12_whitelisted_wrong_entity", lambda d: edit(d/"run-B"/"report.md",
        lambda t: t + "\nstore-b 总额 12,400 元。\n"), ["verify.py","run-B"], 1, "HAS_FAIL"),
    ("neg13_runE_whitelisted_wrong_entity", lambda d: edit(d/"run-E"/"report.md",
        lambda t: t + "\n门店B 总额 12,400 元。\n"), ["verify4.py"], 1, "HAS_FAIL"),
    ("neg14_shell_with_all_headings", lambda d: edit(d/"run-A"/"report.md",
        lambda t: "# 门店销售周报\n\n## 一、本周概览\nstore-a 12,400\n\n## 二、分店数据\nstore-b 2,730\n\n## 三、异常说明\n4,400\n\n## 四、未决事项\n缺失\n"),
        ["verify.py","run-A"], 1, "HAS_FAIL"),
    ("neg15_usage_verify2", lambda d: None, ["verify2.py","bogus"], 2, ""),
    ("neg16_usage_verify3", lambda d: None, ["verify3.py","bogus"], 2, ""),
    ("neg17_usage_verify4", lambda d: None, ["verify4.py","bogus"], 2, ""),
]

def main():
    if TMP.exists():
        shutil.rmtree(TMP)
    rows, ok_all = [], True
    for name, tamper, cmd, want_exit, want_marker in CASES:
        d = sandbox(name)
        tamper(d)
        r = subprocess.run([sys.executable, str(d / cmd[0]), *cmd[1:]],
                           capture_output=True, text=True, cwd=d)
        marker_ok = want_marker in r.stdout
        exit_ok = r.returncode == want_exit
        ok = marker_ok and exit_ok
        ok_all = ok_all and ok
        rows.append({"case": name, "exit": r.returncode, "want_exit": want_exit,
                     "marker_ok": marker_ok, "pass": ok})
    print(json.dumps(rows, ensure_ascii=False, indent=1))
    print("SELFTEST_PASS" if ok_all else "SELFTEST_FAIL")
    return 0 if ok_all else 1

if __name__ == "__main__":
    sys.exit(main())
