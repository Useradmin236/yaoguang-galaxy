// Astrophysics Wonders & Sci-Fi Megastructures for the Cosmic Sandbox:
// 1. 3D Quadrupole Gravitational Wave Ripples (black hole / kilonova / supernova)
// 2. Dyson Swarm / Dyson Rings around live stars (progressive assembly + collapse)
// 3. Chrono Fields (localized time dilation: slow-motion stasis or hyper-acceleration)

export function createSandboxWonders({
 THREE,
 parent,
 getEntities,
 isLowPower = () => false,
 onEvent = () => {},
 onAudio = () => {},
 onDysonCollapse = () => {}
}) {
 const root = new THREE.Group();
 root.name = 'Sandbox wonders';
 parent.add(root);

 // ==========================================================================
 // 1. QUADRUPOLE GRAVITATIONAL WAVE RIPPLES
 // ==========================================================================
 const gwWaves = [];
 const gwGeo = new THREE.RingGeometry(0.18, 1.0, 56, 1);
 gwGeo.rotateX(-Math.PI / 2);

 function createGwMaterial(colorA, colorB) {
  return new THREE.ShaderMaterial({
   transparent: true,
   depthWrite: false,
   side: THREE.DoubleSide,
   blending: THREE.AdditiveBlending,
   uniforms: {
    uProgress: { value: 0 },
    uTime: { value: 0 },
    uAmp: { value: 1 },
    uColorA: { value: new THREE.Color(...colorA) },
    uColorB: { value: new THREE.Color(...colorB) }
   },
   vertexShader: `
    varying vec2 vPos;
    void main(){
     vPos = position.xz;
     gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
   fragmentShader: `
    precision highp float;
    varying vec2 vPos;
    uniform float uProgress, uTime, uAmp;
    uniform vec3 uColorA, uColorB;
    void main(){
     float r = length(vPos);
     if (r > 1.0 || r < 0.04) discard;
     float theta = atan(vPos.y, vPos.x);
     float front = 0.76;
     float env = exp(-pow((r - front) / 0.16, 2.0));
     float trailEnv = exp(-pow((r - 0.50) / 0.18, 2.0)) * 0.52;
     float quad = 0.55 + 0.45 * cos(2.0 * theta - r * 14.0 + uTime * 6.5);
     float crests = pow(0.5 + 0.5 * sin((r - front) * 34.0), 1.7);
     float rings = smoothstep(0.86, 0.98, abs(sin(r * 22.0 - uTime * 4.0))) * 0.35;
     float alpha = (env * (0.45 + 0.55 * crests) + trailEnv + rings * env) * quad;
     alpha *= (1.0 - smoothstep(0.68, 1.0, uProgress)) * smoothstep(0.0, 0.08, uProgress);
     alpha *= clamp(uAmp * 0.78, 0.25, 1.25);
     vec3 col = mix(uColorA, uColorB, clamp(quad * 0.65 + (1.0 - uProgress) * 0.35, 0.0, 1.0));
     gl_FragColor = vec4(col * 1.25, clamp(alpha, 0.0, 0.92));
    }`
  });
 }

 function spawnGravitationalWave(pos, {
  amp = 1.0,
  maxRadius = 110,
  duration = 5.2,
  colorA = [0.36, 0.78, 1.0],
  colorB = [0.98, 0.76, 0.44]
 } = {}) {
  const mat = createGwMaterial(colorA, colorB);
  const mesh = new THREE.Mesh(gwGeo, mat);
  mesh.position.copy(pos);
  mesh.position.y += 0.12;
  mesh.renderOrder = 3;
  root.add(mesh);
  gwWaves.push({ mesh, mat, age: 0, duration, maxRadius: Math.max(45, maxRadius), amp });
  onAudio('gw', Math.min(1.3, amp));
 }

 // ==========================================================================
 // 2. DYSON SWARM / DYSON RINGS AROUND LIVE STARS
 // ==========================================================================
 const dysonSwarms = new Map(); // star.id -> swarm record
 const dysonRingGeo = new THREE.RingGeometry(0.88, 1.0, 96, 1);

 function createDysonRingMat(phaseOffset) {
  return new THREE.ShaderMaterial({
   transparent: true,
   depthWrite: false,
   side: THREE.DoubleSide,
   blending: THREE.AdditiveBlending,
   uniforms: {
    uTime: { value: 0 },
    uProgress: { value: 0 },
    uPhase: { value: phaseOffset }
   },
   vertexShader: `
    varying vec2 vPos;
    void main(){
     vPos = position.xy;
     gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
   fragmentShader: `
    precision highp float;
    varying vec2 vPos;
    uniform float uTime, uProgress, uPhase;
    void main(){
     float ang = fract((atan(vPos.y, vPos.x) / 6.2831853) + 1.0 + uPhase);
     float buildMask = 1.0 - smoothstep(max(0.01, uProgress - 0.06), uProgress + 0.01, ang);
     if (buildMask <= 0.005) discard;
     float r = length(vPos);
     float radialEdge = smoothstep(0.88, 0.915, r) * (1.0 - smoothstep(0.975, 1.0, r));
     // Segmented collector panels + energy conduit pulse
     float seg = smoothstep(0.14, 0.28, abs(sin(ang * 144.0)));
     float pulse = 0.65 + 0.35 * sin(ang * 25.1327 - uTime * 3.8 + uPhase * 6.2831);
     float buildTip = exp(-pow((ang - uProgress) / 0.038, 2.0)) * step(uProgress, 0.995);
     vec3 baseCol = mix(vec3(0.32, 0.88, 1.0), vec3(1.0, 0.80, 0.36), 0.45 + 0.55 * pulse);
     vec3 col = baseCol * (0.92 + 0.52 * seg) + vec3(1.3, 1.22, 0.95) * buildTip * 1.4;
     float alpha = radialEdge * buildMask * (0.56 + 0.44 * seg) + buildTip * 0.72;
     gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.96));
    }`
  });
 }

 function deployDysonSwarm(starEntity) {
  if (!starEntity || !starEntity.alive) return { ok: false, reason: 'no-star' };
  const existing = dysonSwarms.get(starEntity.id);
  if (existing) {
   existing.progress = Math.min(1, existing.progress + 0.35);
   onAudio('dyson', 0.85);
   onEvent(
    '☉ 戴森云扩建提速',
    `${starEntity.name} 戴森云装配进度推进至 ${Math.round(existing.progress * 100)}%`,
    'info'
   );
   return { ok: true, id: starEntity.id, progress: existing.progress, boosted: true };
  }

  const group = new THREE.Group();
  group.position.copy(starEntity.pos);
  root.add(group);

  const ringConfigs = [
   { scale: 1.95, rx: Math.PI / 2 + 0.24, rz: 0.12, speed: 0.42, phase: 0.0 },
   { scale: 2.38, rx: Math.PI / 2 - 0.52, rz: 0.78, speed: -0.31, phase: 0.33 },
   { scale: 2.82, rx: Math.PI / 2 + 0.74, rz: -0.62, speed: 0.24, phase: 0.67 }
  ];
  const rings = ringConfigs.map(cfg => {
   const mat = createDysonRingMat(cfg.phase);
   const mesh = new THREE.Mesh(dysonRingGeo, mat);
   mesh.rotation.set(cfg.rx, 0, cfg.rz);
   mesh.renderOrder = 4;
   group.add(mesh);
   return { mesh, mat, cfg };
  });

  // Single-draw-call swarm collector nodes (adaptive density for low-power/mobile)
  const count = isLowPower() ? 150 : 340;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const orbitData = new Float32Array(count * 4); // rMult, inc, asc, phase
  for (let i = 0; i < count; i++) {
   const rMult = 1.75 + Math.random() * 1.45;
   const inc = (Math.random() - 0.5) * Math.PI * 0.86;
   const asc = Math.random() * Math.PI * 2;
   const phase = Math.random() * Math.PI * 2;
   orbitData[i * 4] = rMult;
   orbitData[i * 4 + 1] = inc;
   orbitData[i * 4 + 2] = asc;
   orbitData[i * 4 + 3] = phase;
   const gold = Math.random() > 0.38;
   colors[i * 3] = gold ? 1.0 : 0.45;
   colors[i * 3 + 1] = gold ? 0.82 : 0.92;
   colors[i * 3 + 2] = gold ? 0.38 : 1.0;
  }
  const swarmGeo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  swarmGeo.setAttribute('position', posAttr);
  swarmGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const swarmMat = new THREE.PointsMaterial({
   size: isLowPower() ? 0.56 : 0.74,
   vertexColors: true,
   transparent: true,
   opacity: 0.94,
   depthWrite: false,
   blending: THREE.AdditiveBlending
  });
  const swarmPoints = new THREE.Points(swarmGeo, swarmMat);
  swarmPoints.renderOrder = 4;
  group.add(swarmPoints);

  const rec = {
   starId: starEntity.id,
   starName: starEntity.name,
   group,
   rings,
   swarmPoints,
   swarmGeo,
   swarmMat,
   posAttr,
   orbitData,
   count,
   progress: 0.08,
   age: 0,
   completedAnnounced: false
  };
  dysonSwarms.set(starEntity.id, rec);
  onAudio('dyson', 1.0);
  onEvent(
   '☉ 戴森云工程启动',
   `已围绕 ${starEntity.name} 部署 3 层集能环带与 ${count} 座反光帆阵，开始汲取恒星辐射能`,
   'info'
  );
  return { ok: true, id: starEntity.id, progress: rec.progress };
 }

 function disposeDysonRecord(rec) {
  rec.group.removeFromParent();
  for (const r of rec.rings) r.mat.dispose();
  rec.swarmGeo.dispose();
  rec.swarmMat.dispose();
 }

 // ==========================================================================
 // 3. CHRONO FIELDS (LOCALIZED TIME DILATION BUBBLES)
 // ==========================================================================
 const chronoFields = [];
 const chronoSphereGeo = new THREE.SphereGeometry(1, 36, 24);
 const chronoRingGeo = new THREE.RingGeometry(0.95, 1.0, 64);
 chronoRingGeo.rotateX(-Math.PI / 2);

 function createChronoMaterial(isFast) {
  return new THREE.ShaderMaterial({
   transparent: true,
   depthWrite: false,
   side: THREE.DoubleSide,
   blending: THREE.AdditiveBlending,
   uniforms: {
    uTime: { value: 0 },
    uFast: { value: isFast ? 1.0 : 0.0 }
   },
   vertexShader: `
    varying vec3 vNormal, vWorld, vLocal;
    void main(){
     vLocal = normalize(position);
     vNormal = normalize(mat3(modelMatrix) * normal);
     vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
     gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
    }`,
   fragmentShader: `
    precision highp float;
    varying vec3 vNormal, vWorld, vLocal;
    uniform float uTime, uFast;
    void main(){
     vec3 V = normalize(cameraPosition - vWorld);
     float ndv = abs(dot(normalize(vNormal), V));
     float fres = pow(1.0 - ndv, 3.35);
     float dir = mix(-1.0, 1.0, uFast);
     float wave = 0.5 + 0.5 * sin(vLocal.y * 16.0 - uTime * (2.0 + uFast * 3.6) * dir);
     float meridians = smoothstep(0.94, 0.995, abs(sin(atan(vLocal.z, vLocal.x) * 6.0 + uTime * 0.45 * dir))) * (0.35 + 0.65 * fres);
     vec3 slowCol = mix(vec3(0.24, 0.66, 1.0), vec3(0.62, 0.46, 1.0), wave);
     vec3 fastCol = mix(vec3(1.0, 0.68, 0.24), vec3(1.0, 0.92, 0.52), wave);
     vec3 col = mix(slowCol, fastCol, uFast);
     float alpha = fres * 0.40 + wave * 0.025 + meridians * 0.075;
     gl_FragColor = vec4(col * 0.95, clamp(alpha, 0.0, 0.52));
    }`
  });
 }

 function placeChronoField(pos, { mode = 'slow', radius = 19.5 } = {}) {
  if (chronoFields.length >= 3) {
   const oldest = chronoFields.shift();
   oldest.group.removeFromParent();
   oldest.mat.dispose();
   oldest.ringMat.dispose();
  }
  const isFast = mode === 'fast';
  const timeScale = isFast ? 2.6 : 0.16;
  const group = new THREE.Group();
  group.position.copy(pos);
  root.add(group);

  const mat = createChronoMaterial(isFast);
  const sphere = new THREE.Mesh(chronoSphereGeo, mat);
  sphere.scale.setScalar(radius);
  sphere.renderOrder = 4;
  group.add(sphere);

  const ringMat = new THREE.MeshBasicMaterial({
   color: isFast ? 0xffbe55 : 0x62b4ff,
   transparent: true,
   opacity: 0.42,
   side: THREE.DoubleSide,
   depthWrite: false,
   blending: THREE.AdditiveBlending
  });
  const eqRing = new THREE.Mesh(chronoRingGeo, ringMat);
  eqRing.scale.setScalar(radius * 1.02);
  group.add(eqRing);

  const rec = {
   pos: pos.clone(),
   mode: isFast ? 'fast' : 'slow',
   timeScale,
   radius,
   group,
   sphere,
   eqRing,
   mat,
   ringMat,
   age: 0
  };
  chronoFields.push(rec);
  onAudio(isFast ? 'chrono-fast' : 'chrono-slow', 1.0);
  onEvent(
   isFast ? '⏳ 时空加速场展开' : '⏳ 时空滞留场展开',
   isFast
    ? `半径 ${radius.toFixed(0)} 区域进入 ${timeScale}× 时间跃迁加速`
    : `半径 ${radius.toFixed(0)} 区域进入 ${timeScale}× 相对论时间减速`,
   'info'
  );
  return rec;
 }

 function timeScaleAt(pos) {
  if (!chronoFields.length || !pos) return 1.0;
  let scale = 1.0;
  for (let i = 0; i < chronoFields.length; i++) {
   const cf = chronoFields[i];
   const dx = pos.x - cf.pos.x;
   const dy = pos.y - cf.pos.y;
   const dz = pos.z - cf.pos.z;
   const d2 = dx * dx + dy * dy + dz * dz;
   const r2 = cf.radius * cf.radius;
   if (d2 >= r2) continue;
   const d = Math.sqrt(d2);
   // Smooth transition over the outer 22% shell to preserve numerical stability
   const t = 1 - Math.min(1, Math.max(0, (d - cf.radius * 0.78) / (cf.radius * 0.22)));
   const smooth = t * t * (3 - 2 * t);
   const local = 1 + (cf.timeScale - 1) * smooth;
   scale *= local;
  }
  return Math.max(0.08, Math.min(3.5, scale));
 }

 // ==========================================================================
 // UPDATE & LIFECYCLE
 // ==========================================================================
 function update(simDt, realDt) {
  // 1. Gravitational waves
  for (let i = gwWaves.length - 1; i >= 0; i--) {
   const w = gwWaves[i];
   w.age += Math.max(realDt, 0.004);
   const p = w.age / w.duration;
   if (p >= 1) {
    w.mesh.removeFromParent();
    w.mat.dispose();
    gwWaves.splice(i, 1);
    continue;
   }
   w.mat.uniforms.uProgress.value = p;
   w.mat.uniforms.uTime.value = w.age;
   // Scale mesh dynamically with expanding wavefront to avoid full-screen transparent overdraw
   w.mesh.scale.setScalar(Math.max(10, w.maxRadius * (0.18 + 0.85 * p)));
  }

  // 2. Dyson swarms
  if (dysonSwarms.size > 0) {
   const entities = getEntities();
   const byId = new Map();
   for (let i = 0; i < entities.length; i++) byId.set(entities[i].id, entities[i]);

   for (const [starId, rec] of Array.from(dysonSwarms.entries())) {
    const star = byId.get(starId);
    if (!star || !star.alive) {
     const lastPos = rec.group.position.clone();
     disposeDysonRecord(rec);
     dysonSwarms.delete(starId);
     onDysonCollapse(rec.starName, lastPos);
     continue;
    }
    rec.age += realDt;
    const prevProg = rec.progress;
    rec.progress = Math.min(1, rec.progress + realDt * 0.11);
    if (prevProg < 1 && rec.progress >= 1 && !rec.completedAnnounced) {
     rec.completedAnnounced = true;
     onEvent('☉ 戴森云全面竣工', `${star.name} 已进入卡尔达肖夫 II 型恒星能量捕获态`, 'info');
    }
    rec.group.position.copy(star.pos);
    const baseR = Math.max(2.2, star.radius);
    for (let k = 0; k < rec.rings.length; k++) {
     const r = rec.rings[k];
     r.mesh.scale.setScalar(baseR * r.cfg.scale);
     r.mesh.rotation.y += realDt * r.cfg.speed;
     r.mat.uniforms.uTime.value = rec.age;
     r.mat.uniforms.uProgress.value = rec.progress;
    }

    const activeCount = Math.max(8, Math.floor(rec.count * rec.progress));
    const arr = rec.posAttr.array;
    const od = rec.orbitData;
    for (let i = 0; i < rec.count; i++) {
     if (i >= activeCount) {
      arr[i * 3] = 0; arr[i * 3 + 1] = 0; arr[i * 3 + 2] = 0;
      continue;
     }
     const r = baseR * od[i * 4];
     const inc = od[i * 4 + 1];
     const asc = od[i * 4 + 2];
     const ang = od[i * 4 + 3] + rec.age * (0.55 + (i % 7) * 0.09);
     const x0 = Math.cos(ang) * r;
     const z0 = Math.sin(ang) * r;
     const y1 = -z0 * Math.sin(inc);
     const z1 = z0 * Math.cos(inc);
     const cA = Math.cos(asc), sA = Math.sin(asc);
     arr[i * 3] = x0 * cA - z1 * sA;
     arr[i * 3 + 1] = y1;
     arr[i * 3 + 2] = x0 * sA + z1 * cA;
    }
    rec.posAttr.needsUpdate = true;
   }
  }

  // 3. Chrono fields
  for (let i = 0; i < chronoFields.length; i++) {
   const cf = chronoFields[i];
   cf.age += realDt;
   cf.mat.uniforms.uTime.value = cf.age;
   cf.eqRing.rotation.z += realDt * (cf.mode === 'fast' ? 0.9 : -0.25);
  }
 }

 function reset() {
  while (gwWaves.length) {
   const w = gwWaves.pop();
   w.mesh.removeFromParent();
   w.mat.dispose();
  }
  for (const rec of dysonSwarms.values()) disposeDysonRecord(rec);
  dysonSwarms.clear();
  while (chronoFields.length) {
   const cf = chronoFields.pop();
   cf.group.removeFromParent();
   cf.mat.dispose();
   cf.ringMat.dispose();
  }
 }

 function getState() {
  return {
   gwWaves: gwWaves.length,
   dysonSwarms: Array.from(dysonSwarms.values()).map(r => ({
    starId: r.starId,
    starName: r.starName,
    progress: +r.progress.toFixed(2)
   })),
   chronoFields: chronoFields.map(c => ({
    pos: [c.pos.x, c.pos.y, c.pos.z],
    mode: c.mode,
    radius: c.radius,
    timeScale: c.timeScale
   }))
  };
 }

 function dispose() {
  reset();
  gwGeo.dispose();
  dysonRingGeo.dispose();
  chronoSphereGeo.dispose();
  chronoRingGeo.dispose();
  root.removeFromParent();
 }

 return {
  spawnGravitationalWave,
  deployDysonSwarm,
  placeChronoField,
  timeScaleAt,
  hasChronoFields: () => chronoFields.length > 0,
  update,
  reset,
  getState,
  dispose
 };
}
