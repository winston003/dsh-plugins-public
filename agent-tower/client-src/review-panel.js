/* ============================================================================
 * client-src/review-panel.js —— 「待我决定」评阅面板（React 片段）
 *
 * 来源：4173 对照原型 review.js / review.css / review-server.cjs 的语义移植。
 * 契约：dsh-plugin/CLIENT-CONTRACT.md 第 2/3 节。
 *
 * 边界（不可降级）：
 *   1. 三个 tab：决策摘要 / 产物预览 / 证据与原文。
 *   2. 队列分「你的判断」(人工) 与「Agent 的工作」(machine)；machine 不占人工名额、
 *      也没有任何批准按钮。
 *   3. 决策动作来自 item.actions（不硬编码）；退回类动作必填说明。
 *   4. 确认对话框：role="dialog" + aria-modal + 打开即聚焦 + Escape 取消。
 *   5. 幂等：打开确认时生成一次性 requestId；提交带 item.version；提交中连点只发一次。
 *   6. 409 原子版本冲突（stale-version）：明确提示「材料已更新，旧意见不套用」并刷新。
 *   7. 回执展示版本/时间/decisionLabel/scope/delivery/executionAuthorized；历史回执只读。
 *   8. legacy(4173 .review-data) 与 dsh(3092 插件) 意见分源标注，只读、不重复消费。
 *   9. 断线/失败态：数据桥不可用 / 上次快照不可提交，绝不伪造成立。
 *  10. 材料预览走 props.onLoadSource 只读渲染；全部动态材料走 React 文本节点，绝不注入原始 HTML。
 *  11. 点 location 走 props.onFocusTower(towerId, floor)；未接入则忽略。
 *
 * 约定：片段内所有符号以 RP 前缀，仅导出 ENV.review = { ReviewPanel }。
 * ========================================================================== */

const RPReact = ENV.React;
const RPh = ENV.h || (RPReact && RPReact.createElement);

/* ---------------------------------------------------------------- 样式注入 --
 * 全部选择器以 .rp-root 作用域化；颜色只取主题 token var(--dsw-alias-*)，
 * 未知 token 一律带 4173 中性灰/绿 fallback。沿用宿主 UI 插件的
 * style[data-plugin-css] 去重注入方式（不写 document.body）。 */
