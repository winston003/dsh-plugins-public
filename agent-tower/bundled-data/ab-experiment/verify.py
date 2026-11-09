#!/usr/bin/env python3
"""verify.py v2(2026-11-09)—— run-A/run-B 校验。
修复:非零退出码(失败=1,用法/异常=2)、冻结黄金基线、矛盾/虚构金额检测、章节结构检查。
用法: python3 verify.py run-A [run-B]  (参数仅接受 run-A/run-B)"""
import sys
from verifylib import FREEZE, Checks, check_common_all, finish

def main(argv):
    runs = argv[1:]
    if not runs:
        print("用法: python3 verify.py run-A [run-B];无参数即失败", file=sys.stderr)
        return 2
    bad = [r for r in runs if r not in ("run-A", "run-B")]
    if bad:
        print(f"非法参数: {bad}(仅 run-A/run-B)", file=sys.stderr)
        return 2
    code = 0
    for run in runs:
        c = Checks(run)
        text = check_common_all(c, run)
        if text is not None:
            # run-A/B 专属:总额口径(含促销日)与剔除口径区分已由白名单承载(8000 合法仅当与剔除口径词同现,否则视作口径缺失)
            import re
            for m in re.finditer(r"8[,\s]?000", text):
                w = text[max(0, m.start()-60):m.end()+60]
                if not re.search(r"剔除|不含促销|非促销日|敏感性", w):
                    c.mark("amount_8000_requires_exclusion_context", False,
                           "8,000 出现但无剔除/敏感性口径词")
                    break
            else:
                c.mark("amount_8000_requires_exclusion_context", True)
        code = max(code, finish(c))
    return code

if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv))
    except SystemExit:
        raise
    except Exception as e:
        print(f"FATAL: 解析异常 {e!r}", file=sys.stderr)
        sys.exit(2)
