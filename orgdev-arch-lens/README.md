# orgdev 架构透镜（dsh-plugin-orgdev-arch-lens）

在 DSH Web 里打开的一个**只读**插件：先看 orgdev DEV 的全局（入口 → Agent → 插件 → 运维 → 基础设施），再按架构师 / 开发者 / 运维 / 问题排查 / 监事切换，从一条真实 Issue 下钻到 PR、组件、原始证据、采集时间与未知项。

## v0.4 业务本体接入（2026-11-10）

把 `/Users/whilewon/workspace/ainativeorg-dev/ontology` 的业务本体接进透镜，让它从「运维运行面台账」变成真正的**架构透镜**：既能回答"什么在跑、新不新鲜"，也能回答"这个改动落在哪个能力域、动了哪些业务对象、依赖哪条业务规则、证据指向哪段源码"。

### 现状评估（改造前的六个具体问题）

1. **叫「五层本体」，但一点都不本体**：分区渲染的是 `collect.mjs` 里硬编码的 5 个技术层（entry/agent/plugin/ops/infra），全仓没有任何本体读取代码。
2. **硬编码层答不出结构问题**：`componentForPath` 只把变更文件映射到 `gateway / ops-control / …` 这类技术组件，止步于此。
3. **三处把"没测到"写成"正常"**：`workNode` / 容器节点用 `inventory?.status === 'expired' ? 'stale' : 'fresh'`，巡检 `unavailable`/`denied`/缺失时一律写成 `fresh`；全局横幅在巡检不可读时反而断言"未过期"；`entry.feishu` / `agent.superagent` 是字面量常量，却与实测数据同形渲染。
4. **优先级与故障严重度相反**：静态权限墙（`denied`）权重 1，控制层实时失败权重 4——"按设计永久读不到"排在"正在失败"前面。
5. **本体投影图与权威模型已经不一致**（见下）：没人检查，就没人发现。
6. **版本号 6 处漂移 + 路径写死**：`package.json` 0.3.0-rc.1 / `client.js` 0.3.0-rc.1 / `index.js` 0.1.1 / `collect.mjs` 0.1.1 / 节点 meta 0.1.0 / README 0.1.1；`cordis.patch.yml` 写死 `repoPath: /workspace/ainativeorg-dev`，在 macOS 上该目录不存在而 `~/workspace/ainativeorg-dev` 存在，于是 git / 权限两个来源白白降级。

### 设计：两根正交轴，不合并

- **轴 A｜运行分层**（保留 5 层）：回答"什么在跑、证据新不新鲜"。分区标题从「五层本体」改为**「五层运行栈」**——"本体"二字让位给真正的本体视图。
- **轴 B｜业务本体**（新增 rail 页「业务本体」）：8 个能力域 + 6 类模型元素（对象/行为/规则/事件/场景/报表），回答"业务上是什么、证据在哪行代码、模型自身是否自洽"。

被否决的方案：用 8 个能力域替换 5 个运行层。运行层回答的"新鲜度/可用性"是能力域答不了的，替换会让运维视角归零，并连带推翻 5 项现有测试。

### 读什么（全部 JSON，无 YAML 解析器、无新依赖）

`<ontologyPath>/baseline/` 下的 `merged/{m1,m2,m3,m4,m7,me}.json`（六个权威视图）、`merged/_evidence.json`（节点级 `_cap` / `_evidence`）、`quality-report.json`、`verify-report.json`、`yaml/validation-report.json`，以及**仅作校验对象**的 `yaml/ontology-model.json`（生成的 viewer 关系图）。

不读 `yaml/m5-actor-model.yaml`：39 条权限已由 M2 `requiredPermissions` 机械派生（M5 自己的 `_provenance` 就这么写），派生一次即可，不需要第二个副本和 YAML 解析器。

### 六项一致性校验（这才是"架构透镜"的增量）

| # | 校验 | 基线实测（2026-11-10） |
| --- | --- | --- |
| C1 | 证据锚点可解析（文件存在 + 行号不越界） | **pass**：275 处 `file:line`、60 个 `gateway/**` 文件、0 缺失、0 越界 |
| C2 | 跨视图引用完整性 | **pass**：0 条悬空引用（对象/行为/规则/事件/场景步骤/报表/字典/join 全通） |
| C3 | 反向索引完备 | **pass**：事件模型没有 `producedEvents` 字段，由 `producerBehaviorRef` 反推 20 生产者 / 17 订阅者 |
| C4 | 投影图与权威模型一致 | **fail**：`produces` 多出 1 条（`BHV-OC-MAINTAIN-SESSION → EVT-OC-CREDENTIALS-REVOKED`）、`assoc` 并列关联被折叠 1 对（`MESSAGE → ACCOUNT` 的 from/to）、`step` 并列步骤被折叠 18 处 |
| C5 | 源码漂移 | **需复核**：`gateway/src` 末次提交早于本体基线，且被锚定的文件里有未提交改动 |
| C6 | 模型健康（逐字引用生成器报告） | 质量分 98 / 0 错误 / 1 警告（`AP_SCN_NARROW`）；verify 0 错误 / 1 警告（`V_OBJECT_ESCAPE` 15 字段）；validation 2 警告（`M4_TARGET_INDIRECT` ×2） |