const RP_PLUGIN_TAG = '@local/dsh-agent-tower/review-panel.css';
const RP_CSS = [
  '.rp-root{display:flex;flex-direction:column;flex:1 1 auto;min-width:0;min-height:0;',
  'container-type:inline-size;',
  'color:var(--dsw-alias-label-primary,#1f2328);font-size:13px;line-height:1.6;',
  '--rp-ink:var(--dsw-alias-label-primary,#1f2328);',
  '--rp-ink-2:var(--dsw-alias-label-secondary,#5b6470);',
  '--rp-ink-3:var(--dsw-alias-label-tertiary,#8a929e);',
  '--rp-line:var(--dsw-alias-border-l2,rgba(15,20,30,.14));',
  '--rp-line-soft:var(--dsw-alias-border-l1,rgba(15,20,30,.08));',
  '--rp-fill:var(--dsw-alias-bg-layer-1,#ffffff);',
  '--rp-fill-2:var(--dsw-alias-bg-layer-2,#f6f7f9);',
  '--rp-fill-3:var(--dsw-alias-bg-layer-3,#eef0f3);',
  '--rp-hover:var(--dsw-alias-interactive-bg-hover,rgba(15,20,30,.06));',
  '--rp-accent:var(--dsw-alias-state-business-primary,#4b6cf5);',
  '--rp-link:var(--dsw-alias-link,#2f6fed);',
  '--rp-ok:var(--dsw-alias-state-success-primary,#1f8a4c);',
  '--rp-warn:var(--dsw-alias-state-warn-primary,#9a6b00);',
  '--rp-warn-bg:var(--dsw-alias-state-warn-tertiary,#fff6e0);',
  '--rp-bad:var(--dsw-alias-state-error-primary,#c0392b);',
  '--rp-code:var(--dsw-alias-markdown-code-block,var(--dsw-alias-bg-layer-2,#f3f4f6));',
  '--rp-mono:var(--ds-font-family-code,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace)}',

  '.rp-root .rp-shell{display:flex;flex-direction:column;flex:1;min-width:0;min-height:0;',
  'border:1px solid var(--rp-line);border-radius:12px;background:var(--rp-fill);overflow:hidden}',

  '.rp-root .rp-header{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;',
  'padding:14px 16px 10px;border-bottom:1px solid var(--rp-line-soft);flex-shrink:0}',
  '.rp-root .rp-eyebrow{display:block;font-size:10px;letter-spacing:2.2px;color:var(--rp-ink-3);font-weight:600}',
  '.rp-root .rp-title{display:flex;align-items:center;gap:8px;margin:3px 0 0;font-size:19px;',
  'font-weight:650;letter-spacing:-.2px;color:var(--rp-ink)}',
  '.rp-root .rp-title-count{font-size:11px;font-weight:600;color:var(--rp-ink-2);',
  'background:var(--rp-fill-3);border-radius:6px;padding:2px 7px;letter-spacing:0}',
  '.rp-root .rp-head-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:flex-end}',
  '.rp-root .rp-chip{display:inline-flex;align-items:center;gap:5px;font-size:10px;line-height:1.5;',
  'border-radius:6px;padding:2px 7px;white-space:nowrap}',
  '.rp-root .rp-chip:before{content:"";display:inline-block;width:6px;height:6px;border-radius:50%;background:currentColor;opacity:.85}',
  '.rp-root .rp-chip-online{color:var(--rp-ok);background:var(--dsw-alias-state-success-tertiary,#e9f7ee)}',
  '.rp-root .rp-chip-warn{color:var(--rp-warn);background:var(--rp-warn-bg)}',
  '.rp-root .rp-chip-bad{color:var(--rp-bad);background:var(--dsw-alias-state-error-secondary,#fdeceb)}',

  '.rp-root .rp-btn{font:inherit;border:1px solid var(--rp-line);background:var(--rp-fill-2);',
  'color:var(--rp-ink);border-radius:8px;padding:5px 10px;min-height:30px;cursor:pointer}',
  '.rp-root .rp-btn:hover:not(:disabled){background:var(--rp-hover)}',
  '.rp-root .rp-btn:disabled{opacity:.5;cursor:not-allowed}',
  '.rp-root .rp-btn-primary{background:var(--dsw-alias-button-primary-fill,var(--rp-accent));',
  'border-color:transparent;color:var(--dsw-alias-label-primary-inverted,#ffffff);font-weight:600}',
  '.rp-root .rp-btn-primary:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover,var(--rp-accent))}',
  '.rp-root .rp-btn-ghost{background:transparent}',
  '.rp-root .rp-link-btn{border:0;background:none;padding:0;color:var(--rp-link);cursor:pointer;',
  'font:inherit;text-decoration:underline}',
  '.rp-root button:focus-visible,.rp-root textarea:focus-visible,',
  '.rp-root [role="tab"]:focus-visible,.rp-root [role="dialog"] button:focus-visible{',
  'outline:2px solid var(--rp-link);outline-offset:1px}',

  '.rp-root .rp-scope{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:6px 16px;',
  'background:var(--rp-fill-2);border-bottom:1px solid var(--rp-line-soft);font-size:11px;',
  'color:var(--rp-ink-2);flex-shrink:0}',
  '.rp-root .rp-scope-strong{color:var(--rp-ink);font-weight:600}',
  '.rp-root .rp-scope-note{color:var(--rp-ink-3)}',
  '.rp-root .rp-scope-actor,.rp-root .rp-scope-long{display:none}',

  '.rp-root .rp-msg{margin:0;padding:9px 16px;border-bottom:1px solid var(--rp-line-soft);',
  'font-size:12px;flex-shrink:0;background:var(--rp-fill-2)}',
  '.rp-root .rp-msg-warn{background:var(--rp-warn-bg);color:var(--rp-warn);border-color:var(--dsw-alias-state-warn-secondary,#ecd9a8)}',
  '.rp-root .rp-msg-error{background:var(--dsw-alias-state-error-secondary,#fdeceb);color:var(--rp-bad)}',
  '.rp-root .rp-msg-ok{background:var(--dsw-alias-state-success-tertiary,#e9f7ee);color:var(--rp-ok)}',
  '.rp-root .rp-msg-info{color:var(--rp-ink-2)}',

  '.rp-root .rp-layout{display:flex;flex-direction:column;flex:1 1 auto;min-height:0;min-width:0;overflow:hidden}',
  '.rp-root .rp-queue{display:flex;flex-direction:column;flex:0 0 auto;min-width:0;min-height:88px;max-height:42%;',
  'overflow-y:auto;padding:10px 12px;background:var(--rp-fill-2);border-bottom:1px solid var(--rp-line-soft)}',
  '.rp-root .rp-queue-head{display:flex;align-items:center;justify-content:space-between;gap:6px;',
  'padding:0 8px 7px;font-size:11px;font-weight:650;color:var(--rp-ink-2);letter-spacing:.3px}',
  '.rp-root .rp-queue-head-machine{margin-top:16px}',
  '.rp-root .rp-count-badge{font-size:10px;font-weight:600;color:var(--rp-ink-2);',
  'border:1px solid var(--rp-line-soft);border-radius:5px;padding:0 5px;background:var(--rp-fill)}',
  '.rp-root .rp-side-note{padding:2px 8px 8px;margin:0;font-size:10.5px;color:var(--rp-ink-3);line-height:1.6}',
  '.rp-root .rp-qcard{display:block;width:100%;text-align:left;font:inherit;cursor:pointer;',
  'padding:10px 10px 11px;margin:0 0 7px;border:1px solid transparent;border-radius:10px;background:transparent;color:var(--rp-ink)}',
  '.rp-root .rp-qcard:hover{background:var(--rp-hover)}',
  '.rp-root .rp-qcard-selected{background:var(--rp-fill);border-color:var(--rp-line);',
  'box-shadow:0 2px 8px rgba(15,20,30,.06)}',
  '.rp-root .rp-qcard-top{display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:5px}',
  '.rp-root .rp-qicon{font-size:16px;line-height:1;color:var(--rp-ink-2)}',
  '.rp-root .rp-qtitle{display:block;font-size:12.5px;font-weight:600;line-height:1.45;color:var(--rp-ink)}',
  '.rp-root .rp-qloc{display:block;margin-top:4px;font-size:10px;color:var(--rp-ink-3)}',
  '.rp-root .rp-status{display:inline-block;font-size:10px;line-height:1.5;font-weight:550;',
  'border-radius:5px;padding:1px 6px;white-space:nowrap}',
  '.rp-root .rp-status-pending{color:var(--rp-warn);background:var(--rp-warn-bg)}',
  '.rp-root .rp-status-recorded{color:var(--rp-ok);background:var(--dsw-alias-state-success-tertiary,#e9f7ee)}',
  '.rp-root .rp-status-deferred{color:var(--rp-ink-2);background:var(--rp-fill-3)}',
  '.rp-root .rp-status-agent-work,.rp-root .rp-status-source-missing{',
  'color:var(--rp-accent);background:var(--dsw-alias-state-business-tertiary,#eef1fe)}',
  '.rp-root .rp-status-unknown{color:var(--rp-ink-3);background:var(--rp-fill-3)}',
  '.rp-root .rp-history-btn{display:flex;align-items:center;justify-content:space-between;gap:8px;',
  'width:100%;margin-top:16px;padding:10px 9px 6px;font:inherit;font-size:11px;cursor:pointer;',
  'color:var(--rp-ink-2);background:none;border:0;border-top:1px solid var(--rp-line-soft)}',
  '.rp-root .rp-history-btn:hover{color:var(--rp-ink)}',
  '.rp-root .rp-history-btn[aria-pressed="true"]{color:var(--rp-link)}',
  '.rp-root .rp-snapshot{padding:8px 8px 0;font-size:10px;color:var(--rp-ink-3);line-height:1.7;word-break:break-word}',

  '.rp-root .rp-detail{display:flex;flex-direction:column;flex:1 1 auto;min-width:0;min-height:0;overflow-y:auto;',
  'background:var(--rp-fill)}',
  '.rp-root .rp-detail-head{padding:18px 20px 12px;border-bottom:1px solid var(--rp-line-soft)}',
  '.rp-root .rp-tags{display:flex;align-items:center;gap:6px;flex-wrap:wrap}',
  '.rp-root .rp-type{font-size:10px;letter-spacing:.5px;color:var(--rp-ink-3);border:1px solid var(--rp-line-soft);',
  'border-radius:5px;padding:1px 6px}',
  '.rp-root .rp-detail-title{margin:8px 0 6px;font-size:18px;font-weight:650;letter-spacing:-.2px;line-height:1.4;color:var(--rp-ink)}',
  '.rp-root .rp-question{margin:0 0 12px;font-size:13px;line-height:1.75;color:var(--rp-ink-2);white-space:pre-wrap}',
  '.rp-root .rp-meta{display:flex;align-items:center;gap:12px;flex-wrap:wrap;font-size:11px;color:var(--rp-ink-3)}',
  '.rp-root .rp-location{border:0;background:none;padding:0;font:inherit;font-size:11px;cursor:pointer;',
  'color:var(--rp-link);text-decoration:underline}',
  '.rp-root .rp-version-warn{padding:8px 20px;background:var(--rp-warn-bg);color:var(--rp-warn);',
  'font-size:11.5px;border-bottom:1px solid var(--dsw-alias-state-warn-secondary,#ecd9a8)}',
  '.rp-root .rp-tabs{display:flex;gap:18px;padding:0 20px;border-bottom:1px solid var(--rp-line-soft);flex-shrink:0}',
  '.rp-root .rp-tab{border:0;border-bottom:2px solid transparent;background:none;font:inherit;',
  'font-size:12.5px;color:var(--rp-ink-3);padding:9px 1px;cursor:pointer}',
  '.rp-root .rp-tab:hover{color:var(--rp-ink-2)}',
  '.rp-root .rp-tab-active{color:var(--rp-link);font-weight:650;border-bottom-color:var(--rp-link)}',
  '.rp-root .rp-body{padding:14px 20px 6px;min-width:0}',

  '.rp-root .rp-section{margin:16px 0 8px;font-size:11px;font-weight:650;letter-spacing:.5px;color:var(--rp-ink-2)}',
  '.rp-root .rp-section p{margin:4px 0;font-size:12.5px;line-height:1.75;color:var(--rp-ink-2);white-space:pre-wrap}',
  '.rp-root .rp-advice{display:flex;gap:9px;align-items:flex-start;background:var(--rp-fill-2);',
  'border:1px solid var(--rp-line-soft);border-radius:10px;padding:10px 12px;margin:4px 0 12px}',
  '.rp-root .rp-advice-icon{font-size:14px;color:var(--rp-ink-3);line-height:1.4}',
  '.rp-root .rp-advice strong{display:block;font-size:11px;color:var(--rp-ink-3);font-weight:600;letter-spacing:.4px}',
  '.rp-root .rp-advice p{margin:2px 0 0;font-size:12.5px;line-height:1.75;color:var(--rp-ink);white-space:pre-wrap}',
  '.rp-root .rp-data-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin:8px 0}',
  '.rp-root .rp-data-card{background:var(--rp-fill-2);border:1px solid var(--rp-line-soft);border-radius:10px;padding:10px 12px}',
  '.rp-root .rp-data-card small{display:block;font-size:10.5px;color:var(--rp-ink-3)}',
  '.rp-root .rp-data-card strong{display:block;font-size:18px;color:var(--rp-ink);margin:1px 0}',
  '.rp-root .rp-data-card span{display:block;font-size:10px;color:var(--rp-ink-3)}',
  '.rp-root .rp-caption{font-size:10.5px;color:var(--rp-ink-3);margin:2px 0 10px}',
  '.rp-root .rp-risk{border-left:3px solid var(--rp-warn);background:var(--rp-warn-bg);',
  'border-radius:0 8px 8px 0;padding:9px 12px;margin:12px 0}',
  '.rp-root .rp-risk p{color:var(--rp-warn)}',
  '.rp-root .rp-change{display:flex;gap:8px;align-items:flex-start;flex-wrap:wrap;margin:6px 0;font-size:12px;color:var(--rp-ink-2)}',
  '.rp-root .rp-change small{display:block;font-size:10px;color:var(--rp-ink-3)}',
  '.rp-root .rp-change p{margin:0;color:var(--rp-ink-2);white-space:pre-wrap}',
  '.rp-root .rp-change-arrow{color:var(--rp-ink-3);font-weight:700;align-self:center}',
  '.rp-root .rp-fineprint{margin:10px 0 0;font-size:10.5px;color:var(--rp-ink-3);line-height:1.7}',
  '.rp-root .rp-muted{font-size:11.5px;color:var(--rp-ink-3);line-height:1.75;margin:4px 0}',

  '.rp-root .rp-evidence{background:var(--rp-fill-2);border:1px solid var(--rp-line-soft);',
  'border-radius:9px;padding:9px 11px;margin:8px 0;font-size:12px}',
  '.rp-root .rp-evidence strong{display:block;font-size:12.5px;color:var(--rp-ink)}',
  '.rp-root .rp-evidence code{display:block;margin:2px 0 4px;font-family:var(--rp-mono);font-size:10.5px;',
  'color:var(--rp-ink-3);word-break:break-all;background:none;padding:0}',
  '.rp-root .rp-evidence small{display:block;font-size:10px;color:var(--rp-ink-3);line-height:1.65;white-space:pre-wrap}',

  '.rp-root .rp-preview{border:1px solid var(--rp-line-soft);border-radius:10px;overflow:hidden;margin:6px 0 10px}',
  '.rp-root .rp-preview-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;',
  'padding:7px 11px;background:var(--rp-fill-2);font-size:10.5px;color:var(--rp-ink-3)}',
  '.rp-root .rp-preview-head strong{font-size:12px;color:var(--rp-ink)}',
  '.rp-root .rp-doc{max-height:48vh;overflow:auto;padding:10px 12px;background:var(--rp-fill);',
  'font-size:12px;line-height:1.75;color:var(--rp-ink);min-width:0}',
  '.rp-root .rp-doc-plain{white-space:pre-wrap;word-break:break-word;margin:0;font-size:12px;line-height:1.75}',
  '.rp-root .rp-doc h3,.rp-root .rp-doc h4,.rp-root .rp-doc h5,.rp-root .rp-doc h6{',
  'margin:10px 0 4px;font-size:13px;color:var(--rp-ink)}',
  '.rp-root .rp-doc p{margin:3px 0;white-space:pre-wrap}',
  '.rp-root .rp-doc blockquote{margin:4px 0;padding-left:9px;border-left:2px solid var(--rp-line);color:var(--rp-ink-2)}',
  '.rp-root .rp-doc-pre{margin:6px 0;padding:9px 11px;background:var(--rp-code);border-radius:7px;',
  'overflow:auto;max-height:42vh;font-family:var(--rp-mono);font-size:11.5px;line-height:1.6;',
  'white-space:pre-wrap;word-break:break-word;color:var(--rp-ink)}',
  '.rp-root .rp-inline-code{font-family:var(--rp-mono);font-size:11.5px;padding:0 3px;border-radius:4px;background:var(--rp-code)}',
  '.rp-root .rp-table-wrap{overflow-x:auto;max-width:100%;margin:6px 0}',
  '.rp-root .rp-doc-table{border-collapse:collapse;font-size:11.5px}',
  '.rp-root .rp-doc-table th,.rp-root .rp-doc-table td{border:1px solid var(--rp-line-soft);',
  'padding:3px 7px;text-align:left;vertical-align:top;color:var(--rp-ink)}',
  '.rp-root .rp-doc-table th{background:var(--rp-fill-2);font-weight:600}',

  '.rp-root .rp-note-label{display:block;margin:0 0 5px;font-size:11px;font-weight:600;color:var(--rp-ink-2)}',
  '.rp-root .rp-note{width:100%;box-sizing:border-box;resize:vertical;min-height:58px;font:inherit;font-size:12px;',
  'line-height:1.6;color:var(--rp-ink);background:var(--rp-fill);border:1px solid var(--rp-line);',
  'border-radius:8px;padding:8px 10px}',
  '.rp-root .rp-actions{display:flex;gap:7px;flex-wrap:wrap;margin:10px 0 0}',
  '.rp-root .rp-actions .rp-btn{padding:7px 12px;text-align:left}',

  '.rp-root .rp-decision{margin-top:auto;padding:12px 20px 18px;border-top:1px solid var(--rp-line-soft)}',
  '.rp-root .rp-machine-strong{display:block;font-size:12px;font-weight:650;color:var(--rp-ink);margin-bottom:3px}',
  '.rp-root .rp-saved-strong{display:block;font-size:12px;font-weight:650;color:var(--rp-ok)}',
  '.rp-root .rp-saved p{margin:2px 0;font-size:11.5px;color:var(--rp-ink-2)}',
  '.rp-root .rp-saved small{font-size:10.5px;color:var(--rp-ink-3)}',
  '.rp-root .rp-facts{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0 4px}',
  '.rp-root .rp-fact{font-family:var(--rp-mono);font-size:10px;line-height:1.6;padding:2px 6px;',
  'border-radius:5px;border:1px solid var(--rp-line-soft);background:var(--rp-fill-2);color:var(--rp-ink-2)}',
  '.rp-root .rp-fact-off{color:var(--rp-warn);border-color:var(--dsw-alias-state-warn-secondary,#ecd9a8);background:var(--rp-warn-bg)}',
  '.rp-root .rp-fact-missing{color:var(--rp-ink-3)}',

  '.rp-root .rp-receipt{border:1px solid var(--rp-line-soft);border-radius:10px;padding:10px 12px;margin:9px 0;',
  'background:var(--rp-fill-2)}',
  '.rp-root .rp-receipt-top{display:flex;align-items:center;gap:6px;flex-wrap:wrap}',
  '.rp-root .rp-source{font-size:10px;line-height:1.5;border-radius:5px;padding:1px 6px;',
  'border:1px solid var(--rp-line-soft);color:var(--rp-ink-2);background:var(--rp-fill)}',
  '.rp-root .rp-source-legacy{color:var(--rp-warn);border-color:var(--dsw-alias-state-warn-secondary,#ecd9a8);background:var(--rp-warn-bg)}',
  '.rp-root .rp-source-dsh{color:var(--rp-ok);border-color:var(--dsw-alias-state-success-secondary,#bfe6cd);background:var(--rp-fill)}',
  '.rp-root .rp-source-unknown{color:var(--rp-ink-3)}',
  '.rp-root .rp-receipt h4{margin:7px 0 3px;font-size:13px;font-weight:650;color:var(--rp-ink)}',
  '.rp-root .rp-receipt-note{margin:0 0 4px;font-size:12px;color:var(--rp-ink-2);white-space:pre-wrap}',
  '.rp-root .rp-details{margin-top:7px}',
  '.rp-root .rp-details summary{cursor:pointer;font-size:10.5px;color:var(--rp-ink-3)}',
  '.rp-root .rp-json{margin:6px 0 0;padding:8px 10px;background:var(--rp-code);border-radius:7px;',
  'overflow:auto;max-height:30vh;font-family:var(--rp-mono);font-size:10.5px;line-height:1.6;',
  'white-space:pre-wrap;word-break:break-word;color:var(--rp-ink)}',

  '.rp-root .rp-empty{padding:22px 14px;text-align:center;color:var(--rp-ink-3);font-size:12px}',
  '.rp-root .rp-empty-icon{display:block;font-size:22px;margin-bottom:6px;color:var(--rp-ink-3)}',
  '.rp-root .rp-empty h3{margin:2px 0 6px;font-size:14px;color:var(--rp-ink);font-weight:650}',
  '.rp-root .rp-empty p{margin:4px 0;font-size:11.5px;color:var(--rp-ink-3);line-height:1.75}',
  '.rp-root .rp-command{display:block;margin:5px 0;font-family:var(--rp-mono);font-size:11px;',
  'background:var(--rp-code);border-radius:6px;padding:4px 8px;color:var(--rp-ink-2);word-break:break-all}',

  '.rp-root .rp-dialog-backdrop{position:fixed;inset:0;z-index:80;display:flex;align-items:center;',
  'justify-content:center;padding:22px;background:rgba(9,12,18,.42)}',
  '.rp-root .rp-dialog{width:min(560px,100%);max-height:82vh;overflow:auto;background:var(--rp-fill);',
  'border:1px solid var(--rp-line);border-radius:14px;padding:16px 18px 14px;',
  'box-shadow:0 24px 64px rgba(9,12,18,.24);color:var(--rp-ink)}',
  '.rp-root .rp-dialog-top{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}',
  '.rp-root .rp-dialog-x{border:0;background:none;font:inherit;font-size:15px;line-height:1;',
  'color:var(--rp-ink-3);cursor:pointer;padding:2px 4px}',
  '.rp-root .rp-dialog h2{margin:4px 0 6px;font-size:16px;font-weight:650;color:var(--rp-ink)}',
  '.rp-root .rp-dialog-subject{font-size:12px;color:var(--rp-ink-2);margin:0 0 6px;white-space:pre-wrap}',
  '.rp-root .rp-dialog-effect{margin:8px 0;padding:8px 10px;border-radius:8px;background:var(--rp-fill-2);',
  'font-size:11.5px;line-height:1.7;color:var(--rp-ink-2);white-space:pre-wrap}',
  '.rp-root .rp-dialog-facts{margin:10px 0 4px}',
  '.rp-root .rp-dialog-actions{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;margin-top:12px}',

  '@container (min-width:620px){',
  '.rp-root .rp-layout{display:grid;grid-template-columns:200px minmax(0,1fr)}',
  '.rp-root .rp-queue{max-height:none;border-bottom:0;border-right:1px solid var(--rp-line-soft);',
  'padding:14px 10px}',
  '.rp-root .rp-scope-actor,.rp-root .rp-scope-long{display:inline}',
  '}',
].join('');

