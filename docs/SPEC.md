# 自研规格：个人智能体任务状态机 + 看板（v0.1 草案）

**依据：** 真实任务 [todo-tree 逆向结论](reverse-todo-tree-0.5.0.md) + 对话中的方向选择「自研」（[意图记录](../reports/decision-intents/2026-10-21-chat-self-build.json)，**未签署**）。
**状态：** 设计草案，未实现、未建仓库、未安装依赖。所有条目是提案，不是既有行为。
**目标：** 让 Agent 与人对同一份任务状态达成可验证的一致：Agent 能安全地移动任务，人能看到"为什么它在那一列"，且错误状态在写入前被拒。

---

## 0. 授权与边界

- 本文件只定义结构；**创建仓库、初始化包、安装依赖、改 Profile 都需要单独授权**（当前未授予）。
- 不复用 todo-tree 的代码；只复用其**结构思想**（并列命名、独立事件、独立投影、自带 invariant、patch 行）。todo-tree 为 MIT，若日后确实复制片段，需保留其许可证与版权声明。
- 不执行、不安装 todo-tree，也不把它的行为当作本设计的已验证前提。

---

## 1. 从 todo-tree 学什么、不学什么

| 维度 | 学（已验证的结构） | 不学（已证实的缺口） |
| --- | --- | --- |
| 工具命名 | 自己的 `task_*`，绝不占用 `todo_write` | 不把 flat 的 `todo_write` 当作可改对象 |
| 事件 | 独立事件类型，flat 的 `todo/write` 保持不动 | 不新增"整树替换"事件 |
| 投影 | 独立投影键 + `wire.view`，与 flat 的 `todos` 隔离 | 不在 `turn/start` 整树清空（见 §4 可见性） |
| invariant | 包自有 register + committed 水位 + turn 包围 | **不写不读配置的硬策略**（todo-tree 单 active 与 `allowParallelInProgress` 冲突） |
| 打包 | `dsh.bundle.patch`、`dsh.client`、exports 子路径、`files` 限定 | 每个公开子路径都要带 `types`；发布钩子要跑检查 |
| 契约层次 | 模型侧 schema + description 与持久层校验分开 | 不把未导出函数的拒绝当成对外契约 |

---

## 2. 数据模型（提案）

```ts
type TaskStatus = 'backlog' | 'todo' | 'in_progress' | 'blocked' | 'review' | 'done' | 'cancelled';

interface Task {
  id: string;                  // 稳定 id，创建后不变（nanoid/uuid v7 均可）
  title: string;               // 非空、去首尾空白、同级不要求唯一（id 才是身份）
  description?: string;
  status: TaskStatus;
  column: string;              // 看板列 id；默认与 status 对应，可自定义映射
  order: number;               // 同列内排序（浮点或整数重排，规则见 §3）
  priority?: 'low' | 'normal' | 'high' | 'urgent';
  assignee?: string;           // 'agent' | 'human' | 具体名
  due?: string;                // ISO-8601
  dependsOn: string[];         // 仅引用已存在的 task id
  version: number;             // 乐观并发：每次写入 +1
  createdBy: 'agent' | 'human';
  createdAt: string;
  updatedAt: string;
}

interface Board {
  id: string;                  // 一份会话/工作区一份看板
  columns: { id: string; name: string; statuses: TaskStatus[]; wipLimit?: number }[];
}
```

**与 todo-tree 的根本差别：** 有稳定 id、有单条更新、有列与排序、有依赖与版本号；不是"每次重发整棵树"。

---

## 3. 状态机与看板契约

### 3.1 合法转移（默认表，可配置但必须显式）

| 从 \ 到 | todo | in_progress | blocked | review | done | cancelled |
| --- | --- | --- | --- | --- | --- | --- |
| backlog | ✓ | — | — | — | — | ✓ |
| todo | — | ✓ | ✓ | — | — | ✓ |
| in_progress | ✓ | — | ✓ | ✓ | — | ✓ |
| blocked | — | ✓ | — | — | — | ✓ |
| review | — | ✓ | ✓ | — | ✓ | ✓ |
| done | ✓ | — | — | — | — | ✓ |
| cancelled | ✓ | — | — | — | — | — |

规则：同一状态可原地更新其它字段；`done`/`cancelled` 之外不得跳级（如 `todo → done` 必须经 `in_progress`/`review`，由配置开关允许"快速完成"例外，但要在事件里记录 `fastPath: true`）。

### 3.2 守卫（写入前拒绝，错误对模型可见）

1. `status` 与 `column` 必须一致（列声明了接受的 statuses）。
2. 目标列有 `wipLimit` 时，移动后不得超出；超限报错并给出当前计数。
3. `in_progress` 的并发上限 **由配置决定**：`maxActivePerAgent`（默认 1，允许 `Infinity`）。**invariant 必须读同一配置**，这是对 todo-tree 冲突的直接修正。
4. `dependsOn` 里的任务未 `done` 时，进入 `in_progress` 需要显式 `allowBlockedDependency: true`，否则拒绝。
5. 每次更新必须带 `expectedVersion`；不匹配返回冲突错误（不是静默覆盖）。
6. 删除/取消父任务不级联改动子任务；子任务通过 `dependsOn` 表达。

