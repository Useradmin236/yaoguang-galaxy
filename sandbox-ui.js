// Observatory-independent director panels. Runtime wiring stays in the controller.
import { SPAWN_CATALOG } from './sandbox-bodies.js';
import { getWorldEcology } from './world-ecologies.js';
import { SANDBOX_SCENARIOS, SANDBOX_PHENOMENA, SANDBOX_EGGS } from './sandbox-scenarios.js';

// DOM disclosure helpers. Runtime may use them after programmatic tool changes.
// sandbox.js owns simulation, weapon selection, shortcuts and HUD state.
export function closeDockPanels(dock) {
 dock.querySelectorAll('.sb-dock-menu[open]').forEach(menu => { menu.open = false; });
 dock.dataset.openPanel = '';
}

export function setDirectorTab(dock, tab = 'scenarios') {
 // These content panes are UI-owned; updateDockUI must not overwrite hidden.
 tab = tab === 'laws' ? 'laws' : 'scenarios';
 dock.querySelector('#sb-director-panel').dataset.tab = tab;
 dock.querySelector('#sb-scenario-bar').hidden = tab !== 'scenarios';
 dock.querySelector('#sb-laws-bar').hidden = tab !== 'laws';
 dock.querySelectorAll('[data-director-tab]').forEach(button => {
  const active = button.dataset.directorTab === tab;
  button.setAttribute('aria-selected', String(active));
  button.setAttribute('aria-pressed', String(active));
  button.tabIndex = active ? 0 : -1;
 });
}

export function setInspectorTab(inspector, tab = 'common') {
 tab = tab === 'fine' ? 'fine' : 'common';
 inspector.dataset.tab = tab;
 inspector.querySelectorAll('[data-insp-page]').forEach(page => {
  page.hidden = page.dataset.inspPage !== tab;
 });
 inspector.querySelectorAll('[data-insp-tab]').forEach(button => {
  const active = button.dataset.inspTab === tab;
  button.setAttribute('aria-selected', String(active));
  button.tabIndex = active ? 0 : -1;
 });
}

function bindTabs(root, selector, choose) {
 root.addEventListener('click', event => {
  const button = event.target.closest(selector);
  if (button && root.contains(button)) choose(button);
 });
 root.addEventListener('keydown', event => {
  const button = event.target.closest(selector);
  if (!button || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
  const buttons = [...root.querySelectorAll(selector)];
  const offset = event.key === 'ArrowLeft' ? -1 : 1;
  const index = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1
   : (buttons.indexOf(button) + offset + buttons.length) % buttons.length;
  event.preventDefault();
  choose(buttons[index]);
  buttons[index].focus();
 });
}

function bindMenus(root, selector) {
 const menus = [...root.querySelectorAll(selector)];
 root.addEventListener('toggle', event => {
  const menu = event.target;
  if (!menus.includes(menu)) return;
  menu.querySelector('summary').setAttribute('aria-expanded', String(menu.open));
  if (menu.open) {
   menus.forEach(other => { if (other !== menu) other.open = false; });
   root.dataset.openPanel = menu.dataset.panel;
  } else if (!menus.some(other => other.open)) {
   root.dataset.openPanel = '';
  }
 }, true);
 document.addEventListener('pointerdown', event => {
  if (!root.contains(event.target)) menus.forEach(menu => { menu.open = false; });
 });
 root.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  const menu = event.target.closest(selector);
  if (menu?.open) {
   menu.open = false;
   menu.querySelector('summary').focus();
  }
 });
}

