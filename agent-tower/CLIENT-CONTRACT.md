# DSH Agent Tower 插件 · 客户端拼接契约（给并行实现者）

> 本文件是客户端源码（`client-src/*.js`）的**唯一约定**。所有客户端源码都是"片段"，由
> `scripts/build-client.mjs` 按声明顺序**原样拼进同一个函数体**，然后包成 DSH Client 模块。
> 因此：不要写 `import`/`export`，不要写 `use strict`，不要重复定义别人已有的符号。

## 1. 构建产物形态

`node scripts/build-client.mjs` 生成 `client.js`：

```js
window.__ModuleLoader__.load({
  id: '@local/dsh-agent-tower',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const ENV = { React, h, /* 由 boot.js 定义的共享工具挂在这里 */ };
    // ---- client-src/shared.js ----
    ...片段内容...
    // ---- client-src/scene-engine.js ----
    ...片段内容...
    // ---- client-src/review-panel.js ----
    ...片段内容...
    // ---- client-src/boot.js ----
    return BOOT(ENV);
  },
});
```

`client.js` 是**生成文件**，不要手改；改 `client-src/*.js` 后重新构建。

## 2. 片段规则

| 规则 | 说明 |
|---|---|
| 只在自己文件里定义符号 | 加深前缀避免撞名，例如场景引擎统一用 `SE` 开头、评阅面板用 `RP` 开头、共享工具用 `TowerX` 前缀 |
| 需要给别的片段用 | 把符号挂到 `ENV`（例如 `ENV.scene = createSceneEngine;`）。`boot.js` 只读 `ENV` |
| React | 用 `ENV.React` / `ENV.h`。不要 `require` 其他包 |
| 样式 | 组件内联 `style`，颜色一律用主题 token `var(--dsw-alias-*)`；canvas 画面可以用字面色。不要在片段外改 `document.body` |
| 副作用 | 只允许在 React 组件 `useEffect` 内建立/清理（canvas 监听、rAF、定时器）。组件卸载必须清理 |
| 文本 | 中文为主，路径/ID 保持原样 |

## 3. Host 数据契约（同源 `fetch`，相对路径 `/dsh-tower/api/...`）

所有接口都返回 JSON；错误统一 `{ error: string, message?: string }`，HTTP 4xx/5xx。

### `GET /dsh-tower/api/state`
工作台完整状态。**关键结构**（多余字段可忽略）：

```jsonc
{
  "mark": "dsh-agent-tower-host-v1",
  "generatedAt": "ISO",
  "instance": { "profile": "superagent-play", "origin": "http://127.0.0.1:3092" },

  // ① 3092 实例实时数据（唯一真源；不是快照）
  "live": {
    "registry": { "status": "ok", "count": 2, "workspaces": [ {
      "workspaceId": "...", "path": "...", "title": "...", "createdAt": "...", "updatedAt": "...",
      "sessionCount": 5, "sessionIds": ["..."] , "status": "ok" | "missing-dir"
    } ] },
    "agents": [ { "sessionId": "...", "status": "running" | "idle" } ],   // ctx.agents.list()
    "note": "来自 workspaceRegistry / agents 实时服务"
  },

  // ② 视图：owner 的三栋楼个人定义，楼层逐个映射到 ①
  "view": {
    "id": "my-world-v1", "label": "...", "note": "...",
    "towers": [ {
      "id": "a", "label": "A 座", "name": "tower-workbench", "semantic": "...",
      "accent": "#a764d5", "x": -3.2, "z": 0.45,
      "floors": [ {                       // 最多 10 层（多余进 overflow）
        "index": 1, "name": "dsh-personal-agent", "path": "~/workspace/dsh-personal-agent",
        "what": "...", "source": "...",
        "registered": false,
        "registration": "unregistered",    // exact | unregistered | unresolved | snapshot-only | unknown
        "workspaceId": null, "sessionCount": null, "sessionIds": [],
        "registrationNote": "为什么是这个结论"   // 顺手可读的一句话
      } ],
      "overflow": [ "..." ], "overflowNote": "...",
      "sessions": 0                        // 本楼已登记会话合计；未登记不计数
    } ],
    "facilities": [ { "id","label","realSemantics","boundary" } ],
    "annex": { "label","note","items":[...] },
    "projection": { ... }
  },

  // ③ 既有快照：4173 实验目录里的历史材料，全部标 snapshot
  "snapshot": {
    "source": "4173 对照项目（只读）",
    "generatedAt": "文件内自带时间或 mtime",
    "cloudspaceRegistry": { ...原文件... },   // 日常实例 ~/.dsh 的 17 条登记（历史快照）
    "viewsMeta": { "updatedAt": "...", "activeViewId": "my-world-v1" },
    "towersReal": { ... }, "currentWorld": { ... }
  },

  // ④ 评阅：语义与 4173 review-server 完全一致（本机意见，不是组织审批）
  "review": {
    "mode": "local-review",
    "connectedToAgent": false,
    "actor": "本机浏览器用户（非组织账号认证）",
    "items": [ {
      "id":"sensitivity-review", "category":"交付评阅", "icon":"✦",
      "title":"...", "shortTitle":"...", "asker":"...", "location":"A 座 · 顶楼",
      "tower":"a", "floor":7,
      "question":"...", "recommendation":"...", "consequence":"...", "caution":"...",
      "actions": [ { "id":"accept-partial", "label":"..." } ],
      "evidence": [ { "id","label","available","bytes","sha256","modifiedAt" } ],
      "version": "sha...",              // 版本锚定（只含产物类证据）
      "available": true,
      "status": "pending|recorded|deferred|agent-work|source-missing",
      "latestReceipt": { ... } | null,
      "previousVersionReceipt": { ... } | null,
      "machine": false
    } ],
    "receipts": [ { ...最近 50 条... } ],
    "receiptCount": 12,
    "legacyReceiptCount": 8,              // 来自 4173 .review-data 的既有意见条数
    "dshReceiptCount": 4,                 // 3092 插件新记录的条数
    "scope": "只保存本机评阅意见；未同步 ZCode，不批准生产操作。",
    "delivery": "not-connected",
    "executionAuthorized": false,
    "worker": { "autoRun": false, "note": "ZCode worker 默认不自动运行；仅展示既有执行回执" },
    "workerLedger": [ ...既有执行回执（只读）... ]
  },

  // ⑤ 视角记忆（per-floor）
  "camera": {
    "storage": "host-json",               // 重启后仍在
    "memories": { "campus": { "yaw":0.62,"pitch":0.6,"zoom":1 }, "floor:a:1": { ... } },
    "imports": [ { "from":"127.0.0.1:4173", "importedAt":"ISO", "keys": 5 } ],
    "defaults": { "campus": { "yaw":0.62,"pitch":0.6,"zoom":1 }, "floor": { "yaw":0.22,"pitch":0.7,"zoom":1 } }
  },

  // ⑥ 交付物链路（本机 DSH 无该字段 → 永远 UNKNOWN，不补 mock）
  "deliverables": { "status": "unknown", "note": "..." },
  "permissions": { "pageGrantsNothing": true, "localOpinionIsNotApproval": true, "executionAuthorized": false }
}
```

