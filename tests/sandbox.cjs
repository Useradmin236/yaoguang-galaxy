// Verification and visual capture for Cosmic Sandbox 2.0 (Phase 1):
// Free 3D camera (pan/follow/quick views), slingshot spawning of dynamic worlds/stars/pulsars/BHs/probes,
// live body inspector & mass-induced self-collapse, Star x Star supernovae + newborn remnants,
// Star x BH real stellar TDE (no bounce wall), BH x BH gravitational-wave ringdown merger,
// NS x NS kilonova, Roche planetary TDE, molten merger, hypervelocity shatter, and clean Observatory exit.
const chromium = require('./browser.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const BASE = (process.env.PREVIEW_URL || 'http://127.0.0.1:43178').replace(/\/$/, '');
const OUT = path.resolve(process.env.SANDBOX_OUT || path.join(__dirname, '../artifacts/sandbox'));
fs.mkdirSync(OUT, { recursive: true });

async function waitForReady(page) {
 await page.waitForFunction(() => window.observatory && window.observatory.ready === true && window.observatory.sandbox, null, { timeout: 25000 });
 await page.waitForFunction(() => document.getElementById('loading').classList.contains('done'), null, { timeout: 15000 });
}

// Disclosures are part of the user flow. Only read DOM state here; open every
// ancestor through its visible summary/tab/button, never by mutating hidden/open.
async function ensureVisible(page, selector) {
 const target = page.locator(selector);
 await target.waitFor({ state: 'attached' });
 const { steps, inspector } = await target.evaluate(element => {
  const route = [];
  const toggles = {
   'sb-spawn-bar': '[data-tool="spawn"]',
   'sb-vec-box': '#sb-vec-toggle',
   'sb-radar-panel': '#sb-radar-toggle',
   'sb-log-panel': '#sb-log-toggle'
  };
  for (let node = element; node; node = node.parentElement) {
   if (node.matches('details')) {
    const summary = node.querySelector(':scope > summary');
    if (summary && !summary.contains(element)) {
     route.unshift({ kind: 'details', selector: '#' + node.id, opener: '#' + summary.id });
    }
   } else if (node.matches('[data-insp-page], #sb-scenario-bar, #sb-laws-bar')) {
    route.unshift({ kind: 'panel', selector: '#' + node.id, opener: '#' + node.getAttribute('aria-labelledby') });
   } else if (toggles[node.id]) {
    route.unshift({ kind: 'panel', selector: '#' + node.id, opener: toggles[node.id] });
   } else if (node.id.startsWith('sb-pair-opts-')) {
    route.unshift({ kind: 'panel', selector: '#' + node.id, opener: '[data-pairmode="' + node.id.slice('sb-pair-opts-'.length) + '"]' });
   }
  }
  return { steps: route, inspector: !!element.closest('#sb-inspector') };
 });
 // On narrow screens, dock/camera drawers can cover the inspector. Dismiss
 // those surfaces as a user would before switching its tabs or editing fields.
 if (inspector) {
  const menus = await page.locator('#sandbox-dock .sb-dock-menu[open], #sb-camera-menu[open]').evaluateAll(elements => elements.map(element => '#' + element.id));
  for (const menu of menus) await closeDisclosure(page, menu);
 }
 for (const step of steps) {
  const panel = page.locator(step.selector);
  const open = step.kind === 'details' ? await panel.evaluate(element => element.open) : await panel.isVisible();
  if (!open) await clickUI(page, step.opener);
  if (step.kind === 'details') {
   assert.equal(await panel.evaluate(element => element.open), true, `${step.opener} must expand ${step.selector}`);
  } else {
   await panel.waitFor({ state: 'visible' });
  }
 }
 await target.waitFor({ state: 'visible' });
 return target;
}

async function clickUI(page, selector) {
 await (await ensureVisible(page, selector)).click();
}

async function typeNum(page, selector, value) {
 await clickUI(page, selector);
 await (await ensureVisible(page, selector)).fill(String(value));
 await (await ensureVisible(page, selector)).press('Enter');
}

async function closeDisclosure(page, selector) {
 const menu = page.locator(selector);
 if (await menu.evaluate(element => element.open)) {
  const summaryId = await menu.evaluate(element => element.querySelector(':scope > summary').id);
  await clickUI(page, '#' + summaryId);
 }
 assert.equal(await menu.evaluate(element => element.open), false, `${selector} must close through its summary`);
}

async function setUISpeed(page, value) {
 if ([0, 0.1, 1, 10, 100].includes(value)) await clickUI(page, `[data-speed="${value}"]`);
 else await typeNum(page, '#sb-speed-num', value);
 assert.equal(await page.evaluate(() => window.observatory.sandbox.timeScale), value, 'visible time controls must apply the requested speed');
 await closeDisclosure(page, '#sb-time-menu');
}

async function measureLayout(page) {
 return page.evaluate(() => {
  const vw = window.innerWidth, vh = window.innerHeight;
  const rect = element => {
   const r = element.getBoundingClientRect();
   return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
  };
  const panels = [...document.querySelectorAll('#sandbox-dock .sb-bar, #sb-cam-bar, #sb-inspector, #sandbox-banner.show, .sb-drawer, #sb-camera-panel')]
   .filter(element => element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }))
   .map(element => ({ id: element.id || element.className, ...rect(element) }));
  const clipped = panels.map(r => ({ left: Math.max(0, r.left), right: Math.min(vw, r.right), top: Math.max(0, r.top), bottom: Math.min(vh, r.bottom) }))
   .filter(r => r.right > r.left && r.bottom > r.top);
  // Union of visible panel rectangles: overlapping surfaces count only once.
  const xs = [...new Set(clipped.flatMap(r => [r.left, r.right]))].sort((a, b) => a - b);
  let coveredArea = 0;
  for (let i = 1; i < xs.length; i++) {
   const spans = clipped.filter(r => r.left < xs[i] && r.right > xs[i - 1]).map(r => [r.top, r.bottom]).sort((a, b) => a[0] - b[0]);
   let coveredHeight = 0, end = 0;
   for (const [top, bottom] of spans) {
    coveredHeight += Math.max(0, bottom - Math.max(top, end));
    end = Math.max(end, bottom);
   }
   coveredArea += (xs[i] - xs[i - 1]) * coveredHeight;
  }
  const dock = rect(document.getElementById('sandbox-dock'));
  const camera = rect(document.getElementById('sb-cam-bar'));
  return {
   vw, vh, overflowX: document.documentElement.scrollWidth - vw,
   dockLeft: dock.left, dockRight: dock.right, dockTop: dock.top, dockBottom: dock.bottom,
   camRight: camera.right, canvas: rect(document.getElementById('universe')),
   clearSceneRatio: 1 - coveredArea / (vw * vh), panels
  };
 });
}

function assertViewportLayout(layout, label) {
 assert.ok(layout.overflowX <= 1, `${label} sandbox must not overflow horizontally (${layout.overflowX})`);
 assert.ok(layout.dockLeft >= 0 && layout.dockRight <= layout.vw + 1, `${label} dock must stay inside viewport`);
 assert.ok(layout.dockTop >= 0 && layout.dockBottom <= layout.vh + 1, `${label} dock must stay vertically inside viewport`);
 assert.ok(layout.canvas.left <= 1 && layout.canvas.top <= 1 && layout.canvas.right >= layout.vw - 1 && layout.canvas.bottom >= layout.vh - 1, `${label} universe canvas must cover the viewport`);
 for (const panel of layout.panels) {
  assert.ok(panel.left >= -1 && panel.right <= layout.vw + 1 && panel.top >= -1 && panel.bottom <= layout.vh + 1, `${label} ${panel.id} must fit inside the viewport`);
 }
}

