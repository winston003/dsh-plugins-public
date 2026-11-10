# DSH Agent Tower 插件 · 当前客户端契约

> 本文件描述**正在运行的生成客户端**。唯一构建入口是 `scripts/build-client.mjs`，
> 输入为 `bundled-data/index.html`、`styles.css`、`review.css` 与 builder 内的场景逻辑。
> `client-src/` 是未接入的历史实验，不属于本契约。

## 1. 构建与宿主边界

- `npm run build` 生成 `client.js`；生成文件不手改。
- 构建只能使用仓内输入，不得回退到个人绝对路径。
- 客户端注册 DSH `sidebar.panellist` 与 `main`，通过同源 `/dsh-tower/api/*` 获取数据。
- Canvas、标签、评阅 DOM 和样式必须与宿主隔离；不得用全局 `button/input/.app` 等选择器污染 DSH。
- Canvas 事件必须把 viewport 坐标转换为 Canvas 局部坐标后再做 hotspot 命中。
- 副作用在组件卸载时清理；动态路径、目录名和文件名必须转义或使用安全 DOM API。

## 2. 数据新鲜度与语义

- `cache: no-store` 仅表示请求时不使用 HTTP 缓存。
- 单次 bootstrap 的结果称 `liveMode=snapshot-on-load` / “打开时快照”，不称持续实时。
- 请求失败显示“数据不可用”及真实空态，不保留旧 KPI，也不改写为演示数据。
- `presence` 与 `executionStatus` 分离；没有真实状态时为 `unknown`。
- 未登记 Placement 可以展示项目说明和空工位，但不能显示真实 Session 小人。

## 3. `GET /dsh-tower/api/tower/state`

```jsonc
{
  "generatedAt": "ISO",
  "live": true,                       // scope 已配置且 registry 请求成功
  "liveMode": "snapshot-on-load",
  "source": "打开时快照 · ...",
  "towers": [{
    "id": "workbench",
    "label": "A 座 · 个人智能工作台",
    "status": "未接 · 无精确登记层",
    "floors": ["项目名"],
    "floorMeta": [{
      "index": 1,
      "name": "项目名",
      "path": "~/workspace/project",
      "expandedPath": "/Users/.../project",
      "registration": "exact | unregistered | missing-dir | unresolved",
      "registered": false,
      "workspaceId": null,
      "sessionCount": null,
      "sessionIds": [],
      "sessions": [{                 // 仅 exact Workspace 的实际 Session
        "sessionId": "session-...",
        "workspaceId": "workspace-...",
        "presence": "live-instance | registered-only",
        "executionStatus": "unknown",
        "provenance": "workspaceRegistry"
      }],
      "documents": [{                // 当前层评阅档案，不是 Session 产物
        "sid": "reportE",
        "reviewItemId": "sensitivity-review",
        "provenance": "4173-review-archive",
        "producedBySessionId": null,
        "bytes": 123,
        "sha256": "...",
        "time": "ISO"
      }],
      "activity": []                  // 当前层回执或登记事实，不跨层兜底
    }],
    "overflow": []
  }],
  "sessions": [],                     // 园区已分配 Session 汇总
  "unassignedSessions": [],           // scope 内未精确绑定的真实 Session
  "documents": [],                    // 园区评阅档案去重汇总
  "deliverablesStatus": "4173-review-archive",
  "registrySummary": {
    "registeredSessionCount": 0,
    "assignedSessionCount": 0,
    "unassignedSessionCount": 0,
    "overflowCount": 0
  }
}
```

客户端进入楼层后只能读取当前 `floorMeta[state.floor-1]` 的 `sessions/documents/activity` 与路径。
顶层数组只用于园区汇总，禁止作为楼层数据兜底。

## 4. 完整状态与 scope

`GET /dsh-tower/api/state` 返回事实层、视图层、映射、评阅、selection 和 followups。
除无敏感信息的 ping 外，未配置 `allowedRoots` 时，所有 HTTP 数据与写接口返回：

```json
{ "error": "scope_unconfigured", "message": "未配置 Agent 大楼数据授权范围" }
```

HTTP 状态为 403。`agent_tower_state` 工具可以返回安全降级摘要，但不得包含未配置 scope 的材料、路径或账本。

## 5. 评阅档案

- `review.queueKind=fixed-review-archive`
- `review.queueLabel=4173 实验档案评阅`
- `review.genericTaskQueue=false`
- 决定写入：`POST /api/review/decisions`，继续使用 `version`、`requestId`、`expectedReceiptId`。
- 本机意见不是组织审批，不自动定稿、发布、调用模型或启动 Agent。

## 6. 页面与助理写通道

- 页面 `writeToken` 仅用于其获授权的 selection/camera/review 动作。
- `POST /api/followups` 必须携带独立 `x-dsh-tower-followup-token`。
- 独立令牌来自 Host 配置 `followupToken` 或环境变量 `DSH_TOWER_FOLLOWUP_TOKEN`，不得通过 `/api/state` 下发。
- 未配置独立令牌返回 503 `followup_channel_unconfigured`；页面令牌不能替代。
- `origin=personal-agent` 是必要声明，但不是充分的来源证明；可信来源由独立通道或 Host 内部调用保证。

## 7. 验收契约

默认测试与真实浏览器验收至少覆盖：

1. 完整响应 scope/redaction，而非只检查 `state.live`。
2. exact / unregistered / missing / orphan 正反例。
3. 不同楼层的路径、Session、档案、活动互不相同；无 exact 时无真实小人。
4. 未绑定 Session 只进入未分配区。
5. 独立 followup 通道拒绝页面令牌。
6. 非零 Canvas 偏移点击、宿主样式隔离、动态文本不注入。
7. 评阅版本锚、幂等、乐观锁和既有账本防误写。
8. 干净构建后 `client.js` 无差异；取消或环境缺失不算浏览器验收通过。
