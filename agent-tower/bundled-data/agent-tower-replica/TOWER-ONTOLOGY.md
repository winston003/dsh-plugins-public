# 大楼本体与视图定义规范（TOWER-ONTOLOGY v3，2026-11-10）

> 目的：让人和 Agent 区分**业务事实、视觉位置、查询投影与评阅档案**。
> 本文件是语义维护源；`views.json` 是 owner 的摆放实例；`host/state.js` 负责事实映射，
> `host/tower-projection.js` 负责只读场景投影；`review-core.cjs` 只执行本机评阅账本。
> v3 经 owner 在本次改造中确认：不再把主题分组冒充物理目录，也不再把未登记目录冒充 Workspace。

## 一、业务事实对象

| 对象 | 定义与最小锚点 | 不得推断 |
|---|---|---|
| **Project** | owner 想在大楼中看到的一件事或一个工程；可指向一个目录 | Project 存在不等于 DSH Workspace 已登记 |
| **Directory** | 文件系统目录，组织资源 | 目录存在不等于工作区；父目录登记不被子目录继承 |
| **Workspace** | workspaceRegistry 中独立 `workspaceId/path/sessionIds` 的登记对象 | 不由 basename、记忆或主题分组推定 |
| **Agent / AgentSession** | Agent 是稳定身份；Session 是一次具体执行会话 | 多个 Session 不等于多个 Agent；live-instance 不等于 running/idle |
| **Goal / Task / TaskAttempt** | Goal 分解为 Task；一次执行或重试是一个 Attempt | 重试不得覆盖旧 Attempt；Session 不自动等于 Task |
| **Artifact** | 带 `version/digest/producedByAttemptId` 的不可变内容版本 | 文件存在不证明由某 Session 产生 |
| **Decision** | 对带版本 Goal/Task/Artifact 的独立裁决 | Decision 不等于执行授权或验收完成 |
| **Receipt** | 命令成功、拒绝或冲突的 append-only 回执 | Receipt 不等于 Decision，也不等于 Artifact |
| **DomainEvent** | 带序号、发生时间、生产者和关联 ID 的已发生事实 | 不用动画帧、页面点击或静态装饰冒充领域事件 |

可变对象写操作应携带 `expectedRevision`；Artifact 版本不可变，Decision/Receipt/DomainEvent 只追加。

## 二、视觉与投影对象

| 对象 | 定义 | 能力边界 |
|---|---|---|
| **BuildingView / 园区视图** | 权限过滤后的查询投影与场景配置 | 不复制事实，不产生权限 |
| **ViewGroup / 楼** | 一个主题分组，例如工作台、组织协作、知识产品 | 不再要求必须是物理大目录 |
| **Placement / 层** | Project 在某个 ViewGroup 中的位置 | Placement 可绑定 Workspace，也可保持未登记 |
| **小人** | 当前 Placement 经精确 Workspace 绑定后拥有的 AgentSession | 无 Session 证据则不画小人；装饰必须明确标为装饰 |
| **工位** | 可空的家具与会话容器 | 空工位不冒充 idle Session |
| **评阅材料墙** | 当前 Placement 关联的评阅证据 | 当前固定材料标为 `4173-review-archive`，不是 Session 产物链 |
| **交付墙** | 带 Attempt 血缘的 Artifact 投影 | 本机没有该链路时保持 UNKNOWN/空态 |
| **未分配区** | scope 内真实存在、但没有精确 Project 绑定的 Session | 不把根工作区 Session 分配给所有项目 |
| **灯与 KPI** | 查询结果及新鲜度的可视化 | 必须带 `sourceRef/observedAt/freshness`；stale/disconnected/unknown 不转绿 |
| **健身房** | 保留的环境装饰 | 没有真实状态时不宣称“当前无任务” |
| **会议室/排行榜** | UNKNOWN / 与公约冲突 | 不新增虚构机制；排行榜不做 |

## 三、关键关系与不变量