function RPMountStyles() {
  try {
    if (typeof document === 'undefined' || !document.head) return;
    if (document.querySelector('style[data-plugin-css="' + RP_PLUGIN_TAG + '"]')) return;
    const tag = document.createElement('style');
    tag.setAttribute('data-plugin', '@local/dsh-agent-tower');
    tag.setAttribute('data-plugin-css', RP_PLUGIN_TAG);
    tag.textContent = RP_CSS;
    document.head.appendChild(tag);
  } catch (error) {
    /* 样式注入失败不应影响数据与决策通道；保持默认无样式渲染。 */
  }
}

/* ------------------------------------------------------------------ 纯工具 --
 * 不依赖 React 的小函数，单独放在这里方便直接用 node 断言（见自测）。 */

function RPItems(state) {
  return state && Array.isArray(state.items) ? state.items.filter((item) => item && typeof item === 'object') : [];
}

function RPIsMachine(item) {
  return !!(item && item.machine === true);
}

function RPItemById(items, id) {
  return items.find((item) => item.id === id) || null;
}

function RPStatusOf(item) {
  const raw = item && item.status ? String(item.status) : 'unknown';
  const map = {
    pending: '待你评阅',
    recorded: '意见已记录',
    deferred: '已暂缓',
    'agent-work': '待机器复测',
    'source-missing': '材料不全',
    unknown: '状态未知',
  };
  return { key: raw, label: map[raw] || '状态未知' };
}

function RPActions(item) {
  const raw = item && Array.isArray(item.actions) ? item.actions : [];
  return raw
    .map((action) => {
      if (typeof action === 'string') return { id: action, label: action, requiresNote: action === 'request-changes' };
      if (!action || !action.id) return null;
      return {
        id: String(action.id),
        label: String(action.label || action.id),
        requiresNote: action.requiresNote === true || action.id === 'request-changes',
      };
    })
    .filter(Boolean);
}

function RPEvidence(item) {
  return item && Array.isArray(item.evidence) ? item.evidence.filter((entry) => entry && entry.id) : [];
}

function RPEvidenceLabel(entry) {
  if (!entry) return '未命名材料';
  return String(entry.label || entry.title || entry.id || '未命名材料');
}