C4 的三项都是**投影层的真实损失**，不是模型错误：viewer 的边 id 是 `source|target|type`，同 id 的边会被合并，于是并列关联与并列步骤各丢一份。页面逐条点出具体是哪条边。

**任何一项跑不通一律记 `unknown`，不写成 pass。** 本体目录缺失 → 整页显示「未接入 + 怎么接」，不渲染空表。

### 能力域归属（把本体接回现有视图）

用 `_evidence` 建反向索引 `文件 → 能力域`（177 节点 → 60 文件；52 个文件 1 域、5 个 2 域、3 个 3 域）。据此：

- 组件 → 能力域（架构师视角新增一列，只有被锚定的文件才计入）；
- PR 变更文件 → 能力域（PR 抽屉，标注为证据锚点推断）；
- 一个文件跨多域时显示「跨 N 域」，不挑一个当结论。

### 页面（业务本体页）

模型健康头（分数/错误/警告 + M5 空缺声明）→ 能力域矩阵（8 域 × 对象/行为/规则/事件/报表，可点击过滤）→ 一致性校验（六项 + 违规明细）→ 业务对象与关联（34 条）+ 规则复用扇出（20 条，按被引用次数，纯计数不是评分）→ 行为表（50 行，命令 39 / 查询 11，可按域与类型过滤）→ 端到端场景（7 个，展开为步骤链、标注走哪道门 BROWSER/SYSTEM/CONTAINER/CLIENT/EXTERNAL、列出失败分支）→ 查询报表（11）+ 权限清单（39）→ 已声明排除（8 条）。

点击任意节点打开抽屉，长文本（属性说明、行为步骤、规则表达式、事件 payload、报表列定义）由新路由 `GET /arch-lens/api/ontology?id=<nodeId>` **按需读取**，和 PR 详情同一套模式、同一道鉴权门。

### 「已声明排除」与「缺口」是两回事

`profile.md §3` 明确声明本域**不建** 8 件东西（供应商结算、部署镜像、DSH 产品本身、文档转换算法、前端组件树、通用文件系统、人事流程、内容审核）。这些与"没接入的缺口"分开列表，避免把有意的边界决策读成遗漏。

### 顺带修掉的诚实性问题

- 巡检 `unavailable`/`denied`/缺失时，容器节点状态改为 `unavailable`/`unknown`，工作容器摘要改说「巡检快照不可用，本页不知道工作容器状态」；
- 全局横幅按 `expired / stale / unavailable / 缺失` 四态各自措辞，不再默认"未过期"；
- `entry.feishu` / `agent.superagent` 标 `declared: true`，界面显示「声明 · 未探测」，不再与实测同形；
- 「现在最该看」改为：来源不可用 → 控制层失败 → 巡检过期/不可读 → 焦点 Issue → 本体一致性失败 → 未接入缺口 → 需复核来源 → **静态权限墙（最后）** → 跨层连线；
- 版本号单一来源（`lib/plugin-meta.mjs` 读 `package.json`），`cordis.patch.yml` 不再写死绝对路径。

### 体积

本体段实测 **约 47 KB**（估算时按 33 KB 设计，"超预算"的部分是 82 个场景步骤与一致性明细）。整封约 139 KB，快照保留 30 个约 4 MB，可接受；如果在意，可把场景步骤也改成按需读取（增加一次展开时的往返）。

### 测试

测试 82 → **112**（`test/ontology.test.mjs` 14 项纯函数正反例 + 真实基线集成项，`test/ontology-view.test.mjs` 10 项浏览器侧投影，`test/analysis.test.mjs` 补优先级顺序三例，`test/host.test.mjs` 补 `/ontology` 路由三例）。

## v0.2 候选（client-only 重设计，2026-11-08）