### `GET /dsh-tower/api/review/source?id=<evidenceId>`
白名单材料预览：`{ id, label, text, sha256, bytes, modifiedAt, truncated }`；不可读时 4xx + `{error,message}`。

### `POST /dsh-tower/api/review/decisions`
Body: `{ itemId, decision, note?, version, requestId }`。
- `version` 必须等于当前材料版本，否则 `409 { error:'stale-version' }`（旧意见不套用到新材料）。
- `requestId` 幂等：同 id 重复提交返回已存回执，**不追加第二条**。
- 成功返回 `{ receipt: {...}, written: true }`，其中 `receipt.scope='local-review-only'`、
  `receipt.delivery='not-connected'`、`receipt.executionAuthorized=false`。
- 不调用模型、不启动 Agent、不改 OWNER-ACCEPTANCE/HANDOFF。

### 视角记忆
- `GET /dsh-tower/api/camera` → `{ memories, imports, defaults }`
- `POST /dsh-tower/api/camera` body `{ key, yaw, pitch, zoom }` → 保存一层机位（服务端持久化，重启可恢复）
- `POST /dsh-tower/api/camera/import` body `{ source:"4173-localstorage", payload:{ "agent-tower.camera.v1": {...} } }`
  → 迁移导入，返回 `{ imported: n, keys:[...], provenance:{...} }`
- `GET /dsh-tower/api/camera/export` → 可粘贴导出的 JSON（含 memories 与 provenance）

### `GET /dsh-tower/api/mapping`
17 楼层 vs 登记的逐条核对结果：`{ rows:[{ viewFloor, viewPath, expandedPath, dailyRegistryMatch, playRegistryMatch, verdict, reason }], summary:{...} }`

## 4. Client 面板结构（boot.js 负责）

- `sidebar.panellist`：图标按钮（id=`agent-tower`，order=20，label=中文标题），点击由宿主 dispatch 到 main key。
- `main`：`key='agent-tower'` 的页面组件：
  - 顶部工具条：场景标题、数据来源徽标（实时/快照）、昼夜切换、动画暂停、视角重置、地图跳转、视角记忆状态
  - 主体：canvas 园区/楼层（场景引擎）+ 右侧「待我决定」评阅面板（可收起）
  - 楼层视图：楼层标题、会话小人、交付墙、实时动态
  - 底部：诚实边界条（哪些实时、哪些快照、哪些 UNKNOWN）
- 所有 fetch 带 `cache:'no-store'`；失败时显示"数据桥不可用"，**不得**伪造成功。