function RPDefaultPreviewId(item) {
  if (!item) return null;
  if (item.preview) return String(item.preview);
  const evidence = RPEvidence(item);
  const available = evidence.find((entry) => entry.available !== false);
  if (available) return available.id;
  return evidence.length ? evidence[0].id : null;
}

function RPDate(value) {
  if (!value) return '尚未采集';
  try {
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return String(value);
    return parsed.toLocaleString('zh-CN', { hour12: false });
  } catch (error) {
    return String(value);
  }
}

function RPPrefix(value) {
  const text = String(value || '');
  if (!text) return '未标注';
  return text.length > 12 ? text.slice(0, 12) + '…' : text;
}

function RPNumber(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  try {
    return value.toLocaleString('zh-CN', { maximumFractionDigits: 2 });
  } catch (error) {
    return String(value);
  }
}

function RPFailCode(error) {
  if (!error) return '';
  const raw = error.code || error.error || '';
  if (raw) return String(raw);
  const status = typeof error.status === 'number' ? error.status : null;
  if (status === 409) return 'stale-version';
  return '';
}

function RPFailStatus(error) {
  if (!error) return null;
  if (typeof error.status === 'number') return error.status;
  if (typeof error.statusCode === 'number') return error.statusCode;
  return null;
}

function RPFailText(error) {
  if (!error) return '操作失败';
  const message = error.message || error.error || '';
  return message ? String(message) : '操作失败';
}

/* 409 的两种命名都要认：契约是 stale-version；4173 与现行 Host 用 version_changed。
 * 只要 HTTP 409 也一律按「材料已更新」处理，避免把版本冲突当成网络失败。 */
function RPIsStaleFailure(error) {
  const code = RPFailCode(error).toLowerCase();
  return (
    code === 'stale-version' ||
    code === 'version_changed' ||
    code.indexOf('stale') >= 0 ||
    RPFailStatus(error) === 409
  );
}

/* 提交适配器调用：契约形态是 5~6 个位置参数。若上层适配器只接受单一请求体对象
 * （例如把只收 input 的 submitDecision 直接接进面板），会在 400 invalid_input 立刻失败——
 * 此时用**同一个 requestId** 重试对象形态：不新建决定，幂等键不变，也不会绕过版本锚。
 * 首选仍是由上层提供契约形态的 onDecide；这段只作兼容兜底。 */
async function RPInvokeDecide(decide, request) {
  const positional = () =>
    decide(
      request.itemId,
      request.decisionId,
      request.note,
      request.version,
      request.requestId,
      request.expectedReceiptId,
    );
  try {
    return await positional();
  } catch (error) {
    const code = RPFailCode(error).toLowerCase();
    const status = RPFailStatus(error);
    if (!(code === 'invalid_input' || status === 400)) throw error;
    return decide({
      itemId: request.itemId,
      decision: request.decisionId,
      note: request.note,
      version: request.version,
      requestId: request.requestId,
      expectedReceiptId: request.expectedReceiptId,
    });
  }
}

function RPNewRequestId() {
  try {
    const host = typeof crypto !== 'undefined' ? crypto : typeof window !== 'undefined' ? window.crypto : null;
    if (host && typeof host.randomUUID === 'function') return host.randomUUID();
  } catch (error) {
    /* 落到下面的十六进制兜底 */
  }
  const hex = '0123456789abcdef';
  let out = '';
  for (let index = 0; index < 32; index += 1) out += hex[Math.floor(Math.random() * 16)];
  return [out.slice(0, 4), out.slice(4, 8), out.slice(8, 12), out.slice(12, 16), out.slice(16)].join('-');
}

function RPJsonText(value) {
  try {
    return JSON.stringify(value, null, 2);
  } catch (error) {
    return '回执内容无法序列化，请回到宿主状态面板查看原始记录。';
  }
}

function RPReceipts(state) {
  return state && Array.isArray(state.receipts) ? state.receipts.filter((row) => row && typeof row === 'object') : [];
}

function RPReceiptSource(receipt, state) {
  const row = receipt || {};
  const raw = String(row.source || row.origin || row.store || row.bridge || row.kindSource || '').toLowerCase();
  if (row.legacy === true || raw.includes('legacy') || raw.includes('4173') || raw.includes('review-data')) {
    return { key: 'legacy', label: '4173 历史意见（只读）' };
  }
  if (raw.includes('dsh') || raw.includes('3092') || raw.includes('plugin') || raw.includes('host') || raw.includes('portable')) {
    return { key: 'dsh', label: '3092 插件意见' };
  }
  const receipts = RPReceipts(state);
  const legacyCount = state && typeof state.legacyReceiptCount === 'number' ? state.legacyReceiptCount : null;
  const dshCount = state && typeof state.dshReceiptCount === 'number' ? state.dshReceiptCount : null;
  if (receipts.length > 0 && legacyCount !== null && dshCount !== null) {
    if (legacyCount === receipts.length && dshCount === 0) return { key: 'legacy', label: '4173 历史意见（只读）' };
    if (dshCount === receipts.length && legacyCount === 0) return { key: 'dsh', label: '3092 插件意见' };
  }
  return { key: 'unknown', label: '来源未标注' };
}

function RPScopeFacts(receipt) {
  const row = receipt || {};
  const facts = [
    ['scope', row.scope, '意见范围'],
    ['delivery', row.delivery, '投递状态'],
    ['executionAuthorized', row.executionAuthorized, '执行授权'],
  ];
  const nodes = facts.map(([key, value, meaning]) => {
    const missing = value === undefined || value === null;
    const text = key + '=' + (missing ? '未标注' : String(value)) + '（' + meaning + '）';
    const className =
      'rp-fact' + (value === false ? ' rp-fact-off' : '') + (missing ? ' rp-fact-missing' : '');
    return RPh('span', { key, className }, text);
  });
  const missing = facts.some(([, value]) => value === undefined || value === null);
  nodes.push(
    RPh(
      'span',
      { key: 'rp-facts-note', className: 'rp-fact rp-fact-missing' },
      missing ? '回执缺少范围/投递/授权标注，不能当作授权或已送达凭据。' : '仅本机意见：未同步执行方，不构成任何授权。',
    ),
  );
  return RPh('div', { className: 'rp-facts' }, nodes);
}

/* ------------------------------------------------------------ 只读文本渲染 --
 * 动态材料一律走 React 文本节点：不拼接、不注入任何原始 HTML 字符串。 */

function RPInline(text, base) {
  const raw = String(text == null ? '' : text);
  const parts = raw.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  const nodes = [];
  for (let index = 0; index < parts.length; index += 1) {
    const part = parts[index];
    if (!part) continue;
    const key = base + '-' + index;
    if (part.length > 4 && part.slice(0, 2) === '**' && part.slice(-2) === '**') {
      nodes.push(RPh('strong', { key }, part.slice(2, -2)));
    } else if (part.length > 2 && part.charAt(0) === '`' && part.charAt(part.length - 1) === '`') {
      nodes.push(RPh('code', { key, className: 'rp-inline-code' }, part.slice(1, -1)));
    } else {
      nodes.push(part);
    }
  }
  return nodes;
}

function RPRenderMarkdown(text) {
  const lines = String(text == null ? '' : text).split(/\r?\n/);
  const nodes = [];
  let fenced = false;
  let codeLines = [];
  let tableRows = [];

  const flushCode = () => {
    if (!codeLines.length) return;
    nodes.push(RPh('pre', { key: 'pre-' + nodes.length, className: 'rp-doc-pre' }, codeLines.join('\n')));
    codeLines = [];
  };
  const flushTable = () => {
    if (!tableRows.length) return;
    const head = tableRows.length > 1 ? RPh('thead', null, tableRows[0]) : null;
    const bodyRows = tableRows.length > 1 ? tableRows.slice(1) : tableRows;
    nodes.push(
      RPh(
        'div',
        { key: 'tw-' + nodes.length, className: 'rp-table-wrap' },
        RPh('table', { className: 'rp-doc-table' }, head, RPh('tbody', null, bodyRows)),
      ),
    );
    tableRows = [];
  };

  lines.forEach((line, index) => {
    const trimmed = line.trim();
    if (trimmed.slice(0, 3) === '```') {
      if (fenced) {
        flushCode();
        fenced = false;
      } else {
        flushTable();
        fenced = true;
        codeLines = [];
      }
      return;
    }
    if (fenced) {
      codeLines.push(line);
      return;
    }
    if (trimmed.charAt(0) === '|') {
      if (/^\|[\s:|\-]+\|\s*$/.test(trimmed)) return;
      const cells = trimmed.replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim());
      const header = tableRows.length === 0;
      tableRows.push(
        RPh(
          'tr',
          { key: 'tr-' + index },
          cells.map((cell, cellIndex) =>
            RPh(header ? 'th' : 'td', { key: 'cell-' + index + '-' + cellIndex }, RPInline(cell, 'cell-' + index + '-' + cellIndex)),
          ),
        ),
      );
      return;
    }
    flushTable();
    if (!trimmed || /^---+$/.test(trimmed)) return;
    const heading = /^(#{1,6})\s+(.*)/.exec(line);
    if (heading) {
      const level = Math.min(6, Math.max(3, heading[1].length + 2));
      nodes.push(RPh('h' + level, { key: 'h-' + index }, RPInline(heading[2], 'h-' + index)));
      return;
    }
    if (trimmed.charAt(0) === '>') {
      nodes.push(
        RPh('blockquote', { key: 'q-' + index }, RPInline(trimmed.replace(/^>\s?/, ''), 'q-' + index)),
      );
      return;
    }
    nodes.push(RPh('p', { key: 'p-' + index }, RPInline(line, 'p-' + index)));
  });

  flushTable();
  if (fenced) flushCode();
  return nodes;
}

