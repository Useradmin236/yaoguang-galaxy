// End-to-end visual & functional verification for Autonomous Iteration:
// Pulsar relativistic jets, 3D quadrupole GW ripples, planetary Roche ring formation,
// Dyson Swarm, Chrono Fields, Snapshot JSON export/import, Starship Flycam & mobile layout.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const chromium = require('./browser.cjs');

const BASE = (process.env.PREVIEW_URL || 'http://127.0.0.1:43191').replace(/\/$/, '');
const OUT = path.resolve(__dirname, '../artifacts/wonders-check');
fs.mkdirSync(OUT, { recursive: true });

(async () => {
 const browser = await chromium.launch({
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
 });
 const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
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

 // Enter sandbox via prominent quick button
 await page.click('#quick-sandbox');
 await page.waitForFunction(() => window.observatory.sandbox.active);
 await page.waitForTimeout(450);

 // 1. Expanded 8-card Toys & Megastructures Drawer
 await page.click('#sb-toys-btn');
 await page.waitForTimeout(250);
 const toyCards = await page.locator('#sb-toys-bar .sb-toy-card').count();
 assert.equal(toyCards, 8, `expected 8 toy cards, got ${toyCards}`);
 await page.screenshot({ path: path.join(OUT, '01-toys-8cards.png') });
 await page.click('#sb-toys-btn');

 // 2. Pulsar upgraded jets + magnetosphere close-up (clear of central star)
 await page.evaluate(() => {
  const sb = observatory.sandbox;
  sb.setSpeed(0.5);
  const ns = sb.spawnBody('neutron', [46, 0, 26], [0, 0, 0], { pinned: true });
  sb.focusEntity(ns.id);
 });
 await page.waitForTimeout(900);
 await page.screenshot({ path: path.join(OUT, '02-pulsar-jets.png') });

 // 3. Dyson Swarm (close-mid view) + Slow & Fast Chrono Fields
 await page.evaluate(() => {
  const sb = observatory.sandbox;
  sb.reset();
  sb.setSpeed(1);
  const dRes = sb.deployDyson();
  if (!dRes?.ok) throw new Error('deployDyson failed');
  sb.deployDyson();
  sb.deployDyson();
  sb.placeChrono([34, 0, 16], { mode: 'slow', radius: 19.5 });
  sb.placeChrono([-36, 0, -16], { mode: 'fast', radius: 19.5 });
  sb.setCameraView('overview');
 });
 await page.waitForTimeout(1400);
 const wState = await page.evaluate(() => observatory.sandbox.getWondersState());
 assert.equal(wState.dysonSwarms.length, 1, 'expected 1 active Dyson swarm');
 assert.equal(wState.chronoFields.length, 2, 'expected 2 active Chrono fields');
 await page.screenshot({ path: path.join(OUT, '03-dyson-chrono.png') });

 // 4. Quadrupole Gravitational Wave Ripple (spawn close colliding BH pair to guarantee merger)
 await page.evaluate(() => {
  const sb = observatory.sandbox;
  sb.reset();
  sb.setAutoBulletTime(false);
  sb.setSpeed(2.0);
  sb.spawnBody('bh', [-8, 0, 0], [18, 0, 0], {});
  sb.spawnBody('bh', [8, 0, 0], [-18, 0, 0], {});
  sb.setCameraView('top');
 });
 await page.waitForTimeout(1600);
 await page.screenshot({ path: path.join(OUT, '04-gw-ripple.png') });

 // 5. Planetary Roche Limit Tidal Disruption -> Ring Formation
 await page.evaluate(() => {
  const sb = observatory.sandbox;
  sb.reset();
  sb.setSpeed(2.5);
  const gas = sb.spawnBody('gas', [42, 0, 0], [0, 0, 0], { pinned: true });
  const moon = sb.spawnBody('moon-ice', [48.2, 0, 0], [0, 0, 0], {});
  sb.focusEntity(gas.id);
  window.__testRocheHostId = gas.id;
  window.__testRocheMoonId = moon.id;
 });
 await page.waitForTimeout(2200);
 const rocheCheck = await page.evaluate(() => {
  const sb = observatory.sandbox;
  const stats = sb.stats();
  return { moonAlive: sb.isPlanetAlive(window.__testRocheMoonId), ringsFormed: stats.ringsFormed, shredded: stats.shredded };
 });
 assert.ok(rocheCheck.ringsFormed >= 1 || rocheCheck.shredded >= 1, `expected Roche ring formation, got ${JSON.stringify(rocheCheck)}`);
 await page.screenshot({ path: path.join(OUT, '05-roche-ring.png') });

 // 6. Snapshot JSON Export & Import Roundtrip
 const snapRoundtrip = await page.evaluate(() => {
  const sb = observatory.sandbox;
  sb.reset();
  sb.spawnBody('neutron', [35, 0, 12], [0, 0, 0], { pinned: true });
  const before = sb.stats().totalBodies;
  const json = sb.exportSnapshotJson();
  sb.reset();
  const afterReset = sb.stats().totalBodies;
  const ok = sb.importSnapshotJson(json);
  const afterImport = sb.stats().totalBodies;
  return { before, afterReset, ok, afterImport };
 });
 assert.equal(snapRoundtrip.ok, true, 'snapshot JSON import failed');
 assert.equal(snapRoundtrip.afterImport, snapRoundtrip.before, `snapshot body count mismatch: ${JSON.stringify(snapRoundtrip)}`);

 // 7. Starship Flycam Mode + Cockpit HUD
 await page.evaluate(() => {
  const sb = observatory.sandbox;
  sb.deployDyson();
  sb.setFlyMode(true);
 });
 await page.keyboard.down('KeyW');
 await page.waitForTimeout(600);
 await page.keyboard.up('KeyW');
 const flyHudVisible = await page.locator('#sb-fly-hud').isVisible();
 assert.equal(flyHudVisible, true, 'expected flycam HUD visible');
 await page.screenshot({ path: path.join(OUT, '06-starship-flycam.png') });
 await page.evaluate(() => observatory.sandbox.setFlyMode(false));

 // 8. Mobile 390px layout check (no horizontal clipping)
 await page.setViewportSize({ width: 390, height: 844 });
 await page.click('#sb-toys-btn');
 await page.waitForTimeout(300);
 const mobileCheck = await page.evaluate(() => {
  const cam = document.querySelector('#sb-cam-bar .sb-cam-views').getBoundingClientRect();
  const dock = document.querySelector('#sandbox-dock').getBoundingClientRect();
  return { camLeft: cam.left, camRight: cam.right, dockLeft: dock.left, dockRight: dock.right, vw: innerWidth };
 });
 assert.ok(mobileCheck.camLeft >= -1 && mobileCheck.camRight <= mobileCheck.vw + 1, `mobile camBar clipped: ${JSON.stringify(mobileCheck)}`);
 assert.ok(mobileCheck.dockLeft >= -1 && mobileCheck.dockRight <= mobileCheck.vw + 1, `mobile dock clipped: ${JSON.stringify(mobileCheck)}`);
 await page.screenshot({ path: path.join(OUT, '07-mobile-wonders.png') });

 assert.equal(errors.length, 0, `page/console errors: ${errors.join(' | ')}`);
 assert.equal(warnings.length, 0, `WebGL warnings: ${warnings.join(' | ')}`);
 assert.equal(external.length, 0, `unexpected external requests: ${external.join(', ')}`);

 console.log('PASS wonders E2E (8 checks, 7 captures, 0 errors, 0 warnings, 0 external)');
 await browser.close();
})().catch(err => {
 console.error(err);
 process.exit(1);
});