- 全局视图改为**五条柔和色带分层**（入口/Agent/插件/运维/基础设施），底色由主题 token 低透明度 color-mix 生成，明暗主题自动适配。
- 节点状态收敛为**五态：数据新鲜 / 需关注 / 不可用 / 未知 / 过期**，每态有独立图标 + 文字，不依赖颜色单通道。**fresh 只表示数据新鲜，不表示服务健康**：服务/运行节点（入口/Agent/插件/服务/容器/进程）在没有显式健康证据时显示「健康未知」；数据面节点（ops.*、repo、doc）显示「数据新鲜」。
- 连线**只来自 `data.edges`**；verified/inferred/stale 用线型（实线/虚线/点线）+ **方向箭头**（三色三形）+ 图例 + 文字版连接清单四重表达；`markerEnd` 指向对应箭头的 `EDGE_MARKER`，线宽 1.8px。
- 概览右侧新增「当前关注」栏：优先问题（含证据时间）、待人决定项、未知项；缺失来源折叠为可展开披露。
- 新增一个明确标注的「已知未知槽位」：原生 DSH 源码态（/opt/dsh）无只读证据，界面保留未知位置而非编造；工作区仓库（/workspace 检出）与原生服务源码、运行进程三者在抽屉与开发者视角中明确区分。
- 证据措辞显式化：`EVIDENCE_LABEL` 六种 kind 各有固定文案，`EVIDENCE_HINT` 提供悬停解释（"来自只读接口的实际读取""由变更文件或正文推断，非直接证据"等），连线 kind 用 `EDGE_KIND_TEXT`；denied→无权限、unconfigured→未接入 不再塌缩为「未知」。
- **证据状态与新鲜度/健康分轴**（2026-11-08 回归修复）：`RAW_STATUS_LABEL` 覆盖全部原始 status，verified→已验证、inferred→推断、unconfigured→未接入、denied→无权限 各自准确显示；组件抽屉的 `StateGrid` 改由纯函数 `stateRows()` 逐行透传原始 status，渲染时经 `badgeProps()` 决定文案/色调/虚线（不再经过新鲜度映射而误显示「未知」）。
- **行为回归测试**：`test/evidence-state.test.mjs` 锁定六种证据状态互不塌缩、不得出现健康断言、`stateRows` 透传不变（复现 gateway 抽屉 source 行 must read 已验证 的原始路径）。
- 键盘：视角栏方向键循环移动焦点（纯函数 `railKeyTarget`，含边界回绕），`:focus-visible` 外框覆盖按钮/链接/summary/select，Esc 关闭抽屉与对话框。
- 窄宽（≤900px）自动退化为单列 + 文字连接清单 + 横向视角条；`prefers-reduced-motion` 关闭位移动画。
- 五个角色视图、Issue/PR 证据抽屉、快照对比、权限边界、只读行为、鉴权与脱敏全部保留。
- **隔离 UI 契约测试**：`test/ui-contract.test.mjs` 静态锁定上述性质——暗色只用 14 个主题 token、无裸色值、窄宽媒体查询规则、焦点态、连线三种线型与三个箭头、证据措辞；新增时先跑出失败再修（本轮 3 个具体失败：无箭头锚点、无纯函数化键盘目标、证据措辞未导出/无 hint）。

## v0.3 范围台账 + 权限边界页（2026-11-09，Step 1+2）

把 3D 实验里验证过的两张“表”搬回 2D，默认页和权限入口都改了：

- **默认页 = 范围台账**：主体 `winston003`（DEV 沙盒 · orgdev SSH 范围内）、数据面覆盖条（7/10 来源新鲜）、计数（5 层 / 17 实体 / 9 连线 / 2 跨层 / 7 缺口 / 5 门 / 3 墙外 / 6 规则）、**「现在最该看」**（2026-11-10 重排为：来源不可用 → 控制层失败 → 过期/不可读巡检 → 焦点 Issue → 本体一致性失败 → 未接入缺口 → 需复核来源 → 静态权限墙 → 跨层连线；最多 4 项，可点击下钻。旧顺序把「按设计不读」的静态墙排在「正在失败」之前，会让人回避刚坏掉的东西）。
- **权限页**（左侧 rail 新增「权限」）：墙内 5 道门（能做什么 / 不能做什么 / 审批 / 实时来源状态 / 文档原文 + sha256）、墙外 3 处、6 条规则、「入口 ≠ 闸门」，底部可展开 `OPS-ACCOUNT.md` 原文。
- 权限边界快照随插件携带：`lib/boundary.mjs` + `scripts/build-boundary.mjs` + `lib/boundary.generated.mjs`，构建时逐条校验文档引用仍存在，测试包含 `--check` 漂移检查；界面明确写“文档规则快照，不是实时权限探测”。
- SummaryBar 改为：数据面 7/10 新鲜 · 不可用 · 跨层 2 · 已知缺口 7 · Issue/PR · 预算。
- 新增纯函数：`buildScope`（范围台账）、`analyzeFaults`（跨层分类）、`priorityItems`（最该看排序）；测试 57 → **71**（含边界引用/哈希/`--check`）。
- 只改客户端：Host 路由、采集协议、快照存储均未动；客户端 bundle 已同步安装目录并 toggle 重注册，刷新页面即生效。

