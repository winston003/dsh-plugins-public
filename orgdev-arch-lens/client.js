/**
 * Browser half of the orgdev architecture lens.
 *
 * Registers two seats in the existing DSH Web shell:
 *  - `sidebar.panellist` — one global icon labelled 架构透镜;
 *  - `main` — the keyed page the icon selects.
 *
 * The page is deliberately read-only. It fetches one JSON envelope from the
 * Host half's fixed `/arch-lens/api` surface, renders provenance and freshness
 * for every fact, and never substitutes sample data for a failed or missing
 * source. All visible text is Chinese; controls use the host's --dsw-alias-*
 * theme tokens so light/dark and the rail layout keep working.
 *
 * v0.2 candidate (client-only redesign of the global view):
 *  - five softly tinted layer bands (入口/Agent/插件/运维/基础设施) built from
 *    color-mix over theme tokens, so light and dark themes both keep contrast;
 *  - one display state per node (健康/需关注/风险/未知/过期) rendered as
 *    icon + text, never colour alone;
 *  - relationships drawn only from `data.edges`; verified/inferred/stale
 *    evidence is distinguished by line style AND a text legend, plus a plain
 *    text connection list for screen readers and narrow widths;
 *  - priority issues and human decisions sit next to the overview; missing
 *    sources collapse into a compact disclosure;
 *  - one explicitly-labelled ghost slot surfaces the known unknown "native DSH
 *    source state" without inventing evidence for it.
 *
 * Hand-written in the same shape as the shipped browser bundles: a classic
 * script calling window.__ModuleLoader__.load({ id, factory }). No bundler.
 */
