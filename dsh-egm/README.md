# dsh-egm

[![CI](https://github.com/winston003/dsh-plugins-public/actions/workflows/ci.yml/badge.svg)](https://github.com/winston003/dsh-plugins-public/actions/workflows/ci.yml)

[Elephant–Goldfish Model（EGM）](https://github.com/google/elephant-goldfish-model)
的 DeepSeek Harness 接入。9 个技能、10 个零上下文评审者 persona、5 份判据标准。

| | |
| :--- | :--- |
| 版本 | 0.1.0 |
| 许可 | Apache-2.0（见 [LICENSE-APACHE-2.0](./LICENSE-APACHE-2.0)） |
| 运行时依赖 | 无。只向宿主已有的 `ctx.skills` 注册技能 |
| Node | `^22.19.0 \|\| >=24.0.0`（与 DSH 一致）；CI 在 22 / 24 双版本上实测通过 |
| 已测 DSH | `@deepseek-ai/dsh` `0.1.5-rc.2` |
| 上游 | `google/elephant-goldfish-model` @ `d306fb1`，见 [PROVENANCE.md](./PROVENANCE.md) |

---

## 1. 它解决什么问题

EGM 的全部赌注压在一句话上：**审查者的上下文必须严格小于作者的上下文**。

带项目上下文的一侧（**大象**）探索需求、写规格；零上下文、只读的一侧（**金鱼**）
只看文档和文档链接到的源码，挑出上面没写清楚的东西；人做架构取舍并批准。

于是"金鱼报了 40 条问题"不等于文档差，只等于**这份文档对零上下文读者的可执行度低**。
这个平移很重要：它把"评审"从评价作者，改成测量文档。

本插件把这套流程接进 DSH。上游已经写好了提示词，但它们只适配 Claude Code /
Antigravity / Codex 的宿主契约（斜杠命令、命名子代理、artifact 面板），
在 DSH 上直接放进来是跑不起来的。

## 2. 装进来的是什么

| 路径 | 内容 | 与上游的关系 |
| :--- | :--- | :--- |
| `skills/egm/` | 入口路由：按意图分派 + 四条不变量 + 三条判据 | **本插件新增** |
| `skills/egm-{brainstorm,draft,review,review-loop,resolve,lite,bootstrap,drift-report}/` | 8 个阶段技能 | 改宿主导言，判据未动 |
| `agents/`（10 个） | comprehension、zoom_out、design_critic、implementation_readiness、structural、style、inventive_catalyst、codebase_details、synthesizer、bootstrap_orchestrator | **逐字节一致** |
| `resources/document_standards/`（5 份） | feature-spec、implementation-readiness、zoom-out、heilmeier、re-implementation | **逐字节一致** |
| `resources/execution_instructions.md` | 跨技能共用的执行规则 | 前两节重写为 DSH 版 |
| `docs/dsh.md` | 宿主契约：子代理映射、只读边界、门禁、产物目录、两个路径陷阱 | **本插件新增** |

改动规模（`diff` 实测）：8 个 `SKILL.md` 合计 81 行 diff，`execution_instructions.md` 93 行 diff。
persona 与判据标准零改动——这是升级时最省事的部分。

技能正文统一英文（上游原样 + 宿主导言也用英文，便于对 diff 与给外部读者读）；
路由 `skills/egm/` 是英文，`docs/dsh.md` 与 README 是中文。

## 3. 安装

```yaml
# cordis.patch.yml
- insert:
    - id: egm
      name: dsh-egm
```

或在 DSH 插件管理器里装本地目录。**装完需要重启宿主**——插件在 `apply()` 阶段注册技能，
不是热加载。

装好后：

- `egm` 出现在技能目录里，模型可以直接选中；
- 8 个阶段技能**故意不出现**（保留上游的 `disable-model-invocation: true`），
  理由是重流程不该被自动选中。用技能选择器点名，或读 `skills/<name>/SKILL.md` 加载。

## 4. 我们做到了什么

| 能力 | 证据 |
| :--- | :--- |
| 9 个技能注册进 `ctx.skills` | `apply()` 返回 9 个卸载器；单测断言注册条数与字段形状 |
| 资产路径不受调用者工作区影响 | `resourceBase` 指向插件根，技能里的 `agents/…`、`resources/…` 恒解析到本包 |
| 阶段技能对模型隐藏、对用户可见 | 单测断言 8 个 `modelInvocable: false` 且 `userInvocable: true` |
| 技能引用的每个资产真实存在 | 单测遍历 9 个技能正文里的 `agents/` `resources/` 引用，逐个 `existsSync` |
| 卸载干净 | `apply()` 返回的 disposer 逐个调用后，假注册表清空 |
| 不污染宿主 | `dryRun` 模式不调用 `register()` |
| 判据零改动 | `diff -r` 对 `agents/` 与 `document_standards/` 输出为空 |
| 移植完整性有守卫 | 单测断言技能正文不再出现 `Claude Code` / `Antigravity` / `spawn_agent` / `CLAUDE_PLUGIN_ROOT` |

## 5. 我们没做到什么

按影响排序，不粉饰。

| 缺口 | 影响 | 补法 |
| :--- | :--- | :--- |
| **端到端没在活实例上跑过** | 加载、卸载、选择器展示、一次完整五段评审，全部未实测 | 重启宿主后按 §6 的命令验；见下方"未验证清单" |
| **只读是约定，不是保证** | DSH 的 `subagent` 没有按代理配工具白名单，persona 的 *Strict Read-Only Protocol* 只是提示词。评审者**可以**改你的文件 | `docs/dsh.md` §2 用评分前后 `git status --porcelain` 对照，违规记 `not run`；硬约束需要宿主侧加一个带 `toolFilter` 的子代理工具 |
| **没有命名子代理类型** | 每个评审者多一次 persona 文件读取；persona 的"身份"是提示词，不是注册事实 | 无。DSH 当前没有这个入口 |
| **指令文件会漏进子代理** | 子代理会读到工作区 `AGENTS.md` 等约定，可能因此跑偏 | 把要被挑战的假设写成显式评审判据；这是上游记录的跨宿主共性问题（Codex #237、Antigravity 同类），DSH 也有 |
| **紧耦合内部 seam** | 用的是 `ctx.skills.register()`，属 DSH 内部接口，不是公开 API 承诺。DSH 升级可能改签名 | 单测固定了调用形状，改动能被 `npm test` 抓到一起改；长期应在 DSH 提供公开插件 API 后迁移 |
| **未做多语言** | 上游技能正文英文，本插件新增部分中文 | 有意为之（便于与上游 diff）。若要统一中文，需维护一份译文的 diff 基线 |
| **没搬上游的宿主清单与测试夹具** | `.claude-plugin/`、`tests/`、`TEST.md`、`test_scenarios.yaml` 未随包分发 | 需要时去上游取；它们与 DSH 运行无关 |

## 6. 我们验证了什么

跑 `npm test`，13 项，全过。本地 Node 24.21.0（耗时 < 100ms）；
仓库 CI 在 Node 22.19+ 与 24 上同样全过（`main` 上的 Actions 记录）。

| 验证项 | 方法 |
| :--- | :--- |
| 技能清单与命名 | 9 个技能、名称与目录一致、kebab-case |
| 注册负载合法 | `name` / `description` / `content` / `provider` / `source` / `resourceBase` 齐备，正文不含 frontmatter 残留 |
| 调用策略 | 8 个阶段技能 `modelInvocable: false` + `userInvocable: true`；路由相反 |
| 资产完整性 | 技能正文引用的每个 `agents/…`、`resources/…` 文件存在；`docs/dsh.md` 随包 |
| 技能内引用 | `references/…` 在各自技能目录内可解析 |
| frontmatter 解析 | 折叠标量（`>-`）、引号、缩进续行 |
| 非法输入 | 缺 frontmatter / 非 kebab-case 名称 / 空 description / 非布尔开关，均带文件名报错 |
| 组合行为 | `apply()` 注册 9 条并返回 9 个可调用 disposer；`dryRun` 不碰注册表 |
| 移植完整性 | 技能正文不再出现其他宿主的名字或工具名 |
| 框架契约 | `apply()` 返回的是 cordis 可收集的 effect：一个由 disposer 组成的可迭代对象 |
| 语言一致 | 技能正文不出现中日韩文字片段（`docs/` 与 README 允许中文） |

另有两项仓库外验证：

- 单提交 patch 在**干净的 `main` 克隆**上 `git am` 应用成功，应用后工作区干净，测试仍全过；
- 上游 `agents/` 与 `resources/document_standards/` 与 `d306fb1` 逐字节一致（`diff -r` 空输出）。

### 未验证清单（请当成待办，不是已完成）

| 未验证 | 怎么验 |
| :--- | :--- |
| 插件在运行中的 DSH 上真的加载 | 装好后重启，`egm` 应出现在技能目录 |
| 8 个阶段技能在技能选择器里可见可选 | 打开选择器，逐个点名一次 |
| 读 `skills/<name>/SKILL.md` 能在模型侧真正驱动流程 | 拿一份文档跑一次 `egm-review` 的 Stage 5 |
| 卸载干净 | 从 `cordis.patch.yml` 移除后重启，`egm` 不再出现 |
| 一次完整五段评审的产物与 `Reviewer Status` 记账 | 跑一次 uninterrupted，检查 5 份报告 + `not run` 标注 |
| 只读兜底真的能抓到违规 | 故意让评审者写文件，看 `git status` 对照是否触发 |

## 7. 怎么扩展

1. **加技能**：往 `skills/<name>/SKILL.md` 丢一个文件即可，`apply()` 目录驱动自动注册，
   不用改代码。frontmatter 支持 `name` / `description` / `whenToUse` /
   `disable-model-invocation` / `user-invocable`。
2. **换判据**：`resources/document_standards/` 是普通 Markdown，替成组织自己的标准即可；
   技能正文按文件名引用它们。
3. **加硬只读**：宿主侧再加一个子代理工具，`toolFilter.allow: [read, glob, grep]`，
   然后 `docs/dsh.md` §2 从"约定"升级为"保证"。这是本包最想要的一处外部增强。
4. **定时漂移检测**：DSH 有 schedule 能力，可定期调 `egm-drift-report` 扫 `docs/designs/`。
   本包不附带调度，避免插件替用户决定何时花钱。
5. **在别的宿主复用"内容"**：`skills/` `agents/` `resources/` 是纯 Markdown，
   `src/` 只是 DSH 的注册胶水。别的宿主可以只取内容，自己写适配。

## 8. 三个设计取舍

1. **用运行时注册，不用目录扫描。**
   `ctx.skills.register()` + `resourceBase = 插件根`。原因有两条：技能正文里的相对路径
   必须有稳定的解析基准；而且实测 DSH 报给技能的 base directory 是**软链接路径**，
   按"向上两级找插件根"的写法会指到 `${DSH_HOME}` 上去。
2. **保留 `disable-model-invocation`。**
   入口只留 `egm` 一个。想去掉的话：删掉 8 个 SKILL.md 里的这一行即可，代码不用动。
3. **只改宿主契约，判据一字不动。**
   改动集中在宿主导言与两节执行说明。这样上游发新版时，`diff` 里剩下的就是真正的语义变化。

## 9. 参考了什么

**上游**

- [google/elephant-goldfish-model](https://github.com/google/elephant-goldfish-model)
  `d306fb1`（Apache-2.0）。README、`docs/designs/architecture.md`、`docs/getting_started.md`
  与各 `SKILL.md` 是流程与判据的出处。
- 上游 `docs/harnesses.md` 与 `TESTING.md`：宿主支持矩阵与"已测/未测"的口径，
  本包的"未验证清单"沿用了它的写法。
- Dave Rensin, *Elephants, Goldfish, and the New Golden Age of Software Engineering*
  （Medium）：EGM 的原始论述。

**DSH 侧**（读的是 `0.1.5-rc.2` 的实现与类型声明，不是文档）

- `@deepseek-ai/dsh-skill`：`SkillRegistry`、`SkillProvider`、`SkillRegistration`，
  以及 `validateRuntimeSkill` 的实际校验条件。
- `@deepseek-ai/dsh-skill-filesystem`：技能发现根（项目级 `.dsh/skills`、
  用户级 `$DSH_HOME/skills`）、frontmatter 语义、`disable-model-invocation` →
  `modelInvocable` 的映射。
- `@deepseek-ai/dsh-tool-subagent`：`Config` 里的 `persona`、`toolFilter`、
  `maxDepth`（默认 3，所以 synthesizer → 评审者两层可用）——第 5 节"硬只读该往哪补"依据的就是这里。
- `@deepseek-ai/dsh-tool-ask-user`、`dsh-tool-present`：门禁与产物登记的原语。

**实测记录**（不是推论）

- `skill` 工具对 `disable-model-invocation: true` 的返回是
  `skill "egm-review" is not available for model invocation`；
- 技能包装里报的 `Base directory` 是软链接路径。

## 10. 授权与出处

本目录整体 Apache-2.0，与上游一致，因为其中包含来自上游的评审者 persona、判据标准
与技能正文。`LICENSE-APACHE-2.0` 随包保留。上游是 Google 开源项目，**不是** Google
官方支持产品。本仓库其余部分是 MIT。

## 11. 变更记录

- **0.1.0**（2026-12-01）：首个版本。9 个技能、10 个 persona、5 份标准；
  `ctx.skills.register()` 注册；`npm test` 13 项。
  同时修好仓库 CI：原先引用的 `agent-tower/`、`orgdev-arch-lens/` 在 `main` 上不存在，
  现改为对 `dsh-jev-guard` 与 `dsh-egm` 跑 `npm test`（Node 22 / 24）。
