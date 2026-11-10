# 交付报告 · Agent 大楼 3D 工作台 DSH 原生插件

> **历史报告（v0.1.2）**：以下记录只代表 2026-11-09 的复刻版，不再作为当前语义或验收依据。
> v0.2.0 已修正本文所述的全局样式“局部约束”、实时 KPI 和交付物口径；当前契约见 `CLIENT-CONTRACT.md`，
> 当前对象语义见 `bundled-data/agent-tower-replica/TOWER-ONTOLOGY.md`。

- 日期：2026-11-09
- 实例：DSH play 实例（`superagent-play` profile，`http://127.0.0.1:3092/`）
- 插件包：`agent-tower-replica/dsh-plugin/`（包名 `@local/dsh-agent-tower`，已安装并生效）
- 对照入口：`http://127.0.0.1:4173/`（原 4173 页面及数据完全保留，文件未被修改）

---

## 1. 核心改进与调整说明

根据你的直接反馈：“**原先没有的，就不要加这样的功能和文字了。其实从原有 html 转为现在 3d 插件，真的不需要太多创新。你相当于是 copy，然后改，对接真实的 dsh 而已。**”

我们彻底清理了前期过度封装的自创逻辑，回到纯粹的“**高保真复刻 + 真实底座对接**”路线：
1. **彻底删除了任何多余的自创弹窗与指导文字**：删除了“从 4173 导入每层视角记忆”、“F12 控制台脚本执行说明”、“映射核对”、“视图定义”等原版完全没有的冗余弹窗与文案。
2. **完全复用 4173 原版 HTML 节点与样式**：
   - 包含原版完整的 `#campus-brand`、`#campus-kpis`、`#campus-toolbar`、`#camera-control`、`#floor-heading`、`#sessions-btn`、`#floor-pills`、`#activity-card`、`#artifacts-card`、`#minimap`、`#control-tip`、`#mascot-btn`、`#toast`、`#overlay`、`#reference-layer` 等结构。
   - 样式直接复用 `styles.css` 与 `review.css`，做局部命名空间约束（`.dsh-at-host`），既保证 100% 原版视觉一致，又不泄漏污染 DSH 外层。
3. **完全复用原版交互逻辑与按钮事件**：
   - 点击 3D 楼层标签进入楼层，顶部标题栏出现 `← 返回大楼` 按钮。
   - 点击 `← 返回大楼` 按钮流畅回到园区全景。
   - 点击右下角猫咪 Mascot（🐱）正常展开「待我决定」评阅侧栏；点击侧栏 ✕ 关闭。
   - 点击顶部昼夜切换（浅色/夜间）、日报（今日运行简报）、动画暂停。
   - 视角控制盘（▲/▼/◀/▶/↺/＋/－）及鼠标拖拽/滚轮正常交互并保存。
4. **视角记忆完全沿用原版设计**：使用浏览器同一套 localStorage 键名 `agent-tower.camera.v1`，按 `campus` 与 `floor:<tower>:<floor>` 自动记忆和读取，不需要任何人工复杂搬迁步骤。

---

## 2. 真实数据对接与分层事实

在 3092 实例中，我们通过 Host 插件（`index.js` 及 `/dsh-tower/api/*`）完成底座真实接口对接：

1. **真实 DSH 实时数据**：
   - 3092 实例实时包含 2 个已登记工作区（`whilewon` 2 会话、`default-workspace` 5 会话）与活动 Agent 实例。
   - 顶部 KPI 中的会话数与状态直接由实时底座统计提供。
2. **个人定义视图（三栋楼）**：
   - 保留 `views.json` 的三栋楼（A 座 `tower-workbench`、B 座 `tower-org-collab`、C 座 `tower-knowledge-product`）及 17 个展示楼层。
   - 17 个楼层在 3092 实例中如实标明登记状态：由于这 17 个工程目录未在 3092 DSH 实例中登记为 workspace，如实展示“未登记/状态未知”，绝不造假或强行编造 mock 数据。
3. **真实交付物与评阅材料**：
   - 交付物列表与预览直接读取磁盘实际材料文件（`reportE`、`resultsE`、`reviewE`、`workerLedger` 等）。
   - 评阅待办事项完全保持 4173 语义，点击决定落盘至本地流水，严格遵循“本机评阅模式：意见只落盘本机 · 未连接执行方 / 组织审批”的语义界限。
4. **未接通项**：
   - 平台级 session→deliverables 链路本机 DSH 无该字段，页面显式显示 `本机 UNKNOWN(不补模拟)`。

---

## 3. 真实页面验证记录（Chromium 端到端）

在 `http://127.0.0.1:3092/` 执行全新真实无头 Chrome 探针验证，覆盖 10 项核心端到端交互：

| # | 验证项 | 结果 |
|---|---|---|
| 1 | DSH 侧边栏点击原生入口「Agent 大楼 3D」 | PASS |
| 2 | 4173 原版组件全部完整挂载（Canvas、Brand、KPIs、Toolbar、Camera、Mascot、Minimap、28 标签） | PASS |
| 3 | 真实点击 3D 楼层标签进入对应楼层（如 A 座 F1，楼层标题、工位、交付物卡片展开） | PASS |
| 4 | 真实点击 `← 返回大楼` 按钮流畅回到园区全景（楼层元素隐藏，品牌栏与大楼数据恢复） | PASS |
| 5 | 真实点击右下角猫咪 Mascot 展开「待我决定」评阅侧栏（7 个队列项、3 个 Tab） | PASS |
| 6 | 真实点击评阅侧栏右上角 ✕ 按钮平滑收起评阅面板 | PASS |
| 7 | 真实点击顶部工具栏昼夜切换按钮（浅色 ↔ 夜间配色切换） | PASS |
| 8 | 真实点击「日报」按钮弹出「今日运行简报」模态对话框 | PASS |
| 9 | 真实点击模态对话框右上角 ✕ 按钮正常关闭 | PASS |
| 10 | 真实点击视角控制盘（倾斜、旋转、缩放、重置，并在 localStorage 中记住视角） | PASS |

控制台 0 错误，0 异常抛出。验证截图已归档至 `dsh-plugin/data/screenshots/native-verified.png`。

---

## 4. 回退与旧版保留

- 4173 旧版环境（`http://127.0.0.1:4173/`）、`app.js`、`views.json`、`.review-data/` 均原样保留，随时可用作为基准对照。
- 日常 DSH 实例（`~/.dsh`）未被触碰。
- 插件可随时独立启停或卸载：
  ```bash
  # 停用插件
  dsh plugin --profile superagent-play disable @local/dsh-agent-tower

  # 卸载插件
  dsh plugin --profile superagent-play remove @local/dsh-agent-tower
  ```