function html(value) {
 return String(value ?? '').replace(/[&<>"']/g, character =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}

function spawnCategory(body) {
 if (body.kind === 'probe') return '航行器';
 if (['bh', 'neutron', 'white-dwarf'].includes(body.kind)) return '致密星与黑洞';
 if (body.kind === 'star' || body.id === 'brown-dwarf') return '恒星';
 return '行星与卫星';
}

function spawnPreview(body) {
 const ecology = body.previewLabel || body.biomeLabel
  || (body.hint || '').split(' · ')[0] || body.label || body.short;
 const terrain = getWorldEcology(body.ecology || ({'moon-ice':'ice-fractures', rocky:'archipelago', gas:'jupiter-storms', 'brown-dwarf':'hot-jupiter', comet:'ice-fractures'})[body.id]);
 const previewStyle = terrain ? ';--sb-surface:url(\'./vendor/textures/' + terrain.albedo + '\')' : '';
 return '<button type="button" class="sb-spawn-chip" data-spawn="' + html(body.id)
  + '" data-ecology="' + html(body.ecology || '')
  + '" aria-pressed="false" title="' + html(body.hint || body.label) + '">'
  + '<span class="sb-sp-preview" data-kind="' + html(body.kind)
  + '" style="--sb-body-color:' + html(body.color || '#a2cbe6') + html(previewStyle) + '" aria-hidden="true">'
  + (terrain ? '' : html(body.icon)) + '</span><span class="sb-sp-copy"><span>' + html(body.label || body.short)
  + '</span><small>' + html(ecology) + '</small></span></button>';
}

export function createBanner() {
 const banner = document.createElement('div');
 banner.id = 'sandbox-banner';
 banner.dataset.panel = 'notice';
 banner.setAttribute('role', 'status');
 banner.setAttribute('aria-live', 'polite');
 banner.hidden = true;
 banner.innerHTML = '<span class="sb-banner-dot" aria-hidden="true"></span><div class="sb-banner-body"><strong id="sb-banner-title"></strong><p id="sb-banner-detail"></p></div><button id="sb-banner-act" type="button" class="sb-banner-act" data-action="banner-action" hidden></button>';
 document.body.append(banner);
 return banner;
}

export function createCameraBar() {
 const camBar = document.createElement('aside');
 camBar.id = 'sb-cam-bar';
 camBar.setAttribute('aria-label', '空间视角与星图雷达');
 camBar.hidden = true;
 camBar.innerHTML = `
  <details id="sb-camera-menu" class="sb-camera-menu" data-panel="camera">
   <summary id="sb-camera-btn" class="sb-camera-summary" data-action="toggle-panel" aria-expanded="false" aria-controls="sb-camera-panel" title="展开视角、星图雷达与物理事件日志">视角 · 星图</summary>
   <div id="sb-camera-panel" class="sb-camera-body">
  <div class="sb-cam-views" role="group" aria-label="快捷视角与导航工具">
   <button type="button" class="sb-cam-btn" data-cam="overview" title="恢复开阔全景">全览</button>
   <button type="button" class="sb-cam-btn" data-cam="barycenter" title="对准系统共同质心">质心</button>
   <button type="button" class="sb-cam-btn" data-cam="top" title="正俯视星盘（极佳弹弓瞄准视角）">俯视</button>
   <button type="button" class="sb-cam-btn" data-cam="side" title="低倾角侧视影院视角">侧视</button>
   <span class="sb-cam-sep" aria-hidden="true"></span>
   <button id="sb-radar-toggle" type="button" class="sb-cam-btn sb-cam-accent" aria-pressed="false" aria-controls="sb-radar-panel" title="展开/收起实时极坐标星图雷达与存活天体列表">◎ 星图</button>
   <button id="sb-log-toggle" type="button" class="sb-cam-btn" aria-pressed="false" aria-controls="sb-log-panel" title="展开/收起物理演化事件日志">📜 日志 <em id="sb-log-count">0</em></button>
  </div>
  <span class="sb-cam-tip">右键平移 · 滚轮缩放 · WASD/QE 漫游</span>
  <div id="sb-radar-panel" class="sb-radar-panel" hidden>
   <div class="sb-radar-head">
    <strong>星图雷达</strong>
    <span id="sb-radar-scale">±6.0 AU</span>
   </div>
   <canvas id="sb-radar-canvas" width="188" height="188" title="单击星图任意位置平移视角或选中最近天体"></canvas>
   <div id="sb-radar-list" class="sb-radar-list" role="list" aria-label="存活天体定位列表"></div>
  </div>
  <div id="sb-log-panel" class="sb-log-panel" hidden>
   <div class="sb-radar-head">
    <strong>物理事件日志</strong>
    <button id="sb-log-clear" type="button" class="sb-log-clear">清空</button>
   </div>
   <div id="sb-log-list" class="sb-log-list"></div>
  </div>
   </div>
  </details>
  <button id="sb-follow-chip" type="button" class="sb-follow-chip" hidden title="点击取消跟随"></button>
 `;
 bindMenus(camBar, '.sb-camera-menu');
 document.body.append(camBar);
 return camBar;
}

export function createInspector() {
 const inspector = document.createElement('aside');
 inspector.id = 'sb-inspector';
 inspector.setAttribute('aria-label', '天体属性调控面板');
 inspector.hidden = true;
 inspector.innerHTML = `
  <div class="sb-insp-head">
   <span class="sb-insp-dot" id="sb-insp-dot"></span>
   <div class="sb-insp-title">
    <strong id="sb-insp-name"></strong>
    <small id="sb-insp-kind"></small>
   </div>
   <span id="sb-insp-orbit-pill" class="sb-insp-pill">近圆轨道</span>
   <button id="sb-insp-close" type="button" class="sb-insp-close" aria-label="关闭面板">×</button>
  </div>
  <div class="sb-insp-tabs" role="tablist" aria-label="天体操作层级">
   <button id="sb-insp-common-tab" type="button" class="sb-insp-tab" role="tab" data-insp-tab="common" aria-controls="sb-insp-common" aria-selected="true">常用</button>
   <button id="sb-insp-fine-tab" type="button" class="sb-insp-tab" role="tab" data-insp-tab="fine" aria-controls="sb-insp-fine" aria-selected="false" tabindex="-1">精调</button>
  </div>
  <div class="sb-insp-sliders" aria-label="质量与速度快捷调节">
   <div class="sb-insp-slider">
    <span>质量 <span class="sb-num-wrap" title="点击直接输入任意质量 (M☉)，回车生效"><input id="sb-insp-mass-num" class="sb-num-input" type="text" inputmode="decimal" aria-label="自定义质量"><i class="sb-num-unit">M☉</i></span><em id="sb-insp-thresh"></em></span>
    <input id="sb-insp-mass" type="range" min="0.02" max="24" step="0.05" value="1">
   </div>
   <div class="sb-insp-slider">
    <span>公转速度 <span class="sb-num-wrap" title="点击直接输入任意速率 (km/s)，回车生效"><input id="sb-insp-speed-num" class="sb-num-input" type="text" inputmode="decimal" aria-label="自定义公转速度"><i class="sb-num-unit">km/s</i></span></span>
    <input id="sb-insp-speed" type="range" min="0" max="60" step="0.2" value="10">

   </div>
  </div>
  <section id="sb-insp-common" class="sb-insp-page" data-insp-page="common" role="tabpanel" aria-labelledby="sb-insp-common-tab">
   <div class="sb-insp-actions">
   <button id="sb-insp-follow" type="button" class="sb-insp-btn">◎ 追踪</button>
   <button id="sb-insp-moons" type="button" class="sb-insp-btn" title="一键围绕当前天体生成 4 颗错落环绕的卫星或伴行星">🪐 配卫星</button>
   <button id="sb-insp-detonate" type="button" class="sb-insp-btn sb-insp-danger">💥 引爆</button>
   </div>
   <details id="sb-pair-details" class="sb-pair-details" data-panel="pair">
    <summary id="sb-pair-toggle" class="sb-pair-summary" data-action="toggle-panel" aria-controls="sb-pair-box">双体互动</summary>
  <div id="sb-pair-box" class="sb-pair-box">
   <div class="sb-pair-head">
    <strong>🔗 双体互动</strong>
    <select id="sb-pair-target" class="sb-pair-select" aria-label="选择目标天体 B"></select>
    <button id="sb-pair-pick" type="button" class="sb-pair-pick" aria-pressed="false" title="在 3D 画面中直接单击另一颗天体设为目标 B">🎯 点选</button>
   </div>
   <div id="sb-pair-tel" class="sb-pair-tel">间距 -- · 相对速 --</div>
   <div class="sb-pair-modes" role="group" aria-label="双体互动模式">
    <button type="button" class="sb-pair-tab" data-pairmode="collide" aria-pressed="false" title="自动解算提前量拦截相撞或斜向擦撞造环">💥 相撞</button>
    <button type="button" class="sb-pair-tab" data-pairmode="escape" aria-pressed="false" title="赋予相对目标 B 的逃逸速度，双曲线甩脱">🚀 逃逸</button>
    <button type="button" class="sb-pair-tab" data-pairmode="orbit" aria-pressed="true" title="自动调距并配平共同质心双星互绕，可选偏心弧度">🔄 互绕</button>
    <button type="button" class="sb-pair-tab" data-pairmode="slingshot" aria-pressed="false" title="自动切入目标 B 尾流近心点，体验真实引力弹弓加速">🛸 弹弓</button>
   </div>
   <div id="sb-pair-opts-collide" class="sb-pair-opts" hidden>
    <button type="button" class="sb-pair-opt" data-coltype="headon" aria-pressed="true">正面爆撞</button>
    <button type="button" class="sb-pair-opt" data-coltype="oblique" aria-pressed="false">斜向擦撞</button>
    <span class="sb-pair-field">速倍 <input id="sb-pair-col-spd" class="sb-num-input sb-num-xs" type="text" inputmode="decimal" value="1">×</span>
   </div>
   <div id="sb-pair-opts-escape" class="sb-pair-opts" hidden>
    <button type="button" class="sb-pair-opt" data-escmult="1.15">1.15×</button>
    <button type="button" class="sb-pair-opt" data-escmult="1.5">1.5×</button>
    <button type="button" class="sb-pair-opt" data-escmult="2.5">2.5×</button>
    <span class="sb-pair-field">倍率 <input id="sb-pair-esc-mult" class="sb-num-input sb-num-xs" type="text" inputmode="decimal" value="1.35">×</span>
   </div>
   <div id="sb-pair-opts-orbit" class="sb-pair-opts">
    <button type="button" class="sb-pair-opt" data-ecc="0" aria-pressed="true" title="标准正圆轨道 e=0">正圆</button>
    <button type="button" class="sb-pair-opt" data-ecc="0.35" aria-pressed="false" title="中度椭圆轨道 e=0.35">椭圆</button>
    <button type="button" class="sb-pair-opt" data-ecc="0.7" aria-pressed="false" title="极偏心拉扯轨道 e=0.70">极椭</button>
    <span class="sb-pair-field" title="轨道偏心率弧度 (0 正圆 ~ 0.94 极扁椭圆)">e <input id="sb-pair-ecc" class="sb-num-input sb-num-xs" type="text" inputmode="decimal" value="0"></span>
    <span class="sb-pair-field" title="目标间距半径；留空则由系统自动安全调距">距 <input id="sb-pair-rad" class="sb-num-input sb-num-xs" type="text" inputmode="decimal" data-allow-empty="1" placeholder="自动"></span>
    <button id="sb-pair-retro" type="button" class="sb-pair-opt" aria-pressed="false" title="切换顺行 / 逆行互绕">顺行</button>
   </div>
   <div id="sb-pair-opts-slingshot" class="sb-pair-opts" hidden>
    <button type="button" class="sb-pair-opt" data-safe="1.8">稳健</button>
    <button type="button" class="sb-pair-opt" data-safe="1.35" aria-pressed="true">极限</button>
    <button type="button" class="sb-pair-opt" data-safe="1.05">擦险</button>
    <span class="sb-pair-field" title="贴脸近心点安全倍率，越小甩得越狠">近点 <input id="sb-pair-safe" class="sb-num-input sb-num-xs" type="text" inputmode="decimal" value="1.35">×</span>
    <button id="sb-pair-follow" type="button" class="sb-pair-opt" aria-pressed="true" title="发射后自动锁定追踪视角欣赏贴脸甩飞">追踪</button>
   </div>
   <button id="sb-pair-exec" type="button" class="sb-pair-exec">🔄 配平互绕</button>
  </div>
   </details>
  </section>
  <section id="sb-insp-fine" class="sb-insp-page" data-insp-page="fine" role="tabpanel" aria-labelledby="sb-insp-fine-tab" hidden>
   <p class="sb-fine-note">点击数字自由输入；半径、自转、温度与空间矢量在此精调。</p>
   <div class="sb-insp-readout"><span>实时速率 / 弹弓增益</span><strong id="sb-insp-spd">0 km/s</strong></div>
  <div class="sb-insp-metrics">
   <div><span>表面逃逸速度</span><strong id="sb-insp-vesc">0 km/s</strong></div>
   <div><span>离心自转比</span><strong id="sb-insp-spin-ratio">0%</strong></div>
   <div><span>偏心率 / 希尔球</span><strong id="sb-insp-ecc">e=0.00</strong></div>
  </div>
   <div class="sb-insp-sliders">
   <div class="sb-insp-slider" id="sb-insp-radius-row">
    <span>半径 <span class="sb-num-wrap" title="点击直接输入任意半径 (R)，回车生效"><input id="sb-insp-radius-num" class="sb-num-input" type="text" inputmode="decimal" aria-label="自定义半径"><i class="sb-num-unit">R</i></span><em>联动逃逸/洛希</em></span>
    <input id="sb-insp-radius" type="range" min="0.6" max="9" step="0.1" value="2">
   </div>
   <div class="sb-insp-slider" id="sb-insp-spin-row">
    <span>自转速度 <span class="sb-num-wrap" title="点击直接输入临界自转百分比（支持负值逆转与超 100% 极限）"><input id="sb-insp-spin-num" class="sb-num-input" type="text" inputmode="decimal" aria-label="自定义自转速度"><i class="sb-num-unit">%ω</i></span><em id="sb-insp-spin-warn">超 100% 离心解体</em></span>
    <input id="sb-insp-spin" type="range" min="0" max="2.2" step="0.02" value="0.2">
   </div>
   <div class="sb-insp-slider" id="sb-insp-temp-row">
    <span>表面温度 <span class="sb-num-wrap" title="点击直接输入任意表面温度 (K)"><input id="sb-insp-temp-num" class="sb-num-input" type="text" inputmode="decimal" aria-label="自定义温度"><i class="sb-num-unit">K</i></span><em id="sb-insp-temp-state">温带</em></span>
    <input id="sb-insp-temp" type="range" min="40" max="4200" step="20" value="280">
   </div>
   </div>
    <div class="sb-insp-mini-row">
     <button id="sb-insp-stop" type="button" class="sb-insp-mini" title="立即将速度归零，静止悬浮">静止 0</button>
     <button id="sb-insp-circ" type="button" class="sb-insp-mini" title="按最近主引力源自动配成精准圆轨">精准圆轨</button>
     <button id="sb-insp-rev" type="button" class="sb-insp-mini" title="公转方向 180° 反向逆行">逆行反转</button>
    </div>
  <div class="sb-vec-section">
   <button id="sb-vec-toggle" type="button" class="sb-vec-toggle" aria-expanded="false">📍 坐标 / 速度矢量直改 ▸</button>
   <div id="sb-vec-box" class="sb-vec-box" hidden>
    <div class="sb-vec-row">
     <span>坐标</span>
     <label>X<input id="sb-vec-px" class="sb-num-input sb-num-vec" type="text" inputmode="decimal"></label>
     <label>Y<input id="sb-vec-py" class="sb-num-input sb-num-vec" type="text" inputmode="decimal"></label>
     <label>Z<input id="sb-vec-pz" class="sb-num-input sb-num-vec" type="text" inputmode="decimal"></label>
    </div>
    <div class="sb-vec-row">
     <span>速度</span>
     <label>Vx<input id="sb-vec-vx" class="sb-num-input sb-num-vec" type="text" inputmode="decimal"></label>
     <label>Vy<input id="sb-vec-vy" class="sb-num-input sb-num-vec" type="text" inputmode="decimal"></label>
     <label>Vz<input id="sb-vec-vz" class="sb-num-input sb-num-vec" type="text" inputmode="decimal"></label>
    </div>
   </div>
  </div>
  <div class="sb-insp-locks">
   <button id="sb-insp-nobreakup" type="button" class="sb-insp-lock" aria-pressed="false" title="开启后免疫自转解体、洛希撕裂、撞击粉碎与强制坍缩">🔒 不解体</button>
   <button id="sb-insp-pin" type="button" class="sb-insp-lock" aria-pressed="false" title="钉死在空间坐标不动，专作引力桩或弹弓支点">📌 空间锚定</button>
  </div>
   <div class="sb-insp-actions sb-insp-secondary">
   <button id="sb-insp-ring" type="button" class="sb-insp-btn" title="为该天体生成或加强持久碎屑星环">◎ 造星环</button>
   <button id="sb-insp-delete" type="button" class="sb-insp-btn">✕ 删除</button>
   </div>
  </section>
 `;
 bindTabs(inspector, '[data-insp-tab]', button => setInspectorTab(inspector, button.dataset.inspTab));
 document.body.append(inspector);
 return inspector;
}

export function createDock(config = {}) {
 const dock = document.createElement('aside');
 dock.id = 'sandbox-dock';
 dock.setAttribute('aria-label', '宇宙沙盒操控台');
 dock.hidden = true;
 const spawnChipsHtml = ['行星与卫星', '恒星', '致密星与黑洞', '航行器'].map(category => {
  const bodies = SPAWN_CATALOG.filter(body => spawnCategory(body) === category);
  if (!bodies.length) return '';
  return '<section class="sb-spawn-category"><h3>' + category
   + '</h3><div class="sb-spawn-list" role="group" aria-label="' + category + '">'
   + bodies.map(spawnPreview).join('') + '</div></section>';
 }).join('');
 const scenarioChipsHtml = SANDBOX_SCENARIOS.map(sc =>
  `<button type="button" class="sb-scen-chip" data-scenario="${sc.id}" aria-pressed="${sc.id === config.scenario}" title="${sc.summary}"><span class="sb-sc-ico">${sc.icon}</span><span>${sc.name}</span><em>${sc.badge}</em></button>`
 ).join('');
 const phenomChipsHtml = SANDBOX_PHENOMENA.map(ph =>
  `<button type="button" class="sb-phen-btn sb-phen-${ph.kind}" data-phenom="${ph.id}" title="${ph.title}"><span>${ph.icon}</span>${ph.label}</button>`
 ).join('');

 dock.innerHTML = `
  <div id="sb-spawn-bar" class="sb-spawn-bar sb-drawer" data-panel="spawn" hidden>
   <div class="sb-drawer-head"><strong>造物工坊</strong><small>选择生态，再向星空投放</small></div>
   <div class="sb-spawn-groups">${spawnChipsHtml}</div>
   <div class="sb-spawn-opts">
    <div class="sb-spawn-modes" role="group" aria-label="投放初速模式">
     <button type="button" class="sb-mode-chip" data-spawnmode="stationary" aria-pressed="false" title="单击绝对静止放置 (0 km/s)">静止 0</button>
     <button type="button" class="sb-mode-chip" data-spawnmode="orbit" aria-pressed="true" title="单击自动环绕最近引力源（含大行星）成精准圆轨">自动入轨</button>
     <button type="button" class="sb-mode-chip" data-spawnmode="slingshot" aria-pressed="false" title="按住向后拉弓，实时看速度与逃逸比标尺发射">拉弓发射</button>
    </div>
    <button id="sb-retro-btn" type="button" class="sb-mode-chip" aria-pressed="false" title="切换自动入轨的顺行 / 逆行方向">顺行</button>
    <div class="sb-spawn-y" title="按住 Alt+滚轮也可随时调整 3D 投放高度 Y">
     <span>高度 Y</span>
     <button id="sb-y-down" type="button" class="sb-y-btn" aria-label="降低高度">−</button>
     <output id="sb-y-out">0</output>
     <button id="sb-y-up" type="button" class="sb-y-btn" aria-label="升高高度">+</button>
    </div>
   </div>
  </div>
  <div class="sb-bar">
   <div class="sb-group sb-mode-group" role="group" aria-label="四组宇宙工具">
    <details id="sb-observe-menu" class="sb-dock-menu" data-panel="observe">
     <summary id="sb-observe-btn" class="sb-pill" data-action="toggle-panel" aria-expanded="false" aria-controls="sb-observe-panel" title="观察与抓取：环绕 1 · 抓取 3 · F 追踪选中天体">观察<span class="sb-tool-tail">抓取</span></summary>
     <section id="sb-observe-panel" class="sb-drawer sb-observe-panel">
      <div class="sb-drawer-head"><strong>观察与抓取</strong><small>在星空中直接操作</small></div>
      <div class="sb-tool-options" role="group" aria-label="观察与抓取模式">
       <button type="button" class="sb-pill" data-tool="orbit" aria-pressed="true" title="1 · 环绕视角，单击选择天体，双击追踪">环绕观察</button>
       <button type="button" class="sb-pill" data-tool="grab" aria-pressed="false" title="3 · 直接拖拽抛掷天体；Shift 临时抓取">抓取抛掷</button>
      </div>
      <div class="sb-tool-options" role="group" aria-label="观察辅助">
       <button id="sb-overlay-btn" type="button" class="sb-chip" aria-pressed="false" title="显示洛希极限、共同质心、速度矢量与遥测读数">辅助线与读数</button>
       <button id="sb-bullet-btn" type="button" class="sb-chip" aria-pressed="true" title="在碰撞与爆发瞬间自动放慢演化">自动慢镜</button>
      </div>
  <div id="sb-telemetry" class="sb-telemetry" hidden>
   <span class="sb-tel-item"><small>天体</small><strong id="sb-alive">8</strong></span>
   <span class="sb-tel-item"><small>超新星/并合</small><strong id="sb-cataclysms">0</strong></span>
   <span class="sb-tel-item"><small>潮汐撕裂</small><strong id="sb-tde">0</strong></span>
   <span class="sb-tel-item"><small>大撞击</small><strong id="sb-impacts">0</strong></span>
   <span class="sb-tel-item"><small>活跃碎片</small><strong id="sb-debris">0</strong></span>
   <span class="sb-tel-item sb-tel-wide"><small>最近事件</small><strong id="sb-last">宽间距稳态 N-Body 互引中</strong></span>
  </div>
      <p id="sb-hint" class="sb-hint"></p>
      <p class="sb-drawer-copy">右键平移 · 滚轮缩放 · WASD / QE 漫游<br>空格 暂停 · F 追踪 · Esc 取消 · H 隐藏界面</p>
      <button id="sb-exit-btn" type="button" class="sb-act sb-exit" title="退出宇宙演化器，返回观星展示">返回观星台</button>
     </section>
    </details>
    <button type="button" class="sb-pill" data-tool="spawn" aria-pressed="false" aria-controls="sb-spawn-bar" title="2 · 选择天体生态；静止、圆轨或拉弓投放">造物<span class="sb-tool-tail">工坊</span></button>
    <details id="sb-toys-menu" class="sb-dock-menu" data-panel="toys">
     <summary id="sb-toys-btn" class="sb-pill" data-action="toggle-panel" aria-expanded="false" aria-controls="sb-toys-panel" title="宇宙玩具与兵器：光粒 4 · 二向箔 5 · 成对虫洞">玩具<span class="sb-tool-tail">兵器</span></summary>
     <section id="sb-toys-panel" class="sb-drawer">
      <div class="sb-drawer-head"><strong>宇宙玩具与兵器</strong><small>选好，指向星空</small></div>
      <div class="sb-weapon-list" role="group" aria-label="选择宇宙兵器">
       <button type="button" class="sb-weapon" data-weapon="particle" data-action="select-weapon" aria-pressed="false" title="4 · 瞄准光粒；按住蓄力，松开发射">
        <span class="sb-weapon-mark" aria-hidden="true">↗</span><strong>光粒</strong><small>按住蓄力，松开发射。<br>蓝白光核穿越深空。</small>
       </button>
       <button type="button" class="sb-weapon" data-weapon="foil" data-action="select-weapon" aria-pressed="false" title="5 · 投放二向箔，将空间渐进展开为二维星图">
        <span class="sb-weapon-mark" aria-hidden="true">◇</span><strong>二向箔</strong><small>倾斜投放一枚薄片。<br>看三维星空铺成画卷。</small>
       </button>
       <button type="button" class="sb-weapon" data-weapon="wormhole" data-action="select-weapon" aria-pressed="false" title="依次放置 A 门与 B 门；天体与光粒穿越相连空间">
        <span class="sb-weapon-mark" aria-hidden="true">∞</span><strong>成对虫洞</strong><small>依次放置两端门。<br>让天体与光粒穿越。</small>
       </button>
      </div>
      <div class="sb-slider">
       <span><label for="sb-foil-tilt">二向箔倾角</label><output id="sb-foil-tilt-out" for="sb-foil-tilt">0°</output></span>
       <input id="sb-foil-tilt" type="range" min="-85" max="85" step="1" value="0" data-action="foil-tilt" aria-label="二向箔投放倾角（度）">
      </div>
      <div class="sb-weapon-footer">
       <button id="sb-restore-dimensions" type="button" class="sb-act" data-action="restore-dimensions" title="撤销二向箔降维，复原三维时空">时空复原</button>
       <p class="sb-drawer-copy">Esc 退出瞄准；空格暂停后可细看演化。</p>
      </div>
     </section>
    </details>
    <details id="sb-director-menu" class="sb-dock-menu" data-panel="director">
     <summary id="sb-director-btn" class="sb-pill" data-action="toggle-panel" aria-expanded="false" aria-controls="sb-director-panel" title="宇宙剧本、奇观天象与全局物理法则">剧本<span class="sb-tool-tail">法则</span></summary>
     <section id="sb-director-panel" class="sb-drawer" data-tab="scenarios">
      <div class="sb-drawer-head"><strong>剧本与法则</strong><small>编排一片宇宙</small></div>
      <div class="sb-director-tabs" role="tablist" aria-label="剧本与法则">
       <button id="sb-scenario-btn" type="button" class="sb-pill sb-scen-toggle" role="tab" data-director-tab="scenarios" aria-controls="sb-scenario-bar" aria-selected="true" aria-pressed="true" title="一键加载宇宙剧本与触发奇观天象">宇宙剧本</button>
       <button id="sb-laws-btn" type="button" class="sb-pill sb-laws-toggle" role="tab" data-director-tab="laws" aria-controls="sb-laws-bar" aria-selected="false" aria-pressed="false" tabindex="-1" title="调节全局引力、碰撞、守恒与阵型快照">物理法则</button>
      </div>
  <div id="sb-scenario-bar" class="sb-scenario-bar" role="tabpanel" aria-labelledby="sb-scenario-btn">
   <div class="sb-scen-row">
    <span class="sb-drawer-label">宇宙剧本</span>
    <div class="sb-scen-list" role="group" aria-label="一键切换宇宙剧本">${scenarioChipsHtml}</div>
    <span id="sb-egg-badge" class="sb-egg-badge" title="">★ 彩蛋 0 / ${SANDBOX_EGGS.length}</span>
   </div>
   <div class="sb-scen-row">
    <span class="sb-drawer-label">奇观天象</span>
    <div class="sb-phen-list" role="group" aria-label="手动触发宇宙天象">${phenomChipsHtml}</div>
   </div>
  </div>
  <div id="sb-laws-bar" class="sb-laws-bar" role="tabpanel" aria-labelledby="sb-laws-btn" hidden>
   <div class="sb-conservation">
    <button id="sb-conservation-btn" type="button" class="sb-law-chip" data-action="toggle-conservation" aria-pressed="false" title="开启后，撞击残骸携带质量与能量回拢重聚；默认关闭">物质与能量守恒：关</button>
    <output id="sb-conservation-readout" aria-label="守恒质量与残骸读数">守恒未开启</output>
    <p class="sb-drawer-copy">开启后，撞碎的残骸会在引力中回拢，凝结为新生天体。</p>
   </div>
   <div class="sb-laws-grid">
    <div class="sb-slider">
     <span>万有引力 <span class="sb-num-wrap" title="点击输入任意引力倍率（支持负值斥力与超大倍率）"><input id="sb-gravity-num" class="sb-num-input" type="text" inputmode="decimal" aria-label="自定义万有引力"><i class="sb-num-unit">×</i></span></span>
     <input id="sb-gravity" type="range" min="-2" max="5" step="0.1" value="1">
    </div>
    <div class="sb-slider" title="专门增强行星/卫星之间的局部引力，轻松实现卫星捕获与双星互绕">
     <span>行星互引 <span class="sb-num-wrap" title="点击输入任意行星互引倍率 (0~500×)"><input id="sb-planet-grav-num" class="sb-num-input" type="text" inputmode="decimal" aria-label="自定义行星互引"><i class="sb-num-unit">×</i></span></span>
     <input id="sb-planet-grav" type="range" min="1" max="25" step="0.5" value="3">
    </div>
    <div class="sb-slider" title="实时舒展或收紧整个星系的轨道间距">
     <span>轨道间距 <span class="sb-num-wrap" title="点击输入任意轨道间距倍率"><input id="sb-spread-num" class="sb-num-input" type="text" inputmode="decimal" aria-label="自定义轨道间距"><i class="sb-num-unit">×</i></span></span>
     <input id="sb-spread" type="range" min="0.6" max="3.0" step="0.05" value="2.0">
    </div>
    <div class="sb-slider" title="星际介质轨道阻力，打开后天体沿螺旋线缓慢吸积坠落">
     <span>轨道阻尼 <span class="sb-num-wrap" title="点击输入轨道阻尼百分比 (0~100%)"><input id="sb-drag-num" class="sb-num-input" type="text" inputmode="decimal" aria-label="自定义轨道阻尼"><i class="sb-num-unit">%</i></span></span>
     <input id="sb-drag" type="range" min="0" max="100" step="2" value="0">
    </div>
    <div class="sb-slider">
     <span>归墟质量 <span class="sb-num-wrap" title="点击输入任意归墟黑洞质量 (M☉)"><input id="sb-bh-mass-num" class="sb-num-input" type="text" inputmode="decimal" aria-label="自定义归墟质量"><i class="sb-num-unit">M☉</i></span></span>
     <input id="sb-bh-mass" type="range" min="2" max="60" step="0.5" value="12.4">
    </div>
   </div>
   <div class="sb-laws-row">
    <span class="sb-drawer-label">碰撞法则</span>
    <div class="sb-laws-seg" role="group" aria-label="碰撞物理模式">
     <button type="button" class="sb-law-chip" data-colmode="realistic" aria-pressed="true" title="写实演化：熔融合并 + 超高速粉碎 + 灾变爆发">写实演化</button>
     <button type="button" class="sb-law-chip" data-colmode="accrete" aria-pressed="false" title="温和吸积：抑制粉碎，撞击总是聚合成更大天体">温和吸积</button>
     <button type="button" class="sb-law-chip" data-colmode="elastic" aria-pressed="false" title="弹性台球：行星与卫星碰撞时动量反弹不毁灭">弹性台球</button>
    </div>
    <button id="sb-breakup-btn" type="button" class="sb-law-chip sb-law-breakup" aria-pressed="true" title="关闭后所有天体免疫超临界自转解体、洛希撕裂与撞击粉碎">临界解体：开</button>
    <div class="sb-laws-snap">
     <button id="sb-snap-save" type="button" class="sb-law-chip" title="保存当前全部天体位置、速度与参数快照">📷 保存快照</button>
     <button id="sb-snap-load" type="button" class="sb-law-chip" disabled title="一键回到上次保存的阵型快照">↺ 回滚快照</button>
    </div>
   </div>
  </div>
     </section>
    </details>
   </div>
   <span class="sb-divider" aria-hidden="true"></span>
   <div class="sb-group sb-speed-group" role="group" aria-label="时间控制">
    <button type="button" class="sb-pill sb-icon-btn" data-speed="0" aria-pressed="false" aria-label="暂停演化（空格）" title="空格 · 暂停演化">Ⅱ</button>
    <details id="sb-time-menu" class="sb-dock-menu" data-panel="time">
     <summary id="sb-time-btn" class="sb-pill sb-time-summary" data-action="toggle-panel" aria-expanded="false" aria-controls="sb-time-panel" title="展开时间流速；支持自由输入任意倍率"><span class="sb-time-label">时间</span><output id="sb-time-readout">1×</output></summary>
     <section id="sb-time-panel" class="sb-drawer sb-time-panel">
      <div class="sb-drawer-head"><strong>时间流速</strong><small>空格暂停 / 继续</small></div>
      <div class="sb-speed-presets" role="group" aria-label="时间流速预设">
       <button type="button" class="sb-pill" data-speed="0.1" aria-pressed="false">0.1×</button>
       <button type="button" class="sb-pill" data-speed="1" aria-pressed="true">1×</button>
       <button type="button" class="sb-pill" data-speed="10" aria-pressed="false">10×</button>
       <button type="button" class="sb-pill" data-speed="100" aria-pressed="false">100×</button>
      </div>
      <div class="sb-speed-slider" title="双击滑杆恢复 1×；数字框支持 0.001×～1000×">
       <input id="sb-speed-slider" type="range" min="0" max="100" step="0.5" value="39.4" aria-label="时间流速">
       <span class="sb-num-wrap sb-num-speed"><input id="sb-speed-num" class="sb-num-input" type="text" inputmode="decimal" aria-label="自定义时间倍率" value="1"><i class="sb-num-unit">×</i></span>
      </div>
      <p class="sb-drawer-copy">点击数字自由输入倍率；双击滑杆回到 1×。</p>
     </section>
    </details>
   </div>
   <span class="sb-divider" aria-hidden="true"></span>
   <div class="sb-group sb-actions">
    <button id="sb-reset-btn" type="button" class="sb-act sb-icon-btn" aria-label="重置宇宙" title="恢复瑶光本系初始构型">↺</button>
    <button id="sb-hud-btn" type="button" class="sb-act sb-icon-btn" data-action="toggle-hud" aria-pressed="false" aria-label="隐藏界面（H）" title="H · 隐藏界面，静看宇宙">H</button>
   </div>
  </div>
 `;
 bindMenus(dock, '.sb-dock-menu');
 bindTabs(dock, '[data-director-tab]', button => setDirectorTab(dock, button.dataset.directorTab));
 dock.addEventListener('click', event => {
  if (event.target.closest('[data-tool]')) closeDockPanels(dock);
 });
 const tilt = dock.querySelector('#sb-foil-tilt');
 tilt.addEventListener('input', () => {
  dock.querySelector('#sb-foil-tilt-out').textContent = tilt.value + '°';
  tilt.style.setProperty('--pct', ((Number(tilt.value) + 85) / 170 * 100) + '%');
 });
 tilt.style.setProperty('--pct', '50%');
 dock.querySelectorAll('[data-spawn]').forEach(button => {
  button.setAttribute('aria-pressed', String(button.dataset.spawn === config.spawnType));
 });
 setDirectorTab(dock, 'scenarios');
 document.body.append(dock);
 return dock;
}