```text
BuildingView ─contains→ ViewGroup ─contains→ Placement ─refersTo→ Project
Project ─boundBy→ WorkspaceBinding ─exactPath→ Workspace ─owns→ AgentSession
Goal ─decomposesTo→ Task ─executedBy→ TaskAttempt ─produces→ Artifact
Decision ─about→ versioned Goal/Task/Artifact
Receipt ─records→ command result / refusal / conflict
```

- **R1 精确绑定**：只有 `registration=exact` 且实时 registry 复核通过，Placement 才可关联 Workspace。
- **R2 不继承**：父 Workspace（尤其 `/Users/whilewon`）的 Session 不得自动进入子目录项目。
- **R3 未分配可见**：scope 内未绑定 Session 进入未分配区，不隐藏、不乱放。
- **R4 无证据不绘制**：无 Session 不画小人；无 Artifact 血缘不上交付墙。
- **R5 档案不冒充产物**：`4173-review-archive` 只表示固定实验材料，可回源但不声称由当前 Session 生成。
- **R6 新鲜度诚实**：`cache:no-store` 只说明请求时新读；页面单次 fetch 只能称“打开时快照”，不能称持续实时。
- **R7 权限先于投影**：scope/redaction 在事实装配前执行；BuildingView/Placement 不扩权。
- **R8 来源与状态分离**：`presence=live-instance` 与 `executionStatus=unknown` 可共存，不得压缩成 running/idle。
- **R9 回执分通道**：页面令牌不能写 Personal Agent 回执；来源由服务端通道证明。
- **R10 位置不反写事实**：楼、层、坐标、门牌只存投影，不决定 ACL、任务归属或完成状态。

## 四、视图 = 声明式投影

`views.json` 继续兼容 owner 的三栋楼配置，但字段语义如下：

- `towers[]`：ViewGroup，不再解释为物理目录；
- `floorsActive[]`：Project Placement 候选，`path/what/source` 是定位与说明；
- `registered`：陈旧派生字段，不作为事实；每次以实时 registry 重算；
- `floorsOverflow`：投影溢出清单，不是隐藏或删除；
- `facilities[].realSemantics/boundary`：设施对应的真实机制与能力边界；
- `projection`：入选、分组、排序、上限、溢出和排除规则。

投影输出必须保持逐层隔离：`floorMeta[i].sessions/documents/activity` 只属于该 Placement；
顶层 `sessions/documents` 仅用于园区汇总，不得在楼层查询失败时兜底。

## 五、评阅与权限边界

1. 当前评阅队列是**固定 4173 实验档案评阅**，不是通用 DSH 待办总线。
2. 本机意见 ≠ 组织审批 ≠ 生产执行授权；页面不自动启动 Agent 或 worker。
3. 评阅继续使用材料白名单、版本锚、requestId 幂等、expectedReceiptId 乐观锁和 append-only 账本。
4. 未配置 allowedRoots 时，HTTP 数据、快照、材料、回执和写接口全部 fail-closed；工具只返回安全降级摘要。
5. Personal Agent followups 使用独立通道凭据；页面 writeToken 不具备该权限。

## 六、实现锚与修改验收

- 事实映射：`host/state.js`
- 只读场景投影：`host/tower-projection.js`
- scope 与独立通道：`host/guards.js`、`index.js`
- 评阅账本：`host/review-core.cjs`
- 客户端唯一构建入口：`scripts/build-client.mjs`；生成物 `client.js` 不手改
- `client-src/` 是未接入的历史实验，不是当前客户端契约

修改本体、视图或投影后，至少运行：

```bash
npm test
npm run build
# 对已启动且已认证的 DSH 实例：
DSH_URL="$(cd /Users/whilewon/workspace/dsh-superagent-play && ./ctl.sh url)" npm run test:browser
```

验收不看“楼层按钮数量”，而看：精确绑定、逐层隔离、未分配区、空工位、档案来源、完整 scope、防伪造回执、非零 Canvas 偏移点击与宿主样式隔离。