async function checkDefaultLayout(page, label) {
 assert.equal(await page.locator('#sandbox-dock details[open], #sb-camera-menu[open]').count(), 0, `${label} menus must start collapsed`);
 const folded = ['#sb-overlay-btn', '[data-tool="grab"]', '#sb-exit-btn', '#sb-scenario-btn', '#sb-laws-btn', '#sb-speed-num', '#sb-spawn-bar', '#sb-inspector', '#sb-insp-radius-num', '#sb-insp-spin-num', '#sb-insp-temp-num', '#sb-vec-toggle', '#sb-insp-nobreakup', '#sb-insp-pin', '#sb-pair-target', '#sb-pair-exec', '[data-cam="top"]', '#sb-radar-toggle', '#sb-log-toggle'];
 for (const selector of folded) {
  assert.equal(await page.locator(selector).count(), 1, `${label} must retain legacy control ${selector}`);
  assert.equal(await page.locator(selector).isVisible(), false, `${label} ${selector} must be folded by default`);
 }
 for (const selector of ['#sb-observe-btn', '[data-tool="spawn"]', '#sb-director-btn', '#sb-time-btn', '#sb-camera-btn']) {
  assert.equal(await page.locator(selector).isVisible(), true, `${label} ${selector} entry must be visible`);
 }
 const layout = await measureLayout(page);
 assertViewportLayout(layout, label);
 assert.ok(layout.clearSceneRatio >= 0.85, `${label} default UI must leave at least 85% of the scene clear (got ${(layout.clearSceneRatio * 100).toFixed(1)}%)`);
 return layout;
}

