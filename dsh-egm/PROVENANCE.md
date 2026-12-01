# 来源与本机改动

## 来源

| 项 | 值 |
| :--- | :--- |
| 上游仓库 | https://github.com/google/elephant-goldfish-model |
| 分支 | `main` |
| 提交 | `d306fb1fe813115d2ee5da11abb3fc949f4962ee`（2026-11-30） |
| 许可 | Apache-2.0（保留在 `LICENSE-APACHE-2.0`） |
| 抓取方式 | `git clone --depth 1` |
| 上游声明 | Google 开源的插件，不是 Google 官方支持产品 |

## 原样保留（未改一个字节）

- `agents/`：10 个评审者 persona
- `resources/document_standards/`：5 份判据标准
- `resources/README.md`
- `docs/harnesses.md`、`docs/getting_started.md`、`docs/faq.md`（只作参考）

## 改了什么

1. **每个 `SKILL.md` 的宿主导言**：原本的「在 Codex 先读 docs/codex.md / 在 Claude Code
   先读 `${CLAUDE_PLUGIN_ROOT}/docs/claude.md`」两行，换成指向本包 `docs/dsh.md` 的段落。
2. **宿主工具名**：`invoke_subagent` / `Agent` / `spawn_agent` → `subagent`，并注明
   `subagent_fork` 会继承对话、不能当金鱼。
3. **斜杠命令说法**：`/egm:egm-review` 之类的"命令形式"改为"从技能选择器点名"。
4. **`resources/execution_instructions.md` 前两节**（*Plugin-Root Resource Paths*、
   *Subagent Delegation*）重写为 DSH 版：插件根、子代理映射、只读边界、嵌套上限。
5. **新增**：`skills/egm/`（入口路由）、`docs/dsh.md`（宿主契约）、`src/`、`test/`。

改动量（`diff` 实测）：8 个 `SKILL.md` 合计 81 行，`execution_instructions.md` 93 行。

## 没搬过来的

上游的 `skills/*/TEST.md`、`test_scenarios.yaml`、`tests/`、`site/`、`scripts/`，
以及各宿主清单（`.claude-plugin/`、`.codex-plugin/`、`.cursor-plugin/`、`.windsurf/`）。
它们与本包的运行时无关；需要时到上游取。

## 升级步骤

```bash
git clone --depth 1 https://github.com/google/elephant-goldfish-model /tmp/egm-new

# persona 与判据标准：可以直接整目录覆盖（本包未改）
diff -r /tmp/egm-new/agents agents
diff -r /tmp/egm-new/resources/document_standards resources/document_standards

# 技能：只看语义改动，不要整文件覆盖，否则丢掉宿主导言
for d in /tmp/egm-new/skills/*/; do
  diff "$d/SKILL.md" "skills/$(basename "$d")/SKILL.md"
done
```

吸收完把上面"改了什么"的第 1–4 条重放，然后 `npm test`。
更新后请把本文件顶部的提交号改掉。
