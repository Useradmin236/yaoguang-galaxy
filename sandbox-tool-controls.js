// Pointer aiming and spatial previews for the shared toy & megastructure framework.
export function createWeaponControls({
 THREE, parent, camera, canvas, pickEntity, rayToPlane,
 launchParticle, placeFoil, placePortal,
 placeWhiteHole = () => {},
 deployDyson = () => {},
 placeChrono = () => {},
 launchSlingshot = () => {},
 previewSlingshot = () => {},
 clearSlingshotPreview = () => {},
 getTilt = () => 0,
 getChronoMode = () => 'slow',
 getDysonInfo = () => null,
 onLaunch = () => {}
}) {
 const preview = new THREE.Group(); parent.add(preview); preview.visible = false;
 const ring = new THREE.Mesh(
  new THREE.RingGeometry(.94, 1, 64),
  new THREE.MeshBasicMaterial({ color: 0x88cfff, transparent: true, opacity: .65, side: THREE.DoubleSide, depthWrite: false })
 );
 preview.add(ring);
 const lineGeometry = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
 const line = new THREE.Line(
  lineGeometry,
  new THREE.LineDashedMaterial({ color: 0xa9dfff, dashSize: 1, gapSize: .5, transparent: true, opacity: .55, depthWrite: false })
 );
 parent.add(line); line.visible = false;

 const hud = document.createElement('div');
 hud.id = 'sb-weapon-aim';
 hud.className = 'sb-weapon-aim';
 hud.hidden = true;
 hud.setAttribute('aria-live', 'polite');
 document.body.append(hud);

 let tool = null, down = null;
 const target = new THREE.Vector3(), origin = new THREE.Vector3();
 const slingAnchor = new THREE.Vector3(), slingVel = new THREE.Vector3();
 let lastEntity = null;

 const names = {
  particle: '光粒 · 点射 / 按住蓄力',
  foil: '二向箔 · 点击投放',
  wormhole: '虫洞 · 依次安放两端',
  whitehole: '白洞喷泉 · 点击投放斥力奇点',
  dyson: '戴森云 · 点击恒星展开集能环阵',
  chrono: '时空场 · 点击投放时间膨胀气泡',
  slingshot: '弹弓炮 · 按住向后拉弓，松手高速发射'
 };

 function computeSlingshotVel(anchor, pullPos) {
  slingVel.copy(anchor).sub(pullPos).multiplyScalar(0.68);
  const spd = slingVel.length();
  if (spd > 68) slingVel.multiplyScalar(68 / spd);
  return slingVel;
 }

 function aim(x, y) {
  const entity = pickEntity(x, y);
  lastEntity = entity;
  if ((tool === 'particle' || tool === 'dyson') && entity) target.copy(entity.pos);
  else if (!rayToPlane(x, y, 0, target)) return false;

  origin.copy(camera.position).addScaledVector(target.clone().sub(camera.position).normalize(), 10);
  preview.position.copy(down && tool === 'slingshot' ? slingAnchor : target);

  const tilt = tool === 'foil' ? getTilt() : 0;
  ring.rotation.set(-Math.PI / 2 + THREE.MathUtils.degToRad(tilt), 0, 0);

  let radius = 1.6;
  let col = 0x88cfff;
  if (tool === 'wormhole') { radius = 5; col = 0x88d4ff; }
  else if (tool === 'foil') { radius = 6; col = 0xbbe6ff; }
  else if (tool === 'whitehole') { radius = 4.2; col = 0xfff0c2; }
  else if (tool === 'dyson') { radius = entity ? Math.max(entity.radius * 2.2, 6) : 7.5; col = 0xffcf6e; }
  else if (tool === 'chrono') { radius = 19.5; col = getChronoMode() === 'fast' ? 0xffbe55 : 0x66b2ff; }
  else if (tool === 'slingshot') { radius = 2.6; col = 0x6df2d6; }
  else radius = Math.max(entity?.radius || 1, 1.2);

  ring.material.color.setHex(col);
  ring.scale.setScalar(radius);
  preview.visible = !!tool;

  if (tool === 'particle') {
   line.visible = true;
   const a = lineGeometry.attributes.position;
   a.setXYZ(0, origin.x, origin.y, origin.z);
   a.setXYZ(1, target.x, target.y, target.z);
   a.needsUpdate = true;
   line.computeLineDistances();
  } else if (tool === 'slingshot' && down) {
   line.visible = true;
   const a = lineGeometry.attributes.position;
   a.setXYZ(0, slingAnchor.x, slingAnchor.y, slingAnchor.z);
   a.setXYZ(1, target.x, target.y, target.z);
   a.needsUpdate = true;
   line.computeLineDistances();
   const vel = computeSlingshotVel(slingAnchor, target);
   const info = previewSlingshot(slingAnchor, vel);
   const spdKmS = Math.round(vel.length() * 6.5);
   const tag = info?.impact ? '⚠ 预计撞击' : info?.slingshot ? `★ 弹弓预测 +${Math.round((info.peakSpd - vel.length()) * 6.5)} km/s` : '自由轨道';
   hud.textContent = `弹弓初速 ${spdKmS} km/s · ${tag}`;
  } else {
   line.visible = false;
  }

  hud.style.left = `${Math.min(innerWidth - 250, Math.max(12, x + 18))}px`;
  hud.style.top = `${Math.max(85, Math.min(innerHeight - 120, y + 22))}px`;
  hud.hidden = !tool;
  if (!(tool === 'slingshot' && down)) {
   let label = names[tool] || '';
   if (tool === 'chrono') label = getChronoMode() === 'fast' ? '时空加速场 (2.6×) · 点击投放' : '时空滞留场 (0.16×) · 点击投放';
   else if (tool === 'dyson' && entity) {
    const info = getDysonInfo(entity.id);
    label = info && info.progress >= 0.99
     ? `戴森云 · ${entity.name} · 点击${info.open ? '合拢集能' : '展开释放'}`
     : `${label} · ${entity.name}`;
   } else if (tool === 'particle' && entity) label += ` · ${entity.name}`;
   hud.textContent = label;
  }
  return true;
 }

 function select(next) {
  tool = next; down = null;
  preview.visible = false; line.visible = false; hud.hidden = !next;
  canvas.style.cursor = next ? 'crosshair' : '';
  clearSlingshotPreview();
 }

 function pointerDown(e) {
  if (!tool || e.button !== 0 || !aim(e.clientX, e.clientY)) return false;
  down = { time: performance.now(), id: e.pointerId };
  if (tool === 'slingshot') slingAnchor.copy(target);
  try { canvas.setPointerCapture(e.pointerId); } catch {}
  e.preventDefault(); e.stopImmediatePropagation();
  return true;
 }

 function pointerMove(e) {
  if (!tool) return false;
  aim(e.clientX, e.clientY);
  return true;
 }

 function pointerUp(e) {
  if (!tool || !down || down.id !== e.pointerId) return false;
  if (e.type === 'pointercancel') { down = null; line.visible = false; clearSlingshotPreview(); return true; }
  aim(e.clientX, e.clientY);
  if (tool === 'particle') {
   const energy = 1 + Math.min(3, (performance.now() - down.time) / 650);
   launchParticle(origin.clone(), target.clone(), { energy });
   onLaunch();
  } else if (tool === 'foil') {
   placeFoil(target.clone(), { tilt: getTilt() });
  } else if (tool === 'whitehole') {
   placeWhiteHole(target.clone());
  } else if (tool === 'dyson') {
   deployDyson(lastEntity, target.clone());
  } else if (tool === 'chrono') {
   placeChrono(target.clone(), { mode: getChronoMode() });
  } else if (tool === 'slingshot') {
   const vel = computeSlingshotVel(slingAnchor, target);
   if (vel.lengthSq() < 0.8) vel.set(16, 0, -6);
   launchSlingshot(slingAnchor.clone(), vel.clone());
   clearSlingshotPreview();
  } else {
   placePortal(target.clone(), camera.position.clone().sub(target).normalize());
  }
  down = null;
  line.visible = false;
  try { canvas.releasePointerCapture(e.pointerId); } catch {}
  return true;
 }

 function update() {
  if (down && tool === 'particle') {
   const e = 1 + Math.min(3, (performance.now() - down.time) / 650);
   hud.textContent = `光粒蓄能 ${e.toFixed(1)} · 松开发射`;
   ring.scale.setScalar(1.5 + e * .3);
  }
 }

 function reset() { select(null); }

 return {
  select, pointerDown, pointerMove, pointerUp, update, reset,
  get tool() { return tool; },
  dispose() {
   preview.removeFromParent();
   line.removeFromParent();
   ring.geometry.dispose();
   ring.material.dispose();
   lineGeometry.dispose();
   line.material.dispose();
   hud.remove();
  }
 };
}