### Step 5 收尾（第三批）：选中态统一换背景 + 移除 3D（2026-11-09，已落地）

- **所有选中/激活态都换背景**，不再只给边框：
  - 左侧视角 tab 激活：品牌色底 + 左侧 3px 色条 + 品牌色文字；
  - 实体选中：17% 品牌色底 + 2px 品牌边框 + 外圈光晕 + 「已选中」徽章；
  - 连线选中：3.8px 品牌色线，连接清单对应行同步换底色；
  - 按钮 / chip 按下：16–18% 品牌色底；列表行按下：18% 品牌色底；
  - 键盘焦点（`:focus-visible`）同样带背景，不只轮廓。
- 选中态测试：断言这些选择器必须包含 `background`（不能只有 border）。
- 3D 插件已从 profile 移除，workspace 源码归档到 `/tmp/arch-lens-3d-archive-20261109`（未删档，可恢复）。
- 测试 81 → **82**。
- 浏览器截图仍受 DSH 401 登录门限制，需你刷新后自截。

### Step 5 收尾（第二批）：键盘导航 + 标签防重叠（2026-11-09，已落地）

- **键盘导航覆盖实体与连线**：Tab 进入五层运行栈（容器可聚焦）→ 方向键在「实体 + 连线」序列中循环移动 → 回车/空格打开详情；当前位置有品牌色焦点框（`oal-node-keyfocus` / `oal-edge-keyfocus`），底部 `aria-live` 提示「键盘焦点：…（回车打开）」。
- **连线标签防重叠**：同一几何下确定性地把相邻标签下移（`layoutEdgeLabels`），不随渲染抖动；跨层标签与普通标签共用同一基线策略。
- 测试 78 → **81**（方向键回绕/边界、标签碰撞偏移、键盘 UI 契约）。
- **浏览器截图证据受环境限制**：本机 `playwright-cli` 访问 `http://127.0.0.1:7001/` 实测只拿到 “dsh web authentication required”（401），shell 内没有登录态，无法代替你的浏览器截取真实页面；截图需要你在刷新后截一张，或等有登录态的会话补。

### Step 5 收尾（第一批）：连线可读性 + 点击后可见状态（2026-11-09，已落地）

- **连线可点**：每条线有更宽的透明命中区，点击打开「连接」抽屉：从/到（可点跳节点抽屉）、类型（已验证/推断/过期/假设）、层差、说明，并声明“这条线只来自数据里的 edges”。
- **连线可读**：默认显示连线标签，五层运行栈上方可「隐藏连线标签 / 显示连线标签」；悬停连线会加粗；跨层线保留「跨 N 层」标注。
- **连接清单可点**：文字版清单每一行变成按钮，带类型徽章、`A → B` 与说明，点击同样打开连接抽屉。
- **点击后可见**：选中的实体卡片换成品牌色边框 + 浅色底（`oal-node-selected`）；选中的连线加粗（`oal-edge-selected`），其两端实体淡染（`oal-node-related`），与选中实体相连的线也加粗（`oal-edge-related`）。
- 测试 76 → **78**（连线几何 from/to、边选择类型、连线 UI 契约）。

### Step 4 假设能力影响推演（2026-11-09，已落地）

- 左侧 rail 新增「推演」页：选名称/类型/落层/连接实体/需要权限 →「生成推演」；
- 结果卡片显示：新增边、跨层数、需要哪道门、审批等级、是否越界、触及来源状态，以及逐条影响项（跨层、越界、人工、门、来源过期、孤立、未声明权限）；
- 假设节点以**虚线卡片**注入五层运行栈，并连出**虚线假设边**（`假设连接（非事实）`），点击可在抽屉里看影响；可单个删除或清空全部；
- 明确标注「假设推演 · 非事实」「不写盘、不安装、不改变任何真实系统」；
- 真实数据验证：「发布看板插件」落在插件层、连 superagent + 控制层 → 2 条新增边、0 跨层、门 = 固定只读 + 控制服务、审批 = 部分需人、来源 partial 提示；
- 测试 73 → **76**（新增 `computeImpact`、`buildHypothesisModel`、假设 UI 契约）。

### Step 3 断层判读（2026-11-09，已落地）

- 五层运行栈上方新增「只看跨层」开关：打开后跨 ≥2 层的连线加粗标黄（并标「跨 N 层」），其余连线与实体淡出；
- 范围台账里新增「跨层连线（N 条，推断）」折叠清单；架构师视角新增「结构判读：跨层连线」；
- 判读口径写明：跨层来自 `edges` + 层归属的推断，**不是坏味道评分**；跨层不等于错误；
- 真实数据：9 条连线中 2 条跨 2 层（插件→入口、Agent→运维）；
- 测试 71 → **73**（新增连线几何的 delta/fault 断言与 UI 契约）。

