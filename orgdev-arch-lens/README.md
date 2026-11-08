# orgdev 架构透镜（dsh-plugin-orgdev-arch-lens）

在 DSH Web 里打开的一个**只读**插件：先看 orgdev DEV 的全局（入口 → Agent → 插件 → 运维 → 基础设施），再按架构师 / 开发者 / 运维 / 问题排查 / 监事切换，从一条真实 Issue 下钻到 PR、组件、原始证据、采集时间与未知项。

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

**生效条件（client 产物重读）**：client bundle 的 rev 在条目注册时由文件 mtime/ctime/size 派生。本候选的字节已同步进安装目录（node_modules/dsh-plugin-orgdev-arch-lens/client.js），但运行中的宿主仍持有旧 rev 的内存副本；需要宿主重读产物后浏览器才能拿到 v0.2。可选方式：① 重启 DSH web 进程（启动时重读全部 client 产物，不经 pnpm，不动任何 symlink；注意会中断该宿主上的所有会话，请在合适时机自行执行）；② 由宿主内模块显式调用 `clientModules.rebuilt('dsh-plugin-orgdev-arch-lens')`。**回滚**：`cp /tmp/client-v0.1.1-backup.js <安装目录>/client.js`（或 `git show v0.1.1:client.js`）后按同样方式重读即可。


- **插件入口**：左侧栏「架构透镜」图标 → 主面板 `main`（key `orgdev-arch-lens`）
- **适配版本**：DSH `0.2.1-rc.5`，profile `webnative`（当前 Web GUI `http://127.0.0.1:7001`）
- **插件版本**：`0.1.1`（独立包，未修改 DSH 源码，不写 profile 的 `package.json`）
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
       └─ 本机回环 HTTP            控制台与本插件 API 自检
```

Host 半每分钟缓存一次采集结果（可配置），并发请求合并为一次；每个来源单独失败、单独标注。第一条采集会节流保存本地快照（默认 10 分钟），之后可在「快照对比」里选择两个快照比较。

## 数据边界（先评估存放与敏感信息）

**采集到的**：容器名/状态/imageId、控制器检查计数、预算槽与到期时间、Git 分支/HEAD/未提交数量、公开 Issue/PR 元数据与正文截断、权限文档段落与 sha256、技能名/描述、本机回环状态码。

**明确不采集**：环境变量、token、cookie、SSH 私钥、模型密钥、其他账号会话正文/实例/数据、完整敏感日志、Docker socket、宿主目录。Issue/PR 正文在进入页面和快照前会先截断（4 KB）并经过 `redact()`：键名命中 `token|secret|password|credential|cookie|authorization|private key|api key` 的值整体替换，常见的 `ghp_…`、`github_pat_…`、`dsh-…`、`sk-…`、`Bearer …` 形状替换为 `[redacted]`。

**范围过滤**：巡检快照能看到 18 个容器，但页面只展示 `OPS-ACCOUNT.md` 已登记账号的 `winston003 / demo-director / demo-a / demo-b` 工作容器，以及 `gateway / ops-control / converter` 基础设施；其他账号（如 `work-lab-member-*`）与其他项目（`brand-lab-*`）的容器只计数、不展示名称与状态。

**鉴权**：Host 路由在读取任何数据前调用 `ctx.connection.requestRejection({ headers })`，复用控制台同一套 Host / Origin / 签名 Cookie 校验；未登录请求直接 401，不因为“只读”就绕开鉴权门。

**快照存放**：`$DSH_HOME/state/orgdev-arch-lens/snapshots/`（默认 `/data/dsh/state/...`），目录 `0700`、文件 `0600`、原子 rename、保留最近 30 个、带 payload SHA-256。**不写入任何 Git 仓库**；现有 `ainativeorg-dev` 的未提交内容不被触碰。快照从本插件安装后才开始记录；安装前的历史不会被“今天的数据”补造，缺失项在对比里显示为缺失。

## 视角与判读

| 视角 | 回答的问题 | 主要内容 |
| --- | --- | --- |
| 全局 | 五层如何连成一条链 | 入口/Agent/插件/运维/基础设施分层、关系边、未接入项、焦点问题链入口 |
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

## 回滚 / 恢复

- **停用/卸载**：`plugin_manager remove_bundle`（或 `set_bundle enabled:false`）。Host 路由与侧栏入口一起消失；不触碰业务数据。
- **本地快照**：保留在 `$DSH_HOME/state/orgdev-arch-lens/snapshots/`，可单独删除；不含凭据。
- **无生产写入**：插件没有变更路径，回滚不需要重建服务或恢复账号。

## 测试

```
cd /home/node/草稿/orgdev-arch-lens
npm test
```

覆盖：新鲜度分档、脱敏、Issue/PR 关联（含 `#1` vs `#15` 前缀陷阱）、路径→组件、PR 自述提取、快照 diff 的 added/removed、快照保留与路径穿越、Host 路由 200/404/405/跨源 403、Client bundle 的注册 key/入口标签/纯函数。测试使用合成夹具，不把夹具当真实运行数据。

## 已知缺口（第一轮明确未完成）

1. **构建 ↔ 提交映射**未接入：巡检只有 imageId，不能证明镜像包含当前 HEAD。
2. **运行镜像 ↔ 源码**未接入：部署态只能与源码态并列展示。
3. **模型真实可用性/计费**未接入：只读默认模型配置，不调用模型。
4. **飞书通道**只读插件配置，未做 bot 连通性探测。
5. **实时 client 模块列表**：当前 `clientModules.graph()` 形状未确认，页面显示 0 时会注明“当前接口未返回，不代表未加载”。
6. **快照历史**从安装后开始；安装前没有可比较的历史。
7. **其他账号会话/数据**按权限边界不读取，页面明确显示为“无权限/未接入”。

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

- `index.js`：Host 半，只读 HTTP 路由
- `lib/collect.mjs`：10 个来源的采集与信封组装
- `lib/model.mjs`：新鲜度、脱敏、关联、diff 等纯函数
- `lib/snapshots.mjs`：本地快照存储与比较
- `client.js`：侧栏入口与主页面
- `test/`：5 个测试文件
- `cordis.patch.yml`、`locale/*.json`、`icon.svg`：安装与展示资源
