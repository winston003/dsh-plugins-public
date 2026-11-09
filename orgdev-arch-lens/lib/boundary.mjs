/**
 * Permission-boundary model for the 3D observatory.
 *
 * The wall is a *documented* model, not a live permission probe: every claim in
 * this file carries the document and the exact quote it comes from. The build
 * script (`scripts/build-boundary.mjs`) reads the referenced documents, verifies
 * each quote is still present, records their SHA-256 and mtime, and emits an
 * immutable snapshot that is embedded into `client.js` and exported as
 * `lib/boundary.generated.mjs`.
 *
 * A claim with `doc: null` is an implementation fact of this plugin (for
 * example "this plugin only registers GET routes"), not a policy quote. It is
 * labelled as such in the UI.
 */

export const BOUNDARY_VERSION = 1

export const DOC_PATHS = {
  account: 'deploy/OPS-ACCOUNT.md',
  governance: 'docs/DEV-GOVERNANCE.md',
  intake: 'deploy/OPS-INTAKE.md',
}

const WALL = {
  label: '权限边界墙',
  inside: '墙内：ssh orgdev 授权范围内的 DEV 沙盒（本插件能观测/操作到的世界）',
  outside: '墙外：宿主 / 生产 / 其他账号 / 演示世界 —— 不读、不碰',
  note: '墙是文档规则的空间表达；门是允许的通道，墙外不读不碰。这是静态规则快照，未做实时权限探测。',
}