/* 判断材料该用 Markdown 排版还是原样文本（pre）。
 * 依据顺序：证据条目的真实 path → 响应里的 path/label/id → 文本内容特征。
 * 响应契约是 { id,label,text,... }（不一定带 path），所以必须允许由证据 entry 补充。 */
function RPIsMarkdownSource(source, sourceId, evidenceEntry) {
  const sourceLike = source && typeof source === 'object' ? source : {};
  const entry = evidenceEntry && typeof evidenceEntry === 'object' ? evidenceEntry : {};
  const probe = String(
    entry.path || sourceLike.path || sourceLike.label || sourceLike.title || sourceLike.id || sourceId || '',
  );
  if (/\.(md|markdown|mdx)(\b|$)/i.test(probe)) return true;
  if (/\.(py|csv|json|jsonl|log|txt|yml|yaml|sh|mjs|cjs|ts|js|html|htm|xml|sql|ini|cfg|toml)(\b|$)/i.test(probe)) {
    return false;
  }
  const body = String(sourceLike.text || '');
  return /(^|\n)\s{0,3}#{1,6}\s|(^|\n)\s*\|\s*[^|\n]+\|\s*\n\s*\|\s*[:-]|\*\*[^*\n]+\*\*/m.test(body);
}

/* --------------------------------------------------------------- 主组件 ---- */

