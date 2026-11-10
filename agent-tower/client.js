/* AUTO-GENERATED from agent-tower-replica 4173 by pack-native.mjs — do not edit. */
(() => {
function _towerFactory(require) {
    const React = require('react');
    const h = React.createElement;

    const APP_HTML = "<div id=\"app\" class=\"app view-campus\">\n  <canvas id=\"world\" aria-label=\"可交互的 Agent 3D 园区\"></canvas>\n  <div class=\"ambient-light\" aria-hidden=\"true\"></div>\n  <div id=\"world-labels\" class=\"world-labels\"></div>\n  <header class=\"brand glass\" id=\"campus-brand\">\n    <div class=\"brand-mark\">⌑</div>\n    <div class=\"brand-name\"><strong>我的 Agent 工作台</strong><span>AGENT TOWER · 工作现场与评阅入口</span></div>\n  </header>\n  <section class=\"campus-kpis glass\" id=\"campus-kpis\" aria-label=\"园区运行数据\">\n    <div><small>大楼</small><b>30</b></div><div><small>会话</small><b>141</b></div><div><small>运行</small><b class=\"good\">0</b></div><div><small>工具</small><b>0</b></div><div><small>交付物</small><b>350</b></div><div><small>错误</small><b>0</b></div>\n  </section>\n  <nav class=\"toolbar glass\" id=\"campus-toolbar\" aria-label=\"园区控制\">\n    <button id=\"theme-btn\" title=\"切换昼夜主题\"><span id=\"theme-dot\" class=\"sun-dot\"></span><span id=\"theme-text\">浅色</span></button>\n    <button id=\"report-btn\" title=\"查看日报\">日报</button>\n    <button id=\"pause-btn\" title=\"暂停或恢复场景动画\">Ⅱ</button>\n  </nav>\n  <section class=\"camera-control glass\" id=\"camera-control\" aria-label=\"视角控制\">\n    <div class=\"camera-head\"><strong>视角</strong><button id=\"camera-toggle\" type=\"button\" aria-expanded=\"true\" aria-controls=\"camera-controls\" title=\"收起视角控制\">⌄</button></div>\n    <div id=\"camera-controls\">\n      <div class=\"camera-pad\" role=\"group\" aria-label=\"旋转视角\">\n        <button class=\"camera-up\" type=\"button\" data-camera=\"up\" aria-label=\"视角向上倾斜\" title=\"向上倾斜\">▲</button>\n        <button class=\"camera-left\" type=\"button\" data-camera=\"left\" aria-label=\"视角向左旋转\" title=\"向左旋转\">◀</button>\n        <button class=\"camera-reset\" id=\"reset-btn\" type=\"button\" aria-label=\"恢复当前视图的默认视角\" title=\"恢复默认视角\">↺</button>\n        <button class=\"camera-right\" type=\"button\" data-camera=\"right\" aria-label=\"视角向右旋转\" title=\"向右旋转\">▶</button>\n        <button class=\"camera-down\" type=\"button\" data-camera=\"down\" aria-label=\"视角向下倾斜\" title=\"向下倾斜\">▼</button>\n      </div>\n      <div class=\"camera-zoom\"><button type=\"button\" data-camera=\"out\" aria-label=\"缩小\" title=\"缩小\">−</button><span>缩放</span><button type=\"button\" data-camera=\"in\" aria-label=\"放大\" title=\"放大\">＋</button></div>\n      <div class=\"camera-note\" id=\"camera-note\" role=\"status\">自动记住视角</div>\n    </div>\n  </section>\n  <div id=\"floor-heading\" class=\"floor-heading glass hidden\">\n    <div class=\"floor-h-row\"><button class=\"back-link\" id=\"back-btn\">← 返回大楼</button><span class=\"subdued\">● 空闲</span><span class=\"floor-index\" id=\"floor-index\">F1</span><button class=\"floor-health\" id=\"floor-health\">● 健身房</button></div>\n    <h1><span class=\"crown\">♛</span> <span id=\"floor-title\">tower-workbench</span></h1>\n    <details class=\"floor-details\"><summary>楼层详情</summary>\n    <p class=\"floor-path\" id=\"floor-path\">~/workspace/dsh-personal-agent</p>\n    <p class=\"floor-meta\"><span class=\"vertical-stick\"></span> 会话工位 · 点小人看身份与边界 · 散座 <span id=\"floor-seat-count\">—</span></p>\n    <div class=\"floor-kpis\"><div><small>登记会话</small><strong id=\"stat-session\">—</strong></div><div><small>运行</small><strong class=\"good\">0</strong></div><div><small>工具</small><strong>0</strong></div><div><small>错误</small><strong>0</strong></div><div><small>TOKEN</small><strong>—</strong></div><div><small>交付物</small><strong id=\"stat-artifacts\">—</strong></div><div><small>平均耗时</small><strong>—</strong></div><div><small>最近活跃</small><strong>—</strong></div></div>\n    </details>\n  </div>\n  <button class=\"floors-session glass hidden\" id=\"sessions-btn\">楼层会话 ›</button>\n  <div id=\"floor-pills\" class=\"floor-pills hidden\"></div>\n  <aside class=\"activity glass hidden\" id=\"activity-card\">\n    <div class=\"section-head\"><strong><i class=\"green-dot\"></i> 实时动态</strong><span>真实回执　⌄</span></div>\n    <div class=\"activity-row\"><span>—</span><span class=\"floor-pill-tag\">F1</span><span class=\"small-pill\">● 其他</span><span id=\"activity-text\">进入楼层后显示最新真实动态</span></div>\n  </aside>\n  <aside class=\"artifacts glass hidden\" id=\"artifacts-card\">\n    <div class=\"section-head\"><strong><i class=\"green-dot\"></i> 交付物 <span id=\"artifact-count\">37 个</span></strong><button id=\"library-btn\" class=\"small-outline\">图书馆 ›</button></div>\n    <div class=\"artifact-search\"><input id=\"artifact-filter\" type=\"search\" placeholder=\"搜索交付物 / PDF 文件…\" aria-label=\"搜索交付物\" /></div>\n    <div id=\"artifact-list\" class=\"artifact-list\"></div>\n  </aside>\n  <aside class=\"minimap glass\" id=\"minimap\">\n    <div class=\"mini-head\"><strong>小区地图</strong><button id=\"mini-collapse\" title=\"收起/展开小地图\">⌄</button></div>\n    <div class=\"mini-map-body\" id=\"mini-map-body\"><div class=\"mini-park\"><span>●</span></div><div class=\"mini-campus\"><span>园区</span><div class=\"mini-buildings\"><button type=\"button\" data-building=\"a\" aria-label=\"查看 A 座\">A</button><button type=\"button\" data-building=\"b\" aria-label=\"查看 B 座\">B</button><button type=\"button\" data-building=\"c\" aria-label=\"查看 C 座\">C</button></div></div><div class=\"mini-leisure\"><span>☼</span></div><div class=\"mini-road-x\"></div><div class=\"mini-road-y\"></div><div class=\"mini-expand\" aria-label=\"预留区域\"></div></div>\n    <div class=\"mini-tip\">点击 A、B、C 查看楼宇</div>\n  </aside>\n  <div class=\"control-tip\" id=\"control-tip\">小区全图 · 拖动旋转 · 滚轮缩放 · 点击楼宇或设施查看</div>\n  <div class=\"bottom-right\"><button id=\"mascot-btn\" class=\"mascot\" aria-label=\"打开待评阅事项\" aria-expanded=\"false\" title=\"待评阅事项\">🐱<span>1</span></button></div>\n  <div id=\"toast\" class=\"toast\" role=\"status\"></div>\n  <div id=\"overlay\" class=\"overlay hidden\" role=\"presentation\"><div class=\"modal glass\" role=\"dialog\" aria-modal=\"true\" aria-labelledby=\"modal-title\"><header class=\"modal-head\"><div><span class=\"modal-overline\" id=\"modal-eyebrow\">AGENT TOWER</span><h2 id=\"modal-title\">详情</h2></div><button id=\"modal-close\" class=\"modal-close\" title=\"关闭弹窗\">✕</button></header><div id=\"modal-body\" class=\"modal-body\"></div></div></div>\n  <div class=\"reference-layer hidden\" id=\"reference-layer\"><img id=\"reference-image\" src=\"./assets/reference-campus.png\" alt=\"源截图参考\" /></div>\n</div>";
    const APP_CSS = "\n.dsh-at-host {\n  position: relative;\n  display: block;\n  width: 100%;\n  height: 100%;\n  overflow: hidden;\n}\n.dsh-at-host .app {\n  position: absolute;\n  inset: 0;\n  width: 100%;\n  height: 100%;\n  overflow: hidden;\n}\n.dsh-at-host {--ink:#172027;--muted:#66707a;--brown:#79634a;--glass:rgba(255,255,255,.82);--border:rgba(121,122,108,.14);--shadow:0 15px 35px rgba(60,72,66,.10),0 1px 5px rgba(60,72,66,.06);--good:#11bd53;--gold:#d29b20}\n.dsh-at-host * {box-sizing:border-box}\n.dsh-at-host {margin:0;width:100%;height:100%;overflow:hidden;font-family:Inter,ui-sans-serif,-apple-system,BlinkMacSystemFont,\"PingFang SC\",\"Noto Sans CJK SC\",\"Microsoft Yahei\",sans-serif;color:var(--ink);-webkit-font-smoothing:antialiased}\n.dsh-at-host button, .dsh-at-host input {font:inherit}\n.dsh-at-host button {border:0;background:transparent;cursor:pointer;color:inherit}\n.dsh-at-host button:focus-visible, .dsh-at-host input:focus-visible {outline:3px solid #c79f44;outline-offset:3px}\n.dsh-at-host .app {position:relative;height:100%;width:100%;overflow:hidden;background:linear-gradient(130deg,#f7f5e9,#ecf5fa)}\n.dsh-at-host .app.night {--ink:#eaf1ee;--muted:#b8c4c3;--glass:rgba(32,43,52,.92);--border:rgba(237,240,226,.10);--shadow:0 12px 42px rgba(0,0,0,.3);color:var(--ink);background:#1a2732}\n.dsh-at-host #world {position:absolute;width:100%;height:100%;inset:0;touch-action:none;cursor:grab}\n.dsh-at-host #world.dragging {cursor:grabbing}\n.dsh-at-host .ambient-light {position:absolute;pointer-events:none;inset:0;background:radial-gradient(circle at 58% 21%,rgba(255,255,255,.33),transparent 25%),radial-gradient(circle at 81% 17%,rgba(255,255,255,.21),transparent 14%)}\n.dsh-at-host .night .ambient-light {opacity:.07}\n.dsh-at-host .glass {background:var(--glass);border:1px solid var(--border);box-shadow:var(--shadow);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);border-radius:16px}\n.dsh-at-host .brand {position:absolute;top:12px;left:16px;display:flex;align-items:center;gap:14px;min-width:525px;max-width:calc(100% - 650px);height:67px;padding:10px 16px;z-index:12}\n.dsh-at-host .brand-mark {height:39px;width:39px;display:grid;place-items:center;font-size:35px;color:#586568;font-weight:200;border:2px solid #a9aca8;border-radius:9px;line-height:1}\n.dsh-at-host .brand-name {flex:1;min-width:0}\n.dsh-at-host .brand-name strong {font-size:18px;letter-spacing:.2px;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n.dsh-at-host .brand-name span {display:block;color:var(--muted);font-size:11px;letter-spacing:2.2px;margin-top:5px;white-space:nowrap}\n.dsh-at-host .live-badge {border:1px solid rgba(81,206,120,.55);border-radius:20px;color:#19bd56;white-space:nowrap;padding:5px 13px;font-size:13px}\n.dsh-at-host .live-badge i {display:inline-block;width:5px;height:5px;background:#84e9a5;border-radius:50%;vertical-align:middle;margin-right:7px}\n.dsh-at-host .campus-kpis {position:absolute;z-index:11;top:12px;right:246px;height:50px;display:flex;align-items:center;padding:4px 12px;border-radius:13px}\n.dsh-at-host .campus-kpis>div {min-width:58px;text-align:center;border-right:1px solid var(--border);padding:0 6px}\n.dsh-at-host .campus-kpis>div:last-child {border-right:0}\n.dsh-at-host .campus-kpis small, .dsh-at-host .floor-kpis small {font-size:12px;color:var(--muted);display:block;letter-spacing:1px}\n.dsh-at-host .campus-kpis b {font-size:18px;line-height:20px;display:block}\n.dsh-at-host .good {color:var(--good)!important}\n.dsh-at-host .gold {color:var(--gold)!important}\n.dsh-at-host .toolbar {position:absolute;right:15px;top:12px;height:50px;display:flex;align-items:center;gap:5px;padding:6px 11px;z-index:12;border-radius:14px}\n.dsh-at-host .toolbar button {padding:8px 7px;color:var(--muted);white-space:nowrap}\n.dsh-at-host .toolbar button:hover {color:var(--ink)}\n.dsh-at-host .sun-dot {width:12px;height:12px;border-radius:50%;display:inline-block;background:#f9bc38;vertical-align:-1px;margin-right:7px;box-shadow:0 0 10px #f9bc3877}\n.dsh-at-host .world-labels {position:absolute;inset:0;pointer-events:none;z-index:4}\n.dsh-at-host .world-label {position:absolute;pointer-events:auto;white-space:nowrap;user-select:none}\n.dsh-at-host .tower-label {height:22px;padding:3px 8px;background:#25282c;border:1px solid #a3a6a1;color:#eff2ef;border-radius:5px;font-weight:700;font-size:11px;box-shadow:0 2px 4px #0002;line-height:14px}\n.dsh-at-host .tower-label:hover, .dsh-at-host .tower-label.active {border-color:#f1b637;background:#383429}\n.dsh-at-host .tower-label .rank {background:#d5a62e;color:#1d1a14;padding:2px 9px;position:absolute;left:-3px;bottom:calc(100% + 5px);border-radius:4px;font-size:13px}\n.dsh-at-host .tower-status {background:#25282c;border:1px solid #e8a72b;padding:4px 10px;color:#eee;font-size:12px;border-radius:6px;font-weight:700;transform:translate(-50%,-50%);box-shadow:0 4px 8px #0003}\n.dsh-at-host .tower-status .orange-dot {display:inline-block;background:#e9af37;width:8px;height:8px;border-radius:50%;margin-right:7px}\n.dsh-at-host .tower-footer {background:#292d30;color:#f3f4f3;font-size:12px;padding:4px 9px 4px 13px;border-radius:4px;transform:translate(-50%,-50%);border-left:5px solid #8c45dd;box-shadow:0 4px 8px #0002}\n.dsh-at-host .sign-label {font-size:12px;background:#fff8eeD9;color:#6b5d45;padding:6px 10px;border:1px solid #d9c9af;border-radius:6px;transform:translate(-50%,-50%);text-align:center;box-shadow:0 2px 5px #00000014}\n.dsh-at-host .sign-label span {font-size:10px;opacity:.8}\n.dsh-at-host .sign-label:hover {border-color:#c79f44;background:#fffdf2}\n.dsh-at-host .tower-floor {background:#2b3034;color:#d6dde3;border:1px solid #879097;border-radius:3px;box-shadow:0 1px 1px #0004;height:17px;line-height:16px;padding:0 5px;font-size:10px;min-width:73px;max-width:75px;overflow:hidden;text-overflow:ellipsis;transform:translate(-50%,-50%);text-align:left}\n.dsh-at-host .tower-floor:hover {background:#4e5358;color:#fff;border-color:#f8bb4f}\n.dsh-at-host .floor-num {font-size:9px;color:#aec1c6;margin-right:5px}\n.dsh-at-host .minimap {position:absolute;right:3.5%;bottom:19%;z-index:10;width:224px;height:196px;border:2px solid #d9c7a9;background:#fff4dcE8;padding:11px;color:#675840}\n.dsh-at-host .mini-head {height:31px;display:flex;align-items:center;justify-content:space-between;font-size:13px}\n.dsh-at-host .mini-head strong {flex:1}\n.dsh-at-host .mini-head span {font-size:10px;color:#b79e78;letter-spacing:2px;margin-left:7px}\n.dsh-at-host .mini-head button {border:1px solid #d7c3a0;background:#fff8ec;border-radius:8px;color:#7f694f;padding:4px 10px}\n.dsh-at-host .mini-head .caret {font-size:13px;margin-left:8px}\n.dsh-at-host .mini-map-body {position:relative;height:126px;border-radius:10px;overflow:hidden;background:#f6e4c7;border:1px solid #e5d4b4;cursor:crosshair}\n.dsh-at-host .mini-park, .dsh-at-host .mini-campus, .dsh-at-host .mini-leisure {position:absolute;border-radius:7px;display:grid;place-items:center}\n.dsh-at-host .mini-park {background:#aabb80;left:0;top:35%;height:42%;width:30%;color:#f0f5e0}\n.dsh-at-host .mini-campus {background:#dcaf70;left:31%;top:1%;width:35%;height:38%;color:white}\n.dsh-at-host .mini-campus span {font-size:9px;opacity:.8;position:absolute;top:20px}\n.dsh-at-host .mini-campus i {position:absolute;width:7px;height:7px;border:1px solid white;border-radius:50%;background:#7190a8;z-index:2}\n.dsh-at-host .mini-a {top:28%;left:20%}\n.dsh-at-host .mini-b {top:51%;left:48%}\n.dsh-at-host .mini-c {top:74%;left:74%}\n.dsh-at-host .mini-leisure {right:0;top:1%;width:28%;height:40%;background:#f4c381}\n.dsh-at-host .mini-road-x {position:absolute;width:62%;height:8px;background:#b49a76;top:40%;left:29%;border-radius:7px}\n.dsh-at-host .mini-road-y {position:absolute;width:8px;height:64%;background:#b49a76;top:33%;left:55%;border-radius:7px}\n.dsh-at-host .mini-expand {position:absolute;bottom:0;left:43%;width:18%;height:24%;border:2px solid #e7ad43;border-radius:7px;display:grid;place-items:center;color:#887b5d;background:#d7c4a2}\n.dsh-at-host .mini-tip {font-size:11px;color:#bdab8d;text-align:center;margin-top:6px}\n.dsh-at-host .status-rail {position:absolute;bottom:52px;left:20px;z-index:3;background:#fff8eeE3;border:1px solid #d9c9af;padding:7px 13px;font-size:12px;color:#80715d;border-radius:7px;box-shadow:0 2px 6px #0001}\n.dsh-at-host .control-tip {position:absolute;bottom:12px;left:50%;transform:translateX(-50%);background:#fff8eeD9;border:1px solid #d9c9af;color:#80715d;padding:7px 12px;border-radius:8px;font-size:12px;white-space:nowrap;z-index:3}\n.dsh-at-host .bottom-right {position:absolute;right:13px;bottom:50px;display:flex;align-items:center;gap:13px;z-index:18}\n.dsh-at-host .inbox {font-size:17px;padding:13px 16px;white-space:nowrap;color:#20242a;border-radius:20px}\n.dsh-at-host .inbox i {width:8px;height:8px;border-radius:50%;background:#eda60d;display:inline-block;vertical-align:2px;margin-right:4px}\n.dsh-at-host .mascot {width:71px;height:71px;border-radius:50%;background:#f7ad1c;border:3px solid #f8edc7;box-shadow:0 5px 12px #0002;font-size:41px;display:grid;place-items:center;position:relative}\n.dsh-at-host .mascot span {position:absolute;right:-3px;top:-7px;background:#ee9612;color:white;border:2px solid white;border-radius:9px;font-size:14px;padding:0 6px}\n.dsh-at-host .ref-toggle {position:absolute;left:18px;bottom:8px;z-index:14;opacity:.66;background:#fffdf7ce;color:#5f655a;padding:6px 9px;border-radius:8px;font-size:11px;transition:opacity .2s}\n.dsh-at-host .ref-toggle:hover {opacity:1}\n.dsh-at-host .reference-layer {position:absolute;inset:0;z-index:2;pointer-events:none;opacity:.60}\n.dsh-at-host .reference-layer img {height:100%;width:100%;object-fit:fill}\n.dsh-at-host .toast {position:absolute;z-index:50;left:50%;bottom:96px;transform:translate(-50%,15px);opacity:0;pointer-events:none;background:#28322ddd;color:#fff;border-radius:10px;padding:10px 18px;font-size:13px;transition:.25s}\n.dsh-at-host .toast.show {opacity:1;transform:translate(-50%,0)}\n.dsh-at-host .hidden {display:none!important}\n/* Floor view */\n.dsh-at-host .view-floor .brand, .dsh-at-host .view-floor .campus-kpis, .dsh-at-host .view-floor .toolbar, .dsh-at-host .view-floor .minimap, .dsh-at-host .view-floor .status-rail {display:none}\n.dsh-at-host .floor-heading {position:absolute;top:12px;left:16px;z-index:12;width:563px;padding:13px 16px 12px;border-radius:15px}\n.dsh-at-host .floor-h-row {display:flex;gap:15px;align-items:center;height:25px;font-size:12px}\n.dsh-at-host .back-link {color:var(--muted);font-size:14px;padding:0}\n.dsh-at-host .back-link:hover {color:#0b9b9d}\n.dsh-at-host .subdued {color:#a3a4a6;font-size:12px;flex:1}\n.dsh-at-host .floor-index {border:1px solid #dde3e4;padding:2px 7px;color:#929ca1;border-radius:5px}\n.dsh-at-host .floor-health {border:1px solid #1f2326;border-radius:6px;padding:2px 7px;font-size:11px;background:#f5f5ef;color:#252927}\n.dsh-at-host .floor-heading h1 {margin:15px 0 8px;font-size:21px}\n.dsh-at-host .crown {color:#c69a2a}\n.dsh-at-host .floor-path {font-family:ui-monospace,SFMono-Regular,Consolas,monospace;color:#6d7175;font-size:13px;margin:0 0 10px}\n.dsh-at-host .floor-meta {color:#747578;font-size:13px;margin:0 0 12px}\n.dsh-at-host .vertical-stick {display:inline-block;width:5px;height:16px;background:#888a88;border-radius:3px;vertical-align:-3px}\n.dsh-at-host .floor-kpis {border-top:1px solid #e6e8e5;padding-top:9px;display:flex;justify-content:space-between;gap:4px}\n.dsh-at-host .floor-kpis>div {min-width:36px;text-align:center;border-right:1px solid #eef0ee;padding:0 2px}\n.dsh-at-host .floor-kpis>div:last-child {border-right:0}\n.dsh-at-host .floor-kpis small {font-size:11px;letter-spacing:0;white-space:nowrap}\n.dsh-at-host .floor-kpis strong {font-size:14px;display:block;margin-top:7px;white-space:nowrap}\n.dsh-at-host .floors-session {position:absolute;right:15px;top:101px;z-index:11;padding:10px 14px;color:#313538;font-size:13px}\n.dsh-at-host .floor-pills {position:absolute;inset:0;z-index:5;pointer-events:none}\n.dsh-at-host .session-pill {position:absolute;pointer-events:auto;border:1px solid #c4b7a4;box-shadow:0 3px 6px #0001;background:#fdfbf4d9;border-radius:7px;transform:translate(-50%,-50%);padding:4px 8px;font-size:12px;color:#3f4449;white-space:nowrap;max-width:180px;overflow:hidden;text-overflow:ellipsis}\n.dsh-at-host .session-pill:hover {border-color:#dea92d;background:#fff4ce}\n.dsh-at-host .session-pill .dot {display:inline-block;width:8px;height:8px;border-radius:50%;background:#d7a11b;margin-right:4px}\n.dsh-at-host .session-pill.pinned {background:#242a30;color:white;border-color:#d6ab55}\n.dsh-at-host .session-pill.pinned:before {content:\"▶ \";color:#f6cd64}\n.dsh-at-host .section-head {padding:15px 14px 10px;display:flex;justify-content:space-between;align-items:center;font-size:13px;border-bottom:1px solid var(--border)}\n.dsh-at-host .section-head span {color:var(--muted);font-size:11px}\n.dsh-at-host .green-dot {display:inline-block;width:7px;height:7px;border-radius:50%;background:#0fc34d;vertical-align:1px;margin-right:7px}\n.dsh-at-host .activity {position:absolute;bottom:13px;left:16px;width:594px;z-index:12;overflow:hidden}\n.dsh-at-host .activity .section-head {height:45px}\n.dsh-at-host .activity-row {display:flex;gap:7px;align-items:center;padding:9px 13px;color:#626a70;font-size:11px;white-space:nowrap;overflow:hidden}\n.dsh-at-host .floor-pill-tag {background:#eceff1;padding:2px 6px;border-radius:4px}\n.dsh-at-host .small-pill {padding:3px 7px;border:1px solid #4c5666;border-radius:5px;font-size:11px}\n.dsh-at-host .activity-row span:last-child {color:#171d25;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n.dsh-at-host .artifacts {position:absolute;bottom:14px;right:16px;width:410px;max-height:350px;z-index:12;overflow:hidden;display:flex;flex-direction:column}\n.dsh-at-host .artifacts .section-head {flex-shrink:0}\n.dsh-at-host .artifacts .section-head #artifact-count {font-size:12px}\n.dsh-at-host .small-outline {border:1px solid #9ca2a7;padding:7px 12px;border-radius:8px;font-size:12px}\n.dsh-at-host .small-outline:hover {border-color:#d3a048}\n.dsh-at-host .artifact-search {padding:8px 14px 0;display:none}\n.dsh-at-host .artifacts.expanded {height:470px;max-height:calc(100vh - 160px)}\n.dsh-at-host .artifacts.expanded .artifact-search {display:block}\n.dsh-at-host .artifact-search input {width:100%;padding:10px;border:1px solid #dde2dc;border-radius:8px;background:#fffdf8;font-size:12px}\n.dsh-at-host .artifact-list {overflow-y:auto;padding:4px 13px 13px}\n.dsh-at-host .artifact-row {width:100%;padding:10px 5px;display:flex;align-items:center;gap:12px;text-align:left;border-radius:8px}\n.dsh-at-host .artifact-row:hover {background:#fff6dc}\n.dsh-at-host .pdf-icon {background:#e34e50;color:white;font-weight:800;font-size:12px;border-radius:4px;padding:5px 7px;letter-spacing:1px}\n.dsh-at-host .artifact-meta {min-width:0;flex:1}\n.dsh-at-host .artifact-meta strong {font-size:13px;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\n.dsh-at-host .artifact-meta small {display:block;color:#969ba0;font-size:12px;margin-top:3px}\n.dsh-at-host .artifact-open {font-size:12px;white-space:nowrap}\n.dsh-at-host .reference-layer {z-index:3}\n.dsh-at-host .view-floor .control-tip {display:none}\n.dsh-at-host .view-floor .ref-toggle {bottom:16px;left:50%;transform:translateX(-50%)}\n/* Modal, shared */\n.dsh-at-host .overlay {position:absolute;inset:0;z-index:30;background:rgba(36,44,46,.28);display:flex;justify-content:center;align-items:center;padding:20px;backdrop-filter:blur(4px)}\n.dsh-at-host .modal {width:min(620px,95vw);max-height:85vh;display:flex;flex-direction:column;overflow:hidden;background:#fffcf4f5;border-radius:19px;box-shadow:0 22px 70px #2a30304d}\n.dsh-at-host .modal-head {display:flex;align-items:center;justify-content:space-between;padding:20px 24px;border-bottom:1px solid #e5dfd4}\n.dsh-at-host .modal-overline {font-size:10px;color:#ad966e;letter-spacing:2px}\n.dsh-at-host .modal-head h2 {font-size:23px;margin:4px 0}\n.dsh-at-host .modal-close {background:#f1ede4;padding:7px 11px;border-radius:9px}\n.dsh-at-host .modal-body {padding:20px 24px;overflow-y:auto;color:#394148}\n.dsh-at-host .modal-body p {line-height:1.65;color:#667078}\n.dsh-at-host .modal-grid {display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin:10px 0 20px}\n.dsh-at-host .modal-kpi {border:1px solid #e4dcca;border-radius:10px;padding:12px;background:#fff7e8}\n.dsh-at-host .modal-kpi small {color:#8b8579;font-size:11px}\n.dsh-at-host .modal-kpi strong {display:block;font-size:25px;margin-top:7px}\n.dsh-at-host .modal-section {font-weight:700;font-size:14px;margin:20px 0 10px}\n.dsh-at-host .modal-row {display:flex;align-items:center;gap:11px;width:100%;border-bottom:1px solid #eae6df;padding:12px 4px;text-align:left;font-size:13px}\n.dsh-at-host .modal-row:hover {background:#f7f2e6}\n.dsh-at-host .modal-row .right {margin-left:auto;color:#a2a8a1;font-size:12px}\n.dsh-at-host .primary-btn {padding:9px 13px;background:#e9b343;color:#362c18;border-radius:8px;font-weight:700;font-size:13px}\n.dsh-at-host .ghost-btn {padding:8px 13px;border:1px solid #d5ccba;border-radius:7px;color:#6d655b}\n.dsh-at-host .modal-actions {display:flex;justify-content:flex-end;gap:10px;margin-top:20px}\n.dsh-at-host .session-status {font-size:12px;color:#b58217;background:#fbf0d6;border-radius:6px;padding:4px 7px}\n.dsh-at-host .doc-paper {background:#fff;border:1px solid #dfd9cd;box-shadow:0 8px 25px #0001;min-height:260px;padding:26px;margin:15px auto;max-width:430px}\n.dsh-at-host .doc-paper h3 {margin:0 0 13px}\n.dsh-at-host .doc-paper li {margin-bottom:7px;color:#667078}\n.dsh-at-host .plan-note {padding:10px 13px;border-radius:9px;background:#f6f0e4;font-size:12px;margin:8px 0;color:#85755d}\n.dsh-at-host .night .inbox, .dsh-at-host .night .floor-heading, .dsh-at-host .night .artifacts, .dsh-at-host .night .activity, .dsh-at-host .night .floors-session {color:#e3e7e6}\n.dsh-at-host .night .modal {background:#27353c;color:#ebf1ee}\n.dsh-at-host .night .modal-body, .dsh-at-host .night .modal-body p {color:#d4ded8}\n.dsh-at-host .night .modal-kpi, .dsh-at-host .night .doc-paper {color:#233047}\n@media(max-width:1100px) {\n.dsh-at-host .brand {max-width:none;min-width:0;width:400px}\n.dsh-at-host .brand-name strong {font-size:15px}\n.dsh-at-host .brand-name span {font-size:9px;letter-spacing:1.3px}\n.dsh-at-host .campus-kpis {top:84px;right:15px}\n.dsh-at-host .minimap {right:15px;bottom:160px}\n.dsh-at-host .artifacts {width:330px}\n.dsh-at-host .activity {width:420px}\n.dsh-at-host .floor-heading {width:min(520px,60vw)}\n.dsh-at-host .floor-kpis>div:nth-child(7) {display:none}\n\n}\n@media(max-width:700px) {\n.dsh-at-host .brand {width:calc(100% - 20px);left:10px;top:10px;height:57px}\n.dsh-at-host .brand-mark {height:32px;width:32px;font-size:28px}\n.dsh-at-host .brand-name strong {font-size:13px}\n.dsh-at-host .brand-name span {font-size:9px;letter-spacing:.3px}\n.dsh-at-host .live-badge {font-size:10px;padding:4px}\n.dsh-at-host .campus-kpis {top:75px;left:10px;right:10px;width:calc(100% - 20px);justify-content:space-around;padding:4px}\n.dsh-at-host .campus-kpis>div {min-width:auto}\n.dsh-at-host .campus-kpis b {font-size:14px}\n.dsh-at-host .campus-kpis small {font-size:10px}\n.dsh-at-host .toolbar {top:132px;left:10px;right:auto}\n.dsh-at-host .minimap {width:185px;height:174px;right:8px;bottom:119px;padding:7px}\n.dsh-at-host .mini-map-body {height:104px}\n.dsh-at-host .mini-head {font-size:10px;height:25px}\n.dsh-at-host .mini-head span, .dsh-at-host .mini-tip {font-size:8px}\n.dsh-at-host .mini-head button {font-size:10px;padding:2px 6px}\n.dsh-at-host .status-rail, .dsh-at-host .control-tip {display:none}\n.dsh-at-host .bottom-right {bottom:14px;right:7px;gap:4px}\n.dsh-at-host .inbox {font-size:11px;padding:11px 9px}\n.dsh-at-host .mascot {width:51px;height:51px;font-size:30px}\n.dsh-at-host .ref-toggle {bottom:5px}\n.dsh-at-host .floor-heading {width:calc(100% - 20px);left:10px;top:10px;padding:10px}\n.dsh-at-host .floor-heading h1 {font-size:17px;margin:8px 0 6px}\n.dsh-at-host .floor-heading .floor-path, .dsh-at-host .floor-heading .floor-meta {font-size:10px;margin-bottom:6px}\n.dsh-at-host .floor-kpis {overflow:hidden}\n.dsh-at-host .floor-kpis>div:nth-child(n+6) {display:none}\n.dsh-at-host .floors-session {top:180px;right:10px}\n.dsh-at-host .artifacts {right:8px;left:8px;width:auto;max-height:220px;bottom:75px}\n.dsh-at-host .activity {width:calc(100% - 16px);bottom:8px;left:8px}\n.dsh-at-host .view-floor .bottom-right {display:none}\n.dsh-at-host .view-floor .ref-toggle {display:none}\n.dsh-at-host .view-floor .activity {display:none}\n.dsh-at-host .floor-pills .session-pill {font-size:10px}\n.dsh-at-host .modal {max-height:80vh}\n.dsh-at-host .modal-head {padding:13px}\n.dsh-at-host .modal-body {padding:13px}\n\n}\n/* Compact floor navigation and explicit map targets */\n.dsh-at-host .data-badge {position:absolute;top:8px;left:50%;transform:translateX(-50%);z-index:15;max-width:44vw;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:12px/1.4 -apple-system,system-ui;padding:5px 12px;border-radius:999px;background:#f8f8f1;color:#27373a;border:1px solid #c9d0c8;box-shadow:0 2px 8px #0002}\n.dsh-at-host .data-badge-offline {background:#fff1e8;color:#783915;border-color:#e5c7b4}\n.dsh-at-host .night .data-badge {background:#263940;color:#edf7ef;border-color:#7b918c}\n.dsh-at-host .night .data-badge-offline {background:#51392c;color:#ffeadb;border-color:#ad8066}\n.dsh-at-host .mini-map-body {cursor:default}\n.dsh-at-host .mini-campus {z-index:2;display:block;width:38%;height:40%;text-align:center;color:#493a27}\n.dsh-at-host .mini-campus span {position:static;display:block;padding-top:3px;font-size:10px;opacity:1}\n.dsh-at-host .mini-buildings {display:flex;justify-content:center;gap:3px;margin-top:4px}\n.dsh-at-host .mini-buildings button {background:#fff9ec;color:#493a27;border:1px solid #92714c;border-radius:5px;font-weight:700;font-size:11px;line-height:20px;min-width:20px;padding:0;cursor:pointer}\n.dsh-at-host .mini-buildings button:hover, .dsh-at-host .mini-buildings button:focus-visible {background:#5c4932;color:white}\n.dsh-at-host .mini-tip {color:#6f5d44}\n.dsh-at-host .mini-expand {border-color:#bca98a;background:#e8dbc4}\n.dsh-at-host .floor-heading {width:min(400px,calc(100% - 32px));padding:11px 14px}\n.dsh-at-host .floor-h-row {gap:10px}\n.dsh-at-host .floor-heading h1 {font-size:17px;margin:9px 0 4px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\n.dsh-at-host .floor-details summary {font-size:12px;color:var(--muted);cursor:pointer;padding:4px 0;list-style:none}\n.dsh-at-host .floor-details summary::-webkit-details-marker {display:none}\n.dsh-at-host .floor-details summary::after {content:' +';font-weight:700}\n.dsh-at-host .floor-details[open] summary::after {content:' −'}\n.dsh-at-host .floor-details[open] .floor-path {margin:7px 0}\n.dsh-at-host .floor-details[open] .floor-meta {margin-bottom:9px}\n.dsh-at-host .floor-kpis {flex-wrap:wrap;justify-content:flex-start;gap:10px}\n.dsh-at-host .floor-kpis>div {padding:0 6px}\n.dsh-at-host .floor-kpis strong {margin-top:3px}\n.dsh-at-host .session-pill {max-width:125px}\n.dsh-at-host .night .floor-path, .dsh-at-host .night .floor-meta, .dsh-at-host .night .back-link, .dsh-at-host .night .subdued {color:#c3d0cc}\n.dsh-at-host .night .floor-index {color:#dbe7e1;border-color:#81938f}\n.dsh-at-host .night .floor-kpis {border-color:#53655f}\n.dsh-at-host .night .floor-kpis>div {border-color:#53655f}\n.dsh-at-host .night .activity-row, .dsh-at-host .night .activity-row span:last-child {color:#e3ede7}\n.dsh-at-host .night .floor-pill-tag {background:#485d57;color:#f3f8f4}\n.dsh-at-host .night .artifact-row:hover {background:#43564e}\n.dsh-at-host .night .artifact-meta small {color:#bfcec6}\n.dsh-at-host .night .modal-head {border-color:#53665f}\n.dsh-at-host .night .modal-close {background:#4a5e57;color:#f4f8f5}\n.dsh-at-host .night .modal-row:hover {background:#41564d}\n.dsh-at-host .night .modal-row {border-color:#53665f}\n.dsh-at-host .night .modal-row .right {color:#c8d6cd}\n.dsh-at-host .night .ghost-btn {border-color:#81978b;color:#edf5ee}\n.dsh-at-host .night .modal-overline {color:#d8c69d}\n.dsh-at-host .night .plan-note {background:#485b51;color:#eff4e9}\n.dsh-at-host .night .doc-paper li {color:#53625d}\n@media(max-width:700px) {\n.dsh-at-host .data-badge {top:68px;left:auto;right:10px;transform:none;max-width:45vw;font-size:10px}\n.dsh-at-host .floor-heading {width:min(330px,calc(100% - 20px));padding:9px 11px}\n.dsh-at-host .floor-heading h1 {font-size:15px;margin:6px 0 2px}\n.dsh-at-host .floors-session {top:120px}\n.dsh-at-host .floor-details[open] .floor-kpis>div:nth-child(n) {display:block}\n.dsh-at-host .floor-details[open] .floor-kpis {max-height:115px;overflow:auto}\n.dsh-at-host .mini-buildings {gap:1px;margin-top:1px}\n.dsh-at-host .mini-buildings button {font-size:10px;line-height:17px;min-width:17px}\n\n}\n/* Keep the review entry clear of the floor deliverables list. */\n.dsh-at-host .view-floor .bottom-right {top:154px;right:18px;bottom:auto}\n.dsh-at-host .view-floor .mascot {width:54px;height:54px;font-size:31px}\n.dsh-at-host .view-campus .data-badge {top:88px;left:16px;transform:none}\n@media(max-width:1100px) {\n.dsh-at-host .view-campus .data-badge {top:140px;left:16px;max-width:50vw}\n\n}\n@media(max-width:700px) {\n.dsh-at-host .view-campus .data-badge {top:68px;left:auto;right:10px;max-width:45vw}\n.dsh-at-host .view-floor .bottom-right {display:none}\n\n}\n/* Compact, keyboard-accessible camera remote. */\n.dsh-at-host .camera-control {position:absolute;z-index:13;left:16px;bottom:105px;width:130px;padding:9px 10px;color:var(--ink)}\n.dsh-at-host .camera-control.collapsed {width:96px;padding:6px 9px}\n.dsh-at-host .camera-head {display:flex;align-items:center;justify-content:space-between;font-size:12px;margin-bottom:4px}\n.dsh-at-host .camera-control.collapsed .camera-head {margin:0}\n.dsh-at-host .camera-head button {width:28px;height:26px;border-radius:7px;color:var(--muted);font-size:15px}\n.dsh-at-host .camera-head button:hover, .dsh-at-host .camera-pad button:hover, .dsh-at-host .camera-zoom button:hover {background:#d9e5db;color:#233b30}\n.dsh-at-host .camera-pad {display:grid;grid-template-columns:repeat(3,30px);grid-template-rows:repeat(3,26px);justify-content:center;gap:3px}\n.dsh-at-host .camera-pad button, .dsh-at-host .camera-zoom button {border:1px solid var(--border);border-radius:7px;background:#f4f6f1;color:#485950;font-size:11px;line-height:1}\n.dsh-at-host .camera-up {grid-column:2;grid-row:1}\n.dsh-at-host .camera-left {grid-column:1;grid-row:2}\n.dsh-at-host .camera-reset {grid-column:2;grid-row:2;font-size:16px!important}\n.dsh-at-host .camera-right {grid-column:3;grid-row:2}\n.dsh-at-host .camera-down {grid-column:2;grid-row:3}\n.dsh-at-host .camera-zoom {display:flex;align-items:center;justify-content:center;gap:10px;margin-top:6px;font-size:11px;color:var(--muted)}\n.dsh-at-host .camera-zoom button {width:30px;height:25px;font-size:16px}\n.dsh-at-host .camera-note {text-align:center;margin-top:7px;font-size:10px;color:var(--muted);white-space:nowrap}\n.dsh-at-host .night .camera-pad button, .dsh-at-host .night .camera-zoom button {background:#384d46;color:#edf6f0;border-color:#70877a}\n.dsh-at-host .night .camera-head button:hover, .dsh-at-host .night .camera-pad button:hover, .dsh-at-host .night .camera-zoom button:hover {background:#5a7165;color:#fff}\n.dsh-at-host .view-floor .camera-control {bottom:115px}\n@media(max-width:700px) {\n.dsh-at-host .camera-control, .dsh-at-host .view-floor .camera-control {top:208px;bottom:auto;left:10px}\n.dsh-at-host .camera-control {width:124px}\n.dsh-at-host .view-floor .camera-control {top:132px}\n\n}\n/* In-page review surface. All dynamic evidence is rendered as text, never as HTML. */\n/* 2026-11-09 重建:此前文件被并发写入污染(JS 混入 line 2-282),本版按 review.js 类清单+截图对照重建。\n   视觉对照基线:tower-probe 截图与评阅面板渲染;夜间与三档媒体查询保留。 */\n.dsh-at-host #review-root {--rv-ink:#334d3c;--rv-muted:#81907e;--rv-line:#dbe4d6;--rv-paper:#fffef9;--rv-accent:#2f6556}\n.dsh-at-host #review-root {pointer-events:none;position:absolute;inset:0;z-index:20}\n.dsh-at-host :where(#review-root) button {font:inherit;border:0;background:none;cursor:pointer;color:inherit}\n.dsh-at-host .rv-orbit {color:#6a9c7f}\n.dsh-at-host .rv-eyebrow {font-size:10px;letter-spacing:2.4px;color:#62816d;font-weight:650}\n.dsh-at-host .rv-small-tag {font-size:9px;letter-spacing:1px;color:#88988a;border:1px solid #dfe7d9;border-radius:5px;padding:2px 6px;margin-left:8px;vertical-align:middle}\n/* —— 评阅工作台面板:仅由右下角既有消息入口主动打开 —— */\n.dsh-at-host .rv-shell[hidden] {display:none!important}\n.dsh-at-host .rv-shell {pointer-events:auto;position:absolute;top:86px;right:18px;bottom:22px;width:min(940px,calc(100% - 346px));display:flex;flex-direction:column;overflow:hidden;border:1px solid #d4dfd4;border-radius:20px;background:#fffef9;box-shadow:0 18px 70px #22392e26;backdrop-filter:blur(14px)}\n.dsh-at-host .rv-header {padding:18px 22px 13px;display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #dbe4d6;flex-shrink:0}\n.dsh-at-host .rv-header h2 {font-size:23px;margin:4px 0 0;letter-spacing:-.4px;color:#2e4636}\n.dsh-at-host .rv-header h2>span {font-size:13px;font-weight:600;color:#62816d;margin-left:8px;padding:2px 8px;background:#edf3e9;border-radius:7px;vertical-align:middle}\n.dsh-at-host .rv-header-actions {display:flex;gap:7px;align-items:center}\n.dsh-at-host .rv-header-actions button {border:1px solid #e2e8df;background:#f6f8f3;padding:5px 10px;color:#5b7063;min-height:33px;border-radius:8px}\n.dsh-at-host .rv-header-actions button:hover {background:#eaf0e5}\n.dsh-at-host .rv-connection {font-size:10px;color:#8b7463;margin-right:6px;white-space:nowrap}\n.dsh-at-host .rv-online:before {content:'';display:inline-block;width:6px;height:6px;background:#5c966e;border-radius:50%;margin-right:6px}\n.dsh-at-host .rv-scope {padding:7px 22px;background:#f2f5ed;color:#4d715b;font-size:11px;border-bottom:1px solid #dbe4d6;flex-shrink:0}\n.dsh-at-host .rv-scope>span {font-size:10px;color:#7e8a74;margin-left:10px}\n.dsh-at-host .rv-alert[hidden] {display:none!important}\n.dsh-at-host .rv-alert {margin:0;padding:10px 22px;background:#eaf2e2;font-size:12px;border-bottom:1px solid #d8e5cf;flex-shrink:0}\n.dsh-at-host .rv-alert.rv-error {background:#fbede5;color:#914d35;border-color:#e8cfc1}\n.dsh-at-host .rv-layout {display:grid;grid-template-columns:202px minmax(0,1fr);min-height:0;flex:1;overflow:hidden}\n.dsh-at-host .rv-queue {padding:20px 12px;background:#f5f7f0;border-right:1px solid #dbe4d6;overflow-y:auto;min-width:0}\n.dsh-at-host .rv-queue-heading {padding:0 9px 9px;font-size:11px;font-weight:650;letter-spacing:.5px;color:#81907e}\n.dsh-at-host .rv-queue-heading>span {float:right;font-size:10px;border:1px solid #dfe7d9;padding:0 6px;border-radius:4px}\n.dsh-at-host .rv-machine-heading {margin-top:23px}\n.dsh-at-host .rv-queue-card {width:100%;padding:13px 12px;margin-bottom:8px;border:1px solid transparent;text-align:left;display:block;border-radius:10px}\n.dsh-at-host .rv-queue-card:hover {background:#edf2e7}\n.dsh-at-host .rv-queue-card.rv-selected {background:#fffef9;border-color:#b7c8b4;box-shadow:0 3px 10px #40573b09}\n.dsh-at-host .rv-queue-card-top {display:flex;gap:6px;align-items:center;justify-content:space-between;margin-bottom:7px}\n.dsh-at-host .rv-queue-icon {font-size:19px;color:#617d65;line-height:1}\n.dsh-at-host .rv-queue-card strong {display:block;font-size:13px;color:#334d3c;margin-top:6px}\n.dsh-at-host .rv-queue-card small {display:block;font-size:10px;color:#899383;margin-top:4px}\n.dsh-at-host .rv-status {display:inline-block;font-size:10px;line-height:1.5;padding:2px 6px;border-radius:5px;white-space:nowrap;font-weight:550}\n.dsh-at-host .rv-status-pending {color:#9c7024;background:#faf0d9}\n.dsh-at-host .rv-status-agent-work, .dsh-at-host .rv-status-source-missing {color:#956249;background:#f4e9df}\n.dsh-at-host .rv-status-recorded {color:#42775a;background:#e8f1e5}\n.dsh-at-host .rv-status-deferred {color:#737d79;background:#e6ebe6}\n.dsh-at-host .rv-history-button {display:flex;justify-content:space-between;width:100%;border-top:1px solid #e0e7d9;margin-top:24px;padding:14px 9px;color:#6e7d6b;font-size:11px}\n.dsh-at-host .rv-snapshot {display:block;padding:12px 8px;white-space:pre-line;font-size:10px;color:#8b9585;word-break:break-word;line-height:1.8}\n/* —— 详情区 —— */\n.dsh-at-host .rv-detail {min-width:0;overflow-y:auto;background:#fffef9}\n.dsh-at-host .rv-detail-heading {padding:25px 30px 18px;border-bottom:1px solid #e6ede2}\n.dsh-at-host .rv-detail-heading h3 {font-size:22px;margin:10px 0 6px;letter-spacing:-.3px;color:#2e4636}\n.dsh-at-host .rv-tabs {display:flex;gap:22px;padding:0 30px 0;border-bottom:1px solid #e6ede2}\n.dsh-at-host .rv-tabs button {padding:11px 2px;color:#7c8b7c;font-size:13px;border-bottom:2px solid transparent}\n.dsh-at-host .rv-tabs .rv-tab-active {color:#2f6556;font-weight:650;border-bottom-color:#2f6556}\n.dsh-at-host .rv-detail-body {padding:22px 30px}\n.dsh-at-host .rv-description {font-size:14px;color:#3d5546;line-height:1.75;margin:0 0 18px}\n.dsh-at-host .rv-meta {font-size:12px;color:#7f8e80;margin:0 0 16px}\n.dsh-at-host .rv-section {font-size:11px;font-weight:650;letter-spacing:.8px;color:#81907e;margin:20px 0 10px}\n.dsh-at-host .rv-data-card {background:#f5f8f2;border:1px solid #e0e9da;border-radius:12px;padding:16px 18px;margin-bottom:14px}\n.dsh-at-host .rv-data-grid {display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px}\n.dsh-at-host .rv-data-caption {font-size:10px;letter-spacing:.6px;color:#8b9a8a;margin-bottom:4px}\n.dsh-at-host .rv-data-card strong {font-size:22px;color:#2e4636;display:block;margin:2px 0}\n.dsh-at-host .rv-data-card small {display:block;font-size:11px;color:#7f8e80}\n.dsh-at-host .rv-data-card span {display:block;font-size:10px;color:#8b9a8a;margin-top:4px}\n.dsh-at-host .rv-advice {display:flex;gap:10px;background:#eef4e8;border-radius:10px;padding:12px 14px;font-size:12.5px;color:#41604d;margin:12px 0}\n.dsh-at-host .rv-advice-icon {font-size:15px}\n.dsh-at-host .rv-risk {border-left:4px solid #d9a53f;background:#fbf5e6;border-radius:0 10px 10px 0;padding:12px 14px;font-size:12.5px;color:#7a6120;margin:12px 0}\n.dsh-at-host .rv-check {font-size:12px;color:#5c7364;margin:8px 0;padding-left:16px;position:relative}\n.dsh-at-host .rv-check:before {content:'✓';position:absolute;left:0;color:#5c966e}\n.dsh-at-host .rv-evidence {font-size:12px;color:#5c7364;margin:8px 0;padding-left:16px;position:relative}\n.dsh-at-host .rv-evidence:before {content:'·';position:absolute;left:4px;font-weight:700}\n.dsh-at-host .rv-preview {border:1px solid #e0e9da;border-radius:12px;overflow:hidden;margin:14px 0}\n.dsh-at-host .rv-preview-head {padding:9px 14px;background:#f2f5ed;font-size:11px;color:#62816d;display:flex;justify-content:space-between}\n.dsh-at-host .rv-preview-link {color:#2f6556;text-decoration:underline}\n.dsh-at-host .rv-document {padding:16px;background:#fff;max-height:46vh;overflow:auto;font-size:12px;line-height:1.7;white-space:pre-wrap;color:#3d5546}\n.dsh-at-host .rv-note, .dsh-at-host .rv-note-label {font-size:12px;color:#617d65}\n.dsh-at-host .rv-note-label {font-weight:650;margin-right:6px}\n.dsh-at-host .rv-change {display:inline-block;background:#eef4e8;color:#41604d;border-radius:6px;padding:2px 8px;font-size:11px;margin:2px 4px 2px 0}\n.dsh-at-host .rv-change-arrow {color:#6a9c7f;font-weight:700;margin:0 5px}\n.dsh-at-host .rv-location {font-size:11px;color:#8b9585}\n.dsh-at-host .rv-tags {display:flex;gap:6px;flex-wrap:wrap;margin:10px 0}\n.dsh-at-host .rv-command {font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:11.5px;background:#f2f5ed;border-radius:6px;padding:3px 8px;color:#41604d}\n.dsh-at-host .rv-fineprint {font-size:11px;color:#8b9585;line-height:1.7;margin:14px 0 0}\n.dsh-at-host .rv-version-warning {padding:10px 22px;background:#faf0d9;color:#7a6120;font-size:12px;border-bottom:1px solid #e8dcb8}\n.dsh-at-host .rv-empty {text-align:center;color:#929ba0;padding:26px 12px;font-size:12px}\n.dsh-at-host .rv-empty-icon {font-size:26px;display:block;margin-bottom:8px}\n.dsh-at-host .rv-saved {color:#42775a;font-size:12px}\n.dsh-at-host .rv-table-scroll {overflow-x:auto;max-width:100%}\n.dsh-at-host .rv-text-button {text-decoration:underline;color:#41604d;font-size:12px}\n/* —— 决策区 —— */\n.dsh-at-host .rv-actions {display:flex;gap:8px;flex-wrap:wrap}\n.dsh-at-host .rv-actions button {border:1px solid #cdd9c9;background:#f6f8f3;color:#3d5546;padding:10px 14px;border-radius:10px;font-size:13px;text-align:left}\n.dsh-at-host .rv-actions button:hover {border-color:#8fae8a;background:#eef4e8}\n.dsh-at-host .rv-primary {background:#2f6556;color:#fff;font-weight:650}\n.dsh-at-host .rv-primary:hover {background:#204e41}\n.dsh-at-host .rv-secondary {background:#eef2e9}\n.dsh-at-host .rv-decision-bottom {padding:16px 30px 22px;border-top:1px solid #e6ede2}\n.dsh-at-host .rv-confirm {pointer-events:auto;border:1px solid #d8e5cf;border-radius:14px;background:#f4f8ef;padding:16px 18px;margin-top:12px}\n/* 独立审核 P1:#review-root 为 pointer-events:none,确认弹窗必须显式恢复,否则真实鼠标无法取消/提交 */\n.dsh-at-host .rv-confirm-effect {font-size:12px;color:#41604d;margin:10px 0}\n.dsh-at-host .rv-confirm-x {float:right;color:#7c8b7c;font-size:15px}\n.dsh-at-host .rv-error {color:#914d35}\n.dsh-at-host .rv-toast {position:fixed;left:50%;bottom:26px;transform:translateX(-50%);background:#28322d;color:#fff;border-radius:10px;padding:10px 18px;font-size:13px;z-index:40}\n/* —— 夜间 —— */\n.dsh-at-host .night #review-root {--rv-ink:#dfebdb;--rv-muted:#a7b8a0;--rv-line:#455642;--rv-paper:#27372b}\n.dsh-at-host .night .rv-shell {border-color:#586a50;background:#27372b}\n.dsh-at-host .night .rv-detail, .dsh-at-host .night .rv-queue-card.rv-selected {background:#2c3d30}\n.dsh-at-host .night .rv-detail-heading h3, .dsh-at-host .night .rv-header h2 {color:#e0ead8}\n.dsh-at-host .night .rv-tabs button {color:#adbba1}\n.dsh-at-host .night .rv-tabs .rv-tab-active {color:#d4e5c7}\n.dsh-at-host .night .rv-description, .dsh-at-host .night .rv-meta {color:#afbea5}\n.dsh-at-host .night .rv-queue {background:#243328;border-color:#455642}\n.dsh-at-host .night .rv-scope {background:#2c3d30;color:#a7b8a0;border-color:#455642}\n.dsh-at-host .night .rv-queue-card:hover {background:#33463a}\n.dsh-at-host .night .rv-data-card {background:#2c3d30;border-color:#455642}\n.dsh-at-host .night .rv-data-card strong {color:#dfebdb}\n.dsh-at-host .night .rv-preview {border-color:#455642}\n.dsh-at-host .night .rv-document {background:#223026;color:#c9d6c6}\n.dsh-at-host .night .rv-header-actions button {background:#2c3d30;border-color:#455642;color:#a7b8a0}\n.dsh-at-host .night .rv-alert {background:#33463a;color:#d4e5c7;border-color:#455642}\n/* —— 响应式 —— */\n@media(min-width:1400px) {\n.dsh-at-host .rv-shell {width:min(1000px,calc(100% - 420px))}\n.dsh-at-host .rv-detail-heading {padding:25px 30px 18px}\n.dsh-at-host .rv-detail-body {padding:22px 30px}\n.dsh-at-host .rv-decision-bottom {padding:18px 30px 23px}\n\n}\n@media(max-width:1100px) {\n.dsh-at-host .rv-shell {top:144px;right:12px;bottom:15px;width:calc(100% - 280px)}\n.dsh-at-host .rv-layout {grid-template-columns:174px minmax(0,1fr)}\n.dsh-at-host .rv-queue {padding:15px 8px}\n.dsh-at-host .rv-detail-heading {padding:19px 18px 13px}\n.dsh-at-host .rv-detail-heading h3 {font-size:20px}\n.dsh-at-host .rv-tabs {padding:0 18px;gap:15px}\n.dsh-at-host .rv-detail-body, .dsh-at-host .rv-decision-bottom {padding:18px}\n.dsh-at-host .rv-header {padding:15px 18px 11px}\n.dsh-at-host .rv-connection {display:none}\n.dsh-at-host .rv-scope {padding:7px 18px}\n.dsh-at-host .rv-scope>span {display:block;margin-left:0}\n.dsh-at-host .rv-actions {gap:6px}\n.dsh-at-host .rv-primary, .dsh-at-host .rv-secondary {padding:9px 10px}\n.dsh-at-host .rv-actions .rv-text-button {margin-left:0}\n\n}\n@media(max-width:820px) {\n.dsh-at-host .rv-shell {top:144px;right:10px;left:10px;bottom:12px;width:auto}\n.dsh-at-host .rv-layout {grid-template-columns:175px minmax(0,1fr)}\n\n}\n.dsh-at-host #rv-toast[hidden] {display:none!important}\n/* Night mode: keep text readable on every review surface. */\n.dsh-at-host .night .rv-queue-card strong, .dsh-at-host .night .rv-detail-heading h3, .dsh-at-host .night .rv-header h2 {color:#e3eee0}\n.dsh-at-host .night .rv-queue-card small, .dsh-at-host .night .rv-queue-heading, .dsh-at-host .night .rv-snapshot, .dsh-at-host .night .rv-section, .dsh-at-host .night .rv-fineprint, .dsh-at-host .night .rv-data-card small, .dsh-at-host .night .rv-data-card span, .dsh-at-host .night .rv-data-caption, .dsh-at-host .night .rv-location, .dsh-at-host .night .rv-note, .dsh-at-host .night .rv-note-label, .dsh-at-host .night .rv-evidence, .dsh-at-host .night .rv-check {color:#c1d1bf}\n.dsh-at-host .night .rv-header, .dsh-at-host .night .rv-detail-heading, .dsh-at-host .night .rv-tabs, .dsh-at-host .night .rv-decision-bottom {border-color:#536653}\n.dsh-at-host .night .rv-header h2>span, .dsh-at-host .night .rv-preview-head, .dsh-at-host .night .rv-command, .dsh-at-host .night .rv-change {background:#3b5040;color:#e2eddb}\n.dsh-at-host .night .rv-advice {background:#3a5140;color:#e3efdf}\n.dsh-at-host .night .rv-risk {background:#574c30;color:#fff0c0}\n.dsh-at-host .night .rv-actions button {background:#3a4c3d;border-color:#70856d;color:#f1f7ed}\n.dsh-at-host .night .rv-actions button:hover {background:#4a624d}\n.dsh-at-host .night .rv-confirm {background:#314537;color:#e8f2e4;border-color:#718a70}\n.dsh-at-host .night .rv-confirm-effect, .dsh-at-host .night .rv-muted {color:#d0dfcc}\n.dsh-at-host .night .rv-status-pending {color:#62440d}\n.dsh-at-host .night .rv-status-agent-work, .dsh-at-host .night .rv-status-source-missing {color:#68412d}\n.dsh-at-host .night .rv-status-recorded {color:#28523b}\n.dsh-at-host .night .rv-status-deferred {color:#40504a}\n.dsh-at-host .night .rv-preview-link, .dsh-at-host .night .rv-text-button {color:#b5dfc4}\n.dsh-at-host .night .rv-history-button, .dsh-at-host .night .rv-connection, .dsh-at-host .night .rv-eyebrow, .dsh-at-host .night .rv-scope>span {color:#bdd0b9}\n.dsh-at-host .night .rv-queue-icon {color:#a8cbb0}\n";

    function TowerIcon(props) {
      const size = props && typeof props.size === 'number' ? props.size : 20;
      return h('svg', {
        viewBox: '0 0 64 64', width: size, height: size, 'aria-hidden': true,
        style: { display: 'block', pointerEvents: 'none' },
      },
        h('ellipse', { cx: 32, cy: 54, rx: 26, ry: 5, fill: 'currentColor', opacity: .16 }),
        h('rect', { x: 7, y: 24, width: 12, height: 28, rx: 1.5, fill: props && props.active ? '#8b6cf0' : '#a58ff2' }),
        h('rect', { x: 26, y: 14, width: 12, height: 38, rx: 1.5, fill: props && props.active ? '#e2b13c' : '#eec568' }),
        h('rect', { x: 45, y: 30, width: 12, height: 22, rx: 1.5, fill: props && props.active ? '#7eab4a' : '#9cc466' }),
        h('path', { d: 'M26 14 L32 6 L38 14 Z', fill: 'currentColor', opacity: .85 }),
        h('circle', { cx: 32, cy: 52.5, r: 1.6, fill: '#6cf0c2' })
      );
    }

    function initTower(container) {
      const $ = id => container.querySelector('#' + id);
      const root = $('app');
      const canvas = $('world');
      const ctx = canvas.getContext('2d');
      const labels = $('world-labels');

      let disposed = false;
      let ro = null;
      let raf = 0;

      // 注入 CSS
      let styleEl = container.querySelector('#tower-scoped-style');
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = 'tower-scoped-style';
        styleEl.textContent = APP_CSS;
        container.prepend(styleEl);
      }

      // -------------------------------------------------------------
      // 1. 原版 app.js (只改 URL 路径与容器范围，完全保留原有状态与事件)
      // -------------------------------------------------------------
      const state = {
        scene:'campus', tower:'a', floor:1, yaw:.62, pitch:.60, zoom:1,
        night:false, paused:false, reference:false, activeSession:4,
        reportDate:'2026-11-08', frame:0,
        drag:null, moved:false, flashTimeout:null
      };
      const cameraStorageKey = 'agent-tower.camera.v1';
      const cameraDefaults = scene => scene === 'campus' ? {yaw:.62,pitch:.60,zoom:1} : {yaw:.22,pitch:.70,zoom:1};
      const cameraKey = () => state.scene === 'campus' ? 'campus' : `floor:${state.tower}:${state.floor}`;
      const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
      function readCameras() {
        try { const data = JSON.parse(localStorage.getItem(cameraStorageKey) || '{}'); return data && typeof data === 'object' && !Array.isArray(data) ? data : {}; }
        catch { return {}; }
      }
      function saveCamera() {
        try {
          const cameras=readCameras(); cameras[cameraKey()]={yaw:state.yaw,pitch:state.pitch,zoom:state.zoom};
          localStorage.setItem(cameraStorageKey,JSON.stringify(cameras));
          const note = $('camera-note'); if (note) note.textContent='自动记住视角';
        } catch { const note = $('camera-note'); if (note) note.textContent='浏览器未能保存视角'; }
      }
      function restoreCamera() {
        const defaults=cameraDefaults(state.scene), saved=readCameras()[cameraKey()];
        const valid=saved && ['yaw','pitch','zoom'].every(key=>typeof saved[key]==='number' && Number.isFinite(saved[key]));
        const view=valid?saved:defaults;
        state.yaw=clamp(view.yaw,state.scene==='campus'?.13:-.10,state.scene==='campus'?1.13:.53);
        state.pitch=clamp(view.pitch,.28,.95);state.zoom=clamp(view.zoom,.58,1.8);
      }
      let towers = [];
      let documents = []; // 仅园区汇总；楼层严禁回退到此数组。
      let sessions = []; // 仅园区汇总；楼层严禁回退到此数组。
      let registrySummary = null;
      let unassignedSessions = [];
      let liveMode = 'unavailable';
      let dataAvailable = false;
      let renderedPersonCount = 0;

      const escHtml = value => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
      const arrayOf = value => Array.isArray(value) ? value : [];
      function metaFor(t, floor) { return arrayOf(t?.floorMeta)[floor - 1] || {}; }
      function activeMeta() { return metaFor(currentTower(), state.floor); }
      function floorSessions(meta = activeMeta()) { return arrayOf(meta.sessions); }
      function floorDocuments(meta = activeMeta()) { return arrayOf(meta.documents); }
      function floorActivity(meta = activeMeta()) { return arrayOf(meta.activity); }
      function floorPath(meta = activeMeta()) { return meta.expandedPath || meta.path || '未登记路径'; }
      function isExactFloor(meta = activeMeta()) { return meta.registration === 'exact' && meta.registered === true; }
      function activityParts(activity) {
        if (typeof activity === 'string') return { text: activity, time: '—', status: '已登记' };
        return {
          text: activity?.text || activity?.title || activity?.label || activity?.message || '已登记活动',
          time: activity?.date || activity?.time || activity?.at || '—',
          status: activity?.status || activity?.kind || '已登记',
        };
      }
      function campusSessionCount() {
        const registered = registrySummary?.sessionCount ?? registrySummary?.totalSessions ?? registrySummary?.count;
        return Number.isFinite(registered) ? registered : sessions.length + unassignedSessions.length;
      }
      function setDataBadge(text, offline = false) {
        root.querySelector('.data-badge')?.remove();
        const bar = document.createElement('div');
        bar.className = 'data-badge' + (offline ? ' data-badge-offline' : '');
        bar.textContent = text;
        root.appendChild(bar);
      }
      function updateCampusKpis() {
        const kpis = container.querySelectorAll('#campus-kpis b');
        if (!kpis.length) return;
        kpis.forEach(kpi => { kpi.textContent = '—'; });
        if (!dataAvailable) return;
        kpis[0].textContent = String(towers.length);
        kpis[1].textContent = String(campusSessionCount());
        if (kpis[4]) kpis[4].textContent = String(documents.length);
      }

      (async function bootstrapLive() {
        try {
          const r = await fetch('/dsh-tower/api/tower/state', { cache: 'no-store' });
          if (!r.ok) throw new Error('HTTP ' + r.status);
          const d = await r.json();
          if (disposed) return;
          if (!Array.isArray(d.towers)) throw new Error('数据不完整');
          towers = d.towers;
          sessions = arrayOf(d.sessions);
          documents = arrayOf(d.documents);
          unassignedSessions = arrayOf(d.unassignedSessions);
          registrySummary = d.registrySummary && typeof d.registrySummary === 'object' ? d.registrySummary : null;
          liveMode = d.liveMode || 'snapshot-on-load';
          dataAvailable = true;
          state.reportDate = String(d.generatedAt || '').slice(0, 10);
          updateCampusKpis();
          setDataBadge(`打开时快照 · ${String(d.source || '本机登记').slice(0, 46)} · 楼层仅显示本层登记`);
          if (state.scene === 'floor') enterFloor(state.tower, state.floor, true);
          else goCampus(true, true);
        } catch (e) {
          if (disposed) return;
          towers = []; sessions = []; documents = []; unassignedSessions = []; registrySummary = null;
          liveMode = 'unavailable'; dataAvailable = false; renderedPersonCount = 0;
          updateCampusKpis();
          setDataBadge('数据不可用 · ' + (e.message || e), true);
          goCampus(true, true);
        }
        resize();
      })();

      const miniCollapse = $('mini-collapse');
      if (miniCollapse) {
        miniCollapse.addEventListener('click', () => {
          const body = $('mini-map-body'), tip = container.querySelector('.mini-tip');
          const collapsed = body.style.display === 'none';
          body.style.display = collapsed ? '' : 'none';
          if (tip) tip.style.display = collapsed ? '' : 'none';
          $('minimap').style.width = collapsed ? '' : '132px';
          $('minimap').style.height = collapsed ? '' : '46px';
          miniCollapse.textContent = collapsed ? '⌄' : '⌃';
        });
      }

      let W=0,H=0,DPR=1,unit=72;
      let hotspots=[];
      function resize() {
        if (!canvas) return;
        const r=canvas.getBoundingClientRect(); W=r.width; H=r.height;
        if (!W || !H) return;
        DPR=Math.min(devicePixelRatio||1,2);
        canvas.width=Math.round(W*DPR); canvas.height=Math.round(H*DPR);
        ctx.setTransform(DPR,0,0,DPR,0,0);
        draw(); rebuildLabels();
      }
      function currentTower(){return towers.find(t=>t.id===state.tower)||towers[0];}
      function settings(){
        const minDim=Math.min(W/1374,H/1120);
        unit=(state.scene==='campus'?55:70)*Math.max(.62,minDim)*state.zoom;
        if(state.scene==='floor' && H<850)unit=70*Math.max(.66,Math.min(W/1374,H/1000))*state.zoom;
        if(root.classList.contains('review-open') && W < 820 && window.innerWidth > 820) {
          unit = Math.min(unit, Math.max(12, (W - 32) / (state.scene === 'campus' ? 17 : 16)) * state.zoom);
        }
      }
      function project(x,y,z){
        const c=Math.cos(state.yaw),s=Math.sin(state.yaw);
        const rx=x*c-z*s;
        const rd=x*s+z*c;
        const ox=W*(state.scene==='campus'?.56:.54);
        const oy=H*(state.scene==='campus'?.365:.54);
        return {x:ox+rx*unit,y:oy+rd*unit*Math.sin(state.pitch)-y*unit*Math.cos(state.pitch),depth:rd};
      }
      const P=(x,y,z)=>project(x,y,z);
      function poly(ps,fill,stroke=null,sw=1,alpha=1){
        ctx.save();ctx.globalAlpha=alpha;ctx.beginPath();
        ps.forEach((p,i)=>{let q=Array.isArray(p)?P(...p):p;i?ctx.lineTo(q.x,q.y):ctx.moveTo(q.x,q.y)});
        ctx.closePath();if(fill){ctx.fillStyle=fill;ctx.fill()}if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=sw;ctx.stroke()};ctx.restore();
      }
      function strokeLine(pts,color,width=1,alpha=1){
        ctx.save();ctx.beginPath();pts.forEach((p,i)=>{const q=Array.isArray(p)?P(...p):p;i?ctx.lineTo(q.x,q.y):ctx.moveTo(q.x,q.y)});ctx.lineWidth=width;ctx.strokeStyle=color;ctx.globalAlpha=alpha;ctx.lineCap='round';ctx.lineJoin='round';ctx.stroke();ctx.restore();
      }
      function rect3(x,y,z,w,d,color,stroke=null,sw=1){poly([[x-w/2,y,z-d/2],[x+w/2,y,z-d/2],[x+w/2,y,z+d/2],[x-w/2,y,z+d/2]],color,stroke,sw)}
      function box(x,y,z,w,h,d,colors={top:'#f5f0df',front:'#d6cbad',right:'#bdbaa8'},stroke=null){
        let x0=x-w/2,x1=x+w/2,z0=z-d/2,z1=z+d/2,y1=y+h;
        poly([[x0,y,z1],[x1,y,z1],[x1,y1,z1],[x0,y1,z1]],colors.front,stroke,.7);
        poly([[x1,y,z0],[x1,y,z1],[x1,y1,z1],[x1,y1,z0]],colors.right,stroke,.7);
        poly([[x0,y1,z0],[x1,y1,z0],[x1,y1,z1],[x0,y1,z1]],colors.top,stroke,.7);
      }
      function disc(x,y,z,r,color,stroke=null,dy=1){
        const p=P(x,y,z);ctx.save();ctx.beginPath();ctx.ellipse(p.x,p.y,r*unit*.75,r*unit*.42*dy,-.11,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=2;ctx.stroke()};ctx.restore();
      }
      function ball(x,y,z,r,color,shade=true){
        const p=P(x,y,z),rr=r*unit;ctx.save();ctx.beginPath();ctx.arc(p.x,p.y,rr,0,Math.PI*2);
        if(shade){let g=ctx.createRadialGradient(p.x-rr*.35,p.y-rr*.45,rr*.05,p.x,p.y,rr);g.addColorStop(0,lighten(color,25));g.addColorStop(1,color);ctx.fillStyle=g}else ctx.fillStyle=color;
        ctx.fill();ctx.restore();
      }
      function lighten(hex,n){if(!hex.startsWith('#')||hex.length!==7)return hex;let v=hex.slice(1);return '#'+[0,2,4].map(i=>Math.min(255,parseInt(v.slice(i,i+2),16)+n).toString(16).padStart(2,'0')).join('')}
      function cylinder(x,y,z,r,h,color){disc(x,y,z,r*.95,'#b3a78d');strokeLine([[x,y,z],[x,y+h,z]],color,Math.max(2,r*unit*.7));ball(x,y+h,z,r,color,false)}
      function ground(){
        let gr=ctx.createLinearGradient(0,0,W,H);gr.addColorStop(0,state.night?'#283f46':'#f8f0d8');gr.addColorStop(.50,state.night?'#263942':'#eaf2f7');gr.addColorStop(1,state.night?'#1b2933':'#edf5fb');ctx.fillStyle=gr;ctx.fillRect(0,0,W,H);
        for(let i=0;i<6;i++){const x=W*(.45+i*.09),y=H*(.12+(i%3)*.055);ctx.fillStyle=state.night?'#c7d1ca07':'#ffffff27';ctx.beginPath();ctx.arc(x,y,unit*(1.3+i%2),0,Math.PI*2);ctx.fill()}
        const grass=state.night?'#466e53':'#8fc171';
        poly([{x:-100,y:H*.03},{x:W+100,y:H*.45},{x:W+100,y:H+100},{x:-100,y:H+100}],grass);
        if(!state.night){poly([{x:0,y:H*.05},{x:W*.31,y:H*.31},{x:W*.12,y:H*.55},{x:0,y:H*.43}],'#8fc16e')}
      }
      function road(x,z,w,d,orientation='x'){
        rect3(x,-.018,z,w,d,state.night?'#8a8980':'#ebe9dc');rect3(x,.006,z,w-.22,d-.22,state.night?'#73787a':'#b4b8b2');
        if(orientation==='x')for(let i=-w/2+.35;i<w/2-.35;i+=.85)rect3(x+i,.013,z,.30,.035,'#f9f9e8');
        else for(let i=-d/2+.35;i<d/2-.35;i+=.85)rect3(x,.013,z+i,.035,.3,'#f9f9e8');
      }
      function tree(x,z,s=.6,alt=false){
        disc(x,.025,z,s*.56,'#659d5a54');
        strokeLine([[x,.04,z],[x,s*.52,z]],'#967d49',Math.max(2,unit*.06*s));
        const cc=alt?['#75a75e','#81bd6b','#9dcc82']:['#6ba968','#81b96d','#97cf82'];
        ball(x,s*.76,z,s*.43,cc[0]);ball(x-s*.24,s*.62,z+s*.12,s*.31,cc[1]);ball(x+s*.14,s*.90,z-s*.06,s*.27,cc[2]);
      }
      function lamp(x,z){
        strokeLine([[x,.02,z],[x,1.05,z]],'#91714d',2);
        const p=P(x,1.08,z);ctx.save();ctx.shadowColor='#ffc263';ctx.shadowBlur=11;ctx.fillStyle='#f5bc60';ctx.fillRect(p.x-3,p.y-3,6,7);ctx.restore();
      }
      function bench(x,z,angle=0){
        box(x,.08,z,.43,.09,.14,{top:'#b67849',front:'#7b5134',right:'#8b6748'});box(x,.19,z-.08,.43,.08,.07,{top:'#c48d58',front:'#845a3c',right:'#916c4a'});
      }
      function pond(x,z){
        disc(x,.035,z,1.28,'#fdf7e7');disc(x,.048,z,1.14,'#6bb7c7');disc(x,.057,z,.92,'#3899b8');
        disc(x,.071,z,.20,'#bfe9e8');let p=P(x,.11,z);ctx.save();ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.beginPath();ctx.ellipse(p.x,p.y,9,4,0,0,7);ctx.stroke();ctx.restore();
        strokeLine([[x,.12,z],[x,.52,z]],'#e7f9f1',2);ball(x,.54,z,.06,'#e8f7e5',false);
        bench(x-.5,z+.9);
      }
      function planters(){
        for(const [x,z,s] of [[-5.4,3.9,.42],[-4.1,4.0,.30],[-4.9,2.7,.45],[-3.7,2.4,.42],[-1.4,3.0,.65],[1.3,3.9,.47],[4.3,3.7,.48],[5.6,1.4,.50],[5.8,-2.4,.47],[-5.8,-1.8,.46],[6.1,-.5,.40]])tree(x,z,s);
        for(const [x,z] of [[-5.7,4.5],[-3,4.8],[-.2,5.1],[2.5,4.7],[5.2,4.8],[-6.1,1.2],[6.5,1.0],[.7,-3.7]])lamp(x,z);
      }
      function campusGround(){
        ground();
        road(0,5.95,17,1.55,'x');road(2,10,1.2,10,'z');
        rect3(-9,.045,1,6.5,7.5,state.night?'#69885e':'#a3cc7a','#f7f6e8',2);
        road(-8.4,4.0,6,.6,'x');
        rect3(-1.5,-.05,12.1,8.4,5.5,'#d7deba','#f5f2e3',1.5);
        rect3(-1.5,.00,12.1,8.1,5.2,state.night?'#8a9d75':'#cbd3a9');
        for(let i=-5;i<=5;i+=1.4)strokeLine([[i,.05,9.65],[i,.05,9.45]],'#8a834d',2);
        for(let i=-5;i<=2;i+=1.4)strokeLine([[i,.05,14.55],[i,.05,14.4]],'#8a834d',2);
        box(-2.3,.015,12.0,.8,.17,.35,{top:'#ecb638',front:'#b98627',right:'#bf932d'});
        box(1.15,.025,13.0,.62,.4,.52,{top:'#f6c34d',front:'#bb9035',right:'#9e8d4b'});
        rect3(0,-.10,.40,13.3,9.4,'#eceee0','#f7f4e5',2.2);
        rect3(0,-.045,.4,12.95,9.05,state.night?'#69925f':'#9eca7b');
        rect3(0,-.02,.55,12.15,8.05,state.night?'#78a36c':'#98c774');
        rect3(.1,.005,-.36,7.55,4.25,'#e7e0c9');
        rect3(.15,.012,-.35,6.7,3.6,'#efe9d7');
        strokeLine([[-5.9,.03,1.2],[-3.8,.03,-1.1],[-2.8,.03,-2.9]],'#f5f0d8',19);
        strokeLine([[1.5,.026,3.7],[3.7,.026,2.6],[4.9,.026,2.0]],'#f0ead5',20);
        strokeLine([[.3,.025,3.8],[.8,.025,4.5],[1.2,.025,4.5]],'#e7d8b6',14);
        for(let i=0;i<4;i++)disc(-.35+i*.44,.028,4.25,.24,i%2?'#d6d7b2':'#efead3');
        pond(-4.20,2.6);
        planters();
        disc(1.6,.02,2.0,.49,'#b5bfa1');disc(1.6,.03,2,.23,'#e6e7da');disc(1.6,.04,2,.11,'#a2be9d');
        rect3(5.13,.018,3.62,2.05,1.15,'#d9d8c9','#eae4d5',2);
        for(let i=0;i<3;i++){
          const x=4.52+i*.59,z=3.69;
          box(x,.02,z,.46,.12,.75,{top:['#e59c82','#6b97b7','#dad9d3'][i],front:'#697d83',right:'#879a93'});
          box(x,.14,z-.04,.3,.09,.3,{top:'#bfcbd3',front:'#69829c',right:'#a1b0b5'});
        }
        bench(-4.9,1.2);bench(3.3,4.3);bench(5.0,.4);bench(-5,4.4);
        box(3.1,.02,2.7,1.65,.2,.22,{top:'#9e6e49',front:'#6f5035',right:'#9f6a43'});
        for(let dx of [-.6,.6])box(3.1+dx,.01,2.7,.13,1.05,.13,{top:'#865a35',front:'#77502c',right:'#8c603e'});
        box(-10,.005,2.3,1.8,.3,1.5,{top:'#b27d4d',front:'#7f5637',right:'#a07145'});
        box(-9.4,.06,-1,.5,.04,.7,{top:'#fff7d9',front:'#e8e0d7',right:'#d3d6c0'});
        box(-10.7,.06,-.5,.5,.04,.7,{top:'#fff7d9',front:'#e8e0d7',right:'#d3d6c0'});
        tree(-10.5,-2.2,.5);tree(-8.3,-2.3,.45);tree(-8.5,3.2,.4);
        tree(-.5,11.7,.34);tree(3.3,12,.4);tree(6.9,3.0,.42);
      }
      function towerModel(t){
        const {x,z}=t;
        disc(x,-.02,z,1.7,'#28362b1c');
        box(x,.035,z,2.35,.28,2.25,{top:'#ddd9cb',front:'#b1b4a6',right:'#acb4ac'});
        box(x,.31,z,1.95,5.37,1.95,{top:'#b8c3c8',front:state.night?'#4b687d':'#778fa3',right:state.night?'#517087':'#96adba'},'#718692');
        for(let i=0;i<10;i++){
          const y=.42+i*.51;
          poly([[x-1,y+.04,z+1.00],[x+1,y+.04,z+1.00],[x+1,y+.42,z+1.00],[x-1,y+.42,z+1.00]],i%2?'#aac1d0':'#bfd5de',null,1,.67);
          poly([[x+.99,y+.05,z-1],[x+.99,y+.05,z+1],[x+.99,y+.42,z+1],[x+.99,y+.42,z-1]],i%2?'#92adb9':'#c4cfd3',null,1,.82);
          box(x,y+.43,z,2.12,.055,2.16,{top:'#e7e1d1',front:'#d8d6ce',right:'#c6c5bd'});
          for(let j=-.53;j<=.54;j+=.53)strokeLine([[x+j,y+.05,z+1.03],[x+j,y+.40,z+1.03]],'#e9e8d6',1.5);
          strokeLine([[x+1.01,y+.07,z-.25],[x+1.01,y+.39,z-.25]],'#e6e7e2',1.2);
        }
        for(const dx of [-.94,.94])box(x+dx,.31,z,0.11,5.45,.11,{top:'#bdcbd3',front:'#e4e3d8',right:'#d9d7cc'});
        box(x,5.77,z,2.33,.14,2.32,{top:'#e9e2cc',front:'#b3afa1',right:'#d2c9b3'});
        box(x+.32,5.91,z-.15,.68,.18,.55,{top:'#d2d3cd',front:'#aeb1aa',right:'#c5c7bd'});
        box(x+.29,6.10,z-.15,.12,.08,.12,{top:'#adb5b9',front:'#919fa4',right:'#939fa5'});
        box(x-.25,.29,z+1.13,.55,.75,.16,{top:'#d7b478',front:'#72543a',right:'#715638'});
        poly([[x-.42,.32,z+1.24],[x-.11,.32,z+1.24],[x-.11,.90,z+1.24],[x-.42,.90,z+1.24]],'#47808b');
        strokeLine([[x+.66,5.87,z-.6],[x+.66,6.55,z-.6]],'#e0a562',1.4);ball(x+.66,6.55,z-.6,.035,'#e8b273',false);
        if(t.id==='a'){
          strokeLine([[x-.55,5.85,z-.45],[x-.55,7.07,z-.45]],'#c39a40',3);
          strokeLine([[x-.55,7.06,z-.45],[x+.35,7.06,z-.45]],'#c39a40',2);
          strokeLine([[x+.25,7.03,z-.45],[x+.25,6.30,z-.45]],'#b79238',1.5);
          strokeLine([[x-.55,7.07,z-.45],[x+.20,6.15,z-.45]],'#c39a40',1.4);
          strokeLine([[x+.28,6.22,z-.45],[x+.28,5.80,z-.45]],'#b79238',1);
          box(x-.7,5.93,z-.28,.24,.16,.27,{top:'#d9a538',front:'#b78a2e',right:'#b58d3b'});
        }
        hotspots.push({scene:'campus',kind:'tower',id:t.id,point:P(x,2.5,z),r:90});
      }
      function campus(){campusGround();towers.forEach(towerModel)}
      function wallPanel(x,y,z,w,h,fill){poly([[x-w/2,y,z],[x+w/2,y,z],[x+w/2,y+h,z],[x-w/2,y+h,z]],fill)}
      function roomFloor(){
        let bg=ctx.createLinearGradient(0,0,W,H);bg.addColorStop(0,'#f5f2e7');bg.addColorStop(.55,'#edf4f6');bg.addColorStop(1,'#fffaf0');ctx.fillStyle=state.night?'#273139':bg;ctx.fillRect(0,0,W,H);
        for(let i=0;i<6;i++){ctx.fillStyle='#ffffff24';ctx.beginPath();ctx.arc(W*(.55+i*.07),H*(.15+(i%3)*.055),unit*(1.5+i%2),0,Math.PI*2);ctx.fill();}
        rect3(0,-.30,0,14.1,10.0,'#f4eedc');
        box(0,-.20,0,14.0,.23,9.6,{top:'#e9e5d8',front:'#b9b2a0',right:'#d6cdb8'});
        rect3(0,.055,0,13.7,9.25,'#eee9da','#fdfaf0',1);
        for(let x=-6.4;x<6.4;x+=1.05)strokeLine([[x,.058,-4.58],[x,.058,4.58]],'#cfcbbb',.75,.27);
        for(let z=-4.45;z<4.45;z+=1.05)strokeLine([[-6.7,.059,z],[6.7,.059,z]],'#cfcbbb',.75,.26);
        box(0,.0,-4.56,13.9,3.65,.22,{top:'#fbf8eb',front:'#eae5d9',right:'#ded8cb'});
        box(0,3.56,-4.58,14.0,.16,.42,{top:'#fcf7e8',front:'#eae2d6',right:'#d9d3c3'});
        box(-6.85,.05,-.10,.22,3.5,8.95,{top:'#f4efdf',front:'#eae5d7',right:'#d8d2c1'});
        box(-2.15,1.6,-4.36,7.1,1.75,.20,{top:'#5d4c3d',front:'#4e3d30',right:'#453c30'});
        const docs=floorDocuments();
        const names=Array.from({length:6},(_,i)=>String(docs[i]?.name || '未登记'));
        for(let i=0;i<6;i++){
          const x=-5.13+i*1.13;
          box(x,1.81,-4.20,.87,1.27,.08,{top:'#a78254',front:'#d8be91',right:'#8b7053'});
          wallPanel(x,1.9,-4.13,.63,.88,'#fff7ed');
          wallPanel(x,2.14,-4.12,.25,.28,'#e55355');
          const p=P(x,2.28,-4.10);textAt('DOC',p.x,p.y,9,'#fff',true);
          const p2=P(x,1.64,-4.04);textAt(names[i].slice(0,8),p2.x,p2.y+3,9,'#f9efdd');
        }
        box(3.34,1.55,-4.33,2.0,1.5,.16,{top:'#344a58',front:'#1a3547',right:'#21394b'});
        wallPanel(3.34,1.6,-4.22,1.75,1.18,'#173245');
        for(let i=0;i<5;i++){let y=1.77+i*.22;strokeLine([[2.62,y,-4.1],[4.07,y,-4.1]],'#426176',.7);}
        const k=P(3.30,2.72,-4.11);textAt('评阅档案 · 打开时快照',k.x,k.y,11,'#c5d9e8',true);
        const wallLines=['评阅档案材料','本层交付物  '+docs.length,'打开时快照',docs.length?'真实会话档案':'未登记空态'];
        for(let i=0;i<4;i++){let p=P(2.65,2.43-i*.18,-4.04);textAt(wallLines[i],p.x,p.y,9,'#d5e2ec')}
        box(5.55,0,-4.31,2.1,2.58,.25,{top:'#f3d3a0',front:'#f7dba8',right:'#e1bb86'});
        strokeLine([[5.55,.09,-4.12],[5.55,2.52,-4.12]],'#c2a37a',3);
        for(const x of [5.4,5.71])disc(x,1.23,-4.08,.04,'#ad8154');
        box(4.8,3.45,-4.55,1.6,.16,.40,{top:'#f3c15b',front:'#db9d24',right:'#b88930'});
      }
      function desk(x,z,wide=.95){
        box(x,.55,z,wide,.11,.60,{top:'#d7a875',front:'#b47c50',right:'#ab7248'});
        for(const dx of [-wide*.35,wide*.35])box(x+dx,.08,z,.10,.45,.10,{top:'#866a4c',front:'#896b4c',right:'#7a6146'});
        box(x,.70,z-.10,.27,.27,.09,{top:'#546875',front:'#465b65',right:'#718b99'});
        box(x,.62,z+.10,.28,.05,.22,{top:'#71818e',front:'#6f8590',right:'#829096'});
      }
      function person(x,z,i){
        const clothes=['#7896a0','#607f8b','#bf778c','#cba57d','#8c9ba3','#4f6982'];
        box(x,.11,z+.14,.32,.31,.28,{top:'#69818c',front:'#506977',right:'#758997'});
        box(x,.31,z+.06,.32,.37,.24,{top:clothes[i%clothes.length],front:clothes[i%clothes.length],right:'#58717c'});
        ball(x,.80,z+.06,.18,['#dca782','#e9bc94','#c49575'][i%3]);
        ball(x,.84,z-.045,.172,['#2e4541','#554b47','#313a3b'][i%3],false);
      }
      function meetingArea(){
        rect3(0,.085,2.8,11.7,2.25,'#aaa9a744');
        for(let x=-5.0;x<-1.4;x+=2.1){
          box(x,.12,2.66,1.5,.25,.65,{top:'#9ba6ac',front:'#7d8b92',right:'#8f9ea7'});
          box(x,.36,2.40,.47,.62,.12,{top:'#637883',front:'#536b78',right:'#687d89'});
          strokeLine([[x,.25,2.48],[x,.83,2.45]],'#586f7a',3);
          disc(x+.2,.20,2.98,.06,'#ef9953');
        }
        box(2.5,.18,2.45,1.7,1.18,.68,{top:'#7c8998',front:'#727f89',right:'#606c78'});
        box(2.7,.16,3.31,1.2,.32,.54,{top:'#838d98',front:'#6a7985',right:'#6b7885'});
        strokeLine([[1.9,.19,2.45],[1.9,.95,2.45]],'#596d7f',3);
        strokeLine([[3.10,.17,2.45],[3.10,1.12,2.45]],'#596d7f',3);
        box(4.53,.1,2.88,1.0,.37,1.3,{top:'#89969b',front:'#657986',right:'#6b7a82'});
        for(let x of [-.65,.0,.65]){disc(x,.11,3.45,.14,'#8fa5aa');ball(x,.18,3.45,.07,'#e1a15c',false)}
        box(-2.5,.11,3.78,.38,.55,.55,{top:'#aa90c8',front:'#9477b5',right:'#ad95c5'});
        box(-1.8,.11,3.78,.38,.66,.55,{top:'#d78c9a',front:'#bd697d',right:'#d38b99'});
        rect3(.30,.08,.78,2.55,1.55,'#dce9de55');
        box(.3,.28,.75,1.57,.22,.83,{top:'#c49b71',front:'#a77f58',right:'#b58c61'});
        for(const dx of [-.85,.85])for(const dz of [-.55,.55])box(.3+dx,.1,.75+dz,.27,.29,.25,{top:'#87939a',front:'#73818d',right:'#8597a0'});
        for(const x of [-1.03,1.67])strokeLine([[x,.15,-.16],[x,1.83,-.16]],'#90a3a5',1.3);
        for(const x of [-1.03,1.67])strokeLine([[x,.15,1.65],[x,1.83,1.65]],'#90a3a5',1.3);
        strokeLine([[-1.03,1.83,-.16],[1.67,1.83,-.16]],'#a0afb1',1.4);
        strokeLine([[-1.03,1.83,1.65],[1.67,1.83,1.65]],'#a0afb1',1.4);
        poly([[-1.03,.12,1.65],[1.67,.12,1.65],[1.67,1.83,1.65],[-1.03,1.83,1.65]],'#d4edeb',null,1,.15);
      }
      function seatSlot(index) {
        if (index < 10) return [-5.9 + index * 1.23, 0.85, -2.05 + (index % 2) * 0.11];
        return [-5.9 + (index - 10) * 1.5, 0.85, -3.0];
      }
      function floorPeople(){
        const meta=activeMeta();
        const peopleCount=isExactFloor(meta)?Math.min(13,floorSessions(meta).length):0;
        renderedPersonCount=peopleCount;
        for(let i=0;i<10;i++){
          const [x, , z] = seatSlot(i);
          desk(x,z,.82);if(i<peopleCount)person(x,z-.32,i);
        }
        for(let i=0;i<3;i++){
          const [x, , z] = seatSlot(i + 10);
          desk(x,z,.8);if(i+10<peopleCount)person(x,z-.23,i+5);
        }
        tree(-6.6,-3.8,.34);tree(6.3,-2.2,.48);
      }
      function floor(){roomFloor();meetingArea();floorPeople()}
      function textAt(text,x,y,size=12,color='#eee',bold=false){ctx.save();ctx.font=`${bold?'bold ':''}${size}px ui-monospace,monospace`;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=color;ctx.fillText(text,x,y);ctx.restore()}
      function draw(){
        if(!W||!H)return;
        settings();ctx.clearRect(0,0,W,H);hotspots=[];renderedPersonCount=0;
        state.scene==='campus'?campus():floor();
        if(state.night){ctx.fillStyle='#13202a35';ctx.fillRect(0,0,W,H)}
      }
      function place(el,x,y,dx=0,dy=0){el.style.left=`${Math.round(x+dx)}px`;el.style.top=`${Math.round(y+dy)}px`}
      function dom(tag, cls='', text) { const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=String(text);return node; }
      function label(content,cls,pt,onClick,dx=0,dy=0,title=''){
        const el=document.createElement('button');el.type='button';el.className='world-label '+cls;
        if(content&&typeof content.nodeType==='number')el.appendChild(content);else el.textContent=String(content??'');
        el.title=title||el.textContent;place(el,pt.x,pt.y,dx,dy);el.addEventListener('click',e=>{e.stopPropagation();onClick?.()});labels.appendChild(el);return el;
      }
      function twoLineLabel(title, subtitle){const fragment=document.createDocumentFragment();fragment.append(document.createTextNode(title),dom('br'),dom('span','',subtitle));return fragment}
      function truncate(str,len=7){const value=String(str||'');return value.length>len?value.slice(0,len-1)+'…':value}
      function rebuildLabels(){
        if (!labels) return;
        labels.replaceChildren();const pillsContainer = $('floor-pills'); if (pillsContainer) pillsContainer.replaceChildren();
        if(state.scene==='campus'){
          towers.forEach(t=>{
            const top=P(t.x,6.05,t.z);
            const st = t.status && t.status!=='实时' ? t.status : '打开时快照';
            const dot = /权威/.test(st)?'🟣':/暂停|未接|不可用/.test(st)?'🟡':/部分/.test(st)?'🟠':'🟢';
            label(`${dot} ${st}`,'tower-status',top,()=>openTower(t.id),25,-14,'查看'+t.label);
            const ff=P(t.x,0.18,t.z+1.15);
            const footer=dom('span');footer.append(dom('b','',t.label),document.createTextNode(` │ ${arrayOf(t.floors).length} 个入口`));
            label(footer,'tower-footer',ff,()=>openTower(t.id),0,-3,'进入'+t.label);
            arrayOf(t.floors).forEach((name,j)=>{
              const p=P(t.x, .64+j*.51,t.z+1.12);
              const meta = metaFor(t,j+1);
              const tip = `${t.label} F${j+1}: ${meta.what || name}${meta.source?' (来源:'+meta.source+')':''}`;
              const content=dom('span');content.append(dom('span','floor-num',String(j+1).padStart(2,'0')),document.createTextNode(truncate(name,7)));
              const floorLabel = label(content,'tower-floor',p,()=>enterFloor(t.id,j+1),-20,-2,tip);
              floorLabel.dataset.tower = t.id; floorLabel.dataset.floor = String(j+1);
            });
          });
          label(twoLineLabel('乒乓球台','休闲设施 · 对打待实装'),'sign-label',P(-9.85,.45,-1.35),()=>toast('乒乓球台：园区休闲设施(表现隐喻),对打玩法待实装'),0,-18);
          label(twoLineLabel('电玩城','休闲设施 · 小游戏待实装'),'sign-label',P(-10,1.0,2.3),()=>toast('电玩城：互动设施(表现隐喻),小游戏待实装'),-9,3);
          label(twoLineLabel('预留视图 · org-lining','待平台授权'),'sign-label',P(-1.2,.45,11),()=>toast('组织视图已预留,数据待授权,不预填'),0,-15);
          if(dataAvailable)label(twoLineLabel('园区汇总',`登记会话 ${campusSessionCount()} · 未分配 ${unassignedSessions.length}`),'sign-label',P(8.0,.5,1.8),showReport,0,1);
          label(twoLineLabel('打开时快照','未登记楼层显示空态'),'sign-label',P(8.25,.2,3.6),()=>toast('楼层只读取当前 floorMeta；未登记目录不补会话或交付物'),0,3);
        } else {
          const f=$('floor-pills');
          const currentSessions=floorSessions();
          const maxPills = Math.min(13, currentSessions.length);
          for(let index = 0; index < maxPills; index++){
            const session = currentSessions[index];
            const txt=String(session.title||'未命名会话').replace(/^页面决定\s*[·・]\s*/, '').replace(/（.*$/, '').trim();
            const [x,y,z]=seatSlot(index);
            let p=P(x,y,z);let b=document.createElement('button');b.type='button';b.className='session-pill';const dot=document.createElement('span');dot.className='dot';b.append(dot,document.createTextNode(txt));b.title=String(session.title||txt);b.setAttribute('aria-label',b.title);place(b,p.x,p.y);b.addEventListener('click',()=>openSession(index));if(f)f.appendChild(b);
          }
          if(currentSessions.length > 13){
            const overflow = currentSessions.length - 13;
            let p=P(-0.5, 0.85, -3.0);let b=document.createElement('button');b.type='button';b.className='session-pill pinned';b.textContent=`+${overflow} 更多会话`;b.title=`本层共 ${currentSessions.length} 个会话，点击查看全部`;place(b,p.x,p.y);b.addEventListener('click',showSessions);if(f)f.appendChild(b);
          }
          label(`本层交付物 · ${floorDocuments().length}`,'tower-status',P(5.3,2.72,-4.3),()=>toggleArtifacts(true),28,-30);
        }
        container.dispatchEvent(new CustomEvent('tower:scene-updated'));
      }

      function openTower(id){
        const t=towers.find(x=>x.id===id);
        if (!t) return;
        const floorNames=arrayOf(t.floors);
        const totals=floorNames.reduce((sum,_,i)=>{const meta=metaFor(t,i+1);sum.sessions+=floorSessions(meta).length;sum.documents+=floorDocuments(meta).length;return sum},{sessions:0,documents:0});
        const rows=floorNames.map((name,i)=>`<button class="modal-row" data-enter="${escHtml(t.id)}/${i+1}"><span class="session-status">F${i+1}</span><strong>${escHtml(name)}</strong><span class="right">${floorSessions(metaFor(t,i+1)).length} 会话 · ${floorDocuments(metaFor(t,i+1)).length} 材料 ›</span></button>`).join('');
        openModal(`${t.label} · ${t.desc}`,`<p>${floorNames.length} 个项目楼层，点击任意楼层进入。每层只显示本层真实会话与评阅档案材料；未登记目录显示空态。</p><div class="modal-grid"><div class="modal-kpi"><small>项目楼层</small><strong>${floorNames.length}</strong></div><div class="modal-kpi"><small>逐层会话合计</small><strong>${totals.sessions}</strong></div><div class="modal-kpi"><small>逐层材料合计</small><strong>${totals.documents}</strong></div></div><div class="modal-section">选择楼层</div>${rows}<p class="plan-note">打开时快照；不使用园区会话或文档给楼层兜底。</p>`,'建筑');
        $('modal-body').querySelectorAll('[data-enter]').forEach(b=>b.addEventListener('click',()=>{let [towerId,f]=b.dataset.enter.split('/');closeModal();enterFloor(towerId,+f)}));
      }

      function enterFloor(id,floor=1,preserveView=false){
        const t=towers.find(x=>x.id===id);
        if (!t || !arrayOf(t.floors)[floor-1]) return;
        state.scene='floor';state.tower=t.id;state.floor=floor;state.activeSession=null;
        if(!preserveView)restoreCamera();state.reference=false;
        const refLayer = $('reference-layer'); if (refLayer) refLayer.classList.add('hidden');
        const refImg = $('reference-image'); if (refImg) refImg.src='/dsh-tower/api/asset?name=reference-floor';
        root.classList.remove('view-campus');root.classList.add('view-floor');
        for(const eid of ['floor-heading','sessions-btn','floor-pills','activity-card','artifacts-card']) {
          const el = $(eid); if (el) el.classList.remove('hidden');
        }
        const meta=activeMeta(), currentSessions=floorSessions(meta), currentDocuments=floorDocuments(meta), currentActivity=floorActivity(meta);
        const floorName=t.floors[floor-1]||t.name;
        const ft = $('floor-title'); if (ft) { ft.textContent=String(floorName).split(' — ')[0]; ft.title=floorName; }
        const fp = $('floor-path'); if (fp) { fp.textContent=floorPath(meta);fp.title=floorPath(meta); }
        const fi = $('floor-index'); if (fi) fi.textContent=`F${floor}`;
        const ss = $('stat-session'); if (ss) ss.textContent=String(currentSessions.length);
        const sa = $('stat-artifacts'); if (sa) sa.textContent=String(currentDocuments.length);
        const ac = $('artifact-count'); if (ac) ac.textContent=`${currentDocuments.length} 个`;
        const seatCount=$('floor-seat-count');if(seatCount)seatCount.textContent=String(currentSessions.length);
        const sessionsButton=$('sessions-btn');if(sessionsButton)sessionsButton.textContent=`楼层会话 ${currentSessions.length} ›`;
        const latest=currentActivity.length?activityParts(currentActivity[0]):null;
        const at = $('activity-text'); if (at) at.textContent=latest?String(latest.text).slice(0,80):'本层未登记真实动态';
        const actTime=container.querySelector('.activity-row > span:first-child');if(actTime)actTime.textContent=latest?.time||'—';
        const actStatus=container.querySelector('.activity-row .small-pill');if(actStatus)actStatus.textContent=latest?.status||'未登记';
        const floorTag=container.querySelector('.activity-row .floor-pill-tag');if(floorTag)floorTag.textContent=`F${floor}`;
        const subdued=container.querySelector('.floor-h-row .subdued');if(subdued)subdued.textContent=isExactFloor(meta)?'● 已登记 · 状态以真实会话为准':'● 未登记 · 空态';
        const health=$('floor-health');if(health)health.textContent='● 健身房 · 状态未知';
        const artCard = $('artifacts-card'); if (artCard) artCard.classList.remove('expanded');
        const artFilter = $('artifact-filter'); if (artFilter) artFilter.value='';
        renderArtifacts();
        draw();rebuildLabels();
        toast(`进入 ${t.label} · F${floor}`);
      }

      function goCampus(keepHash=false,preserveView=false){
        state.scene='campus';if(!preserveView)restoreCamera();state.reference=false;
        root.classList.remove('view-floor');root.classList.add('view-campus');
        for(const eid of ['floor-heading','sessions-btn','floor-pills','activity-card','artifacts-card']) {
          const el = $(eid); if (el) el.classList.add('hidden');
        }
        const refLayer = $('reference-layer'); if (refLayer) refLayer.classList.add('hidden');
        const refImg = $('reference-image'); if (refImg) refImg.src='/dsh-tower/api/asset?name=reference-campus';
        draw();rebuildLabels();
      }

      let lastFocusedElement = null;
      let activeDocRequestId = 0;

      function openModal(title,content,eyebrow='AGENT TOWER',isHTML=true){
        lastFocusedElement = document.activeElement;
        $('modal-title').textContent=title;$('modal-eyebrow').textContent=eyebrow;
        $('modal-body').innerHTML=isHTML?content:`<p>${content}</p>`;
        $('overlay').classList.remove('hidden');$('modal-close')?.focus();
      }
      function closeModal(){
        activeDocRequestId++;
        $('overlay').classList.add('hidden');
        if(lastFocusedElement && typeof lastFocusedElement.focus === 'function'){
          try { lastFocusedElement.focus(); } catch(_){}
        }
      }

      function openSession(index){
        const list = state.scene === 'floor' ? floorSessions() : sessions;
        const s = list[index] || list[0] || {};
        state.activeSession = index;
        const who = s.avatar==='owner' ? '你在评阅页面做出的决定(人)。执行由 Agent 决策消费器真实消费,本页只展示回执。'
                  : s.avatar==='worker' ? 'ZCode 会话中的决策消费器:把你的页面决定翻译成真实动作(建目录/写 Current/登记回执)。'
                  : 'DSH 底座登记的会话(workspaceRegistry)。其内容与运行状态不在本页读取范围——需要 DSH 实例接口(待接)。';
        const honest = s.status==='已登记·状态未知'
          ? '<p class="plan-note">诚实边界:该会话已在底座登记,但本页没有它的运行数据;状态显示"未知"而非编造。</p>'
          : s.avatar==='owner' ? '<p class="plan-note">关联产物见本层交付墙;评阅回执可在"本地意见"历史查看。</p>'
          : '<p class="plan-note">执行回执已落盘(worker-ledger.jsonl),可在"工作世界"卡核对。</p>';
        openModal(s.title||'会话详情', `<div class="modal-grid"><div class="modal-kpi"><small>状态</small><strong style="font-size:16px">${escHtml(s.status||'已登记')}</strong></div><div class="modal-kpi"><small>所属层</small><strong style="font-size:16px">${escHtml($('floor-index')?.textContent||'—')}</strong></div><div class="modal-kpi"><small>时间</small><strong style="font-size:14px">${escHtml(s.date||'—')}</strong></div></div><p><b>这是谁:</b> ${who}</p><p><b>会话标识:</b> ${escHtml(s.sessionId||'—')}</p>${honest}<div class="modal-actions"><button class="ghost-btn" data-close>关闭</button></div>`,'楼层会话');
        $('modal-body').querySelector('[data-close]')?.addEventListener('click',closeModal);
      }

      function renderArtifacts(){
        const list=$('artifact-list'); if (!list) return;
        list.innerHTML='';const filter=($('artifact-filter')?.value||'').trim().toLowerCase();
        const docs = state.scene === 'floor' ? floorDocuments() : documents;
        const visible=docs.map((d,i)=>({...d,i})).filter(d=>String(d.name||'').toLowerCase().includes(filter));
        if(!visible.length){list.innerHTML='<p style="padding:20px 12px;color:#929ba0;text-align:center;font-size:12px">没有匹配的交付物</p>';return}
        visible.forEach(d=>{const row=document.createElement('button');row.type='button';row.className='artifact-row';row.innerHTML=`<span class="pdf-icon">${String(d.name).endsWith('.json')?'JSON':String(d.name).includes('ledger')?'LOG':'MD'}</span><span class="artifact-meta"><strong>${escHtml(d.name)}</strong><small>${escHtml(d.size||'—')} · ${escHtml(d.time||'—')}</small></span><span class="artifact-open">打开</span>`;row.onclick=()=>openDocument(d.i);list.appendChild(row)});
      }

      const DOC_SOURCE = {'report.md':'reportE','results.json':'resultsE','review-e.md':'reviewE','worker-ledger.jsonl':'workerLedger','review-d.md':'reviewE'};
      function openDocument(i){
        const docs = state.scene === 'floor' ? floorDocuments() : documents;
        const d = docs[i] || docs[0];
        if(!d){ openModal('交付物', '<p>暂无文件可供预览</p>', '交付物'); return; }
        const sid = d.sid || (Object.entries(DOC_SOURCE).find(([k])=>String(d.name).includes(k))||[])[1];
        if(!sid){ openModal(d.name, `<p>该文件不在本页读取白名单内(安全边界,防止越权读取)。</p><p>它在磁盘上真实存在;要在此预览,由 owner 决定把它加入 review-server 白名单。</p>`, '交付物'); return; }
        const curId = ++activeDocRequestId;
        openModal(d.name, '<p>读取中…</p>', '交付物');
        fetch('/dsh-tower/api/review/source?id='+sid).then(r=>r.json()).then(j=>{
          if (curId !== activeDocRequestId) return;
          const overlay = $('overlay');
          if (!overlay || overlay.classList.contains('hidden')) return;
          const txt = j.text || '';
          $('modal-body').innerHTML = `<p class="plan-note">sha256:${(j.sha256||'').slice(0,20)}… · ${j.bytes||0} 字节 · 实时读取自磁盘</p><pre style="white-space:pre-wrap;background:#f7f7f2;border:1px solid #e4e4dc;border-radius:8px;padding:12px;max-height:52vh;overflow:auto;font-size:12px">${escHtml(txt.slice(0,6000))}</pre>${txt.length>6000?'<p class="plan-note">(预览前 6000 字符,完整文件在磁盘)</p>':''}`;
        }).catch(e=>{
          if (curId !== activeDocRequestId) return;
          const overlay = $('overlay');
          if (!overlay || overlay.classList.contains('hidden')) return;
          $('modal-body').innerHTML = `<p>读取失败:${escHtml(e.message)}</p>`;
        });
      }

      function toggleArtifacts(open){
        if(state.scene==='campus'){
          const targetTower = towers[0]?.id || 'workbench';
          enterFloor(targetTower,1);
          $('artifacts-card')?.classList.add('expanded');
          $('artifact-filter')?.focus();
          return;
        }
        let card=$('artifacts-card'); if (!card) return;
        card.classList.toggle('expanded',open===undefined?!card.classList.contains('expanded'):open);if(card.classList.contains('expanded'))$('artifact-filter')?.focus();
      }

      function showSessions(){
        const list = state.scene === 'floor' ? floorSessions() : sessions;
        const rows = list.length
          ? list.map((s,i)=>`<button class="modal-row" data-session="${i}"><span class="session-status">${escHtml(s.status||'已登记')}</span><span style="min-width:0"><strong>${escHtml(s.title||'未命名会话')}</strong><br><small style="color:#999">${escHtml(s.date||'—')}</small></span><span class="right">查看 ›</span></button>`).join('')
          : '<p style="padding:16px 8px;color:#889094;text-align:center">本层暂无登记会话</p>';
        openModal(state.scene === 'floor' ? `F${state.floor} · 楼层会话` : '园区会话', `<p>${state.scene === 'floor' ? escHtml(currentTower().name) + ' 层的会话(含页面决定/执行/登记会话)。点击查看。' : '当前所有在册会话。'}</p>${rows}`, '楼层会话');
        $('modal-body').querySelectorAll('[data-session]').forEach(b=>b.onclick=()=>openSession(+b.dataset.session));
      }

      function showReport(){
        const rows=towers.map(t=>`<button class="modal-row" data-tower="${t.id}"><strong>${t.label}</strong> · ${t.desc}<span class="right">${t.sessions} 会话 →</span></button>`).join('');
        const activeFloors = towers.reduce((a,t)=>a+t.items,0), overflow = towers.reduce((a,t)=>a+(t.overflow?t.overflow.length:0),0);
        openModal('Agent 大楼 · 今日运行简报',`<p>${state.reportDate||''} · 真实数据(views.json=my-world-v1 + 3092 workspaceRegistry + 页面回执)。</p><div class="modal-grid"><div class="modal-kpi"><small>大楼</small><strong>${towers.length}</strong></div><div class="modal-kpi"><small>活跃层</small><strong>${activeFloors}</strong></div><div class="modal-kpi"><small>溢出在册</small><strong>${overflow}</strong></div><div class="modal-kpi"><small>会话/回执</small><strong>${sessions.length}</strong></div><div class="modal-kpi"><small>交付物</small><strong>${documents.length}</strong></div></div><div class="modal-section">三栋楼</div>${rows}<div class="plan-note">数据来源:views.json(my-world-v1)+ 3092 workspaceRegistry + 评阅回执;产物链路本机 UNKNOWN,诚实显示。</div>`,'园区日报');
        $('modal-body').querySelectorAll('[data-tower]').forEach(b=>b.onclick=()=>{closeModal();openTower(b.dataset.tower)});
      }

      let toastTimer;
      function toast(str){const t=$('toast'); if(!t)return; t.textContent=str;t.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove('show'),2600)}
      function updateCamera(){draw();rebuildLabels();saveCamera()}
      function reset(){Object.assign(state,cameraDefaults(state.scene));updateCamera();toast('当前视角已恢复默认')}

      function bind(){
        $('back-btn')?.addEventListener('click',()=>goCampus());
        $('sessions-btn')?.addEventListener('click',showSessions);
        $('library-btn')?.addEventListener('click',()=>toggleArtifacts());
        $('artifact-filter')?.addEventListener('input',renderArtifacts);
        $('report-btn')?.addEventListener('click',showReport);
        $('reset-btn')?.addEventListener('click',reset);

        const cameraControls=$('camera-controls'), cameraToggle=$('camera-toggle');
        function setCameraExpanded(expanded){if(cameraControls)cameraControls.hidden=!expanded;cameraToggle?.setAttribute('aria-expanded',String(expanded));if(cameraToggle)cameraToggle.textContent=expanded?'⌄':'⌃';if(cameraToggle)cameraToggle.title=expanded?'收起视角控制':'展开视角控制';$('camera-control')?.classList.toggle('collapsed',!expanded)}
        setCameraExpanded(true);
        cameraToggle?.addEventListener('click',()=>setCameraExpanded(cameraControls.hidden));
        cameraControls?.addEventListener('click',e=>{
          const action=e.target.closest('[data-camera]')?.dataset.camera;if(!action)return;
          if(action==='left')state.yaw=clamp(state.yaw-.08,state.scene==='campus'?.13:-.10,state.scene==='campus'?1.13:.53);
          if(action==='right')state.yaw=clamp(state.yaw+.08,state.scene==='campus'?.13:-.10,state.scene==='campus'?1.13:.53);
          if(action==='up')state.pitch=clamp(state.pitch-.06,.28,.95);
          if(action==='down')state.pitch=clamp(state.pitch+.06,.28,.95);
          if(action==='in')state.zoom=clamp(state.zoom*1.1,.58,1.8);
          if(action==='out')state.zoom=clamp(state.zoom/1.1,.58,1.8);
          updateCamera();
        });
        $('pause-btn')?.addEventListener('click',()=>{state.paused=!state.paused;$('pause-btn').textContent=state.paused?'▶':'Ⅱ';toast(state.paused?'场景动画已暂停':'场景动画已恢复')});
        $('theme-btn')?.addEventListener('click',()=>{state.night=!state.night;root.classList.toggle('night',state.night);$('theme-text').textContent=state.night?'夜间':'浅色';draw();rebuildLabels()});
        $('mini-map-body')?.addEventListener('click',e=>{const target=e.target.closest('[data-building]');if(target)openTower(target.dataset.building)});
        $('floor-health')?.addEventListener('click',()=>openModal('健身房','此层的会话运行状态未知（底座未提供心跳或状态接口）。这是环境装饰隐喻：真实健康状态以底座会话为准。','环境状态'));
        $('modal-close')?.addEventListener('click',closeModal);$('overlay')?.addEventListener('click',e=>{if(e.target===$('overlay'))closeModal()});
        container.addEventListener('keydown', e => {
          if (e.key === 'Escape') {
            const overlay = $('overlay');
            if (overlay && !overlay.classList.contains('hidden')) {
              e.preventDefault();
              e.stopPropagation();
              closeModal();
            }
          }
        });

        canvas.addEventListener('pointerdown',e=>{
          if(e.button!==0&&e.button!==2)return;state.drag={x:e.clientX,y:e.clientY,yaw:state.yaw,pitch:state.pitch,right:e.button===2};state.moved=false;canvas.setPointerCapture(e.pointerId);canvas.classList.add('dragging');
        });
        canvas.addEventListener('contextmenu',e=>e.preventDefault());

        let needRender = false;
        function scheduleRender() {
          if (needRender || disposed) return;
          needRender = true;
          raf = requestAnimationFrame(() => {
            needRender = false;
            if (disposed) return;
            draw();
            rebuildLabels();
          });
        }

        canvas.addEventListener('pointermove',e=>{
          if(!state.drag)return;let dx=e.clientX-state.drag.x,dy=e.clientY-state.drag.y;
          if(Math.hypot(dx,dy)>3)state.moved=true;
          if(state.drag.right||e.shiftKey){state.pitch=Math.min(.95,Math.max(.28,state.drag.pitch-dy*.0016))}
          else{state.yaw=Math.max(state.scene==='campus'?.13:-.10,Math.min(state.scene==='campus'?1.13:.53,state.drag.yaw+dx*.0044));state.pitch=Math.max(.34,Math.min(.91,state.drag.pitch+dy*.0030))}
          scheduleRender();
        });
        canvas.addEventListener('pointerup',e=>{
          if(!state.drag)return;canvas.classList.remove('dragging');const wasMoved=state.moved;state.drag=null;if(wasMoved)saveCamera();
          if(!wasMoved&&state.scene==='campus'){
            const rect = canvas.getBoundingClientRect();
            const lx = e.clientX - rect.left;
            const ly = e.clientY - rect.top;
            const h=hotspots.map(x=>({...x,dist:Math.hypot(lx-x.point.x,ly-x.point.y)})).sort((a,b)=>a.dist-b.dist)[0];
            if(h&&h.dist<h.r)openTower(h.id);
          }
        });
        canvas.addEventListener('pointercancel',()=>{if(state.drag){state.drag=null;canvas.classList.remove('dragging');saveCamera()}});
        canvas.addEventListener('wheel',e=>{e.preventDefault();const factor=e.deltaY>0?.92:1.085;state.zoom=Math.min(1.8,Math.max(.58,state.zoom*factor));updateCamera()},{passive:false});
      }

      bind();
      restoreCamera();
      resize();

      if (window.ResizeObserver) {
        ro = new ResizeObserver(() => resize());
        ro.observe(root);
      }

      // -------------------------------------------------------------
      // 2. 原版 review.js (在 #app 内挂载 #review-root，绑定 #mascot-btn)
      // -------------------------------------------------------------
      (function initReview() {
        const reviewRoot = document.createElement('div'); reviewRoot.id = 'review-root';
        reviewRoot.innerHTML = `
          <section class="rv-shell" id="rv-shell" aria-label="待我决定工作台" hidden>
            <header class="rv-header"><div><span class="rv-eyebrow">REVIEW DESK</span><h2>待我决定 <span id="rv-heading-count">—</span></h2></div><div class="rv-header-actions"><span class="rv-connection" id="rv-connection">连接中</span><button id="rv-refresh" type="button" title="重新读取材料">刷新</button><button id="rv-close" type="button" aria-label="收起评阅面板">✕</button></div></header>
            <div class="rv-scope">本机评阅模式 <span>意见落盘 · 尚未连接 ZCode 执行 / 组织审批</span></div>
            <div id="rv-alert" class="rv-alert" role="status" hidden></div>
            <div class="rv-layout">
              <nav class="rv-queue" aria-label="评阅事项"><div class="rv-queue-heading">你的判断 <span id="rv-pending-count">—</span></div><div id="rv-human-list"></div><div class="rv-queue-heading rv-machine-heading">Agent 的工作</div><div id="rv-machine-list"></div><button class="rv-history-button" id="rv-history" type="button">↺ 本地意见回执 <span id="rv-receipt-count">0</span></button><small id="rv-snapshot-time" class="rv-snapshot"></small></nav>
              <div class="rv-detail" id="rv-detail"></div>
            </div>
          </section>
          <dialog class="rv-confirm" id="rv-confirm" aria-labelledby="rv-confirm-title"><form method="dialog"><button class="rv-confirm-x" value="cancel" aria-label="取消">✕</button></form><span class="rv-eyebrow">确认这一次决定</span><h2 id="rv-confirm-title"></h2><p id="rv-confirm-subject"></p><p id="rv-confirm-effect" class="rv-confirm-effect"></p><p class="rv-muted">只保存对这个材料版本的本机意见，不替你批准发布、扩权、预算或正式执行。</p><div class="rv-confirm-actions"><button id="rv-confirm-cancel" type="button">返回检查</button><button id="rv-confirm-submit" type="button" class="rv-primary">确认并保存意见</button></div></dialog>
          <div class="rv-toast" id="rv-toast" role="status" hidden></div>`;
        root.appendChild(reviewRoot);

        const r$ = id => container.querySelector('#rv-' + id);
        let revState = null, selected = 'weekly-report', tab = 'summary', opened = false, loading = false;
        let previewGeneration = 0, activeRequest = null, submitting = false, rToastTimer;
        const notes = new Map();
        const date = value => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '尚未采集';
        const statusName = item => ({ pending: '待你评阅', recorded: '意见已记录', deferred: '已暂缓', 'agent-work': '待机器复测', 'source-missing': '材料不全' }[item.status] || '未知');
        function el(tag, cls, text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; }
        function button(text, cls, fn) { const b = el('button', cls, text); b.type = 'button'; if (fn) b.addEventListener('click', fn); return b; }
        function message(text, error = false) { const a = r$('alert'); if(!a) return; a.textContent = text; a.hidden = !text; a.classList.toggle('rv-error', error); }
        function rToast(text) { clearTimeout(rToastTimer); const t = r$('toast'); if(!t) return; t.textContent = text; t.hidden = false; rToastTimer = setTimeout(() => { t.hidden = true; }, 4500); }

        async function rApi(url, init) {
          const full = url.startsWith('/dsh-tower') ? url : ('/dsh-tower' + url);
          const response = await fetch(full, { cache: 'no-store', ...init });
          let value; try { value = await response.json(); } catch { throw new Error('当前服务器未就绪，请刷新检查。'); }
          if (!response.ok) throw Object.assign(new Error(value.message || '操作失败'), { code: value.error, status: response.status });
          return value;
        }

        function openPanel() {
          opened = true; const sh = r$('shell'); if(sh) sh.hidden = false;
          reviewRoot.classList.add('rv-is-open'); root.classList.add('review-open');
          container.querySelector('#mascot-btn')?.setAttribute('aria-expanded', 'true');
          container.querySelector('#overlay')?.classList.add('hidden');
          resize();
        }
        function closePanel() {
          opened = false; const sh = r$('shell'); if(sh) sh.hidden = true;
          reviewRoot.classList.remove('rv-is-open'); root.classList.remove('review-open');
          const mascot = container.querySelector('#mascot-btn'); mascot?.setAttribute('aria-expanded', 'false');
          resize();
          mascot?.focus();
        }

        function select(id) { selected = id; tab = 'summary'; previewGeneration++; message(''); render(); openPanel(); }

        function renderQueue(listEl, items) {
          listEl.replaceChildren();
          items.forEach(item => {
            const card = button('', 'rv-queue-card' + (item.id === selected ? ' rv-selected' : ''), () => select(item.id));
            const top = el('div', 'rv-queue-card-top');
            top.append(el('span', 'rv-queue-icon', item.icon), el('span', 'rv-status rv-status-' + item.status, statusName(item)));
            card.append(top, el('strong', '', item.shortTitle), el('small', '', item.location));
            listEl.append(card);
          });
        }

        function render() {
          if (!revState) return;
          const human = revState.items.filter(i => !i.machine);
          const machine = revState.items.filter(i => i.machine);
          const pending = human.filter(i => i.status === 'pending').length;
          const pCount = r$('pending-count'); if (pCount) pCount.textContent = String(pending);
          const hCount = r$('heading-count'); if (hCount) hCount.textContent = String(pending);
          const rCount = r$('receipt-count'); if (rCount) rCount.textContent = String(revState.receiptCount);
          const snTime = r$('snapshot-time'); if (snTime) snTime.textContent = '快照 ' + date(revState.generatedAt);
          const mascotBadge = container.querySelector('#mascot-btn span'); if (mascotBadge) mascotBadge.textContent = String(pending);
          const mascot = container.querySelector('#mascot-btn'); if (mascot) { mascot.setAttribute('aria-label', `打开待评阅事项，${pending} 项待评阅`); mascot.title = `${pending} 项待评阅`; }
          renderQueue(r$('human-list'), human);
          renderQueue(r$('machine-list'), machine);
          if (selected === 'history') renderHistory();
          else {
            const item = revState.items.find(i => i.id === selected) || human[0] || machine[0];
            if (item) { selected = item.id; renderDetail(item); }
          }
        }

        function renderDetail(item) {
          const detail = r$('detail'); if (!detail) return; detail.replaceChildren();
          const head = el('div', 'rv-detail-heading');
          head.append(el('span', 'rv-eyebrow', item.category), el('h3', '', item.title), el('p', 'rv-description', item.question));
          detail.append(head);
          const tabs = el('div', 'rv-tabs');
          tabs.append(
            button('决策摘要', 'rv-tab' + (tab === 'summary' ? ' rv-tab-active' : ''), () => { tab = 'summary'; renderDetail(item); }),
            button('产物预览', 'rv-tab' + (tab === 'preview' ? ' rv-tab-active' : ''), () => { tab = 'preview'; renderDetail(item); }),
            button('证据与原文', 'rv-tab' + (tab === 'sources' ? ' rv-tab-active' : ''), () => { tab = 'sources'; renderDetail(item); })
          );
          detail.append(tabs);
          const body = el('div', 'rv-detail-body');
          if (tab === 'summary') renderSummary(body, item);
          else if (tab === 'preview') renderPreview(body, item);
          else renderSources(body, item);
          detail.append(body);
          renderDecisionBottom(detail, item);
        }

        function renderSummary(body, item) {
          const advice = el('div', 'rv-advice'); advice.append(el('span', 'rv-advice-icon', '◌'), el('div'));
          advice.lastChild.append(el('strong', '', '判断建议'), el('p', '', item.recommendation)); body.append(advice);
          if (item.summary) {
            const metrics = el('div', 'rv-data-grid');
            item.summary.forEach(row => { const c = el('div', 'rv-data-card'); c.append(el('small', '', row.store), el('strong', '', row.amount.toLocaleString('zh-CN', { maximumFractionDigits: 2 })), el('span', '', row.days === row.expectedDays ? `${row.days}/7 天 · 原始数据合计` : `${row.days}/7 天 · 仅为部分小计`)); metrics.append(c); });
            body.append(metrics, el('p', 'rv-data-caption', '来自本轮合成 CSV 的即时复算，不表示商业结果或整份报告已验收。'));
          } else if (item.id === 'weekly-report') body.append(el('p', 'rv-version-warning', 'CSV 形状或日期范围变化，数值卡已停用。请查看原文。'));
          if (item.comparison) {
            const comp = el('div', 'rv-compare-grid');
            item.comparison.forEach(c => { const b = el('div', 'rv-compare-card'); b.append(el('small', '', '现状'), el('p', '', c.before), el('small', '', '试用规则'), el('strong', '', c.after)); comp.append(b); });
            body.append(comp);
          }
          const facts = el('div', 'rv-facts');
          facts.append(el('h4', '', '本次决定的影响与边界'), el('p', '', item.consequence), el('p', 'rv-muted', item.caution));
          body.append(facts);
        }

        function renderMarkdown(target, text) {
          const lines = text.split(/\r?\n/);
          let inCode = false, codeLines = [], tableRows = [];
          function flushTable() {
            if (!tableRows.length) return;
            const table = el('table', 'rv-table'); const tbody = el('tbody');
            tableRows.forEach((row, idx) => {
              const tr = el('tr');
              row.forEach(cell => { const td = el(idx === 0 ? 'th' : 'td', '', cell.trim()); tr.append(td); });
              if (idx === 0) { const thead = el('thead'); thead.append(tr); table.append(thead); }
              else tbody.append(tr);
            });
            table.append(tbody); target.append(table); tableRows = [];
          }
          lines.forEach(line => {
            if (line.startsWith('```')) {
              inCode = !inCode;
              if (!inCode) { const pre = el('pre', 'rv-code-block', codeLines.join('\n')); target.append(pre); codeLines = []; }
              return;
            }
            if (inCode) { codeLines.push(line); return; }
            if (line.includes('|') && line.trim().startsWith('|')) {
              if (line.includes('---')) return;
              tableRows.push(line.split('|').slice(1, -1));
              return;
            }
            flushTable();
            if (line.startsWith('# ')) target.append(el('h1', '', line.slice(2)));
            else if (line.startsWith('## ')) target.append(el('h2', '', line.slice(3)));
            else if (line.startsWith('### ')) target.append(el('h3', '', line.slice(4)));
            else if (line.startsWith('> ')) target.append(el('blockquote', 'rv-quote', line.slice(2)));
            else if (line.startsWith('- ')) target.append(el('li', '', line.slice(2)));
            else if (line.trim()) target.append(el('p', '', line));
          });
          flushTable();
        }

        function renderPreview(body, item) {
          const gen = ++previewGeneration;
          body.append(el('p', 'rv-muted', '读取磁盘原文中…'));
          rApi('/api/review/source?id=' + encodeURIComponent(item.preview)).then(source => {
            if (gen !== previewGeneration) return;
            body.replaceChildren();
            const box = el('div', 'rv-document');
            renderMarkdown(box, source.text);
            body.append(box);
          }).catch(e => {
            if (gen !== previewGeneration) return;
            body.replaceChildren(el('div', 'rv-alert rv-error', '无法读取预览产物：' + e.message));
          });
        }

        function renderSources(body, item) {
          const wrap = el('div', 'rv-source-list');
          item.evidence.forEach(e => {
            const row = el('div', 'rv-source-row');
            row.append(el('strong', '', e.label || e.id), el('span', 'rv-source-path', e.path), el('small', 'rv-muted', e.available ? `SHA: ${e.sha256.slice(0, 12)}… · ${date(e.modifiedAt)}` : (e.error || '缺失')));
            wrap.append(row);
          });
          body.append(wrap);
        }

        function renderDecisionBottom(detail, item) {
          const bottom = el('div', 'rv-decision-bottom');
          if (item.status === 'recorded') {
            bottom.append(el('div', 'rv-recorded-badge', '✓ 本机已记录你的意见：' + (item.latestReceipt?.decisionLabel || '已保存')));
            if (item.latestReceipt?.note) bottom.append(el('p', 'rv-recorded-note', '说明：' + item.latestReceipt.note));
          } else if (item.status === 'deferred') {
            bottom.append(el('div', 'rv-recorded-badge', '已暂缓判断。当补充材料齐备后可重新评阅。'));
          }
          if (item.actions && item.actions.length) {
            const actions = el('div', 'rv-actions');
            item.actions.forEach(act => {
              const b = button(act.label, act.id === 'accept-partial' || act.id === 'support-trial' ? 'rv-primary' : 'rv-secondary', () => confirm(item, act));
              actions.append(b);
            });
            bottom.append(actions);
          }
          if (item.machine) {
            bottom.append(el('strong', '', '这不是一项人工审批'), el('p', 'rv-muted', '请执行方继续修复并提供复测回执；本页不会伪装成已经通知它。'));
          }
          detail.append(bottom);
        }

        function renderHistory() {
          const detail = r$('detail'); if (!detail) return; detail.replaceChildren();
          const head = el('div', 'rv-detail-heading'); head.append(el('span', 'rv-eyebrow', '可回读的记录'), el('h3', '', '本地意见回执'), el('p', 'rv-description', '刷新页面后仍可读取。记录属于当时材料版本，不代表正式授权或 Agent 已收到。')); detail.append(head);
          const body = el('div', 'rv-detail-body');
          if (!revState.receipts || !revState.receipts.length) body.append(el('div', 'rv-empty', '还没有意见回执。你可以先预览产物，再作决定。'));
          else {
            revState.receipts.forEach(receipt => {
              const card = el('section', 'rv-receipt'); card.append(el('span', 'rv-status rv-status-recorded', '本机已保存 · 未同步执行方'), el('h4', '', receipt.title + ' · ' + receipt.decisionLabel), el('p', '', receipt.note || '未附补充意见'), el('small', '', date(receipt.at)));
              const details = el('details'); details.append(el('summary', '', '查看回执与材料版本'), el('pre', '', JSON.stringify(receipt, null, 2))); card.append(details); body.append(card);
            });
          }
          detail.append(body);
        }

        function confirm(item, action) {
          if (submitting || !revState) return;
          const note = (notes.get(item.id) || '').trim();
          if (action.id === 'request-changes' && note.length < 2) { message('请补充一句：需要修改或核查什么？'); return; }
          activeRequest = { requestId: crypto.randomUUID(), itemId: item.id, version: item.version, decision: action.id, note, expectedReceiptId: item.latestReceipt?.id || null };
          r$('confirm-title').textContent = action.label;
          r$('confirm-subject').textContent = item.shortTitle + ' · 材料版本 ' + item.version.slice(0, 12);
          r$('confirm-effect').textContent = item.consequence;
          r$('confirm-submit').disabled = false; r$('confirm-submit').textContent = '确认并保存意见';
          r$('confirm').showModal(); r$('confirm-cancel').focus();
        }

        async function submit() {
          if (!activeRequest || submitting) return;
          submitting = true; r$('confirm-submit').disabled = true; r$('confirm-submit').textContent = '保存并回读中…';
          try {
            const result = await rApi('/api/review/decisions', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Review-Token': revState.token }, body: JSON.stringify(activeRequest) });
            if (result.receipt?.kind !== 'local-review-opinion' || result.receipt.version !== activeRequest.version || result.receipt.itemId !== activeRequest.itemId) throw new Error('回执与本次决定不匹配，需人工检查本地记录。');
            r$('confirm').close(); notes.delete(activeRequest.itemId); activeRequest = null;
            revState = await rApi('/api/review/state'); render(); message('意见已保存到本机。ZCode 尚未接入，不会自动开工。'); rToast('已保存评阅意见 · 待执行方读取');
          } catch (e) {
            r$('confirm').close();
            message(e.message + (e.status ? '' : '。状态可能未知；请先刷新回执再重试，不要重复创建决定。'), true);
            if (e.status === 409) { revState = await rApi('/api/review/state').catch(() => revState); render(); }
          } finally { submitting = false; r$('confirm-submit').disabled = false; }
        }

        async function loadReview() {
          loading = true;
          try {
            revState = await rApi('/api/review/state');
            r$('connection').textContent = '本机材料已连接';
            r$('connection').className = 'rv-connection rv-online';
            render();
          } catch (e) {
            r$('connection').textContent = '未连接评阅服务';
            message('无法读取评阅状态：' + e.message, true);
          } finally { loading = false; }
        }

        r$('close')?.addEventListener('click', closePanel);
        r$('refresh')?.addEventListener('click', () => loadReview());
        r$('history')?.addEventListener('click', () => { selected = 'history'; render(); });
        r$('confirm-cancel')?.addEventListener('click', () => r$('confirm').close());
        r$('confirm-submit')?.addEventListener('click', submit);

        // 点击右下角猫打开评阅面板
        container.querySelector('#mascot-btn')?.addEventListener('click', event => {
          event.preventDefault(); event.stopImmediatePropagation(); openPanel(); r$('close')?.focus();
        }, true);

        loadReview();
      })();

      // 暴露全局 API (只读，供测试与宿主查看，不暴露 token/私有回执)
      window.AgentTowerScene = Object.freeze({
        focus(tower, floor) {
          if (!towers.some(t => t.id === tower) || !Number.isInteger(floor) || floor < 1 || floor > 10) return false;
          enterFloor(tower, floor); return true;
        },
        overview() { goCampus(); },
        snapshot() {
          const meta = state.scene === 'floor' ? activeMeta() : null;
          return {
            scene: state.scene,
            tower: state.tower,
            floor: state.floor,
            renderedPersonCount,
            activeFloorName: meta?.name || null,
            activeFloorPath: meta ? floorPath(meta) : null,
            activeSessions: meta ? floorSessions(meta).slice() : [],
            activeDocuments: meta ? floorDocuments(meta).slice() : [],
            isExactFloor: meta ? isExactFloor(meta) : false,
            liveMode,
            dataAvailable,
            campusSessionsCount: campusSessionCount(),
            unassignedSessionsCount: unassignedSessions.length,
          };
        },
        catalog() {
          return towers.map(t => ({
            id: t.id,
            label: t.label,
            status: t.status,
            floors: arrayOf(t.floors).map((name, i) => {
              const meta = metaFor(t, i + 1);
              return {
                index: i + 1,
                name,
                path: floorPath(meta),
                registration: meta.registration,
                registered: meta.registered,
                sessionCount: floorSessions(meta).length,
                documentCount: floorDocuments(meta).length,
              };
            }),
          }));
        },
      });

      return function cleanup() {
        disposed = true;
        if (ro) ro.disconnect();
        if (raf) cancelAnimationFrame(raf);
        delete window.AgentTowerScene;
      };
    }

    function MainPanel() {
      const containerRef = React.useRef(null);
      React.useEffect(() => {
        if (!containerRef.current) return;
        containerRef.current.innerHTML = APP_HTML;
        const unmount = initTower(containerRef.current);
        return () => {
          if (unmount) unmount();
        };
      }, []);

      return h('div', {
        ref: containerRef,
        className: 'dsh-at-host',
        style: { width: '100%', height: '100%', position: 'relative', overflow: 'hidden' }
      });
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist', id: 'agent-tower', order: 20, label: () => 'Agent 大楼 3D',
        }, TowerIcon));
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: 'agent-tower' }, MainPanel));
      },
    };
  }

  window.__ModuleLoader__.load({
    id: 'dsh-plugin-agent-tower',
    factory: _towerFactory,
  });
  try {
    window.__ModuleLoader__.load({
      id: '@local/dsh-agent-tower',
      factory: _towerFactory,
    });
  } catch (_) {}
})();