# 交付报告 · Agent 大楼 3D 工作台 DSH 原生插件

- 当前版本：v0.2.0（2026-11-10 事实优先与交互保真重构版）
- 实例：DSH play 实例（`superagent-play` profile，`http://127.0.0.1:3092/`）
- 插件包：`dsh-plugin-agent-tower`（包名 `@local/dsh-agent-tower`，已安装并生效）
- 对照入口：`http://127.0.0.1:4173/`（原 4173 页面及数据完全保留）

---

## 1. v0.2.0 事实优先与交互保真重构

在保持“高保真复刻、无冗余自创”原则的基础上，v0.2.0 完成了数据事实、安全门禁与前端交互的系统性加固：

1. **楼宇投影事实优先**：
   - 会话仅通过 workspace 全路径精确匹配进楼层，不再将全局或其它目录的会话串层塞入每个楼层。
   - 4173 评阅档案显式标注为 `provenance: 4173-review-archive`（打开时快照材料），不冒充实时底座会话产物。
   - 楼层空工位与未登记状态诚实展现，不自动伪造会话小人。

2. **数据面与通道安全门禁**：
   - 严格采用 Fail-Closed 策略：未配置 `allowedRoots` 白名单时，除存活探针外完整数据面接口全部关闭，防止越权读取宿主其它目录。
   - 页面写令牌（`writeToken`）与助理回执独立通道凭据分离，防止页面交互假借助理身份改写执行流水。
   - 统一文件系统写盘护栏（`host/guards.js`），支持软链接目录（兼容 macOS `/var` -> `/private/var`），严禁跨目录逃逸。

3. **前端样式作用域化（彻底杜绝宿主污染）**：
   - 通过 `scopeCssBlock` 将 `styles.css` 与 `review.css` 的全部选择器（包括 `@media` 媒体查询内部规则与全局 reset 规则 `*`、`button`、`input` 等）严格限定在 `.dsh-at-host` 容器内。
   - 宿主外层及全局 DOM 按钮/输入框样式完全不受大楼插件影响。

4. **交互坐标与工位几何对齐**：
   - **热点测距坐标换算**：画布 `pointerup` 测距时自动减去 `canvas.getBoundingClientRect()` 的 `left/top` 偏移量，彻底修复 DSH 侧边栏/顶部栏布局偏移导致楼体点击失效或误命中的 Bug。
   - **工位与标签几何统一**：抽象共享 `seatSlot(index)` 算法，13 个工位小人与 13 个会话气泡在三维空间中点对点精准咬合；超出 13 个的会话显示 `+N 更多会话` 气泡按钮并可点击展开完整列表。
   - **模态弹窗生命周期**：全局支持 `Escape` 快捷键收起弹窗，支持触发元素记录与焦点自动恢复（`lastFocusedElement`）。
   - **异步预览防竞态**：材料原文预览引入单调递增 `activeDocRequestId`，关闭弹窗或切换材料时作废在途网络请求，杜绝异步回调覆盖已打开弹窗的并发竞态。
   - **动画调度与能耗优化**：移除闲置状态下的无意义 `requestAnimationFrame` 死循环，拖动与交互统一采用 `scheduleRender` 帧率合并调度。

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

## 3. 自动化测试与验证覆盖

目前全套自动化测试套件共 27 项测试全部通过：

```bash
npm test
```

- `tests/client-bundle-guard.test.mjs`：样式作用域无泄漏（0 个未前缀全局选择器）、热点局部坐标转换、工位与气泡几何对齐、Escape 键盘支持、requestId 防竞态。
- `tests/http-contract.test.mjs`：Fail-Closed 范围门禁、写令牌分离、投影字段校验。
- `tests/live-doc-anchor.test.mjs`：活文档改写不使意见陈旧、产物改写旧版本拦截。
- `tests/review-camera.test.cjs`：评阅引擎材料读取、幂等保护、视角记忆持久化与导入导出。
- `tests/scope-security.test.mjs`：多租户白名单过滤、同前缀兄弟目录越权阻断。
- `tests/state-mapping.test.mjs`：真实工作区与孤儿工作区映射核对。
- `tests/tower-projection.test.mjs`：楼层会话精确匹配、楼层档案隔离与空态呈现。
- `tests/tower-link.test.cjs`：同进程跨插件服务联动契约与回执通道。

---

## 4. 回退与插件管理

- 4173 旧版环境（`http://127.0.0.1:4173/`）、`app.js`、`views.json`、`.review-data/` 均原样保留，随时可用作为基准对照。
- 日常 DSH 实例（`~/.dsh`）未被触碰。
- 插件可随时独立启停或卸载：
  ```bash
  # 停用插件
  dsh plugin --profile superagent-play disable @local/dsh-agent-tower

  # 卸载插件
  dsh plugin --profile superagent-play remove @local/dsh-agent-tower
  ```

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