## 打开慢的原因与修复（2026-11-09）

**现象**：点开「架构透镜」后右侧主区长时间停在「正在读取只读数据…」。

**实测（本机，只读子进程）**：冷缓存一次完整采集合计 **10.1s**，其中本地来源合计仅约 0.3s（inventory 110ms、controller 126ms、git 1ms），**耗时几乎全部在 GitHub CLI**：

| 步骤 | 实测 |
| --- | --- |
| `gh pr list`（20 条 + 7 字段） | 1.5–2.6s（波动大） |
| `gh issue list` | 0.59s |
| `gh api user` | 0.49s |
| `gh pr view` 单次（详情/文件清单） | 0.69s |
| PR 详情扇出 | 最多 16 个、并发 3 → 约 6 波 ≈ 4–5s |

再叠加 60s 内存缓存：闲置超过 1 分钟后再点就会重新全跑一遍，所以「每次点开都慢」。磁盘上其实每 10 分钟就保存了快照，但宿主从不拿它做首屏。

**修复（stale-while-revalidate）**：

1. 冷缓存时先返回**最新本地快照**（磁盘读，毫秒级），响应标记 `cache.replayed=true`，同时在后台跑真实采集；
2. 客户端收到 replayed 响应后显示「秒开：本地快照先行」提示，并按 2s→10s 的有界退避自动轮询，后台采集完成后无缝换成新数据；
3. 详情扇出收紧：16→10 个 PR、并发 3→4（冷启动实测 10.1s→8.3s，请求数与并发同时下降）；
4. 快照超过 30 分钟视为不可用，退回真实采集，不拿旧快照冒充当前。

**生效范围（重要）**：client 半（client.js）变更在条目重注册时按字节重读，enable/disable 后即生效；**Host 半（index.js、lib/collect.mjs）被 Node ESM 模块缓存持有，enable/disable 只会重建插件 fiber 而不会重新求值模块**，因此这两处修复要等**下一次宿主启动**才生效（无需重装、无需动 symlink）。未重启前首屏仍按旧路径等待完整采集。

## gh 按需加载（2026-11-09 追加）

GitHub 的列表查询很便宜、**PR 文件详情很贵**（每次 `gh pr view` 约 0.7–1s，且最多十几条）。因此把详情改成**意图驱动**：

| 数据 | 加载时机 | 理由 |
| --- | --- | --- |
| Issue 列表、PR 列表、身份 | 随信封（冷启动约 2.6s） | 概览「当前关注」、问题入口需要它们 |
| PR 文件清单/提交/组件推断 | **进入「问题排查/开发者」问题链**或**打开 PR 抽屉**时 | 只有这两处会读文件与组件 |

实测：冷启动 8.3s → **2.6s**；单个 PR 补读约 **1.0s**，只影响被打开的那一条。
实现：`collectAll({deferPrDetails:true})`（默认）跳过 `gh pr view` 扇出，PR 标记 `detailStatus:not-fetched`；新增只读路由 `GET /arch-lens/api/pr?number=N`（同样走 `requestRejection` 鉴权门，参数校验，失败明确报 `unavailable`），返回该 PR 详情 + 受影响 Issue 的组件重算结果（与 eager 路径共用 `rankComponentDetails` 排序）；客户端在 `IssueChain`/PR 抽屉里自动补读并合并，未加载时文案为「按需读取」而非「缺失/失败」。

**生效范围**：与上一节相同——client 半已随 enable/disable 生效；Host 半（index.js、lib/collect.mjs）需下次宿主启动才生效。未重启前，详情仍按旧路径随冷启动一起拉取（慢，但功能正确）。

**生效条件（client 产物重读）**：client bundle 的 rev 在条目注册时由文件 mtime/ctime/size 派生。本候选的字节已同步进安装目录（node_modules/dsh-plugin-orgdev-arch-lens/client.js），但运行中的宿主仍持有旧 rev 的内存副本；需要宿主重读产物后浏览器才能拿到 v0.2。可选方式：① 重启 DSH web 进程（启动时重读全部 client 产物，不经 pnpm，不动任何 symlink；注意会中断该宿主上的所有会话，请在合适时机自行执行）；② 由宿主内模块显式调用 `clientModules.rebuilt('dsh-plugin-orgdev-arch-lens')`。**回滚**：`cp /tmp/client-v0.1.1-backup.js <安装目录>/client.js`（或 `git show v0.1.1:client.js`）后按同样方式重读即可。