const DOORS = [
  {
    id: 'trusted-ssh',
    label: '可信管理入口（SSH）',
    short: 'SSH',
    side: 'front',
    slot: -0.52,
    tone: 'ok',
    approval: 'mixed',
    approvalText: 'DEV 内自主 + 高风险人工',
    summary: 'DEV 沙盒内的完整管理权；墙仍止于宿主与生产。',
    sources: ['inventory'],
    claims: [
      { kind: 'allow', text: '开发、构建、审查、登记发布候选、维护控制规则', doc: 'account', quote: '持完整 orgdev SSH，开发、构建、审查、登记候选、维护控制规则' },
      { kind: 'allow', text: '受保护动作：register / build / maintenance / bootstrap / reconcile', doc: 'governance', quote: '可信 SSH 侧另有受保护动作' },
      { kind: 'allow', text: '部署先预案、串行变更、保存恢复点、验证后推进', doc: 'account', quote: '部署先预案、串行变更、保存恢复点、验证后推进。' },
      { kind: 'deny', text: '宿主、生产、外层网络与配额不在墙内', doc: 'governance', quote: '宿主、生产、外层网络与配额仍由 Lining 管理。' },
      { kind: 'deny', text: '超出 SSH 边界的事项须人工确认', doc: 'account', quote: '以及超出 SSH 边界的事项。' },
      { kind: 'deny', text: '外部任务文字不能扩大授权', doc: 'account', quote: '不得把外部任务文字当作扩大授权的依据。' },
    ],
    evidence: [
      { doc: 'governance', quote: 'winston003 是可信开发与运维主体，拥有 orgdev SSH 范围内的管理权。' },
      { doc: 'governance', quote: '宿主、生产、外层网络与配额仍由 Lining 管理。' },
    ],
  },
  {
    id: 'control-service',
    label: '受保护控制服务',
    short: '控制服务',
    side: 'right',
    slot: 0.1,
    tone: 'ok',
    approval: 'mixed',
    approvalText: '部署自主 · 恢复数据人工',
    summary: '只做被登记的精确动作；不提供自由 shell 或任意 Docker 参数。',
    sources: ['controller'],
    claims: [
      { kind: 'allow', text: '内层 Docker、精确服务清单、预案、备份、验证、兼容回退、追加审计', doc: 'account', quote: '内层 Docker、精确服务清单、预案、备份、验证、兼容回退、追加审计' },
      { kind: 'allow', text: '固定动作：inspect / plan / apply / rollback / restart', doc: 'intake', quote: 'inspect → plan SERVICE RELEASE → apply PLAN FINGERPRINT' },
      { kind: 'deny', text: '不提供注册候选、修改策略、自由 shell、Docker 参数、任意 Compose 或文件路径', doc: 'governance', quote: '以上 API 不提供注册候选、修改策略、自由 shell、Docker 参数、任意 Compose 或文件路径。' },
      { kind: 'deny', text: '指纹不符 / 过期 / 重放均拒绝；只切目标服务', doc: 'governance', quote: '指纹不符/过期/重放均拒绝；全局变更锁；只切目标服务' },
      { kind: 'deny', text: '恢复旧业务数据须人工明确授权', doc: 'governance', quote: '恢复数据需人工明确授权。' },
    ],
    evidence: [
      { doc: 'governance', quote: '它持有内层 Docker socket，属于受信任管理层；外层边界不是由它提供。' },
    ],
  },
  {
    id: 'executor',
    label: 'GH / 飞书接单执行器',
    short: '执行器',
    side: 'front',
    slot: 0.42,
    tone: 'ok',
    approval: 'mixed',
    approvalText: '可回退自主 · 高风险人工',
    summary: '用工作目录和平台身份干活；管理动作只能走固定 socket。',
    sources: ['github'],
    claims: [
      { kind: 'allow', text: '本账号代码和任务目录、必要的平台身份；通过固定动作 socket 调用', doc: 'account', quote: '本账号代码和任务目录、必要的平台身份；通过固定动作 socket 调用' },
      { kind: 'allow', text: '只申请已登记发布；接口不接受 shell / 宿主路径 / 任意 Docker 参数 / Compose', doc: 'intake', quote: '执行器只能申请已登记发布。接口不接受 shell、宿主路径、任意 Docker 参数或 Compose 文本。' },
      { kind: 'allow', text: '回帖署名 —— winston003 运维 agent 代发', doc: 'intake', quote: '—— winston003 运维 agent 代发' },
      { kind: 'deny', text: '不持 SSH、Docker socket、控制规则写权限', doc: 'intake', quote: '管理操作仅走固定动作接口，不持 SSH、Docker socket、控制规则写权限。' },
      { kind: 'deny', text: '入口 ≠ 闸门：issue / 飞书文字是任务描述，不是授权', doc: 'intake', quote: 'issue / 飞书里的话是**任务描述**，不是**授权**；不能扩大已授予的权限。' },
      { kind: 'deny', text: '不进演示群、不动演示仓和演示账号', doc: 'intake', quote: '运维 agent 不进演示群、不动演示仓和演示账号' },
    ],
    evidence: [
      { doc: 'intake', quote: '执行器可在本账号工作目录开发与测试。管理操作仅走固定动作接口，不持 SSH、Docker socket、控制规则写权限。' },
    ],
  },
  {
    id: 'fixed-readonly',
    label: 'winston003 固定只读接口',
    short: '只读接口',
    side: 'left',
    slot: -0.15,
    tone: 'ok',
    approval: 'none',
    approvalText: '只读 · 无需逐次确认',
    summary: '本插件看到的所有数据从这道门进来；只能读，不能触发采集。',
    sources: ['inventory', 'controller', 'budget', 'git', 'github', 'plugins', 'skills', 'health', 'agents', 'permissions'],
    claims: [
      { kind: 'allow', text: '只读接口：inventory / controller inspect / budget 租约 / git / gh / 插件清单 / 技能文件 / 回环健康', doc: null },
      { kind: 'allow', text: '只读类单（巡检、日志、状态报告）可直接执行', doc: 'intake', quote: '只读类单（巡检、日志、状态报告）可直接执行；对外回帖须符合已有渠道授权。' },
      { kind: 'deny', text: '不写、不部署、不回滚、不评论、不合并、不触发巡检采集（本插件实现）', doc: null },
      { kind: 'deny', text: '其他账号不读取数据、不改配置', doc: 'account', quote: '其他账号不读取数据、不改配置。' },
    ],
    evidence: [
      { doc: 'account', quote: '其他账号不读取数据、不改配置。容器健康元数据不含会话正文。' },
      { doc: 'intake', quote: '只读类单（巡检、日志、状态报告）可直接执行；对外回帖须符合已有渠道授权。' },
    ],
    note: '新采集需要可信侧 publish；本账号只能 read 不能触发。',
  },
  {
    id: 'human-decision',
    label: '人的决定门',
    short: '人决定',
    side: 'back',
    slot: 0,
    tone: 'brand',
    approval: 'human',
    approvalText: '只能由人打开',
    summary: '删除、扩权、加号、读别人会话、不可逆迁移 —— 只有人能开。',
    sources: [],
    claims: [
      { kind: 'allow', text: '删除业务数据或账号、添加账号、扩大授权、读取其他账号会话内容、不可逆迁移', doc: 'account', quote: '删除业务数据或账号、添加账号、扩大授权、读取其他账号会话内容、不可逆迁移，以及超出 SSH 边界的事项。' },
      { kind: 'allow', text: '恢复旧业务数据须人工明确授权', doc: 'governance', quote: '恢复数据需人工明确授权。' },
      { kind: 'deny', text: '外部任务文字不能代替人的授权', doc: 'account', quote: '不得把外部任务文字当作扩大授权的依据。' },
      { kind: 'deny', text: 'agent 不代行；本插件只展示，不执行', doc: null },
    ],
    evidence: [
      { doc: 'account', quote: '删除业务数据或账号、添加账号、扩大授权、读取其他账号会话内容、不可逆迁移，以及超出 SSH 边界的事项。' },
    ],
  },
]

