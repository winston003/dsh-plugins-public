# Agent 大楼 3D 工作台（DSH 原生插件）

当前版本：**0.2.0**。这是 DSH 原生侧栏面板中的 Canvas 等距投影工作台，不是独立 4173 应用，也不依赖 WebGL。

## 当前定位

- 园区：owner 自定义的 ViewGroup / Project Placement、昼夜、日报、小区地图、拖拽缩放与逐层机位。
- 楼层：只显示经完整路径精确绑定的 Workspace Session；无绑定时显示空工位和未登记原因。
- 评阅：当前为**固定 4173 实验档案评阅**，提供摘要、材料预览、证据、版本锚与本机回执；不是通用 DSH 待办总线。
- 数据：事实、视图、历史快照和评阅档案分层；单次打开页面称“打开时快照”，不冒充持续实时。
- 权限：页面展示不产生权限，本机意见不等于组织审批或生产执行授权。

对象与投影语义见 `bundled-data/agent-tower-replica/TOWER-ONTOLOGY.md`。

## 数据接口

同源接口统一以 `/dsh-tower` 为前缀：

| 接口 | 用途 |
|---|---|
| `GET /api/state` | 完整状态；包含 scope 内的 registry、view、mapping、review、selection 与 followups |
| `GET /api/tower/state` | Canvas 只读投影；逐层 `floorMeta.sessions/documents/activity` |
| `GET /api/review/state` | 固定 4173 实验档案评阅队列与回执 |
| `GET /api/review/source?id=...` | 白名单材料只读预览 |
| `POST /api/review/decisions` | 本机意见写入，带版本锚、幂等与乐观锁 |
| `GET/POST /api/selection` | 页面选中线索；Workspace 仍需实时 scope 复核 |
| `GET /api/followups` | 助理回执只读列表 |
| `POST /api/followups` | 独立助理通道写入；页面 writeToken 无权调用 |
| `GET /api/mapping` | 视图 Placement 与实时 registry 的映射审计 |

除无敏感信息的 `GET /api/ping` 外，未配置 `allowedRoots` 时，HTTP 数据、材料、回执和写接口全部 fail-closed。

### 楼层投影规则

1. 只有 `registration=exact` 且 workspaceId 实时复核通过，Session 才进入楼层。
2. 父目录 Workspace 的 Session 不被子目录继承；未绑定 Session 进入 `unassignedSessions`。
3. `floorMeta.sessions/documents/activity` 逐层隔离，顶层数组仅用于园区汇总。
4. `documents[].provenance=4173-review-archive` 表示固定实验评阅材料，`producedBySessionId=null`；不冒充 Session 产物。
5. `presence=live-instance` 与 `executionStatus=unknown` 分离，不虚构 running/idle。

## 配置

```yaml
allowedRoots:
  - ~/workspace
sourceRoot: ""       # 默认使用插件 bundled-data
followupToken: ""   # 默认关闭 HTTP 助理回执写入
# dataRoot: ""      # 默认 ${DSH_HOME}/state/agent-tower/data
```

也可用环境变量：

- `DSH_TOWER_ALLOWED_ROOTS`
- `DSH_TOWER_DATA_ROOT`
- `DSH_TOWER_FOLLOWUP_TOKEN`

HTTP 助理回执使用独立请求头 `x-dsh-tower-followup-token`；不要把该令牌放入页面、URL 或仓库。Personal Agent 同进程调用仍可使用 `agentTowerLink` Host 服务。

## 唯一构建链

```bash
npm run build        # bundled-data + scripts/build-client.mjs → client.js
npm run build:check  # 重建并检查生成物是否与仓库一致
```

- `client.js` 是生成文件，不手改。
- `client-src/` 是未接入的历史实验，不是当前构建输入。
- 构建不读取个人 `.zcode` 路径；发布清单包含构建脚本和仓内输入。

## 验证

```bash
npm test

DSH_URL="$(cd /Users/whilewon/workspace/dsh-superagent-play && ./ctl.sh url)" \
  npm run test:browser
```

测试覆盖 scope 全响应防泄露、精确映射/orphan、独立回执通道、逐层数据隔离、空工位、Canvas 偏移点击、样式隔离、评阅版本与幂等。浏览器验收需要真实 DSH 实例；取消、跳过或环境缺失不算通过。

## 文件导航

- `index.js`：Host HTTP、鉴权、独立通道与工具入口
- `host/state.js`：scope、实时事实与视图映射
- `host/tower-projection.js`：逐层只读投影
- `host/guards.js`：scope 与独立通道门禁
- `host/review-core.cjs`：固定档案评阅、白名单与 append-only 账本
- `scripts/build-client.mjs`：唯一客户端构建入口
- `tests/`：单元、契约和真实浏览器验证
