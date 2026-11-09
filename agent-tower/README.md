# @local/dsh-agent-tower · Agent 大楼 3D 工作台（DSH 原生插件）

完全复刻原版 `agent-tower-replica/`（4173）的前端交互、3D 画布与评阅工作台，作为原生面板接入当前 DSH play 实例（`http://127.0.0.1:3092/`）。

## 设计原则：高保真复刻，无冗余“创新”

我们严格遵循“**直接复用原版 HTML/CSS/JS，仅对接真实 DSH 数据**”的原则：
1. **原版 DOM 与样式**：直接复用 `index.html` 的结构、`styles.css` 以及 `review.css`，只将选择器作用域化在 `.dsh-at-host` 内，避免污染宿主外层。
2. **原版事件与按钮**：
   - 园区：3D 拖拽旋转、滚轮缩放、点击楼体或楼层标签进入楼层、小区地图（A/B/C 点击切换与折叠）、视角遥控盘（▲/▼/◀/▶/↺/＋/－）、昼夜切换（浅色/夜间）、日报弹窗、动画暂停。
   - 楼层：顶部标题栏 `← 返回大楼` 按钮（回到园区）、空闲/健身房状态、散座工位、交付物（图书馆抽屉展开/折叠、搜索、原文只读预览）、实时动态。
   - 评阅：右下角 Mascot 猫咪（🐱）点击展开「待我决定」侧栏，包含 3 个 tab（决策摘要/产物预览/证据与原文）、决策动作、确认对话框、历史回执查看。
3. **视角记忆**：沿用原版 `localStorage` 机制（存储键 `agent-tower.camera.v1`，键名 `campus` 与 `floor:<tower>:<floor>`）。不需要也不提供任何多余的跨域指导或 F12 控制台弹窗。
4. **数据对接**：
   - `GET /dsh-tower/api/tower/state`：提供三栋楼（`views.json` 的 `my-world-v1`）、DSH 真实登记的工作区与会话状态、交付物列表。
   - `GET /dsh-tower/api/review/state`：提供评阅待办事项、历史回执、材料摘要。
   - `GET /dsh-tower/api/review/source`：白名单材料原文读取（只读，防越权）。
   - `POST /dsh-tower/api/review/decisions`：本机评阅意见写入，带版本锚定与幂等保护。
   - `GET /dsh-tower/api/asset`：白名单参考图读取。

## 目录结构

```
dsh-plugin/
├── package.json               # 插件清单，导出 host 与 client
├── cordis.patch.yml           # Bundle 补丁，挂载 Host 服务
├── index.js                   # Host 数据路由与服务
├── host/
│   ├── state.js               # 真实工作区与视图映射装配
│   ├── review-core.cjs        # 评阅核心引擎（白名单、版本锚、意见落盘）
│   └── camera.js              # 视角参数校验与基础工具
├── scripts/
│   ├── build-client.mjs       # 将 styles.css + review.css + index.html + app.js + review.js 编译为 client.js
│   └── audit-mapping.mjs      # 17 楼层映射与历史数据审计脚本
├── client.js                  # 编译生成的 DSH 客户端插件包
├── tests/
│   ├── browser-verify.cjs     # 真实无头浏览器全交互验证
│   └── review-camera.test.cjs # 评阅与版本契约单元测试
└── data/                      # 意见流水、审计报告与验证截图
```

## 状态管理与数据隔离

- **可变状态目录**：评阅流水与持久化回执默认写入当前 DSH 实例专属状态目录 `${DSH_HOME:-~/.dsh}/state/agent-tower/data`（可通过 `cordis.patch.yml` 中的 `dataRoot` 自定义覆盖）。
- **隔离性与防污染**：以 `link:` 模式开发安装时，评阅状态不再写入源码目录的 `data/`，避免污染 Git 树；多实例共用插件包时各自分离。
- **持久性与迁移**：插件卸载重装不影响实例目录下的回执；若需迁移评阅数据，直接复制该目录下的 `.review-data/` 即可。

## 验证与测试

```bash
# 1. 编译客户端脚本
node scripts/build-client.mjs

# 2. 跑评阅引擎单元测试
node tests/review-camera.test.cjs

# 3. 跑 3092 真实页面全交互验证（包含进入楼层、返回大楼、猫咪展开评阅、关闭、昼夜、日报、视角遥控）
DSH_URL="$(cd /Users/whilewon/workspace/dsh-superagent-play && ./ctl.sh url)" \
  node tests/browser-verify.cjs
```

## 授权范围白名单与越权防护（v0.1.2，修复 Issue #6）

- **数据范围与多租户隔离**：
  - 默认采用 **Fail-Closed 安全策略**：未配置 `allowedRoots` 且未提供 `DSH_TOWER_ALLOWED_ROOTS` 环境变量时，拒绝向数据面及 `agent_tower_state` 工具全量暴露宿主工作区和会话元数据（`status = 'scope_unconfigured'`，不暴露任何 path/title/sessionIds，仅给出未配置提示与范围外计数）；
  - **白名单路径过滤**：在 `cordis.patch.yml` 中配置 `allowedRoots`（支持 `~/` 展开，如 `~/workspace`、`/workspace/ainativeorg-dev`）后，仅返回白名单路径范围内的工程工作区；
  - **范围外仅做聚合计数**：范围外的工作区与活动会话仅返回统计计数 `outOfScopeCount`，**绝对不返回其 path、title 或 sessionIds**，有效杜绝多租户/跨账号越权读取；
  - **工具即入口保护**：`agent_tower_state` 工具同样严格受 `allowedRoots` 约束，未配置授权范围时调用直接返回安全拦截提示。
