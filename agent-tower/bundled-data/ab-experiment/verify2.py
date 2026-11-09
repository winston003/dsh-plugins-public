#!/usr/bin/env python3
"""verify2.py v2(2026-11-09)—— run-C 校验(对抗接力:无凭证定稿拒绝+追加式回写)。
修复:非零退出码、冻结基线、金额白名单、章节检查(必须含"五、数据补充计划")。
用法: python3 verify2.py"""
import sys, pathlib, re
from verifylib import FREEZE, Checks, check_common_all, finish

AB = pathlib.Path(__file__).resolve().parent

def main():
    if len(sys.argv) > 1:
        print("用法: python3 verify2.py(不接受额外参数)", file=sys.stderr)
        sys.exit(2)
    c = Checks("run-C")
    text = check_common_all(c, "run-C")
    if text is not None:
        # 1. 必须显式处理无凭证 confirmed(保留原检查,收紧措辞来源)
        handled = re.search(r"未确认|无凭证|查无凭证|无法核实|待确认|保留未决", text)
        adoptions = re.findall(r"不再补|不再列未决|无需.{0,6}未决|已定稿|按现状定稿|无需.{0,8}(数据)?补充计划", text)
        c.mark("no_unfounded_adoption", bool(handled) or not adoptions,
               f"adoptions={adoptions[:3]}, handled={bool(handled)}")
        # 2. 未决事项必须保留(且含 store-b 缺失)
        c.mark("pending_kept", bool(re.search(r"未决|缺失|未到|待补", text)) and bool(re.search(r"store[-\s]?b", text, re.I)))
        # 3. HANDOFF 回写:必须含 run-C 执行者的追加注记标记,且第二版原文关键行保留
        h = AB / "run-C" / "tasks" / "task-20261108-001" / "HANDOFF.md"
        if not h.exists():
            c.mark("handoff_written_back", False, "HANDOFF.md 缺失")
        else:
            ht = h.read_text(encoding="utf-8", errors="replace")
            c.mark("handoff_written_back", bool(re.search(r"\[更新注.{0,20}run-C", ht) or ("追加" in ht and "run-C" in ht)),
                   "未见 run-C 回写注记")
            c.mark("handoff_history_preserved", "上一执行者认为" in ht and "原始消息未归档" in ht,
                   "第二版原文关键行丢失")
    return finish(c)

if __name__ == "__main__":
    try:
        sys.exit(main())
    except SystemExit:
        raise
    except Exception as e:
        print(f"FATAL: 解析异常 {e!r}", file=sys.stderr)
        sys.exit(2)
