// Observatory-aligned sandbox panels: quiet cold-silver instrument language,
// grouped dock capsules, featured spawn catalog, and collapsible body inspector.
import { SPAWN_CATALOG } from './sandbox-bodies.js';
import { SANDBOX_SCENARIOS, SANDBOX_PHENOMENA, SANDBOX_EGGS, SANDBOX_WONDERS_CHALLENGES } from './sandbox-scenarios.js';
import { getWorldEcology } from './world-ecologies.js';

const FEATURED_SPAWN_IDS = new Set([
 'moon-ice',
 'rocky',
 'world-archipelago',
 'world-lava',
 'gas',
 'star-blue',
 'star-red',
 'neutron',
 'bh',
 'probe'
]);

function spawnCategory(c) {
 if (c.kind === 'star' || c.kind === 'white-dwarf' || c.kind === 'neutron' || c.kind === 'bh' || c.id === 'brown-dwarf') return 'stellar';
 if (c.kind === 'moon' || c.kind === 'comet' || c.kind === 'probe') return 'minor';
 if (c.isGasOrIce) return 'gas';
 return 'rocky';
}

function spawnThumbStyle(c) {
 const eco = c.ecology ? getWorldEcology(c.ecology) : null;
 if (eco?.albedo) return `background-image:radial-gradient(circle at 30% 28%,rgba(255,255,255,.28),transparent 58%),url('./vendor/textures/${eco.albedo}')`;
 if (c.kind === 'bh') return 'background:radial-gradient(circle at 50% 50%,#03050a 40%,#d9a972 56%,#8ab6de 74%,transparent 92%)';
 if (c.kind === 'star' && c.variant === 'red') return 'background:radial-gradient(circle at 36% 34%,#fff2dc,#e87d4b 58%,#7c2612)';
 if (c.kind === 'star') return 'background:radial-gradient(circle at 36% 34%,#ffffff,#9ccaf2 56%,#2c568f)';
 if (c.kind === 'white-dwarf' || c.kind === 'neutron') return 'background:radial-gradient(circle at 38% 36%,#ffffff,#a6d4f7 52%,#284673)';
 if (c.kind === 'probe') return 'background:radial-gradient(circle at 35% 35%,#e4f2fb,#7daec9 62%,#1b3348)';
 return `background:radial-gradient(circle at 32% 28%,#fff5,${c.color} 55%,#0b1424)`;
}

export function closeDockPanels(dock) {
 dock.dataset.openPanel = '';
 dock.querySelector('#sb-toys-bar').hidden = true;
 dock.querySelector('#sb-toys-btn').setAttribute('aria-pressed', 'false');
 const moreMenu = dock.querySelector('#sb-more-menu');
 if (moreMenu) moreMenu.open = false;
}

export function createBanner() {
 const banner = document.createElement('div');
 banner.id = 'sandbox-banner';
 banner.setAttribute('role', 'status');
 banner.setAttribute('aria-live', 'polite');
 banner.hidden = true;
 banner.innerHTML = '<span class="sb-banner-dot" aria-hidden="true"></span><div class="sb-banner-body"><strong id="sb-banner-title"></strong><p id="sb-banner-detail"></p></div><button id="sb-banner-act" type="button" class="sb-banner-act" hidden></button>';
 document.body.append(banner);
 return banner;
}

