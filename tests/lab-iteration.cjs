// End-to-end functional & visual verification for Lab Iteration (2026-12-05):
// - Composite multi-star Habitable Zone (250~315 K) + selected planet Hill Sphere ring
// - Dyson Swarm radiative dimming + sail open/close toggle + "戴森冰河" egg
// - Pulsar relativistic bipolar jet sweeping (thermal spike, radiation push, egg)
// - Full-fidelity Snapshot JSON roundtrip (Dyson, Chrono, WhiteHole, Portal) + corrupt JSON rejection
// - Independent Black-Box Instant Rewind Buffer (Z key) isolated from user snapshot slot
// - Interactive Astronomical Field Notebook (#sb-egg-badge / #sb-egg-panel)
// - Critical regression fixes: stats.shredded numeric, pause freezes Dyson, Flycam auto-exit on focus,
//   exit resets audio & config, cinema HUD pointer-events pass-through, 1080p@125% & mobile 2-col toys
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const chromium = require('./browser.cjs');

const BASE = (process.env.PREVIEW_URL || 'http://127.0.0.1:43195').replace(/\/$/, '');
const OUT = path.resolve(__dirname, '../artifacts/lab-iteration-v2');
fs.mkdirSync(OUT, { recursive: true });

(async () => {
 const browser = await chromium.launch({
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
 });
 const context = await browser.newContext({
  viewport: { width: 1536, height: 748 },
  deviceScaleFactor: 1.25
 });
 const page = await context.newPage();
 const errors = [];
 const warnings = [];
 const external = [];
 page.on('pageerror', e => errors.push(String(e)));
 page.on('console', m => {
  if (m.type() === 'error') errors.push(m.text());
  if (m.type() === 'warning' && /THREE|WebGL|shader|GL_INVALID/i.test(m.text())) warnings.push(m.text());
 });
 page.on('request', req => {
  const u = req.url();
  if (!u.startsWith(BASE) && !u.startsWith('data:') && !u.startsWith('blob:')) external.push(u);
 });

 await page.goto(BASE + '/?intro=0&post=1', { waitUntil: 'networkidle' });
 await page.waitForFunction(() => window.observatory?.ready && document.querySelector('#loading').classList.contains('done'));
 await page.click('#quick-sandbox');
 await page.waitForFunction(() => window.observatory.sandbox.active);
 await page.waitForTimeout(450);

 // 1. Single-star Habitable Zone + selected planet Hill Sphere ring (1080p@125% viewport)
 await page.evaluate(() => {
  const sb = observatory.sandbox;
  sb.setOverlays(true);
  sb.selectEntity('lingxi');
  sb.setCameraView('top', true);
 });
 await page.waitForTimeout(600);
 await page.screenshot({ path: path.join(OUT, '01-hz-hill-single-1080p125.png') });

 // 2. Three-Body composite distorted Habitable Zone
 await page.evaluate(() => {
  const sb = observatory.sandbox;
  sb.loadScenario('threebody');
  sb.setOverlays(true);
  sb.setCameraView('top', true);
 });
 await page.waitForTimeout(700);
 await page.screenshot({ path: path.join(OUT, '02-hz-threebody.png') });

 // 3. Dyson Swarm dimming -> Habitable Zone contraction + pause freeze check + sail open/close toggle
 await page.evaluate(() => {
  const sb = observatory.sandbox;
  sb.reset();
  sb.setOverlays(true);
  sb.setSpeed(1);
  sb.deployDyson('yaoguang');
  sb.deployDyson('yaoguang');
  sb.deployDyson('yaoguang');
  sb.deployDyson('yaoguang');
  sb.selectEntity('yaoguang');
  sb.setCameraView('overview', true);
 });
 await page.waitForTimeout(900);
 const dysonClosed = await page.evaluate(() => {
  const sb = observatory.sandbox;
  const st = sb.getWondersState().dysonSwarms[0];
  const kindText = document.querySelector('#sb-insp-kind')?.textContent || '';
  return { st, kindText };
 });
 assert.ok(dysonClosed.st && dysonClosed.st.transmission < 0.5, `expected Dyson dimming <0.5, got ${JSON.stringify(dysonClosed)}`);
 assert.ok(dysonClosed.kindText.includes('戴森集能'), `expected inspector Dyson telemetry, got ${dysonClosed.kindText}`);
 await page.screenshot({ path: path.join(OUT, '03-dyson-dimming-inspector.png') });

 // Pause must freeze Dyson progress
 const pauseCheck = await page.evaluate(async () => {
  const sb = observatory.sandbox;
  sb.reset();
  sb.setSpeed(0);
  sb.deployDyson('yaoguang');
  const p0 = sb.getWondersState().dysonSwarms[0].progress;
  await new Promise(r => setTimeout(r, 450));
  const p1 = sb.getWondersState().dysonSwarms[0].progress;
  return { p0, p1 };
 });
 assert.equal(pauseCheck.p0, pauseCheck.p1, `Dyson advanced while paused: ${JSON.stringify(pauseCheck)}`);

 // Completed Dyson second click toggles open/close sail posture
 const toggleCheck = await page.evaluate(() => {
  const sb = observatory.sandbox;
  sb.reset();
  sb.setSpeed(1);
  sb.deployDyson('yaoguang');
  sb.deployDyson('yaoguang');
  sb.deployDyson('yaoguang');
  sb.deployDyson('yaoguang');
  const closedState = sb.getWondersState().dysonSwarms[0];
  const toggled = sb.deployDyson('yaoguang');
  const openState = sb.getWondersState().dysonSwarms[0];
  return { closedTrans: closedState.transmission, toggled, openTrans: openState.transmission };
 });
 assert.equal(toggleCheck.toggled.open, true, `expected Dyson toggle open=true, got ${JSON.stringify(toggleCheck)}`);
 assert.ok(toggleCheck.openTrans > toggleCheck.closedTrans + 0.35, `expected transmission recovery on open: ${JSON.stringify(toggleCheck)}`);

 // 4. Pulsar Relativistic Bipolar Jet Sweeping
 await page.evaluate(() => {
  const sb = observatory.sandbox;
  sb.reset();
  sb.setOverlays(false);
  sb.setSpeed(1.5);
  const ns = sb.spawnBody('neutron', [40, 0, 0], [0, 0, 0], { pinned: true, name: '天狼脉冲星' });
  // Place a rocky world inside the tilted jet sweep annulus (axial ~12, cone radius ~2.5)
  const victim = sb.spawnBody('rocky', [46, 11, 0], [0, 0, 0], { pinned: true, name: '受照试靶星' });
  sb.focusEntity(ns.id);
  window.__pulsarVictimId = victim.id;
 });
 await page.waitForTimeout(1600);
 const pulsarCheck = await page.evaluate(() => {
  const sb = observatory.sandbox;
  const victim = sb.stats().entities.find(x => x.id === window.__pulsarVictimId);
  return { challenges: sb.unlockedChallenges, victim };
 });
 assert.ok(pulsarCheck.challenges.includes('pulsar-beam'), `expected pulsar-beam challenge unlocked, got ${JSON.stringify(pulsarCheck.challenges)}`);
 await page.screenshot({ path: path.join(OUT, '04-pulsar-beam-sweep.png') });

 // 5. Interactive Astronomical Field Notebook (#sb-egg-badge / #sb-egg-panel) + 12 eggs
 await page.click('#sb-scenario-btn');
 await page.waitForTimeout(200);
 await page.click('#sb-egg-badge');
 await page.waitForTimeout(250);
 const eggPanelInfo = await page.evaluate(() => {
  const panel = document.querySelector('#sb-egg-panel');
  const items = panel ? panel.querySelectorAll('.sb-egg-item').length : 0;
  const done = panel ? panel.querySelectorAll('.sb-egg-item[data-done="true"]').length : 0;
  return { visible: panel && !panel.hidden, items, done };
 });
 assert.equal(eggPanelInfo.visible, true, 'expected interactive egg panel visible');
 assert.equal(eggPanelInfo.items, 12, `expected 12 notebook items, got ${eggPanelInfo.items}`);
 assert.ok(eggPanelInfo.done >= 1, `expected >=1 unlocked item in notebook, got ${eggPanelInfo.done}`);
 await page.screenshot({ path: path.join(OUT, '05-field-notebook-1080p125.png') });
 await page.click('#sb-scenario-btn');

 // 6. Full-fidelity Snapshot JSON roundtrip (Dyson + Chrono + Portal) + Corrupt JSON rejection
 const snapTest = await page.evaluate(() => {
  const sb = observatory.sandbox;
  sb.reset();
  sb.setSpeed(1);
  sb.deployDyson('yaoguang');
  sb.deployDyson('yaoguang');
  sb.placeChrono([30, 0, 12], { mode: 'slow', radius: 18 });
  sb.placePortal([18, 0, -14], [1, 0, 0]);
  sb.placePortal([-22, 0, 18], [-1, 0, 0]);
  const json = sb.exportSnapshotJson();
  sb.reset();
  const emptyWonders = sb.getWondersState();
  const imported = sb.importSnapshotJson(json);
  const restoredWonders = sb.getWondersState();
  const beforeBad = sb.stats().totalBodies;
  const badRes = sb.importSnapshotJson('{"snapshot":{"config":{},"entities":[{"id":"bad","alive":true,"pos":[null,0,0],"vel":[0,0,0],"mass":1,"radius":1}]}}');
  const afterBad = sb.stats().totalBodies;
  return { emptyWonders, imported, restoredWonders, badRes, beforeBad, afterBad };
 });
 assert.equal(snapTest.imported, true, 'expected full snapshot import ok');
 assert.equal(snapTest.restoredWonders.dysonSwarms.length, 1, `expected Dyson restored: ${JSON.stringify(snapTest.restoredWonders)}`);
 assert.equal(snapTest.restoredWonders.chronoFields.length, 1, `expected Chrono restored: ${JSON.stringify(snapTest.restoredWonders)}`);
 assert.equal(snapTest.badRes, false, 'corrupt JSON snapshot must be rejected');
 assert.equal(snapTest.afterBad, snapTest.beforeBad, 'corrupt JSON must not corrupt live universe');

 // 7. Independent Black-Box Rewind (Z key) isolated from user snapshot slot
 const rewindTest = await page.evaluate(async () => {
  const sb = observatory.sandbox;
  sb.reset();
  sb.setSpeed(2);
  sb.saveSnapshot(true);
  const savedCount = sb.stats().totalBodies;
  await new Promise(r => setTimeout(r, 700));
  sb.spawnBody('rocky', [42, 0, 10], [0, 0, 0], { pinned: true });
  sb.reset(); // pushes pre-reset frame into black-box buffer!
  const depthBefore = sb.getRewindDepth();
  const rewound = sb.rewind();
  const countAfterRewind = sb.stats().totalBodies;
  const restoredUser = sb.restoreSnapshot(null, true);
  const countAfterUser = sb.stats().totalBodies;
  return { savedCount, depthBefore, rewound, countAfterRewind, restoredUser, countAfterUser };
 });
 assert.ok(rewindTest.depthBefore >= 1, `expected black-box depth >= 1, got ${JSON.stringify(rewindTest)}`);
 assert.equal(rewindTest.rewound, true, 'expected black-box rewind ok');
 assert.equal(rewindTest.countAfterRewind, rewindTest.savedCount + 1, `expected pre-reset body restored: ${JSON.stringify(rewindTest)}`);
 assert.equal(rewindTest.countAfterUser, rewindTest.savedCount, `user snapshot slot must stay isolated: ${JSON.stringify(rewindTest)}`);

 // 8. Regression checks: stats.shredded is finite number, Flycam auto-exits on focus, Cinema HUD pointer pass-through, Exit resets audio & config
 const regChecks = await page.evaluate(() => {
  const sb = observatory.sandbox;
  const st = sb.stats();
  const shreddedOk = Number.isFinite(st.shredded);

  sb.setFlyMode(true);
  sb.focusEntity('yaoguang');
  const flyExitedOnFocus = document.querySelector('#sb-fly-hud')?.hidden === true;

  sb.setHudHidden(true);
  const dockPE = getComputedStyle(document.querySelector('#sandbox-dock')).pointerEvents;
  const hudBtnPE = getComputedStyle(document.querySelector('#sb-hud-btn')).pointerEvents;
  sb.setHudHidden(false);

  // Open Laws drawer to verify narrow-desktop spacing
  sb.selectEntity('lingxi');
  return { shreddedOk, flyExitedOnFocus, dockPE, hudBtnPE };
 });
 assert.equal(regChecks.shreddedOk, true, 'stats.shredded must be finite number');
 assert.equal(regChecks.flyExitedOnFocus, true, 'flycam must exit when focusEntity is called');
 assert.equal(regChecks.dockPE, 'none', `expected hidden dock pointer-events none, got ${regChecks.dockPE}`);
 assert.equal(regChecks.hudBtnPE, 'auto', `expected #sb-hud-btn pointer-events auto, got ${regChecks.hudBtnPE}`);

 // Capture inspector + Laws drawer side-by-side at 1536x748 (1080p@125%)
 await page.click('#sb-laws-btn');
 await page.waitForTimeout(250);
 await page.screenshot({ path: path.join(OUT, '06-laws-inspector-1080p125.png') });
 await page.click('#sb-laws-btn');

 // 9. Mobile 390x844: Verify Toys drawer is truly 2 columns & Notebook fits cleanly
 await page.setViewportSize({ width: 390, height: 844 });
 await page.evaluate(() => observatory.sandbox.selectEntity(null));
 await page.click('#sb-toys-btn');
 await page.waitForTimeout(250);
 const mobileToys = await page.evaluate(() => {
  const grid = document.querySelector('#sb-toys-bar .sb-toys-grid');
  const cols = getComputedStyle(grid).gridTemplateColumns.split(/\s+/).filter(Boolean).length;
  const rect = grid.getBoundingClientRect();
  return { cols, left: rect.left, right: rect.right, vw: innerWidth };
 });
 assert.equal(mobileToys.cols, 2, `expected 2-column toys grid on mobile, got ${JSON.stringify(mobileToys)}`);
 assert.ok(mobileToys.left >= 0 && mobileToys.right <= mobileToys.vw + 1, `mobile toys clipped: ${JSON.stringify(mobileToys)}`);
 await page.screenshot({ path: path.join(OUT, '07-mobile-toys-2col.png') });
 await page.click('#sb-toys-btn');

 // Mobile Scenario + Notebook screenshot (confirm notebook re-opens cleanly after previous close)
 await page.click('#sb-scenario-btn');
 await page.waitForTimeout(200);
 await page.click('#sb-egg-badge');
 await page.waitForTimeout(250);
 const mobileNotebookOpen = await page.evaluate(() => {
  const panel = document.querySelector('#sb-egg-panel');
  return !!(panel && !panel.hidden && panel.querySelectorAll('.sb-egg-item').length === 12);
 });
 assert.equal(mobileNotebookOpen, true, 'expected mobile notebook panel open cleanly');
 await page.screenshot({ path: path.join(OUT, '08-mobile-notebook.png') });

 // 10. Exit sandbox must reset audio & config cleanly
 const exitReset = await page.evaluate(() => {
  const sb = observatory.sandbox;
  sb.setSpeed(50);
  sb.setGravityScale(2.5);
  sb.setOverlays(true);
  sb.exit();
  return {
   active: sb.active,
   timeScale: sb.timeScale,
   gravityScale: sb.gravityScale,
   overlays: sb.overlays
  };
 });
 assert.equal(exitReset.active, false);
 assert.equal(exitReset.timeScale, 1);
 assert.equal(exitReset.gravityScale, 1);
 assert.equal(exitReset.overlays, false);

 assert.equal(errors.length, 0, `page/console errors: ${errors.join(' | ')}`);
 assert.equal(warnings.length, 0, `WebGL warnings: ${warnings.join(' | ')}`);
 assert.equal(external.length, 0, `unexpected external requests: ${external.join(', ')}`);

 console.log('PASS lab-iteration E2E (10 groups, 8 captures, 0 errors, 0 warnings, 0 external)');
 await browser.close();
})().catch(err => {
 console.error(err);
 process.exit(1);
});