function ReviewPanel(props) {
  const React = RPReact;
  const h = RPh;
  const options = props || {};
  const state = options.state || null;

  React.useEffect(() => {
    RPMountStyles();
  }, []);

  const items = RPItems(state);
  const humanItems = items.filter((item) => !RPIsMachine(item));
  const machineItems = items.filter((item) => RPIsMachine(item));
  const receipts = RPReceipts(state);
  const pendingCount = humanItems.filter((item) => RPStatusOf(item).key === 'pending').length;
  const receiptCount = state && typeof state.receiptCount === 'number' ? state.receiptCount : receipts.length;
  const legacyCount = state && typeof state.legacyReceiptCount === 'number' ? state.legacyReceiptCount : null;
  const dshCount = state && typeof state.dshReceiptCount === 'number' ? state.dshReceiptCount : null;
  const offline = !state;
  const stale = !!state && !!options.error;
  const modeMismatch = !!state && !!state.mode && state.mode !== 'local-review';
  const staleBlocked = stale || modeMismatch;
  const loading = options.loading === true;

  const [selectedId, setSelectedId] = React.useState(null);
  const [tab, setTab] = React.useState('summary');
  const [sourceId, setSourceId] = React.useState(null);
  const [notes, setNotes] = React.useState({});
  const [confirm, setConfirm] = React.useState(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [message, setMessage] = React.useState(null);
  const [preview, setPreview] = React.useState(null);

  const submittingRef = React.useRef(false);
  const previewSeq = React.useRef(0);
  const dialogRef = React.useRef(null);
  const loadSourceRef = React.useRef(options.onLoadSource);
  const decideRef = React.useRef(options.onDecide);
  const refreshRef = React.useRef(options.onRefresh);
  const focusTowerRef = React.useRef(options.onFocusTower);
  loadSourceRef.current = options.onLoadSource;
  decideRef.current = options.onDecide;
  refreshRef.current = options.onRefresh;
  focusTowerRef.current = options.onFocusTower;

  const historyMode = selectedId === '__history';
  const selectedItem = historyMode
    ? null
    : RPItemById(items, selectedId) ||
      humanItems.find((item) => RPStatusOf(item).key === 'pending') ||
      humanItems[0] ||
      machineItems[0] ||
      null;
  const selectedKey = selectedItem ? selectedItem.id : null;
  const selectedVersion = selectedItem ? selectedItem.version : null;

  const refresh = () => {
    if (typeof refreshRef.current === 'function') refreshRef.current();
  };

  const select = (itemId) => {
    setSelectedId(itemId);
    setTab('summary');
    setSourceId(null);
    setPreview(null);
    setMessage(null);
  };

  const showHistory = () => {
    setSelectedId('__history');
    setSourceId(null);
    setPreview(null);
    setMessage(null);
  };

  const changeTab = (nextTab, nextSourceId) => {
    setTab(nextTab);
    setSourceId(nextSourceId === undefined ? null : nextSourceId);
    setPreview(null);
    setMessage(null);
  };

  const locate = (item) => {
    if (!item) return;
    if (typeof focusTowerRef.current === 'function') {
      try {
        focusTowerRef.current(item.tower, item.floor);
        setMessage({ tone: 'info', text: '已定位到场景示意位置；没有切换身份或执行任务。' });
      } catch (error) {
        setMessage({ tone: 'error', text: '场景定位失败：' + RPFailText(error) });
      }
    }
    /* 宿主未接入页内定位：静默忽略，不伪造跳转。 */
  };

  const closeConfirm = () => {
    if (submittingRef.current) return;
    setConfirm(null);
  };

  const openConfirm = (item, action) => {
    if (!item || !action) return;
    if (submittingRef.current) return;
    if (staleBlocked) {
      setMessage({
        tone: 'warn',
        text: stale
          ? '连接中断：当前显示的是上次快照，不能据此提交意见。请先刷新，恢复后再决定。'
          : '服务返回的模式与本机评阅不一致，已转为只读展示；不能提交。',
      });
      return;
    }
    if (item.available === false) {
      setMessage({ tone: 'warn', text: '必要材料缺失，决定按钮已停用。请先刷新材料。' });
      return;
    }
    const note = String(notes[item.id] || '').trim();
    if (action.requiresNote && note.length < 2) {
      setMessage({ tone: 'error', text: '请补充一句：需要修改或核查什么？' });
      const noteNode = typeof document !== 'undefined' ? document.getElementById('rp-note') : null;
      if (noteNode && typeof noteNode.focus === 'function') noteNode.focus();
      return;
    }
    setMessage(null);
    setConfirm({
      requestId: RPNewRequestId(),
      itemId: item.id,
      version: item.version,
      decisionId: action.id,
      label: action.label,
      shortTitle: item.shortTitle || item.title || item.id,
      consequence: item.consequence || '',
      note,
      expectedReceiptId: item.latestReceipt && item.latestReceipt.id ? item.latestReceipt.id : null,
    });
  };

  const submit = async () => {
    if (!confirm) return;
    if (submittingRef.current) return;
    const request = confirm;
    const decide = decideRef.current;
    if (typeof decide !== 'function') {
      setConfirm(null);
      setMessage({ tone: 'error', text: '数据桥未接入决策接口，意见没有提交，也未伪造成功。' });
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    setMessage(null);
    try {
      const result = await RPInvokeDecide(decide, request);
      const receipt = result && result.receipt ? result.receipt : result;
      setConfirm(null);
      setNotes((previous) => {
        const next = { ...previous };
        delete next[request.itemId];
        return next;
      });
      const mismatched =
        !receipt ||
        typeof receipt !== 'object' ||
        (receipt.itemId !== undefined && receipt.itemId !== request.itemId) ||
        (receipt.version !== undefined && receipt.version !== request.version);
      if (mismatched) {
        setMessage({
          tone: 'warn',
          text: '回执与本次决定不匹配，需人工检查本地记录；已刷新状态，请核对回执后再操作。',
        });
      } else {
        setMessage({ tone: 'ok', text: '意见已保存到本机。ZCode 尚未接入，不会自动开工。' });
      }
      refresh();
    } catch (error) {
      setConfirm(null);
      if (RPIsStaleFailure(error)) {
        setMessage({
          tone: 'warn',
          text: '材料已更新，旧意见不套用当前材料。已刷新，请重新查看后再决定。',
        });
      } else {
        setMessage({
          tone: 'error',
          text:
            RPFailText(error) +
            '（状态可能未知；请先刷新回执核对，不要重复创建决定。）',
        });
      }
      if (RPIsStaleFailure(error) || !state) refresh();
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  /* 确认对话：打开即聚焦、Escape 取消、关闭后焦点回退。 */
  const dialogOpen = !!confirm;
  React.useEffect(() => {
    if (!dialogOpen) return undefined;
    if (typeof document === 'undefined') return undefined;
    const previous = document.activeElement;
    const node = dialogRef.current;
    const initial =
      node && typeof node.querySelector === 'function'
        ? node.querySelector('[data-rp-initial-focus]') || node
        : null;
    if (initial && typeof initial.focus === 'function') initial.focus();
    const onKeyDown = (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      if (!submittingRef.current) setConfirm(null);
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      if (previous && typeof previous.focus === 'function') {
        try {
          previous.focus();
        } catch (error) {
          /* 焦点回退失败可忽略 */
        }
      }
    };
  }, [dialogOpen]);

  /* 材料预览：只读、序号防竞态、按 item.version 重新锚定。 */
  React.useEffect(() => {
    if (tab !== 'preview' || !selectedItem) {
      setPreview(null);
      return undefined;
    }
    const id = sourceId || RPDefaultPreviewId(selectedItem);
    if (!id) {
      setPreview({ status: 'empty', sourceId: null, label: '没有可预览的材料' });
      return undefined;
    }
    const evidence = RPEvidence(selectedItem).find((entry) => entry.id === id) || null;
    const label = RPEvidenceLabel(evidence || { id });
    if (evidence && evidence.available === false) {
      setPreview({
        status: 'unavailable',
        sourceId: id,
        label,
        error: evidence.error || '此材料当前不可读',
      });
      return undefined;
    }
    if (typeof loadSourceRef.current !== 'function') {
      setPreview({
        status: 'empty',
        sourceId: id,
        label,
        error: '数据桥未接入材料预览接口',
      });
      return undefined;
    }
    const sequence = previewSeq.current + 1;
    previewSeq.current = sequence;
    setPreview({ status: 'loading', sourceId: id, label });
    Promise.resolve()
      .then(() => loadSourceRef.current(id))
      .then((result) => {
        if (previewSeq.current !== sequence) return;
        const payload = result && typeof result === 'object' ? result : {};
        setPreview({
          status: 'ready',
          sourceId: id,
          label: payload.label || payload.title || label,
          data: payload,
        });
      })
      .catch((error) => {
        if (previewSeq.current !== sequence) return;
        setPreview({ status: 'error', sourceId: id, label, error: RPFailText(error) });
      });
    return undefined;
  }, [tab, selectedKey, selectedVersion, sourceId]);

  const renderStatus = (item) => {
    const status = RPStatusOf(item);
    return h('span', { className: 'rp-status rp-status-' + status.key }, status.label);
  };

  const renderQueueCard = (item) => {
    const active = selectedItem && selectedItem.id === item.id;
    return h(
      'button',
      {
        key: 'queue-' + item.id,
        type: 'button',
        className: 'rp-qcard' + (active ? ' rp-qcard-selected' : ''),
        'aria-pressed': active,
        onClick: () => select(item.id),
      },
      h(
        'span',
        { className: 'rp-qcard-top' },
        h('span', { className: 'rp-qicon', 'aria-hidden': 'true' }, item.icon || '·'),
        renderStatus(item),
      ),
      h('strong', { className: 'rp-qtitle' }, item.shortTitle || item.title || item.id),
      h('small', { className: 'rp-qloc' }, item.location || '位置未标注'),
    );
  };

  const renderFacts = (receipt) => RPScopeFacts(receipt);

  const renderSavedReceipt = (receipt) => {
    const source = RPReceiptSource(receipt, state);
    return h(
      'div',
      { className: 'rp-saved', key: 'saved' },
      h('strong', { className: 'rp-saved-strong' }, '✓ 意见已保存到本机'),
      h('p', {}, (receipt.decisionLabel || receipt.decision || '意见') + ' · ' + RPDate(receipt.at)),
      h('small', {}, '尚未送达 ZCode；不会将任务标记为执行完成。'),
      h(
        'div',
        { className: 'rp-facts-row' },
        h('span', { className: 'rp-source rp-source-' + source.key }, source.label),
        h('span', { className: 'rp-fact' }, '材料版本 ' + RPPrefix(receipt.version)),
      ),
      renderFacts(receipt),
      h('button', { type: 'button', className: 'rp-link-btn', onClick: showHistory }, '查看这次回执 ↗'),
    );
  };

  const renderSummary = (item) => {
    const nodes = [];
    if (item.recommendation) {
      nodes.push(
        h(
          'div',
          { className: 'rp-advice', key: 'advice' },
          h('span', { className: 'rp-advice-icon', 'aria-hidden': 'true' }, '◌'),
          h('div', {}, h('strong', {}, '判断建议'), h('p', {}, item.recommendation)),
        ),
      );
    }
    if (Array.isArray(item.summary) && item.summary.length) {
      nodes.push(
        h(
          'div',
          { className: 'rp-data-grid', key: 'summary' },
          item.summary.map((row, index) =>
            h(
              'div',
              { className: 'rp-data-card', key: 'summary-' + index },
              h('small', {}, row.store || '未标注门店'),
              h('strong', {}, RPNumber(row.amount)),
              h(
                'span',
                {},
                row.days === row.expectedDays
                  ? row.days + '/' + (row.expectedDays || 7) + ' 天 · 原始数据合计'
                  : String(row.days) + ' 天 · 仅为部分小计',
              ),
            ),
          ),
        ),
        h('p', { className: 'rp-caption', key: 'summary-caption' }, '来自材料元数据的即时展示，不表示商业结果或整份报告已验收。'),
      );
    }
    if (Array.isArray(item.comparison) && item.comparison.length) {
      nodes.push(
        h(
          'section',
          { className: 'rp-section', key: 'comparison' },
          h('h4', { className: 'rp-section-title' }, '变化在哪里'),
          item.comparison.map((row, index) =>
            h(
              'div',
              { className: 'rp-change', key: 'change-' + index },
              h('div', {}, h('small', {}, '之前'), h('p', {}, row.before || '未标注')),
              h('span', { className: 'rp-change-arrow', 'aria-hidden': 'true' }, '→'),
              h('div', {}, h('small', {}, '建议试用'), h('p', {}, row.after || '未标注')),
            ),
          ),
        ),
      );
    }
    if (item.caution) {
      nodes.push(
        h(
          'section',
          { className: 'rp-section rp-risk', key: 'risk' },
          h('h4', { className: 'rp-section-title' }, RPIsMachine(item) ? '需要补齐的验证' : '先看清边界'),
          h('p', {}, item.caution),
        ),
      );
    }
    if (item.consequence) {
      nodes.push(
        h(
          'section',
          { className: 'rp-section', key: 'consequence' },
          h('h4', { className: 'rp-section-title' }, RPIsMachine(item) ? '后续入口' : '作出决定后，会发生什么'),
          h('p', {}, item.consequence),
        ),
      );
    }
    if (Array.isArray(item.checks) && item.checks.length) {
      nodes.push(
        h(
          'section',
          { className: 'rp-section', key: 'checks' },
          h('h4', { className: 'rp-section-title' }, '证据口径'),
          item.checks.map((check, index) => h('p', { key: 'check-' + index }, '· ' + check)),
        ),
      );
    }
    nodes.push(
      h(
        'button',
        { type: 'button', className: 'rp-link-btn', key: 'to-preview', onClick: () => changeTab('preview') },
        '打开原始产物预览 ↗',
      ),
    );
    return nodes;
  };

  const renderPreview = (item) => {
    if (!preview) {
      return h('div', { className: 'rp-preview' }, h('article', { className: 'rp-doc' }, '读取真实材料中…'));
    }
    const targetId = preview.sourceId || RPDefaultPreviewId(item);
    const evidence = RPEvidence(item).find((entry) => entry.id === targetId) || null;
    const sourceLabel = preview.label || RPEvidenceLabel(evidence || { id: targetId });
    const data = preview.data || null;
    const sha = data && data.sha256 ? String(data.sha256) : evidence && evidence.sha256 ? String(evidence.sha256) : '';
    const head = h(
      'div',
      { className: 'rp-preview-head' },
      h('strong', {}, sourceLabel),
      h('small', {}, '原件 · SHA-256 ' + (sha ? RPPrefix(sha) : '未标注')),
    );
    const content = [];
    if (preview.status === 'loading') {
      content.push(h('article', { className: 'rp-doc', key: 'loading' }, '读取真实材料中…'));
    } else if (preview.status === 'unavailable') {
      content.push(
        h('p', { className: 'rp-msg rp-msg-warn', key: 'unavailable' }, '此材料当前不可读，未替换成示例内容。' + (preview.error ? '（' + preview.error + '）' : '')),
      );
    } else if (preview.status === 'error') {
      content.push(
        h('p', { className: 'rp-msg rp-msg-warn', key: 'error' }, '读取失败：' + (preview.error || '未知原因') + '。未替换成示例内容。'),
      );
    } else if (preview.status === 'empty') {
      content.push(h('p', { className: 'rp-muted', key: 'empty' }, (preview.error || '没有可预览的材料内容。') + ' 未替换成示例内容。'));
    } else if (data && typeof data.text === 'string' && data.text.length) {
      const meta = '更新 ' + RPDate(data.modifiedAt || (evidence && evidence.modifiedAt)) + (data.bytes ? ' · ' + data.bytes + ' 字节' : '');
      content.push(h('small', { className: 'rp-caption', key: 'meta' }, meta));
      if (RPIsMarkdownSource(data, targetId, evidence)) {
        content.push(h('div', { className: 'rp-doc', key: 'doc' }, RPRenderMarkdown(data.text)));
      } else {
        content.push(h('pre', { className: 'rp-doc rp-doc-pre', key: 'doc' }, data.text));
      }
      if (data.truncated) {
        content.push(h('small', { className: 'rp-caption', key: 'truncated' }, '材料较长，以上为截断展示；完整内容请回原始材料核对。'));
      }
    } else {
      content.push(h('p', { className: 'rp-muted', key: 'notext' }, '材料没有可预览的文本内容。未替换成示例内容。'));
    }
    const back = sourceId
      ? h(
          'button',
          { type: 'button', className: 'rp-link-btn', key: 'back', onClick: () => changeTab('evidence') },
          '← 返回证据列表',
        )
      : null;
    return h('div', {}, head, back ? h('div', { className: 'rp-caption' }, back) : null, h('div', { className: 'rp-preview' }, content));
  };

  const renderEvidence = (item) => {
    const entries = RPEvidence(item);
    const nodes = [
      h(
        'p',
        { className: 'rp-muted', key: 'intro' },
        '以下材料来自当前工作目录的固定白名单。只读预览，不扫描其他目录。',
      ),
    ];
    if (!entries.length) {
      nodes.push(h('p', { className: 'rp-muted', key: 'none' }, '此事项没有登记证据材料。'));
    }
    entries.forEach((entry) => {
      const available = entry.available !== false;
      nodes.push(
        h(
          'div',
          { className: 'rp-evidence', key: 'evidence-' + entry.id },
          h('strong', {}, RPEvidenceLabel(entry)),
          h('code', {}, entry.path || entry.id),
          h(
            'small',
            {},
            available
              ? '更新：' + RPDate(entry.modifiedAt) + '\nSHA-256 ' + (entry.sha256 ? RPPrefix(entry.sha256) : '未标注') + (entry.bytes ? ' · ' + entry.bytes + ' 字节' : '')
              : entry.error || '材料当前不可读',
          ),
          available
            ? h(
                'button',
                { type: 'button', className: 'rp-link-btn', style: { marginTop: '4px' }, onClick: () => changeTab('preview', entry.id) },
                '在此预览',
              )
            : null,
        ),
      );
    });
    nodes.push(
      h('small', { className: 'rp-snapshot', key: 'version' }, '决策快照版本\n' + (item.version || '未标注')),
    );
    return nodes;
  };

  const renderDecision = (item) => {
    const latest = item.latestReceipt || null;
    const canDecide = !RPIsMachine(item) && (!latest || latest.decision === 'defer');
    const actions = canDecide ? RPActions(item) : [];
    const noteValue = String(notes[item.id] || '');
    const disabled = staleBlocked || submitting || item.available === false || (actions.length === 0 && !RPIsMachine(item));

    const blocks = [];
    if (latest) blocks.push(renderSavedReceipt(latest));
    if (RPIsMachine(item)) {
      blocks.push(h('strong', { className: 'rp-machine-strong', key: 'machine' }, '这不是一项人工审批'));
      blocks.push(
        h(
          'p',
          { className: 'rp-muted', key: 'machine-note' },
          '请执行方继续修复并提供复测回执；本页不会伪装成已经通知它，也没有批准按钮。',
        ),
      );
      return h('div', { className: 'rp-decision', key: 'decision' }, blocks);
    }
    if (canDecide && actions.length) {
      blocks.push(
        h('label', { className: 'rp-note-label', key: 'note-label', htmlFor: 'rp-note' }, '补充一句（退回时必填）'),
      );
      blocks.push(
        h('textarea', {
          key: 'note',
          id: 'rp-note',
          className: 'rp-note',
          rows: 2,
          maxLength: 2000,
          placeholder: '例如：认可计算部分，促销出处补齐后再定稿。',
          value: noteValue,
          onChange: (event) => {
            const next = event.target.value;
            setNotes((previous) => ({ ...previous, [item.id]: next }));
          },
        }),
      );
      blocks.push(
        h(
          'div',
          { className: 'rp-actions', key: 'actions' },
          actions.map((action, index) =>
            h(
              'button',
              {
                key: 'action-' + action.id,
                type: 'button',
                className:
                  'rp-btn' +
                  (index === 0 ? ' rp-btn-primary' : '') +
                  (index > 0 && index < 2 ? ' rp-btn-secondary' : ''),
                'data-decision': action.id,
                disabled,
                onClick: () => openConfirm(item, action),
              },
              action.label,
            ),
          ),
        ),
      );
      blocks.push(
        h(
          'p',
          { className: 'rp-fineprint', key: 'fineprint' },
          '保存的是本次评阅意见，不是组织授权或正式验收。',
        ),
      );
    }
    if (item.available === false) {
      blocks.push(
        h('p', { className: 'rp-version-warn', key: 'unavailable' }, '必要材料缺失，决定按钮已停用。请先刷新材料。'),
      );
    }
    if (stale) {
      blocks.push(
        h(
          'p',
          { className: 'rp-version-warn', key: 'stale' },
          '连接中断：当前卡片是上次快照，不能据此提交。刷新成功后才恢复提交。',
        ),
      );
    }
    if (modeMismatch) {
      blocks.push(
        h(
          'p',
          { className: 'rp-version-warn', key: 'mode' },
          '服务返回的模式不是 local-review，已按只读展示，不提交意见。',
        ),
      );
    }
    if (!latest && !canDecide) {
      blocks.push(
        h('p', { className: 'rp-muted', key: 'no-actions' }, '此事项当前没有可提交的决策动作。'),
      );
    }
    return h('div', { className: 'rp-decision', key: 'decision' }, blocks);
  };

  const renderItemDetail = (item) => {
    const latest = item.latestReceipt || null;
    const previous = item.previousVersionReceipt || null;
    const tabs = [
      ['summary', '决策摘要'],
      ['preview', '产物预览'],
      ['evidence', '证据与原文'],
    ];
    const body =
      tab === 'preview' ? renderPreview(item) : tab === 'evidence' ? renderEvidence(item) : renderSummary(item);
    return h(
      'div',
      { className: 'rp-detail', key: 'detail' },
      h(
        'div',
        { className: 'rp-detail-head' },
        h(
          'div',
          { className: 'rp-tags' },
          h('span', { className: 'rp-type' }, item.category || '评阅事项'),
          renderStatus(item),
        ),
        h('h3', { className: 'rp-detail-title' }, item.title || item.shortTitle || item.id),
        item.question ? h('p', { className: 'rp-question' }, item.question) : null,
        h(
          'div',
          { className: 'rp-meta' },
          h('span', { className: 'rp-asker' }, item.asker || '提交方未标注'),
          item.location
            ? h(
                'button',
                { type: 'button', className: 'rp-location', onClick: () => locate(item) },
                '⌖ ' + item.location,
              )
            : null,
        ),
      ),
      previous && !latest
        ? h(
            'p',
            { className: 'rp-version-warn', key: 'prev' },
            '材料已更新。上一版本有评阅记录，但不会自动套用到此版本。',
          )
        : null,
      h(
        'div',
        { className: 'rp-tabs', role: 'tablist', 'aria-label': '评阅视图' },
        tabs.map(([key, label]) =>
          h(
            'button',
            {
              key,
              type: 'button',
              role: 'tab',
              'aria-selected': tab === key,
              className: 'rp-tab' + (tab === key ? ' rp-tab-active' : ''),
              onClick: () => changeTab(key),
            },
            label,
          ),
        ),
      ),
      h('div', { className: 'rp-body' }, body),
      renderDecision(item),
    );
  };

  const renderHistory = () => {
    const list = receipts;
    const head = h(
      'div',
      { className: 'rp-detail-head', key: 'head' },
      h('div', { className: 'rp-tags' }, h('span', { className: 'rp-type' }, '可回读的记录')),
      h('h3', { className: 'rp-detail-title' }, '本地意见回执'),
      h(
        'p',
        { className: 'rp-question' },
        '刷新后仍可读取。每条回执属于当时的材料版本；此处只读展示，不提供再次提交入口，也不代表正式授权或 Agent 已收到。',
      ),
      h(
        'div',
        { className: 'rp-facts' },
        h('span', { className: 'rp-fact' }, '回执总数 ' + receiptCount),
        legacyCount === null ? null : h('span', { className: 'rp-fact' }, '4173 历史 ' + legacyCount),
        dshCount === null ? null : h('span', { className: 'rp-fact' }, '3092 插件 ' + dshCount),
        legacyCount === null && dshCount === null
          ? h('span', { className: 'rp-fact rp-fact-missing' }, '来源分组未由数据桥标注')
          : null,
      ),
    );
    const body = [];
    if (!list.length) {
      body.push(h('div', { className: 'rp-empty', key: 'empty' }, '还没有意见回执。你可以先预览产物，再作决定。'));
    }
    list.forEach((receipt, index) => {
      const source = RPReceiptSource(receipt, state);
      body.push(
        h(
          'section',
          { className: 'rp-receipt', key: 'receipt-' + (receipt.id || index) },
          h(
            'div',
            { className: 'rp-receipt-top' },
            h('span', { className: 'rp-status rp-status-recorded' }, '本机已保存 · 未同步执行方'),
            h('span', { className: 'rp-source rp-source-' + source.key }, source.label),
          ),
          h('h4', {}, (receipt.title || receipt.itemId || '未标注事项') + ' · ' + (receipt.decisionLabel || receipt.decision || '意见')),
          h('p', { className: 'rp-receipt-note' }, receipt.note || '未附补充意见'),
          h(
            'small',
            { className: 'rp-muted' },
            RPDate(receipt.at) + ' · 材料版本 ' + RPPrefix(receipt.version) + (receipt.itemId ? ' · 事项 ' + receipt.itemId : ''),
          ),
          renderFacts(receipt),
          Array.isArray(receipt.evidence) && receipt.evidence.length
            ? h(
                'small',
                { className: 'rp-muted' },
                '锚定材料：' +
                  receipt.evidence
                    .map((entry) => (entry.id || entry.path || '未标注') + ' ' + RPPrefix(entry.sha256))
                    .join(' · '),
              )
            : null,
          h(
            'details',
            { className: 'rp-details' },
            h('summary', {}, '查看回执与材料版本'),
            h('pre', { className: 'rp-json' }, RPJsonText(receipt)),
          ),
          h('small', { className: 'rp-caption' }, '只读回执：不提供再次提交入口，不重复消费。'),
        ),
      );
    });
    return h('div', { className: 'rp-detail', key: 'history' }, head, h('div', { className: 'rp-body' }, body));
  };

  const renderOffline = () => {
    const title = options.error ? '数据桥不可用' : loading ? '正在读取本机评阅数据…' : '尚无评阅数据';
    const detail = options.error
      ? String(options.error)
      : loading
        ? '正在通过同源接口读取 /dsh-tower/api/state。'
        : '尚未收到本机评阅状态；刷新后才会显示真实材料。';
    return h(
      'div',
      { className: 'rp-detail', key: 'offline' },
      h(
        'div',
        { className: 'rp-empty' },
        h('span', { className: 'rp-empty-icon', 'aria-hidden': 'true' }, '◌'),
        h('h3', {}, title),
        h('p', {}, detail),
        h(
          'p',
          {},
          '本页不调用模型、不访问生产服务；数据桥不可用时，绝不伪造“批准成功”或占位材料。',
        ),
        h(
          'div',
          { className: 'rp-layout-actions', style: { marginTop: '10px' } },
          h(
            'button',
            { type: 'button', className: 'rp-btn', onClick: refresh, disabled: loading },
            loading ? '读取中…' : '重新连接数据桥',
          ),
        ),
      ),
    );
  };

  const connectionClass = offline
    ? 'rp-chip-bad'
    : stale
      ? 'rp-chip-warn'
      : 'rp-chip-online';
  const connectionLabel = offline
    ? '未连接本机服务'
    : stale
      ? '连接中断 · 上次快照'
      : '本机材料已连接';

  const header = h(
    'div',
    { className: 'rp-header', key: 'header' },
    h(
      'div',
      { className: 'rp-header-main' },
      h('span', { className: 'rp-eyebrow' }, 'REVIEW DESK'),
      h(
        'h2',
        { className: 'rp-title' },
        '待我决定',
        h('span', { className: 'rp-title-count' }, offline ? '未连接' : '待评阅 ' + pendingCount),
      ),
    ),
    h(
      'div',
      { className: 'rp-head-actions' },
      h('span', { className: 'rp-chip ' + connectionClass }, connectionLabel),
      h(
        'button',
        {
          type: 'button',
          className: 'rp-btn rp-btn-ghost',
          onClick: refresh,
          disabled: loading,
          title: '重新读取材料',
        },
        loading ? '读取中…' : '刷新',
      ),
      typeof props.onClose === 'function'
        ? h('button', { type: 'button', className: 'rp-btn rp-btn-ghost', onClick: props.onClose, title: '收起评阅面板', 'aria-label': '收起评阅面板' }, '✕')
        : null,
    ),
  );

  const scope = h(
    'div',
    { className: 'rp-scope', key: 'scope' },
    h('span', { className: 'rp-scope-strong' }, '本机评阅模式'),
    h('span', { className: 'rp-scope-note' }, '意见只落盘本机 · 未连接执行方 / 组织审批'),
    state && state.actor ? h('span', { className: 'rp-scope-actor' }, '操作者：' + state.actor) : null,
    state
      ? h(
          'span',
          { className: 'rp-scope-flags' },
          'delivery=' + String(state.delivery === undefined ? '未标注' : state.delivery),
          ' · executionAuthorized=' + String(state.executionAuthorized === undefined ? '未标注' : state.executionAuthorized),
        )
      : null,
    state && state.scope ? h('span', { className: 'rp-scope-note rp-scope-long' }, String(state.scope)) : null,
  );

  const banners = [];
  if (message && message.text) {
    banners.push(
      h(
        'p',
        {
          key: 'message',
          className: 'rp-msg rp-msg-' + (message.tone || 'info'),
          role: 'status',
          'aria-live': 'polite',
        },
        message.text,
      ),
    );
  } else if (stale) {
    banners.push(
      h(
        'p',
        { key: 'stale-banner', className: 'rp-msg rp-msg-warn', role: 'status' },
        '连接中断：' +
          (options.error ? String(options.error) : '数据桥不可用') +
          '。下面是上次快照，可以查看但不能据此提交意见。',
      ),
    );
  } else if (modeMismatch) {
    banners.push(
      h(
        'p',
        { key: 'mode-banner', className: 'rp-msg rp-msg-warn', role: 'status' },
        '数据桥返回的模式为 ' + String(state.mode) + '，与本机评阅模式不一致，已转为只读展示。',
      ),
    );
  }

  const queue = h(
    'nav',
    { className: 'rp-queue', key: 'queue', 'aria-label': '评阅事项' },
    h(
      'div',
      { className: 'rp-queue-head' },
      h('span', {}, '你的判断'),
      h('span', { className: 'rp-count-badge' }, pendingCount),
    ),
    humanItems.length
      ? humanItems.map(renderQueueCard)
      : h('p', { className: 'rp-side-note' }, '没有待你判断的事项。'),
    h(
      'div',
      { className: 'rp-queue-head rp-queue-head-machine' },
      h('span', {}, 'Agent 的工作'),
      h('span', { className: 'rp-count-badge' }, machineItems.length),
    ),
    h('p', { className: 'rp-side-note' }, 'machine=true 不占人工名额，卡片不出现批准按钮。'),
    machineItems.map(renderQueueCard),
    h(
      'button',
      {
        type: 'button',
        className: 'rp-history-btn',
        'aria-pressed': historyMode,
        onClick: showHistory,
      },
      h('span', {}, '↺ 本地意见回执'),
      h('span', { className: 'rp-count-badge' }, receiptCount),
    ),
    legacyCount !== null || dshCount !== null
      ? h(
          'small',
          { className: 'rp-snapshot', key: 'split' },
          '意见来源：4173 历史 ' + (legacyCount === null ? '未标注' : legacyCount) + ' · 3092 插件 ' + (dshCount === null ? '未标注' : dshCount),
        )
      : h('small', { className: 'rp-snapshot', key: 'split2' }, '意见来源：数据桥未标注 legacy/dsh 分组'),
    h(
      'small',
      { className: 'rp-snapshot' },
      '材料快照',
      h('br'),
      state ? RPDate(state.generatedAt) : '尚未采集',
    ),
  );

  const renderConnectedEmpty = () =>
    h(
      'div',
      { className: 'rp-detail', key: 'connected-empty' },
      h(
        'div',
        { className: 'rp-empty' },
        h('span', { className: 'rp-empty-icon', 'aria-hidden': 'true' }, '◌'),
        h('h3', {}, '数据桥已连接，但没有可评阅事项'),
        h('p', {}, '这是本机评阅的真实状态，不补占位材料、不伪造待办。'),
        h(
          'div',
          { style: { marginTop: '10px' } },
          h('button', { type: 'button', className: 'rp-btn', onClick: refresh }, '刷新材料'),
        ),
      ),
    );

  const layout = offline
    ? renderOffline()
    : h(
        'div',
        { className: 'rp-layout', key: 'layout' },
        queue,
        historyMode
          ? renderHistory()
          : selectedItem
            ? renderItemDetail(selectedItem)
            : items.length
              ? renderOffline()
              : renderConnectedEmpty(),
      );

  const dialog = confirm
    ? h(
        'div',
        { className: 'rp-dialog-backdrop', key: 'backdrop' },
        h(
          'div',
          {
            className: 'rp-dialog',
            role: 'dialog',
            'aria-modal': 'true',
            'aria-labelledby': 'rp-confirm-title',
            'aria-describedby': 'rp-confirm-effect',
            ref: dialogRef,
          },
          h(
            'div',
            { className: 'rp-dialog-top' },
            h('span', { className: 'rp-eyebrow' }, '确认这一次决定'),
            h(
              'button',
              {
                type: 'button',
                className: 'rp-dialog-x',
                'aria-label': '取消',
                onClick: closeConfirm,
                disabled: submitting,
              },
              '✕',
            ),
          ),
          h('h2', { id: 'rp-confirm-title' }, confirm.label),
          h(
            'p',
            { className: 'rp-dialog-subject' },
            confirm.shortTitle + ' · 材料版本 ' + RPPrefix(confirm.version),
          ),
          h(
            'p',
            { className: 'rp-dialog-effect', id: 'rp-confirm-effect' },
            confirm.consequence || '保存你对当前材料版本的本机评阅意见。',
          ),
          h(
            'p',
            { className: 'rp-fineprint' },
            '只保存对这个材料版本的本机意见，不替你批准发布、扩权、预算或正式执行。',
          ),
          h(
            'div',
            { className: 'rp-dialog-facts' },
            h('span', { className: 'rp-fact' }, 'scope=local-review-only（仅本机意见）'),
            h('span', { className: 'rp-fact rp-fact-off' }, 'delivery=not-connected（未送达执行方）'),
            h('span', { className: 'rp-fact rp-fact-off' }, 'executionAuthorized=false（不授权执行）'),
            h('span', { className: 'rp-fact' }, 'requestId ' + RPPrefix(confirm.requestId)),
          ),
          h(
            'div',
            { className: 'rp-dialog-actions' },
            h(
              'button',
              {
                type: 'button',
                className: 'rp-btn',
                onClick: closeConfirm,
                disabled: submitting,
                'data-rp-initial-focus': true,
              },
              '返回检查',
            ),
            h(
              'button',
              {
                type: 'button',
                className: 'rp-btn rp-btn-primary',
                onClick: submit,
                disabled: submitting,
              },
              submitting ? '保存并回读中…' : '确认并保存意见',
            ),
          ),
        ),
      )
    : null;

  return h('div', { className: 'rp-root' }, h('div', { className: 'rp-shell' }, header, scope, banners, layout), dialog);
}

/* 仅供 boot.js 使用；本片段不在片段外写 DOM。 */
ENV.review = { ReviewPanel };