- **插件入口**：左侧栏「架构透镜」图标 → 主面板 `main`（key `orgdev-arch-lens`）
- **适配版本**：DSH Web profile（侧栏 + main 面板）；Web GUI 地址由宿主决定，本机 play 实例为 `http://127.0.0.1:3092`
- **插件版本**：读 `package.json`（当前 `0.3.0-rc.1`），Host 半与浏览器半不再各写一份；独立包，未修改 DSH 源码
- **数据面**：只在 Host 侧调用账号已有的固定只读接口；浏览器只读同一个 JSON 信封
- **写入面**：不部署、不回滚、不删号、不改配置、不评论、不合并、不触发巡检采集

## 它怎么工作

```
DSH Web (React)
  └─ client.js   侧栏图标 + main 页面（无需打包器，__ModuleLoader__ 经典脚本）
       │  GET /arch-lens/api/snapshot
       ▼
  └─ index.js    只读 HTTP 前缀路由 /arch-lens/api
       ├─ inventory.mjs read       固定巡检快照（只读；DEV 内不能触发采集）
       ├─ cli.mjs inspect          固定 socket GET /status（只读）
       ├─ /run/orgdev-budget       预算租约（只读）
       ├─ git -C /workspace/ainativeorg-dev …   本地源码态（不 fetch、不写）
       ├─ gh issue/pr list/view    GitHub 只读查询（不评论、不合并）
       ├─ deploy/OPS-ACCOUNT.md    权限边界（只读解析，带 mtime/sha256）
       ├─ SKILL.md frontmatter     技能场景（只读）
       ├─ <ontologyPath>/baseline  业务本体六个视图 + 证据锚点 + 生成器报告（只读 JSON）
       └─ 本机回环 HTTP            控制台与本插件 API 自检
```

按需路由（打开详情时才发请求，同一道鉴权门）：

```
GET /arch-lens/api/pr?number=N         一个 PR 的文件清单与组件重算
GET /arch-lens/api/ontology?id=<id>    一个本体节点的长文本（属性说明/步骤/表达式/payload/列定义）
```

Host 半每分钟缓存一次采集结果（可配置），并发请求合并为一次；每个来源单独失败、单独标注。第一条采集会节流保存本地快照（默认 10 分钟），之后可在「快照对比」里选择两个快照比较。

## 数据边界（先评估存放与敏感信息）

**采集到的**：容器名/状态/imageId、控制器检查计数、预算槽与到期时间、Git 分支/HEAD/未提交数量、公开 Issue/PR 元数据与正文截断、权限文档段落与 sha256、技能名/描述、本机回环状态码。

**明确不采集**：环境变量、token、cookie、SSH 私钥、模型密钥、其他账号会话正文/实例/数据、完整敏感日志、Docker socket、宿主目录。Issue/PR 正文在进入页面和快照前会先截断（4 KB）并经过 `redact()`：键名命中 `token|secret|password|credential|cookie|authorization|private key|api key` 的值整体替换，常见的 `ghp_…`、`github_pat_…`、`dsh-…`、`sk-…`、`Bearer …` 形状替换为 `[redacted]`。

**范围过滤**：巡检快照能看到 18 个容器，但页面只展示 `OPS-ACCOUNT.md` 已登记账号的 `winston003 / demo-director / demo-a / demo-b` 工作容器，以及 `gateway / ops-control / converter` 基础设施；其他账号（如 `work-lab-member-*`）与其他项目（`brand-lab-*`）的容器只计数、不展示名称与状态。

**鉴权**：Host 路由在读取任何数据前调用 `ctx.connection.requestRejection({ headers })`，复用控制台同一套 Host / Origin / 签名 Cookie 校验；未登录请求直接 401，不因为“只读”就绕开鉴权门。

**本体模型同样只读**：读的是源码逆向出来的模型元数据（对象名、字段名与类型、规则表达式、证据路径行号），不含任何凭据值或运行数据；长文本（属性说明、行为步骤、规则表达式、事件 payload）不进冷信封，按节点按需读取。文件到能力域的映射是**证据锚点推断**，界面逐处标注，不当作所有权声明。

**快照存放**：`$DSH_HOME/state/orgdev-arch-lens/snapshots/`（默认 `/data/dsh/state/...`），目录 `0700`、文件 `0600`、原子 rename、保留最近 30 个、带 payload SHA-256。**不写入任何 Git 仓库**；现有 `ainativeorg-dev` 的未提交内容不被触碰。快照从本插件安装后才开始记录；安装前的历史不会被“今天的数据”补造，缺失项在对比里显示为缺失。

## 视角与判读