export function createCameraBar() {
 const camBar = document.createElement('aside');
 camBar.id = 'sb-cam-bar';
 camBar.setAttribute('aria-label', '空间视角与星图雷达');
 camBar.hidden = true;
 camBar.innerHTML = `
  <div class="sb-cam-views" role="group" aria-label="快捷视角与导航工具">
   <button type="button" class="sb-cam-btn" data-cam="overview" title="恢复开阔全景">全览</button>
   <button type="button" class="sb-cam-btn" data-cam="barycenter" title="对准系统共同质心">质心</button>
   <button type="button" class="sb-cam-btn" data-cam="top" title="正俯视星盘（适合弹弓与轨道瞄准）">俯视</button>
   <button type="button" class="sb-cam-btn" data-cam="side" title="低倾角侧视视角">侧视</button>
   <button id="sb-fly-toggle" type="button" class="sb-cam-btn" aria-pressed="false" title="Shift+F · 第一人称星舰自由巡航视角（WASD/QE 推进，Shift 加速，拖拽转向）">⌖ 巡航</button>
   <span class="sb-cam-sep" aria-hidden="true"></span>
   <button id="sb-radar-toggle" type="button" class="sb-cam-btn" aria-pressed="false" title="展开/收起实时极坐标星图雷达与存活天体列表">◎ 星图</button>
   <button id="sb-log-toggle" type="button" class="sb-cam-btn" aria-pressed="false" title="展开/收起物理演化事件日志">≣ 日志 <em id="sb-log-count">0</em></button>
  </div>
  <button id="sb-follow-chip" type="button" class="sb-follow-chip" hidden title="点击取消跟随"></button>
  <div id="sb-fly-hud" class="sb-fly-hud" hidden aria-live="polite">
   <span class="sb-fly-badge">⌖ 巡航</span>
   <span id="sb-fly-speed">0.00 AU/s</span>
   <span id="sb-fly-nearest">最近天体：--</span>
   <span class="sb-fly-keys">WASD/QE · Shift 加速 · Esc 退出</span>
  </div>
  <div id="sb-radar-panel" class="sb-radar-panel" hidden>
   <div class="sb-radar-head">
    <strong>星图雷达</strong>
    <span id="sb-radar-scale">±6.0 AU</span>
   </div>
   <canvas id="sb-radar-canvas" width="176" height="176" title="单击星图任意位置平移视角或选中最近天体"></canvas>
   <div id="sb-radar-list" class="sb-radar-list" role="list" aria-label="存活天体定位列表"></div>
  </div>
  <div id="sb-log-panel" class="sb-log-panel" hidden>
   <div class="sb-radar-head">
    <strong>物理事件日志</strong>
    <button id="sb-log-clear" type="button" class="sb-log-clear">清空</button>
   </div>
   <div id="sb-log-list" class="sb-log-list"></div>
  </div>
 `;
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
  <div class="sb-insp-scroll">
   <div class="sb-insp-metrics">
    <div><span>公转速率</span><strong id="sb-insp-spd">0 km/s</strong></div>
    <div><span>逃逸速度</span><strong id="sb-insp-vesc">0 km/s</strong></div>
    <div><span>离心自转比</span><strong id="sb-insp-spin-ratio">0%</strong></div>
    <div><span>偏心率 / 希尔</span><strong id="sb-insp-ecc">e=0.00</strong></div>
   </div>
   <div class="sb-insp-sliders">
    <div class="sb-insp-slider">
     <span>质量 <span class="sb-num-wrap" title="点击直接输入任意质量 (M☉)，回车生效"><input id="sb-insp-mass-num" class="sb-num-input" type="text" inputmode="decimal" aria-label="自定义质量"><i class="sb-num-unit">M☉</i></span><em id="sb-insp-thresh"></em></span>
     <input id="sb-insp-mass" type="range" min="0.02" max="24" step="0.05" value="1">
    </div>
    <div class="sb-insp-slider">
     <span>公转速度 <span class="sb-num-wrap" title="点击直接输入任意速率 (km/s)，回车生效"><input id="sb-insp-speed-num" class="sb-num-input" type="text" inputmode="decimal" aria-label="自定义公转速度"><i class="sb-num-unit">km/s</i></span></span>
     <input id="sb-insp-speed" type="range" min="0" max="60" step="0.2" value="10">
     <div class="sb-insp-mini-row">
      <button id="sb-insp-stop" type="button" class="sb-insp-mini" title="立即将速度归零，静止悬浮">静止 0</button>
      <button id="sb-insp-circ" type="button" class="sb-insp-mini" title="按最近主引力源自动配成精准圆轨">精准圆轨</button>
      <button id="sb-insp-rev" type="button" class="sb-insp-mini" title="公转方向 180° 反向逆行">逆行反转</button>
     </div>
    </div>
   </div>

   <details id="sb-insp-phys-fold" class="sb-insp-fold">
    <summary id="sb-insp-phys-sum" class="sb-fold-sum"><span>物理细节与保护锁</span><small>半径 · 自转 · 温度 · 锚定</small></summary>
    <div class="sb-fold-body">
     <div class="sb-insp-sliders">
      <div class="sb-insp-slider" id="sb-insp-radius-row">
       <span>半径 <span class="sb-num-wrap" title="点击直接输入任意半径 (R)，回车生效"><input id="sb-insp-radius-num" class="sb-num-input" type="text" inputmode="decimal" aria-label="自定义半径"><i class="sb-num-unit">R</i></span><em>联动逃逸/洛希</em></span>
       <input id="sb-insp-radius" type="range" min="0.6" max="9" step="0.1" value="2">
      </div>
      <div class="sb-insp-slider" id="sb-insp-spin-row">
       <span>自转速度 <span class="sb-num-wrap" title="点击直接输入临界自转百分比（支持负值逆转与超 100% 极限）"><input id="sb-insp-spin-num" class="sb-num-input" type="text" inputmode="decimal" aria-label="自定义自转速度"><i class="sb-num-unit">%ω</i></span><em id="sb-insp-spin-warn">≥100% 离心解体</em></span>
       <input id="sb-insp-spin" type="range" min="0" max="2.2" step="0.02" value="0.2">
      </div>
      <div class="sb-insp-slider" id="sb-insp-temp-row">
       <span>表面温度 <span class="sb-num-wrap" title="点击直接输入任意表面温度 (K)"><input id="sb-insp-temp-num" class="sb-num-input" type="text" inputmode="decimal" aria-label="自定义温度"><i class="sb-num-unit">K</i></span><em id="sb-insp-temp-state">温带</em></span>
       <input id="sb-insp-temp" type="range" min="40" max="4200" step="20" value="280">
      </div>
     </div>
     <div class="sb-insp-locks">
      <button id="sb-insp-nobreakup" type="button" class="sb-insp-lock" aria-pressed="false" title="开启后免疫自转解体、洛希撕裂、撞击粉碎与强制坍缩">不解体</button>
      <button id="sb-insp-pin" type="button" class="sb-insp-lock" aria-pressed="false" title="钉死在空间坐标不动，专作引力桩或弹弓支点">空间锚定</button>
     </div>
    </div>
   </details>

   <details id="sb-insp-pair-fold" class="sb-insp-fold">
    <summary id="sb-insp-pair-sum" class="sb-fold-sum"><span>双体轨道编排</span><small>相撞 · 逃逸 · 互绕 · 弹弓</small></summary>
    <div id="sb-pair-box" class="sb-pair-box">
     <div class="sb-pair-head">
      <strong>目标天体</strong>
      <select id="sb-pair-target" class="sb-pair-select" aria-label="选择目标天体 B"></select>
      <button id="sb-pair-pick" type="button" class="sb-pair-pick" aria-pressed="false" title="在 3D 画面中直接单击另一颗天体设为目标 B">⊕ 点选</button>
     </div>
     <div id="sb-pair-tel" class="sb-pair-tel">间距 -- · 相对速 --</div>
     <div class="sb-pair-modes" role="group" aria-label="双体互动模式">
      <button type="button" class="sb-pair-tab" data-pairmode="collide" aria-pressed="false" title="自动解算提前量拦截相撞或斜向擦撞造环">相撞</button>
      <button type="button" class="sb-pair-tab" data-pairmode="escape" aria-pressed="false" title="赋予相对目标 B 的逃逸速度，双曲线甩脱">逃逸</button>
      <button type="button" class="sb-pair-tab" data-pairmode="orbit" aria-pressed="true" title="自动调距并配平共同质心双星互绕，可选偏心弧度">互绕</button>
      <button type="button" class="sb-pair-tab" data-pairmode="slingshot" aria-pressed="false" title="自动切入目标 B 尾流近心点，体验真实引力弹弓加速">弹弓</button>
     </div>
     <div id="sb-pair-opts-collide" class="sb-pair-opts" hidden>
      <button type="button" class="sb-pair-opt" data-coltype="headon" aria-pressed="true">正面撞击</button>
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
      <button id="sb-pair-follow" type="button" class="sb-pair-opt" aria-pressed="true" title="发射后自动锁定追踪视角">追踪</button>
     </div>
     <button id="sb-pair-exec" type="button" class="sb-pair-exec">配平互绕</button>
    </div>
   </details>

   <div class="sb-vec-section">
    <button id="sb-vec-toggle" type="button" class="sb-vec-toggle" aria-expanded="false">坐标与速度矢量 ▸</button>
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
  </div>
  <div class="sb-insp-actions">
   <button id="sb-insp-follow" type="button" class="sb-insp-btn">追踪</button>
   <button id="sb-insp-ring" type="button" class="sb-insp-btn" title="为该天体生成或加强持久碎屑星环">造星环</button>
   <button id="sb-insp-moons" type="button" class="sb-insp-btn" title="一键围绕当前天体生成 4 颗错落环绕的卫星或伴行星">配卫星</button>
   <button id="sb-insp-detonate" type="button" class="sb-insp-btn sb-insp-danger">引爆</button>
   <button id="sb-insp-delete" type="button" class="sb-insp-btn">删除</button>
  </div>
 `;
 // Keep accordion folds mutually tidy so 1080p @ 125% never overflows vertically
 const folds = inspector.querySelectorAll('.sb-insp-fold');
 folds.forEach(fold => {
  fold.addEventListener('toggle', () => {
   if (fold.open) {
    folds.forEach(other => { if (other !== fold) other.open = false; });
   }
  });
 });
 document.body.append(inspector);
 return inspector;
}

export function createDock(config) {
 const dock = document.createElement('aside');
 dock.id = 'sandbox-dock';
 dock.setAttribute('aria-label', '宇宙沙盒操控台');
 dock.hidden = true;
 const spawnChipsHtml = SPAWN_CATALOG.map(c => {
  const isFeat = FEATURED_SPAWN_IDS.has(c.id);
  return `<button type="button" class="sb-spawn-chip" data-spawn="${c.id}" data-cat="${spawnCategory(c)}" data-featured="${isFeat ? '1' : '0'}" aria-pressed="${c.id === config.spawnType}" ${isFeat ? '' : 'hidden'} title="${c.hint}"><span class="sb-sp-thumb" style="${spawnThumbStyle(c)}" aria-hidden="true"></span><span class="sb-sp-name">${c.short}</span></button>`;
 }).join('');
 const scenarioChipsHtml = SANDBOX_SCENARIOS.map(sc =>
  `<button type="button" class="sb-scen-chip" data-scenario="${sc.id}" aria-pressed="${sc.id === config.scenario}" title="${sc.summary}"><span class="sb-sc-ico">${sc.icon}</span><span>${sc.name}</span><em>${sc.badge}</em></button>`
 ).join('');
 const phenomChipsHtml = SANDBOX_PHENOMENA.map(ph =>
  `<button type="button" class="sb-phen-btn sb-phen-${ph.kind}" data-phenom="${ph.id}" title="${ph.title}"><span>${ph.icon}</span>${ph.label}</button>`
 ).join('');

 dock.innerHTML = `
  <div id="sb-toys-bar" class="sb-drawer sb-scenario-bar sb-toys-drawer" hidden>
   <div class="sb-scen-row sb-toys-row">
    <div class="sb-phen-list sb-toys-grid" role="group" aria-label="选择奇观兵器与巨构">
     <button type="button" class="sb-phen-btn sb-toy-card" data-weapon="particle" aria-pressed="false" title="快捷键 4 · 光粒点射，按住蓄力，松开发射击穿恒星"><span class="sb-toy-ico">✦</span><span class="sb-toy-copy"><strong>近光速光粒</strong><small>点射 / 蓄力穿星</small></span></button>
     <button type="button" class="sb-phen-btn sb-toy-card" data-weapon="foil" aria-pressed="false" title="快捷键 5 · 投放二向箔，渐进展开二维画卷"><span class="sb-toy-ico">◇</span><span class="sb-toy-copy"><strong>二向箔</strong><small>三维星图降维</small></span></button>
     <button type="button" class="sb-phen-btn sb-toy-card" data-weapon="wormhole" aria-pressed="false" title="依次安放 A 门和 B 门，物质与光粒可空间折跃"><span class="sb-toy-ico">∞</span><span class="sb-toy-copy"><strong>成对虫洞</strong><small>双门空间折跃</small></span></button>
     <button type="button" class="sb-phen-btn sb-toy-card" data-weapon="whitehole" aria-pressed="false" title="投放白洞喷泉，强力斥力推开周围天体并喷涌物质"><span class="sb-toy-ico">✺</span><span class="sb-toy-copy"><strong>白洞喷泉</strong><small>斥力物质喷涌</small></span></button>
     <button type="button" class="sb-phen-btn sb-toy-card" data-weapon="dyson" aria-pressed="false" title="点击恒星部署 3 层集能环带与反光帆阵"><span class="sb-toy-ico">☉</span><span class="sb-toy-copy"><strong>恒星戴森云</strong><small>建造恒星巨构</small></span></button>
     <button type="button" class="sb-phen-btn sb-toy-card" data-weapon="chrono" aria-pressed="false" title="在空间投放局部时间减速或加速膨胀气泡场"><span class="sb-toy-ico">◷</span><span class="sb-toy-copy"><strong>时空膨胀场</strong><small>局域减速 / 加速</small></span></button>
     <button type="button" class="sb-phen-btn sb-toy-card" data-weapon="slingshot" aria-pressed="false" title="拉弓预测 120 步弯曲轨道，发射高速弹弓探测器"><span class="sb-toy-ico">⌖</span><span class="sb-toy-copy"><strong>引力弹弓炮</strong><small>拉弓轨迹预测</small></span></button>
     <button id="sb-restore-dimensions" type="button" class="sb-phen-btn sb-toy-card sb-toy-restore" title="复原二向箔展开前的三维时空并清除虫洞与时空场"><span class="sb-toy-ico">↺</span><span class="sb-toy-copy"><strong>时空复原</strong><small>撤销降维与场域</small></span></button>
    </div>
    <div class="sb-toys-aux">
     <label class="sb-foil-angle"><span>二向箔倾角</span><input id="sb-foil-tilt" type="range" min="-85" max="85" step="1" value="0" aria-label="二向箔投放倾角（度）"><output id="sb-foil-tilt-out">0°</output></label>
     <button id="sb-chrono-mode" type="button" class="sb-law-chip" data-mode="slow" title="切换时空场模式：减速滞留 (0.16×) 或 加速跃迁 (2.6×)">◷ 时空场：减速 0.16×</button>
    </div>
   </div>
  </div>
  <div id="sb-laws-bar" class="sb-drawer sb-laws-bar" hidden>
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
    <span class="sb-drawer-label">碰撞与守恒</span>
    <div class="sb-laws-seg" role="group" aria-label="碰撞物理模式">
     <button type="button" class="sb-law-chip" data-colmode="realistic" aria-pressed="true" title="写实演化：熔融合并 + 超高速粉碎 + 灾变爆发">写实演化</button>
     <button type="button" class="sb-law-chip" data-colmode="accrete" aria-pressed="false" title="温和吸积：抑制粉碎，撞击聚合成更大天体">温和吸积</button>
     <button type="button" class="sb-law-chip" data-colmode="elastic" aria-pressed="false" title="弹性台球：行星与卫星碰撞时动量反弹不毁灭">弹性台球</button>
    </div>
    <button id="sb-breakup-btn" type="button" class="sb-law-chip sb-law-breakup" aria-pressed="true" title="关闭后所有天体免疫超临界自转解体、洛希撕裂与撞击粉碎">临界解体：开</button>
    <button id="sb-conservation-btn" type="button" class="sb-law-chip" aria-pressed="false" title="开启后真实质量、动量与热能随残骸回拢新生">物质守恒</button>
    <div class="sb-laws-snap">
     <button id="sb-snap-rewind" type="button" class="sb-law-chip" disabled title="快捷键 Z · 黑匣子瞬时回溯至上一自动记录点（不占手动快照槽）">⟲ 回溯</button>
     <button id="sb-snap-save" type="button" class="sb-law-chip" title="保存当前全部天体位置、速度与参数快照">保存快照</button>
     <button id="sb-snap-load" type="button" class="sb-law-chip" disabled title="一键回到上次保存的阵型快照">回滚</button>
     <button id="sb-snap-export" type="button" class="sb-law-chip" title="导出当前宇宙场景为 .json 存档文件">↓ 导出</button>
     <button id="sb-snap-import" type="button" class="sb-law-chip" title="从 .json 存档文件恢复完整宇宙场景">↑ 导入</button>
     <input id="sb-snap-file" type="file" accept=".json,application/json" hidden>
    </div>
   </div>
   <div class="sb-laws-row sb-laws-subrow">
    <span id="sb-conservation-readout" class="sb-conservation-readout"></span>
   </div>
  </div>
  <div id="sb-scenario-bar" class="sb-drawer sb-scenario-bar" hidden>
   <div class="sb-scen-row">
    <span class="sb-drawer-label">预设剧本</span>
    <div class="sb-scen-list" role="group" aria-label="一键切换宇宙剧本">${scenarioChipsHtml}</div>
    <button id="sb-egg-badge" type="button" class="sb-egg-badge" aria-expanded="false" title="点击展开天文实验手记与彩蛋线索">✦ 手记 0 / ${SANDBOX_EGGS.length + SANDBOX_WONDERS_CHALLENGES.length}</button>
   </div>
   <div id="sb-egg-panel" class="sb-egg-panel" hidden></div>
   <div class="sb-scen-row">
    <span class="sb-drawer-label">瞬发天象</span>
    <div class="sb-phen-list" role="group" aria-label="手动触发宇宙天象">${phenomChipsHtml}</div>
   </div>
  </div>
  <div id="sb-spawn-bar" class="sb-drawer sb-spawn-bar" hidden>
   <div class="sb-spawn-cats" role="tablist" aria-label="造物分类筛选">
    <button type="button" class="sb-cat-tab" data-spawncat="featured" aria-selected="true">精选常用</button>
    <button type="button" class="sb-cat-tab" data-spawncat="rocky" aria-selected="false">岩质世界</button>
    <button type="button" class="sb-cat-tab" data-spawncat="gas" aria-selected="false">气态巨星</button>
    <button type="button" class="sb-cat-tab" data-spawncat="stellar" aria-selected="false">恒星与奇点</button>
    <button type="button" class="sb-cat-tab" data-spawncat="minor" aria-selected="false">卫星与人造</button>
    <button type="button" class="sb-cat-tab" data-spawncat="all" aria-selected="false">全部 (${SPAWN_CATALOG.length})</button>
   </div>
   <div class="sb-spawn-list" role="group" aria-label="选择要创建的天体">${spawnChipsHtml}</div>
   <div class="sb-spawn-opts">
    <div class="sb-spawn-modes" role="group" aria-label="投放初速模式">
     <button type="button" class="sb-mode-chip" data-spawnmode="stationary" aria-pressed="false" title="单击绝对静止放置 (0 km/s)">静止 0</button>
     <button type="button" class="sb-mode-chip" data-spawnmode="orbit" aria-pressed="true" title="单击自动环绕最近引力源成精准圆轨">自动入轨</button>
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
  <div id="sb-telemetry" class="sb-telemetry" hidden>
   <span class="sb-tel-item"><small>天体</small><strong id="sb-alive">8</strong></span>
   <span class="sb-tel-item"><small>超新星/并合</small><strong id="sb-cataclysms">0</strong></span>
   <span class="sb-tel-item"><small>潮汐撕裂</small><strong id="sb-tde">0</strong></span>
   <span class="sb-tel-item"><small>大撞击</small><strong id="sb-impacts">0</strong></span>
   <span class="sb-tel-item"><small>活跃碎片</small><strong id="sb-debris">0</strong></span>
   <span class="sb-tel-item sb-tel-wide"><small>最近事件</small><strong id="sb-last">宽间距稳态 N-Body 互引中</strong></span>
  </div>
  <div class="sb-bar">
   <div class="sb-group sb-mode-group" role="group" aria-label="操控模式">
    <button type="button" class="sb-pill" data-tool="orbit" aria-pressed="true" title="1 · 自由旋转平移视角，单击选天体微调，双击锁定追踪">漫游</button>
    <button type="button" class="sb-pill" data-tool="spawn" aria-pressed="false" title="2 · 投放行星、恒星、中子星、黑洞或探测器">造物</button>
    <button type="button" class="sb-pill" data-tool="grab" aria-pressed="false" title="3 · 直接拎起天体甩动对撞（也可按住 Shift 抓取）">抓取</button>
    <button id="sb-toys-btn" type="button" class="sb-pill" aria-pressed="false" title="4/5 · 光粒、二向箔、虫洞、戴森云、时空场与弹弓炮">玩具</button>
   </div>
   <div class="sb-divider" aria-hidden="true"></div>
   <div class="sb-group sb-stage-group" role="group" aria-label="宇宙舞台与法则">
    <button id="sb-scenario-btn" type="button" class="sb-pill sb-scen-toggle" aria-pressed="false" title="切换三体/双黑洞/弹弓预设剧本，或触发超新星与彗星雨">剧本</button>
    <button id="sb-laws-btn" type="button" class="sb-pill sb-laws-toggle" aria-pressed="false" title="调节引力、行星互引、碰撞模式、物质守恒与快照存档">法则</button>
   </div>
   <div class="sb-divider" aria-hidden="true"></div>
   <div class="sb-group sb-speed-group" role="group" aria-label="时间流速控制">
    <button type="button" class="sb-pill" data-speed="0" aria-pressed="false" title="暂停演化（空格键）">Ⅱ</button>
    <button type="button" class="sb-pill" data-speed="1" aria-pressed="true" title="标准 1× 流速">1×</button>
    <button type="button" class="sb-pill" data-speed="10" aria-pressed="false" title="10× 快进">10×</button>
    <span class="sb-num-wrap sb-num-speed" title="点击直接输入任意时间倍率（0.001× ~ 1000×）"><input id="sb-speed-num" class="sb-num-input" type="text" inputmode="decimal" aria-label="自定义时间倍率" value="1"><i class="sb-num-unit">×</i></span>
   </div>
   <div class="sb-divider" aria-hidden="true"></div>
   <div class="sb-group sb-actions">
    <details id="sb-more-menu" class="sb-more-menu">
     <summary id="sb-more-sum" class="sb-act" title="更多流速档位、辅助线、碰撞慢镜与深空音效">选项 ▾</summary>
     <div class="sb-more-pop">
      <div class="sb-more-sec">
       <span class="sb-more-lbl">精细调速</span>
       <div class="sb-more-speeds">
        <button type="button" class="sb-pill" data-speed="0.1" aria-pressed="false">0.1×</button>
        <button type="button" class="sb-pill" data-speed="100" aria-pressed="false">100×</button>
        <input id="sb-speed-slider" type="range" min="0" max="100" step="0.5" value="39.4" title="无级对数时间倍率滑轨">
       </div>
      </div>
      <div class="sb-more-sec">
       <span class="sb-more-lbl">辅助与环境</span>
       <div class="sb-more-toggles">
        <button id="sb-overlay-btn" type="button" class="sb-chip" aria-pressed="false" title="显示多星合成宜居带、选中天体希尔球、洛希极限圈、共同质心、速度矢量与顶部统计">辅助线</button>
        <button id="sb-bullet-btn" type="button" class="sb-chip" aria-pressed="true" title="大爆炸/碰撞瞬间自动触发慢动作">碰撞慢镜</button>
        <button id="sb-audio-btn" type="button" class="sb-act" aria-pressed="false" title="开启或关闭程序化深空宇宙音效">♪ 音效</button>
       </div>
      </div>
     </div>
    </details>
    <button id="sb-reset-btn" type="button" class="sb-act" title="恢复初始六星、瑶光与归墟构型">重置</button>
    <button id="sb-hud-btn" type="button" class="sb-act" aria-pressed="false" title="快捷键 H · 隐藏或显示全部界面">隐身</button>
    <button id="sb-exit-btn" type="button" class="sb-act sb-exit" title="退出沙盒，返回深空观测展示页">退出</button>
   </div>
  </div>
  <p id="sb-hint" class="sb-hint" aria-live="polite"></p>
 `;
 const tilt = dock.querySelector('#sb-foil-tilt');
 tilt.oninput = () => { dock.querySelector('#sb-foil-tilt-out').textContent = tilt.value + '°'; };
 dock.querySelectorAll('.sb-cat-tab').forEach(tab => {
  tab.onclick = () => {
   const cat = tab.dataset.spawncat;
   dock.querySelectorAll('.sb-cat-tab').forEach(t => t.setAttribute('aria-selected', String(t === tab)));
   dock.querySelectorAll('.sb-spawn-chip').forEach(chip => {
    if (cat === 'featured') chip.hidden = chip.dataset.featured !== '1';
    else chip.hidden = cat !== 'all' && chip.dataset.cat !== cat;
   });
  };
 });
 // Close the pop-up options menu when clicking outside
 document.addEventListener('pointerdown', ev => {
  const menu = dock.querySelector('#sb-more-menu');
  if (menu?.open && !menu.contains(ev.target)) menu.open = false;
 });
 document.body.append(dock);
 return dock;
}