async function runChecks() {
 // Exact body positions, velocities and physics commands remain API fixtures;
 // all UI interactions (including speed and disclosures) use visible controls.
 const report = { base: BASE, checks: [], errors: [], warnings: [], screenshots: [], metrics: {} };
 const mark = name => { report.checks.push(name); console.log('PASS ' + name); };

 const browser = await chromium.launch({
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
 });
 try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, reducedMotion: 'no-preference' });
  const page = await context.newPage();
  const outbound = [];
  await page.route('**/*', route => {
   if (!route.request().url().startsWith(BASE) && !route.request().url().startsWith('data:')) {
    outbound.push(route.request().url());
    return route.abort();
   }
   return route.continue();
  });
  page.on('pageerror', e => report.errors.push('pageerror: ' + e.message));
  page.on('console', m => {
   if (m.type() === 'error') report.errors.push('console.error: ' + m.text());
   if (m.type() === 'warning' && /THREE\.|WebGL|shader|GL_INVALID/i.test(m.text())) report.warnings.push(m.text());
  });

  // 1. Default load: Sandbox inactive, OrbitControls pan locked
  await page.goto(`${BASE}/?intro=0&post=1`, { waitUntil: 'domcontentloaded' });
  await waitForReady(page);
  const initial = await page.evaluate(() => ({
   active: window.observatory.sandbox.active,
   dockHidden: document.getElementById('sandbox-dock').hidden,
   camBarHidden: document.getElementById('sb-cam-bar').hidden,
   enablePan: window.observatory.sandbox.stats().enablePan
  }));
  assert.equal(initial.active, false, 'sandbox must be inactive by default');
  assert.equal(initial.dockHidden, true, 'sandbox dock must be hidden by default');
  assert.equal(initial.camBarHidden, true, 'sandbox cam bar must be hidden by default');
  assert.equal(initial.enablePan, false, 'default observatory pan must remain false');
  mark('default-observatory-untouched');

  // 2. Open Lab panel and verify featured #enter-sandbox button
  await clickUI(page, '#play-toggle');
  await page.waitForSelector('#enter-sandbox', { state: 'visible' });
  await page.screenshot({ path: path.join(OUT, '01-lab-sandbox-entry.png') });
  report.screenshots.push('01-lab-sandbox-entry.png');
  mark('lab-sandbox-entry-visible');

  // 3. Enter Sandbox -> verify free 3D camera unlocked, overlays & live N-body Verlet
  await clickUI(page, '#enter-sandbox');
  await page.waitForFunction(() => window.observatory.sandbox.active === true, null, { timeout: 5000 });
  await page.waitForSelector('#sandbox-dock', { state: 'visible' });
  await page.waitForSelector('#sb-cam-bar', { state: 'visible' });

  report.metrics.desktopDefaultLayout = await checkDefaultLayout(page, 'desktop');
  mark('desktop-default-collapsed-ui-and-85-percent-scene');
  await clickUI(page, '#sb-overlay-btn');
  await page.waitForTimeout(1600);
  const nbodyStats = await page.evaluate(() => window.observatory.sandbox.stats());
  report.metrics.nbody = nbodyStats;
  assert.equal(nbodyStats.enablePan, true, 'sandbox must unlock free 3D camera pan');
  assert.ok(nbodyStats.starDisp > 0.25, `Alkaid must move via real binary gravity (got ${nbodyStats.starDisp})`);
  assert.ok(nbodyStats.bhDisp > 0.15, `Guixu must move via mutual N-body gravity (got ${nbodyStats.bhDisp})`);
  assert.equal(nbodyStats.alivePlanets, 6, 'all 6 planets must remain alive without spontaneous collisions');
  assert.equal(nbodyStats.impacts, 0, 'calm wide startup must have zero spontaneous impacts');
  assert.equal(nbodyStats.disrupted, 0, 'calm wide startup must have zero spontaneous disruptions');

  // Verify true 100x fast-forward advances simTime smoothly without tunneling/exploding
  const tBefore = nbodyStats.simTime;
  await setUISpeed(page, 100);
  await page.waitForTimeout(700);
  const fastStats = await page.evaluate(() => window.observatory.sandbox.stats());
  await setUISpeed(page, 1);
  report.metrics.fast100x = { tBefore, tAfter: fastStats.simTime, alivePlanets: fastStats.alivePlanets, impacts: fastStats.impacts };
  assert.ok(fastStats.simTime - tBefore > 6, `100x speed must advance simTime rapidly (delta=${(fastStats.simTime - tBefore).toFixed(2)})`);
  assert.equal(fastStats.alivePlanets, 6, 'wide calm system must stay intact even during 100x burst');

  await ensureVisible(page, '#sb-observe-panel');
  await page.screenshot({ path: path.join(OUT, '02-sandbox-active-overlays.png') });
  report.screenshots.push('02-sandbox-active-overlays.png');
  mark('nbody-verlet-calm-wide-startup-and-100x-speed');

  // 4. Black Hole Roche Planetary Tidal Disruption (TDE)
  // The preceding 100x burst changes orbital phases; give TDE its own fixture.
  await clickUI(page, '#sb-reset-btn');
  await page.waitForFunction(() => window.observatory.sandbox.stats().alivePlanets === 6);
  await setUISpeed(page, 1.5);
  const tdeSetup=await page.evaluate(() => {
   const sb = window.observatory.sandbox;
   sb.setOverlays(true);
   sb.setBhMass(22);
   sb.flingBody('guixu', [-24, 1.5, 10], [0.8, 0, -1.2]);
   return sb.flingBody('jixi', [-4, 1.5, 22], [-15.5, 0, -9.0]);
  });
  assert.equal(tdeSetup,true,'TDE victim must still be alive when launched');
  try{await page.waitForFunction(() => window.observatory.sandbox.stats().disrupted >= 1, null, { timeout: 12000 });}
  catch(error){const s=await page.evaluate(()=>window.observatory.sandbox.stats());console.error('TDE failure state: '+JSON.stringify({simTime:s.simTime,allowBreakup:s.allowBreakup,entities:s.entities}));throw error;}
  await page.waitForTimeout(700);
  const tdeStats = await page.evaluate(() => window.observatory.sandbox.stats());
  report.metrics.tde = tdeStats;
  assert.ok(tdeStats.disrupted >= 1, 'TDE must disrupt planet entering Roche limit');
  assert.ok(tdeStats.activeDebris >= 250, `TDE must spawn rich gravity debris stream (got ${tdeStats.activeDebris})`);
  await page.screenshot({ path: path.join(OUT, '03-tde-tidal-disruption.png') });
  report.screenshots.push('03-tde-tidal-disruption.png');
  mark('roche-tidal-disruption-tde');

  // 5. Planetary Giant Impact (Molten Merger)
  await clickUI(page, '#sb-reset-btn');
  await page.waitForFunction(() => window.observatory.sandbox.stats().alivePlanets === 6, null, { timeout: 5000 });
  await setUISpeed(page, 1.2);
  await page.evaluate(() => {
   const sb = window.observatory.sandbox;
   sb.setOverlays(false);
   sb.setBhMass(12.4);
   sb.flingBody('lingxi', [18, 0, 14], [4.0, 0, -1.5]);
   sb.flingBody('xunqi', [31, 0, 11], [-4.8, 0, 1.2]);
  });
  await page.waitForFunction(() => window.observatory.sandbox.stats().mergers >= 1, null, { timeout: 12000 });
  await page.waitForTimeout(420);
  const mergerStats = await page.evaluate(() => window.observatory.sandbox.stats());
  report.metrics.merger = mergerStats;
  const survivor = mergerStats.planets.find(p => p.mergedCount >= 1);
  assert.ok(survivor && survivor.lavaHeat > 0.25, 'merger must produce glowing molten survivor planet');
  await page.screenshot({ path: path.join(OUT, '04-giant-impact-merger.png') });
  report.screenshots.push('04-giant-impact-merger.png');
  mark('planetary-giant-impact-merger');

  // 6. Planetary Hypervelocity Shatter
  await clickUI(page, '#sb-reset-btn');
  await page.waitForFunction(() => window.observatory.sandbox.stats().alivePlanets === 6, null, { timeout: 5000 });
  await setUISpeed(page, 1.4);
  await page.evaluate(() => {
   const sb = window.observatory.sandbox;
   sb.setOverlays(false);
   sb.flingBody('mingai', [8, 0, 26], [19.5, 0, 0]);
   sb.flingBody('suxian', [32, 0, 26], [-19.5, 0, 0]);
  });
  await page.waitForFunction(() => window.observatory.sandbox.stats().shatters >= 1, null, { timeout: 12000 });
  await page.waitForTimeout(420);
  const shatterStats = await page.evaluate(() => window.observatory.sandbox.stats());
  report.metrics.shatter = shatterStats;
  assert.ok(shatterStats.shatters >= 1 && shatterStats.alivePlanets === 4, 'hypervelocity collision must shatter both planets');
  await page.screenshot({ path: path.join(OUT, '05-hypervelocity-shatter.png') });
  report.screenshots.push('05-hypervelocity-shatter.png');
  mark('planetary-hypervelocity-shatter');

  // 7. NEW Phase 1: Star x Star Collision -> Hypernova Supernova Explosion + Newborn Remnant!
  await clickUI(page, '#sb-reset-btn');
  await page.waitForFunction(() => window.observatory.sandbox.stats().aliveStars === 1, null, { timeout: 5000 });
  await clickUI(page, '[data-tool="spawn"]');
  await page.waitForSelector('#sb-spawn-bar', { state: 'visible' });
  await setUISpeed(page, 1.4);
  await page.evaluate(() => {
   const sb = window.observatory.sandbox;
   sb.flingBody('yaoguang', [-12, 0, 0], [10, 0, 0]);
   sb.spawnBody('star-red', [14, 0, 0], [-12, 0, 0]);
  });
  await page.waitForFunction(() => window.observatory.sandbox.stats().supernovae >= 1, null, { timeout: 12000 });
  await page.waitForTimeout(550);
  const snStats = await page.evaluate(() => window.observatory.sandbox.stats());
  report.metrics.supernova = snStats;
  assert.ok(snStats.supernovae >= 1, 'Star x Star collision must trigger a real Supernova explosion');
  assert.equal(snStats.starAlive, false, 'Alkaid must be consumed by the supernova');
  assert.ok(snStats.activeDebris >= 550, `Supernova must unleash massive plasma ejecta (got ${snStats.activeDebris})`);
  assert.ok(snStats.aliveNeutronStars >= 1 || snStats.aliveBlackHoles >= 2, 'Supernova must birth a newborn pulsar or black hole remnant');
  await page.screenshot({ path: path.join(OUT, '07-star-supernova-remnant.png') });
  report.screenshots.push('07-star-supernova-remnant.png');
  mark('star-star-supernova-and-remnant');

  // 8. NEW Phase 1: Star x BH Real Stellar TDE (no bounce wall!) + BH x BH Gravitational-Wave Merger!
  await clickUI(page, '#sb-reset-btn');
  await page.waitForFunction(() => window.observatory.sandbox.stats().starAlive === true, null, { timeout: 5000 });
  await setUISpeed(page, 1.5);
  await page.evaluate(() => {
   const sb = window.observatory.sandbox;
   sb.setTool('orbit');
   sb.setBhMass(14);
   // Fling Alkaid straight into Guixu (proving bounce bumper is gone!)
   sb.flingBody('guixu', [-14, 0, 4], [4, 0, 0]);
   sb.flingBody('yaoguang', [10, 0, 4], [-10, 0, 0]);
  });
  await page.waitForFunction(() => window.observatory.sandbox.stats().stellarTdes >= 1, null, { timeout: 12000 });
  const stTdeStats = await page.evaluate(() => window.observatory.sandbox.stats());
  assert.equal(stTdeStats.starAlive, false, 'Star must be torn apart by Black Hole instead of bouncing');
  assert.ok(stTdeStats.bhMass > 16, `Guixu must absorb star mass and grow (got ${stTdeStats.bhMass})`);

  // Now spawn a 2nd Kerr black hole colliding with Guixu -> BH x BH Gravitational-Wave Merger!
  await page.evaluate(() => {
   const sb = window.observatory.sandbox;
   const gx = sb.stats().entities.find(e => e.id === 'guixu');
   sb.setOverlays(true);
   sb.spawnBody('bh', [gx.pos[0] + 18, gx.pos[1], gx.pos[2]], [-12, 0, 0], { mass: 12.0 });
  });
  await page.waitForFunction(() => window.observatory.sandbox.stats().bhMergers >= 1, null, { timeout: 12000 });
  await page.waitForTimeout(480);
  const bhmStats = await page.evaluate(() => window.observatory.sandbox.stats());
  report.metrics.bhMerger = bhmStats;
  assert.ok(bhmStats.bhMergers >= 1, 'BH x BH collision must merge with gravitational-wave ringdown');
  assert.ok(bhmStats.bhMass > 24, `Merged Guixu mass must reflect both BHs minus 5% GW energy (got ${bhmStats.bhMass})`);
  await page.screenshot({ path: path.join(OUT, '08-stellar-tde-bh-merger.png') });
  report.screenshots.push('08-stellar-tde-bh-merger.png');
  mark('stellar-tde-and-bh-bh-gw-merger');

  // 9. NEW Phase 1: NS x NS Kilonova + Inspector Live Mass Collapse + Follow-Cam & Spawn UI Capture
  await clickUI(page, '#sb-reset-btn');
  await page.waitForFunction(() => window.observatory.sandbox.stats().alivePlanets === 6, null, { timeout: 5000 });
  await setUISpeed(page, 1.4);
  await page.evaluate(() => {
   const sb = window.observatory.sandbox;
   sb.setOverlays(false);
   sb.setTool('spawn');
   sb.setSpawnType('probe');
   // Crank Jixi mass past 1.8 M☉ -> Planet ignites into a Star!
   sb.setEntityMass('jixi', 2.0);
   // Spawn a ringed gas giant, a slingshot probe, and two colliding pulsars for Kilonova!
   sb.spawnBody('gas', [36, 0, -24], null);
   const probe = sb.spawnBody('probe', [-26, 0, -22], [11, 0, 6]);
   sb.selectEntity(probe.id);
   sb.followBody(probe.id);
   sb.spawnBody('neutron', [16, 10, 44], [9, 0, 0]);
   sb.spawnBody('neutron', [32, 10, 44], [-9, 0, 0]);
  });
  await page.waitForFunction(() => window.observatory.sandbox.stats().kilonovae >= 1, null, { timeout: 12000 });
  await page.waitForTimeout(420);
  const kStats = await page.evaluate(() => ({
   stats: window.observatory.sandbox.stats(),
   inspHidden: document.getElementById('sb-inspector').hidden,
   followVisible: !document.getElementById('sb-follow-chip').hidden
  }));
  report.metrics.kilonovaAndInspector = kStats;
  assert.ok(kStats.stats.collapses >= 1, 'cranking planet mass >= 1.8 M☉ must ignite it into a star');
  assert.ok(kStats.stats.kilonovae >= 1, 'NS x NS collision must trigger a Kilonova');
  assert.equal(kStats.inspHidden, false, 'selecting a body must display #sb-inspector');
  assert.equal(kStats.followVisible, true, 'following a body must display #sb-follow-chip');
  await page.screenshot({ path: path.join(OUT, '09-spawn-inspector-kilonova.png') });
  report.screenshots.push('09-spawn-inspector-kilonova.png');
  mark('kilonova-self-collapse-inspector-and-follow');

  // 10. NEW Phase 2: Three-Body Chaos Scenario + Real-Time Climate Era Labels + Scenario Drawer UI
  await clickUI(page, '#sb-scenario-btn');
  await page.waitForSelector('#sb-scenario-bar', { state: 'visible' });
  await clickUI(page, '[data-scenario="threebody"]');
  await page.waitForFunction(() => window.observatory.sandbox.stats().threeBodyActive === true && window.observatory.sandbox.unlockedEggs.includes('three-body'), null, { timeout: 8000 });
  await page.waitForTimeout(700);
  // Open drawer cleanly for capture so we visually verify Scenario/Phenomena drawer + 3 stars + era labels
  await clickUI(page, '#sb-scenario-btn');
  await page.waitForSelector('#sb-scenario-bar', { state: 'visible' });
  const tbStats = await page.evaluate(() => ({
   stats: window.observatory.sandbox.stats(),
   eraLabels: [...document.querySelectorAll('#labels .planet-label small')].map(el => el.textContent)
  }));
  report.metrics.threeBody = tbStats;
  assert.equal(tbStats.stats.aliveStars, 3, 'Three-Body scenario must have 3 alive stars');
  assert.ok(tbStats.stats.unlockedEggs.includes('three-body'), 'Three-Body Easter egg must unlock');
  assert.ok(tbStats.eraLabels.some(t => /纪元|三日/.test(t)), `Planet labels must display live Three-Body climate eras (got ${tbStats.eraLabels.join(', ')})`);
  await page.screenshot({ path: path.join(OUT, '10-threebody-chaos-drawer.png') });
  report.screenshots.push('10-threebody-chaos-drawer.png');
  mark('phase2-threebody-scenario-and-era-egg');

  // 11. NEW Phase 2: Gravitational Slingshot Range -> Auto +Δv Boost & Slingshot Easter Egg
  await clickUI(page, '[data-scenario="slingshot"]');
  await setUISpeed(page, 1.6);
  // Drive the actual integrator until the encounter, independently of GPU frame pacing.
  await page.evaluate(() => {
   const sb = window.observatory.sandbox;
   for (let t = 0; t < 8 && sb.stats().slingshots < 1; t += .04) sb.update({ dt: .04 });
  });
  await page.waitForFunction(() => window.observatory.sandbox.stats().slingshots >= 1 && window.observatory.sandbox.unlockedEggs.includes('slingshot-master'), null, { timeout: 14000 });
  await page.waitForTimeout(350);
  const ssStats = await page.evaluate(() => window.observatory.sandbox.stats());
  report.metrics.slingshot = ssStats;
  assert.ok(ssStats.slingshots >= 1, 'Slingshot range must achieve real gravity-assist boost');
  assert.ok(ssStats.unlockedEggs.includes('slingshot-master'), 'Slingshot Easter egg must unlock');
  await page.screenshot({ path: path.join(OUT, '11-slingshot-range-boost.png') });
  report.screenshots.push('11-slingshot-range-boost.png');
  mark('phase2-slingshot-range-and-egg');

  // 12. NEW Phase 2: Anti-Gravity Fireworks + Comet Storm + Big Bang Rebirth -> All 5/5 Easter Eggs!
  await clickUI(page, '[data-phenom="anti-gravity"]');
  await clickUI(page, '[data-phenom="comet-storm"]');
  await page.waitForTimeout(550);
  const agStats = await page.evaluate(() => window.observatory.sandbox.stats());
  assert.equal(agStats.antiGravityActive, true, 'anti-gravity phenomenon must invert gravity');
  assert.ok(agStats.unlockedEggs.includes('anti-gravity'), 'anti-gravity Easter egg must unlock');

  await clickUI(page, '[data-phenom="big-bang"]');
  await page.waitForFunction(() => window.observatory.sandbox.stats().activeDebris >= 800, null, { timeout: 8000 });
  const bbStats = await page.evaluate(() => window.observatory.sandbox.stats());
  report.metrics.bigBang = bbStats;
  assert.ok(bbStats.bigBangs >= 1, 'Big Bang rebirth must execute');
  assert.ok(bbStats.eggCount >= 5 && bbStats.unlockedEggs.includes('big-bang'), `all 5 Phase 2 sandbox Easter eggs should be unlocked (got ${bbStats.unlockedEggs.join(', ')})`);
  assert.ok(bbStats.activeDebris >= 800, `Big Bang must unleash cosmic dawn debris (got ${bbStats.activeDebris})`);
  assert.ok(bbStats.totalBodies >= 10, `Big Bang must birth newborn central star + proto-planetary disk (got ${bbStats.totalBodies})`);
  await page.screenshot({ path: path.join(OUT, '12-big-bang-rebirth.png') });
  report.screenshots.push('12-big-bang-rebirth.png');
  mark('phase2-antigravity-comet-storm-bigbang-all-5-eggs');

  // 13. NEW Phase 3A: Global Physics Laws Drawer, Stationary 0 km/s Spawn, Planet-Planet Moon Capture, Pin Anchor & Snapshot!
  await clickUI(page, '#sb-reset-btn');
  await page.waitForFunction(() => window.observatory.sandbox.stats().alivePlanets === 6, null, { timeout: 5000 });
  await setUISpeed(page, 0);
  await clickUI(page, '#sb-laws-btn');
  await page.waitForSelector('#sb-laws-bar', { state: 'visible' });
  const phase3aSetup = await page.evaluate(() => {
   const sb = window.observatory.sandbox;
   sb.setPlanetGravityBoost(8.0);
   // 1) Stationary spawn check
   const stillBody = sb.spawnBody('rocky', [58, 0, -34], null, { stationary: true, name: '静止测试星' });
   const stillSpd = stillBody.vel.length();
   // 2) Moon capture around gas giant Suxian using upgraded dominantAttractorNear!
   const sux = sb.stats().entities.find(e => e.id === 'suxian');
   sb.setEntityPinned('suxian', true);
   const moon = sb.spawnBody('moon-ice', [sux.pos[0] + 10.5, 0, sux.pos[2]], null, { name: '苏仙冰月' });
   const moonInitDist = Math.hypot(moon.pos.x - sux.pos[0], moon.pos.z - sux.pos[2]);
   sb.saveSnapshot();
   return { stillId: stillBody.id, stillSpd, moonId: moon.id, moonInitDist, suxInitPos: sux.pos, hasSnap: sb.stats().hasSnapshot };
  });
  assert.ok(phase3aSetup.stillSpd < 0.01, `stationary spawn must have 0 speed (got ${phase3aSetup.stillSpd})`);
  assert.equal(phase3aSetup.hasSnap, true, 'snapshot must be saved');

  await setUISpeed(page, 1.8);
  await page.waitForTimeout(1100);
  const phase3aMid = await page.evaluate(({ moonId, suxInitPos }) => {
   const sb = window.observatory.sandbox;
   const ents = sb.stats().entities;
   const sux = ents.find(e => e.id === 'suxian');
   const moon = ents.find(e => e.id === moonId);
   const suxMove = sux ? Math.hypot(sux.pos[0] - suxInitPos[0], sux.pos[2] - suxInitPos[2]) : 999;
   const moonDist = (sux && moon) ? Math.hypot(moon.pos[0] - sux.pos[0], moon.pos[2] - sux.pos[2]) : 999;
   return { suxMove, moonDist, moonAlive: !!moon };
  }, { moonId: phase3aSetup.moonId, suxInitPos: phase3aSetup.suxInitPos });
  report.metrics.phase3aLaws = { phase3aSetup, phase3aMid };
  assert.ok(phase3aMid.suxMove < 0.05, `pinned spatial anchor must not move (moved ${phase3aMid.suxMove})`);
  assert.ok(phase3aMid.moonAlive && phase3aMid.moonDist < 22, `ice moon must stay bound orbiting Suxian (dist=${phase3aMid.moonDist.toFixed(1)})`);
  await ensureVisible(page, '#sb-laws-bar');
  await page.screenshot({ path: path.join(OUT, '13-phase3a-laws-moon-capture.png') });
  report.screenshots.push('13-phase3a-laws-moon-capture.png');

  // Verify Snapshot Restore recovers deleted planets & saved laws cleanly
  const snapRestore = await page.evaluate(() => {
   const sb = window.observatory.sandbox;
   sb.deleteEntity('jixi');
   const afterDel = sb.stats().alivePlanets;
   sb.restoreSnapshot();
   const afterRest = sb.stats().alivePlanets;
   return { afterDel, afterRest };
  });
  assert.equal(snapRestore.afterDel, 5, 'deleteEntity should reduce alive planets to 5');
  assert.equal(snapRestore.afterRest, 6, 'restoreSnapshot must recover all 6 planets');
  mark('phase3a-laws-stationary-moon-capture-pin-snapshot');

  // 14. NEW Phase 3A: Critical Spin Breakup vs Breakup-Lock + Upgraded Inspector + White Dwarf Type Ia + Elastic Bounce!
  await closeDisclosure(page, '#sb-director-menu');
  await page.evaluate(() => {
   const sb = window.observatory.sandbox;
   sb.reset();
   sb.selectEntity('lingxi');
  });
  await setUISpeed(page, 0);
  await clickUI(page, '#sb-insp-follow');
  assert.equal(await page.locator('#sb-insp-fine').isVisible(), false, 'fine inspector controls must start folded');
  assert.equal(await page.locator('#sb-pair-box').isVisible(), false, 'pair controls must start folded');
  await clickUI(page, '#sb-insp-nobreakup');
  await typeNum(page, '#sb-insp-spin-num', 175);
  await typeNum(page, '#sb-insp-temp-num', 2800);
  assert.equal(await page.evaluate(() => window.observatory.sandbox.stats().planets.find(p => p.id === 'lingxi')?.temperature), 2800, 'paused inspector temperature input must apply exactly 2800 K');
  await setUISpeed(page, 1.5);
  await page.waitForTimeout(900);
  const spinProtected = await page.evaluate(() => {
   const st = window.observatory.sandbox.stats();
   const lx = st.planets.find(p => p.id === 'lingxi');
   return {
    alive: lx?.alive,
    spinRatio: lx?.spinRatio,
    temp: lx?.temperature,
    noBreakup: lx?.noBreakup,
    inspHidden: document.getElementById('sb-inspector').hidden
   };
  });
  assert.equal(spinProtected.alive, true, 'breakup-locked body must survive supercritical spin without disintegrating');
  assert.ok(spinProtected.spinRatio >= 1.4, `spinRatio must exceed critical 1.0 (got ${spinProtected.spinRatio})`);
  assert.equal(spinProtected.inspHidden, false, 'upgraded inspector must be visible');
  assert.equal(spinProtected.noBreakup, true, 'fine inspector lock must apply to the selected body');
  assert.ok(spinProtected.temp > 2500 && spinProtected.temp <= 2800, 'set temperature must remain hot while resuming thermal evolution');
  assert.equal(await page.locator('#sb-insp-fine-tab').getAttribute('aria-selected'), 'true', 'fine inspector tab must be selected');
  assert.equal(await page.locator('#sb-insp-common').isVisible(), false, 'common inspector page must fold when fine is selected');
  await page.screenshot({ path: path.join(OUT, '14-phase3a-inspector-spin-lock.png') });
  report.screenshots.push('14-phase3a-inspector-spin-lock.png');

  // Unlock breakup -> supercritical spin must tear the body apart!
  await clickUI(page, '#sb-insp-nobreakup');
  await setUISpeed(page, 2.0);
  await page.waitForFunction(() => window.observatory.sandbox.stats().spinBreakups >= 1, null, { timeout: 8000 });

  // White Dwarf Chandrasekhar >= 1.44 M☉ -> Type Ia Supernova + Elastic Billiard Mode Bounce!
  const wdAndElastic = await page.evaluate(() => {
   const sb = window.observatory.sandbox;
   const wd = sb.spawnBody('white-dwarf', [30, 0, -20], [0, 0, 0], { name: '钱德拉白矮星' });
   sb.setEntityMass(wd.id, 1.5);
   sb.setCollisionMode('elastic');
   const rA = sb.spawnBody('rocky', [10, 0, 40], [10, 0, 0], { name: '台球甲' });
   const rB = sb.spawnBody('rocky', [20, 0, 40], [-10, 0, 0], { name: '台球乙' });
   return { typeIa: sb.stats().typeIaSupernovae, idA: rA.id, idB: rB.id };
  });
  await page.waitForFunction(() => window.observatory.sandbox.stats().elasticBounces >= 1, null, { timeout: 8000 });
  const elasticAfter = await page.evaluate(({ idA, idB }) => {
   const st = window.observatory.sandbox.stats();
   return {
    bounces: st.elasticBounces,
    spinBreakups: st.spinBreakups,
    typeIa: st.typeIaSupernovae,
    bothAlive: st.entities.some(e => e.id === idA) && st.entities.some(e => e.id === idB)
   };
  }, { idA: wdAndElastic.idA, idB: wdAndElastic.idB });
  report.metrics.phase3aSpinAndIa = { spinProtected, elasticAfter };
  assert.ok(elasticAfter.spinBreakups >= 1, 'unlocking breakup must trigger centrifugal spin disintegration');
  assert.ok(elasticAfter.typeIa >= 1, 'white dwarf >= 1.44 M☉ must trigger Type Ia supernova');
  assert.ok(elasticAfter.bounces >= 1 && elasticAfter.bothAlive, 'elastic mode must bounce planets intact');
  mark('phase3a-spin-breakup-lock-typeIa-elastic');

  // 15. NEW Phase 3B: Oblique Grazing Hit-and-Run Mass Stripping -> Persistent 3D Debris Ring + Newborn Impact Moonlet + Event Log!
  await clickUI(page, '#sb-reset-btn');
  await page.waitForFunction(() => window.observatory.sandbox.stats().alivePlanets === 6, null, { timeout: 5000 });
  await setUISpeed(page, 1.5);
  const grazingInit = await page.evaluate(() => {
   const sb = window.observatory.sandbox;
   sb.setCollisionMode('realistic');
   sb.setAllowBreakup(true);
   // Oblique offset in Z (3.4 units vs sumR=4.8) above ecliptic (y=12) -> clean Hit-and-Run Stripping!
   const gA = sb.spawnBody('rocky', [14, 12, -48], [5.8, 0, 0], { mass: 0.22, radius: 2.55, name: '擦撞主星' });
   const gB = sb.spawnBody('rocky', [26, 12, -44.6], [-5.8, 0, 0], { mass: 0.14, radius: 2.25, name: '擦撞客星' });
   return { idA: gA.id, idB: gB.id, massA: gA.mass, massB: gB.mass };
  });
  await page.waitForFunction(() => window.observatory.sandbox.stats().grazingStrips >= 1, null, { timeout: 10000 });
  await page.evaluate(({ idA }) => {
   const sb = window.observatory.sandbox;
   sb.selectEntity(idA);
   sb.followBody(idA);
  }, { idA: grazingInit.idA });
  await ensureVisible(page, '#sb-log-panel');
  await page.waitForTimeout(650);
  const grazingAfter = await page.evaluate(({ idA, idB }) => {
   const st = window.observatory.sandbox.stats();
   const eA = st.entities.find(e => e.id === idA);
   const eB = st.entities.find(e => e.id === idB);
   return {
    grazingStrips: st.grazingStrips,
    ringsFormed: st.ringsFormed,
    moonsBorn: st.moonsBorn,
    eventLogCount: st.eventLogCount,
    logVisible: !document.getElementById('sb-log-panel').hidden,
    eA,
    eB
   };
  }, { idA: grazingInit.idA, idB: grazingInit.idB });
  report.metrics.phase3bGrazing = { grazingInit, grazingAfter };
  assert.ok(grazingAfter.grazingStrips >= 1, 'oblique impact must trigger grazing hit-and-run stripping');
  assert.ok(grazingAfter.eA && grazingAfter.eB, 'both planets must survive a grazing hit-and-run');
  assert.ok(grazingAfter.eA.mass < grazingInit.massA * 0.93 && grazingAfter.eB.mass < grazingInit.massB * 0.88, 'both bodies must experience real mass loss');
  assert.equal(grazingAfter.eA.hasImpactRing, true, 'heavier survivor must gain persistent 3D debris ring');
  assert.ok(grazingAfter.moonsBorn >= 1, 'grazing stripping must condense at least 1 newborn impact moonlet');
  assert.ok(grazingAfter.eventLogCount >= 1 && grazingAfter.logVisible, 'physics event log must record events and open cleanly');
  assert.equal(await page.locator('#sb-log-panel').isVisible(), true, 'event log must be visible through the camera menu');
  await page.screenshot({ path: path.join(OUT, '15-phase3b-grazing-ring-moon-log.png') });
  report.screenshots.push('15-phase3b-grazing-ring-moon-log.png');
  mark('phase3b-grazing-mass-loss-ring-moon-and-log');

  // 16. NEW Phase 3B: Anti-Dizzy Spatial Reference Frame (Polar AU Grid, Star-Map Radar, Body List & Off-Screen Edge Indicators)
  if (!await page.evaluate(() => window.observatory.sandbox.overlays)) await clickUI(page, '#sb-overlay-btn');
  await page.evaluate(() => {
   const sb = window.observatory.sandbox;
   sb.selectEntity('qitang');
   sb.followBody('qitang');
   sb.addEntityRing('qitang');
  });
  await ensureVisible(page, '#sb-radar-panel');
  await page.waitForTimeout(750);
  const navCheck = await page.evaluate(() => ({
   radarVisible: !document.getElementById('sb-radar-panel').hidden,
   radarListItems: document.querySelectorAll('#sb-radar-list .sb-rl-item').length,
   compassActive: !document.getElementById('sandbox-compass').hidden,
   visibleEdgeArrows: [...document.querySelectorAll('#sb-edge-markers .sb-edge-btn')].filter(b => !b.hidden).length,
   qitangRing: window.observatory.sandbox.stats().planets.find(p => p.id === 'qitang')?.hasImpactRing
  }));
  report.metrics.phase3bSpatialNav = navCheck;
  assert.equal(navCheck.radarVisible, true, 'live star-map radar panel must be visible');
  assert.equal(await page.locator('#sb-radar-panel').isVisible(), true, 'star-map radar must be visible through the camera menu');
  assert.ok(navCheck.radarListItems >= 8, `radar alive body list must list active bodies (got ${navCheck.radarListItems})`);
  assert.equal(navCheck.compassActive, true, 'polar AU compass reference layer must be active');
  assert.ok(navCheck.visibleEdgeArrows >= 1, `off-screen edge indicators must point to out-of-view stars/BHs (got ${navCheck.visibleEdgeArrows})`);
  assert.equal(navCheck.qitangRing, true, 'addEntityRing must attach persistent debris ring');
  await page.screenshot({ path: path.join(OUT, '16-phase3b-radar-compass-edge-ring.png') });
  report.screenshots.push('16-phase3b-radar-compass-edge-ring.png');
  mark('phase3b-polar-au-radar-edge-indicators-and-ring');

  // 17. NEW Phase 3.1: Unrestricted Direct Numeric Inputs (Inspector + Laws + Speed + Vector Foldout)
  await clickUI(page, '#sb-reset-btn');
  await page.waitForFunction(() => window.observatory.sandbox.stats().alivePlanets === 6, null, { timeout: 5000 });
  await setUISpeed(page, 0);
  await clickUI(page, '#sb-laws-btn');
  await page.waitForSelector('#sb-laws-bar', { state: 'visible' });
  await page.evaluate(() => {
   const sb = window.observatory.sandbox;
   sb.selectEntity('mingai');
  });
  await page.waitForSelector('#sb-inspector', { state: 'visible' });
  await clickUI(page, '#sb-insp-nobreakup');
  // Type extreme values directly into the inline numeric input fields!
  await typeNum(page, '#sb-gravity-num', '12');
  await typeNum(page, '#sb-planet-grav-num', '40');
  await typeNum(page, '#sb-bh-mass-num', '220');
  await typeNum(page, '#sb-insp-mass-num', '45');
  await typeNum(page, '#sb-insp-radius-num', '26');
  await typeNum(page, '#sb-insp-temp-num', '12000');
  await ensureVisible(page, '#sb-vec-box');
  await page.waitForSelector('#sb-vec-box', { state: 'visible' });
  assert.equal(await page.locator('#sb-vec-toggle').getAttribute('aria-expanded'), 'true', 'fine inspector vector foldout must be expanded');
  await typeNum(page, '#sb-vec-px', '88');
  await typeNum(page, '#sb-vec-vy', '65');
  // Read physical edits while paused; 250x evolution can immediately accrete
  // nearby bodies and change the entered mass, temperature and position.
  const freeNumRes = await page.evaluate(() => {
   const sb = window.observatory.sandbox;
   const st = sb.stats();
   const m = st.entities.find(e => e.id === 'mingai');
   return {
    timeScale: sb.timeScale,
    gravityScale: sb.gravityScale,
    planetGravityBoost: sb.planetGravityBoost,
    bhMass: sb.bhMass,
    mass: m?.mass,
    radius: m?.radius,
    temp: m?.temperature,
    posX: m?.pos?.[0],
    alive: !!m
   };
  });
  await typeNum(page, '#sb-speed-num', '250');
  freeNumRes.timeScale = await page.evaluate(() => window.observatory.sandbox.timeScale);
  await setUISpeed(page, 0);
  report.metrics.phase31FreeNumeric = freeNumRes;
  assert.equal(freeNumRes.timeScale, 250, `free speed input must allow >100x (got ${freeNumRes.timeScale})`);
  assert.equal(freeNumRes.gravityScale, 12, `free gravity input must allow >5x (got ${freeNumRes.gravityScale})`);
  assert.equal(freeNumRes.planetGravityBoost, 40, `free planetGravityBoost must allow >25x (got ${freeNumRes.planetGravityBoost})`);
  assert.equal(freeNumRes.bhMass, 220, `free BH mass input must allow >100 M☉ (got ${freeNumRes.bhMass})`);
  assert.equal(freeNumRes.alive, true, 'breakup-locked 45 M☉ custom planet must survive without forced collapse');
  assert.equal(freeNumRes.mass, 45, `free entity mass input must accept 45 M☉ (got ${freeNumRes.mass})`);
  assert.equal(freeNumRes.radius, 26, `free entity radius input must accept 26 R (got ${freeNumRes.radius})`);
  assert.equal(freeNumRes.temp, 12000, `free entity temp input must accept 12000 K (got ${freeNumRes.temp})`);
  assert.ok(Math.abs(freeNumRes.posX - 88) < 2, `vector X direct input must move body to X=88 (got ${freeNumRes.posX})`);
  await closeDisclosure(page, '#sb-director-menu');
  mark('phase31-free-numeric-inputs-and-vector-editor');

  // 18. NEW Phase 3.1: Pairwise Orbital Director (Mutual Orbit e=0.45 Auto-Radius, Escape, Directed Collide, 1-Click Slingshot & Moon System)
  await clickUI(page, '#sb-reset-btn');
  await page.waitForFunction(() => window.observatory.sandbox.stats().alivePlanets === 6, null, { timeout: 5000 });
  await setUISpeed(page, 1.2);
  const pairOrbitSetup = await page.evaluate(() => {
   const sb = window.observatory.sandbox;
   sb.setTool('orbit');
   sb.setPlanetGravityBoost(6.0);
   const a = sb.spawnBody('rocky', [70, 0, 20], [0, 0, 0], { mass: 0.16, radius: 1.9, name: '互绕甲' });
   const b = sb.spawnBody('rocky', [132, 0, 20], [0, 0, 0], { mass: 0.14, radius: 1.8, name: '互绕乙' });
   sb.selectEntity(a.id);
   sb.setPairTarget(b.id);
   sb.setPairMode('orbit');
   const ok = sb.commandPairMutualOrbit(a.id, b.id, { eccentricity: 0.45, radius: null });
   const dAfter = Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z);
   sb.focusEntity(a.id);
   return { ok, idA: a.id, idB: b.id, dAfter };
  });
  await ensureVisible(page, '#sb-pair-box');
  await (await ensureVisible(page, '#sb-pair-target')).selectOption(pairOrbitSetup.idB);
  await clickUI(page, '[data-pairmode="orbit"]');
  await typeNum(page, '#sb-pair-ecc', 0.45);
  await page.waitForTimeout(750);
  const pairOrbitAfter = await page.evaluate(({ idA, idB }) => {
   const st = window.observatory.sandbox.stats();
   const a = st.entities.find(e => e.id === idA);
   const b = st.entities.find(e => e.id === idB);
   const dist = (a && b) ? Math.hypot(a.pos[0] - b.pos[0], a.pos[2] - b.pos[2]) : 999;
   return { bothAlive: !!(a && b), dist, pairBoxVisible: !document.getElementById('sb-pair-box').hidden };
  }, { idA: pairOrbitSetup.idA, idB: pairOrbitSetup.idB });
  assert.equal(pairOrbitSetup.ok, true, 'commandPairMutualOrbit must succeed');
  assert.ok(pairOrbitSetup.dAfter < 45 && pairOrbitSetup.dAfter > 10, `auto-adjusted mutual orbit radius must be cozy & safe (got ${pairOrbitSetup.dAfter.toFixed(1)})`);
  assert.equal(pairOrbitAfter.bothAlive, true, 'mutual elliptical binary must remain intact');
  assert.ok(pairOrbitAfter.dist < 85, `mutual binary must remain gravitationally bound (dist=${pairOrbitAfter.dist.toFixed(1)})`);
  assert.equal(pairOrbitAfter.pairBoxVisible, true, '#sb-pair-box must be visible in inspector');
  assert.equal(await page.locator('#sb-pair-box').isVisible(), true, 'pair controls must be visible after opening the common tab and pair disclosure');
  assert.equal(await page.locator('#sb-insp-common-tab').getAttribute('aria-selected'), 'true', 'pair director must use the common inspector tab');
  await page.screenshot({ path: path.join(OUT, '17-phase31-pairwise-orbit-director.png') });
  report.screenshots.push('17-phase31-pairwise-orbit-director.png');

  // Escape + Directed Collide + 1-Click Slingshot + Moon System!
  const pairEscapeAndCollide = await page.evaluate(({ idA, idB }) => {
   const sb = window.observatory.sandbox;
   const escOk = sb.commandPairEscape(idA, idB, { mult: 1.8 });
   const aAfterEsc = sb.stats().entities.find(e => e.id === idA);
   // Spawn two planets for directed collision test
   const cA = sb.spawnBody('rocky', [20, 14, -55], [0, 0, 0], { mass: 0.18, radius: 2.3, name: '拦截弹' });
   const cB = sb.spawnBody('rocky', [44, 14, -55], [0, 0, 5.5], { mass: 0.16, radius: 2.2, name: '移动靶' });
   const colOk = sb.commandPairCollide(cA.id, cB.id, { oblique: false, speedMult: 1.2 });
   // Spawn 4-moon system around suxian
   const moonsMade = sb.spawnMoonSystem('suxian', 4);
   return { escOk, escSpd: aAfterEsc?.speed || 0, colOk, moonsMade };
  }, { idA: pairOrbitSetup.idA, idB: pairOrbitSetup.idB });
  await setUISpeed(page, 1.8);
  assert.equal(pairEscapeAndCollide.escOk, true, 'commandPairEscape must succeed');
  assert.ok(pairEscapeAndCollide.escSpd > 8, `escape maneuver must impart brisk velocity (got ${pairEscapeAndCollide.escSpd})`);
  assert.equal(pairEscapeAndCollide.colOk, true, 'commandPairCollide must succeed');
  assert.equal(pairEscapeAndCollide.moonsMade, 4, 'spawnMoonSystem must spawn 4 satellites');
  await page.waitForFunction(() => window.observatory.sandbox.stats().impacts >= 1, null, { timeout: 10000 });

  // 1-Click Gravitational Slingshot around Guixu Black Hole!
  await page.evaluate(() => {
   const sb = window.observatory.sandbox;
   const pr = sb.spawnBody('probe', [0, 0, 50], [0, 0, 0], { name: '弹弓一号' });
   sb.selectEntity(pr.id);
   sb.setPairTarget('guixu');
   sb.setPairMode('slingshot');
   sb.commandPairSlingshot(pr.id, 'guixu', { safety: 1.25, follow: true });
  });
  await ensureVisible(page, '#sb-pair-box');
  await clickUI(page, '[data-pairmode="slingshot"]');
  await ensureVisible(page, '#sb-pair-opts-slingshot');
  await page.waitForFunction(() => window.observatory.sandbox.stats().slingshots >= 1, null, { timeout: 12000 });
  await page.waitForTimeout(350);
  const slingshot31 = await page.evaluate(() => window.observatory.sandbox.stats());
  report.metrics.phase31Pairwise = { pairOrbitSetup, pairOrbitAfter, pairEscapeAndCollide, slingshots: slingshot31.slingshots, impacts: slingshot31.impacts, eggCount: slingshot31.eggCount, totalEggs: slingshot31.totalEggs };
  assert.ok(slingshot31.slingshots >= 1, '1-click commandPairSlingshot must achieve real +Δv slingshot boost');
  assert.equal(slingshot31.eggCount, slingshot31.totalEggs, `all ${slingshot31.totalEggs}/${slingshot31.totalEggs} sandbox Easter eggs must be unlocked (got ${slingshot31.unlockedEggs.join(', ')})`);
  await page.screenshot({ path: path.join(OUT, '18-phase31-pairwise-slingshot-moons.png') });
  report.screenshots.push('18-phase31-pairwise-slingshot-moons.png');
  mark('phase31-pairwise-director-orbit-escape-collide-slingshot-moons-and-all-8-eggs');

  // 19. Grab tool state & Clean Exit back to Observatory (restoring pan=false & hiding all sandbox chrome)
  await clickUI(page, '[data-tool="grab"]');
  const toolAfter = await page.evaluate(() => window.observatory.sandbox.tool);
  assert.equal(toolAfter, 'grab', 'grab tool button should switch mode');

  await clickUI(page, '#sb-exit-btn');
  await page.waitForFunction(() => window.observatory.sandbox.active === false, null, { timeout: 5000 });
  await page.waitForTimeout(300);
  const afterExit = await page.evaluate(() => ({
   active: window.observatory.sandbox.active,
   dockHidden: document.getElementById('sandbox-dock').hidden,
   camBarHidden: document.getElementById('sb-cam-bar').hidden,
   inspHidden: document.getElementById('sb-inspector').hidden,
   compassHidden: document.getElementById('sandbox-compass').hidden,
   edgeHidden: document.getElementById('sb-edge-markers').hidden,
   enablePan: window.observatory.sandbox.stats().enablePan,
   dataAttr: document.body.dataset.sandbox,
   viewLabel: document.getElementById('view-label').textContent
  }));
  assert.equal(afterExit.active, false);
  assert.equal(afterExit.dockHidden, true);
  assert.equal(afterExit.camBarHidden, true);
  assert.equal(afterExit.inspHidden, true);
  assert.equal(afterExit.compassHidden, true);
  assert.equal(afterExit.edgeHidden, true);
  assert.equal(afterExit.enablePan, false, 'exiting sandbox must restore Observatory pan=false');
  assert.equal(afterExit.dataAttr, 'false');
  assert.equal(afterExit.viewLabel, '星系全景');
  mark('clean-exit-to-observatory');

  // 20. Mobile (390x844): quiet default, then actual drawer/tab reachability.
  const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'no-preference' });
  const mPage = await mobileCtx.newPage();
  mPage.on('pageerror', e => report.errors.push('mobile pageerror: ' + e.message));
  await mPage.goto(`${BASE}/?intro=0`, { waitUntil: 'domcontentloaded' });
  await waitForReady(mPage);
  await clickUI(mPage, '#play-toggle');
  await clickUI(mPage, '#enter-sandbox');
  await mPage.waitForSelector('#sandbox-dock', { state: 'visible' });
  report.metrics.mobileDefaultLayout = await checkDefaultLayout(mPage, 'mobile');
  await clickUI(mPage, '[data-tool="spawn"]');
  await mPage.waitForSelector('#sb-spawn-bar', { state: 'visible' });
  await mPage.waitForTimeout(450);
  const mobileLayout = await measureLayout(mPage);
  report.metrics.mobileLayout = mobileLayout;
  assert.ok(mobileLayout.overflowX <= 1, `mobile sandbox must not overflow horizontally (${mobileLayout.overflowX})`);
  assert.ok(mobileLayout.dockLeft >= 0 && mobileLayout.dockRight <= mobileLayout.vw + 1, 'mobile dock must stay inside viewport');
  assertViewportLayout(mobileLayout, 'mobile spawn drawer');
  await mPage.screenshot({ path: path.join(OUT, '06-sandbox-mobile.png') });
  report.screenshots.push('06-sandbox-mobile.png');
  await clickUI(mPage, '[data-tool="orbit"]');
  await clickUI(mPage, '#sb-overlay-btn');
  assert.equal(await mPage.locator('#sb-overlay-btn').getAttribute('aria-pressed'), 'true', 'mobile observation drawer must expose working overlay controls');
  await clickUI(mPage, '#sb-laws-btn');
  await typeNum(mPage, '#sb-gravity-num', 1.2);
  assert.equal(await mPage.evaluate(() => window.observatory.sandbox.gravityScale), 1.2, 'mobile laws tab must accept numeric input');
  await clickUI(mPage, '#sb-scenario-btn');
  assert.equal(await mPage.locator('#sb-laws-bar').isVisible(), false, 'mobile scenario tab must fold the laws page');
  await setUISpeed(mPage, 0);
  await mPage.evaluate(() => window.observatory.sandbox.selectEntity('mingai'));
  await clickUI(mPage, '#sb-insp-pin');
  assert.equal(await mPage.locator('#sb-insp-fine-tab').getAttribute('aria-selected'), 'true', 'mobile spatial lock must be reached through the fine tab');
  await ensureVisible(mPage, '#sb-vec-box');
  await typeNum(mPage, '#sb-vec-py', 3);
  assert.equal(await mPage.evaluate(() => window.observatory.sandbox.stats().entities.find(e => e.id === 'mingai').pos[1]), 3, 'mobile vector foldout must update body coordinates');
  await ensureVisible(mPage, '#sb-pair-box');
  assert.equal(await mPage.locator('#sb-insp-fine').isVisible(), false, 'mobile pair disclosure must switch back to the common tab');
  await clickUI(mPage, '#sb-insp-close');
  await ensureVisible(mPage, '#sb-radar-panel');
  await ensureVisible(mPage, '#sb-log-panel');
  await clickUI(mPage, '[data-cam="top"]');
  report.metrics.mobileExpandedCameraLayout = await measureLayout(mPage);
  assertViewportLayout(report.metrics.mobileExpandedCameraLayout, 'mobile camera drawer');
  await closeDisclosure(mPage, '#sb-camera-menu');
  await closeDisclosure(mPage, '#sb-director-menu');
  assert.equal(await mPage.locator('#sb-radar-panel').isVisible(), false, 'closing mobile camera menu must fold radar');
  assert.equal(await mPage.locator('#sb-log-panel').isVisible(), false, 'closing mobile camera menu must fold log');
  await clickUI(mPage, '[data-tool="grab"]');
  assert.equal(await mPage.evaluate(() => window.observatory.sandbox.tool), 'grab', 'mobile observation drawer must expose the grab tool');
  await clickUI(mPage, '#sb-exit-btn');
  await mPage.waitForFunction(() => window.observatory.sandbox.active === false);
  await mobileCtx.close();
  mark('mobile-sandbox-layout');

  assert.equal(outbound.length, 0, 'zero external requests allowed: ' + outbound.join(', '));
  assert.equal(report.errors.length, 0, 'console/page errors: ' + report.errors.join('; '));
  assert.equal(report.warnings.length, 0, 'Three/WebGL warnings: ' + report.warnings.join('; '));
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(report, null, 2));
  console.log('PASS all sandbox checks (' + report.checks.length + ' checks, ' + report.screenshots.length + ' captures)');
 } finally {
  await browser.close();
 }
}

runChecks().catch(err => {
 console.error(err);
 process.exitCode = 1;
});