### 3.3 排序

同列内用稠密整数 `order`，移动时重排该列并只写受影响任务的 `order`；事件里记录 `{ from, to, order }`。不做浮点中点插入，避免精度耗尽。

---

## 4. 事件、投影与可见性

- 事件：`task/created`、`task/updated`、`task/moved`、`task/board`（列定义变更）。**不用整树替换**。
- 投影键：`taskBoard`，fold 规则：created→插入；updated→合并字段；moved→改 status/column/order；board→替换列定义。**不在 `turn/start` 清空**（这是与 todo-tree 的可见性差异：当前看板是常驻状态，不是"本轮计划"）。
- wire：投影带 `viewSchema`（zod），客户端只读投影，不重新解析工具参数。
- 事件必须能重放：fold 只依赖事件序列，不依赖内存缓存。

---

## 5. 不变量（写入前拒绝，且必须配置一致）

1. id 唯一且不可复用；`version` 单增。
2. `status`/`column` 合法且一致。
3. 转移符合 §3.1（或显式 `fastPath`）。
4. WIP 限制（含 `maxActivePerAgent`）——**读取与工具相同的配置**。
5. `order` 在同列内唯一；越界 order 被拒绝。
6. `dependsOn` 只引用存在的 id，且无环（写入时做一次 DFS）。
7. 事件必须位于打开的 turn 内（复用 committed 水位思路）。
8. 只处理自己的事件类型，不约束 flat 的 `todo/write`。

**教训落地：** 任何"配置相关策略"都必须从同一配置源读取；invariant 不得独立硬编码。todo-tree 的单 active 冲突就是反例。

---

## 6. 工具面（模型契约）

| 工具 | 作用 | 关键参数 |
| --- | --- | --- |
| `task_create` | 创建一条 | title、status（默认 todo）、column、priority、assignee、due、dependsOn |
| `task_update` | 改字段 | id、expectedVersion、patch（status/column/title/priority/assignee/due） |
| `task_move` | 看板内移动 | id、expectedVersion、toColumn、toStatus、order |
| `task_query` | 读 | 过滤条件（status/column/assignee/due 区间） |
| `task_delete` | 取消/归档 | id、expectedVersion、mode: cancel\|archive（默认 cancel） |

共同约束：每次调用返回受影响任务与全盘计数（`byStatus`、`byColumn`、WIP 占用）；描述里明确"整盘替换不存在、必须用 id 操作"；非 agent session 调用 `task_*` 直接拒绝（写操作需要归属会话）。

**与官方 flat todo 并存的纪律（照 todo-tree 的做法）：** 名字不同、事件不同、投影不同；不 disable flat 行；在 patch 注释里写清"同名 agent-scope 行会遮蔽 host-scope"。

---

## 7. 打包与发布（修正 todo-tree 的四个缺口）

1. **每个公开子路径都有 `types` 条件**：`./invariant`、`./types`、`./client`、`./board` 全部成对。
2. **发布钩子跑检查**：`prepublishOnly: "npm run check"`（typecheck + build + test），而不是只依赖 `prepare`。
3. **包名与 invariant ownership 一致**：不在 manifest 与 register 之间制造 scope 差异；若要保留 unscoped 发布名，ownership key 也用它，并在注释说明。
4. **`files` 与实际发货一致**：不列不存在文件；`lib/`、`src/`、`cordis.patch.yml`、README、LICENSE 明确。

manifest 形状（与官方一致的部分）：`dsh.bundle.patch`、`dsh.client`（platform web + inject 两项）、`engines.node`、peer 依赖固定到官方已发布范围。

---

## 8. 测试与独立验证计划

1. **状态机表单测**：所有合法/非法转移逐格断言（用 §3.1 表生成，防止手写漏洞）。
2. **守卫单测**：WIP、版本冲突、依赖未满足、order 冲突。
3. **投影 golden test**：固定事件序列 → 期望看板 JSON。
4. **invariant 一致性测试**：配置 `maxActivePerAgent=2` 时，合法双 active 必须通过（对 todo-tree 冲突的回归）。
5. **loader smoke**（需要授权后在新仓库/开发 Profile 中做）：patch 行能被加载、flat 行仍启用。
6. **独立验证**：实现完成后，由一个没看过实现思路的会话只读代码复核上述契约；结果用 `npm run outcome:record` 绑定到本决定，再由 `outcome:state` 检查决定是否仍有效。

---

## 9. 待你决定的三个问题

1. **仓库位置与命名**：建议 `/Users/whilewon/workspace/dsh-task-board`（独立仓库，与 dsh-personal-agent 分离）。是否由我初始化？
2. **v0 是否包含 Web UI**：建议先做服务端契约 + 无 UI 的 loader smoke，UI 放到 v0.1；否则范围会立刻膨胀。
3. **状态集是否就是 §3.1 的 7 个**：建议先冻结 backlog/todo/in_progress/blocked/review/done/cancelled；少一个 `blocked` 会让人用 `in_progress` 撒谎。

在这三个问题有答复前，我只停留在规格层，不创建仓库、不装依赖。