window.__ModuleLoader__.load({
  id: 'dsh-plugin-orgdev-arch-lens',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } = React

    const PAGE_KEY = 'orgdev-arch-lens'
    const API = '/arch-lens/api'
    const CLIENT_VERSION = '0.3.0-rc.1'
        /* BOUNDARY:START */
    const BOUNDARY = {"version":1,"snapshotAt":"2026-11-06T14:30:15.348Z","sourceRoot":"/workspace/ainativeorg-dev","docs":[{"key":"account","path":"deploy/OPS-ACCOUNT.md","sha256":"da718193737768ef6c627785a55def9888292f52f0a2956b298c35d2864e3159","mtime":"2026-11-06T14:30:15.344Z","status":"fresh"},{"key":"governance","path":"docs/DEV-GOVERNANCE.md","sha256":"75860b7a771f0ff5e659dba46219c6434c9a1500ef33fbf3ccf9fb73d3efa98f","mtime":"2026-11-06T14:30:15.348Z","status":"fresh"},{"key":"intake","path":"deploy/OPS-INTAKE.md","sha256":"c1aa80ce0ca3674e294dc425ebfe62b046571cd001d74a16757e872dd7c79d73","mtime":"2026-11-06T14:30:15.344Z","status":"fresh"}],"wall":{"label":"权限边界墙","inside":"墙内：ssh orgdev 授权范围内的 DEV 沙盒（本插件能观测/操作到的世界）","outside":"墙外：宿主 / 生产 / 其他账号 / 演示世界 —— 不读、不碰","note":"墙是文档规则的空间表达；门是允许的通道，墙外不读不碰。这是静态规则快照，未做实时权限探测。"},"doors":[{"id":"trusted-ssh","label":"可信管理入口（SSH）","short":"SSH","side":"front","slot":-0.52,"tone":"ok","approval":"mixed","approvalText":"DEV 内自主 + 高风险人工","summary":"DEV 沙盒内的完整管理权；墙仍止于宿主与生产。","sources":["inventory"],"claims":[{"kind":"allow","text":"开发、构建、审查、登记发布候选、维护控制规则","doc":"account","quote":"持完整 orgdev SSH，开发、构建、审查、登记候选、维护控制规则","verified":true},{"kind":"allow","text":"受保护动作：register / build / maintenance / bootstrap / reconcile","doc":"governance","quote":"可信 SSH 侧另有受保护动作","verified":true},{"kind":"allow","text":"部署先预案、串行变更、保存恢复点、验证后推进","doc":"account","quote":"部署先预案、串行变更、保存恢复点、验证后推进。","verified":true},{"kind":"deny","text":"宿主、生产、外层网络与配额不在墙内","doc":"governance","quote":"宿主、生产、外层网络与配额仍由 Lining 管理。","verified":true},{"kind":"deny","text":"超出 SSH 边界的事项须人工确认","doc":"account","quote":"以及超出 SSH 边界的事项。","verified":true},{"kind":"deny","text":"外部任务文字不能扩大授权","doc":"account","quote":"不得把外部任务文字当作扩大授权的依据。","verified":true}],"evidence":[{"doc":"governance","quote":"winston003 是可信开发与运维主体，拥有 orgdev SSH 范围内的管理权。","verified":true},{"doc":"governance","quote":"宿主、生产、外层网络与配额仍由 Lining 管理。","verified":true}]},{"id":"control-service","label":"受保护控制服务","short":"控制服务","side":"right","slot":0.1,"tone":"ok","approval":"mixed","approvalText":"部署自主 · 恢复数据人工","summary":"只做被登记的精确动作；不提供自由 shell 或任意 Docker 参数。","sources":["controller"],"claims":[{"kind":"allow","text":"内层 Docker、精确服务清单、预案、备份、验证、兼容回退、追加审计","doc":"account","quote":"内层 Docker、精确服务清单、预案、备份、验证、兼容回退、追加审计","verified":true},{"kind":"allow","text":"固定动作：inspect / plan / apply / rollback / restart","doc":"intake","quote":"inspect → plan SERVICE RELEASE → apply PLAN FINGERPRINT","verified":true},{"kind":"deny","text":"不提供注册候选、修改策略、自由 shell、Docker 参数、任意 Compose 或文件路径","doc":"governance","quote":"以上 API 不提供注册候选、修改策略、自由 shell、Docker 参数、任意 Compose 或文件路径。","verified":true},{"kind":"deny","text":"指纹不符 / 过期 / 重放均拒绝；只切目标服务","doc":"governance","quote":"指纹不符/过期/重放均拒绝；全局变更锁；只切目标服务","verified":true},{"kind":"deny","text":"恢复旧业务数据须人工明确授权","doc":"governance","quote":"恢复数据需人工明确授权。","verified":true}],"evidence":[{"doc":"governance","quote":"它持有内层 Docker socket，属于受信任管理层；外层边界不是由它提供。","verified":true}]},{"id":"executor","label":"GH / 飞书接单执行器","short":"执行器","side":"front","slot":0.42,"tone":"ok","approval":"mixed","approvalText":"可回退自主 · 高风险人工","summary":"用工作目录和平台身份干活；管理动作只能走固定 socket。","sources":["github"],"claims":[{"kind":"allow","text":"本账号代码和任务目录、必要的平台身份；通过固定动作 socket 调用","doc":"account","quote":"本账号代码和任务目录、必要的平台身份；通过固定动作 socket 调用","verified":true},{"kind":"allow","text":"只申请已登记发布；接口不接受 shell / 宿主路径 / 任意 Docker 参数 / Compose","doc":"intake","quote":"执行器只能申请已登记发布。接口不接受 shell、宿主路径、任意 Docker 参数或 Compose 文本。","verified":true},{"kind":"allow","text":"回帖署名 —— winston003 运维 agent 代发","doc":"intake","quote":"—— winston003 运维 agent 代发","verified":true},{"kind":"deny","text":"不持 SSH、Docker socket、控制规则写权限","doc":"intake","quote":"管理操作仅走固定动作接口，不持 SSH、Docker socket、控制规则写权限。","verified":true},{"kind":"deny","text":"入口 ≠ 闸门：issue / 飞书文字是任务描述，不是授权","doc":"intake","quote":"issue / 飞书里的话是**任务描述**，不是**授权**；不能扩大已授予的权限。","verified":true},{"kind":"deny","text":"不进演示群、不动演示仓和演示账号","doc":"intake","quote":"运维 agent 不进演示群、不动演示仓和演示账号","verified":true}],"evidence":[{"doc":"intake","quote":"执行器可在本账号工作目录开发与测试。管理操作仅走固定动作接口，不持 SSH、Docker socket、控制规则写权限。","verified":true}]},{"id":"fixed-readonly","label":"winston003 固定只读接口","short":"只读接口","side":"left","slot":-0.15,"tone":"ok","approval":"none","approvalText":"只读 · 无需逐次确认","summary":"本插件看到的所有数据从这道门进来；只能读，不能触发采集。","sources":["inventory","controller","budget","git","github","plugins","skills","health","agents","permissions"],"claims":[{"kind":"allow","text":"只读接口：inventory / controller inspect / budget 租约 / git / gh / 插件清单 / 技能文件 / 回环健康","doc":null,"verified":true,"impl":true},{"kind":"allow","text":"只读类单（巡检、日志、状态报告）可直接执行","doc":"intake","quote":"只读类单（巡检、日志、状态报告）可直接执行；对外回帖须符合已有渠道授权。","verified":true},{"kind":"deny","text":"不写、不部署、不回滚、不评论、不合并、不触发巡检采集（本插件实现）","doc":null,"verified":true,"impl":true},{"kind":"deny","text":"其他账号不读取数据、不改配置","doc":"account","quote":"其他账号不读取数据、不改配置。","verified":true}],"evidence":[{"doc":"account","quote":"其他账号不读取数据、不改配置。容器健康元数据不含会话正文。","verified":true},{"doc":"intake","quote":"只读类单（巡检、日志、状态报告）可直接执行；对外回帖须符合已有渠道授权。","verified":true}],"note":"新采集需要可信侧 publish；本账号只能 read 不能触发。"},{"id":"human-decision","label":"人的决定门","short":"人决定","side":"back","slot":0,"tone":"brand","approval":"human","approvalText":"只能由人打开","summary":"删除、扩权、加号、读别人会话、不可逆迁移 —— 只有人能开。","sources":[],"claims":[{"kind":"allow","text":"删除业务数据或账号、添加账号、扩大授权、读取其他账号会话内容、不可逆迁移","doc":"account","quote":"删除业务数据或账号、添加账号、扩大授权、读取其他账号会话内容、不可逆迁移，以及超出 SSH 边界的事项。","verified":true},{"kind":"allow","text":"恢复旧业务数据须人工明确授权","doc":"governance","quote":"恢复数据需人工明确授权。","verified":true},{"kind":"deny","text":"外部任务文字不能代替人的授权","doc":"account","quote":"不得把外部任务文字当作扩大授权的依据。","verified":true},{"kind":"deny","text":"agent 不代行；本插件只展示，不执行","doc":null,"verified":true,"impl":true}],"evidence":[{"doc":"account","quote":"删除业务数据或账号、添加账号、扩大授权、读取其他账号会话内容、不可逆迁移，以及超出 SSH 边界的事项。","verified":true}]}],"outside":[{"id":"host-production","label":"宿主 / 生产 / 外层网络","status":"denied","statusText":"不可达","summary":"SSH 授权仅限 DEV 沙箱，不扩展到宿主或生产。","evidence":[{"doc":"governance","quote":"宿主、生产、外层网络与配额仍由 Lining 管理。","verified":true},{"doc":"account","quote":"SSH 授权仅限 Lining 交付的 DEV 沙箱，不扩展到宿主或生产。","verified":true}]},{"id":"other-accounts","label":"其他账号","status":"denied","statusText":"不可读","summary":"其他账号不读取数据、不改配置；容器元数据不含会话正文。","evidence":[{"doc":"account","quote":"其他账号不读取数据、不改配置。容器健康元数据不含会话正文。","verified":true}]},{"id":"demo-world","label":"演示世界（demo 仓 / 群 / 身份）","status":"denied","statusText":"钥匙不互借","summary":"运维 agent 不进演示群、不动演示仓和演示账号；隔离靠凭据。","evidence":[{"doc":"intake","quote":"运维 agent 不进演示群、不动演示仓和演示账号","verified":true},{"doc":"intake","quote":"隔离靠凭据实现（没钥匙 = 看不见），不靠\"约定不看\"。","verified":true}]}],"rules":[{"id":"autonomy","label":"自主范围","text":"检查、开发测试、构建、修复、单账号灰度发布、兼容回退无须逐次确认；部署先预案、串行变更、保存恢复点、验证后推进。","doc":"account","quote":"检查、开发测试、构建、修复、单账号灰度发布、兼容回退无须逐次确认。","verified":true},{"id":"human","label":"交给人决定","text":"删除业务数据或账号、添加账号、扩大授权、读取其他账号会话内容、不可逆迁移，以及超出 SSH 边界的事项。","doc":"account","quote":"删除业务数据或账号、添加账号、扩大授权、读取其他账号会话内容、不可逆迁移，以及超出 SSH 边界的事项。","verified":true},{"id":"gate","label":"入口 ≠ 闸门","text":"issue / 飞书里的话是任务描述，不是授权；不能扩大已授予的权限。","doc":"intake","quote":"issue / 飞书里的话是**任务描述**，不是**授权**；不能扩大已授予的权限。","verified":true},{"id":"worlds","label":"两串钥匙不互借","text":"演示世界与运维世界分开；隔离靠凭据实现，不靠约定不看。","doc":"intake","quote":"隔离靠凭据实现（没钥匙 = 看不见），不靠\"约定不看\"。","verified":true},{"id":"data","label":"数据与凭据","text":"其他账号不读取数据；容器元数据不含会话正文；SSH 私钥留在可信管理终端。","doc":"account","quote":"SSH 私钥留在可信管理终端。","verified":true},{"id":"observation","label":"观察与审计","text":"48 小时观察必须真实经过；审计在受保护控制目录追加写入，不声称防管理员篡改。","doc":"account","quote":"48 小时观察必须真实经过。","verified":true}]}
    /* BOUNDARY:END */

    const STATUS_LABEL = {
      fresh: '新鲜',
      stale: '已过期',
      expired: '严重过期',
      partial: '部分缺失',
      unavailable: '不可用',
      denied: '无权限',
      unknown: '未知',
      unconfigured: '未接入',
      ok: '正常',
      attention: '需注意',
    }

    const EVIDENCE_LABEL = {
      verified: '已验证',
      inferred: '推断',
      unknown: '未知',
      stale: '过期',
      missing: '缺失',
      doc: '文档',
    }

    const STATUS_TONE = {
      fresh: 'ok',
      ok: 'ok',
      stale: 'warn',
      expired: 'bad',
      partial: 'warn',
      attention: 'warn',
      unavailable: 'bad',
      denied: 'muted',
      unknown: 'muted',
      unconfigured: 'muted',
    }

    const EVIDENCE_TONE = {
      verified: 'ok',
      inferred: 'warn',
      unknown: 'muted',
      stale: 'warn',
      missing: 'bad',
      doc: 'muted',
    }

    // Five display states. Every state carries its own text AND glyph so the
    // reading never depends on colour alone. Semantics: fresh means the DATA
    // is fresh — never that a service is healthy. Health is only claimed with
    // explicit health evidence; without it nodes read 健康未知 (unknown).
    // Raw statuses come from three different axes (evidence: verified/inferred;
    // freshness: fresh/stale/expired; coverage: unconfigured/denied); the map
    // below only chooses the tone/glyph class, never the wording.
    const STATE_OF = {
      fresh: 'fresh',
      ok: 'fresh',
      verified: 'fresh',
      inferred: 'inferred',
      attention: 'attention',
      partial: 'attention',
      unavailable: 'risk',
      stale: 'stale',
      expired: 'stale',
      denied: 'unknown',
      unknown: 'unknown',
      unconfigured: 'unknown',
    }
    const DISPLAY_TEXT = {
      fresh: '数据新鲜',
      attention: '需关注',
      risk: '不可用',
      unknown: '未知',
      stale: '过期',
    }
    const DISPLAY_TONE = {
      fresh: 'ok',
      inferred: 'warn',
      attention: 'warn',
      risk: 'bad',
      unknown: 'muted',
      stale: 'warn',
    }

    // Canonical wording for every raw status the envelope may carry. Evidence
    // states (verified/inferred), freshness bands (fresh/stale/expired) and
    // coverage states (unconfigured/denied) keep their own words.
    const RAW_STATUS_LABEL = {
      fresh: '数据新鲜',
      ok: '数据新鲜',
      verified: '已验证',
      inferred: '推断',
      stale: '过期',
      expired: '严重过期',
      partial: '部分缺失',
      unavailable: '不可用',
      denied: '无权限',
      unknown: '未知',
      unconfigured: '未接入',
      missing: '缺失',
      doc: '文档',
      attention: '需注意',
    }

    function displayState(status) {
      return STATE_OF[status] ?? 'unknown'
    }

    // Preserved per-status wording: denied vs unconfigured must not collapse,
    // and verified/inferred are evidence states, not freshness.
    function displayText(status) {
      return RAW_STATUS_LABEL[status] ?? statusLabel(status) ?? '未知'
    }

    // Node-level reading: freshness of the underlying evidence never upgrades
    // to a health claim. Service/runtime nodes (entry/agent/plugin/service/
    // container/process) carry no explicit health evidence in this envelope,
    // so a fresh status reads 健康未知; data-plane nodes (ops.*, repo, doc)
    // read 数据新鲜, which is exactly what fresh proves.
    const DATA_PLANE_KINDS = new Set(['repo', 'doc'])
    const DATA_PLANE_PREFIX = 'ops.'

    function nodeDisplay(node) {
      if (!node) return { state: 'unknown', text: '未知' }
      if (node.ghost) return { state: 'unknown', text: '无证据' }
      const s = node.status
      // A `declared` row was read off a manifest, not measured. Rendering it on
      // the same axis as a measurement is how a claim becomes a fact by layout.
      if (node.declared) return { state: 'unknown', text: '声明 · 未探测' }
      const state = displayState(s)
      const text = displayText(s)
      if ((s === 'fresh' || s === 'ok') && !DATA_PLANE_KINDS.has(node.kind) && !String(node.id ?? '').startsWith(DATA_PLANE_PREFIX)) {
        return { state: 'unknown', text: '健康未知' }
      }
      return { state, text }
    }

    const EDGE_LINE_CLASS = {
      verified: 'oal-edge-line-verified',
      inferred: 'oal-edge-line-inferred',
      stale: 'oal-edge-line-stale',
      hypothesis: 'oal-edge-line-hypothesis',
    }
    const EDGE_KIND_TEXT = {
      verified: '已验证连接',
      inferred: '推断连接',
      stale: '过期证据连接',
      hypothesis: '假设连接（非事实）',
    }
    const EDGE_MARKER = {
      verified: 'url(#oal-arrow-verified)',
      inferred: 'url(#oal-arrow-inferred)',
      stale: 'url(#oal-arrow-stale)',
    }

    const ROLE_SKILLS = {
      global: [],
      architect: ['cordis-plugin-development', 'editing-cordis-compositions', 'agent-experience'],
      developer: ['orgdev-native', 'cordis-plugin-development'],
      ops: ['orgdev', 'orgdev-native', 'super-agent-operations'],
      triage: ['orgdev', 'orgdev-native'],
      supervisor: ['super-agent-operations'],
    }

    // UI copy + glyph per layer band. Layer identity still comes from data;
    // this only adds presentation (icon + tint class).
    const LAYER_UI = {
      entry: { tint: 'oal-band-entry' },
      agent: { tint: 'oal-band-agent' },
      plugin: { tint: 'oal-band-plugin' },
      ops: { tint: 'oal-band-ops' },
      infra: { tint: 'oal-band-infra' },
    }

    function statusLabel(status) {
      return STATUS_LABEL[status] ?? status ?? '未知'
    }

    function timeText(iso) {
      if (!iso) return '无'
      const ms = Date.parse(iso)
      if (!Number.isFinite(ms)) return String(iso)
      return new Intl.DateTimeFormat('zh-CN', {
        timeZone: 'Asia/Shanghai',
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', hour12: false,
      }).format(new Date(ms)).replaceAll('/', '-')
    }

    function ageText(ms) {
      if (!Number.isFinite(ms) || ms < 0) return '未知'
      const s = Math.floor(ms / 1000)
      if (s < 60) return `${s} 秒前`
      const m = Math.floor(s / 60)
      if (m < 60) return `${m} 分钟前`
      const hr = Math.floor(m / 60)
      if (hr < 24) return `${hr} 小时前`
      return `${Math.floor(hr / 24)} 天前`
    }

    function pct(ms) {
      if (!Number.isFinite(ms) || ms < 0) return '未知'
      const s = Math.round(ms / 1000)
      if (s < 120) return `${s} 秒`
      return `${Math.round(s / 60)} 分钟`
    }

    const EVIDENCE_HINT = {
      verified: '来自只读接口的实际读取',
      inferred: '由变更文件或正文推断，非直接证据',
      unknown: '没有证据，不能推断',
      stale: '证据已过期，不能当作当前状态',
      missing: '采集缺失，界面保留位置而非猜测',
      doc: '整理自文档，未逐字校验',
    }

    function Badge({ tone = 'muted', children, dashed = false, title = '' }) {
      return h('span', {
        className: `oal-badge oal-tone-${tone}${dashed ? ' oal-dashed' : ''}`,
        title,
      }, children)
    }

    function StatusIcon({ state, size = 12 }) {
      const common = { width: size, height: size, viewBox: '0 0 16 16', 'aria-hidden': true, style: { flex: 'none' } }
      if (state === 'fresh') {
        return h('svg', { ...common, className: 'oal-sicon oal-sicon-fresh' },
          h('circle', { cx: 8, cy: 8, r: 6.4, fill: 'none', stroke: 'currentColor', strokeWidth: 1.5 }),
          h('path', { d: 'M5.2 8.2 7 10l3.8-4.2', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' }))
      }
      if (state === 'attention') {
        return h('svg', { ...common, className: 'oal-sicon oal-sicon-attention' },
          h('path', { d: 'M8 1.8 15 14H1Z', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinejoin: 'round' }),
          h('path', { d: 'M8 6v3.2', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' }),
          h('circle', { cx: 8, cy: 11.6, r: 0.9, fill: 'currentColor' }))
      }
      if (state === 'risk') {
        return h('svg', { ...common, className: 'oal-sicon oal-sicon-risk' },
          h('circle', { cx: 8, cy: 8, r: 6.4, fill: 'currentColor', opacity: 0.18 }),
          h('circle', { cx: 8, cy: 8, r: 6.4, fill: 'none', stroke: 'currentColor', strokeWidth: 1.5 }),
          h('path', { d: 'M8 4.6v4', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' }),
          h('circle', { cx: 8, cy: 11, r: 0.9, fill: 'currentColor' }))
      }
      if (state === 'stale') {
        return h('svg', { ...common, className: 'oal-sicon oal-sicon-stale' },
          h('circle', { cx: 8, cy: 8, r: 6.4, fill: 'none', stroke: 'currentColor', strokeWidth: 1.5 }),
          h('path', { d: 'M8 4.6V8l2.4 1.8', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' }))
      }
      if (state === 'inferred') {
        return h('svg', { ...common, className: 'oal-sicon oal-sicon-inferred' },
          h('path', { d: 'M8 1.6 14.4 8 8 14.4 1.6 8Z', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeDasharray: '2.2 2', strokeLinejoin: 'round' }),
          h('path', { d: 'M5.6 10.4 10.4 5.6M10.4 5.6H7.2M10.4 5.6v3.2', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' }))
      }
      return h('svg', { ...common, className: 'oal-sicon oal-sicon-unknown' },
        h('circle', { cx: 8, cy: 8, r: 6.4, fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeDasharray: '2.4 2.2' }),
        h('path', { d: 'M6.4 6.2a1.7 1.7 0 1 1 2.4 1.6c-.6.3-.8.7-.8 1.3', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round' }),
        h('circle', { cx: 8, cy: 11.2, r: 0.85, fill: 'currentColor' }))
    }

    // Pure decision for one raw status: wording always comes from the
    // canonical table, tone/dash from the evidence/freshness axis, never from
    // a silent fallback to unknown.
    function badgeProps(status) {
      const state = displayState(status)
      return {
        label: displayText(status),
        tone: DISPLAY_TONE[state] ?? 'muted',
        dashed: ['unknown', 'inferred'].includes(state) || ['unconfigured', 'denied'].includes(status),
        iconState: state,
      }
    }

    function StatusBadge({ status, label, withIcon = true }) {
      const props = badgeProps(status)
      return h('span', {
        className: `oal-statebadge oal-tone-${props.tone}${props.dashed ? ' oal-dashed' : ''}`,
        title: props.label,
      },
      withIcon ? h(StatusIcon, { state: props.iconState }) : null,
      h('span', null, label ?? props.label))
    }

    function EvidenceBadge({ kind }) {
      return h(Badge, { tone: EVIDENCE_TONE[kind] ?? 'muted', dashed: kind === 'inferred' || kind === 'unknown', title: EVIDENCE_HINT[kind] ?? '' }, EVIDENCE_LABEL[kind] ?? kind)
    }

    // Pure rail focus target for arrow keys: never moves for other keys.
    function stackKeyTarget(current, total, key) {
      if (!Number.isInteger(total) || total <= 0) return null
      if (key === 'Home') return 0
      if (key === 'End') return total - 1
      const forward = key === 'ArrowDown' || key === 'ArrowRight'
      const backward = key === 'ArrowUp' || key === 'ArrowLeft'
      if (!forward && !backward) return null
      if (!Number.isInteger(current) || current < 0 || current >= total) return forward ? 0 : total - 1
      return forward ? (current + 1) % total : (current - 1 + total) % total
    }

    /** Nudge SVG edge labels apart when two midpoints are close: deterministic,
     *  no DOM measurement, so the same geometry always yields the same layout. */
    function layoutEdgeLabels(lines) {
      const out = []
      for (const line of lines) {
        let nearby = 0
        for (const other of out) {
          if (Math.hypot(line.midX - other.midX, line.midY - other.midY) < 28) nearby += 1
        }
        out.push({ ...line, labelDy: -5 + Math.min(nearby, 2) * 13 })
      }
      return out
    }

    function railKeyTarget(current, count, key) {
      const delta = key === 'ArrowDown' || key === 'ArrowRight' ? 1 : key === 'ArrowUp' || key === 'ArrowLeft' ? -1 : 0
      if (delta === 0 || count <= 0) return null
      if (current < 0) return delta > 0 ? 0 : count - 1
      return (current + delta + count) % count
    }

    function LensIcon({ size = 18 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 64 64', 'aria-hidden': true,
        style: { display: 'block' },
      },
      h('rect', { x: 10, y: 14, width: 44, height: 6, rx: 3, fill: 'currentColor', opacity: 0.28 }),
      h('rect', { x: 16, y: 27, width: 32, height: 5, rx: 2.5, fill: 'currentColor', opacity: 0.5 }),
      h('rect', { x: 22, y: 39, width: 20, height: 4, rx: 2, fill: 'currentColor', opacity: 0.7 }),
      h('circle', { cx: 32, cy: 30, r: 13, fill: 'none', stroke: 'currentColor', strokeWidth: 4 }),
      h('circle', { cx: 32, cy: 30, r: 4.5, fill: 'currentColor' }),
      h('path', { d: 'M42 40 48 46', stroke: 'currentColor', strokeWidth: 4, strokeLinecap: 'round' }))
    }

    function IconRefresh() {
      return h('svg', { width: 14, height: 14, viewBox: '0 0 24 24', 'aria-hidden': true },
        h('path', { d: 'M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' }))
    }

    function IconClose() {
      return h('svg', { width: 14, height: 14, viewBox: '0 0 24 24', 'aria-hidden': true },
        h('path', { d: 'M5 5l14 14M19 5 5 19', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' }))
    }

    function IconExternal() {
      return h('svg', { width: 12, height: 12, viewBox: '0 0 24 24', 'aria-hidden': true },
        h('path', { d: 'M14 4h6v6M20 4 11 13M9 5H5v14h14v-4', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' }))
    }

    function LayerGlyph({ layer, size = 16 }) {
      const common = { width: size, height: size, viewBox: '0 0 24 24', 'aria-hidden': true }
      const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' }
      if (layer === 'entry') {
        return h('svg', { ...common }, h('path', { d: 'M14 4h6v6M20 4 11 13', ...stroke }), h('path', { d: 'M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5', ...stroke }))
      }
      if (layer === 'agent') {
        return h('svg', { ...common }, h('path', { d: 'M12 3l1.7 4.6L18 9.2l-4.3 1.6L12 15.4l-1.7-4.6L6 9.2l4.3-1.6Z', ...stroke }), h('path', { d: 'M18.5 15.5l.9 2.3 2.3.9-2.3.9-.9 2.3-.9-2.3-2.3-.9 2.3-.9Z', ...stroke }))
      }
      if (layer === 'plugin') {
        return h('svg', { ...common }, h('path', { d: 'M9 4h3v2.2a1.8 1.8 0 1 0 0 3.6V12H4v-2.2a1.8 1.8 0 1 1 0-3.6V4h3m2 8v2.2a1.8 1.8 0 1 0 0 3.6V20h7v-2.2a1.8 1.8 0 1 1 0-3.6V12h-4', ...stroke }))
      }
      if (layer === 'ops') {
        return h('svg', { ...common }, h('path', { d: 'M4 19h16M6 16v-3m4 3V9m4 7v-5m4 5V6', ...stroke }))
      }
      return h('svg', { ...common }, h('ellipse', { cx: 12, cy: 6, rx: 7, ry: 2.6, ...stroke }), h('path', { d: 'M5 6v6c0 1.4 3.1 2.6 7 2.6s7-1.2 7-2.6V6M5 12v6c0 1.4 3.1 2.6 7 2.6s7-1.2 7-2.6v-6', ...stroke }))
    }

    function NodeGlyph({ kind, size = 14 }) {
      const common = { width: size, height: size, viewBox: '0 0 24 24', 'aria-hidden': true, style: { flex: 'none' } }
      const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' }
      if (kind === 'agent') return h('svg', { ...common }, h('path', { d: 'M12 3l1.7 4.6L18 9.2l-4.3 1.6L12 15.4l-1.7-4.6L6 9.2l4.3-1.6Z', ...stroke }))
      if (kind === 'plugin') return h('svg', { ...common }, h('path', { d: 'M9 4h3v2.2a1.8 1.8 0 1 0 0 3.6V12H4v-2.2a1.8 1.8 0 1 1 0-3.6V4h3m2 8v2.2a1.8 1.8 0 1 0 0 3.6V20h7v-2.2a1.8 1.8 0 1 1 0-3.6V12h-4', ...stroke }))
      if (kind === 'repo') return h('svg', { ...common }, h('circle', { cx: 6, cy: 6, r: 2.2, ...stroke }), h('circle', { cx: 6, cy: 18, r: 2.2, ...stroke }), h('circle', { cx: 17, cy: 8, r: 2.2, ...stroke }), h('path', { d: 'M6 8.2v7.6M17 10.2c0 3-2.5 4.3-6 4.6', ...stroke }))
      if (kind === 'container' || kind === 'process') return h('svg', { ...common }, h('rect', { x: 4, y: 5, width: 16, height: 6, rx: 1.5, ...stroke }), h('rect', { x: 4, y: 13, width: 16, height: 6, rx: 1.5, ...stroke }), h('circle', { cx: 8, cy: 8, r: 0.9, fill: 'currentColor' }), h('circle', { cx: 8, cy: 16, r: 0.9, fill: 'currentColor' }))
      if (kind === 'doc') return h('svg', { ...common }, h('path', { d: 'M7 3h7l4 4v14H7Z', ...stroke }), h('path', { d: 'M14 3v4h4M10 12h5m-5 3h5', ...stroke }))
      if (kind === 'ghost') return h('svg', { ...common }, h('circle', { cx: 12, cy: 12, r: 8, ...stroke, strokeDasharray: '3 3' }), h('path', { d: 'M10 9.6a2.2 2.2 0 1 1 3.1 2c-.8.4-1.1.9-1.1 1.7', ...stroke }), h('circle', { cx: 12, cy: 16.6, r: 1, fill: 'currentColor' }))
      return h('svg', { ...common }, h('circle', { cx: 12, cy: 12, r: 8.5, ...stroke }), h('path', { d: 'M12 3v3M12 18v3M3 12h3M18 12h3', ...stroke }), h('circle', { cx: 12, cy: 12, r: 2.4, ...stroke }))
    }

    function Card({ children, className = '', onClick = undefined, as = 'div', ...rest }) {
      const Tag = as
      return h(Tag, {
        className: `oal-card ${className}`,
        onClick,
        ...rest,
      }, children)
    }

    function Section({ title, extra = null, children, className = '' }) {
      return h('section', { className: `oal-section ${className}` },
        h('div', { className: 'oal-section-head' },
          h('h3', null, title),
          extra ? h('div', { className: 'oal-section-extra' }, extra) : null),
        children)
    }

    function Empty({ text }) {
      return h('div', { className: 'oal-empty' }, text)
    }

    function fetchJson(url, options = {}) {
      return fetch(url, {
        credentials: 'same-origin',
        cache: 'no-store',
        ...options,
        headers: { accept: 'application/json', ...(options.headers ?? {}) },
      }).then(async (res) => {
        const body = await res.json().catch(() => null)
        if (!res.ok || !body || body.ok === false) {
          const error = new Error(body?.message || body?.error || `HTTP ${res.status}`)
          error.status = res.status
          throw error
        }
        return body
      })
    }

    // A replayed cold-start response is followed by one or more short polls
    // until the background refresh lands; the schedule is bounded and pure so
    // the UI never spins forever on a failed refresh.
    const REPLAY_POLL_STEPS = [2000, 3000, 4000, 5000, 6000, 8000, 10000]

    function nextReplayPollMs(attempt) {
      return Number.isSafeInteger(attempt) && attempt >= 0 && attempt < REPLAY_POLL_STEPS.length ? REPLAY_POLL_STEPS[attempt] : null
    }

    function replayNotice(cache) {
      if (!cache?.replayed) return null
      const age = Number.isFinite(cache.ageMs) ? ageText(cache.ageMs) : null
      return age
        ? `先显示 ${age}的本地快照（采集时间以页面顶部为准）；后台正在刷新，完成后自动更新。`
        : '先显示本地最近一次快照；后台正在刷新，完成后自动更新。'
    }

    // On-demand PR detail: the Host defers 'gh pr view', so the browser asks
    // for one PR when the user actually opens it or enters the triage chain.
    function shouldFetchPrDetail(pr) {
      return pr?.detailStatus === 'not-fetched'
    }

    function mergePrDetail(data, response) {
      if (!data || !response?.ok) return data
      const prs = (data.prs ?? []).map((pr) => (pr.number === response.number && response.pr ? { ...pr, ...response.pr } : pr))
      const patches = new Map((response.issues ?? []).map((issue) => [issue.number, issue]))
      const issues = (data.issues ?? []).map((issue) => (patches.has(issue.number) ? { ...issue, ...patches.get(issue.number) } : issue))
      return { ...data, prs, issues }
    }

    function useEnvelope() {
      const [view, setView] = useState({ phase: 'loading', data: null, error: null, cache: null, savedId: null })
      const [busy, setBusy] = useState(false)
      const [pollAttempt, setPollAttempt] = useState(0)

      const load = useCallback(async (force = false) => {
        setBusy(true)
        setView((prev) => ({ ...prev, phase: prev.data ? 'refreshing' : 'loading', error: null }))
        try {
          const body = await fetchJson(`${API}/snapshot${force ? '?refresh=1' : ''}`)
          setView({ phase: 'ready', data: body.envelope, error: null, cache: body.cache, savedId: body.snapshot?.savedId ?? null })
          if (!body.cache?.replayed) setPollAttempt(0)
        } catch (error) {
          setView((prev) => ({ ...prev, phase: 'error', error, data: prev.data }))
          setPollAttempt(0)
        } finally {
          setBusy(false)
        }
      }, [])

      useEffect(() => { load(false) }, [load])

      useEffect(() => {
        if (view.phase !== 'ready' || !view.cache?.replayed) return undefined
        const delay = nextReplayPollMs(pollAttempt)
        if (delay === null) return undefined
        const timer = setTimeout(() => {
          setPollAttempt((attempt) => attempt + 1)
          load(false)
        }, delay)
        return () => clearTimeout(timer)
      }, [view, pollAttempt, load])

      const patch = useCallback((updater) => {
        setView((prev) => (prev.data ? { ...prev, data: updater(prev.data) } : prev))
      }, [])

      return { view, busy, load, patch }
    }

    function useSnapshots(open) {
      const [snapshots, setSnapshots] = useState(null)
      const [error, setError] = useState(null)
      const refresh = useCallback(async () => {
        try {
          const body = await fetchJson(`${API}/snapshots`)
          setSnapshots(body.snapshots ?? [])
          setError(null)
        } catch (err) {
          setError(err)
        }
      }, [])
      useEffect(() => { if (open) refresh() }, [open, refresh])
      return { snapshots, error, refresh, setSnapshots }
    }

    function SummaryBar({ data, onRefresh, busy }) {
      const s = data.summary ?? {}
      const budget = data.budget
      const scope = buildScope(data)
      const faults = analyzeFaults(data)
      const items = [
        { label: '数据面', value: `${scope.observed}/${scope.totalSources} 新鲜`, tone: scope.observed === scope.totalSources ? 'ok' : 'warn' },
        { label: '不可用', value: `${s.failedCount ?? 0}`, tone: s.failedCount ? 'bad' : 'ok' },
        { label: '跨层连线', value: `${faults.summary.cross} 条`, tone: faults.summary.cross ? 'warn' : 'ok' },
        { label: '已知缺口', value: `${scope.gaps.length}`, tone: scope.gaps.length ? 'warn' : 'ok' },
        { label: '开放 Issue / PR', value: `${s.openIssues ?? 0} / ${s.openPrs ?? 0}`, tone: 'muted' },
        { label: '预算租约', value: budget ? `${budget.slots} 槽 · ${pct(budget.remainingMs)}` : '不可读', tone: budget && budget.remainingMs > 0 ? 'ok' : 'warn' },
      ]
      return h('div', { className: 'oal-summary' },
        items.map((item) => h('div', { className: 'oal-summary-item', key: item.label },
          h('span', { className: 'oal-summary-label' }, item.label),
          h(Badge, { tone: item.tone }, item.value))),
        h('button', { className: 'oal-btn oal-refresh', onClick: onRefresh, disabled: busy, title: '重新采集（只读）' },
          h(IconRefresh), busy ? '采集中…' : '重新采集'))
    }

    // ---- v0.2 global model (pure; unit-tested) ------------------------------

    // Ghost slots: presentation-only placeholders for known unknowns. They are
    // NOT collected nodes; each carries ghost:true, status:'unknown' and an
    // explicit no-evidence note, and the drawer explains them instead of
    // showing raw fields.
    const GHOST_NODES = {
      'ghost.infra.dsh-source': {
        id: 'ghost.infra.dsh-source',
        layer: 'infra',
        kind: 'ghost',
        label: '原生 DSH 源码态（/opt/dsh）',
        status: 'unknown',
        summary: '无只读证据：本插件的固定接口不读 DSH 本体源码，源码态未知。',
        evidence: [],
        ghost: true,
      },
    }

    function withGhostSlots(data) {
      const present = new Set((data.nodes ?? []).map((node) => node.id))
      const layers = (data.layers ?? []).map((layer) => ({
        ...layer,
        nodes: [...(layer.nodes ?? [])],
      }))
      for (const ghost of Object.values(GHOST_NODES)) {
        if (present.has(ghost.id)) continue
        const layer = layers.find((row) => row.id === ghost.layer)
        if (layer) layer.nodes.push(ghost)
      }
      return layers
    }

    function validEdges(data) {
      const present = new Set((data.nodes ?? []).map((node) => node.id))
      return (data.edges ?? []).filter((edge) => present.has(edge.from) && present.has(edge.to))
    }

    // Pure geometry for the connector overlay. rectOf returns stack-relative
    // metrics or null; layerIndexAt decides whether an edge spans two bands
    // (drawn) or lives inside one band (text list only).
    function edgeGeometry(edges, rectOf, layerIndexAt) {
      const lines = []
      for (const edge of edges) {
        const a = rectOf(edge.from)
        const b = rectOf(edge.to)
        if (!a || !b) continue
        const fromIndex = layerIndexAt(edge.from)
        const toIndex = layerIndexAt(edge.to)
        if (fromIndex == null || toIndex == null) continue
        if (fromIndex === toIndex) continue
        const downward = b.cy >= a.cy
        const x1 = a.cx
        const y1 = downward ? a.bottom : a.top
        const x2 = b.cx
        const y2 = downward ? b.top : b.bottom
        const mid = (y1 + y2) / 2
        const delta = Math.abs(fromIndex - toIndex)
        lines.push({
          key: `${edge.from}->${edge.to}`,
          fromId: edge.from,
          toId: edge.to,
          kind: edge.kind ?? 'verified',
          label: edge.label ?? '',
          d: `M ${x1} ${y1} C ${x1} ${mid}, ${x2} ${mid}, ${x2} ${y2}`,
          delta,
          fault: delta >= 2,
          midX: (x1 + x2) / 2,
          midY: (y1 + y2) / 2,
        })
      }
      return lines
    }

    function summaryChips(data) {
      const nodes = data.nodes ?? []
      const counts = { fresh: 0, attention: 0, risk: 0, unknown: 0, stale: 0 }
      for (const node of nodes) counts[nodeDisplay(node).state] += 1
      const gaps = data.gaps ?? []
      const attention = counts.attention + counts.risk
      const evidenceLine = `证据：巡检 / Git / 控制层 · ${timeText(data.collectedAt)}`
      return [
        {
          key: 'fresh',
          tone: counts.risk > 0 ? 'warn' : 'ok',
          title: counts.risk > 0 ? `数据新鲜 ${counts.fresh} 项 · 不可用 ${counts.risk} 项` : `数据新鲜 ${counts.fresh} 项`,
          sub: `新鲜=数据新鲜，不代表服务健康 · ${evidenceLine}`,
        },
        {
          key: 'attention',
          tone: attention > 0 ? 'warn' : 'ok',
          title: attention > 0 ? `${attention} 项需关注` : '无组件需关注',
          sub: `证据：${attention > 0 ? '巡检 / 控制层' : '全部来源'} · ${timeText(data.collectedAt)}`,
        },
        {
          key: 'unknown',
          tone: 'muted',
          title: `未知 / 过期 ${counts.unknown + counts.stale + gaps.length} 项`,
          sub: `健康未覆盖的节点计为未知 · 缺失来源 ${gaps.length} 项`,
        },
      ]
    }

    function attentionRail(data) {
      const issues = data.issues ?? []
      const focus = issues.find((issue) => issue.number === data.focusIssue) ?? null
      const others = issues.filter((issue) => issue.state === 'open' && issue.number !== data.focusIssue).slice(0, 2)
      const railIssues = [focus, ...others].filter(Boolean).map((issue) => ({
        number: issue.number,
        title: `#${issue.number} ${issue.title}`,
        state: issue.state,
        components: issue.componentDetails?.map((c) => c.id).join(' / ') || '组件按需读取',
        evidence: `GitHub Issue · 更新 ${timeText(issue.updatedAt)}`,
      }))
      const expired = data.inventory?.status === 'expired' || data.inventory?.status === 'stale'
      const decisions = [
        {
          title: focus ? `合并 / 关闭 #${focus.number} 相关候选` : '合并 / 关闭候选 PR',
          detail: 'PR 合并、Issue 收口属于人的决定；PR 自述和标签不构成合并证明。',
        },
        {
          title: '预算 / 扩权 / 删除 / 外网暴露',
          detail: '按现有授权交人决定；本插件只读，不执行。',
        },
      ]
      const unknowns = []
      if (expired) unknowns.push({ text: '运行态来自过期巡检，不能证明当前健康', evidence: `巡检 · ${timeText(data.inventory?.collectedAt)}` })
      unknowns.push({ text: '构建产物与提交没有映射；已构建/已部署未知', evidence: '无接口 · 未接入' })
      unknowns.push({ text: '原生 DSH 源码态无只读证据（/opt/dsh 不在本插件读取范围）', evidence: '无接口 · 未接入' })
      unknowns.push({ text: '原生 DSH 进程健康无巡检覆盖（仅回环端口响应已验证）', evidence: 'health 探测 · 不构成健康结论' })
      return { issues: railIssues, decisions, unknowns: unknowns.slice(0, 4) }
    }

    const PERMISSIONS_ROLE = {
      id: 'permissions',
      label: '权限',
      question: '哪些门可走、什么必须人工、哪些墙外不可碰？',
    }

    function truncateText(text, max) {
      const value = String(text ?? '')
      return value.length > max ? `${value.slice(0, Math.max(1, max - 1))}…` : value
    }

    /** The scope ledger: winston003 as the subject, everything observable in its
     *  authorized DEV sandbox, and every source/gap that still limits the view.
     *  Pure: envelope + embedded boundary snapshot in, numbers out. */
    function buildScope(data, boundary = BOUNDARY) {
      const nodes = data?.nodes ?? []
      const sources = data?.sources ?? []
      const gaps = data?.gaps ?? []
      const layers = data?.layers ?? []
      const statusCount = {}
      for (const source of sources) statusCount[source.status] = (statusCount[source.status] ?? 0) + 1
      const subject = nodes.find((node) => node.id === 'agent.winston003')
        ?? nodes.find((node) => /winston003/i.test(node.label ?? ''))
        ?? null
      const observed = sources.filter((source) => source.status === 'fresh').length
      return {
        subject,
        sources,
        gaps,
        statusCount,
        observed,
        totalSources: sources.length,
        counts: {
          layers: layers.length,
          nodes: nodes.length,
          edges: (data?.edges ?? []).length,
          gaps: gaps.length,
          doors: (boundary?.doors ?? []).length,
          outside: (boundary?.outside ?? []).length,
          rules: (boundary?.rules ?? []).length,
        },
      }
    }

    /** Cross-layer connections: delta >= 2 counts as a fault. This is an
     *  inference from declared edges plus layer membership, not a score. */
    function analyzeFaults(data) {
      const layers = data?.layers ?? []
      const layerOf = new Map()
      layers.forEach((layer, index) => {
        for (const node of layer.nodes ?? []) layerOf.set(node.id, index)
      })
      const byId = new Map((data?.nodes ?? []).map((node) => [node.id, node]))
      const edges = []
      for (const edge of data?.edges ?? []) {
        const from = byId.get(edge.from)
        const to = byId.get(edge.to)
        if (!from || !to) continue
        const delta = Math.abs((layerOf.get(edge.from) ?? 0) - (layerOf.get(edge.to) ?? 0))
        edges.push({ from, to, label: edge.label ?? '', kind: edge.kind ?? 'unknown', delta, cross: delta >= 2 })
      }
      const crossEdges = edges.filter((edge) => edge.cross)
      const faultNodeIds = new Set()
      for (const edge of crossEdges) {
        faultNodeIds.add(edge.from.id)
        faultNodeIds.add(edge.to.id)
      }
      return {
        edges,
        crossEdges,
        faultNodeIds,
        summary: {
          total: edges.length,
          cross: crossEdges.length,
          adjacent: edges.filter((edge) => edge.delta === 1).length,
          same: edges.filter((edge) => edge.delta === 0).length,
        },
      }
    }

    /** "What should I look at first": unavailable/expired sources, denied and
     *  unconfigured gaps, stale sources, expired inventory, controller failures,
     *  then the focus issue. Ordered, capped, and every item is clickable. */
    const HYPOTHESIS_ROLE = {
      id: 'hypothesis',
      label: '推演',
      question: '未来加一个插件/能力，会带来什么？',
    }

    const HYPOTHESIS_TYPES = [
      { id: 'plugin', label: '插件' },
      { id: 'skill', label: '技能' },
      { id: 'service', label: '服务' },
      { id: 'tool', label: '工具' },
    ]

    const NEEDS = [
      { id: 'read-only', label: '只读数据源', door: 'fixed-readonly', note: '读巡检 / 仓库 / Issue 等只读数据' },
      { id: 'deploy', label: '部署 / 回滚', door: 'control-service', note: '只能走已登记预案与指纹校验' },
      { id: 'ssh', label: '可信 SSH / 构建 / 登记候选', door: 'trusted-ssh', note: '仅 DEV 沙盒内' },
      { id: 'executor', label: '接单执行 / 平台身份', door: 'executor', note: '固定动作 socket，不持 SSH/Docker' },
      { id: 'write-data', label: '写业务数据', door: 'human-decision', human: true, note: '须人工明确授权' },
      { id: 'delete', label: '删除业务数据 / 账号', door: 'human-decision', human: true, note: '须人工明确授权' },
      { id: 'expand', label: '扩大授权 / 加账号', door: 'human-decision', human: true, note: '须人工明确授权' },
      { id: 'other-sessions', label: '读其他账号会话', door: 'human-decision', human: true, note: '须人工明确授权' },
      { id: 'irreversible', label: '不可逆迁移 / 恢复旧数据', door: 'human-decision', human: true, note: '须人工明确授权' },
      { id: 'host', label: '宿主 / 生产 / 外层网络', door: null, outside: true, note: '墙外，没有门' },
      { id: 'demo-world', label: '演示仓 / 群 / 身份', door: null, outside: true, note: '墙外，钥匙不互借' },
    ]

    function approvalLabel(approval) {
      if (approval === 'human') return '必须人工'
      if (approval === 'mixed') return '部分需人决定'
      return '可自主（可回退）'
    }

    /** What a candidate capability would change: layer crossings, required
     *  doors, approval route, out-of-wall needs and touched source freshness.
     *  Pure inference; never writes to facts or the host. */
    function computeImpact(hypothesis, data, boundary = BOUNDARY) {
      const layers = data?.layers ?? []
      const targetIndexRaw = layers.findIndex((layer) => layer.id === hypothesis?.layer)
      const targetIndex = targetIndexRaw < 0 ? 0 : targetIndexRaw
      const target = layers[targetIndex] ?? { id: hypothesis?.layer ?? 'plugin', label: hypothesis?.layer ?? 'plugin' }
      const layerOf = new Map()
      layers.forEach((layer, index) => {
        for (const node of layer.nodes ?? []) layerOf.set(node.id, index)
      })
      const byId = new Map((data?.nodes ?? []).map((node) => [node.id, node]))
      const attach = (hypothesis?.attachTo ?? []).map((id) => byId.get(id)).filter(Boolean)
      const edges = attach.map((node) => {
        const fromIndex = layerOf.get(node.id) ?? 0
        return { node, delta: Math.abs(fromIndex - targetIndex) }
      })
      const cracks = edges.filter((edge) => edge.delta >= 2)
      const adjacent = edges.filter((edge) => edge.delta === 1)
      const needs = (hypothesis?.needs ?? []).map((id) => NEEDS.find((need) => need.id === id)).filter(Boolean)
      const doors = [...new Set(needs.map((need) => need.door).filter(Boolean))]
      const blocked = needs.some((need) => need.outside)
      const humanNeeds = needs.filter((need) => need.human)
      const approval = humanNeeds.length > 0 ? 'human'
        : doors.includes('control-service') || doors.includes('trusted-ssh') ? 'mixed'
          : 'none'
      const sourceIds = [...new Set(attach.map((node) => node.sourceId).filter(Boolean))]
      const sources = sourceIds.map((id) => (data?.sources ?? []).find((source) => source.id === id)
        ?? { id, label: id, status: 'unknown', statusText: '未知' })
      const staleSources = sources.filter((source) => source.status !== 'fresh')
      const items = []
      if (!attach.length) {
        items.push({ severity: 'warn', kind: 'isolated', text: '没有连接任何现有实体：这是孤立能力，不会改变现有链路，也难以证明它有用。' })
      }
      if (cracks.length) {
        items.push({ severity: 'warn', kind: 'crack', text: `新增 ${cracks.length} 条跨层连接（跨 ≥2 层）：${cracks.map((edge) => `${target.label} → ${edge.node.label}`).join('；')}` })
      } else if (adjacent.length) {
        items.push({ severity: 'info', kind: 'adjacent', text: `${adjacent.length} 条连接只跨一层，层间关系保持相邻。` })
      }
      if (blocked) {
        items.push({ severity: 'bad', kind: 'outside', text: '声明了墙外能力（宿主/生产/其他账号/演示世界）：没有门可达，按规则不可做，必须由人重新授权或不做。' })
      }
      if (humanNeeds.length) {
        items.push({ severity: 'warn', kind: 'human', text: `需要人工决定：${humanNeeds.map((need) => need.label).join('、')}。` })
      }
      if (doors.length) {
        items.push({ severity: 'info', kind: 'doors', text: `需要门：${doors.map((id) => (boundary?.doors ?? []).find((door) => door.id === id)?.short ?? id).join('、')}。` })
      }
      if (staleSources.length) {
        items.push({ severity: 'warn', kind: 'source', text: `${staleSources.length} 个触及来源不是新鲜状态：${staleSources.map((source) => `${source.label}(${source.statusText})`).join('、')}；推演结论会随数据质量打折。` })
      }
      if (!needs.length) {
        items.push({ severity: 'warn', kind: 'no-needs', text: '没有声明权限需求；接入前必须补充，否则无法判断它是否需要越过边界。' })
      }
      return { hypothesis, target, targetIndex, attach, edges, cracks, adjacent, needs, doors, blocked, approval, sources, staleSources, items, edgeCount: edges.length }
    }

    /** Add hypothetical nodes and dashed edges to a copy of the global model.
     *  The returned model is presentation-only; `data` is never mutated. */
    function buildHypothesisModel(data, hypotheses) {
      const base = buildGlobalModel(data)
      const layers = base.layers.map((layer) => ({ ...layer, nodes: [...(layer.nodes ?? [])] }))
      const nodes = [...base.nodes]
      const edges = [...base.edges]
      for (const hypothesis of hypotheses ?? []) {
        const node = {
          id: `hyp.${hypothesis.id}`,
          layer: hypothesis.layer,
          kind: 'hypothesis',
          label: hypothesis.name || '候选能力',
          status: 'unknown',
          summary: '假设（非事实）：只推演，不写盘、不安装',
          evidence: [],
          hypothesis: true,
        }
        const layer = layers.find((item) => item.id === hypothesis.layer) ?? layers[2] ?? layers[0]
        if (layer) layer.nodes.push(node)
        nodes.push(node)
        for (const attachId of hypothesis.attachTo ?? []) {
          edges.push({ from: node.id, to: attachId, label: '假设连接', kind: 'hypothesis' })
        }
      }
      return { ...base, layers, nodes, edges }
    }

    /** "What should I look at first".
     *
     *  Ordering rationale: a failing check and an unreadable source are news; a
     *  static policy wall ("this is not ours to read, by design") is a permanent,
     *  already-known boundary. Ranking the wall above a live failure told a reader
     *  to look away from the thing that just broke, so failures lead, the wall
     *  trails, and ontology conformance failures sit just under the runtime
     *  failures they explain. */
    function priorityItems(data, scope, faults) {
      const candidates = []
      const sources = data?.sources ?? []
      const gaps = scope?.gaps ?? []
      const badSources = sources.filter((source) => source.status === 'unavailable' || source.status === 'expired')
      for (const source of badSources) {
        candidates.push({
          weight: 0,
          key: `source:${source.id}`,
          tone: 'bad',
          title: `来源不可用：${source.label}`,
          detail: `${statusLabel(source.status)} · ${source.error || source.summary || '没有可读结果'}`,
          selection: { kind: 'source', id: source.id },
        })
      }
      if ((data?.controller?.counts?.fail ?? 0) > 0) {
        candidates.push({
          weight: 1,
          key: 'controller',
          tone: 'bad',
          title: `控制层检查失败 ${data.controller.counts.fail} 项`,
          detail: '逐项看控制层结果，未通过不写成已恢复',
          selection: { kind: 'node', id: 'ops.controller' },
        })
      }
      if (data?.inventory && (data.inventory.status === 'expired' || data.inventory.status === 'stale')
        && !badSources.some((source) => source.id === 'inventory')) {
        candidates.push({
          weight: 2,
          key: 'inventory',
          tone: 'warn',
          title: '巡检快照已过期',
          detail: `采集于 ${timeText(data.inventory.collectedAt)}；不能当作当前健康`,
          selection: { kind: 'source', id: 'inventory' },
        })
      }
      if (data?.inventory == null && data?.ontology) {
        candidates.push({
          weight: 2,
          key: 'inventory-missing',
          tone: 'warn',
          title: '巡检快照不可读',
          detail: '本页不知道容器与服务状态；不推断为正常',
          selection: { kind: 'source', id: 'inventory' },
        })
      }
      const focus = (data?.issues ?? []).find((issue) => issue.number === data.focusIssue)
      if (focus) {
        candidates.push({
          weight: 3,
          key: `issue:${focus.number}`,
          tone: 'warn',
          title: `开放问题：#${focus.number} ${focus.title}`,
          detail: '组件由 PR 变更文件推断；详情里逐条标注',
          selection: { kind: 'issue', id: focus.number },
        })
      }
      const failedChecks = (data?.ontology ? ontologyConformanceRows(data.ontology).filter((row) => row.status === 'fail') : [])
      if (failedChecks.length) {
        candidates.push({
          weight: 4,
          key: 'ontology:conformance',
          tone: 'bad',
          title: `本体一致性 ${failedChecks.length} 项不通过`,
          detail: failedChecks.map((row) => row.label).join('、'),
          selection: { kind: 'ontology', id: 'conformance' },
        })
      }
      const openGaps = gaps.filter((gap) => gap.status !== 'denied' && gap.status !== 'fresh')
      if (openGaps.length) {
        candidates.push({
          weight: 5,
          key: 'gaps:open',
          tone: 'warn',
          title: `${openGaps.length} 个缺口未接入 / 部分`,
          detail: openGaps.map((gap) => gap.label).join('、'),
          selection: { kind: 'gap', id: openGaps[0].id },
        })
      }
      const stale = sources.filter((source) => source.status === 'stale' || source.status === 'partial')
      if (stale.length) {
        candidates.push({
          weight: 6,
          key: 'sources:stale',
          tone: 'warn',
          title: `${stale.length} 个来源需复核`,
          detail: stale.map((source) => `${source.label}(${statusLabel(source.status)})`).join('、'),
          selection: { kind: 'source', id: stale[0].id },
        })
      }
      const denied = gaps.filter((gap) => gap.status === 'denied')
      if (denied.length) {
        candidates.push({
          weight: 7,
          key: 'gaps:denied',
          tone: 'muted',
          title: `按边界不读 ${denied.length} 项：${denied.map((gap) => gap.label).join('、')}`,
          detail: '这是静态权限墙：不是没数据，是按设计不读。它不会自己好转，所以排在最后。',
          selection: { kind: 'gap', id: denied[0].id },
        })
      }
      if ((faults?.summary?.cross ?? 0) > 0) {
        candidates.push({
          weight: 8,
          key: 'faults',
          tone: 'muted',
          title: `${faults.summary.cross} 条跨层连线待判读`,
          detail: '跨层是 edges + 层归属的推断，不是坏味道评分',
          selection: null,
        })
      }
      candidates.sort((a, b) => a.weight - b.weight)
      return { items: candidates.slice(0, 4), total: candidates.length }
    }

    function buildGlobalModel(data) {
      const layers = withGhostSlots(data)
      const allNodes = layers.flatMap((layer) => layer.nodes)
      const modelData = { ...data, nodes: allNodes, layers }
      return {
        layers,
        nodes: allNodes,
        edges: validEdges(modelData),
        chips: summaryChips(data),
        rail: attentionRail(data),
      }
    }

    // -----------------------------------------------------------------------
    // 业务本体 (business ontology) projection
    //
    // The ontology section arrives as declared model facts plus conformance
    // verdicts. Nothing here re-derives a fact the Host already stated, and
    // nothing upgrades an `unknown` verdict into a pass.
    // -----------------------------------------------------------------------

    const ONTOLOGY_ROLE = {
      id: 'ontology',
      label: '业务本体',
      question: '业务对象、行为、规则、事件、场景各是什么，证据指向哪段源码？模型自身是否自洽？',
    }

    const ONTOLOGY_KIND_LABEL = {
      aggregate: '业务对象',
      dictionary: '数据字典',
      association: '聚合关联',
      behavior: '行为',
      rule: '规则',
      event: '事件',
      scenario: '场景',
      report: '报表',
    }

    const GATEWAY_LABEL = {
      BROWSER: '浏览器门',
      SYSTEM: '系统内',
      CONTAINER: '容器门',
      CLIENT: '桌面门',
      EXTERNAL: '外部上游',
    }

    function capabilityLabel(id, ontology) {
      const row = (ontology?.capabilities ?? []).find((item) => item.id === id)
      return row?.name ?? String(id ?? '未归属')
    }

    /** The six conformance verdicts, flattened into renderable rows. A verdict
     *  that could not run is `unknown` and says why; it never reads as a pass. */
    function ontologyConformanceRows(ontology) {
      const conformance = ontology?.conformance
      if (!conformance) return []
      const anchors = conformance.anchors ?? {}
      const references = conformance.references ?? {}
      const projection = conformance.projection ?? {}
      const reverse = conformance.reverseIndex ?? {}
      const drift = conformance.sourceDrift ?? {}
      const rows = []

      rows.push({
        id: 'anchors',
        label: '证据锚点可解析',
        status: anchors.status ?? 'unknown',
        detail: anchors.status === 'unknown'
          ? '没有可读的检出，锚点未校验'
          : `${anchors.refs ?? 0} 处 file:line 引用，覆盖 ${anchors.files ?? 0} 个文件；缺失 ${anchors.missingCount ?? 0}、行号越界 ${anchors.beyondCount ?? 0}`,
        offenders: [
          ...(anchors.missing ?? []).map((row) => `${row.nodeId} → ${row.path}（文件不存在）`),
          ...(anchors.beyond ?? []).map((row) => `${row.nodeId} → ${row.path}:${row.range}（文件仅 ${row.lines} 行）`),
        ],
      })
      rows.push({
        id: 'references',
        label: '跨视图引用完整性',
        status: references.status ?? 'unknown',
        detail: references.total === 0
          ? `0 条悬空引用；对象 ${references.ids?.objects ?? 0}、行为 ${references.ids?.behaviors ?? 0}、规则 ${references.ids?.rules ?? 0}、事件 ${references.ids?.events ?? 0}`
          : `${references.total} 条悬空引用`,
        offenders: (references.problems ?? []).map((row) => `${row.code}：${row.from} → ${row.to}`),
      })
      rows.push({
        id: 'reverse',
        label: '反向索引完备',
        status: reverse.status ?? 'unknown',
        detail: `${reverse.events ?? 0} 个事件 / ${reverse.producers ?? 0} 个生产者 / ${reverse.consumers ?? 0} 个订阅者（事件模型无 producedEvents 字段，由 producerBehaviorRef 反推）`,
        offenders: [],
      })
      rows.push({
        id: 'projection',
        label: '投影图与权威模型一致',
        status: projection.status ?? 'unknown',
        detail: projection.status === 'unknown'
          ? '没有可读的 ontology-model.json，未比对'
          : projection.status === 'pass'
            ? '生成的 viewer 关系图与六个权威视图一致'
            : `${(projection.offenders ?? []).length} 类边不一致（以 merged/*.json 为准）`,
        offenders: (projection.offenders ?? []).flatMap((row) => [
          ...(row.extra ?? []).map((pair) => `${row.type} 多出：${pair.replace('>', ' → ')}`),
          ...(row.missing ?? []).map((pair) => `${row.type} 缺失：${pair.replace('>', ' → ')}`),
          ...(row.collapsed ?? []).map((pair) => `${row.type} 并列被折叠为一条边：${pair.replace('>', ' → ')}`),
        ]),
      })
      rows.push({
        id: 'sourceDrift',
        label: '源码漂移',
        status: drift.status === 'attention' ? 'partial' : drift.status === 'pass' ? 'fresh' : 'unknown',
        detail: drift.status === 'unknown'
          ? (drift.note ?? '仓库不可读，未比对')
          : `${drift.note ?? ''}；本体基线 ${timeText(drift.baselineAt)}，gateway/src 末次提交 ${timeText(drift.lastCommitAt)}`,
        offenders: (drift.changedAnchored ?? []).map((path) => `锚定文件有未提交改动：${path}`),
      })
      return rows
    }

    /** Capability domain roll-up rows for the matrix. Empty when the ontology is
     *  not wired: an empty matrix must read as "not wired", not as "no domains". */
    function capabilityRows(ontology) {
      return (ontology?.capabilities ?? []).map((row) => ({
        id: row.id,
        name: row.name,
        aggregates: row.aggregates ?? 0,
        behaviors: row.behaviors ?? 0,
        rules: row.rules ?? 0,
        events: row.events ?? 0,
        scenarios: row.scenarios ?? 0,
        reports: row.reports ?? 0,
        total: (row.aggregates ?? 0) + (row.behaviors ?? 0) + (row.rules ?? 0) + (row.events ?? 0) + (row.reports ?? 0),
      }))
    }

    /** A scenario's step graph split into the forward path and the failure
     *  branches, so a reader sees "what should happen" and "what stops it". */
    function scenarioChain(scenario) {
      const steps = scenario?.steps ?? []
      const forward = steps.filter((step) => !/^F/i.test(String(step.id ?? '')))
      const failures = steps.filter((step) => /^F/i.test(String(step.id ?? '')))
      return {
        forward,
        failures,
        behaviorCalls: steps.filter((step) => step.type === 'BEHAVIOR_CALL').length,
        ruleChecks: steps.filter((step) => step.type === 'RULE_EVALUATE').length,
        eventEmits: steps.filter((step) => step.type === 'EVENT_EMIT').length,
        gates: [...new Set(steps.map((step) => step.gateway).filter(Boolean))],
      }
    }

    /** Everything the ontology view renders, derived once from the envelope. */
    function buildOntologyModel(data) {
      const ontology = data?.ontology ?? null
      const aggregates = ontology?.aggregates ?? []
      const behaviors = ontology?.behaviors ?? []
      const rules = ontology?.rules ?? []
      const events = ontology?.events ?? []
      const scenarios = ontology?.scenarios ?? []
      const reports = ontology?.reports ?? []
      const aggregateById = new Map(aggregates.map((row) => [row.id, row]))
      const behaviorById = new Map(behaviors.map((row) => [row.id, row]))
      // behaviors no longer repeat their appliedRules: the rules section already
      // lists `reusedBy`, so the join is inverted once, here.
      const rulesByBehavior = new Map()
      for (const rule of rules) {
        for (const behaviorId of rule.reusedBy ?? []) {
          const list = rulesByBehavior.get(behaviorId) ?? []
          list.push(rule.id)
          rulesByBehavior.set(behaviorId, list)
        }
      }
      const permissionsByBehavior = new Map()
      for (const row of ontology?.permissions ?? []) {
        const list = permissionsByBehavior.get(row.behavior) ?? []
        list.push(row.permission)
        list.sort()
        permissionsByBehavior.set(row.behavior, list)
      }
      const associationsByFrom = new Map()
      for (const row of ontology?.associations ?? []) {
        const list = associationsByFrom.get(row.from) ?? []
        list.push(row)
        associationsByFrom.set(row.from, list)
      }
      return {
        available: Boolean(ontology) && ontology.status !== 'unconfigured',
        ontology,
        capabilityRows: capabilityRows(ontology),
        conformanceRows: ontologyConformanceRows(ontology),
        aggregates: aggregates.map((row) => ({
          ...row,
          name: row.name ?? row.id,
          outgoing: associationsByFrom.get(row.id) ?? [],
          incoming: (ontology?.associations ?? []).filter((item) => item.to === row.id),
        })),
        associations: ontology?.associations ?? [],
        behaviors: behaviors.map((row) => ({
          ...row,
          rules: rulesByBehavior.get(row.id) ?? [],
          permissions: permissionsByBehavior.get(row.id) ?? [],
          ownerName: aggregateById.get(row.owner)?.name ?? row.owner,
        })),
        rules,
        events: events.map((row) => ({
          ...row,
          producerName: behaviorById.get(row.producer)?.name ?? row.producer,
        })),
        scenarios: scenarios.map((row) => ({ ...row, chain: scenarioChain(row) })),
        reports,
        permissions: ontology?.permissions ?? [],
        declarations: ontology?.declarations ?? null,
        exclusions: ontology?.exclusions ?? [],
        quality: ontology?.quality ?? null,
        // rows in the envelope (a path may contain "cookie"/"token" and must not
        // be key-redacted); a Map here for O(1) attribution.
        anchorRows: ontology?.anchorIndex ?? [],
        anchorByPath: new Map((ontology?.anchorIndex ?? []).map((row) => [row.path, row.caps ?? []])),
      }
    }

    /** Which capability domains a set of files touches. Declared inference read
     *  off evidence anchors; a file with no anchor contributes nothing. */
    function capabilitiesOfFiles(files, anchorByPath) {
      const caps = new Set()
      let matched = 0
      for (const path of Array.isArray(files) ? files : []) {
        // duck-typed on purpose: the bundle runs in its own realm, so an
        // `instanceof Map` check would be false for a map built by the caller.
        const row = typeof anchorByPath?.get === 'function' ? anchorByPath.get(path) : undefined
        if (!Array.isArray(row)) continue
        matched += 1
        for (const cap of row) caps.add(cap)
      }
      return { caps: [...caps].sort(), matched, ambiguous: caps.size > 1 }
    }

    // ---- v0.2 global view components ---------------------------------------

    function SummaryChip({ chip }) {
      return h('div', { className: `oal-chip2 oal-chip2-${chip.tone}` },
        h('div', { className: 'oal-chip-title' }, h(StatusIcon, { state: chip.tone === 'ok' ? 'fresh' : chip.tone === 'warn' ? 'attention' : 'unknown', size: 13 }), chip.title),
        h('div', { className: 'oal-chip-sub' }, chip.sub))
    }

    function NodeCard({ node, onSelect, dim = false, selected = false, related = false, keyFocused = false }) {
      const display = nodeDisplay(node)
      const state = display.state
      const hypothesis = Boolean(node.hypothesis)
      return h('button', {
        className: `oal-node oal-node-${DISPLAY_TONE[state]}${node.ghost ? ' oal-node-ghost' : ''}${hypothesis ? ' oal-node-hypothesis' : ''}${dim ? ' oal-node-dim' : ''}${selected ? ' oal-node-selected' : ''}${related ? ' oal-node-related' : ''}${keyFocused ? ' oal-node-keyfocus' : ''}`,
        'data-node-id': node.id,
        onClick: () => onSelect(hypothesis ? { kind: 'hypothesis', id: node.id.replace(/^hyp\./, '') } : { kind: 'node', id: node.id }),
        title: hypothesis ? `${node.label} · 假设（非事实）` : `${node.label} · ${display.text}`,
      },
      h('span', { className: 'oal-node-top' },
        h('span', { className: 'oal-node-icon' }, h(NodeGlyph, { kind: node.ghost ? 'ghost' : node.kind })),
        h('span', { className: 'oal-node-label' }, node.label),
        h('span', { className: `oal-nodestate oal-tone-${hypothesis ? 'muted' : DISPLAY_TONE[state]}` },
          h(StatusIcon, { state: hypothesis ? 'unknown' : state, size: 11 }),
          hypothesis ? '假设 · 非事实' : display.text),
        selected ? h('span', { className: 'oal-selected-flag' }, '已选中') : null),
      h('span', { className: 'oal-node-summary' }, node.summary || '无摘要'))
    }

    function LayerBand({ layer, onSelect, dimIds, selectedId, relatedIds, focusedId }) {
      const ui = LAYER_UI[layer.id] ?? { tint: 'oal-band-infra' }
      return h('section', { className: `oal-band ${ui.tint}`, 'aria-label': `${layer.label}层` },
        h('div', { className: 'oal-band-head' },
          h('span', { className: 'oal-band-icon' }, h(LayerGlyph, { layer: layer.id })),
          h('div', null,
            h('div', { className: 'oal-band-name' }, layer.label),
            h('div', { className: 'oal-band-desc' }, layer.question))),
        h('div', { className: 'oal-band-nodes' },
          (layer.nodes ?? []).map((node) => h(NodeCard, { key: node.id, node, onSelect, dim: Boolean(dimIds) && !dimIds.has(node.id), selected: node.id === selectedId, related: Boolean(relatedIds) && relatedIds.has(node.id), keyFocused: node.id === focusedId }))))
    }

    function edgeSelectionOf(edge) {
      if (edge?.kind === 'hypothesis' && String(edge.from).startsWith('hyp.')) {
        return { kind: 'hypothesis', id: String(edge.from).slice(4) }
      }
      return { kind: 'edge', from: edge.from, to: edge.to }
    }

    function EdgeDisclosure({ edges, byId, onSelect, selectedEdgeKey = null, selection = null }) {
      return h('details', { className: 'oal-edge-details' },
        h('summary', null, `连接清单（${edges.length} 条 · 文字版，与图中连线一致）`),
        h('div', { className: 'oal-edge-textlist' },
          edges.length === 0 ? h(Empty, { text: '数据里没有可画的连接；不推测关系。' }) : null,
          edges.map((edge) => {
            const from = byId[edge.from]?.label ?? edge.from
            const to = byId[edge.to]?.label ?? edge.to
            const hypothesis = edge.kind === 'hypothesis'
            const selected = selectedEdgeKey === `${edge.from}-${edge.to}`
              || (selection?.kind === 'hypothesis' && hypothesis && edge.from === `hyp.${selection.id}`)
            return h('button', {
              className: `oal-edge-textrow oal-edge-textbutton${hypothesis ? ' oal-edge-textrow-hypothesis' : ''}${selected ? ' oal-edge-textrow-selected' : ''}`,
              key: `${edge.from}-${edge.to}`,
              'aria-pressed': selected,
              onClick: () => onSelect(edgeSelectionOf(edge)),
            },
            hypothesis
              ? h(Badge, { tone: 'muted', dashed: true }, '假设')
              : h(EvidenceBadge, { kind: edge.kind ?? 'verified' }),
            h('span', { className: 'oal-edge-textfrom' }, from),
            h('span', { className: 'oal-edge-arrow' }, '→'),
            h('span', { className: 'oal-edge-textto' }, to),
            h('span', { className: 'oal-edge-textlabel' }, edge.label || '—'))
          })))
    }

    function LayerStack({ model, onSelect, faults, faultOnly = false, selection = null, showEdgeLabels = true }) {
      const stackRef = useRef(null)
      const [lines, setLines] = useState([])
      const [hoverEdge, setHoverEdge] = useState(null)
      const byId = useMemo(() => Object.fromEntries(model.nodes.map((node) => [node.id, node])), [model.nodes])
      const layerIndexAt = useMemo(() => {
        const map = {}
        model.layers.forEach((layer, index) => {
          for (const node of layer.nodes ?? []) map[node.id] = index
        })
        return (id) => map[id]
      }, [model.layers])
      const selectedNodeId = selection?.kind === 'node' ? selection.id
        : selection?.kind === 'hypothesis' ? `hyp.${selection.id}` : null
      const selectedEdgeKey = selection?.kind === 'edge' ? `${selection.from}->${selection.to}` : null
      const relatedNodeIds = selection?.kind === 'edge' ? new Set([selection.from, selection.to]) : null
      const selectedEdgeKeyForList = selection?.kind === 'edge' ? `${selection.from}->${selection.to}` : null
      const [keyFocus, setKeyFocus] = useState(null)
      const labelLines = useMemo(() => layoutEdgeLabels(lines), [lines])
      const navItems = useMemo(() => {
        const nodes = model.layers.flatMap((layer) => (layer.nodes ?? []).map((node) => ({ kind: 'node', id: node.id, label: node.label })))
        const edges = lines.map((line) => ({ kind: 'edge', id: line.key, line, label: `${byId[line.fromId]?.label ?? line.fromId} → ${byId[line.toId]?.label ?? line.toId}` }))
        return [...nodes, ...edges]
      }, [model.layers, lines, byId])
      const focusedItem = Number.isInteger(keyFocus) && keyFocus >= 0 && keyFocus < navItems.length ? navItems[keyFocus] : null
      const focusedNodeId = focusedItem?.kind === 'node' ? focusedItem.id : null
      const focusedEdgeKey = focusedItem?.kind === 'edge' ? focusedItem.id : null
      const onKeyDown = (event) => {
        if (event.target !== stackRef.current) return
        if (event.key === 'Enter' || event.key === ' ') {
          if (!focusedItem) return
          event.preventDefault()
          onSelect(focusedItem.kind === 'node' ? { kind: 'node', id: focusedItem.id } : edgeSelectionOf(focusedItem.line))
          return
        }
        const next = stackKeyTarget(keyFocus, navItems.length, event.key)
        if (next == null) return
        event.preventDefault()
        setKeyFocus(next)
      }

      const measure = useCallback(() => {
        const root = stackRef.current
        if (!root) return
        const stackRect = root.getBoundingClientRect()
        const rectOf = (id) => {
          let el = null
          try { el = root.querySelector(`[data-node-id="${id}"]`) } catch { el = null }
          if (!el) return null
          const r = el.getBoundingClientRect()
          return {
            cx: r.left - stackRect.left + r.width / 2,
            top: r.top - stackRect.top,
            bottom: r.bottom - stackRect.top,
            cy: r.top - stackRect.top + r.height / 2,
          }
        }
        setLines(edgeGeometry(model.edges, rectOf, layerIndexAt))
      }, [model.edges, layerIndexAt])

      useLayoutEffect(() => { measure() }, [measure])
      useEffect(() => {
        if (typeof ResizeObserver !== 'function') return undefined
        const observer = new ResizeObserver(() => measure())
        if (stackRef.current) observer.observe(stackRef.current)
        window.addEventListener('resize', measure)
        return () => { observer.disconnect(); window.removeEventListener('resize', measure) }
      }, [measure])

      const edgeClass = (line) => {
        const related = selectedNodeId && (line.fromId === selectedNodeId || line.toId === selectedNodeId)
        return `oal-edge-line ${EDGE_LINE_CLASS[line.kind] ?? 'oal-edge-line-verified'}`
          + (line.fault ? ' oal-edge-fault' : '')
          + (faultOnly && !line.fault ? ' oal-edge-dim' : '')
          + (line.key === selectedEdgeKey ? ' oal-edge-selected' : '')
          + (hoverEdge === line.key ? ' oal-edge-hover' : '')
          + (related ? ' oal-edge-related' : '')
          + (line.key === focusedEdgeKey ? ' oal-edge-keyfocus' : '')
      }

      return h('div', {
        className: 'oal-stack',
        ref: stackRef,
        tabIndex: 0,
        role: 'group',
        'aria-label': '五层本体：方向键在实体与连线之间移动，回车打开详情',
        onKeyDown,
      },
        h('svg', { className: 'oal-edge-svg', 'aria-hidden': true },
          h('defs', null,
            h('marker', { id: 'oal-arrow-verified', viewBox: '0 0 8 8', refX: 7, refY: 4, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' },
              h('path', { d: 'M0 0 L8 4 L0 8 Z', className: 'oal-arrow oal-arrow-verified' })),
            h('marker', { id: 'oal-arrow-inferred', viewBox: '0 0 8 8', refX: 7, refY: 4, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' },
              h('path', { d: 'M0 0 L8 4 L0 8 Z', className: 'oal-arrow oal-arrow-inferred' })),
            h('marker', { id: 'oal-arrow-stale', viewBox: '0 0 8 8', refX: 7, refY: 4, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' },
              h('path', { d: 'M0 0 L8 4 L0 8 Z', className: 'oal-arrow oal-arrow-stale' }))),
          labelLines.map((line) => h('g', { key: line.key },
            h('path', {
              className: edgeClass(line),
              d: line.d,
              markerEnd: EDGE_MARKER[line.kind] ?? EDGE_MARKER.verified,
            }),
            h('path', {
              className: 'oal-edge-hit',
              d: line.d,
              onClick: () => onSelect(edgeSelectionOf(line)),
              onMouseEnter: () => setHoverEdge(line.key),
              onMouseLeave: () => setHoverEdge(null),
            }, h('title', null, `${EDGE_KIND_TEXT[line.kind] ?? line.kind}${line.fault ? ` · 跨 ${line.delta} 层` : ''}：${line.label}（点击查看连接）`)),
            line.fault
              ? h('text', { x: line.midX, y: line.midY + line.labelDy, className: 'oal-edge-fault-label', textAnchor: 'middle' }, `跨 ${line.delta} 层`)
              : null,
            (!line.fault && showEdgeLabels && line.label)
              ? h('text', { x: line.midX, y: line.midY + line.labelDy, className: 'oal-edge-label', textAnchor: 'middle' }, truncateText(line.label, 12))
              : null))),
        model.layers.map((layer) => h(LayerBand, { key: layer.id, layer, onSelect, dimIds: faultOnly ? (faults?.faultNodeIds ?? new Set()) : null, selectedId: selectedNodeId, relatedIds: relatedNodeIds, focusedId: focusedNodeId })),
        h(EdgeDisclosure, { edges: model.edges, byId, onSelect, selectedEdgeKey: selectedEdgeKeyForList, selection }),
        h('div', { className: 'oal-stack-keyhint', 'aria-live': 'polite' },
          focusedItem
            ? `键盘焦点：${focusedItem.label}（回车打开）`
            : '键盘：Tab 进入本体后，方向键在实体与连线之间移动，回车打开详情'))
    }

    function WatchCard({ tag, tone, title, detail, evidence, onClick, action }) {
      const body = h('div', { className: 'oal-watch-body' },
        h('div', { className: 'oal-watch-head' },
          h(Badge, { tone, dashed: tone !== 'bad' }, tag),
          h('strong', null, title)),
        detail ? h('div', { className: 'oal-watch-detail' }, detail) : null,
        evidence ? h('div', { className: 'oal-watch-evidence' }, evidence) : null)
      const inner = action
        ? h('div', { className: 'oal-watch-actions' }, action)
        : null
      return onClick
        ? h('button', { className: 'oal-watch-card', onClick }, body, inner)
        : h('div', { className: 'oal-watch-card' }, body, inner)
    }

    function WatchRail({ model, data, onSelect, setRole }) {
      const { rail } = model
      return h('aside', { className: 'oal-watch', 'aria-label': '当前关注' },
        h('div', { className: 'oal-watch-title' }, '当前关注'),
        rail.issues.length
          ? rail.issues.map((issue) => h(WatchCard, {
              key: issue.number,
              tag: issue.state === 'open' ? '需关注' : issue.state.toUpperCase(),
              tone: issue.state === 'open' ? 'bad' : 'ok',
              title: issue.title,
              detail: `组件：${issue.components}`,
              evidence: issue.evidence,
              onClick: () => onSelect({ kind: 'issue', id: issue.number }),
            }))
          : h(Empty, { text: 'GitHub 不可读；没有真实问题可展示。' }),
        h('div', { className: 'oal-watch-title' }, '待人决定'),
        rail.decisions.map((decision) => h(WatchCard, {
          key: decision.title,
          tag: '待用户决定',
          tone: 'bad',
          title: decision.title,
          detail: decision.detail,
          action: h('button', { className: 'oal-btn', onClick: () => setRole('supervisor') }, '在监事视角查看全部'),
        })),
        h('div', { className: 'oal-watch-title' }, '未知项'),
        rail.unknowns.map((item) => h(WatchCard, {
          key: item.text,
          tag: '未知',
          tone: 'muted',
          title: item.text,
          evidence: item.evidence,
        })),
        h('div', { className: 'oal-hint' }, '当前关注由只读数据推导；推断与待决定项不构成事实。'))
    }

    function GapsView({ gaps, onSelect, limit = 6 }) {
      const rows = (gaps ?? []).slice(0, limit).map((gap) => {
        const inner = [
          h('div', { className: 'oal-gap-head', key: 'head' },
            h('strong', null, gap.label),
            h(StatusBadge, { status: gap.status })),
          h('div', { className: 'oal-gap-detail', key: 'detail' }, gap.detail),
        ]
        return onSelect
          ? h('button', { className: 'oal-gap oal-gap-button', key: gap.id, onClick: () => onSelect({ kind: 'gap', id: gap.id }) }, inner)
          : h('div', { className: 'oal-gap', key: gap.id }, inner)
      })
      return h('div', { className: 'oal-gaps' }, rows)
    }

    function IssueMini({ issue, onSelect }) {
      return h('button', { className: 'oal-issue-mini', onClick: () => onSelect({ kind: 'issue', id: issue.number }) },
        h('span', { className: `oal-state-pill oal-state-${issue.state}` }, issue.state === 'open' ? 'OPEN' : issue.state.toUpperCase()),
        h('span', { className: 'oal-issue-mini-title' }, `#${issue.number} ${issue.title}`),
        h('span', { className: 'oal-issue-mini-meta' }, `${issue.linkedPrs?.length ?? 0} 个 PR · ${issue.componentDetails?.map((c) => c.id).join(' / ') || '组件按需读取'}`))
    }

    function prList(data) {
      return data.prs ?? []
    }

    function prFor(data, number) {
      return (data.prs ?? []).find((pr) => pr.number === number) ?? null
    }

    const STATE_ROW_DEFS = [
      ['源码', 'source'],
      ['已合并', 'merged'],
      ['已构建', 'built'],
      ['已部署', 'deployed'],
      ['运行', 'running'],
    ]

    // Pure row projection: raw statuses pass through verbatim; presentation
    // mapping happens at render time through badgeProps.
    function stateRows(component) {
      const state = component?.state ?? {}
      return STATE_ROW_DEFS.map(([label, key]) => {
        const value = state[key]
        return {
          key,
          label,
          status: value?.status ?? 'unknown',
          value: value?.value,
          note: value?.note,
          at: value?.at,
        }
      })
    }

    function StateGrid({ component }) {
      return h('div', { className: 'oal-states' },
        stateRows(component).map((row) => h('div', { className: `oal-state-row oal-state-${row.key}`, key: row.key },
          h('div', { className: 'oal-state-label' }, row.label),
          h('div', { className: 'oal-state-value' },
            h(StatusBadge, { status: row.status }),
            h('span', { className: 'oal-state-text' }, row.value ?? row.note ?? '未接入')),
          h('div', { className: 'oal-state-meta' }, row.at ? timeText(row.at) : (row.note ? '—' : '无采集时间'))))
      )
    }

    function IssueChain({ data, issue, onSelect, onEnrich }) {
      useEffect(() => {
        if (!onEnrich) return
        const pending = (issue?.linkedPrs ?? []).map((number) => (data.prs ?? []).find((pr) => pr.number === number)).filter((pr) => pr && shouldFetchPrDetail(pr)).slice(0, 4)
        for (const pr of pending) onEnrich(pr.number)
      }, [issue?.number, data, onEnrich])
      if (!issue) return h(Empty, { text: '没有可展示的问题。' })
      const prs = (issue.linkedPrs ?? []).map((n) => prFor(data, n)).filter(Boolean)
      const ordered = [...prs].sort((a, b) => {
        const rank = (pr) => (pr.state === 'open' ? 0 : pr.state === 'merged' ? 1 : 2)
        return rank(a) - rank(b) || Number(b.number) - Number(a.number)
      })
      const components = (issue.components ?? []).map((id) => (data.components ?? []).find((c) => c.id === id)).filter(Boolean)
      const unknowns = [
        !data.controller ? '控制层检查未读取' : null,
        data.inventory?.status === 'expired' ? '运行态来自过期巡检，不能证明当前健康' : null,
        '构建产物与提交没有映射，源码/已合并不能推出“已构建”或“已部署”',
        issue.linkedPrs?.length === 0 ? '没有正文引用或 ISSUE 关联的 PR，关联可能不完整' : null,
      ].filter(Boolean)
      return h('div', { className: 'oal-chain' },
        h('div', { className: 'oal-chain-head' },
          h('div', { className: 'oal-chain-title' },
            h(StatusBadge, { status: issue.state === 'open' ? 'partial' : 'fresh', label: issue.state === 'open' ? 'OPEN' : issue.state.toUpperCase() }),
            h('h3', null, `#${issue.number} ${issue.title}`)),
          h('a', { className: 'oal-link', href: issue.url, target: '_blank', rel: 'noreferrer' }, 'GitHub 原文 ', h(IconExternal))),
        h('div', { className: 'oal-chain-meta' },
          h('span', null, `更新 ${timeText(issue.updatedAt)}`),
          h('span', null, `作者 ${issue.author ?? '未知'}`),
          h('span', null, `角色 ${issue.role}`)),
        h('div', { className: 'oal-chain-grid' },
          h('div', null,
            h('div', { className: 'oal-subhead' }, '受影响组件（按 PR 变更文件推断）'),
            components.length === 0 ? h(Empty, { text: '没有可关联的组件；不能从标题猜。' }) : h('div', { className: 'oal-comp-list' },
              components.map((component) => h('button', {
                key: component.id,
                className: 'oal-comp',
                onClick: () => onSelect({ kind: 'component', id: component.id }),
              }, h('strong', null, component.name), h('span', null, `#${component.issueNumbers.join(' #') || '—'} · ${component.state?.source?.value ?? '状态未知'}`)))))
          ,
          h('div', null,
            h('div', { className: 'oal-subhead' }, '仍未知 / 未接入'),
            h('ul', { className: 'oal-unknowns' }, unknowns.map((text) => h('li', { key: text }, text))))),
        h('div', { className: 'oal-subhead' }, `关联 PR（${ordered.length}）· 点击查看原始证据`),
        ordered.length === 0 ? h(Empty, { text: '没有找到关联 PR。' }) : h('div', { className: 'oal-pr-list' },
          ordered.map((pr) => h('button', { key: pr.number, className: 'oal-pr', onClick: () => onSelect({ kind: 'pr', id: pr.number }) },
            h('span', { className: `oal-state-pill oal-pr-${pr.state}` }, pr.state === 'merged' ? 'MERGED' : pr.state.toUpperCase()),
            h('span', { className: 'oal-pr-title' }, `#${pr.number} ${pr.title}`),
            h('span', { className: 'oal-pr-meta' },
              pr.detailStatus === 'ok'
                ? `${pr.components?.slice(0, 3).join(' / ') || '组件未映射'} · ${pr.files?.length ?? 0} 文件 · ${pr.testClaims?.[0] ? '含自述验证' : '无自述验证'}`
                : pr.detailStatus === 'unavailable'
                  ? '文件清单读取失败：组件与文件数未知'
                  : '文件清单未读取：组件与文件数未知'),
            h('span', { className: 'oal-pr-sha' }, (pr.headRefOid ?? '').slice(0, 10) || '无 HEAD'))))
      )
    }

    function SourcesTable({ sources, onSelect }) {
      return h('div', { className: 'oal-source-list' },
        sources.map((source) => h('button', {
          key: source.id,
          className: 'oal-source',
          onClick: () => onSelect({ kind: 'source', id: source.id }),
        },
        h('div', { className: 'oal-source-top' },
          h('strong', null, source.label),
          h(StatusBadge, { status: source.status }),
          h('span', { className: 'oal-source-age' }, source.ageMs == null ? '年龄未知' : ageText(source.ageMs))),
        h('div', { className: 'oal-source-summary' }, source.summary || '无摘要'),
        h('div', { className: 'oal-source-meta' },
          h('code', null, source.origin || '来源未知'),
          h('span', null, source.scope || '范围未知'),
          h('span', null, `采集 ${timeText(source.collectedAt)}`)),
        source.note ? h('div', { className: 'oal-source-note' }, source.note) : null,
        source.error ? h('div', { className: 'oal-source-error' }, source.error) : null)))
    }

    function PermissionSections({ permissions, compact = false }) {
      if (!permissions) return h(Empty, { text: '权限文档不可读；不据此推断权限。' })
      return h('div', { className: `oal-perm ${compact ? 'oal-perm-compact' : ''}` },
        h('div', { className: 'oal-perm-meta' },
          h('span', null, permissions.path),
          h('span', null, `mtime ${timeText(permissions.mtime)}`),
          h('span', null, `sha256 ${String(permissions.sha256 ?? '').slice(0, 12)}`)),
        (permissions.sections ?? []).map((section) => h('div', { className: 'oal-perm-section', key: section.title },
          h('div', { className: 'oal-subhead' }, section.title),
          section.paragraphs?.map((text, index) => h('p', { key: index }, text)),
          section.table?.length ? h('div', { className: 'oal-perm-table' }, section.table.map((row, index) => h('div', { key: index, className: 'oal-perm-row' }, row))) : null)))
    }

    function FlowView({ flow }) {
      return h('ol', { className: 'oal-flow' },
        (flow ?? []).map((step) => h('li', { key: step.id },
          h('div', { className: 'oal-flow-title' }, step.title),
          h('div', { className: 'oal-flow-detail' }, step.detail),
          h('div', { className: 'oal-flow-source' }, `来源：${step.source} · ${step.kind === 'doc-summary' ? '整理自文档，未逐字校验' : step.kind}`))))
    }

    function SkillsRow({ skills, role }) {
      const names = ROLE_SKILLS[role] ?? []
      const rows = names.map((name) => (skills ?? []).find((skill) => skill.name === name)).filter(Boolean)
      if (!rows.length) return null
      return h('div', { className: 'oal-skills' },
        h('span', { className: 'oal-skills-label' }, '相关技能'),
        rows.map((skill) => h('span', { key: skill.name, className: 'oal-skill', title: skill.description }, skill.name)))
    }

    function RoleHeader({ data, role, onOpenPermissions }) {
      const meta = (data.roles ?? []).find((row) => row.id === role)
      return h('div', { className: 'oal-role-head' },
        h('div', null,
          h('div', { className: 'oal-role-kicker' }, `${meta?.label ?? role}视角`),
          h('h2', null, meta?.question ?? '')),
        h('div', { className: 'oal-role-actions' },
          h(SkillsRow, { skills: data.skills, role }),
          h('button', { className: 'oal-btn', onClick: onOpenPermissions }, '权限边界')))
    }

    function FaultList({ faults }) {
      const cross = faults?.crossEdges ?? []
      if (!cross.length) return h('p', { className: 'oal-note' }, '当前没有跨 ≥2 层的连线。')
      return h('div', null,
        h('div', { className: 'oal-note' }, '跨层是从 edges + 层归属算出来的推断，不是坏味道评分；跨层不等于错误，请结合证据判断。'),
        h('ul', { className: 'oal-faults' }, cross.map((edge) => h('li', { key: `${edge.from.id}->${edge.to.id}` },
          h('strong', null, `${edge.from.label} → ${edge.to.label}`),
          ` · 跨 ${edge.delta} 层 · ${EDGE_KIND_TEXT[edge.kind] ?? edge.kind}`,
          h('div', { className: 'oal-evidence-meta' }, edge.label || '（无连线说明）')))))
    }

    function ScopeStat({ label, value, detail, tone = 'muted' }) {
      return h('div', { className: 'oal-scope-stat', 'data-tone': tone },
        h('b', null, value),
        h('span', null, label),
        detail ? h('div', { className: 'oal-note' }, detail) : null)
    }

    function EvidenceQuotes({ entries }) {
      const docs = BOUNDARY.docs ?? []
      const seen = new Set()
      const rows = []
      for (const entry of entries ?? []) {
        if (!entry || !entry.quote || seen.has(entry.quote)) continue
        seen.add(entry.quote)
        rows.push({ entry, doc: docs.find((doc) => doc.key === entry.doc) })
      }
      if (!rows.length) return h('p', { className: 'oal-note' }, '没有可展示的文档引用。')
      return h('ul', { className: 'oal-quotes' }, rows.map(({ entry, doc }, index) => h('li', { key: index },
        `「${truncateText(entry.quote, 96)}」`,
        h('div', { className: 'oal-evidence-meta' },
          entry.impl
            ? '实现事实（非文档）'
            : `${entry.verified === false ? '未验证' : '引用已验证'} · ${doc?.path ?? entry.doc} · sha256 ${String(doc?.sha256 ?? '').slice(0, 12)}`))))
    }

    function DoorCard({ door, data, onSelect }) {
      const allows = (door.claims ?? []).filter((claim) => claim.kind === 'allow')
      const denies = (door.claims ?? []).filter((claim) => claim.kind === 'deny')
      const sources = (door.sources ?? [])
        .map((id) => (data.sources ?? []).find((source) => source.id === id))
        .filter(Boolean)
      return h('article', { className: 'oal-door' },
        h('div', { className: 'oal-door-head' },
          h('strong', null, door.label),
          h(Badge, { tone: door.approval === 'human' ? 'bad' : door.approval === 'mixed' ? 'warn' : 'muted', dashed: door.approval === 'human' }, door.approvalText ?? door.approval)),
        h('div', { className: 'oal-note' }, door.summary),
        h('div', null,
          h('div', { className: 'oal-subhead' }, '能做什么'),
          h('ul', { className: 'oal-door-list' }, allows.map((claim, index) => h('li', { key: index }, claim.text)))),
        h('div', null,
          h('div', { className: 'oal-subhead' }, '不能做什么'),
          h('ul', { className: 'oal-door-list' }, denies.map((claim, index) => h('li', { key: index }, claim.text)))),
        sources.length
          ? h('div', null,
            h('div', { className: 'oal-subhead' }, '本场景中由它提供的来源'),
            h('div', { className: 'oal-src-chips' }, sources.map((source) => h('button', {
              key: source.id,
              className: 'oal-chip oal-src-chip',
              'data-status': source.status,
              title: source.summary,
              onClick: () => onSelect({ kind: 'source', id: source.id }),
            }, `${source.label} · ${statusLabel(source.status)}`))))
          : null,
        h('div', null,
          h('div', { className: 'oal-subhead' }, '文档引用'),
          h(EvidenceQuotes, { entries: [...allows, ...denies, ...(door.evidence ?? [])] })))
    }

    function OutsideCard({ item }) {
      return h('article', { className: 'oal-outside' },
        h('div', { className: 'oal-outside-head' },
          h(Badge, { tone: 'bad' }, item.statusText),
          h('strong', null, item.label)),
        h('div', { className: 'oal-note' }, item.summary),
        h(EvidenceQuotes, { entries: item.evidence }))
    }

    function PermissionsView({ data, onSelect }) {
      const trusted = (BOUNDARY.doors ?? []).find((door) => door.id === 'trusted-ssh')
      return h('div', { className: 'oal-view' },
        h('div', { className: 'oal-banner oal-banner-warn' },
          h('strong', null, '权限边界是文档规则快照，不是实时权限探测'),
          h('span', null, '每条“能/不能”都带文档原文与 sha256；宿主 / 生产 / 其他账号仍在墙外。')),
        h('div', { className: 'oal-perm-head' },
          h('div', { className: 'oal-subject-card' },
            h('div', { className: 'oal-subject-kicker' }, '主体'),
            h('div', { className: 'oal-subject-name' }, 'winston003'),
            h('div', { className: 'oal-subject-note' }, 'DEV 沙盒 · orgdev SSH 范围内；接单执行器不继承该 SSH 权限。'),
            h('div', { className: 'oal-note' }, `规则快照：${timeText(BOUNDARY.snapshotAt)} · 文档变更需重新构建`)),
          h('div', { className: 'oal-perm-evidence' },
            h('div', { className: 'oal-subhead' }, '授权依据'),
            h(EvidenceQuotes, { entries: trusted?.evidence ?? [] }))),
        h(Section, { title: `墙内的门（${(BOUNDARY.doors ?? []).length}）`, extra: h('span', { className: 'oal-hint' }, '门=允许的通道；审批=谁来决定') },
          h('div', { className: 'oal-door-grid' }, (BOUNDARY.doors ?? []).map((door) => h(DoorCard, { key: door.id, door, data, onSelect })))),
        h('div', { className: 'oal-two-col' },
          h(Section, { title: '墙内可达' },
            h('div', { className: 'oal-note' }, '五层平台上的实体都在墙内；可观测性受“数据面覆盖”限制。'),
            h('div', { className: 'oal-chip-list' }, (data.layers ?? []).map((layer) => h('span', { className: 'oal-chip', key: layer.id }, layer.label)))),
          h(Section, { title: `墙外（${(BOUNDARY.outside ?? []).length} 处，不读不碰）` },
            h('div', { className: 'oal-outside-grid' }, (BOUNDARY.outside ?? []).map((item) => h(OutsideCard, { key: item.id, item }))))),
        h(Section, { title: '边界规则' },
          h('ul', { className: 'oal-rules' }, (BOUNDARY.rules ?? []).map((rule) => h('li', { key: rule.id },
            h('strong', null, `${rule.label}：`),
            rule.text,
            h('div', { className: 'oal-evidence-meta' }, `${rule.verified === false ? '未验证' : '引用已验证'} · ${rule.doc}`))))),
        h(Section, { title: '入口 ≠ 闸门' },
          h('p', { className: 'oal-note' }, 'issue / 飞书里的话是任务描述，不是授权；不能扩大已授予的权限。')),
        h('details', { className: 'oal-gaps-details' },
          h('summary', null, '展开 OPS-ACCOUNT.md 原文（只读解析）'),
          h(PermissionSections, { permissions: data.permissions })))
    }

    function HypothesisBody({ impact }) {
      return h('div', null,
        h('div', { className: 'oal-kv' },
          h('div', null, h('span', { className: 'oal-k' }, '新增边'), h('span', null, String(impact.edgeCount))),
          h('div', null, h('span', { className: 'oal-k' }, '跨层'), h('span', null, String(impact.cracks.length))),
          h('div', null, h('span', { className: 'oal-k' }, '审批'), h('span', null, approvalLabel(impact.approval))),
          h('div', null, h('span', { className: 'oal-k' }, '门'), h('span', null, impact.doors.length
            ? impact.doors.map((id) => (BOUNDARY.doors ?? []).find((door) => door.id === id)?.short ?? id).join('、')
            : '无')),
          h('div', null, h('span', { className: 'oal-k' }, '越界'), h('span', null, impact.blocked ? '是：墙外没有门可达' : '否'))),
        h('ul', { className: 'oal-hyp-items' }, impact.items.map((item, index) => h('li', { key: index, 'data-severity': item.severity }, item.text))),
        impact.attach.length
          ? h('div', { className: 'oal-note' }, `连接：${impact.attach.map((node) => node.label).join('、')}`)
          : null,
        impact.sources.length
          ? h('div', { className: 'oal-src-chips' }, impact.sources.map((source) => h('span', { className: 'oal-chip', key: source.id }, `${source.label} · ${statusLabel(source.status)}`)))
          : null)
    }

    function HypothesisCard({ hypothesis, impact, onRemove, onSelect }) {
      if (!impact) return null
      return h('article', { className: 'oal-hyp-card' },
        h('div', { className: 'oal-hyp-head' },
          h('strong', null, hypothesis.name || '候选能力'),
          h(Badge, { tone: 'muted', dashed: true }, '假设 · 非事实'),
          h('button', { className: 'oal-btn', onClick: onRemove }, '删除')),
        h('div', { className: 'oal-note' }, `${HYPOTHESIS_TYPES.find((type) => type.id === hypothesis.type)?.label ?? hypothesis.type} · 落在 ${impact.target.label} · ${approvalLabel(impact.approval)}`),
        h(HypothesisBody, { impact }),
        h('button', { className: 'oal-btn', onClick: () => onSelect({ kind: 'hypothesis', id: hypothesis.id }) }, '在抽屉里看'))
    }

    function HypothesisView({ data, hypotheses, setHypotheses, onSelect, selection }) {
      const [draft, setDraft] = useState({
        name: '',
        type: 'plugin',
        layer: data.layers?.[2]?.id ?? 'plugin',
        attachTo: [],
        needs: ['read-only'],
      })
      const model = useMemo(() => buildHypothesisModel(data, hypotheses), [data, hypotheses])
      const impacts = useMemo(() => (hypotheses ?? []).map((hypothesis) => computeImpact(hypothesis, data)), [hypotheses, data])
      const toggleList = (list, value) => (list.includes(value) ? list.filter((item) => item !== value) : [...list, value])
      const add = () => {
        const id = `h${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`
        setHypotheses((prev) => [...prev, { ...draft, id }])
        setDraft((prev) => ({ ...prev, name: '' }))
      }
      const remove = (id) => setHypotheses((prev) => prev.filter((hypothesis) => hypothesis.id !== id))
      const clear = () => setHypotheses([])
      return h('div', { className: 'oal-view' },
        h('div', { className: 'oal-banner oal-banner-warn' },
          h('strong', null, '假设推演 · 非事实'),
          h('span', null, '只做推演：不写盘、不安装、不改变任何真实系统；假设卡片与连线一律虚线并标「假设」。')),
        h('div', { className: 'oal-hyp-grid' },
          h('div', { className: 'oal-hyp-form' },
            h('div', { className: 'oal-subhead' }, '假设一个能力'),
            h('label', { className: 'oal-hyp-field' },
              h('span', null, '名称'),
              h('input', { value: draft.name, placeholder: '例如：发布看板插件', onChange: (event) => setDraft({ ...draft, name: event.target.value }) })),
            h('label', { className: 'oal-hyp-field' },
              h('span', null, '类型'),
              h('select', { value: draft.type, onChange: (event) => setDraft({ ...draft, type: event.target.value }) },
                HYPOTHESIS_TYPES.map((type) => h('option', { key: type.id, value: type.id }, type.label)))),
            h('label', { className: 'oal-hyp-field' },
              h('span', null, '落在哪一层'),
              h('select', { value: draft.layer, onChange: (event) => setDraft({ ...draft, layer: event.target.value }) },
                (data.layers ?? []).map((layer) => h('option', { key: layer.id, value: layer.id }, layer.label)))),
            h('div', { className: 'oal-subhead' }, '连接实体'),
            h('div', { className: 'oal-hyp-chips' }, (data.nodes ?? []).map((node) => h('button', {
              key: node.id,
              className: 'oal-chip oal-hyp-chip',
              'aria-pressed': draft.attachTo.includes(node.id),
              onClick: () => setDraft({ ...draft, attachTo: toggleList(draft.attachTo, node.id) }),
            }, node.label))),
            h('div', { className: 'oal-subhead' }, '需要权限'),
            h('div', { className: 'oal-hyp-chips' }, NEEDS.map((need) => h('button', {
              key: need.id,
              className: 'oal-chip oal-hyp-chip',
              title: need.note,
              'aria-pressed': draft.needs.includes(need.id),
              onClick: () => setDraft({ ...draft, needs: toggleList(draft.needs, need.id) }),
            }, need.label))),
            h('div', { className: 'oal-hyp-actions' },
              h('button', { className: 'oal-btn oal-btn-primary', onClick: add }, '生成推演'),
              (hypotheses ?? []).length ? h('button', { className: 'oal-btn', onClick: clear }, `清空全部（${hypotheses.length}）`) : null)),
          h('div', { className: 'oal-hyp-results' },
            (hypotheses ?? []).length
              ? hypotheses.map((hypothesis) => h(HypothesisCard, {
                key: hypothesis.id,
                hypothesis,
                impact: impacts.find((impact) => impact.hypothesis.id === hypothesis.id),
                onRemove: () => remove(hypothesis.id),
                onSelect,
              }))
              : h(Empty, { text: '还没有假设。生成后会出现在这里，并在五层本体里以虚线卡片显示。' }))),
        h(Section, { title: '假设在五层本体中的位置' },
          h('p', { className: 'oal-note' }, '虚线卡片与虚线连线是假设，不进入任何事实统计；点它可在抽屉里看影响。'),
          h(LayerStack, { model, onSelect, faults: analyzeFaults(data), selection })))
    }

    function GlobalView({ data, onSelect, setRole, onOpenPermissions, selection }) {
      const model = useMemo(() => buildGlobalModel(data), [data])
      const scope = useMemo(() => buildScope(data), [data])
      const faults = useMemo(() => analyzeFaults(data), [data])
      const priorities = useMemo(() => priorityItems(data, scope, faults), [data, scope, faults])
      const [faultOnly, setFaultOnly] = useState(false)
      const [showEdgeLabels, setShowEdgeLabels] = useState(true)
      const coverage = scope.totalSources ? Math.round((scope.observed / scope.totalSources) * 100) : 0

      // The banner must never default to "not expired". A missing or unreadable
      // inventory proves nothing about containers, so it says exactly that.
      const inventory = data.inventory
      const inventoryStatus = inventory?.status
      const bannerText = inventoryStatus === 'expired'
        ? `固定巡检采集于 ${timeText(inventory.collectedAt)}（${ageText(Date.now() - Date.parse(inventory.collectedAt))}），不能当作当前健康。`
        : inventoryStatus === 'stale'
          ? `固定巡检采集于 ${timeText(inventory.collectedAt)}，已超出新鲜窗口；仍以各来源时间为准。`
          : inventoryStatus === 'unavailable' || inventoryStatus === 'denied'
            ? '固定巡检不可读：本页不知道容器与服务状态，不推断为正常。'
            : inventory
              ? '巡检快照在新鲜窗口内；新鲜只表示数据新鲜，不代表服务健康。'
              : '没有巡检快照：容器与服务状态在本页是未知，不是正常。'
      const banner = h('div', { className: 'oal-banner oal-banner-warn' },
        h('strong', null, data.summary?.headline ?? '数据状态未知'),
        h('span', null, bannerText))

      const subjectCard = h('div', { className: 'oal-subject-card' },
        h('div', { className: 'oal-subject-kicker' }, '主体 · 只读观测'),
        h('div', { className: 'oal-subject-name' }, 'winston003'),
        h('div', { className: 'oal-subject-note' }, 'DEV 沙盒 · orgdev SSH 范围内；宿主 / 生产 / 其他账号除外。'),
        scope.subject ? h('div', { className: 'oal-note' }, `${scope.subject.label} · ${scope.subject.summary ?? ''}`) : null,
        h('button', { className: 'oal-btn', onClick: onOpenPermissions }, '查看权限边界'))

      const stats = h('div', { className: 'oal-scope-cards' },
        h(ScopeStat, { label: '数据面', value: `${scope.observed}/${scope.totalSources}`, detail: '来源新鲜', tone: scope.observed === scope.totalSources ? 'ok' : 'warn' }),
        h(ScopeStat, { label: '跨层连线', value: String(faults.summary.cross), detail: '推断，不是评分', tone: faults.summary.cross ? 'warn' : 'ok' }),
        h(ScopeStat, { label: '已知缺口', value: String(scope.gaps.length), detail: '未接入 / 无权限', tone: scope.gaps.length ? 'warn' : 'ok' }),
        h(ScopeStat, { label: '权限门', value: String(scope.counts.doors), detail: `${scope.counts.outside} 处墙外`, tone: 'muted' }))

      const prioritiesBlock = h(Section, { title: '现在最该看', extra: h('span', { className: 'oal-hint' }, `${priorities.total} 项按优先级排序`) },
        priorities.items.length
          ? h('div', { className: 'oal-priorities' }, priorities.items.map((item) => h('button', {
            key: item.key,
            className: 'oal-priority',
            'data-tone': item.tone,
            onClick: () => { if (item.selection) onSelect(item.selection) },
          },
            h('strong', null, item.title),
            h('div', { className: 'oal-note' }, item.detail))))
          : h(Empty, { text: '没有需要优先处理的事项。' }))

      const coverageBlock = h(Section, { title: '数据面覆盖', extra: h('span', { className: 'oal-hint' }, '点击来源打开证据') },
        h('div', { className: 'oal-coverage' },
          h('div', { className: 'oal-meter' }, h('div', { className: 'oal-meter-fill', style: { width: `${coverage}%` } })),
          h('div', { className: 'oal-note' }, `${scope.observed}/${scope.totalSources} 来源新鲜；新鲜只表示数据新鲜，不表示服务健康。`),
          h('div', { className: 'oal-src-chips' }, scope.sources.map((source) => h('button', {
            key: source.id,
            className: 'oal-chip oal-src-chip',
            'data-status': source.status,
            title: source.summary,
            onClick: () => onSelect({ kind: 'source', id: source.id }),
          }, `${source.label} · ${statusLabel(source.status)}`)))))

      const stackActions = h('div', { className: 'oal-stack-actions' },
        h('button', { className: 'oal-btn', 'aria-pressed': showEdgeLabels, onClick: () => setShowEdgeLabels((value) => !value) }, showEdgeLabels ? '隐藏连线标签' : '显示连线标签'),
        h('button', { className: 'oal-btn', 'aria-pressed': faultOnly, onClick: () => setFaultOnly((value) => !value) }, faultOnly ? '显示全部' : '只看跨层'))

      const stackBlock = h(Section, { title: '五层运行栈', extra: stackActions },
        h(LayerStack, { model, onSelect, faults, faultOnly, selection, showEdgeLabels }))

      const legend = h('div', { className: 'oal-legend' },
        h('span', null, '图例：'),
        h(EvidenceBadge, { kind: 'verified' }),
        h(EvidenceBadge, { kind: 'inferred' }),
        h(EvidenceBadge, { kind: 'stale' }),
        h(EvidenceBadge, { kind: 'unknown' }),
        h('span', { className: 'oal-legend-sep' }, '·'),
        h('span', { className: 'oal-hint' }, '新鲜=数据新鲜，不代表服务健康 · 虚线卡片=已知未知槽位（无证据，不推断）'))

      const faultBlock = h('details', { className: 'oal-gaps-details' },
        h('summary', null, `跨层连线（${faults.summary.cross} 条，推断）`),
        h(FaultList, { faults }))

      const gapsBlock = h(Section, { title: `已知缺口（${scope.gaps.length}）`, extra: h('span', { className: 'oal-hint' }, '明确展示，不补造') },
        h(GapsView, { gaps: scope.gaps, onSelect, limit: 7 }))

      const wallBlock = h(Section, { title: '权限边界与墙外', extra: h('button', { className: 'oal-btn', onClick: onOpenPermissions }, '打开权限页') },
        h('div', { className: 'oal-note' }, `墙内 ${scope.counts.doors} 道门；墙外 ${scope.counts.outside} 处不读不碰。`),
        h('div', { className: 'oal-chip-list' }, (BOUNDARY.doors ?? []).map((door) => h('span', { className: 'oal-chip', key: door.id }, door.short ?? door.label))),
        h('div', { className: 'oal-note' }, (BOUNDARY.outside ?? []).map((item) => item.label).join(' · ')))

      const gridMain = h('div', { className: 'oal-global-main' },
        coverageBlock,
        stackBlock,
        faultBlock,
        legend,
        h('div', { className: 'oal-two-col' }, gapsBlock, wallBlock))

      const grid = h('div', { className: 'oal-global-grid' },
        gridMain,
        h(WatchRail, { model, data, onSelect, setRole }))

      const heading = h('div', { className: 'oal-view-head' },
        h('h2', null, '范围台账'),
        h('p', { className: 'oal-note' }, '以 winston003 为主体：这是你能观测与操作的完整范围；范围外仍然不读不碰。'))

      return h('div', { className: 'oal-view' },
        banner,
        heading,
        h('div', { className: 'oal-scope-head' }, subjectCard, stats),
        prioritiesBlock,
        grid)
    }

    // ---- business ontology view -------------------------------------------

    function ConformanceRow({ row, onSelect }) {
      const tone = row.status === 'fail' ? 'bad' : row.status === 'fresh' || row.status === 'pass' ? 'ok' : row.status === 'partial' ? 'warn' : 'muted'
      return h('div', { className: 'oal-conf-row', 'data-tone': tone },
        h('div', { className: 'oal-conf-head' },
          h(Badge, { tone }, row.status === 'fail' ? '不通过' : row.status === 'pass' || row.status === 'fresh' ? '通过' : row.status === 'partial' ? '需复核' : '未知'),
          h('strong', null, row.label)),
        h('div', { className: 'oal-note' }, row.detail),
        row.offenders?.length
          ? h('details', { className: 'oal-conf-offenders' },
            h('summary', null, `${row.offenders.length} 处具体位置`),
            h('ul', null, row.offenders.slice(0, 12).map((text, index) => h('li', { key: index }, text))))
          : null)
    }

    function OntologyView({ data, onSelect }) {
      const model = useMemo(() => buildOntologyModel(data), [data])
      const [capability, setCapability] = useState('')
      const [behaviorType, setBehaviorType] = useState('')
      const [openScenario, setOpenScenario] = useState('')

      if (!model.available) {
        return h('div', { className: 'oal-view' },
          h('div', { className: 'oal-banner oal-banner-warn' },
            h('strong', null, '业务本体未接入'),
            h('span', null, model.ontology?.note ?? '没有可读的本体目录。页面不渲染空模型，也不补样例数据。')),
          h(Section, { title: '接入方式' },
            h('div', { className: 'oal-note' }, '把 baseline 本体放在 <repoPath>/ontology 或 ~/workspace/ainativeorg-dev/ontology，或用插件配置 ontologyPath 指向它。'),
            h('div', { className: 'oal-note' }, '读的是 baseline/merged/*.json（权威视图）与 baseline/merged/_evidence.json（节点证据旁挂），不需要 YAML 解析器。')),
          h(Section, { title: `已声明排除（${model.exclusions.length}）`, extra: h('span', { className: 'oal-hint' }, '域模型主动声明不建，不是遗漏') },
            h('ul', { className: 'oal-rules' }, model.exclusions.map((row) => h('li', { key: row.id },
              h('div', null, row.text),
              h('div', { className: 'oal-evidence-meta' }, row.anchor))))))
      }

      const ontology = model.ontology
      const counts = ontology.meta?.counts ?? {}
      const quality = model.quality ?? {}
      const declarations = model.declarations ?? {}
      const conformanceFails = model.conformanceRows.filter((row) => row.status === 'fail' || row.status === 'partial')

      const health = h(Section, { title: '模型健康', extra: h('span', { className: 'oal-hint' }, `本体基线采集 ${timeText(ontology.collectedAt)}`) },
        h('div', { className: 'oal-scope-cards' },
          h(ScopeStat, { label: '质量分', value: quality.score == null ? '—' : String(quality.score), detail: `错误 ${quality.errors ?? '—'} · 警告 ${quality.warnings ?? '—'}`, tone: (quality.errors ?? 0) > 0 ? 'bad' : (quality.warnings ?? 0) > 0 ? 'warn' : 'ok' }),
          h(ScopeStat, { label: '业务对象', value: String(counts.aggregates ?? 0), detail: `关联 ${counts.associations ?? 0} 条` }),
          h(ScopeStat, { label: '行为', value: String(counts.behaviors ?? 0), detail: `命令 ${counts.commands ?? 0} · 查询 ${counts.queries ?? 0}` }),
          h(ScopeStat, { label: '规则 / 事件', value: `${counts.rules ?? 0} / ${counts.events ?? 0}`, detail: `场景 ${counts.scenarios ?? 0} · 报表 ${counts.reports ?? 0}` }),
          h(ScopeStat, { label: '证据锚点', value: `${counts.anchorRefs ?? 0}`, detail: `${counts.anchorFiles ?? 0} 个文件 · ${counts.evidenceNodes ?? 0} 节点`, tone: 'muted' }),
          h(ScopeStat, { label: '一致性', value: String(conformanceFails.length), detail: '不通过 / 需复核', tone: conformanceFails.length ? 'warn' : 'ok' })),
        quality.items?.length
          ? h('div', { className: 'oal-note' }, quality.items.map((item) => `${item.code}（${item.level}）：${item.message}`).join('；'))
          : null,
        declarations.rolesEmpty
          ? h('div', { className: 'oal-error-box' }, `权限-角色映射未建模：actors / roles / permissionGroups 为空，${counts.permissions ?? 0} 条权限的 dataScope 全为 ${declarations.dataScope ?? 'ALL'}。${declarations.provenance ?? ''}透镜不推断角色。`)
          : null)

      const conformanceBlock = h(Section, { title: `一致性校验（${model.conformanceRows.length}）`, extra: h('span', { className: 'oal-hint' }, '跑不通就是未知，不写成通过') },
        h('div', { className: 'oal-conf' }, model.conformanceRows.map((row) => h(ConformanceRow, { key: row.id, row, onSelect }))))

      const capabilityBlock = h(Section, { title: `能力域（${model.capabilityRows.length}）`, extra: h('span', { className: 'oal-hint' }, '本体自带的 _cap 归属；点击过滤下方列表') },
        h('div', { className: 'oal-cap-grid' }, model.capabilityRows.map((row) => h('button', {
          key: row.id,
          className: `oal-cap-card${capability === row.id ? ' oal-cap-active' : ''}`,
          onClick: () => setCapability(capability === row.id ? '' : row.id),
        },
          h('div', { className: 'oal-cap-name' }, row.name),
          h('div', { className: 'oal-cap-id' }, row.id),
          h('div', { className: 'oal-cap-counts' }, [
            `对象 ${row.aggregates}`,
            `行为 ${row.behaviors}`,
            `规则 ${row.rules}`,
            `事件 ${row.events}`,
            `报表 ${row.reports}`,
          ].join(' · '))))))

      const filteredAggregates = model.aggregates.filter((row) => !capability || row.cap === capability)
      const aggregatesBlock = h(Section, { title: `业务对象与关联（${filteredAggregates.length}/${model.aggregates.length}）`, extra: capability ? h('button', { className: 'oal-btn', onClick: () => setCapability('') }, '清除过滤') : null },
        h('div', { className: 'oal-agg-list' }, filteredAggregates.map((row) => h('button', {
          key: row.id,
          className: 'oal-agg-row',
          onClick: () => onSelect({ kind: 'ontology', id: row.id }),
        },
          h('span', { className: 'oal-agg-name' }, row.name),
          h('span', { className: 'oal-agg-cap' }, capabilityLabel(row.cap, ontology)),
          h('span', { className: 'oal-agg-meta' }, `属性 ${row.attributes} · 实体 ${row.entities} · 值对象 ${row.valueObjects} · 出 ${row.outgoing.length} 入 ${row.incoming.length} · 锚点 ${row.anchors}`)))))

      const filteredBehaviors = model.behaviors.filter((row) => (!capability || row.cap === capability) && (!behaviorType || row.type === behaviorType))
      const behaviorRows = filteredBehaviors.map((row) => h('tr', {
        key: row.id,
        className: 'oal-row-click',
        onClick: () => onSelect({ kind: 'ontology', id: row.id }),
      },
        h('td', null, h('strong', null, row.name), h('div', { className: 'oal-evidence-meta' }, row.id)),
        h('td', null, capabilityLabel(row.cap, ontology)),
        h('td', null, row.ownerName),
        h('td', null, String(row.rules.length)),
        h('td', null, row.produces.length ? row.produces.join(', ') : '—'),
        h('td', null, row.permissions.length ? h('code', null, row.permissions[0]) : '—')))
      const behaviorTable = h('table', { className: 'oal-onto-table' },
        h('thead', null, h('tr', null,
          h('th', null, '行为'),
          h('th', null, '能力域'),
          h('th', null, '作用对象'),
          h('th', null, '规则'),
          h('th', null, '产生事件'),
          h('th', null, '权限'))),
        h('tbody', null, behaviorRows))
      const behaviorFilter = h('div', { className: 'oal-stack-actions' },
        h('button', { className: 'oal-btn', 'aria-pressed': behaviorType === '', onClick: () => setBehaviorType('') }, '全部'),
        h('button', { className: 'oal-btn', 'aria-pressed': behaviorType === 'COMMAND', onClick: () => setBehaviorType('COMMAND') }, '命令'),
        h('button', { className: 'oal-btn', 'aria-pressed': behaviorType === 'QUERY', onClick: () => setBehaviorType('QUERY') }, '查询'))
      const behaviorsBlock = h(Section, {
        title: `行为（${filteredBehaviors.length}/${model.behaviors.length}）`,
        extra: behaviorFilter,
      }, h('div', { className: 'oal-table-scroll' }, behaviorTable))

      const rulesBlock = h(Section, { title: `规则复用扇出（${model.rules.length}）`, extra: h('span', { className: 'oal-hint' }, '按被引用次数排序：纯计数，不是质量评分') },
        h('div', { className: 'oal-rule-list' }, model.rules.map((row) => h('button', {
          key: row.id,
          className: 'oal-rule-row',
          onClick: () => onSelect({ kind: 'ontology', id: row.id }),
        },
          h('span', { className: 'oal-rule-bar', style: { width: `${Math.max(6, Math.round((row.n / Math.max(1, model.rules[0]?.n ?? 1)) * 100))}%` } }),
          h('span', { className: 'oal-rule-name' }, row.name),
          h('span', { className: 'oal-rule-meta' }, `${row.type} · 被 ${row.n} 个行为复用`)))))

      const scenariosBlock = h(Section, { title: `端到端场景（${model.scenarios.length}）`, extra: h('span', { className: 'oal-hint' }, '每步标注它走哪道门；F 开头是失败分支') },
        h('div', { className: 'oal-scn-list' }, model.scenarios.map((row) => {
          const open = openScenario === row.id
          return h('div', { key: row.id, className: 'oal-scn' },
            h('button', {
              className: 'oal-scn-head',
              'aria-expanded': open,
              onClick: () => setOpenScenario(open ? '' : row.id),
            },
              h('strong', null, row.name),
              h('span', { className: 'oal-hint' }, `${capabilityLabel(row.cap, ontology)} · 正向 ${row.chain.forward.length} 步 / 失败分支 ${row.chain.failures.length} · 门：${row.chain.gates.map((gate) => GATEWAY_LABEL[gate] ?? gate).join('、') || '—'}`)),
            open
              ? h('div', { className: 'oal-scn-body' },
                h('div', { className: 'oal-scn-summary' }, `调用 ${row.chain.behaviorCalls} · 规则校验 ${row.chain.ruleChecks} · 发事件 ${row.chain.eventEmits}`),
                h('ol', { className: 'oal-scn-steps' }, row.chain.forward.map((step) => h('li', { key: step.id },
                  h('code', null, step.id),
                  h('span', { className: 'oal-scn-type' }, step.type === 'RULE_EVALUATE' ? '校验' : step.type === 'EVENT_EMIT' ? '发事件' : '调用'),
                  h('button', { className: 'oal-link oal-link-button', onClick: () => onSelect({ kind: 'ontology', id: step.ref }) }, step.ref),
                  h('span', { className: 'oal-badge oal-tone-muted' }, GATEWAY_LABEL[step.gateway] ?? step.gateway ?? '—')))),
                row.chain.failures.length
                  ? h('div', null,
                    h('div', { className: 'oal-subhead' }, '失败分支'),
                    h('ul', { className: 'oal-scn-fail' }, row.chain.failures.map((step) => h('li', { key: step.id },
                      h('code', null, step.id),
                      h('button', { className: 'oal-link oal-link-button', onClick: () => onSelect({ kind: 'ontology', id: step.ref }) }, step.ref)))))
                  : null)
              : null)
        })))

      const reportsBlock = h(Section, { title: `查询报表（${model.reports.length}）`, extra: h('span', { className: 'oal-hint' }, '报表绑定到查询行为；列定义按需读取') },
        h('div', { className: 'oal-agg-list' }, model.reports.filter((row) => !capability || row.cap === capability).map((row) => h('button', {
          key: row.id,
          className: 'oal-agg-row',
          onClick: () => onSelect({ kind: 'ontology', id: row.id }),
        },
          h('span', { className: 'oal-agg-name' }, row.name),
          h('span', { className: 'oal-agg-cap' }, capabilityLabel(row.cap, ontology)),
          h('span', { className: 'oal-agg-meta' }, `${row.columns} 列 · 来源 ${row.objects.length} 个对象`)))))

      const exclusionBlock = h(Section, { title: `已声明排除（${model.exclusions.length}）`, extra: h('span', { className: 'oal-hint' }, '域模型主动声明不建，与「缺口」不是一回事') },
        h('ul', { className: 'oal-rules' }, model.exclusions.map((row) => h('li', { key: row.id },
          h('div', null, row.text),
          h('div', { className: 'oal-evidence-meta' }, row.anchor)))))

      const permBlock = h(Section, { title: `权限清单（${model.permissions.length}）`, extra: h('span', { className: 'oal-hint' }, '由 M2 requiredPermissions 机械派生，与 M5 同源') },
        h('div', { className: 'oal-chip-list' }, model.permissions.slice(0, 60).map((row) => h('code', { className: 'oal-chip', key: row.permission }, row.permission))))

      return h('div', { className: 'oal-view' },
        h('div', { className: 'oal-view-head' },
          h('h2', null, '业务本体'),
          h('p', { className: 'oal-note' }, '这是网关业务域的本体模型：对象、行为、规则、事件、场景、报表，以及每条事实指向的源码锚点。上面「全局」是运行分层，两者是正交的两根轴。')),
        health,
        capabilityBlock,
        conformanceBlock,
        h('div', { className: 'oal-two-col' }, aggregatesBlock, rulesBlock),
        behaviorsBlock,
        scenariosBlock,
        h('div', { className: 'oal-two-col' }, reportsBlock, permBlock),
        exclusionBlock)
    }

    function ArchitectView({ data, onSelect, setRole }) {
      const plugins = data.plugins
      const componentRows = (data.components ?? [])
        .filter((component) => component.issueNumbers.length || component.prNumbers.length || component.container || (component.capabilities ?? []).length)
        .map((component) => h('button', {
          key: component.id,
          className: 'oal-comp-row',
          onClick: () => onSelect({ kind: 'component', id: component.id }),
        },
          h('span', { className: 'oal-comp-name' }, component.name),
          h('span', { className: 'oal-comp-layer' }, component.layer),
          h('span', { className: 'oal-comp-count' }, `${component.issueNumbers.length} Issue / ${component.prNumbers.length} PR`),
          h('span', { className: 'oal-comp-caps' }, (component.capabilities ?? []).length
            ? (component.capabilityFiles ? `${component.capabilityFiles} 个锚定文件 · ` : '') + (component.capabilities ?? []).map((id) => capabilityLabel(id, data.ontology)).join('、')
            : '无本体锚点'),
          h(StatusBadge, {
            status: component.state?.source?.status === 'verified' ? 'fresh' : 'unknown',
            label: component.state?.source?.status === 'verified' ? '源码已读' : '源码未知',
            withIcon: false,
          })))

      const componentsBlock = h(Section, {
        title: '组件与运行表面',
        extra: data.ontology ? h('button', { className: 'oal-btn', onClick: () => setRole('ontology') }, '打开业务本体') : null,
      },
        h('div', { className: 'oal-comp-table' }, componentRows),
        data.ontology
          ? h('p', { className: 'oal-note' }, '组件 → 能力域是证据锚点推断：只有被本体锚定的文件才计入，没有锚点的组件保持空白，不猜归属。')
          : h('p', { className: 'oal-note' }, '业务本体未接入，因此这里只有技术组件，没有业务能力域归属。'))

      const baseBlock = h(Section, { title: '共享底座与边界' },
        h('p', { className: 'oal-note' }, 'profile 选中的 bundle 是共享底座；feature 依赖应留在各自层。以下来自只读清单，不评价是否合理。'),
        h('div', { className: 'oal-chip-list' }, (plugins?.bundles ?? []).map((name) => h('span', { className: 'oal-chip', key: name }, name))),
        h('p', { className: 'oal-note' }, `已安装依赖 ${plugins?.rows?.length ?? 0} 个；实时 client 模块 ${plugins?.liveClientIds?.length ? `${plugins.liveClientIds.length} 个` : '接口未返回（不代表未加载）'}。`))

      return h('div', { className: 'oal-view' },
        h('div', { className: 'oal-two-col' }, componentsBlock, baseBlock),
        h(Section, { title: '架构相关开放问题' },
          (data.issues ?? []).filter((issue) => issue.role === 'architect').map((issue) => h(IssueMini, { key: issue.number, issue, onSelect }))),
        h(Section, { title: '未接入的数据面' }, h(GapsView, { gaps: data.gaps, onSelect })),
        h(Section, { title: '结构判读：跨层连线' },
          h('p', { className: 'oal-note' }, `共 ${analyzeFaults(data).summary.cross} 条跨 ≥2 层的连线；跨层是 edges + 层归属的推断，不是评分。`),
          h(FaultList, { faults: analyzeFaults(data) })))
    }

    function DeveloperView({ data, onSelect, setRole }) {
      const open = (data.issues ?? []).filter((issue) => issue.state === 'open' && issue.role === 'developer')
      const focus = (data.issues ?? []).find((issue) => issue.number === data.focusIssue)
      const repo = data.nodes?.find((node) => node.id === 'ops.repo')
      return h('div', { className: 'oal-view' },
        h('div', { className: 'oal-card oal-repo-card' },
          h('div', { className: 'oal-repo-title' }, '源码状态（只读 Git）'),
          h('div', { className: 'oal-repo-grid' },
            h('div', null, h('span', { className: 'oal-k' }, '分支'), h('strong', null, repo?.summary ?? '不可读')),
            h('div', null, h('span', { className: 'oal-k' }, '采集'), h('span', null, timeText(repo?.evidence?.[0]?.at))),
            h('div', null, h('span', { className: 'oal-k' }, '说明'), h('span', null, '未提交内容保留，不 fetch、不写'))),
          h('p', { className: 'oal-note' }, '源码、已合并、已构建、已部署、运行是五个状态；本视图不把 Git HEAD 当成已部署。工作区仓库（/workspace 检出）与原生服务源码（/opt/dsh）是两回事，后者无只读证据，一律显示未知。')),
        h('div', { className: 'oal-two-col' },
          h(Section, { title: '开发相关开放问题' },
            open.length ? open.map((issue) => h(IssueMini, { key: issue.number, issue, onSelect })) : h(Empty, { text: '没有映射到开发者角色的开放 Issue。' })),
          h(Section, { title: '当前焦点', extra: focus ? `#${focus.number}` : null },
            focus ? h('div', null,
              h('p', { className: 'oal-note' }, focus.title),
              h('button', { className: 'oal-btn oal-btn-primary', onClick: () => setRole('triage') }, '查看问题链与证据')) : h(Empty, { text: '无焦点问题。' }))),
        focus ? h(Section, { title: '问题链（源码 → 已合并 → 未复核候选）' }, h(IssueChain, { data, issue: focus, onSelect })) : null)
    }

    function OpsView({ data, onSelect }) {
      const controller = data.controller
      const failures = Object.entries(controller?.byService ?? {}).flatMap(([service, row]) => (row.failures ?? []).map((failure) => ({ service, failure }))).slice(0, 8)
      return h('div', { className: 'oal-view' },
        h('div', { className: 'oal-banner oal-banner-warn' },
          h('strong', null, '先看时间，再看通过'),
          h('span', null, `巡检快照 ${timeText(data.inventory?.collectedAt)}；控制器 ${timeText(controller?.at)}。固定接口只读，本插件不触发采集、不改容器。`)),
        h('div', { className: 'oal-two-col' },
          h(Section, { title: '数据源与新鲜度' }, h(SourcesTable, { sources: data.sources ?? [], onSelect })),
          h('div', null,
            h(Section, { title: '控制层检查' },
              controller
                ? h('div', { className: 'oal-kv' },
                    h('div', null, h('span', { className: 'oal-k' }, '检查总数'), h('strong', null, Object.values(controller.counts ?? {}).reduce((a, b) => a + b, 0))),
                    h('div', null, h('span', { className: 'oal-k' }, '失败'), h(Badge, { tone: controller.counts?.fail ? 'bad' : 'ok' }, controller.counts?.fail ?? 0)),
                    h('div', null, h('span', { className: 'oal-k' }, '不可用'), h(Badge, { tone: controller.counts?.unavailable ? 'bad' : 'ok' }, controller.counts?.unavailable ?? 0)),
                    h('div', null, h('span', { className: 'oal-k' }, '已知缺口'), h(Badge, { tone: controller.counts?.['known-gap'] ? 'warn' : 'ok' }, controller.counts?.['known-gap'] ?? 0)))
                : h(Empty, { text: '控制器不可读。' }),
              failures.length ? h('div', { className: 'oal-failures' },
                h('div', { className: 'oal-subhead' }, '失败 / 未知项（不代表宿主总状态）'),
                failures.map(({ service, failure }) => h('div', { key: `${service}-${failure}`, className: 'oal-failure' }, `${service} · ${failure}`))) : null),
            h(Section, { title: '预算与流程' },
              h('div', { className: 'oal-kv' },
                h('div', null, h('span', { className: 'oal-k' }, '并行槽'), h('strong', null, data.budget?.slots ?? '不可读')),
                h('div', null, h('span', { className: 'oal-k' }, '租约到期'), h('span', null, timeText(data.budget?.expiresAt))),
                h('div', null, h('span', { className: 'oal-k' }, '剩余'), h(Badge, { tone: (data.budget?.remainingMs ?? 0) > 0 ? 'ok' : 'warn' }, pct(data.budget?.remainingMs)))),
              h(Empty, { text: '预算只读；预算变化、扩权、删除等不在本插件执行范围。' })))),
        h(Section, { title: '运维流程（整理自文档）' }, h(FlowView, { flow: data.flow })),
        h(Section, { title: '权限边界（只读）' }, h(PermissionSections, { permissions: data.permissions, compact: true })))
    }

    function TriageView({ data, onSelect }) {
      const focus = (data.issues ?? []).find((issue) => issue.number === data.focusIssue) ?? (data.issues ?? []).find((issue) => issue.state === 'open')
      return h('div', { className: 'oal-view' },
        h(IssueChain, { data, issue: focus, onSelect }),
        h('div', { className: 'oal-two-col' },
          h(Section, { title: '原始证据与来源' }, h(SourcesTable, { sources: data.sources ?? [], onSelect })),
          h(Section, { title: '明确未接入' }, h(GapsView, { gaps: data.gaps, onSelect }))))
    }

    function SupervisorView({ data, onOpenPermissions }) {
      const s = data.summary ?? {}
      const decisions = [
        { title: `合并 / 关闭 #${s.focusIssue ?? '—'} 相关候选`, detail: 'PR 合并、Issue 收口属于人的决定；PR 自述和标签不构成合并证明。', tag: '待用户决定' },
        { title: '触发可信侧新鲜巡检', detail: 'DEV 内只能 read；需要可信管理入口 publish 新快照，本插件不触发。', tag: '建议' },
        { title: '补构建 ↔ 提交映射', detail: '没有镜像标签/产物摘要接口，无法证明“已部署”包含当前源码。', tag: '建议' },
        { title: '预算 / 扩权 / 删除 / 外网暴露', detail: '按现有授权交人决定；本插件只读，不执行。', tag: '待用户决定' },
      ]
      const suggestions = [
        { title: '先看快照年龄，再看结论', detail: `当前巡检快照 ${data.inventory?.status === 'expired' ? '严重过期' : '可用'}；过期时不宣称健康。` },
        { title: '用两个快照对比代替回忆', detail: '每次采集会按 10 分钟节流保存到本地状态目录，不提交 Git；历史不完整会明确标注。' },
        { title: '把推断和已验证分开读', detail: 'Issue→组件是按 PR 变更文件推断；Issue→PR 按正文引用；Git/控制层/巡检是已验证来源。' },
      ]
      const redlines = ['删除业务数据或账号', '添加账号 / 扩大授权', '共享底座变更', '其他账号会话或数据', '外网暴露', '预算变化']
      return h('div', { className: 'oal-view' },
        h('div', { className: 'oal-supervisor-grid' },
          h(Section, { title: '待决策 / 建议（区分）' },
            h('div', { className: 'oal-decisions' },
              decisions.map((item) => h('div', { className: 'oal-decision', key: item.title },
                h('div', { className: 'oal-decision-head' },
                  h(Badge, { tone: item.tag === '建议' ? 'warn' : 'bad', dashed: item.tag === '建议' }, item.tag),
                  h('strong', null, item.title)),
                h('div', { className: 'oal-decision-detail' }, item.detail))))),
          h(Section, { title: '建议（不作为决策）' },
            h('div', { className: 'oal-decisions' },
              suggestions.map((item) => h('div', { className: 'oal-decision', key: item.title },
                h('div', { className: 'oal-decision-head' }, h(Badge, { tone: 'muted', dashed: true }, '建议'), h('strong', null, item.title)),
                h('div', { className: 'oal-decision-detail' }, item.detail)))))),
        h(Section, { title: '授权红线（本插件不执行，按 OPS-ACCOUNT.md 交人决定）' },
          h('div', { className: 'oal-redlines' },
            redlines.map((text) => h('span', { className: 'oal-redline', key: text }, h(Badge, { tone: 'bad', dashed: true }, '待用户决定'), text)))),
        h('div', { className: 'oal-two-col' },
          h(Section, { title: '权限边界', extra: h('button', { className: 'oal-btn', onClick: onOpenPermissions }, '展开') },
            h(PermissionSections, { permissions: data.permissions, compact: true })),
          h(Section, { title: '风险与恢复' },
            h('ul', { className: 'oal-risk' },
              h('li', null, '本插件只读：不部署、不回滚、不删号、不改配置、不读其他账号会话。'),
              h('li', null, '卸载/停用：plugin_manager 移除 bundle 后，Host 路由与侧栏入口一起消失；本地快照保留在 state 目录，可手动删除。'),
              h('li', null, '快照只存公开仓库元数据、容器名、时间与配置计数；不存 token/cookie/环境变量。'),
              h('li', null, '失败时展示“不可用/未接入”，不展示演示数据冒充实时数据。')))))
    }

    function PermissionsDrawer({ data }) {
      return h(PermissionSections, { permissions: data.permissions })
    }

    /** The envelope carries ids and counts; one node's prose is fetched here.
     *  A failed fetch keeps the local row visible and states the failure, so a
     *  reader never mistakes "not loaded" for "does not exist". */
    function OntologyDrawerBody({ id, data, onSelect }) {
      const [detail, setDetail] = useState(null)
      const [error, setError] = useState('')
      const [loading, setLoading] = useState(false)
      const model = useMemo(() => buildOntologyModel(data), [data])

      useEffect(() => {
        if (!id || id === 'conformance') return undefined
        let cancelled = false
        setLoading(true)
        setError('')
        fetchJson(`${API}/ontology?id=${encodeURIComponent(id)}`)
          .then((body) => { if (!cancelled) setDetail(body.detail) })
          .catch((cause) => { if (!cancelled) setError(String(cause?.message ?? cause)) })
          .finally(() => { if (!cancelled) setLoading(false) })
        return () => { cancelled = true }
      }, [id])

      if (id === 'conformance') {
        return h('div', null,
          h('div', { className: 'oal-drawer-status' }, h(Badge, { tone: 'muted' }, '只读校验'), h('span', { className: 'oal-hint' }, '数据缺失一律记为未知')),
          model.conformanceRows.map((row) => h(ConformanceRow, { key: row.id, row, onSelect })),
          h('div', { className: 'oal-error-box' }, '通过只代表这一项检查跑通并通过；不通过不等于系统坏了，只代表模型与源码/投影对不上。'))
      }

      const aggregate = model.aggregates.find((row) => row.id === id)
      const behavior = model.behaviors.find((row) => row.id === id)
      const rule = model.rules.find((row) => row.id === id)
      const event = model.events.find((row) => row.id === id)
      const scenario = model.scenarios.find((row) => row.id === id)
      const report = model.reports.find((row) => row.id === id)
      const association = model.associations.find((row) => row.id === id)
      const local = aggregate ?? behavior ?? rule ?? event ?? scenario ?? report ?? association
      const kind = aggregate ? 'aggregate' : behavior ? 'behavior' : rule ? 'rule' : event ? 'event' : scenario ? 'scenario' : report ? 'report' : association ? 'association' : null

      const rows = []
      const push = (label, value) => { if (value !== undefined && value !== null && value !== '') rows.push(h('div', { key: rows.length }, h('span', { className: 'oal-k' }, label), h('span', null, value))) }

      if (kind === 'aggregate') {
        push('对象 ID', h('code', null, local.id))
        push('能力域', capabilityLabel(local.cap, model.ontology))
        push('别名', detail?.alias)
        push('生命周期', (detail?.lifecycle ?? []).join(' → '))
        push('属性 / 实体 / 值对象', `${local.attributes} / ${local.entities} / ${local.valueObjects}`)
        push('出向关联', local.outgoing.length ? local.outgoing.map((row) => `${row.type}:${row.to}`).join('、') : '—')
        push('入向关联', local.incoming.length ? local.incoming.map((row) => `${row.type}:${row.from}`).join('、') : '—')
      } else if (kind === 'behavior') {
        push('行为 ID', h('code', null, local.id))
        push('类型', local.type === 'QUERY' ? '查询（QUERY）' : '命令（COMMAND）')
        push('能力域', capabilityLabel(local.cap, model.ontology))
        push('作用对象', local.ownerName)
        push('应用规则', local.rules.length ? local.rules.join('、') : '—')
        push('产生事件', local.produces.length ? local.produces.join('、') : '—')
        push('订阅事件', local.consumes.length ? local.consumes.join('、') : '—')
        push('所需权限', local.permissions.length ? local.permissions.join('、') : '—')
      } else if (kind === 'rule') {
        push('规则 ID', h('code', null, local.id))
        push('类型', local.type)
        push('能力域', capabilityLabel(local.cap, model.ontology))
        push('被复用', `${local.n} 个行为`)
        push('表达式', detail?.expression ? h('pre', { className: 'oal-json oal-json-text' }, detail.expression) : (loading ? '读取中…' : '—'))
      } else if (kind === 'event') {
        push('事件 ID', h('code', null, local.id))
        push('事件名', local.name)
        push('能力域', capabilityLabel(local.cap, model.ontology))
        push('产生行为', local.producerName)
        push('订阅者', local.subscribers.length ? local.subscribers.join('、') : '—')
        push('投递语义', local.ordering)
      } else if (kind === 'scenario') {
        push('场景 ID', h('code', null, local.id))
        push('能力域', capabilityLabel(local.cap, model.ontology))
        push('起点对象', local.source)
        push('结果对象', (local.targets ?? []).join('、') || '—')
        push('步数', `${local.steps.length}（正向 ${local.chain.forward.length} / 失败 ${local.chain.failures.length}）`)
      } else if (kind === 'report') {
        push('报表 ID', h('code', null, local.id))
        push('能力域', capabilityLabel(local.cap, model.ontology))
        push('绑定行为', local.behavior)
        push('来源对象', (local.objects ?? []).join('、') || '—')
        push('结果列', detail?.resultColumns ? detail.resultColumns.join('、') : `${local.columns} 列（按需读取）`)
      } else if (kind === 'association') {
        push('关联 ID', h('code', null, local.id))
        push('方向', `${local.from} → ${local.to}`)
        push('类型', local.type)
        push('角色', `${detail?.sourceRole ?? '—'} → ${detail?.targetRole ?? '—'}`)
      }

      const evidenceText = detail?._evidence ?? null
      const capText = detail?._cap ?? null

      return h('div', null,
        h('div', { className: 'oal-drawer-status' },
          h(Badge, { tone: 'muted' }, kind ? ONTOLOGY_KIND_LABEL[kind] : '本体节点'),
          h('span', { className: 'oal-hint' }, '声明模型 · 不是运行状态')),
        loading ? h('div', { className: 'oal-progress' }, '按需读取节点详情…') : null,
        error ? h('div', { className: 'oal-error-box' }, `详情读取失败：${error}；下方仍为模型摘要。`) : null,
        rows.length ? h('div', { className: 'oal-kv' }, rows) : h('div', { className: 'oal-note' }, '这一项在模型里没有可渲染的字段。'),
        capText ? h('div', { className: 'oal-subhead' }, '能力域归属') : null,
        capText ? h('div', { className: 'oal-note' }, `${capText} · ${capabilityLabel(capText, model.ontology)}`) : null,
        evidenceText ? h('div', { className: 'oal-subhead' }, '源码证据锚点') : null,
        evidenceText ? h('pre', { className: 'oal-json oal-json-text' }, evidenceText) : null,
        h('div', { className: 'oal-error-box' }, '这是从源码逆向出来的业务模型：它描述设计意图与证据位置，不代表当前部署在运行什么。'))
    }

    function Drawer({ selection, data, onClose, onSelect, onEnrich, hypotheses }) {
      const ref = useRef(null)
      useEffect(() => {
        const onKey = (event) => { if (event.key === 'Escape') onClose() }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [onClose])
      useEffect(() => { ref.current?.focus() }, [selection])
      useEffect(() => {
        if (selection?.kind !== 'pr' || !onEnrich) return
        const pr = (data.prs ?? []).find((item) => item.number === selection.id)
        if (pr && shouldFetchPrDetail(pr)) onEnrich(pr.number)
      }, [selection, data, onEnrich])
      if (!selection) return null
      let title = ''
      let body = null
      if (selection.kind === 'node') {
        const node = (data.nodes ?? []).find((item) => item.id === selection.id)
          ?? Object.values(GHOST_NODES).find((item) => item.id === selection.id)
        if (!node) return null
        if (node.ghost) {
          title = node.label
          body = h('div', null,
            h('div', { className: 'oal-drawer-status' }, h(StatusBadge, { status: 'unknown' }), h('span', { className: 'oal-hint' }, '展示性槽位，不是采集节点')),
            h('p', { className: 'oal-drawer-summary' }, node.summary),
            h('div', { className: 'oal-error-box' }, '这一项没有只读证据；界面保留位置是为了不让未知消失，而不是推测一个状态。'))
        } else {
          title = node.label
          body = h('div', null,
            h('div', { className: 'oal-drawer-status' }, h(StatusBadge, { status: node.status, label: nodeDisplay(node).text }), h('span', { className: 'oal-hint' }, node.meta ?? '')),
            h('p', { className: 'oal-drawer-summary' }, node.summary),
            h('div', { className: 'oal-subhead' }, '证据'),
            h('div', { className: 'oal-evidence' },
              (node.evidence ?? []).map((item, index) => h('div', { className: 'oal-evidence-row', key: index },
                h(EvidenceBadge, { kind: item.kind }),
                h('div', null,
                  h('div', null, item.text),
                  h('div', { className: 'oal-evidence-meta' }, `${item.source ?? 'unknown'} · ${timeText(item.at)}`))))),
            h('div', { className: 'oal-subhead' }, '节点原始字段'),
            h('pre', { className: 'oal-json' }, JSON.stringify(node, null, 2)))
        }
      } else if (selection.kind === 'issue') {
        const issue = (data.issues ?? []).find((item) => item.number === selection.id)
        if (!issue) return null
        title = `#${issue.number} ${issue.title}`
        body = h('div', null,
          h('div', { className: 'oal-drawer-status' }, h(StatusBadge, { status: issue.state === 'open' ? 'partial' : 'fresh', label: issue.state.toUpperCase(), withIcon: false }), h('a', { className: 'oal-link', href: issue.url, target: '_blank', rel: 'noreferrer' }, 'GitHub ', h(IconExternal))),
          h('div', { className: 'oal-subhead' }, 'Issue 正文（截断，原文为准）'),
          h('pre', { className: 'oal-json oal-json-text' }, issue.body || '（空）'),
          h('div', { className: 'oal-subhead' }, '关联 PR'),
          h('div', { className: 'oal-pr-list' }, (issue.linkedPrs ?? []).map((number) => {
            const pr = prFor(data, number)
            return pr ? h('button', { className: 'oal-pr', key: number, onClick: () => onSelect({ kind: 'pr', id: number }) },
              h('span', { className: `oal-state-pill oal-pr-${pr.state}` }, pr.state.toUpperCase()),
              h('span', { className: 'oal-pr-title' }, `#${pr.number} ${pr.title}`)) : h('div', { key: number, className: 'oal-note' }, `PR #${number} 详情未读取`)
          })))
      } else if (selection.kind === 'pr') {
        const pr = prFor(data, selection.id)
        if (!pr) return null
        title = `PR #${pr.number} ${pr.title}`
        body = h('div', null,
          h('div', { className: 'oal-drawer-status' },
            h(StatusBadge, { status: pr.state === 'merged' ? 'fresh' : 'partial', label: pr.state.toUpperCase(), withIcon: false }),
            pr.isDraft ? h(Badge, { tone: 'muted' }, 'DRAFT') : null,
            h('a', { className: 'oal-link', href: pr.url, target: '_blank', rel: 'noreferrer' }, 'GitHub ', h(IconExternal))),
          h('div', { className: 'oal-kv' },
            h('div', null, h('span', { className: 'oal-k' }, 'HEAD'), h('code', null, pr.headRefOid || '—')),
            h('div', null, h('span', { className: 'oal-k' }, '合并提交'), h('code', null, pr.mergeCommit || '—')),
            h('div', null, h('span', { className: 'oal-k' }, '合并时间'), h('span', null, timeText(pr.mergedAt))),
            h('div', null, h('span', { className: 'oal-k' }, '分支'), h('span', null, `${pr.headRefName} → ${pr.baseRefName}`))),
          pr.detailStatus === 'not-fetched' ? h('div', { className: 'oal-progress' }, '按需读取文件清单中…（只读 gh pr view，不影响其他数据）') : pr.detailStatus === 'unavailable' ? h('div', { className: 'oal-error-box' }, `文件清单读取失败：${pr.detailError ?? '未知'}；组件与文件数按未知处理。`) : null,
          h('div', { className: 'oal-subhead' }, 'PR 自述验证（未独立复核）'),
          pr.testClaims?.length ? h('ul', { className: 'oal-claims' }, pr.testClaims.map((claim, index) => h('li', { key: index }, claim))) : h(Empty, { text: 'PR 正文没有提取到验证声明。' }),
          pr.detailStatus === 'ok' ? h('div', null,
            h('div', { className: 'oal-subhead' }, `变更文件（${pr.files?.length ?? 0}）`),
            h('ul', { className: 'oal-files' }, (pr.files ?? []).slice(0, 24).map((path) => h('li', { key: path }, path))),
            h('div', { className: 'oal-subhead' }, '推断的组件'),
            h('div', { className: 'oal-chip-list' }, (pr.components ?? []).map((id) => h('span', { className: 'oal-chip', key: id }, id)))) : null,
          h('div', { className: 'oal-subhead' }, '原始字段'),
          h('pre', { className: 'oal-json' }, JSON.stringify(pr, null, 2)))
      } else if (selection.kind === 'component') {
        const component = (data.components ?? []).find((item) => item.id === selection.id)
        if (!component) return null
        title = component.name
        body = h('div', null,
          h('div', { className: 'oal-drawer-status' }, h(Badge, { tone: 'muted' }, component.layer), component.container ? h('code', null, component.container) : h('span', { className: 'oal-hint' }, '无直接容器')),
          h(StateGrid, { component }),
          h('div', { className: 'oal-subhead' }, '相关 Issue / PR'),
          h('div', { className: 'oal-note' }, `Issue ${component.issueNumbers.join(', ') || '—'} · PR ${component.prNumbers.join(', ') || '—'}`),
          h('div', { className: 'oal-subhead' }, '状态原始字段'),
          h('pre', { className: 'oal-json' }, JSON.stringify(component, null, 2)))
      } else if (selection.kind === 'source') {
        const source = (data.sources ?? []).find((item) => item.id === selection.id)
        if (!source) return null
        title = source.label
        body = h('div', null,
          h('div', { className: 'oal-drawer-status' }, h(StatusBadge, { status: source.status }), h('span', { className: 'oal-hint' }, source.summary)),
          h('div', { className: 'oal-kv' },
            h('div', null, h('span', { className: 'oal-k' }, '来源'), h('code', null, source.origin || '—')),
            h('div', null, h('span', { className: 'oal-k' }, '范围'), h('span', null, source.scope || '—')),
            h('div', null, h('span', { className: 'oal-k' }, '采集'), h('span', null, timeText(source.collectedAt))),
            h('div', null, h('span', { className: 'oal-k' }, '年龄'), h('span', null, source.ageMs == null ? '—' : ageText(source.ageMs)))),
          source.error ? h('div', { className: 'oal-error-box' }, source.error) : null,
          h('div', { className: 'oal-subhead' }, '原始字段'),
          h('pre', { className: 'oal-json' }, JSON.stringify(source, null, 2)))
      } else if (selection.kind === 'permission') {
        title = '权限边界'
        body = h(PermissionsDrawer, { data })
      } else if (selection.kind === 'ontology') {
        title = selection.id === 'conformance' ? '本体一致性校验' : `本体 · ${selection.id}`
        body = h(OntologyDrawerBody, { id: selection.id, data, onSelect })
      } else if (selection.kind === 'edge') {
        const edge = (data.edges ?? []).find((item) => item.from === selection.from && item.to === selection.to)
        if (!edge) return null
        const edgeById = new Map((data.nodes ?? []).map((node) => [node.id, node]))
        const from = edgeById.get(edge.from)
        const to = edgeById.get(edge.to)
        const layerIndex = (id) => {
          const index = (data.layers ?? []).findIndex((layer) => (layer.nodes ?? []).some((node) => node.id === id))
          return index < 0 ? null : index
        }
        const fromIndex = layerIndex(edge.from)
        const toIndex = layerIndex(edge.to)
        const delta = fromIndex == null || toIndex == null ? null : Math.abs(fromIndex - toIndex)
        title = `连接 · ${from?.label ?? edge.from} → ${to?.label ?? edge.to}`
        body = h('div', null,
          h('div', { className: 'oal-drawer-status' },
            h(EvidenceBadge, { kind: edge.kind ?? 'verified' }),
            h('span', { className: 'oal-hint' }, EDGE_KIND_TEXT[edge.kind] ?? edge.kind)),
          h('div', { className: 'oal-kv' },
            h('div', null, h('span', { className: 'oal-k' }, '从'), h('button', { className: 'oal-link oal-link-button', onClick: () => onSelect({ kind: 'node', id: edge.from }) }, from?.label ?? edge.from)),
            h('div', null, h('span', { className: 'oal-k' }, '到'), h('button', { className: 'oal-link oal-link-button', onClick: () => onSelect({ kind: 'node', id: edge.to }) }, to?.label ?? edge.to)),
            h('div', null, h('span', { className: 'oal-k' }, '层差'), h('span', null, delta == null ? '未知' : `${delta} 层`)),
            h('div', null, h('span', { className: 'oal-k' }, '说明'), h('span', null, edge.label || '（无说明）'))),
          h('p', { className: 'oal-note' }, '这条线只来自数据里的 edges；不推断不存在的依赖。'),
          delta != null && delta >= 2
            ? h('div', { className: 'oal-error-box' }, '这条线跨 ≥2 层，属于“断层”候选；跨层不等于错误，请结合证据判断。')
            : null)
      } else if (selection.kind === 'hypothesis') {
        const hypothesis = (hypotheses ?? []).find((item) => item.id === selection.id)
        if (!hypothesis) return null
        const impact = computeImpact(hypothesis, data)
        title = `假设 · ${hypothesis.name || '候选能力'}`
        body = h('div', null,
          h('div', { className: 'oal-drawer-status' }, h(Badge, { tone: 'muted', dashed: true }, '假设 · 非事实'), h('span', { className: 'oal-hint' }, '只推演，不写盘、不安装')),
          h(HypothesisBody, { impact }),
          h('div', { className: 'oal-error-box' }, '假设只存在于本次页面会话；关闭后不会保存，也不改变任何真实系统。'))
      } else if (selection.kind === 'gap') {
        const gap = (data.gaps ?? []).find((item) => item.id === selection.id)
        if (!gap) return null
        title = `缺口 · ${gap.label}`
        body = h('div', null,
          h('div', { className: 'oal-drawer-status' }, h(StatusBadge, { status: gap.status }), h('span', { className: 'oal-hint' }, '明确标注的读不到/未接入')),
          h('p', { className: 'oal-drawer-summary' }, gap.detail),
          h('div', { className: 'oal-error-box' }, '这里不是 0，也不是正常：它是“当前没有可读证据”，修好之前不能据此下结论。'))
      }
      return h('aside', { className: 'oal-drawer', ref, tabIndex: -1, role: 'dialog', 'aria-label': title },
        h('div', { className: 'oal-drawer-head' },
          h('h3', null, title),
          h('button', { className: 'oal-icon-btn', onClick: onClose, 'aria-label': '关闭详情' }, h(IconClose))),
        h('div', { className: 'oal-drawer-body' }, body))
    }

    function SnapshotDialog({ data, onClose }) {
      const { snapshots, error, refresh } = useSnapshots(true)
      const [before, setBefore] = useState('')
      const [after, setAfter] = useState('')
      const [result, setResult] = useState(null)
      const [busy, setBusy] = useState(false)
      const [saveMsg, setSaveMsg] = useState(null)

      useEffect(() => {
        if (!snapshots || snapshots.length === 0) return
        setAfter((prev) => prev || snapshots[0].id)
        setBefore((prev) => prev || (snapshots[1]?.id ?? ''))
      }, [snapshots])

      useEffect(() => {
        const onKey = (event) => { if (event.key === 'Escape') onClose() }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [onClose])

      const save = async () => {
        setBusy(true)
        try {
          const body = await fetchJson(`${API}/snapshots`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
          setSaveMsg(`已保存 ${body.saved?.id ?? ''}`)
          setBefore('')
          setAfter('')
          await refresh()
        } catch (err) {
          setSaveMsg(`保存失败：${err.message}`)
        } finally {
          setBusy(false)
        }
      }

      const compare = async () => {
        if (!before || !after) return
        setBusy(true)
        try {
          const body = await fetchJson(`${API}/compare?a=${encodeURIComponent(before)}&b=${encodeURIComponent(after)}`)
          setResult(body)
        } catch (err) {
          setResult({ ok: false, message: err.message })
        } finally {
          setBusy(false)
        }
      }

      let listContent
      if (!snapshots) {
        listContent = h('div', { className: 'oal-loading' }, '读取本地快照…')
      } else if (snapshots.length === 0) {
        listContent = h(Empty, { text: '本地还没有快照。点击“保存当前快照”建立第一个基线。' })
      } else {
        const list = h('div', { className: 'oal-snap-list' },
          snapshots.map((snapshot) => h('div', { className: 'oal-snap-row', key: snapshot.id },
            h('div', { className: 'oal-snap-id' }, snapshot.id),
            h('div', { className: 'oal-snap-meta' }, `${timeText(snapshot.collectedAt)} · ${(snapshot.size / 1024).toFixed(0)} KB`),
            h('div', { className: 'oal-snap-meta' }, snapshot.completeness?.empty
              ? '来源未记录'
              : `记录 ${snapshot.completeness?.recorded?.length ?? 0} 项；缺失 ${snapshot.completeness?.missing?.length ?? 0} 项`))))

        const selects = h('div', { className: 'oal-snap-selects' },
          h('label', null, '前',
            h('select', { value: before, onChange: (event) => setBefore(event.target.value) },
              h('option', { value: '' }, '选择快照'),
              snapshots.map((snapshot) => h('option', { key: snapshot.id, value: snapshot.id }, snapshot.id)))),
          h('label', null, '后',
            h('select', { value: after, onChange: (event) => setAfter(event.target.value) },
              h('option', { value: '' }, '选择快照'),
              snapshots.map((snapshot) => h('option', { key: snapshot.id, value: snapshot.id }, snapshot.id)))),
          h('button', { className: 'oal-btn oal-btn-primary', onClick: compare, disabled: busy || !before || !after }, '对比'))

        let diffView = null
        if (result?.ok === false) {
          diffView = h('div', { className: 'oal-error-box' }, result.message ?? result.reason ?? '对比失败')
        } else if (result) {
          const diffs = result.diffs ?? []
          diffView = h('div', { className: 'oal-diff' },
            h('div', { className: 'oal-diff-head' }, `前 ${timeText(result.before?.collectedAt)} → 后 ${timeText(result.after?.collectedAt)}；${diffs.length} 处变化`),
            (result.before?.completeness?.missing?.length || result.after?.completeness?.missing?.length)
              ? h('div', { className: 'oal-banner oal-banner-warn' }, `历史不完整：前 ${result.before?.completeness?.missing?.length ?? 0} 项、后 ${result.after?.completeness?.missing?.length ?? 0} 项缺失；缺失字段显示为缺失，不用当前值补齐。`)
              : null,
            h('div', { className: 'oal-diff-list' },
              diffs.slice(0, 80).map((diff, index) => h('div', { className: 'oal-diff-row', key: `${diff.path}-${index}` },
                h('code', null, diff.path),
                h('span', { className: 'oal-diff-kind' }, diff.kind),
                h('span', { className: 'oal-diff-val' }, `${JSON.stringify(diff.before)} → ${JSON.stringify(diff.after)}`)))))
        }

        const comparePane = h('div', { className: 'oal-snap-compare' },
          selects,
          snapshots.length === 1 ? h('div', { className: 'oal-empty' }, '只有一个快照：历史从安装后开始，不能比较“今天”与不存在的过去。') : null,
          diffView)
        listContent = h('div', { className: 'oal-snap-grid' }, list, comparePane)
      }

      return h('div', { className: 'oal-modal-backdrop', onClick: onClose },
        h('div', { className: 'oal-modal', onClick: (event) => event.stopPropagation(), role: 'dialog', 'aria-modal': 'true', 'aria-label': '快照对比' },
          h('div', { className: 'oal-drawer-head' },
            h('div', null,
              h('h3', null, '快照前后对比'),
              h('div', { className: 'oal-hint' }, '历史不完整时明确标注；不用今天的状态补造过去。')),
            h('button', { className: 'oal-icon-btn', onClick: onClose, 'aria-label': '关闭' }, h(IconClose))),
          h('div', { className: 'oal-modal-body' },
            h('div', { className: 'oal-snap-actions' },
              h('button', { className: 'oal-btn', onClick: save, disabled: busy }, '保存当前快照'),
              h('button', { className: 'oal-btn', onClick: refresh, disabled: busy }, '刷新列表'),
              saveMsg ? h('span', { className: 'oal-hint' }, saveMsg) : null),
            error ? h('div', { className: 'oal-error-box' }, error.message) : null,
            snapshots?.length
              ? h('div', { className: 'oal-hint' }, `历史从 ${timeText(snapshots[snapshots.length - 1]?.collectedAt)} 开始；安装前没有快照，不能用今天的状态补造过去。`)
              : null,
            listContent)))
    }

    function LoadError({ error, onRetry, hasData }) {
      const auth = error?.status === 401
      return h('div', { className: 'oal-error-screen' },
        h('div', { className: 'oal-error-card' },
          h('h2', null, auth ? '需要 DSH 登录' : '只读数据暂时不可用'),
          h('p', null, auth
            ? '当前请求被 DSH 鉴权门拒绝（401）。不会用演示数据代替；请从 DSH 打印的地址重新打开页面。'
            : `采集失败：${error?.message ?? '未知错误'}`),
          h('button', { className: 'oal-btn oal-btn-primary', onClick: onRetry }, hasData ? '保留旧数据并重试' : '重试')))
    }

    function ArchLensPage() {
      const { view, busy, load, patch } = useEnvelope()
      const [role, setRole] = useState('global')
      const [selection, setSelection] = useState(null)
      const [hypotheses, setHypotheses] = useState([])
      const [snapshotsOpen, setSnapshotsOpen] = useState(false)
      const data = view.data
      const enrichInFlight = useRef(new Set())
      const enrichPr = useCallback(async (number) => {
        if (!Number.isSafeInteger(number) || enrichInFlight.current.has(number)) return
        enrichInFlight.current.add(number)
        try {
          const body = await fetchJson(`${API}/pr?number=${number}`)
          patch((data) => mergePrDetail(data, body))
        } catch (error) {
          patch((data) => ({
            ...data,
            prs: (data.prs ?? []).map((pr) => (pr.number === number ? { ...pr, detailStatus: 'unavailable', detailError: String(error?.message ?? error) } : pr)),
          }))
        } finally {
          enrichInFlight.current.delete(number)
        }
      }, [patch])
      const openPermissions = useCallback(() => { setSelection(null); setRole('permissions') }, [])
      const onSelect = useCallback((next) => setSelection(next), [])

      const railKeys = useCallback((event) => {
        const buttons = Array.from(event.currentTarget.querySelectorAll('button'))
        if (buttons.length === 0) return
        const target = railKeyTarget(buttons.indexOf(document.activeElement), buttons.length, event.key)
        if (target === null) return
        event.preventDefault()
        buttons[target]?.focus()
      }, [])

      if (!data) {
        return h('div', { className: 'oal-root' },
          h('style', null, STYLES),
          view.phase === 'error'
            ? h(LoadError, { error: view.error, onRetry: () => load(true), hasData: false })
            : h('div', { className: 'oal-loading' }, '正在读取只读数据（巡检、控制器、Git、GitHub、权限、技能）…'))
      }

      return h('div', { className: 'oal-root' },
        h('style', null, STYLES),
        h('div', { className: 'oal-header' },
          h('div', { className: 'oal-brand' },
            h('div', { className: 'oal-brand-mark' }, h(LensIcon, { size: 24 })),
            h('div', null,
              h('div', { className: 'oal-brand-title' }, 'orgdev 架构透镜'),
              h('div', { className: 'oal-brand-sub' }, `DEV · 只读 · 采集 ${timeText(data.collectedAt)}`))),
          h('div', { className: 'oal-header-actions' },
            h('button', { className: 'oal-btn', onClick: () => setSnapshotsOpen(true) }, '快照对比'),
            h('button', { className: 'oal-btn', onClick: openPermissions }, '权限边界'))),
        h(SummaryBar, { data, onRefresh: () => load(true), busy }),
        view.phase === 'refreshing' ? h('div', { className: 'oal-progress' }, '重新采集中，旧数据仍标注采集时间…') : null,
        replayNotice(view.cache) ? h('div', { className: 'oal-banner oal-banner-warn' }, h('strong', null, '秒开：本地快照先行'), h('span', null, replayNotice(view.cache))) : null,
        view.phase === 'error' ? h('div', { className: 'oal-banner oal-banner-bad' }, `刷新失败：${view.error?.message ?? '未知'}；下方仍为 ${timeText(data.collectedAt)} 的采集结果。`) : null,
        h('div', { className: 'oal-body' },
          h('nav', { className: 'oal-rail', 'aria-label': '视角', onKeyDown: railKeys },
            [...(data.roles ?? []), PERMISSIONS_ROLE, HYPOTHESIS_ROLE].map((item) => h('button', {
              key: item.id,
              className: `oal-rail-item${role === item.id ? ' oal-active' : ''}`,
              onClick: () => { setRole(item.id); setSelection(null) },
              'aria-current': role === item.id ? 'page' : undefined,
            }, h('span', { className: 'oal-rail-label' }, item.label), h('span', { className: 'oal-rail-q' }, item.question)))),
          h('main', { className: 'oal-main' },
            role !== 'global' && role !== 'ontology' && role !== 'permissions' && role !== 'hypothesis' ? h(RoleHeader, { data, role, onOpenPermissions: openPermissions }) : null,
            role === 'global' ? h(GlobalView, { data, onSelect, setRole, onOpenPermissions: openPermissions, selection }) : null,
            role === 'ontology' ? h(OntologyView, { data, onSelect }) : null,
            role === 'permissions' ? h(PermissionsView, { data, onSelect }) : null,
            role === 'hypothesis' ? h(HypothesisView, { data, hypotheses, setHypotheses, onSelect, selection }) : null,
            role === 'architect' ? h(ArchitectView, { data, onSelect, setRole }) : null,
            role === 'developer' ? h(DeveloperView, { data, onSelect, setRole, onEnrich: enrichPr }) : null,
            role === 'ops' ? h(OpsView, { data, onSelect }) : null,
            role === 'triage' ? h(TriageView, { data, onSelect, onEnrich: enrichPr }) : null,
            role === 'supervisor' ? h(SupervisorView, { data, onOpenPermissions: openPermissions }) : null,
            h('footer', { className: 'oal-footer' },
              `插件 ${data.plugin?.name} v${data.plugin?.version}${CLIENT_VERSION !== data.plugin?.version ? ` · 候选 client v${CLIENT_VERSION}` : ''} · 只读 · 来源时间为准 · 不把过期/推断写成已验证`))),
        selection ? h(Drawer, { selection, data, onClose: () => setSelection(null), onSelect, onEnrich: enrichPr, hypotheses }) : null,
        snapshotsOpen ? h(SnapshotDialog, { data, onClose: () => setSnapshotsOpen(false) }) : null)
    }

    const STYLES = `
      .oal-root { height:100%; min-height:0; display:flex; flex-direction:column; position:relative; background:var(--dsw-alias-bg-base); color:var(--dsw-alias-label-primary); font-size:13px; line-height:1.5; }
      .oal-root * { box-sizing:border-box; }
      .oal-root button:focus-visible, .oal-root a:focus-visible, .oal-root summary:focus-visible, .oal-root select:focus-visible { outline:2px solid var(--dsw-alias-brand-primary); outline-offset:1px; border-radius:6px; }
      .oal-header { display:flex; align-items:flex-start; justify-content:space-between; gap:16px; padding:20px 24px 12px; border-bottom:1px solid var(--dsw-alias-border-l1); }
      .oal-brand { display:flex; gap:12px; align-items:center; }
      .oal-brand-mark { width:38px; height:38px; border-radius:11px; display:grid; place-items:center; background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-brand-primary); border:1px solid var(--dsw-alias-border-l1); }
      .oal-brand-title { font-size:17px; font-weight:650; letter-spacing:.01em; }
      .oal-brand-sub { color:var(--dsw-alias-label-secondary); font-size:12px; margin-top:2px; }
      .oal-header-actions { display:flex; gap:8px; flex-wrap:wrap; justify-content:flex-end; }
      .oal-btn { appearance:none; border:1px solid var(--dsw-alias-border-l1); background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-primary); border-radius:8px; padding:6px 10px; font-size:12px; cursor:pointer; display:inline-flex; align-items:center; gap:6px; }
      .oal-btn:hover { border-color:var(--dsw-alias-border-l2); }
      .oal-btn[aria-pressed="true"] { border-color:var(--dsw-alias-brand-primary); color:var(--dsw-alias-brand-primary); background:color-mix(in srgb, var(--dsw-alias-brand-primary) 16%, var(--dsw-alias-bg-layer-1)); }
      .oal-btn:active, .oal-chip:active, .oal-hyp-chip:active, .oal-priority:active, .oal-edge-textbutton:active, .oal-comp-row:active { background:color-mix(in srgb, var(--dsw-alias-brand-primary) 18%, var(--dsw-alias-bg-layer-1)); }
      .oal-btn:disabled { opacity:.55; cursor:default; }
      .oal-btn-primary { background:var(--dsw-alias-brand-primary); color:#fff; border-color:transparent; }
      .oal-refresh { margin-left:auto; }
      .oal-summary { display:flex; align-items:center; gap:8px; flex-wrap:wrap; padding:10px 24px; border-bottom:1px solid var(--dsw-alias-border-l1); background:var(--dsw-alias-bg-layer-1); }
      .oal-summary-item { display:flex; align-items:center; gap:6px; padding:3px 0; margin-right:10px; }
      .oal-summary-label { color:var(--dsw-alias-label-secondary); font-size:11px; }
      .oal-badge { display:inline-flex; align-items:center; gap:4px; border-radius:999px; padding:2px 8px; font-size:11px; white-space:nowrap; border:1px solid transparent; }
      .oal-dashed { border-style:dashed; background:transparent !important; }
      .oal-tone-ok { color:var(--dsw-alias-state-success-primary); background:color-mix(in srgb, var(--dsw-alias-state-success-primary) 12%, transparent); border-color:color-mix(in srgb, var(--dsw-alias-state-success-primary) 25%, transparent); }
      .oal-tone-warn { color:var(--dsw-alias-state-warn-primary); background:color-mix(in srgb, var(--dsw-alias-state-warn-primary) 13%, transparent); border-color:color-mix(in srgb, var(--dsw-alias-state-warn-primary) 28%, transparent); }
      .oal-tone-bad { color:var(--dsw-alias-state-error-primary); background:color-mix(in srgb, var(--dsw-alias-state-error-primary) 12%, transparent); border-color:color-mix(in srgb, var(--dsw-alias-state-error-primary) 26%, transparent); }
      .oal-tone-muted { color:var(--dsw-alias-label-secondary); background:var(--dsw-alias-bg-layer-2); border-color:var(--dsw-alias-border-l1); }
      .oal-statebadge { display:inline-flex; align-items:center; gap:4px; border-radius:999px; padding:2px 8px; font-size:11px; white-space:nowrap; border:1px solid transparent; }
      .oal-body { flex:1; min-height:0; display:grid; grid-template-columns:200px minmax(0,1fr); }
      .oal-rail { border-right:1px solid var(--dsw-alias-border-l1); padding:14px 10px; display:flex; flex-direction:column; gap:4px; overflow:auto; }
      .oal-rail-item { text-align:left; border:1px solid transparent; background:transparent; color:var(--dsw-alias-label-primary); border-radius:9px; padding:9px 10px; cursor:pointer; }
      .oal-rail-item:hover { background:var(--dsw-alias-bg-layer-2); }
      .oal-rail-item.oal-active { background:color-mix(in srgb, var(--dsw-alias-brand-primary) 14%, var(--dsw-alias-bg-layer-1)); border-color:color-mix(in srgb, var(--dsw-alias-brand-primary) 34%, var(--dsw-alias-border-l1)); color:var(--dsw-alias-brand-primary); font-weight:650; box-shadow:inset 3px 0 0 var(--dsw-alias-brand-primary); }
      .oal-rail-item:focus-visible, .oal-rail-item.oal-active:focus-visible { background:color-mix(in srgb, var(--dsw-alias-brand-primary) 18%, var(--dsw-alias-bg-layer-1)); }
      .oal-rail-label { display:block; font-weight:600; font-size:13px; }
      .oal-rail-q { display:block; color:var(--dsw-alias-label-secondary); font-size:11px; margin-top:3px; line-height:1.35; }
      .oal-main { overflow:auto; padding:18px 24px 48px; min-width:0; }
      .oal-view { display:flex; flex-direction:column; gap:16px; max-width:1180px; }
      .oal-banner { display:flex; flex-direction:column; gap:3px; border-radius:10px; padding:10px 12px; border:1px solid var(--dsw-alias-border-l1); background:var(--dsw-alias-bg-layer-1); }
      .oal-banner strong { font-size:13px; }
      .oal-banner span { color:var(--dsw-alias-label-secondary); font-size:12px; }
      .oal-banner-warn { border-color:color-mix(in srgb, var(--dsw-alias-state-warn-primary) 35%, transparent); background:color-mix(in srgb, var(--dsw-alias-state-warn-primary) 8%, var(--dsw-alias-bg-layer-1)); }
      .oal-banner-bad { border-color:color-mix(in srgb, var(--dsw-alias-state-error-primary) 35%, transparent); background:color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, var(--dsw-alias-bg-layer-1)); }
      .oal-card { background:var(--dsw-alias-bg-layer-1); border:1px solid var(--dsw-alias-border-l1); border-radius:12px; }
      .oal-section { display:flex; flex-direction:column; gap:10px; }
      .oal-section-head { display:flex; align-items:baseline; justify-content:space-between; gap:10px; }
      .oal-section h3 { margin:0; font-size:13px; font-weight:650; }
      .oal-section-extra { color:var(--dsw-alias-label-secondary); font-size:11px; }
      .oal-chips { display:flex; gap:10px; flex-wrap:wrap; }
      .oal-chip2 { display:flex; flex-direction:column; gap:3px; border:1px solid var(--dsw-alias-border-l1); border-radius:11px; padding:9px 13px; min-width:200px; background:var(--dsw-alias-bg-layer-1); }
      .oal-chip2-ok { border-color:color-mix(in srgb, var(--dsw-alias-state-success-primary) 30%, transparent); background:color-mix(in srgb, var(--dsw-alias-state-success-primary) 7%, var(--dsw-alias-bg-layer-1)); }
      .oal-chip2-warn { border-color:color-mix(in srgb, var(--dsw-alias-state-warn-primary) 32%, transparent); background:color-mix(in srgb, var(--dsw-alias-state-warn-primary) 8%, var(--dsw-alias-bg-layer-1)); }
      .oal-chip2-muted { background:var(--dsw-alias-bg-layer-2); }
      .oal-chip-title { display:flex; align-items:center; gap:7px; font-weight:650; font-size:12.5px; }
      .oal-chip-sub { color:var(--dsw-alias-label-secondary); font-size:10.5px; }
      .oal-global-grid { display:grid; grid-template-columns:minmax(0,1fr) 300px; gap:20px; align-items:start; }
      .oal-global-main { display:flex; flex-direction:column; gap:14px; min-width:0; }
      .oal-stack { position:relative; display:flex; flex-direction:column; gap:12px; }
      .oal-edge-svg { position:absolute; inset:0; width:100%; height:100%; pointer-events:none; z-index:1; }
      .oal-edge-line { fill:none; stroke-width:1.8; stroke-linecap:round; pointer-events:stroke; }
      .oal-arrow-verified { fill:var(--dsw-alias-brand-primary); }
      .oal-arrow-inferred { fill:var(--dsw-alias-state-warn-primary); }
      .oal-arrow-stale { fill:var(--dsw-alias-state-idle-primary); }
      .oal-edge-line-verified { stroke:var(--dsw-alias-brand-primary); }
      .oal-edge-line-inferred { stroke:var(--dsw-alias-state-warn-primary); stroke-dasharray:5 4; }
      .oal-edge-line-stale { stroke:var(--dsw-alias-state-idle-primary); stroke-dasharray:2 4; }
      .oal-band { position:relative; z-index:2; display:grid; grid-template-columns:170px minmax(0,1fr); gap:14px; border-radius:14px; padding:12px 14px; border:1px solid var(--dsw-alias-border-l1); }
      .oal-band-entry { background:color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, var(--dsw-alias-bg-layer-1)); border-color:color-mix(in srgb, var(--dsw-alias-brand-primary) 20%, var(--dsw-alias-border-l1)); }
      .oal-band-agent { background:color-mix(in srgb, var(--dsw-alias-state-idle-primary) 12%, var(--dsw-alias-bg-layer-1)); border-color:color-mix(in srgb, var(--dsw-alias-state-idle-primary) 26%, var(--dsw-alias-border-l1)); }
      .oal-band-plugin { background:color-mix(in srgb, var(--dsw-alias-state-success-primary) 8%, var(--dsw-alias-bg-layer-1)); border-color:color-mix(in srgb, var(--dsw-alias-state-success-primary) 20%, var(--dsw-alias-border-l1)); }
      .oal-band-ops { background:color-mix(in srgb, var(--dsw-alias-state-warn-primary) 8%, var(--dsw-alias-bg-layer-1)); border-color:color-mix(in srgb, var(--dsw-alias-state-warn-primary) 20%, var(--dsw-alias-border-l1)); }
      .oal-band-infra { background:color-mix(in srgb, var(--dsw-alias-label-secondary) 8%, var(--dsw-alias-bg-layer-1)); }
      .oal-band-head { display:flex; gap:9px; align-items:flex-start; padding-top:2px; }
      .oal-band-icon { width:28px; height:28px; border-radius:8px; display:grid; place-items:center; background:var(--dsw-alias-bg-layer-1); border:1px solid var(--dsw-alias-border-l1); color:var(--dsw-alias-label-primary); flex:none; }
      .oal-band-name { font-weight:650; font-size:13px; }
      .oal-band-desc { color:var(--dsw-alias-label-secondary); font-size:11px; margin-top:2px; line-height:1.4; }
      .oal-band-nodes { display:flex; flex-wrap:wrap; gap:8px; align-content:flex-start; }
      .oal-node { appearance:none; text-align:left; width:216px; max-width:100%; border:1px solid var(--dsw-alias-border-l1); background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-primary); border-radius:10px; padding:9px 10px; cursor:pointer; display:flex; flex-direction:column; gap:4px; box-shadow:0 1px 2px rgba(0,0,0,.06); }
      .oal-node:hover { border-color:var(--dsw-alias-border-l2); transform:translateY(-1px); }
      .oal-node-ghost { border-style:dashed; background:color-mix(in srgb, var(--dsw-alias-bg-layer-2) 70%, transparent); box-shadow:none; }
      .oal-node-top { display:flex; align-items:center; gap:7px; }
      .oal-node-icon { width:22px; height:22px; border-radius:6px; display:grid; place-items:center; background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-secondary); flex:none; }
      .oal-node-label { font-weight:600; font-size:12px; flex:1; min-width:0; }
      .oal-nodestate { display:inline-flex; align-items:center; gap:4px; font-size:10.5px; font-weight:650; border-radius:999px; padding:1px 7px; white-space:nowrap; border:1px solid transparent; }
      .oal-node-summary { color:var(--dsw-alias-label-secondary); font-size:11px; line-height:1.35; }
      .oal-sicon-fresh { color:var(--dsw-alias-state-success-primary); }
      .oal-sicon-inferred { color:var(--dsw-alias-state-warn-primary); }
      .oal-sicon-attention { color:var(--dsw-alias-state-warn-primary); }
      .oal-sicon-risk { color:var(--dsw-alias-state-error-primary); }
      .oal-sicon-stale { color:var(--dsw-alias-state-warn-primary); }
      .oal-sicon-unknown { color:var(--dsw-alias-label-secondary); }
      .oal-edge-details { border:1px dashed var(--dsw-alias-border-l1); border-radius:10px; padding:8px 12px; background:var(--dsw-alias-bg-layer-1); }
      .oal-edge-details summary { cursor:pointer; font-size:11.5px; font-weight:600; color:var(--dsw-alias-label-secondary); }
      .oal-edge-textlist { display:flex; flex-direction:column; gap:6px; margin-top:8px; }
      .oal-edge-textrow { display:flex; align-items:center; gap:8px; font-size:11px; color:var(--dsw-alias-label-primary); }
      .oal-watch { display:flex; flex-direction:column; gap:10px; border:1px solid var(--dsw-alias-border-l1); border-radius:14px; padding:14px; background:var(--dsw-alias-bg-layer-1); }
      .oal-watch-title { font-weight:650; font-size:12px; margin-top:4px; }
      .oal-watch-title:first-child { margin-top:0; }
      .oal-watch-card { display:flex; flex-direction:column; gap:5px; width:100%; text-align:left; border:1px solid var(--dsw-alias-border-l1); border-radius:10px; padding:9px 10px; background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-primary); font:inherit; }
      button.oal-watch-card { cursor:pointer; }
      button.oal-watch-card:hover { border-color:var(--dsw-alias-border-l2); }
      .oal-watch-head { display:flex; align-items:center; gap:7px; flex-wrap:wrap; }
      .oal-watch-head strong { font-size:11.5px; line-height:1.4; }
      .oal-watch-detail { color:var(--dsw-alias-label-secondary); font-size:10.5px; line-height:1.45; }
      .oal-watch-evidence { color:var(--dsw-alias-label-secondary); font-size:10px; }
      .oal-watch-actions { margin-top:2px; }
      .oal-gaps-details { border:1px dashed var(--dsw-alias-border-l1); border-radius:10px; padding:8px 12px; background:var(--dsw-alias-bg-layer-1); }
      .oal-gaps-details summary { cursor:pointer; font-size:12px; font-weight:600; color:var(--dsw-alias-label-secondary); }
      .oal-gaps-details[open] summary { margin-bottom:8px; }
      .oal-gaps { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; }
      .oal-gap { border:1px dashed var(--dsw-alias-border-l1); border-radius:9px; padding:9px 10px; background:var(--dsw-alias-bg-layer-1); }
      .oal-gap-head { display:flex; align-items:center; justify-content:space-between; gap:8px; }
      .oal-gap-head strong { font-size:12px; }
      .oal-gap-detail { color:var(--dsw-alias-label-secondary); font-size:11px; margin-top:5px; line-height:1.45; }
      .oal-issue-mini { display:flex; flex-direction:column; gap:4px; width:100%; text-align:left; border:1px solid var(--dsw-alias-border-l1); background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-primary); border-radius:9px; padding:9px 10px; cursor:pointer; margin-bottom:6px; }
      .oal-issue-mini:hover { border-color:var(--dsw-alias-border-l2); }
      .oal-issue-mini-title { font-size:12px; font-weight:600; }
      .oal-issue-mini-meta { color:var(--dsw-alias-label-secondary); font-size:11px; }
      .oal-state-pill { display:inline-flex; align-items:center; border-radius:4px; padding:1px 5px; font-size:10px; font-weight:650; letter-spacing:.02em; border:1px solid var(--dsw-alias-border-l1); color:var(--dsw-alias-label-secondary); }
      .oal-state-open, .oal-pr-open { color:var(--dsw-alias-state-warn-primary); border-color:color-mix(in srgb, var(--dsw-alias-state-warn-primary) 35%, transparent); }
      .oal-pr-merged { color:var(--dsw-alias-state-success-primary); border-color:color-mix(in srgb, var(--dsw-alias-state-success-primary) 35%, transparent); }
      .oal-chain { display:flex; flex-direction:column; gap:12px; border:1px solid var(--dsw-alias-border-l1); border-radius:12px; padding:14px; background:var(--dsw-alias-bg-layer-1); }
      .oal-chain-head { display:flex; align-items:flex-start; justify-content:space-between; gap:12px; }
      .oal-chain-title { display:flex; flex-direction:column; gap:5px; }
      .oal-chain-title h3 { margin:0; font-size:14px; }
      .oal-chain-meta { display:flex; flex-wrap:wrap; gap:12px; color:var(--dsw-alias-label-secondary); font-size:11px; }
      .oal-chain-grid { display:grid; grid-template-columns:minmax(0,1.1fr) minmax(0,1fr); gap:14px; }
      .oal-comp-list { display:flex; flex-direction:column; gap:6px; }
      .oal-comp { display:flex; align-items:center; justify-content:space-between; gap:10px; text-align:left; border:1px solid var(--dsw-alias-border-l1); background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-primary); border-radius:8px; padding:7px 9px; cursor:pointer; }
      .oal-comp span { color:var(--dsw-alias-label-secondary); font-size:11px; }
      .oal-unknowns { margin:0; padding-left:18px; color:var(--dsw-alias-label-secondary); font-size:11.5px; display:flex; flex-direction:column; gap:4px; }
      .oal-subhead { font-size:11px; color:var(--dsw-alias-label-secondary); text-transform:none; margin-top:4px; font-weight:600; }
      .oal-pr-list { display:flex; flex-direction:column; gap:6px; }
      .oal-pr { display:grid; grid-template-columns:64px minmax(0,1fr) auto; gap:4px 8px; align-items:center; text-align:left; border:1px solid var(--dsw-alias-border-l1); background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-primary); border-radius:8px; padding:8px 9px; cursor:pointer; }
      .oal-pr:hover { border-color:var(--dsw-alias-border-l2); }
      .oal-pr-title { font-size:12px; font-weight:600; }
      .oal-pr-meta { grid-column:2; color:var(--dsw-alias-label-secondary); font-size:11px; }
      .oal-pr-sha { grid-column:3; grid-row:1 / span 2; color:var(--dsw-alias-label-secondary); font-size:10px; font-family:ui-monospace,SFMono-Regular,Menlo,monospace; }
      .oal-states { display:flex; flex-direction:column; gap:6px; }
      .oal-state-row { display:grid; grid-template-columns:52px minmax(0,1fr); gap:4px 8px; border:1px solid var(--dsw-alias-border-l1); border-radius:8px; padding:7px 9px; background:var(--dsw-alias-bg-layer-1); }
      .oal-state-label { font-size:11px; color:var(--dsw-alias-label-secondary); padding-top:2px; }
      .oal-state-value { display:flex; align-items:center; gap:8px; min-width:0; }
      .oal-state-text { font-size:11.5px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
      .oal-state-meta { grid-column:2; color:var(--dsw-alias-label-secondary); font-size:10.5px; }
      .oal-source-list { display:flex; flex-direction:column; gap:6px; }
      .oal-source { width:100%; text-align:left; border:1px solid var(--dsw-alias-border-l1); background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-primary); border-radius:9px; padding:9px 10px; cursor:pointer; display:flex; flex-direction:column; gap:3px; }
      .oal-source:hover { border-color:var(--dsw-alias-border-l2); }
      .oal-source-top { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
      .oal-source-top strong { font-size:12px; }
      .oal-source-age { margin-left:auto; color:var(--dsw-alias-label-secondary); font-size:10.5px; }
      .oal-source-summary { font-size:11.5px; }
      .oal-source-meta { display:flex; flex-wrap:wrap; gap:8px; color:var(--dsw-alias-label-secondary); font-size:10.5px; }
      .oal-source-meta code { font-size:10px; overflow-wrap:anywhere; }
      .oal-source-note { color:var(--dsw-alias-label-secondary); font-size:10.5px; }
      .oal-source-error { color:var(--dsw-alias-state-error-primary); font-size:10.5px; }
      .oal-kv { display:flex; flex-direction:column; gap:6px; }
      .oal-kv > div { display:flex; align-items:center; justify-content:space-between; gap:10px; border-bottom:1px dashed var(--dsw-alias-border-l1); padding-bottom:5px; }
      .oal-kv > div:last-child { border-bottom:none; }
      .oal-k { color:var(--dsw-alias-label-secondary); font-size:11px; }
      .oal-failures { margin-top:8px; }
      .oal-failure { font-size:11px; color:var(--dsw-alias-state-warn-primary); padding:2px 0; }
      .oal-perm { display:flex; flex-direction:column; gap:10px; }
      .oal-perm-meta { display:flex; flex-wrap:wrap; gap:10px; color:var(--dsw-alias-label-secondary); font-size:10.5px; }
      .oal-perm-section p { margin:4px 0; font-size:11.5px; color:var(--dsw-alias-label-primary); }
      .oal-perm-row { font-size:11px; font-family:ui-monospace,SFMono-Regular,Menlo,monospace; color:var(--dsw-alias-label-secondary); border-bottom:1px dashed var(--dsw-alias-border-l1); padding:3px 0; overflow-x:auto; white-space:nowrap; }
      .oal-flow { margin:0; padding-left:18px; display:flex; flex-direction:column; gap:9px; }
      .oal-flow-title { font-weight:600; font-size:12px; }
      .oal-flow-detail { color:var(--dsw-alias-label-secondary); font-size:11.5px; }
      .oal-flow-source { color:var(--dsw-alias-label-secondary); font-size:10.5px; opacity:.85; }
      .oal-skills { display:flex; align-items:center; gap:6px; flex-wrap:wrap; }
      .oal-skills-label { color:var(--dsw-alias-label-secondary); font-size:10.5px; }
      .oal-skill { border:1px solid var(--dsw-alias-border-l1); border-radius:999px; padding:1px 7px; font-size:10.5px; color:var(--dsw-alias-label-secondary); }
      .oal-role-head { display:flex; align-items:flex-start; justify-content:space-between; gap:16px; margin-bottom:14px; }
      .oal-role-kicker { color:var(--dsw-alias-label-secondary); font-size:11px; }
      .oal-role-head h2 { margin:3px 0 0; font-size:17px; font-weight:650; }
      .oal-role-actions { display:flex; align-items:center; gap:10px; flex-wrap:wrap; justify-content:flex-end; }
      .oal-repo-card { padding:12px 14px; display:flex; flex-direction:column; gap:8px; }
      .oal-repo-title { font-weight:650; font-size:12px; }
      .oal-repo-grid { display:flex; flex-wrap:wrap; gap:22px; }
      .oal-repo-grid > div { display:flex; flex-direction:column; gap:2px; }
      .oal-note { color:var(--dsw-alias-label-secondary); font-size:11.5px; margin:6px 0; }
      .oal-hint { color:var(--dsw-alias-label-secondary); font-size:10.5px; }
      .oal-link { color:var(--dsw-alias-brand-primary); text-decoration:none; font-size:11px; display:inline-flex; align-items:center; gap:3px; }
      .oal-link:hover { text-decoration:underline; }
      .oal-chip-list { display:flex; flex-wrap:wrap; gap:5px; }
      .oal-chip { border:1px solid var(--dsw-alias-border-l1); border-radius:999px; padding:1px 7px; font-size:10.5px; color:var(--dsw-alias-label-secondary); background:var(--dsw-alias-bg-layer-2); }
      .oal-comp-table { display:flex; flex-direction:column; gap:5px; }
      .oal-comp-row { display:grid; grid-template-columns:minmax(0,1.4fr) 60px minmax(0,1fr) auto; gap:8px; align-items:center; text-align:left; border:1px solid var(--dsw-alias-border-l1); background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-primary); border-radius:8px; padding:7px 9px; cursor:pointer; font-size:11.5px; }
      .oal-comp-row:hover { border-color:var(--dsw-alias-border-l2); }
      .oal-comp-name { font-weight:600; }
      .oal-comp-layer, .oal-comp-count { color:var(--dsw-alias-label-secondary); font-size:10.5px; }
      .oal-decisions { display:flex; flex-direction:column; gap:8px; }
      .oal-decision { border:1px solid var(--dsw-alias-border-l1); border-radius:9px; padding:9px 10px; background:var(--dsw-alias-bg-layer-1); }
      .oal-decision-head { display:flex; align-items:center; gap:7px; flex-wrap:wrap; }
      .oal-decision-head strong { font-size:12px; }
      .oal-decision-detail { color:var(--dsw-alias-label-secondary); font-size:11px; margin-top:4px; }
      .oal-supervisor-grid { display:grid; grid-template-columns:minmax(0,1.3fr) minmax(0,1fr); gap:18px; }
      .oal-redlines { display:flex; flex-wrap:wrap; gap:8px; }
      .oal-redline { display:inline-flex; align-items:center; gap:6px; border:1px solid var(--dsw-alias-border-l1); border-radius:8px; padding:5px 8px; font-size:11px; background:var(--dsw-alias-bg-layer-1); }
      .oal-risk { margin:0; padding-left:18px; color:var(--dsw-alias-label-secondary); font-size:11.5px; display:flex; flex-direction:column; gap:6px; }
      .oal-legend { display:flex; align-items:center; gap:6px; flex-wrap:wrap; color:var(--dsw-alias-label-secondary); font-size:10.5px; }
      .oal-legend-sep { opacity:.6; }
      .oal-footer { margin-top:10px; color:var(--dsw-alias-label-secondary); font-size:10.5px; }
      .oal-empty { color:var(--dsw-alias-label-secondary); font-size:11.5px; border:1px dashed var(--dsw-alias-border-l1); border-radius:8px; padding:9px 10px; }
      .oal-loading { color:var(--dsw-alias-label-secondary); padding:28px; font-size:12px; }
      .oal-progress { padding:6px 24px; font-size:11px; color:var(--dsw-alias-label-secondary); background:var(--dsw-alias-bg-layer-1); border-bottom:1px solid var(--dsw-alias-border-l1); }
      .oal-drawer { position:absolute; top:0; right:0; bottom:0; width:min(470px,94%); background:var(--dsw-alias-bg-layer-1); border-left:1px solid var(--dsw-alias-border-l2); box-shadow:-14px 0 34px rgba(0,0,0,.22); z-index:40; display:flex; flex-direction:column; outline:none; }
      .oal-drawer-head { display:flex; align-items:flex-start; justify-content:space-between; gap:12px; padding:14px 16px; border-bottom:1px solid var(--dsw-alias-border-l1); }
      .oal-drawer-head h3 { margin:0; font-size:13px; line-height:1.4; padding-right:8px; }
      .oal-drawer-body { overflow:auto; padding:12px 16px 28px; display:flex; flex-direction:column; gap:10px; }
      .oal-drawer-status { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
      .oal-drawer-summary { margin:0; font-size:12px; }
      .oal-icon-btn { appearance:none; border:1px solid var(--dsw-alias-border-l1); background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-primary); border-radius:7px; width:26px; height:26px; display:grid; place-items:center; cursor:pointer; flex:none; }
      .oal-evidence { display:flex; flex-direction:column; gap:6px; }
      .oal-evidence-row { display:grid; grid-template-columns:64px minmax(0,1fr); gap:8px; border-bottom:1px dashed var(--dsw-alias-border-l1); padding-bottom:6px; font-size:11.5px; }
      .oal-evidence-meta { color:var(--dsw-alias-label-secondary); font-size:10.5px; }
      .oal-json { background:var(--dsw-alias-bg-layer-2); border:1px solid var(--dsw-alias-border-l1); border-radius:8px; padding:9px; font-size:10.5px; line-height:1.45; overflow:auto; max-height:260px; white-space:pre-wrap; word-break:break-word; margin:4px 0; }
      .oal-json-text { max-height:300px; }
      .oal-claims { margin:0; padding-left:18px; font-size:11.5px; color:var(--dsw-alias-label-secondary); }
      .oal-files { margin:0; padding-left:18px; font-size:10.5px; color:var(--dsw-alias-label-secondary); max-height:190px; overflow:auto; }
      .oal-error-box { border:1px solid color-mix(in srgb, var(--dsw-alias-state-error-primary) 35%, transparent); color:var(--dsw-alias-state-error-primary); background:color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, transparent); border-radius:8px; padding:8px 10px; font-size:11.5px; }
      .oal-error-screen { padding:28px; display:flex; justify-content:center; }
      .oal-error-card { max-width:520px; border:1px solid var(--dsw-alias-border-l1); background:var(--dsw-alias-bg-layer-1); border-radius:12px; padding:18px 20px; }
      .oal-error-card h2 { margin:0 0 8px; font-size:15px; }
      .oal-error-card p { color:var(--dsw-alias-label-secondary); font-size:12px; }
      .oal-modal-backdrop { position:absolute; inset:0; background:rgba(0,0,0,.35); z-index:50; display:flex; align-items:center; justify-content:center; padding:24px; }
      .oal-modal { width:min(860px,96%); max-height:86%; background:var(--dsw-alias-bg-layer-1); border:1px solid var(--dsw-alias-border-l2); border-radius:13px; box-shadow:0 24px 60px rgba(0,0,0,.35); display:flex; flex-direction:column; overflow:hidden; }
      .oal-modal-body { overflow:auto; padding:14px 16px 20px; display:flex; flex-direction:column; gap:12px; }
      .oal-snap-actions { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
      .oal-snap-grid { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1.35fr); gap:14px; align-items:start; }
      .oal-snap-list { display:flex; flex-direction:column; gap:5px; max-height:240px; overflow:auto; }
      .oal-snap-row { border:1px solid var(--dsw-alias-border-l1); border-radius:8px; padding:7px 8px; background:var(--dsw-alias-bg-layer-2); }
      .oal-snap-id { font-family:ui-monospace,SFMono-Regular,Menlo,monospace; font-size:10.5px; }
      .oal-snap-meta { color:var(--dsw-alias-label-secondary); font-size:10.5px; }
      .oal-snap-selects { display:flex; align-items:flex-end; gap:8px; flex-wrap:wrap; }
      .oal-snap-selects label { display:flex; flex-direction:column; gap:3px; font-size:10.5px; color:var(--dsw-alias-label-secondary); }
      .oal-snap-selects select { background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-primary); border:1px solid var(--dsw-alias-border-l1); border-radius:6px; padding:4px 6px; font-size:10.5px; max-width:220px; }
      .oal-diff { margin-top:10px; display:flex; flex-direction:column; gap:8px; }
      .oal-diff-head { font-size:11.5px; font-weight:600; }
      .oal-diff-list { max-height:260px; overflow:auto; display:flex; flex-direction:column; gap:2px; }
      .oal-diff-row { display:grid; grid-template-columns:minmax(0,1.2fr) 56px minmax(0,1.6fr); gap:8px; font-size:10.5px; border-bottom:1px dashed var(--dsw-alias-border-l1); padding:3px 0; }
      .oal-diff-row code { overflow:hidden; text-overflow:ellipsis; }
      .oal-diff-kind { color:var(--dsw-alias-state-warn-primary); }
      .oal-diff-val { color:var(--dsw-alias-label-secondary); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
      @media (max-width: 1200px) {
        .oal-global-grid { grid-template-columns:minmax(0,1fr) 260px; }
      }
      @media (max-width: 900px) {
        .oal-body { grid-template-columns:1fr; }
        .oal-rail { flex-direction:row; border-right:none; border-bottom:1px solid var(--dsw-alias-border-l1); overflow-x:auto; }
        .oal-rail-item { min-width:150px; }
        .oal-rail-q { display:none; }
        .oal-two-col, .oal-chain-grid, .oal-supervisor-grid, .oal-snap-grid { grid-template-columns:1fr; }
        .oal-gaps { grid-template-columns:1fr; }
        .oal-global-grid { grid-template-columns:1fr; }
        .oal-edge-svg { display:none; }
        .oal-band { grid-template-columns:1fr; gap:8px; }
        .oal-band-head { align-items:center; }
      }
      .oal-view-head h2 { margin:0; font-size:17px; font-weight:650; }
      .oal-view-head .oal-note { margin:2px 0 0; }
      .oal-hyp-grid { display:grid; grid-template-columns:minmax(300px,0.9fr) minmax(0,1.1fr); gap:12px; }
      .oal-hyp-form { border:1px solid var(--dsw-alias-border-l1); border-radius:12px; background:var(--dsw-alias-bg-layer-1); padding:13px; display:flex; flex-direction:column; gap:7px; }
      .oal-hyp-field { display:flex; flex-direction:column; gap:4px; font-size:12px; color:var(--dsw-alias-label-secondary); }
      .oal-hyp-field input, .oal-hyp-field select { border:1px solid var(--dsw-alias-border-l1); border-radius:8px; padding:6px 8px; font-size:12.5px; background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-primary); }
      .oal-hyp-chips { display:flex; flex-wrap:wrap; gap:5px; margin:2px 0 4px; }
      .oal-hyp-chip { cursor:pointer; border:1px solid var(--dsw-alias-border-l1); background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-primary); font:inherit; }
      .oal-hyp-chip[aria-pressed="true"] { border-color:var(--dsw-alias-brand-primary); color:var(--dsw-alias-brand-primary); background:color-mix(in srgb, var(--dsw-alias-brand-primary) 16%, var(--dsw-alias-bg-layer-1)); font-weight:600; }
      .oal-hyp-actions { display:flex; gap:8px; margin-top:8px; flex-wrap:wrap; }
      .oal-hyp-results { display:flex; flex-direction:column; gap:10px; min-width:0; }
      .oal-hyp-card { border:1px solid var(--dsw-alias-border-l1); border-left:3px solid var(--dsw-alias-brand-primary); border-radius:10px; background:var(--dsw-alias-bg-layer-1); padding:12px; display:flex; flex-direction:column; gap:7px; }
      .oal-hyp-head { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
      .oal-hyp-items { margin:0; padding-left:16px; display:flex; flex-direction:column; gap:4px; font-size:12px; line-height:1.5; color:var(--dsw-alias-label-secondary); }
      .oal-hyp-items li[data-severity="bad"] { color:var(--dsw-alias-state-error-primary); }
      .oal-hyp-items li[data-severity="warn"] { color:var(--dsw-alias-state-warn-primary); }
      .oal-node-hypothesis { border-style:dashed; border-color:var(--dsw-alias-brand-primary); background:color-mix(in srgb, var(--dsw-alias-brand-primary) 6%, var(--dsw-alias-bg-layer-1)); }
      .oal-edge-line-hypothesis { stroke:var(--dsw-alias-brand-primary); stroke-dasharray:4 4; }
      .oal-node-keyfocus { outline:2px solid var(--dsw-alias-brand-primary); outline-offset:2px; }
      .oal-edge-keyfocus { stroke-width:3.6; }
      .oal-stack:focus-visible { outline:2px solid var(--dsw-alias-brand-primary); outline-offset:2px; border-radius:12px; }
      .oal-stack-keyhint { margin-top:6px; font-size:11px; color:var(--dsw-alias-label-secondary); }
      .oal-stack-actions { display:flex; gap:6px; flex-wrap:wrap; }
      .oal-edge-svg { pointer-events:auto; }
      .oal-edge-svg .oal-edge-line { pointer-events:none; }
      .oal-edge-hit { fill:none; stroke:transparent; stroke-width:14; pointer-events:stroke; cursor:pointer; }
      .oal-edge-selected { stroke-width:3.8; stroke:var(--dsw-alias-brand-primary); }
      .oal-edge-hover { stroke-width:2.8; }
      .oal-edge-related { stroke-width:2.6; }
      .oal-edge-label { font-size:9.5px; fill:var(--dsw-alias-label-secondary); paint-order:stroke; stroke:var(--dsw-alias-bg-base); stroke-width:2px; pointer-events:none; }
      .oal-edge-label, .oal-edge-fault-label { pointer-events:none; }
      .oal-node-related { border-color:color-mix(in srgb, var(--dsw-alias-brand-primary) 45%, var(--dsw-alias-border-l1)); background:color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, var(--dsw-alias-bg-layer-1)); }
      .oal-node-selected { border:2px solid var(--dsw-alias-brand-primary); background:color-mix(in srgb, var(--dsw-alias-brand-primary) 17%, var(--dsw-alias-bg-layer-1)); box-shadow:0 0 0 3px color-mix(in srgb, var(--dsw-alias-brand-primary) 28%, transparent), 0 2px 10px color-mix(in srgb, var(--dsw-alias-brand-primary) 22%, transparent); }
      .oal-node-selected:hover { border-color:var(--dsw-alias-brand-primary); background:color-mix(in srgb, var(--dsw-alias-brand-primary) 19%, var(--dsw-alias-bg-layer-1)); }
      .oal-node:focus-visible { background:color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, var(--dsw-alias-bg-layer-1)); border-color:var(--dsw-alias-brand-primary); }
      .oal-selected-flag { display:inline-flex; align-items:center; border-radius:999px; padding:1px 7px; font-size:10px; font-weight:700; color:#fff; background:var(--dsw-alias-brand-primary); }
      .oal-edge-textbutton { display:grid; grid-template-columns:auto auto auto auto minmax(0,1fr); align-items:center; gap:6px; width:100%; text-align:left; border:1px solid var(--dsw-alias-border-l1); background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-primary); border-radius:8px; padding:7px 9px; cursor:pointer; font:inherit; }
      .oal-edge-textbutton:hover { border-color:var(--dsw-alias-border-l2); }
      .oal-edge-textbutton:active, .oal-edge-textrow-selected { background:color-mix(in srgb, var(--dsw-alias-brand-primary) 16%, var(--dsw-alias-bg-layer-1)); border-color:var(--dsw-alias-brand-primary); }
      .oal-edge-textrow-selected .oal-edge-textlabel { color:var(--dsw-alias-label-primary); }
      .oal-edge-arrow { color:var(--dsw-alias-label-secondary); }
      .oal-edge-textlabel { color:var(--dsw-alias-label-secondary); font-size:11px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
      .oal-link-button { border:0; background:transparent; padding:0; cursor:pointer; font:inherit; }
      .oal-faults { margin:0; padding-left:17px; display:flex; flex-direction:column; gap:6px; font-size:12px; line-height:1.5; }
      .oal-edge-fault { stroke-width:3; }
      .oal-edge-dim { opacity:.12; }
      .oal-edge-fault-label { font-size:10px; font-weight:600; fill:var(--dsw-alias-state-warn-primary); paint-order:stroke; stroke:var(--dsw-alias-bg-layer-1); stroke-width:2px; }
      .oal-node-dim { opacity:.22; }
      .oal-scope-head { display:grid; grid-template-columns:minmax(0,0.9fr) minmax(0,1.3fr); gap:12px; }
      .oal-subject-card { border:1px solid var(--dsw-alias-border-l1); border-radius:12px; background:var(--dsw-alias-bg-layer-1); padding:14px; display:flex; flex-direction:column; gap:4px; }
      .oal-subject-kicker { font-size:11px; color:var(--dsw-alias-label-secondary); }
      .oal-subject-name { font-size:20px; font-weight:650; letter-spacing:.01em; }
      .oal-subject-note { font-size:12px; color:var(--dsw-alias-label-secondary); line-height:1.55; }
      .oal-scope-cards { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:8px; }
      .oal-scope-stat { border:1px solid var(--dsw-alias-border-l1); border-radius:10px; background:var(--dsw-alias-bg-layer-1); padding:10px 12px; display:flex; flex-direction:column; gap:2px; }
      .oal-scope-stat b { font-size:19px; font-weight:650; line-height:1.2; }
      .oal-scope-stat span { font-size:11px; color:var(--dsw-alias-label-secondary); }
      .oal-scope-stat[data-tone="warn"] b { color:var(--dsw-alias-state-warn-primary); }
      .oal-scope-stat[data-tone="bad"] b { color:var(--dsw-alias-state-error-primary); }
      .oal-scope-stat[data-tone="ok"] b { color:var(--dsw-alias-state-success-primary); }
      .oal-priorities { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:8px; }
      .oal-priority { text-align:left; border:1px solid var(--dsw-alias-border-l1); border-left:3px solid var(--dsw-alias-border-l2); border-radius:10px; background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-primary); padding:9px 11px; cursor:pointer; display:flex; flex-direction:column; gap:3px; }
      .oal-priority:hover { border-color:var(--dsw-alias-border-l2); }
      .oal-priority[data-tone="bad"] { border-left-color:var(--dsw-alias-state-error-primary); }
      .oal-priority[data-tone="warn"] { border-left-color:var(--dsw-alias-state-warn-primary); }
      .oal-priority[data-tone="ok"] { border-left-color:var(--dsw-alias-state-success-primary); }
      .oal-priority strong { font-size:12px; line-height:1.45; }
      .oal-coverage { display:flex; flex-direction:column; gap:8px; }
      .oal-meter { height:8px; border-radius:999px; background:var(--dsw-alias-bg-layer-2); border:1px solid var(--dsw-alias-border-l1); overflow:hidden; }
      .oal-meter-fill { height:100%; background:var(--dsw-alias-state-success-primary); }
      .oal-src-chips { display:flex; flex-wrap:wrap; gap:5px; }
      .oal-src-chip { cursor:pointer; }
      .oal-src-chip[data-status="stale"] { color:var(--dsw-alias-state-warn-primary); }
      .oal-src-chip[data-status="expired"], .oal-src-chip[data-status="unavailable"] { color:var(--dsw-alias-state-error-primary); }
      .oal-door-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(250px,1fr)); gap:10px; }
      .oal-door { border:1px solid var(--dsw-alias-border-l1); border-radius:12px; background:var(--dsw-alias-bg-layer-1); padding:13px; display:flex; flex-direction:column; gap:7px; }
      .oal-door-head { display:flex; align-items:center; justify-content:space-between; gap:8px; }
      .oal-door-head strong { font-size:13px; }
      .oal-door-list { margin:0; padding-left:17px; display:flex; flex-direction:column; gap:3px; font-size:12px; line-height:1.5; }
      .oal-quotes { margin:0; padding-left:16px; display:flex; flex-direction:column; gap:6px; font-size:12px; color:var(--dsw-alias-label-secondary); line-height:1.5; }
      .oal-outside-grid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:9px; }
      .oal-outside { border:1px dashed var(--dsw-alias-state-error-primary); border-radius:10px; padding:11px; background:color-mix(in srgb, var(--dsw-alias-state-error-primary) 6%, transparent); display:flex; flex-direction:column; gap:5px; }
      .oal-outside-head { display:flex; align-items:center; gap:7px; flex-wrap:wrap; }
      .oal-outside-head strong { font-size:12px; }
      .oal-rules { margin:0; padding-left:17px; display:flex; flex-direction:column; gap:6px; font-size:12px; line-height:1.55; }
      .oal-perm-head { display:grid; grid-template-columns:minmax(0,0.9fr) minmax(0,1.1fr); gap:12px; }
      .oal-perm-evidence { border:1px solid var(--dsw-alias-border-l1); border-radius:12px; background:var(--dsw-alias-bg-layer-1); padding:13px; }
      .oal-gap-button { text-align:left; color:var(--dsw-alias-label-primary); font:inherit; cursor:pointer; }
      .oal-gap-button:hover { border-color:var(--dsw-alias-border-l2); }
      @media (max-width: 1200px) {
        .oal-priorities { grid-template-columns:repeat(2,minmax(0,1fr)); }
        .oal-scope-cards { grid-template-columns:repeat(2,minmax(0,1fr)); }
        .oal-outside-grid { grid-template-columns:1fr; }
      }
      @media (max-width: 900px) {
        .oal-scope-head, .oal-perm-head, .oal-hyp-grid { grid-template-columns:1fr; }
        .oal-priorities { grid-template-columns:1fr; }
        .oal-door-grid { grid-template-columns:1fr; }
      }
      .oal-comp-caps { font-size:11px; color:var(--dsw-alias-label-secondary); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
      /* ---- business ontology view ---- */
      .oal-conf { display:flex; flex-direction:column; gap:8px; }
      .oal-conf-row { border:1px solid var(--dsw-alias-border-l1); border-radius:10px; background:var(--dsw-alias-bg-layer-1); padding:10px 12px; display:flex; flex-direction:column; gap:5px; }
      .oal-conf-row[data-tone="bad"] { border-color:color-mix(in srgb, var(--dsw-alias-state-error-primary) 40%, var(--dsw-alias-border-l1)); }
      .oal-conf-row[data-tone="warn"] { border-color:color-mix(in srgb, var(--dsw-alias-state-warn-primary) 40%, var(--dsw-alias-border-l1)); }
      .oal-conf-head { display:flex; align-items:center; gap:8px; }
      .oal-conf-offenders { font-size:12px; }
      .oal-conf-offenders summary { cursor:pointer; color:var(--dsw-alias-label-secondary); }
      .oal-conf-offenders ul { margin:6px 0 0; padding-left:18px; display:flex; flex-direction:column; gap:3px; }
      .oal-conf-offenders code, .oal-conf-offenders li { word-break:break-all; }
      .oal-cap-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(190px,1fr)); gap:8px; }
      .oal-cap-card { text-align:left; border:1px solid var(--dsw-alias-border-l1); background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-primary); border-radius:10px; padding:9px 11px; cursor:pointer; display:flex; flex-direction:column; gap:3px; }
      .oal-cap-card:hover { border-color:var(--dsw-alias-border-l2); }
      .oal-cap-active { border-color:var(--dsw-alias-brand-primary); background:color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, var(--dsw-alias-bg-layer-1)); }
      .oal-cap-name { font-weight:600; font-size:13px; }
      .oal-cap-id { font-family:ui-monospace,SFMono-Regular,Consolas,monospace; font-size:11px; color:var(--dsw-alias-label-secondary); }
      .oal-cap-counts { font-size:11px; color:var(--dsw-alias-label-secondary); line-height:1.4; }
      .oal-agg-list { display:flex; flex-direction:column; gap:4px; }
      .oal-agg-row { display:grid; grid-template-columns:minmax(0,1.1fr) minmax(0,.9fr) minmax(0,1.6fr); gap:8px; align-items:baseline; text-align:left; border:1px solid var(--dsw-alias-border-l1); background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-primary); border-radius:8px; padding:7px 10px; cursor:pointer; font:inherit; }
      .oal-agg-row:hover { border-color:var(--dsw-alias-border-l2); }
      .oal-agg-name { font-weight:600; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
      .oal-agg-cap { font-size:12px; color:var(--dsw-alias-label-secondary); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
      .oal-agg-meta { font-size:11px; color:var(--dsw-alias-label-secondary); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
      .oal-onto-table { width:100%; border-collapse:collapse; font-size:12px; }
      .oal-onto-table th { text-align:left; font-weight:600; color:var(--dsw-alias-label-secondary); border-bottom:1px solid var(--dsw-alias-border-l1); padding:6px 8px; white-space:nowrap; }
      .oal-onto-table td { border-bottom:1px solid var(--dsw-alias-border-l1); padding:6px 8px; vertical-align:top; }
      .oal-row-click { cursor:pointer; }
      .oal-row-click:hover td { background:var(--dsw-alias-bg-layer-2); }
      .oal-rule-list { display:flex; flex-direction:column; gap:4px; }
      .oal-rule-row { position:relative; display:grid; grid-template-columns:minmax(0,1fr) auto; gap:8px; align-items:center; text-align:left; border:1px solid var(--dsw-alias-border-l1); background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-primary); border-radius:8px; padding:7px 10px; cursor:pointer; overflow:hidden; font:inherit; }
      .oal-rule-row:hover { border-color:var(--dsw-alias-border-l2); }
      .oal-rule-bar { position:absolute; inset:0 auto 0 0; background:color-mix(in srgb, var(--dsw-alias-brand-primary) 16%, transparent); pointer-events:none; }
      .oal-rule-name { position:relative; font-weight:600; }
      .oal-rule-meta { position:relative; font-size:11px; color:var(--dsw-alias-label-secondary); }
      .oal-scn-list { display:flex; flex-direction:column; gap:6px; }
      .oal-scn { border:1px solid var(--dsw-alias-border-l1); border-radius:10px; background:var(--dsw-alias-bg-layer-1); overflow:hidden; }
      .oal-scn-head { width:100%; display:flex; align-items:baseline; justify-content:space-between; gap:10px; text-align:left; border:0; background:transparent; color:var(--dsw-alias-label-primary); padding:10px 12px; cursor:pointer; font:inherit; }
      .oal-scn-head:hover { background:var(--dsw-alias-bg-layer-2); }
      .oal-scn-body { padding:0 12px 12px; display:flex; flex-direction:column; gap:8px; }
      .oal-scn-summary { font-size:11px; color:var(--dsw-alias-label-secondary); }
      .oal-scn-steps { margin:0; padding-left:20px; display:flex; flex-direction:column; gap:4px; font-size:12px; }
      .oal-scn-steps li { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
      .oal-scn-type { font-size:11px; color:var(--dsw-alias-label-secondary); }
      .oal-scn-fail { margin:6px 0 0; padding-left:20px; display:flex; flex-direction:column; gap:3px; font-size:12px; }
      .oal-scn-fail li { display:flex; align-items:center; gap:8px; }
      @media (prefers-reduced-motion: reduce) {
        .oal-node, .oal-node:hover { transform:none; }
      }
    `

    function apply(ctx) {
      ctx.slots.inject('main', () => ctx.slots.register({
        name: 'main',
        key: PAGE_KEY,
      }, ArchLensPage))

      ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
        name: 'sidebar.panellist',
        id: PAGE_KEY,
        order: 24,
        label: () => '架构透镜',
      }, LensIcon))
    }

    return {
      inject: ['slots'],
      apply,
      __internals: {
        statusLabel,
        timeText,
        ageText,
        pct,
        nextReplayPollMs,
        replayNotice,
        shouldFetchPrDetail,
        mergePrDetail,
        displayState,
        displayText,
        nodeDisplay,
        badgeProps,
        stateRows,
        RAW_STATUS_LABEL,
        DISPLAY_TEXT,
        DISPLAY_TONE,
        STATE_OF,
        EDGE_LINE_CLASS,
        EDGE_KIND_TEXT,
        EDGE_MARKER,
        EVIDENCE_LABEL,
        EVIDENCE_HINT,
        railKeyTarget,
        validEdges,
        edgeGeometry,
        edgeSelectionOf,
        stackKeyTarget,
        layoutEdgeLabels,
        summaryChips,
        buildScope,
        analyzeFaults,
        priorityItems,
        computeImpact,
        buildHypothesisModel,
        approvalLabel,
        HYPOTHESIS_ROLE,
        HYPOTHESIS_TYPES,
        NEEDS,
        PERMISSIONS_ROLE,
        ONTOLOGY_ROLE,
        ONTOLOGY_KIND_LABEL,
        GATEWAY_LABEL,
        buildOntologyModel,
        // render-body smoke tests need the components themselves: the stub
        // createElement cannot reach an unexported component.
        OntologyView,
        OntologyDrawerBody,
        ontologyConformanceRows,
        capabilityRows,
        capabilityLabel,
        scenarioChain,
        capabilitiesOfFiles,
        BOUNDARY,
        truncateText,
        attentionRail,
        withGhostSlots,
        buildGlobalModel,
        GHOST_NODES,
        CLIENT_VERSION,
        PAGE_KEY,
        API,
      },
    }
  },
})