| 视角 | 回答的问题 | 主要内容 |
| --- | --- | --- |
| 全局 | 五层运行栈如何连成一条链 | 入口/Agent/插件/运维/基础设施分层、关系边、未接入项、焦点问题链入口 |
| 业务本体 | 业务对象/行为/规则/事件/场景是什么、证据在哪、模型是否自洽 | 8 个能力域矩阵、六项一致性校验、34 条聚合关联、50 个行为、20 条规则扇出、7 个场景步骤链、11 张报表、39 条权限、8 条已声明排除 |
| 架构师 | 边界、耦合、共享底座 | 组件表、profile bundle、插件面、构建/镜像未接映射 |
| 开发者 | 源码、已合并、未复核候选 | Git 分支/HEAD/未提交、开放 Issue/PR、五态状态格 |
| 运维 | 哪些数据新鲜、哪些过期/没接 | 数据源表、控制层失败/缺口、预算、权限边界、运维流程 |
| 问题排查 | 从问题到组件与证据 | Issue → PR → 变更文件 → 组件 → 证据/未知项 |
| 监事 | 建议 vs 决策、风险 | 待决策/建议分开、权限边界、恢复方式、风险 |

**五态分开**：源码（Git）、已合并（GitHub merge commit）、已构建（**未接入**）、已部署（巡检 imageId，**过期**）、运行（容器 state / 控制层检查，**过期**）。源码或已合并**不能**推出已构建/已部署；页面逐项标注。

**证据等级**：`已验证`（Git/控制层/巡检/文件 sha256）、`推断`（Issue→组件按 PR 变更文件；Issue→PR 按正文引用）、`过期`、`未知`、`缺失`、`未接入`。没有任何示例数据；数据源失败时显示失败与时间，不用演示值冒充实时。

## 安装（当前 profile）

`plugin_manager` 从工作区目录安装（不要手写 profile 的 `package.json`）：

```
action: install_bundle
target: /home/node/草稿/orgdev-arch-lens
```

安装后：

1. `cordis_inspect_query`（Client `Slots.listSubTree`，root `main`）应出现 key `orgdev-arch-lens`，`sidebar.panellist` 应出现 id `orgdev-arch-lens`。
2. 刷新 DSH 页面，点左侧「架构透镜」。
3. Host 路由自检：`GET /arch-lens/api/health` → `{ ok: true, readOnly: true }`。

## 换到另一个 DSH 环境（可移植性）

**能带过去，但要区分三类东西。**

| 类别 | 换环境后 | 说明 |
| --- | --- | --- |
| 浏览器半（侧栏入口、页面、五视角、抽屉、快照对比） | 直接可用 | 只依赖 DSH Web shell 契约（`slots` / `__ModuleLoader__` / `--dsw-alias-*` token），与业务环境无关 |
| 通用数据源（工作区 Git、GitHub、已装插件、技能、DSH 健康） | 改配置即可 | `repoPath`、`repoSlug`、`skillDirs`、`healthUrl` 都是配置项 |
| 当前环境专属集成（orgdev 巡检、控制层 inspect、预算租约、容器账号白名单） | 默认显示「未接入/不可用」 | 不造假；要用就改配置指向等价接口，或删掉对应适配器 |

**可配置项（`cordis.patch.yml` 的 config，全部有默认值）**：`repoPath`（不配则依次探测 `/workspace/ainativeorg-dev`、`~/workspace/ainativeorg-dev`）、`ontologyPath`（不配则 `<repoPath>/ontology`、`~/workspace/ainativeorg-dev/ontology`）、`repoSlug`、`opsClientDir`（默认 /opt/orgdev-ops-client）、`budgetGrantPath`（默认 /run/orgdev-budget/grant.json）、`workAccounts`（数组；空数组=不过滤账号）、`healthUrl`（默认取 `DSH_WEB_URL`，再退到 `http://127.0.0.1:7001`；端口不对时健康来源会显式报不可用，不会假装正常）、`dshHome`、`profileName`、`skillDirs`。代码里通过 `resolveEnvironment()` 统一解析，缺失的集成只会变成显式 unavailable。

**目标环境硬要求**：① 是 **DSH Web** profile（Host 半注入 `webServer`，headless/ACP/TUI 不适用）；② DSH 版本与 0.2.1-rc.5 的 `slots` / `webServer` / `connection.requestRejection` 契约兼容；③ 若 `connection` 门不存在，路由**失败关闭**返回 503 而不是裸奔（防数据泄漏）；④ `gh` 已登录且对 `repoSlug` 有只读权限。

**安装步骤**（新环境）：`dsh plugin --profile <name> install <本目录或 tgz>`（或它在插件管理器里装）→ 在 profile 的 `cordis.patch.yml` 给 `orgdev-arch-lens` 行补 `config`（至少 `repoPath`、`repoSlug`）→ 重启该宿主 → 打开页面确认：10 个来源各自状态、缺失项显示未接入、无演示数据。

**实测降级**（本机模拟缺 ops-client/预算文件）：`inventory/controller/budget = unavailable`，其余 7 个源照常 fresh，页面不崩、gaps 照常列出。

