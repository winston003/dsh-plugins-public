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
    const CLIENT_VERSION = '0.2.0-rc.1'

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
    }
    const EDGE_KIND_TEXT = {
      verified: '已验证连接',
      inferred: '推断连接',
      stale: '过期证据连接',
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

    function useEnvelope() {
      const [view, setView] = useState({ phase: 'loading', data: null, error: null, cache: null, savedId: null })
      const [busy, setBusy] = useState(false)

      const load = useCallback(async (force = false) => {
        setBusy(true)
        setView((prev) => ({ ...prev, phase: prev.data ? 'refreshing' : 'loading', error: null }))
        try {
          const body = await fetchJson(`${API}/snapshot${force ? '?refresh=1' : ''}`)
          setView({ phase: 'ready', data: body.envelope, error: null, cache: body.cache, savedId: body.snapshot?.savedId ?? null })
        } catch (error) {
          setView((prev) => ({ ...prev, phase: 'error', error, data: prev.data }))
        } finally {
          setBusy(false)
        }
      }, [])

      useEffect(() => { load(false) }, [load])
      return { view, busy, load }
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
      const items = [
        { label: '数据源', value: `${s.freshCount ?? 0} 新鲜 / ${s.staleCount ?? 0} 过期或缺失`, tone: s.staleCount ? 'warn' : 'ok' },
        { label: '不可用', value: `${s.failedCount ?? 0}`, tone: s.failedCount ? 'bad' : 'ok' },
        { label: '控制层失败', value: `${s.controllerFail ?? 0}`, tone: s.controllerFail ? 'warn' : 'ok' },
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
        if (layerIndexAt(edge.from) === layerIndexAt(edge.to)) continue
        const downward = b.cy >= a.cy
        const x1 = a.cx
        const y1 = downward ? a.bottom : a.top
        const x2 = b.cx
        const y2 = downward ? b.top : b.bottom
        const mid = (y1 + y2) / 2
        lines.push({
          key: `${edge.from}->${edge.to}`,
          kind: edge.kind ?? 'verified',
          label: edge.label ?? '',
          d: `M ${x1} ${y1} C ${x1} ${mid}, ${x2} ${mid}, ${x2} ${y2}`,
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
        components: issue.componentDetails?.map((c) => c.id).join(' / ') || '组件未关联',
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

    // ---- v0.2 global view components ---------------------------------------

    function SummaryChip({ chip }) {
      return h('div', { className: `oal-chip2 oal-chip2-${chip.tone}` },
        h('div', { className: 'oal-chip-title' }, h(StatusIcon, { state: chip.tone === 'ok' ? 'fresh' : chip.tone === 'warn' ? 'attention' : 'unknown', size: 13 }), chip.title),
        h('div', { className: 'oal-chip-sub' }, chip.sub))
    }

    function NodeCard({ node, onSelect }) {
      const display = nodeDisplay(node)
      const state = display.state
      return h('button', {
        className: `oal-node oal-node-${DISPLAY_TONE[state]}${node.ghost ? ' oal-node-ghost' : ''}`,
        'data-node-id': node.id,
        onClick: () => onSelect({ kind: 'node', id: node.id }),
        title: `${node.label} · ${display.text}`,
      },
      h('span', { className: 'oal-node-top' },
        h('span', { className: 'oal-node-icon' }, h(NodeGlyph, { kind: node.ghost ? 'ghost' : node.kind })),
        h('span', { className: 'oal-node-label' }, node.label),
        h('span', { className: `oal-nodestate oal-tone-${DISPLAY_TONE[state]}` },
          h(StatusIcon, { state, size: 11 }),
          display.text)),
      h('span', { className: 'oal-node-summary' }, node.summary || '无摘要'))
    }

    function LayerBand({ layer, onSelect }) {
      const ui = LAYER_UI[layer.id] ?? { tint: 'oal-band-infra' }
      return h('section', { className: `oal-band ${ui.tint}`, 'aria-label': `${layer.label}层` },
        h('div', { className: 'oal-band-head' },
          h('span', { className: 'oal-band-icon' }, h(LayerGlyph, { layer: layer.id })),
          h('div', null,
            h('div', { className: 'oal-band-name' }, layer.label),
            h('div', { className: 'oal-band-desc' }, layer.question))),
        h('div', { className: 'oal-band-nodes' },
          (layer.nodes ?? []).map((node) => h(NodeCard, { key: node.id, node, onSelect }))))
    }

    function EdgeDisclosure({ edges, byId }) {
      return h('details', { className: 'oal-edge-details' },
        h('summary', null, `连接清单（${edges.length} 条 · 文字版，与图中连线一致）`),
        h('div', { className: 'oal-edge-textlist' },
          edges.length === 0 ? h(Empty, { text: '数据里没有可画的连接；不推测关系。' }) : null,
          edges.map((edge) => h('div', { className: 'oal-edge-textrow', key: `${edge.from}-${edge.to}` },
            h(EvidenceBadge, { kind: edge.kind ?? 'verified' }),
            h('span', null, `${byId[edge.from]?.label ?? edge.from} → ${byId[edge.to]?.label ?? edge.to}：${edge.label ?? ''}`)))))
    }

    function LayerStack({ model, onSelect }) {
      const stackRef = useRef(null)
      const [lines, setLines] = useState([])
      const byId = useMemo(() => Object.fromEntries(model.nodes.map((node) => [node.id, node])), [model.nodes])
      const layerIndexAt = useMemo(() => {
        const map = {}
        model.layers.forEach((layer, index) => {
          for (const node of layer.nodes ?? []) map[node.id] = index
        })
        return (id) => map[id]
      }, [model.layers])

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

      return h('div', { className: 'oal-stack', ref: stackRef },
        h('svg', { className: 'oal-edge-svg', 'aria-hidden': true },
          h('defs', null,
            h('marker', { id: 'oal-arrow-verified', viewBox: '0 0 8 8', refX: 7, refY: 4, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' },
              h('path', { d: 'M0 0 L8 4 L0 8 Z', className: 'oal-arrow oal-arrow-verified' })),
            h('marker', { id: 'oal-arrow-inferred', viewBox: '0 0 8 8', refX: 7, refY: 4, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' },
              h('path', { d: 'M0 0 L8 4 L0 8 Z', className: 'oal-arrow oal-arrow-inferred' })),
            h('marker', { id: 'oal-arrow-stale', viewBox: '0 0 8 8', refX: 7, refY: 4, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' },
              h('path', { d: 'M0 0 L8 4 L0 8 Z', className: 'oal-arrow oal-arrow-stale' }))),
          lines.map((line) => h('path', {
            key: line.key,
            className: `oal-edge-line ${EDGE_LINE_CLASS[line.kind] ?? 'oal-edge-line-verified'}`,
            d: line.d,
            markerEnd: EDGE_MARKER[line.kind] ?? EDGE_MARKER.verified,
          }, h('title', null, `${EDGE_KIND_TEXT[line.kind] ?? line.kind}：${line.label}`)))),
        model.layers.map((layer) => h(LayerBand, { key: layer.id, layer, onSelect })),
        h(EdgeDisclosure, { edges: model.edges, byId }))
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
      return h('div', { className: 'oal-gaps' },
        (gaps ?? []).slice(0, limit).map((gap) => h('div', { className: 'oal-gap', key: gap.id },
          h('div', { className: 'oal-gap-head' },
            h('strong', null, gap.label),
            h(StatusBadge, { status: gap.status })),
          h('div', { className: 'oal-gap-detail' }, gap.detail))))
    }

    function IssueMini({ issue, onSelect }) {
      return h('button', { className: 'oal-issue-mini', onClick: () => onSelect({ kind: 'issue', id: issue.number }) },
        h('span', { className: `oal-state-pill oal-state-${issue.state}` }, issue.state === 'open' ? 'OPEN' : issue.state.toUpperCase()),
        h('span', { className: 'oal-issue-mini-title' }, `#${issue.number} ${issue.title}`),
        h('span', { className: 'oal-issue-mini-meta' }, `${issue.linkedPrs?.length ?? 0} 个 PR · ${issue.componentDetails?.map((c) => c.id).join(' / ') || '组件未关联'}`))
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

    function IssueChain({ data, issue, onSelect }) {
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

    function GlobalView({ data, onSelect, setRole }) {
      const model = useMemo(() => buildGlobalModel(data), [data])
      const focus = (data.issues ?? []).find((issue) => issue.number === data.focusIssue)

      const banner = h('div', { className: 'oal-banner oal-banner-warn' },
        h('strong', null, data.summary?.headline ?? '数据状态未知'),
        h('span', null, data.inventory?.status === 'expired'
          ? `固定巡检采集于 ${timeText(data.inventory.collectedAt)}（${ageText(Date.now() - Date.parse(data.inventory.collectedAt))}），不能当作当前健康。`
          : '巡检快照未过期；仍以各来源时间为准。'))

      const chips = h('div', { className: 'oal-chips' },
        model.chips.map((chip) => h(SummaryChip, { key: chip.key, chip })))

      const legend = h('div', { className: 'oal-legend' },
        h('span', null, '图例：'),
        h(EvidenceBadge, { kind: 'verified' }),
        h(EvidenceBadge, { kind: 'inferred' }),
        h(EvidenceBadge, { kind: 'stale' }),
        h(EvidenceBadge, { kind: 'unknown' }),
        h('span', { className: 'oal-legend-sep' }, '·'),
        h('span', { className: 'oal-hint' }, '新鲜=数据新鲜，不代表服务健康 · 虚线卡片=已知未知槽位（无证据，不推断）'))

      const stackBlock = h(LayerStack, { model, onSelect })

      const gapsBlock = h(Section, { title: '缺失 / 未接入来源（明确展示）' },
        h('details', { className: 'oal-gaps-details' },
          h('summary', null, `展开缺失来源（${(data.gaps ?? []).length} 项）`),
          h(GapsView, { gaps: data.gaps, onSelect, limit: 7 })))

      const chainBlock = h(Section, { title: '真实问题链入口', extra: h('span', { className: 'oal-hint' }, '概览 → Issue → 组件 → 证据') },
        focus ? h('div', null,
          h(IssueMini, { issue: focus, onSelect }),
          h('p', { className: 'oal-note' }, '这是 GitHub 上真实存在的开放 Issue，关联 PR 与组件由 PR 正文和变更文件推断；推断项在详情里逐条标注。'),
          h('button', { className: 'oal-btn oal-btn-primary', onClick: () => setRole('triage') }, '进入问题排查视角'))
          : h(Empty, { text: 'GitHub 不可读，无问题链。' }))

      const gridMain = h('div', { className: 'oal-global-main' },
        stackBlock,
        legend,
        h('div', { className: 'oal-two-col' }, gapsBlock, chainBlock))

      const grid = h('div', { className: 'oal-global-grid' },
        gridMain,
        h(WatchRail, { model, data, onSelect, setRole }))

      return h('div', { className: 'oal-view' }, banner, chips, grid)
    }

    function ArchitectView({ data, onSelect }) {
      const plugins = data.plugins
      return h('div', { className: 'oal-view' },
        h('div', { className: 'oal-two-col' },
          h(Section, { title: '组件与运行表面' },
            h('div', { className: 'oal-comp-table' },
              (data.components ?? []).filter((c) => c.issueNumbers.length || c.prNumbers.length || c.container).map((component) => h('button', {
                key: component.id,
                className: 'oal-comp-row',
                onClick: () => onSelect({ kind: 'component', id: component.id }),
              },
              h('span', { className: 'oal-comp-name' }, component.name),
              h('span', { className: 'oal-comp-layer' }, component.layer),
              h('span', { className: 'oal-comp-count' }, `${component.issueNumbers.length} Issue / ${component.prNumbers.length} PR`),
              h(StatusBadge, { status: component.state?.source?.status === 'verified' ? 'fresh' : 'unknown', label: component.state?.source?.status === 'verified' ? '源码已读' : '源码未知', withIcon: false }))))),
          h(Section, { title: '共享底座与边界' },
            h('p', { className: 'oal-note' }, 'profile 选中的 bundle 是共享底座；feature 依赖应留在各自层。以下来自只读清单，不评价是否合理。'),
            h('div', { className: 'oal-chip-list' },
              (plugins?.bundles ?? []).map((name) => h('span', { className: 'oal-chip', key: name }, name))),
            h('p', { className: 'oal-note' }, `已安装依赖 ${plugins?.rows?.length ?? 0} 个；实时 client 模块 ${plugins?.liveClientIds?.length ? `${plugins.liveClientIds.length} 个` : '接口未返回（不代表未加载）'}。`)) ),
        h(Section, { title: '架构相关开放问题' },
          (data.issues ?? []).filter((issue) => issue.role === 'architect').map((issue) => h(IssueMini, { key: issue.number, issue, onSelect }))),
        h(Section, { title: '未接入的数据面' }, h(GapsView, { gaps: data.gaps, onSelect })))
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

    function Drawer({ selection, data, onClose, onSelect }) {
      const ref = useRef(null)
      useEffect(() => {
        const onKey = (event) => { if (event.key === 'Escape') onClose() }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [onClose])
      useEffect(() => { ref.current?.focus() }, [selection])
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
          pr.detailStatus !== 'ok' ? h('div', { className: 'oal-error-box' }, pr.detailStatus === 'unavailable' ? `文件清单读取失败：${pr.detailError ?? '未知'}；组件与文件数按未知处理。` : '文件清单未读取；组件与文件数按未知处理。') : null,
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
      const { view, busy, load } = useEnvelope()
      const [role, setRole] = useState('global')
      const [selection, setSelection] = useState(null)
      const [snapshotsOpen, setSnapshotsOpen] = useState(false)
      const data = view.data
      const openPermissions = useCallback(() => setSelection({ kind: 'permission', id: 'ops-account' }), [])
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
        view.phase === 'error' ? h('div', { className: 'oal-banner oal-banner-bad' }, `刷新失败：${view.error?.message ?? '未知'}；下方仍为 ${timeText(data.collectedAt)} 的采集结果。`) : null,
        h('div', { className: 'oal-body' },
          h('nav', { className: 'oal-rail', 'aria-label': '视角', onKeyDown: railKeys },
            (data.roles ?? []).map((item) => h('button', {
              key: item.id,
              className: `oal-rail-item${role === item.id ? ' oal-active' : ''}`,
              onClick: () => { setRole(item.id); setSelection(null) },
              'aria-current': role === item.id ? 'page' : undefined,
            }, h('span', { className: 'oal-rail-label' }, item.label), h('span', { className: 'oal-rail-q' }, item.question)))),
          h('main', { className: 'oal-main' },
            role !== 'global' ? h(RoleHeader, { data, role, onOpenPermissions: openPermissions }) : null,
            role === 'global' ? h(GlobalView, { data, onSelect, setRole }) : null,
            role === 'architect' ? h(ArchitectView, { data, onSelect }) : null,
            role === 'developer' ? h(DeveloperView, { data, onSelect, setRole }) : null,
            role === 'ops' ? h(OpsView, { data, onSelect }) : null,
            role === 'triage' ? h(TriageView, { data, onSelect }) : null,
            role === 'supervisor' ? h(SupervisorView, { data, onOpenPermissions: openPermissions }) : null,
            h('footer', { className: 'oal-footer' },
              `插件 ${data.plugin?.name} v${data.plugin?.version}${CLIENT_VERSION !== data.plugin?.version ? ` · 候选 client v${CLIENT_VERSION}` : ''} · 只读 · 来源时间为准 · 不把过期/推断写成已验证`))),
        selection ? h(Drawer, { selection, data, onClose: () => setSelection(null), onSelect }) : null,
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
      .oal-rail-item.oal-active { background:var(--dsw-alias-bg-layer-2); border-color:var(--dsw-alias-border-l1); }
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
        summaryChips,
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