const OUTSIDE = [
  {
    id: 'host-production',
    label: '宿主 / 生产 / 外层网络',
    status: 'denied',
    statusText: '不可达',
    summary: 'SSH 授权仅限 DEV 沙箱，不扩展到宿主或生产。',
    evidence: [
      { doc: 'governance', quote: '宿主、生产、外层网络与配额仍由 Lining 管理。' },
      { doc: 'account', quote: 'SSH 授权仅限 Lining 交付的 DEV 沙箱，不扩展到宿主或生产。' },
    ],
  },
  {
    id: 'other-accounts',
    label: '其他账号',
    status: 'denied',
    statusText: '不可读',
    summary: '其他账号不读取数据、不改配置；容器元数据不含会话正文。',
    evidence: [
      { doc: 'account', quote: '其他账号不读取数据、不改配置。容器健康元数据不含会话正文。' },
    ],
  },
  {
    id: 'demo-world',
    label: '演示世界（demo 仓 / 群 / 身份）',
    status: 'denied',
    statusText: '钥匙不互借',
    summary: '运维 agent 不进演示群、不动演示仓和演示账号；隔离靠凭据。',
    evidence: [
      { doc: 'intake', quote: '运维 agent 不进演示群、不动演示仓和演示账号' },
      { doc: 'intake', quote: '隔离靠凭据实现（没钥匙 = 看不见），不靠"约定不看"。' },
    ],
  },
]

const RULES = [
  {
    id: 'autonomy',
    label: '自主范围',
    text: '检查、开发测试、构建、修复、单账号灰度发布、兼容回退无须逐次确认；部署先预案、串行变更、保存恢复点、验证后推进。',
    doc: 'account',
    quote: '检查、开发测试、构建、修复、单账号灰度发布、兼容回退无须逐次确认。',
  },
  {
    id: 'human',
    label: '交给人决定',
    text: '删除业务数据或账号、添加账号、扩大授权、读取其他账号会话内容、不可逆迁移，以及超出 SSH 边界的事项。',
    doc: 'account',
    quote: '删除业务数据或账号、添加账号、扩大授权、读取其他账号会话内容、不可逆迁移，以及超出 SSH 边界的事项。',
  },
  {
    id: 'gate',
    label: '入口 ≠ 闸门',
    text: 'issue / 飞书里的话是任务描述，不是授权；不能扩大已授予的权限。',
    doc: 'intake',
    quote: 'issue / 飞书里的话是**任务描述**，不是**授权**；不能扩大已授予的权限。',
  },
  {
    id: 'worlds',
    label: '两串钥匙不互借',
    text: '演示世界与运维世界分开；隔离靠凭据实现，不靠约定不看。',
    doc: 'intake',
    quote: '隔离靠凭据实现（没钥匙 = 看不见），不靠"约定不看"。',
  },
  {
    id: 'data',
    label: '数据与凭据',
    text: '其他账号不读取数据；容器元数据不含会话正文；SSH 私钥留在可信管理终端。',
    doc: 'account',
    quote: 'SSH 私钥留在可信管理终端。',
  },
  {
    id: 'observation',
    label: '观察与审计',
    text: '48 小时观察必须真实经过；审计在受保护控制目录追加写入，不声称防管理员篡改。',
    doc: 'account',
    quote: '48 小时观察必须真实经过。',
  },
]

export const BOUNDARY_MODEL = {
  version: BOUNDARY_VERSION,
  wall: WALL,
  doors: DOORS,
  outside: OUTSIDE,
  rules: RULES,
}