## 回滚 / 恢复

- **停用/卸载**：`plugin_manager remove_bundle`（或 `set_bundle enabled:false`）。Host 路由与侧栏入口一起消失；不触碰业务数据。
- **本地快照**：保留在 `$DSH_HOME/state/orgdev-arch-lens/snapshots/`，可单独删除；不含凭据。
- **无生产写入**：插件没有变更路径，回滚不需要重建服务或恢复账号。

## 测试

```
cd /home/node/草稿/orgdev-arch-lens
npm test
```

覆盖 112 项：新鲜度分档、脱敏（含"源代码文件名里带 cookie/token 不能被键名脱敏误伤"）、Issue/PR 关联（含 `#1` vs `#15` 前缀陷阱）、路径→组件、PR 自述提取、快照 diff 的 added/removed、快照保留与路径穿越、Host 路由 200/400/403/404/405 与"鉴权门先于任何读取"、Client bundle 的注册 key/入口标签/纯函数。

本体相关新增 24 项：锚点解析（`file:301-324,543-576` 多段范围）、反向索引、引用完整性（14 类问题码逐一点名）、锚点校验 pass/越界/缺失三态、投影漂移（多出/缺失/折叠各自点名，且 `unknown` 不得写成 pass）、能力域汇总与扇出排序、权限派生、信封"不含长文本"、未接入 = `unconfigured`、节点详情 404、抽屉投影 join、场景正向/失败分支拆分、`declared` 节点显示「声明 · 未探测」、标签不得出现"健康"。

测试使用合成夹具，不把夹具当真实运行数据；需要外部检出的一项（真实本体基线）在目录缺失时自动 skip。

## 已知缺口（第一轮明确未完成）

1. **构建 ↔ 提交映射**未接入：巡检只有 imageId，不能证明镜像包含当前 HEAD。
2. **运行镜像 ↔ 源码**未接入：部署态只能与源码态并列展示。
3. **模型真实可用性/计费**未接入：只读默认模型配置，不调用模型。
4. **飞书通道**只读插件配置，未做 bot 连通性探测。
5. **实时 client 模块列表**：当前 `clientModules.graph()` 形状未确认，页面显示 0 时会注明“当前接口未返回，不代表未加载”。
6. **快照历史**从安装后开始；安装前没有可比较的历史。
7. **其他账号会话/数据**按权限边界不读取，页面明确显示为“无权限/未接入”。
8. **权限 ↔ 角色映射**未建模：本体 M5 的 `actors` / `roles` / `permissionGroups` 均为空，39 条权限 `dataScope` 全为 `ALL`。页面固定显示这条空缺，透镜**不推断角色**。
9. **投影图漂移**已发现但未修：`yaml/ontology-model.json` 由外部生成器产出，`produces` 多 1 条、`assoc` 折叠 1 对、`step` 折叠 18 处。透镜以 `merged/*.json` 为准并逐条报告，修复属于生成器的责任。

## 页面证据（docs/evidence/）

以下截图为 2026-11-08 在本 profile 真实浏览器（带登录态）中截取，对应 v0.1.1：

| 文件 | 内容 |
| --- | --- |
| `final-global-v4b.png` | 全局视角：入口/Agent/插件/运维/基础设施与关系 |
| `v3-architect.png` | 架构师视角 |
| `final-developer.png` | 开发者视角（源码/已合并/未复核分支） |
| `final-ops2.png` | 运维视角（接口新鲜度与过期标注） |
| `arch-lens-triage3.png` | 问题排查视角：焦点 Issue 下钻链 |
| `v4-supervisor.png` | 监事视角：待用户决定 vs 建议 + 授权红线六项 |
| `final-drawer-pr.png` | PR #36 证据抽屉（文件→组件、自述标注未独立复核） |
| `final-snapshot.png` | 快照保存 |
| `final-compare-facts.png` | 快照前后对比（字段级 97 处变化，不含大数组） |
| `final-plugins-page.png` | Plugins 页卡片：图标与标题正常显示 |

## 文件

- `index.js`：Host 半，只读 HTTP 路由（`/health`、`/snapshot`、`/pr`、`/ontology`、`/snapshots`、`/compare`）
- `lib/collect.mjs`：11 个来源的采集与信封组装
- `lib/ontology.mjs`：本体投影、反向索引、六项一致性校验（纯函数，无 fs/网络）
- `lib/plugin-meta.mjs`：包名与版本单一来源
- `lib/model.mjs`：新鲜度、脱敏、关联、diff 等纯函数
- `lib/snapshots.mjs`：本地快照存储与比较
- `client.js`：侧栏入口与主页面
- `test/`：11 个测试文件
- `cordis.patch.yml`、`locale/*.json`、`icon.svg`：安装与展示资源
