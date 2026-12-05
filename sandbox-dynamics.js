// Velocity Verlet, collision evolution and visual ejecta stepping.
// Runtime owns camera/selection and receives explicit event/visual callbacks.
export function createSandboxDynamics(runtime){
 const {MAX_DEBRIS, THREE, announceEvent, applyBlastImpulse, attachOrBoostDebrisRing, baseBhRadius, bhVisualScale, computeAccelerations, condenseImpactMoonlet, config, criticalSpinFor, dColAttr, dHeat, dHeatAttr, dLife, dLifeAttr, dMaxLife, dPos, dPosAttr, dSizeAttr, dVel, drag, equilibriumTempAt, followBody, gUnit, hideEntityVisual, isCompactKind, isLightKind, pairCooldowns, rand, rocheRadiusFor, segmentMinDistSq, selectEntity, singularityDef, spawnDebris, spawnShockwave, spawnSingleEntity, stats, stellarRocheRadius, stripToChthonianCore, syncBhMassSliderBounds, triggerBulletTime, triggerGravityWave, triggerPhenomenon, typeCounters, unlockEgg, unlockedEggs, vA, vB, vC, vD, vUp}=runtime;
 function classic_triggerSupernovaAt(pos, vel, {
  totalMass = 8.0,
  title = '极超新星大爆炸',
  detail = '恒星核心剧烈坍缩，激波横扫星系',
  spawnRemnant = true
 } = {}) {
  stats.supernovae++;

  // 1,050 multi-shell plasma ejecta: electric cyan outer ionization shell + molten gold core
  const count = 1050;
  for (let i = 0; i < count; i++) {
   const theta = rand() * Math.PI * 2;
   const u = rand() * 2 - 1;
   const s = Math.sqrt(Math.max(0, 1 - u * u));
   const dx = Math.cos(theta) * s;
   const dy = u;
   const dz = Math.sin(theta) * s;
   const outerShell = i < count * 0.58;
   const rOff = (outerShell ? 2.6 : 1.2) + rand() * 2.4;
   const spd = outerShell ? (14 + rand() * 18) : (5 + rand() * 11);
   const col = outerShell
    ? (rand() < 0.72 ? [0.48, 0.84, 1.0] : [0.85, 0.96, 1.0])
    : (rand() < 0.6 ? [1.0, 0.68, 0.24] : [1.0, 0.36, 0.14]);
   spawnDebris(
    pos.x + dx * rOff, pos.y + dy * rOff, pos.z + dz * rOff,
    vel.x + dx * spd, vel.y + dy * spd * 0.85, vel.z + dz * spd,
    col[0], col[1], col[2],
    1.5 + Math.pow(rand(), 1.4) * 3.1,
    0.72 + rand() * 0.28,
    24 + rand() * 22,
    outerShell ? 1 : 0
   );
  }

  // Triple layered shockwave shells (equatorial + two oblique ionization rings)
  spawnShockwave(pos, {
   maxRadius: 56, flashSize: 48, dur: 3.4,
   colorA: [0.86, 0.96, 1.0], colorB: [0.34, 0.72, 1.0],
   tiltX: Math.PI * 0.5, tiltZ: 0
  });
  spawnShockwave(pos, {
   maxRadius: 42, flashSize: 34, dur: 2.8,
   colorA: [1.0, 0.94, 0.78], colorB: [1.0, 0.48, 0.16],
   tiltX: Math.PI * 0.24, tiltZ: 0.6
  });
  spawnShockwave(pos, {
   maxRadius: 34, flashSize: 22, dur: 2.3,
   colorA: [0.76, 0.86, 1.0], colorB: [0.68, 0.42, 1.0],
   tiltX: Math.PI * 0.72, tiltZ: -0.5
  });

  // Real physical blast impulse pushing surrounding worlds outward!
  applyBlastImpulse(pos, 18.5, 130);
  triggerGravityWave(pos, 0.75);

  runtime.bloomSurge = Math.min(0.55, runtime.bloomSurge + 0.36);
  runtime.rippleSurge = Math.min(0.92, runtime.rippleSurge + 0.62);
  triggerBulletTime(1.9, 0.15);

  let remnantNote = '';
  if (spawnRemnant && runtime.sim && !config.conservation) {
   if (totalMass >= 12.5) {
    const bhM = Math.max(5.5, +(totalMass * 0.48).toFixed(1));
    const rem = spawnSingleEntity('bh', pos, vel, {
     mass: bhM,
     radius: baseBhRadius * bhVisualScale(bhM),
     name: `新生黑洞 #${++typeCounters.remBh || (typeCounters.remBh = 1)}`,
     initialFlare: 1.5
    });
    if (rem) remnantNote = `，中心坍缩诞生 ${rem.name}（${bhM} M☉）`;
   } else {
    const rem = spawnSingleEntity('neutron', pos, vel, {
     mass: 2.4,
     radius: 1.35,
     name: `新生脉冲星 #${++typeCounters.remNs || (typeCounters.remNs = 1)}`,
     initialFlare: 1.4
    });
    if (rem) remnantNote = `，核心坍缩留下 ${rem.name}`;
   }
  }

  announceEvent(title, `${detail}${remnantNote}`, 'supernova', +(totalMass * 95).toFixed(1));
 }

 function classic_handleStarStarCollision(a, b) {
  if (!a.alive || !b.alive || !runtime.sim) return;
  stats.impacts++;
  const totalMass = a.mass + b.mass;
  const relSpeed = a.vel.distanceTo(b.vel);
  const cmPos = a.pos.clone().multiplyScalar(a.mass).addScaledVector(b.pos, b.mass).divideScalar(totalMass);
  const cmVel = a.vel.clone().multiplyScalar(a.mass).addScaledVector(b.vel, b.mass).divideScalar(totalMass);

  if (relSpeed >= 9.5 || totalMass >= 13.5) {
   // Hypervelocity or super-Chandrasekhar collision -> Twin-Star Hypernova!
   hideEntityVisual(a);
   hideEntityVisual(b);
   a.status = 'supernova';
   b.status = 'supernova';
   triggerSupernovaAt(cmPos, cmVel, {
    totalMass,
    title: '双星对撞 · 极超新星爆发',
    detail: `${a.name} × ${b.name} 剧烈撞击引发核失控大爆炸`,
    spawnRemnant: true
   });
  } else {
   // Gentle merger -> Blazing Blue Straggler Star!
   stats.starMergers++;
   const survivor = (a.id === 'yaoguang' || (b.id !== 'yaoguang' && a.mass >= b.mass)) ? a : b;
   const absorbed = survivor === a ? b : a;
   hideEntityVisual(absorbed);
   absorbed.status = 'merged';

   survivor.pos.copy(cmPos);
   survivor.vel.copy(cmVel);
   survivor.mass = totalMass;
   survivor.targetRadius = Math.min(8.8, Math.cbrt(Math.pow(survivor.radius, 3) + Math.pow(absorbed.radius, 3)));
   survivor.flare = 1.6;

   for (let i = 0; i < 480; i++) {
    const theta = rand() * Math.PI * 2;
    const u = rand() * 2 - 1;
    const s = Math.sqrt(Math.max(0, 1 - u * u));
    const dx = Math.cos(theta) * s, dy = u, dz = Math.sin(theta) * s;
    const spd = 6 + rand() * 14;
    spawnDebris(
     cmPos.x + dx * survivor.radius, cmPos.y + dy * survivor.radius, cmPos.z + dz * survivor.radius,
     cmVel.x + dx * spd, cmVel.y + dy * spd * 0.7, cmVel.z + dz * spd,
     0.64, 0.88, 1.0, 1.4 + rand() * 2.4, 0.82 + rand() * 0.18, 18 + rand() * 16, 1
    );
   }
   spawnShockwave(cmPos, {
    maxRadius: 34, flashSize: 32, dur: 2.6,
    colorA: [0.85, 0.96, 1.0], colorB: [0.42, 0.74, 1.0]
   });
   runtime.bloomSurge = Math.min(0.48, runtime.bloomSurge + 0.28);
   triggerBulletTime(1.5, 0.2);
   announceEvent('双星合并 · 蓝离散巨星', `${survivor.name} 吞并 ${absorbed.name}（总质量 ${totalMass.toFixed(1)} M☉）`, 'stellar', +(totalMass * 32).toFixed(1));
  }
 }

 function classic_handleStellarTDE(st, bh) {
  if (!st.alive || !bh.alive || !runtime.sim) return;
  stats.stellarTdes++;
  stats.disrupted++;
  hideEntityVisual(st);
  st.status = 'disrupted';

  const gained = st.mass * 0.65;
  const prevBhMass = bh.mass;
  bh.mass += gained;
  bh.vel.multiplyScalar(prevBhMass).addScaledVector(st.vel, gained).divideScalar(bh.mass);
  bh.targetRadius = baseBhRadius * bhVisualScale(bh.mass);
  if (bh.id === (singularityDef?.id || 'guixu')) {
   config.bhMass = bh.mass;
   syncBhMassSliderBounds();
  }

  vA.copy(bh.pos).sub(st.pos);
  const dist = Math.max(vA.length(), 2);
  vA.divideScalar(dist);
  vB.crossVectors(vA, vUp);
  if (vB.lengthSq() < 1e-4) vB.set(1, 0, 0);
  else vB.normalize();
  vC.crossVectors(vB, vA).normalize();

  const relVel = st.vel.clone().sub(bh.vel);
  const tangSign = relVel.dot(vB) >= 0 ? 1 : -1;
  const tangDir = vB.clone().multiplyScalar(tangSign);
  const vCirc = Math.sqrt((Math.abs(gUnit()) * bh.mass) / Math.max(dist, 9));

  // 950 blazing blue-white -> golden superheated stellar accretion spiral particles
  const count = 950;
  const stretchL = st.radius * 3.2;
  const isRed = st.subType === 'star-red';
  for (let i = 0; i < count; i++) {
   const along = (rand() * 2 - 1) * stretchL;
   const normAlong = along / stretchL;
   const ang = rand() * Math.PI * 2;
   const rad = Math.pow(rand(), 0.55) * st.radius * 0.78;
   const px = st.pos.x + vA.x * along + (tangDir.x * Math.cos(ang) + vC.x * Math.sin(ang)) * rad;
   const py = st.pos.y + vA.y * along + (vC.y * Math.sin(ang) + (rand() - 0.5) * 0.8) * rad * 0.7;
   const pz = st.pos.z + vA.z * along + (tangDir.z * Math.cos(ang) + vC.z * Math.sin(ang)) * rad;

   const orbitalV = vCirc * (0.74 + normAlong * 0.30 + (rand() - 0.5) * 0.16);
   const radialBias = normAlong * vCirc * 0.24;
   const scatter = 2.2;
   const vx = bh.vel.x + relVel.x * 0.32 + tangDir.x * orbitalV + vA.x * radialBias + (rand() - 0.5) * scatter;
   const vy = bh.vel.y + relVel.y * 0.32 + (rand() - 0.5) * scatter * 0.8;
   const vz = bh.vel.z + relVel.z * 0.32 + tangDir.z * orbitalV + vA.z * radialBias + (rand() - 0.5) * scatter;

   const col = isRed
    ? [1.0, 0.48 + rand() * 0.32, 0.16]
    : (normAlong > 0 ? [1.0, 0.78, 0.38] : [0.56, 0.86, 1.0]);
   spawnDebris(px, py, pz, vx, vy, vz, col[0], col[1], col[2], 1.5 + Math.pow(rand(), 1.4) * 3.0, 0.72 + rand() * 0.28, 30 + rand() * 24, 1);
  }

  spawnShockwave(st.pos, {
   maxRadius: 44, flashSize: 42, dur: 3.0,
   colorA: [0.92, 0.97, 1.0], colorB: [1.0, 0.58, 0.20]
  });
  spawnShockwave(bh.pos, {
   maxRadius: 34, flashSize: 28, dur: 2.5,
   colorA: [1.0, 0.90, 0.65], colorB: [0.95, 0.40, 0.14],
   tiltX: Math.PI * 0.22, tiltZ: 0.4
  });

  applyBlastImpulse(st.pos, 10.5, 95);
  triggerGravityWave(bh.pos, 0.68);
  bh.flare = 2.1;
  runtime.bloomSurge = Math.min(0.52, runtime.bloomSurge + 0.34);
  runtime.rippleSurge = Math.min(0.95, runtime.rippleSurge + 0.72);
  triggerBulletTime(1.9, 0.16);
  announceEvent('恒星潮汐撕裂 · 伽马暴', `${st.name} 被 ${bh.name} 彻底撕碎吞噬，黑洞质量跃升至 ${bh.mass.toFixed(1)} M☉`, 'supernova', +(st.mass * 80).toFixed(1));
 }

 function classic_handleBlackHoleMerger(a, b) {
  if (!a.alive || !b.alive || !runtime.sim) return;
  stats.bhMergers++;
  stats.impacts++;

  const guixuId = singularityDef?.id || 'guixu';
  const survivor = (a.id === guixuId || (b.id !== guixuId && a.mass >= b.mass)) ? a : b;
  const absorbed = survivor === a ? b : a;
  const rawTotal = a.mass + b.mass;
  const radiatedMass = rawTotal * 0.05; // 5% mass-energy radiated as gravitational waves!
  const finalMass = rawTotal - radiatedMass;

  const cmPos = a.pos.clone().multiplyScalar(a.mass).addScaledVector(b.pos, b.mass).divideScalar(rawTotal);
  const cmVel = a.vel.clone().multiplyScalar(a.mass).addScaledVector(b.vel, b.mass).divideScalar(rawTotal);
  // Subtle relativistic gravitational-wave recoil kick
  cmVel.x += (rand() - 0.5) * 1.8;
  cmVel.z += (rand() - 0.5) * 1.8;

  hideEntityVisual(absorbed);
  absorbed.status = 'merged';

  survivor.pos.copy(cmPos);
  survivor.vel.copy(cmVel);
  survivor.mass = finalMass;
  survivor.targetRadius = baseBhRadius * bhVisualScale(finalMass);
  survivor.radius = survivor.targetRadius;
  survivor.flare = 2.2;

  if (survivor.id === guixuId) {
   config.bhMass = finalMass;
   syncBhMassSliderBounds();
  }

  // 540 relativistic photon-ring & violet-gold gravitational wave ejecta sparks
  for (let i = 0; i < 540; i++) {
   const ang = rand() * Math.PI * 2;
   const elev = (rand() - 0.5) * 0.7;
   const dx = Math.cos(ang) * Math.cos(elev), dy = Math.sin(elev), dz = Math.sin(ang) * Math.cos(elev);
   const spd = 8 + rand() * 19;
   const violet = i % 3 === 0;
   spawnDebris(
    cmPos.x + dx * survivor.radius * 2.2, cmPos.y + dy * survivor.radius * 2.2, cmPos.z + dz * survivor.radius * 2.2,
    cmVel.x + dx * spd, cmVel.y + dy * spd * 0.6, cmVel.z + dz * spd,
    violet ? 0.78 : 1.0, violet ? 0.62 : 0.80, violet ? 1.0 : 0.42,
    1.4 + rand() * 2.6, 0.78 + rand() * 0.22, 18 + rand() * 16, 2
   );
  }

  spawnShockwave(cmPos, {
   maxRadius: 64, flashSize: 40, dur: 3.4,
   colorA: [0.94, 0.86, 1.0], colorB: [0.58, 0.44, 1.0]
  });
  spawnShockwave(cmPos, {
   maxRadius: 46, flashSize: 32, dur: 2.6,
   colorA: [1.0, 0.90, 0.68], colorB: [0.96, 0.52, 0.22],
   tiltX: Math.PI * 0.34, tiltZ: 0.5
  });

  triggerGravityWave(cmPos, 1.15);
  runtime.bloomSurge = Math.min(0.50, runtime.bloomSurge + 0.32);
  runtime.rippleSurge = Math.min(1.0, runtime.rippleSurge + 0.88);
  triggerBulletTime(1.85, 0.16);
  announceEvent('双黑洞并合 · 引力波铃振', `${a.name} × ${b.name} 融为 ${finalMass.toFixed(1)} M☉ 巨型奇点（${radiatedMass.toFixed(1)} M☉ 化作时空涟漪）`, 'gw', +(radiatedMass * 180).toFixed(1));
 }

 function classic_handleKilonova(a, b) {
  if (!a.alive || !b.alive || !runtime.sim) return;
  stats.kilonovae++;
  stats.impacts++;
  const totalMass = a.mass + b.mass;
  const cmPos = a.pos.clone().multiplyScalar(a.mass).addScaledVector(b.pos, b.mass).divideScalar(totalMass);
  const cmVel = a.vel.clone().multiplyScalar(a.mass).addScaledVector(b.vel, b.mass).divideScalar(totalMass);

  hideEntityVisual(a);
  hideEntityVisual(b);
  a.status = 'kilonova';
  b.status = 'kilonova';

  // 850 violet-magenta-gold r-process heavy-element ejecta
  for (let i = 0; i < 850; i++) {
   const theta = rand() * Math.PI * 2;
   const u = rand() * 2 - 1;
   const s = Math.sqrt(Math.max(0, 1 - u * u));
   const dx = Math.cos(theta) * s, dy = u, dz = Math.sin(theta) * s;
   const spd = 9 + rand() * 19;
   const gold = rand() < 0.42;
   spawnDebris(
    cmPos.x + dx * 2, cmPos.y + dy * 2, cmPos.z + dz * 2,
    cmVel.x + dx * spd, cmVel.y + dy * spd * 0.8, cmVel.z + dz * spd,
    gold ? 1.0 : 0.78, gold ? 0.78 : 0.44, gold ? 0.34 : 1.0,
    1.5 + rand() * 2.8, 0.80 + rand() * 0.20, 24 + rand() * 20, 2
   );
  }

  spawnShockwave(cmPos, {
   maxRadius: 52, flashSize: 44, dur: 3.1,
   colorA: [0.95, 0.82, 1.0], colorB: [0.66, 0.34, 1.0]
  });
  spawnShockwave(cmPos, {
   maxRadius: 36, flashSize: 30, dur: 2.4,
   colorA: [1.0, 0.88, 0.56], colorB: [0.96, 0.46, 0.28],
   tiltX: Math.PI * 0.25, tiltZ: 0.4
  });

  applyBlastImpulse(cmPos, 14, 105);
  triggerGravityWave(cmPos, 0.95);
  runtime.bloomSurge = Math.min(0.54, runtime.bloomSurge + 0.36);
  runtime.rippleSurge = Math.min(0.95, runtime.rippleSurge + 0.78);
  triggerBulletTime(1.85, 0.16);

  const bhM = Math.max(3.6, +(totalMass * 0.88).toFixed(1));
  const rem = spawnSingleEntity('bh', cmPos, cmVel, {
   mass: bhM,
   radius: baseBhRadius * bhVisualScale(bhM),
   name: `千新星黑洞 #${++typeCounters.remKn || (typeCounters.remKn = 1)}`,
   initialFlare: 1.7
  });
  announceEvent('千新星爆发 · Kilonova', `${a.name} × ${b.name} 紫金重元素爆闪，坍缩为 ${rem?.name || '新生黑洞'}`, 'gw', +(totalMass * 120).toFixed(1));
 }

 function classic_handleNeutronBlackHole(ns, bh) {
  if (!ns.alive || !bh.alive || !runtime.sim) return;
  stats.impacts++;
  stats.disrupted++;
  hideEntityVisual(ns);
  ns.status = 'disrupted';

  const gain = ns.mass * 0.9;
  const prevM = bh.mass;
  bh.mass += gain;
  bh.vel.multiplyScalar(prevM).addScaledVector(ns.vel, gain).divideScalar(bh.mass);
  bh.targetRadius = baseBhRadius * bhVisualScale(bh.mass);
  if (bh.id === (singularityDef?.id || 'guixu')) {
   config.bhMass = bh.mass;
   syncBhMassSliderBounds();
  }

  for (let i = 0; i < 450; i++) {
   const ang = rand() * Math.PI * 2;
   const dx = Math.cos(ang), dy = (rand() - 0.5) * 0.6, dz = Math.sin(ang);
   const spd = 7 + rand() * 14;
   spawnDebris(
    ns.pos.x + dx * 2, ns.pos.y + dy * 2, ns.pos.z + dz * 2,
    bh.vel.x + dx * spd, bh.vel.y + dy * spd, bh.vel.z + dz * spd,
    0.58, 0.82, 1.0, 1.3 + rand() * 2.2, 0.85, 18 + rand() * 14, 1
   );
  }
  spawnShockwave(ns.pos, { maxRadius: 34, flashSize: 30, dur: 2.4, colorA: [0.80, 0.94, 1.0], colorB: [0.56, 0.42, 1.0] });
  triggerGravityWave(bh.pos, 0.72);
  bh.flare = 1.9;
  runtime.bloomSurge = Math.min(0.46, runtime.bloomSurge + 0.26);
  runtime.rippleSurge = Math.min(0.90, runtime.rippleSurge + 0.62);
  triggerBulletTime(1.5, 0.2);
  announceEvent('脉冲星坠入视界', `${ns.name} 被 ${bh.name} 吞噬，激起高频引力波涟漪`, 'gw', +(ns.mass * 90).toFixed(1));
 }

 function classic_disruptPlanetTDE(p, attractor) {
  if (!p.alive || !runtime.sim) return;
  hideEntityVisual(p);
  p.status = 'disrupted';
  stats.disrupted++;

  const bh = attractor || runtime.sim.bh;
  vA.copy(bh.pos).sub(p.pos);
  const dist = Math.max(vA.length(), 1);
  vA.divideScalar(dist);
  vB.crossVectors(vA, vUp);
  if (vB.lengthSq() < 1e-4) vB.set(1, 0, 0);
  else vB.normalize();
  vC.crossVectors(vB, vA).normalize();

  const count = p.kind === 'comet' ? 220 : 680;
  const stretchL = Math.max(p.radius, 1.4) * 2.95;
  const baseR = p.color.r, baseG = p.color.g, baseB = p.color.b;
  const vCirc = Math.sqrt((Math.abs(gUnit()) * bh.mass) / Math.max(dist, 8));
  const relVel = p.vel.clone().sub(bh.vel);
  const tangSign = relVel.dot(vB) >= 0 ? 1 : -1;
  const tangDir = vB.clone().multiplyScalar(tangSign);

  for (let i = 0; i < count; i++) {
   const along = (rand() * 2 - 1) * stretchL;
   const ang = rand() * Math.PI * 2;
   const rad = Math.pow(rand(), 0.55) * p.radius * 0.72;
   const px = p.pos.x + vA.x * along + (tangDir.x * Math.cos(ang) + vC.x * Math.sin(ang)) * rad;
   const py = p.pos.y + vA.y * along + (vC.y * Math.sin(ang) + (rand() - 0.5) * 0.6) * rad * 0.7;
   const pz = p.pos.z + vA.z * along + (tangDir.z * Math.cos(ang) + vC.z * Math.sin(ang)) * rad;

   const normAlong = along / stretchL;
   const orbitalV = vCirc * (0.72 + normAlong * 0.28 + (rand() - 0.5) * 0.14);
   const radialBias = normAlong * vCirc * 0.22;
   const scatter = 1.45;
   const vx = bh.vel.x + relVel.x * 0.35 + tangDir.x * orbitalV + vA.x * radialBias + (rand() - 0.5) * scatter;
   const vy = bh.vel.y + relVel.y * 0.35 + (rand() - 0.5) * scatter * 0.7;
   const vz = bh.vel.z + relVel.z * 0.35 + tangDir.z * orbitalV + vA.z * radialBias + (rand() - 0.5) * scatter;

   const isCore = Math.abs(normAlong) < 0.42;
   const heat = p.isGasOrIce ? (0.45 + rand() * 0.48) : (isCore ? 0.78 + rand() * 0.22 : 0.46 + rand() * 0.44);
   const size = 1.35 + Math.pow(rand(), 1.5) * 2.65;
   spawnDebris(px, py, pz, vx, vy, vz, baseR, baseG, baseB, size, heat, 28 + rand() * 24, p.isGasOrIce ? 1 : 0);
  }

  spawnShockwave(p.pos, {
   maxRadius: Math.max(p.radius, 1.5) * 5.2,
   flashSize: Math.max(p.radius, 1.5) * 5.8,
   dur: 2.3,
   colorA: p.isGasOrIce ? [0.80, 0.94, 1.0] : [1.0, 0.88, 0.64],
   colorB: p.isGasOrIce ? [0.42, 0.72, 1.0] : [0.98, 0.48, 0.18]
  });

  bh.flare = Math.min(1.8, (bh.flare || 0) + 0.65);
  runtime.bloomSurge = Math.min(0.42, runtime.bloomSurge + 0.24);
  runtime.rippleSurge = Math.min(0.85, runtime.rippleSurge + 0.58);
  if (p.kind !== 'comet') triggerBulletTime(1.65, 0.18);

  const energy = +(2.6 * Math.max(p.mass, 0.02) * (bh.mass / 12.4) * (24 / Math.max(dist, 6))).toFixed(1);
  announceEvent('潮汐撕裂 · TDE', `${p.name} 跨越 ${bh.name} 洛希极限，化作螺旋吸积流`, 'tde', energy);
 }

 function classic_handleElasticBounce(a, b, normal, dist) {
  stats.elasticBounces++;
  const minR = a.radius + b.radius;
  const overlap = Math.max(0, minR - dist);
  const invA = a.pinned ? 0 : 1 / Math.max(a.mass, 0.005);
  const invB = b.pinned ? 0 : 1 / Math.max(b.mass, 0.005);
  const invSum = invA + invB;
  if (invSum > 0 && overlap > 0) {
   const push = overlap * 1.04 / invSum;
   if (!a.pinned) a.pos.addScaledVector(normal, -push * invA);
   if (!b.pinned) b.pos.addScaledVector(normal, push * invB);
  }
  const relV = vB.copy(b.vel).sub(a.vel);
  const velAlongN = relV.dot(normal);
  if (velAlongN < 0 && invSum > 0) {
   const restitution = 0.92;
   const j = -(1 + restitution) * velAlongN / invSum;
   if (!a.pinned) a.vel.addScaledVector(normal, -j * invA);
   if (!b.pinned) b.vel.addScaledVector(normal, j * invB);
  }
  const hitPos = a.pos.clone().addScaledVector(normal, a.radius);
  for (let i = 0; i < 65; i++) {
   const dx = (rand() - 0.5) * 2, dy = (rand() - 0.5) * 1.4, dz = (rand() - 0.5) * 2;
   const dl = Math.hypot(dx, dy, dz) || 1;
   const spd = 4 + rand() * 10;
   spawnDebris(hitPos.x, hitPos.y, hitPos.z, (dx / dl) * spd, (dy / dl) * spd, (dz / dl) * spd, 1.0, 0.86, 0.58, 1.0 + rand() * 1.5, 0.72, 10 + rand() * 8, 0);
  }
  spawnShockwave(hitPos, { maxRadius: Math.max(a.radius + b.radius, 4) * 2.2, flashSize: Math.max(a.radius + b.radius, 4) * 2.4, dur: 1.3, colorA: [0.92, 0.96, 1.0], colorB: [0.46, 0.82, 1.0] });
  announceEvent('弹性碰撞 · 动量反弹', `${a.name} × ${b.name} 发生弹性台球撞击`, 'info');
 }

 function classic_triggerTypeIaSupernova(wd, detailOverride = null) {
  if (!wd || !wd.alive || !runtime.sim) return;
  const pos = wd.pos.clone();
  const vel = wd.vel.clone();
  const nm = wd.name;
  hideEntityVisual(wd);
  wd.status = 'supernova';
  stats.supernovae++;
  stats.typeIaSupernovae++;

  for (let i = 0; i < 1100; i++) {
   const theta = rand() * Math.PI * 2;
   const u = rand() * 2 - 1;
   const s = Math.sqrt(Math.max(0, 1 - u * u));
   const dx = Math.cos(theta) * s, dy = u, dz = Math.sin(theta) * s;
   const outer = i < 660;
   const rOff = (outer ? 2.2 : 1.0) + rand() * 2.2;
   const spd = outer ? (16 + rand() * 22) : (6 + rand() * 13);
   const col = outer ? [0.78, 0.94, 1.0] : [0.44, 0.76, 1.0];
   spawnDebris(
    pos.x + dx * rOff, pos.y + dy * rOff, pos.z + dz * rOff,
    vel.x + dx * spd, vel.y + dy * spd * 0.85, vel.z + dz * spd,
    col[0], col[1], col[2], 1.5 + rand() * 3.0, 0.88 + rand() * 0.12, 24 + rand() * 22, 1
   );
  }
  spawnShockwave(pos, { maxRadius: 62, flashSize: 52, dur: 3.5, colorA: [0.96, 0.99, 1.0], colorB: [0.46, 0.84, 1.0] });
  spawnShockwave(pos, { maxRadius: 46, flashSize: 38, dur: 2.8, colorA: [0.85, 0.95, 1.0], colorB: [0.58, 0.62, 1.0], tiltX: Math.PI * 0.28, tiltZ: 0.55 });
  applyBlastImpulse(pos, 22, 145);
  triggerGravityWave(pos, 0.82);
  runtime.bloomSurge = Math.min(0.56, runtime.bloomSurge + 0.38);
  runtime.rippleSurge = Math.min(0.95, runtime.rippleSurge + 0.68);
  triggerBulletTime(1.9, 0.15);
  announceEvent('Ia 型热核超新星', detailOverride || `${nm} 突破 1.44 M☉ 钱德拉塞卡极限，彻底炸碎不留残骸！`, 'supernova', 165.0);
 }

 function classic_triggerSpinBreakup(e) {
  if (!e || !e.alive || !runtime.sim) return;
  const pos = e.pos.clone(), vel = e.vel.clone(), r = e.radius, col = e.color.clone(), nm = e.name;
  const spinSign = e.spinRate >= 0 ? 1 : -1;
  const eqSpd = Math.min(26, Math.max(7, Math.abs(e.spinRate) * r * 1.45));
  hideEntityVisual(e);
  e.status = 'spin-breakup';
  stats.spinBreakups++;
  stats.shatters++;

  // Flat blazing equatorial centrifugal ring + flying fragments
  for (let i = 0; i < 560; i++) {
   const ang = rand() * Math.PI * 2;
   const radialFrac = 0.45 + Math.pow(rand(), 0.7) * 0.85;
   const rx = Math.cos(ang), rz = Math.sin(ang);
   const tx = -rz * spinSign, tz = rx * spinSign;
   const outSpd = eqSpd * (0.45 + rand() * 0.65);
   const tangSpd = eqSpd * (0.75 + rand() * 0.55);
   const yOff = (rand() - 0.5) * r * 0.42;
   spawnDebris(
    pos.x + rx * r * radialFrac, pos.y + yOff, pos.z + rz * r * radialFrac,
    vel.x + rx * outSpd + tx * tangSpd, vel.y + (rand() - 0.5) * eqSpd * 0.28, vel.z + rz * outSpd + tz * tangSpd,
    col.r, col.g, col.b,
    1.2 + Math.pow(rand(), 1.4) * 2.6, 0.62 + rand() * 0.38, 26 + rand() * 20, e.isGasOrIce ? 1 : 0
   );
  }
  spawnShockwave(pos, {
   maxRadius: Math.max(r, 2) * 5.6,
   flashSize: Math.max(r, 2) * 4.2,
   dur: 2.5,
   colorA: [1.0, 0.90, 0.66],
   colorB: [1.0, 0.48, 0.16]
  });
  runtime.bloomSurge = Math.min(0.42, runtime.bloomSurge + 0.24);
  triggerBulletTime(1.45, 0.2);
  announceEvent('超临界自转解体', `${nm} 离心力突破自身引力束缚，沿赤道甩碎成碎片环！`, 'shatter');
 }

 function pairKeyFor(a, b) {
  return a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`;
 }

 function classic_handleGrazingStrip(a, b, normal, dist, relSpeed, energy) {
  stats.grazingStrips++;
  const heavier = a.mass >= b.mass ? a : b;
  const lighter = heavier === a ? b : a;
  const minR = a.radius + b.radius;

  // Real physical mass loss (heavier loses 10-16%, lighter loses 18-30%) & visible radius shrinkage!
  const lossHeavy = THREE.MathUtils.clamp(0.10 + relSpeed * 0.004, 0.10, 0.17);
  const lossLight = THREE.MathUtils.clamp(0.18 + relSpeed * 0.007, 0.18, 0.32);
  const strippedHeavy = heavier.mass * lossHeavy;
  const strippedLight = lighter.mass * lossLight;
  const totalStripped = strippedHeavy + strippedLight;

  heavier.mass = Math.max(0.01, heavier.mass - strippedHeavy);
  lighter.mass = Math.max(0.005, lighter.mass - strippedLight);
  heavier.targetRadius = Math.max(0.85, heavier.radius * Math.cbrt(1 - lossHeavy));
  lighter.targetRadius = Math.max(0.72, lighter.radius * Math.cbrt(1 - lossLight));

  // Separate bodies & deflect along oblique post-grazing trajectory + set cooldown
  const overlap = Math.max(0, minR * 1.12 - dist);
  const invA = a.pinned ? 0 : 1 / Math.max(a.mass, 0.008);
  const invB = b.pinned ? 0 : 1 / Math.max(b.mass, 0.008);
  const invSum = invA + invB;
  if (invSum > 0 && overlap > 0) {
   if (!a.pinned) a.pos.addScaledVector(normal, -overlap * (invA / invSum));
   if (!b.pinned) b.pos.addScaledVector(normal, overlap * (invB / invSum));
  }
  const relV = b.vel.clone().sub(a.vel);
  const vn = relV.dot(normal);
  if (vn < 0 && invSum > 0) {
   const j = -1.35 * vn / invSum;
   if (!a.pinned) a.vel.addScaledVector(normal, -j * invA);
   if (!b.pinned) b.vel.addScaledVector(normal, j * invB);
  }
  // Slight inelastic energy dissipation along tangent
  if (!a.pinned) a.vel.lerp(b.vel, 0.08);
  if (!b.pinned) b.vel.lerp(a.vel, 0.08);
  pairCooldowns.set(pairKeyFor(a, b), runtime.simTime + 1.15);

  // Molten impact scars & shear spin-up on both survivors
  const dirToLight = lighter.pos.clone().sub(heavier.pos).normalize();
  heavier.lavaHeat = Math.max(heavier.lavaHeat || 0, 0.88);
  lighter.lavaHeat = Math.max(lighter.lavaHeat || 0, 0.95);
  heavier.impactDir.copy(dirToLight);
  lighter.impactDir.copy(dirToLight).negate();
  heavier.temperature = Math.min(4200, (heavier.temperature || 300) + 1150);
  lighter.temperature = Math.min(4200, (lighter.temperature || 300) + 1500);
  heavier.spinRate = THREE.MathUtils.clamp((heavier.spinRate || 0.2) + 0.52, -6, 6);
  lighter.spinRate = THREE.MathUtils.clamp((lighter.spinRate || 0.2) - 0.68, -6, 6);

  // Persistent glowing molten 3D debris ring on heavier survivor!
  const mixCol = [
   (heavier.color.r * 0.55 + lighter.color.r * 0.45) * 0.9 + 0.15,
   (heavier.color.g * 0.55 + lighter.color.g * 0.45) * 0.9 + 0.12,
   (heavier.color.b * 0.55 + lighter.color.b * 0.45) * 0.9 + 0.10
  ];
  attachOrBoostDebrisRing(heavier, { color: mixCol, heat: 1.0, density: 0.86, silent: true });

  // Condense 1 newborn impact-born moonlet orbiting outside the fresh debris ring!
  let moonNote = '';
  if (heavier.mass >= 0.055 && totalStripped >= 0.008) {
   const moon = condenseImpactMoonlet(heavier, totalStripped, dirToLight, true);
   if (moon) moonNote = `，外缘凝结新生卫星 ${moon.name}`;
  }

  // Eject 280 blazing stripped mantle debris particles
  const hitPos = a.pos.clone().addScaledVector(normal, a.radius * 0.95);
  const cmVel = a.vel.clone().multiplyScalar(a.mass).addScaledVector(b.vel, b.mass).divideScalar(a.mass + b.mass);
  for (let i = 0; i < 280; i++) {
   const ang = rand() * Math.PI * 2;
   const u = (rand() - 0.5) * 1.4;
   const dx = Math.cos(ang), dy = u * 0.45, dz = Math.sin(ang);
   const dl = Math.hypot(dx, dy, dz) || 1;
   const spd = (0.35 + rand() * 0.85) * Math.min(relSpeed * 0.72, 16);
   const src = i % 2 === 0 ? lighter : heavier;
   spawnDebris(
    hitPos.x + (dx / dl) * (0.8 + rand() * 1.8), hitPos.y + (dy / dl) * 1.1, hitPos.z + (dz / dl) * (0.8 + rand() * 1.8),
    cmVel.x + (dx / dl) * spd, cmVel.y + (dy / dl) * spd, cmVel.z + (dz / dl) * spd,
    src.color.r, src.color.g, src.color.b,
    1.1 + rand() * 2.2, 0.72 + rand() * 0.28, 22 + rand() * 18, src.isGasOrIce ? 1 : 0
   );
  }
  spawnShockwave(hitPos, {
   maxRadius: minR * 3.5,
   flashSize: minR * 3.6,
   dur: 2.1,
   colorA: [1.0, 0.92, 0.72],
   colorB: [1.0, 0.52, 0.16]
  });

  runtime.bloomSurge = Math.min(0.42, runtime.bloomSurge + 0.22);
  triggerBulletTime(1.35, 0.22);

  // If the lighter gas giant lost enough envelope, expose its bare Chthonian rocky core!
  if (lighter.isGasOrIce && lighter.kind === 'planet' && !lighter.isChthonian && lighter.targetRadius < 2.85) {
   stripToChthonianCore(lighter, '高速斜向擦撞');
  }

  announceEvent(
   '斜向擦撞 · 质量剥离成环',
   `${heavier.name} 剥离 ${lighter.name} ${Math.round(lossLight * 100)}% 质量并形成炽热碎屑环${moonNote}`,
   'merger',
   energy,
   heavier.id
  );
 }

 function classic_handlePlanetImpact(a, b) {
  if (!a.alive || !b.alive || !runtime.sim) return;
  stats.impacts++;

  vA.copy(b.pos).sub(a.pos);
  const dist = Math.max(vA.length(), 0.1);
  const normal = vA.clone().divideScalar(dist);

  if (config.collisionMode === 'elastic' || a.noBreakup || b.noBreakup || (!config.allowBreakup && a.pinned !== b.pinned)) {
   handleElasticBounce(a, b, normal, dist);
   return;
  }

  const hitPos = a.pos.clone().addScaledVector(normal, a.radius * (dist / (a.radius + b.radius)));

  vB.copy(a.vel).sub(b.vel);
  const relSpeed = vB.length();
  const totalMass = a.mass + b.mass;
  const vEsc = Math.sqrt((2 * Math.abs(gUnit()) * totalMass) / Math.max(a.radius + b.radius, 1.5));
  const reducedMass = (a.mass * b.mass) / totalMass;
  const energy = +(0.5 * reducedMass * relSpeed * relSpeed * 0.18).toFixed(1);
  const massRatio = Math.max(a.mass, b.mass) / Math.max(Math.min(a.mass, b.mass), 0.01);

  // Impact obliquity: 0 = pure head-on, 1 = pure grazing tangent
  const approachCos = relSpeed > 0.05 ? Math.min(1, Math.abs(vB.dot(normal)) / relSpeed) : 1;
  const obliquity = Math.sqrt(Math.max(0, 1 - approachCos * approachCos));

  const canShatter = config.collisionMode === 'realistic' && config.allowBreakup && !a.noBreakup && !b.noBreakup;
  const hypervelocity = canShatter && relSpeed >= Math.max(13.5, vEsc * 2.8) && massRatio < 2.8 && obliquity < 0.50;
  const isGrazing = canShatter && !hypervelocity &&
   a.kind === 'planet' && b.kind === 'planet' &&
   obliquity >= 0.46 && relSpeed >= Math.max(5.2, vEsc * 0.92);

  if (isGrazing) {
   handleGrazingStrip(a, b, normal, dist, relSpeed, energy);
   return;
  }

  vC.crossVectors(normal, vUp);
  if (vC.lengthSq() < 1e-4) vC.set(1, 0, 0);
  else vC.normalize();
  vD.crossVectors(normal, vC).normalize();

  const cmVel = a.vel.clone().multiplyScalar(a.mass).addScaledVector(b.vel, b.mass).divideScalar(totalMass);

  if (hypervelocity) {
   stats.shatters++;
   for (const victim of [a, b]) {
    hideEntityVisual(victim);
    victim.status = 'shattered';
   }

   const count = 720;
   for (let i = 0; i < count; i++) {
    const src = i < count * 0.5 ? a : b;
    const theta = rand() * Math.PI * 2;
    const u = rand() * 2 - 1;
    const s = Math.sqrt(Math.max(0, 1 - u * u));
    const dx = Math.cos(theta) * s, dy = u, dz = Math.sin(theta) * s;
    const rad = Math.pow(rand(), 0.5) * src.radius * 0.95;
    const blast = (0.28 + Math.pow(rand(), 1.3) * 0.85) * Math.min(relSpeed * 0.65, 22);
    spawnDebris(
     hitPos.x + dx * rad, hitPos.y + dy * rad * 0.7, hitPos.z + dz * rad,
     cmVel.x + (src.vel.x - cmVel.x) * 0.35 + dx * blast,
     cmVel.y + dy * blast * 0.55,
     cmVel.z + (src.vel.z - cmVel.z) * 0.35 + dz * blast,
     src.color.r, src.color.g, src.color.b,
     1.2 + Math.pow(rand(), 1.5) * 2.8, 0.55 + rand() * 0.45, 28 + rand() * 22, src.isGasOrIce ? 1 : 0
    );
   }

   spawnShockwave(hitPos, { maxRadius: (a.radius + b.radius) * 5.0, flashSize: (a.radius + b.radius) * 5.2, dur: 2.8, colorA: [1.0, 0.96, 0.86], colorB: [1.0, 0.42, 0.14] });
   spawnShockwave(hitPos, { maxRadius: (a.radius + b.radius) * 3.4, flashSize: (a.radius + b.radius) * 3.0, dur: 2.1, colorA: [0.92, 0.96, 1.0], colorB: [0.95, 0.62, 0.25], tiltX: Math.PI * 0.22, tiltZ: 0.45 });

   runtime.bloomSurge = Math.min(0.46, runtime.bloomSurge + 0.30);
   runtime.rippleSurge = Math.min(0.85, runtime.rippleSurge + 0.48);
   triggerBulletTime(1.75, 0.16);
   announceEvent('超高速粉碎', `${a.name} × ${b.name} 灾难性对撞解体（${energy}×10³² J）`, 'shatter', energy);
  } else {
   stats.mergers++;
   const survivor = (a.pinned || (!b.pinned && a.mass >= b.mass)) ? a : b;
   const absorbed = survivor === a ? b : a;
   const impactFromAbsorbed = absorbed.pos.clone().sub(survivor.pos).normalize();

   // Oblique impact imparts angular momentum -> spin-up!
   const relV = absorbed.vel.clone().sub(survivor.vel);
   const tangV = relV.clone().addScaledVector(impactFromAbsorbed, -relV.dot(impactFromAbsorbed));
   const spinKick = (tangV.x * impactFromAbsorbed.z - tangV.z * impactFromAbsorbed.x) * (absorbed.mass / Math.max(totalMass, 0.02)) * 0.14;

   hideEntityVisual(absorbed);
   absorbed.status = 'merged';

   // 6% impact ejecta mass sheds into persistent glowing debris ring!
   const ejectaFrac = absorbed.kind === 'planet' ? 0.06 : 0.03;
   const finalMass = totalMass * (1 - ejectaFrac);
   if (!survivor.pinned) {
    survivor.pos.copy(survivor.pos.clone().multiplyScalar(survivor.mass).addScaledVector(absorbed.pos, absorbed.mass).divideScalar(totalMass));
    survivor.vel.copy(cmVel);
   }
   survivor.mass = finalMass;
   survivor.targetRadius = Math.min(7.2, Math.cbrt(Math.pow(survivor.radius, 3) + Math.pow(absorbed.radius, 3) * (1 - ejectaFrac)));
   survivor.mergedCount++;
   survivor.lavaHeat = 1.0;
   survivor.temperature = Math.min(4200, Math.max(survivor.temperature || 400, 1950 + relSpeed * 55));
   survivor.spinRate = THREE.MathUtils.clamp((survivor.spinRate || 0.2) + spinKick, -6, 6);
   survivor.impactDir.copy(impactFromAbsorbed);

   // Birth / enrich persistent 3D molten debris ring around the merged giant!
   let ringNote = '';
   if (absorbed.kind === 'planet' || absorbed.mass >= 0.012) {
    const ringCol = [
     (survivor.color.r * 0.5 + absorbed.color.r * 0.5) * 0.88 + 0.15,
     (survivor.color.g * 0.5 + absorbed.color.g * 0.5) * 0.88 + 0.12,
     (survivor.color.b * 0.5 + absorbed.color.b * 0.5) * 0.88 + 0.10
    ];
    attachOrBoostDebrisRing(survivor, { color: ringCol, heat: 1.0, density: 0.88, silent: true });
    ringNote = ' · 抛射物质形成炽热星环';
   }

   // Energetic oblique planetary merger can also condense a newborn impact moonlet!
   if (obliquity >= 0.24 && absorbed.kind === 'planet' && absorbed.mass >= 0.025) {
    const moon = condenseImpactMoonlet(survivor, totalMass * ejectaFrac, impactFromAbsorbed, true);
    if (moon) ringNote += `与新生月 ${moon.name}`;
   }

   const count = 380;
   const splashSpeed = Math.max(4.5, Math.min(relSpeed * 0.58, 16));
   for (let i = 0; i < count; i++) {
    const inRing = i < count * 0.55;
    const ang = rand() * Math.PI * 2;
    let dirX, dirY, dirZ;
    if (inRing) {
     const lift = (rand() - 0.5) * 0.45;
     dirX = vC.x * Math.cos(ang) + vD.x * Math.sin(ang) + impactFromAbsorbed.x * lift;
     dirY = vC.y * Math.cos(ang) + vD.y * Math.sin(ang) + (rand() - 0.5) * 0.55;
     dirZ = vC.z * Math.cos(ang) + vD.z * Math.sin(ang) + impactFromAbsorbed.z * lift;
    } else {
     dirX = impactFromAbsorbed.x + (rand() - 0.5) * 0.65;
     dirY = impactFromAbsorbed.y + (rand() - 0.5) * 0.65;
     dirZ = impactFromAbsorbed.z + (rand() - 0.5) * 0.65;
    }
    const dl = Math.hypot(dirX, dirY, dirZ) || 1;
    dirX /= dl; dirY /= dl; dirZ /= dl;
    const spd = (0.35 + Math.pow(rand(), 1.2) * 0.95) * splashSpeed;
    const src = rand() < 0.6 ? absorbed : survivor;
    spawnDebris(
     hitPos.x + dirX * (0.6 + rand() * 1.6), hitPos.y + dirY * (0.6 + rand() * 1.4), hitPos.z + dirZ * (0.6 + rand() * 1.6),
     cmVel.x + dirX * spd, cmVel.y + dirY * spd, cmVel.z + dirZ * spd,
     src.color.r, src.color.g, src.color.b,
     1.1 + Math.pow(rand(), 1.5) * 2.5, 0.65 + rand() * 0.35, 22 + rand() * 18, 0
    );
   }

   spawnShockwave(hitPos, {
    maxRadius: (survivor.targetRadius + absorbed.radius) * 3.8,
    flashSize: (survivor.targetRadius + absorbed.radius) * 4.2,
    dur: 2.3, colorA: [1.0, 0.94, 0.80], colorB: [1.0, 0.45, 0.14]
   });

   runtime.bloomSurge = Math.min(0.44, runtime.bloomSurge + 0.26);
   runtime.rippleSurge = Math.min(0.80, runtime.rippleSurge + 0.34);
   if (absorbed.kind !== 'comet' && absorbed.kind !== 'moon') triggerBulletTime(1.55, 0.18);
   announceEvent('行星大撞击 · 熔融合并', `${survivor.name} 吞并 ${absorbed.name}${ringNote}（${energy}×10³² J）`, 'merger', energy, survivor.id);
   checkMassCollapse(survivor);
  }
 }

 function classic_handleStellarImpact(p, s) {
  if (!p.alive || !s.alive || !runtime.sim) return;
  hideEntityVisual(p);
  p.status = 'vaporized';
  stats.impacts++;
  stats.vaporized++;

  const hitDir = p.pos.clone().sub(s.pos).normalize();
  const hitPos = s.pos.clone().addScaledVector(hitDir, s.radius * 1.02);
  s.mass += p.mass;

  const count = p.kind === 'comet' || p.kind === 'probe' ? 120 : 300;
  for (let i = 0; i < count; i++) {
   let dx = hitDir.x + (rand() - 0.5) * 1.1;
   let dy = hitDir.y + (rand() - 0.5) * 1.1;
   let dz = hitDir.z + (rand() - 0.5) * 1.1;
   const dl = Math.hypot(dx, dy, dz) || 1;
   dx /= dl; dy /= dl; dz /= dl;
   const spd = 6 + rand() * 16;
   spawnDebris(
    hitPos.x + dx * rand() * 1.8, hitPos.y + dy * rand() * 1.8, hitPos.z + dz * rand() * 1.8,
    s.vel.x + dx * spd, s.vel.y + dy * spd, s.vel.z + dz * spd,
    0.58, 0.84, 1.0, 1.3 + rand() * 2.2, 0.85 + rand() * 0.15, 14 + rand() * 12, 1
   );
  }

  spawnShockwave(hitPos, { maxRadius: 24, flashSize: 28, dur: 2.2, colorA: [0.80, 0.94, 1.0], colorB: [0.32, 0.68, 1.0] });
  s.flare = Math.min(1.6, (s.flare || 0) + 1.0);
  runtime.bloomSurge = Math.min(0.48, runtime.bloomSurge + 0.28);
  if (p.kind === 'planet') triggerBulletTime(1.35, 0.22);
  announceEvent('恒星吞噬 · 耀斑爆发', `${p.name} 坠入 ${s.name}，激起蓝白日冕喷发`, 'stellar', +(Math.max(p.mass, 0.01) * 48).toFixed(1));
 }

 // Self-collapse / Ignition when user cranks mass past astrophysical thresholds!
 // Respects per-body `noBreakup` lock & global `allowBreakup` toggle so creators can sculpt exotic ultra-heavy worlds.
 function classic_checkMassCollapse(e) {
  if (!e || !e.alive || !runtime.sim) return;
  if (e.noBreakup || !config.allowBreakup) return;
  if (e.kind === 'white-dwarf' && e.mass >= 1.44) {
   stats.collapses++;
   triggerTypeIaSupernova(e);
   unlockEgg('self-collapse', `将 ${e.name} 推破钱德拉塞卡极限触发 Ia 型超新星，解锁造物主坍缩彩蛋！`);
   return;
  }
  if ((e.kind === 'planet' || e.kind === 'moon' || e.kind === 'comet') && e.mass >= 1.8) {
   stats.collapses++;
   const pos = e.pos.clone(), vel = e.vel.clone(), mass = config.conservation ? e.mass : Math.max(3.6, e.mass * 2.1);
   const oldName = e.name;
   const wasSelected = runtime.selectedEntity === e;
   const wasFollowed = runtime.followEntity === e;
   hideEntityVisual(e);
   e.status = 'ignited';
   spawnShockwave(pos, { maxRadius: 28, flashSize: 32, dur: 2.4, colorA: [1.0, 0.88, 0.56], colorB: [1.0, 0.42, 0.16] });
   const ignited = spawnSingleEntity('star-red', pos, vel, { mass, radius: 5.4, name: `${oldName}·点燃恒星`, initialFlare: 1.5 });
   if (ignited) {
    if (wasSelected) selectEntity(ignited);
    if (wasFollowed) followBody(ignited);
   }
   announceEvent('核聚变点火 · 行星成星', `${oldName} 质量越过临界线，核心点燃跃迁为恒星！`, 'stellar');
   unlockEgg('self-collapse', `亲手将 ${oldName} 点燃成恒星，解锁造物主坍缩彩蛋！`);
  } else if (e.kind === 'star' && e.mass >= 20.0) {
   stats.collapses++;
   const pos = e.pos.clone(), vel = e.vel.clone(), mass = e.mass;
   const oldName = e.name;
   hideEntityVisual(e);
   e.status = 'collapsed';
   triggerSupernovaAt(pos, vel, {
    totalMass: mass,
    title: '引力坍缩 · 自造黑洞',
    detail: `${oldName} 质量突破 ${mass.toFixed(1)} M☉ 托尔曼极限，触发超新星坍缩`,
    spawnRemnant: true
   });
   unlockEgg('self-collapse', `令 ${oldName} 引力坍缩自造黑洞，解锁造物主坍缩彩蛋！`);
  }
 }

 function classic_detonateBody(id) {
  if (!runtime.active || !runtime.sim) return false;
  const e = runtime.sim.entities.find(x => x.id === id && x.alive);
  if (!e) return false;

  if (e.kind === 'white-dwarf') {
   triggerTypeIaSupernova(e, `人为引爆 ${e.name}，触发耀眼 Ia 型热核超新星！`);
   return true;
  }
  if (e.kind === 'star') {
   const pos = e.pos.clone(), vel = e.vel.clone(), m = e.mass, nm = e.name;
   hideEntityVisual(e);
   e.status = 'supernova';
   triggerSupernovaAt(pos, vel, {
    totalMass: config.conservation ? m : Math.max(m, 8.5),
    title: '人为超新星 · 核心引爆',
    detail: `${nm} 发生剧烈核心坍缩大爆炸`,
    spawnRemnant: true
   });
   return true;
  }
  if (isLightKind(e.kind)) {
   const pos = e.pos.clone(), vel = e.vel.clone();
   hideEntityVisual(e);
   e.status = 'shattered';
   stats.shatters++;
   for (let i = 0; i < 520; i++) {
    const theta = rand() * Math.PI * 2, u = rand() * 2 - 1, s = Math.sqrt(Math.max(0, 1 - u * u));
    const dx = Math.cos(theta) * s, dy = u, dz = Math.sin(theta) * s;
    const spd = 4 + rand() * 14;
    spawnDebris(pos.x + dx * e.radius, pos.y + dy * e.radius, pos.z + dz * e.radius, vel.x + dx * spd, vel.y + dy * spd * 0.7, vel.z + dz * spd, e.color.r, e.color.g, e.color.b, 1.3 + rand() * 2.4, 0.78, 24 + rand() * 18, 0);
   }
   spawnShockwave(pos, { maxRadius: Math.max(e.radius, 2) * 5.2, flashSize: Math.max(e.radius, 2) * 5.5, dur: 2.5, colorA: [1.0, 0.94, 0.78], colorB: [1.0, 0.42, 0.14] });
   runtime.bloomSurge = Math.min(0.45, runtime.bloomSurge + 0.28);
   triggerBulletTime(1.4, 0.2);
   announceEvent('天体引爆解体', `${e.name} 已化作炽热碎片云`, 'shatter');
   return true;
  }
  if (e.kind === 'neutron') {
   const pos = e.pos.clone(), vel = e.vel.clone(), nm = e.name;
   hideEntityVisual(e);
   e.status = 'kilonova';
   stats.kilonovae++;
   for (let i = 0; i < 650; i++) {
    const theta = rand() * Math.PI * 2, u = rand() * 2 - 1, s = Math.sqrt(Math.max(0, 1 - u * u));
    const dx = Math.cos(theta) * s, dy = u, dz = Math.sin(theta) * s;
    const spd = 10 + rand() * 18;
    spawnDebris(pos.x + dx * 2, pos.y + dy * 2, pos.z + dz * 2, vel.x + dx * spd, vel.y + dy * spd, vel.z + dz * spd, 0.72, 0.62, 1.0, 1.5 + rand() * 2.5, 0.9, 22 + rand() * 16, 2);
   }
   spawnShockwave(pos, { maxRadius: 44, flashSize: 38, dur: 2.8, colorA: [0.86, 0.92, 1.0], colorB: [0.62, 0.36, 1.0] });
   applyBlastImpulse(pos, 13, 95);
   triggerGravityWave(pos, 0.85);
   announceEvent('磁星巨耀斑', `${nm} 释放超高能星震伽马爆闪`, 'gw');
   return true;
  }
  return false;
 }

 // ==========================================================================
 // 10. VELOCITY VERLET PHYSICS STEP + FULL PAIRWISE CATACLYSMS + SLINGSHOTS
 // ==========================================================================
 function stepPhysics(dtSim) {
  if (!runtime.sim || dtSim <= 0) return;
  // Adaptive Verlet substeps so 0.001x..1000x stays symplectic & CCD-safe!
  const substeps = Math.min(128, Math.max(6, Math.ceil(dtSim / 0.025)));
  const h = dtSim / substeps;
  const guixu = runtime.sim.bh;

  if (guixu && guixu.alive) {
   guixu.mass = config.bhMass;
   guixu.targetRadius = baseBhRadius * bhVisualScale(guixu.mass);
  }

  const dragFactor = config.drag > 0 ? Math.exp(-config.drag * 0.34 * h) : 1;
  const spinStepVis = Math.min(h, 0.032);

  const hasChrono = !!(runtime.hasChronoFields && runtime.hasChronoFields());
  for (let s = 0; s < substeps; s++) {
   // 1. Velocity Verlet position update (saving prevPos for Swept-Segment CCD!)
   for (const e of runtime.sim.entities) {
    if (!e.alive || e.dimensionState) continue;
    e.prevPos.copy(e.pos);
    if (drag.target === e) continue;
    if (e.pinned) {
     e.vel.set(0, 0, 0);
     continue;
    }
    const hL = hasChrono ? h * runtime.chronoScaleAt(e.pos) : h;
    e._chronoH = hL;
    e.pos.x += e.vel.x * hL + 0.5 * e.acc.x * hL * hL;
    e.pos.y += e.vel.y * hL + 0.5 * e.acc.y * hL * hL;
    e.pos.z += e.vel.z * hL + 0.5 * e.acc.z * hL * hL;
   }

   // 2. Pairwise N-body accelerations (with planet-planet boost & pinned immunity)
   computeAccelerations(runtime.sim.entities, false);

   // 3. Velocity update, drag, spin/oblateness/critical breakup, thermal evolution & slingshots
   for (const e of runtime.sim.entities) {
    if (!e.alive || e.dimensionState || drag.target === e) continue;
    const hL = e._chronoH ?? h;
    if (e.pinned) {
     e.vel.set(0, 0, 0);
     e.acc.set(0, 0, 0);
    } else {
     e.vel.x += 0.5 * (e.acc.x + e.accNext.x) * hL;
     e.vel.y += 0.5 * (e.acc.y + e.accNext.y) * hL;
     e.vel.z += 0.5 * (e.acc.z + e.accNext.z) * hL;
     e.acc.copy(e.accNext);

     if (config.drag > 0 && e.kind !== 'bh') {
      const df = hasChrono ? Math.exp(-config.drag * 0.34 * hL) : dragFactor;
      const bv = runtime.sim.baryVel;
      e.vel.x = bv.x + (e.vel.x - bv.x) * df;
      e.vel.y = bv.y + (e.vel.y - bv.y) * df;
      e.vel.z = bv.z + (e.vel.z - bv.z) * df;
     }

     const spdSq = e.vel.lengthSq();
     if (spdSq > 2500 * 2500) e.vel.multiplyScalar(2500 / Math.sqrt(spdSq));
    }

    if (Math.abs(e.radius - e.targetRadius) > 0.005) {
     e.radius += (e.targetRadius - e.radius) * Math.min(1, hL * 8);
    }

    // Cool molten impact crust slowly
    if (e.lavaHeat > 0.002) e.lavaHeat *= Math.exp(-0.042 * hL);
    else if (e.lavaHeat) e.lavaHeat = 0;

    // Spin rotation, centrifugal equatorial oblateness & critical spin breakup!
    if (e.kind !== 'bh' && e.kind !== 'probe') {
     const localSpinVis = Math.min(hL, 0.032);
     e.spinAngle = (e.spinAngle || 0) + (e.spinRate || 0) * 2.3 * localSpinVis;
     const crit = criticalSpinFor(e);
     const ratio = Number.isFinite(crit) ? Math.abs(e.spinRate || 0) / Math.max(crit, 0.05) : 0;
     const ob = Math.min(ratio, 1.38);
     e.oblateXZ = 1 + 0.30 * ob * ob;
     e.oblateY = 1 / (e.oblateXZ * e.oblateXZ);
     e._spinRatio = ratio;

     if (ratio > 1.0) {
      // Emit glowing equatorial centrifugal shedding sparks!
      if (s === 0 && rand() < Math.min(0.92, (0.35 + (ratio - 1) * 0.8) * Math.min(dtSim * 12, 1.2))) {
       const ang = rand() * Math.PI * 2;
       const rx = Math.cos(ang), rz = Math.sin(ang);
       const sign = (e.spinRate || 1) >= 0 ? 1 : -1;
       const tx = -rz * sign, tz = rx * sign;
       const eqR = e.radius * e.oblateXZ * 1.04;
       const tangSpd = Math.min(20, Math.abs(e.spinRate) * e.radius * 1.35 + 3);
       spawnDebris(
        e.pos.x + rx * eqR, e.pos.y + (rand() - 0.5) * e.radius * 0.28, e.pos.z + rz * eqR,
        e.vel.x + tx * tangSpd + rx * 2.4, e.vel.y + (rand() - 0.5) * 1.2, e.vel.z + tz * tangSpd + rz * 2.4,
        1.0, 0.72, 0.34, 1.0 + rand() * 1.5, 0.78, 10 + rand() * 8, 0
       );
      }
      if (config.allowBreakup && !e.noBreakup) {
       e.spinDamage = (e.spinDamage || 0) + (0.58 + (ratio - 1.0) * 1.5) * hL;
       if (e.spinDamage >= 1.0) {
        triggerSpinBreakup(e);
        continue;
       }
      } else {
       e.spinDamage = 0;
      }
     } else if (e.spinDamage) {
      e.spinDamage = Math.max(0, e.spinDamage - hL * 0.45);
     }
    }

    // Surface Temperature Evolution & Scorching Thermal Evaporation Tail (on last substep for performance)
    if (s === substeps - 1 && isLightKind(e.kind) && e.kind !== 'probe') {
     const tEq = equilibriumTempAt(e.pos, e);
     if (e.tempHold > 0) e.tempHold = Math.max(0, e.tempHold - dtSim);
     const rate = tEq > (e.temperature || 260) + 180 ? 0.36 : (e.tempHold > 0 ? 0.008 : 0.045);
     const targetT = e.subType === 'brown-dwarf' ? Math.max(tEq, 1100) : tEq;
     e.temperature = (e.temperature || targetT) + (targetT - (e.temperature || targetT)) * Math.min(1, rate * dtSim);
     if (e.temperature > 2550) {
      // Visible comet-like thermal evaporation plume streaming away from nearest star
      const nearStar = runtime.sim.entities.find(st => st.alive && st.kind === 'star');
      const away = nearStar ? vA.copy(e.pos).sub(nearStar.pos).normalize() : vA.set(1, 0, 0);
      if (rand() < Math.min(0.95, ((e.temperature - 2500) / 1400) * Math.min(dtSim * 18, 1.2))) {
       spawnDebris(
        e.pos.x + away.x * e.radius * 1.05 + (rand() - 0.5) * e.radius * 0.6,
        e.pos.y + (rand() - 0.5) * e.radius * 0.5,
        e.pos.z + away.z * e.radius * 1.05 + (rand() - 0.5) * e.radius * 0.6,
        e.vel.x + away.x * (7 + rand() * 8) + (rand() - 0.5) * 2,
        e.vel.y + (rand() - 0.5) * 1.5,
        e.vel.z + away.z * (7 + rand() * 8) + (rand() - 0.5) * 2,
        1.0, 0.58, 0.24, 1.1 + rand() * 1.6, 0.85, 11 + rand() * 9, 0
       );
      }
      if (config.allowBreakup && !e.noBreakup && e.mass > 0.006) {
       const ablate = Math.exp(-0.014 * Math.min(dtSim, 0.5));
       // In conserved mode unresolved hot atmosphere remains bound to this
       // entity's mass; catastrophic release is handled by a remnant transaction.
       if (!config.conservation) e.mass = Math.max(0.005, e.mass * ablate);
       e.targetRadius = Math.max(0.75, e.targetRadius * Math.cbrt(ablate));
       if (e.temperature > 2800 && e.isGasOrIce && e.kind === 'planet' && !e.isChthonian && e.mass < 0.085) {
        stripToChthonianCore(e, '极端高温蒸发');
       }
      }
     }
     if (e.impactRing && e.impactRing.heat > 0.02) {
      e.impactRing.heat *= Math.exp(-0.028 * Math.min(dtSim, 0.8));
     }
    }

    // Track gravitational slingshot acceleration boost for Probes, Planets & Directed Slingshot Bodies!
    if ((e.kind === 'probe' || e.kind === 'planet' || e.slingshotTracked) && !e.pinned) {
     const spd = e.vel.length();
     if (spd > e.peakSpeed) e.peakSpeed = spd;
     const needMult = e.slingshotTracked ? 1.32 : 1.85;
     const needFloor = e.slingshotTracked ? Math.max(12, e.baseSpeed * 1.25) : 20;
     if (!e.slingshotAwarded && e.baseSpeed > 1.2 && spd > Math.max(e.baseSpeed * needMult, needFloor)) {
      for (const attr of runtime.sim.entities) {
       if (!attr.alive || attr === e) continue;
       const validAttr = attr.kind === 'bh' || attr.kind === 'star' || attr.kind === 'neutron' || attr.kind === 'white-dwarf' || (attr.kind === 'planet' && (attr.isGasOrIce || e.slingshotTargetId === attr.id));
       if (!validAttr) continue;
       const d = e.pos.distanceTo(attr.pos);
       const reach = e.slingshotTargetId === attr.id ? Math.max(attr.radius * 12, 36) : Math.max(attr.radius * 8.5, 28);
       if (d < reach) {
        e.slingshotAwarded = true;
        e.slingshotTracked = false;
        e.slingshotFlash = 1.0;
        stats.slingshots++;
        spawnShockwave(e.pos, { maxRadius: 13, flashSize: 11, dur: 1.5, colorA: [1.0, 0.92, 0.58], colorB: [0.42, 0.94, 0.84] });
        const mult = (spd / e.baseSpeed).toFixed(1);
        const dvKmS = Math.max(1, Math.round((spd - e.baseSpeed) * 6.5));
        announceEvent(`引力弹弓达成 · +${dvKmS} km/s`, `${e.name} 贴近 ${attr.name} 借力甩飞，加速至 ${mult}× 初始速率！`, 'slingshot', 0, e.id);
        unlockEgg('slingshot-master', `${e.name} 贴近 ${attr.name} 完成 ${mult}× 极限引力弹弓！`);
        break;
       }
      }
     }
    }
   }

   // 4. Tidal stress accumulation & Swept-Segment CCD pairwise cataclysms
   const ents = runtime.sim.entities;
   for (let i = 0; i < ents.length; i++) {
    const a = ents[i];
    if (!a.alive || a.dimensionState) continue;
    a._maxTidalThisStep = 0;
   }

   for (let i = 0; i < ents.length; i++) {
    const a = ents[i];
    if (!a.alive || a.dimensionState) continue;
    for (let j = i + 1; j < ents.length; j++) {
     const b = ents[j];
     if (!b.alive || b.dimensionState) continue;
     if (!a.alive) break;

     const seg = segmentMinDistSq(a.prevPos, a.pos, b.prevPos, b.pos);
     const d2 = seg.d2;

     // --- BH x BH ---
     if (a.kind === 'bh' && b.kind === 'bh') {
      const sumR = a.radius + b.radius;
      if (d2 < Math.pow(sumR * 6.5, 2)) {
       const d = Math.sqrt(d2);
       const proximity = 1 - Math.min(1, d / (sumR * 6.5));
       runtime.rippleSurge = Math.max(runtime.rippleSurge, proximity * 0.42);
       if (d < sumR * 1.48) {
        handleBlackHoleMerger(a, b);
        continue;
       }
      }
      continue;
     }

     // --- Star x BH ---
     if ((a.kind === 'star' && b.kind === 'bh') || (a.kind === 'bh' && b.kind === 'star')) {
      const st = a.kind === 'star' ? a : b;
      const bh = a.kind === 'bh' ? a : b;
      const rocheS = stellarRocheRadius(st.radius, bh);
      if (d2 < Math.pow(rocheS * 1.85, 2)) {
       const d = Math.sqrt(d2);
       const stress = 1 - THREE.MathUtils.smoothstep(d, rocheS * 0.82, rocheS * 1.85);
       st._maxTidalThisStep = Math.max(st._maxTidalThisStep || 0, stress);
       st._tidalTarget = bh;

       if (d < rocheS * 1.25) {
        if (config.allowBreakup && !st.noBreakup) {
         st.tidalDamage = (st.tidalDamage || 0) + (0.48 + stress * 1.75) * h;
        }
        bh.flare = Math.min(1.8, (bh.flare || 0) + h * 0.55);
        if (rand() < Math.min(0.9, (0.25 + stress * 0.7) * h * 30)) {
         vA.copy(bh.pos).sub(st.pos).normalize();
         const side = vB.crossVectors(vA, vUp).normalize();
         const sx = st.pos.x + vA.x * st.radius * 1.1 + (rand() - 0.5) * 1.6;
         const sy = st.pos.y + (rand() - 0.5) * 1.4;
         const sz = st.pos.z + vA.z * st.radius * 1.1 + (rand() - 0.5) * 1.6;
         const isRed = st.subType === 'star-red';
         spawnDebris(
          sx, sy, sz,
          st.vel.x + vA.x * 8.5 + side.x * 3.5, st.vel.y + (rand() - 0.5) * 1.8, st.vel.z + vA.z * 8.5 + side.z * 3.5,
          isRed ? 1.0 : 0.62, isRed ? 0.55 : 0.88, isRed ? 0.22 : 1.0,
          1.4 + rand() * 1.8, 0.88, 12 + rand() * 10, 1
         );
        }
       }
       if ((config.allowBreakup && !st.noBreakup) && (d <= bh.radius * 2.9 + st.radius * 0.72 || st.tidalDamage >= 1.0)) {
        handleStellarTDE(st, bh);
        continue;
       }
      }
      continue;
     }

     // --- White Dwarf x White Dwarf or Star -> Type Ia Supernova! ---
     if ((a.kind === 'white-dwarf' && (b.kind === 'white-dwarf' || b.kind === 'star')) ||
         (b.kind === 'white-dwarf' && a.kind === 'star')) {
      const minR = (a.radius + b.radius) * 1.1;
      if (d2 < minR * minR) {
       if (!config.allowBreakup || a.noBreakup || b.noBreakup) {
        const cd = pairCooldowns.get(pairKeyFor(a, b));
        if (!cd || runtime.simTime >= cd) handleElasticBounce(a, b);
        continue;
       }
       const wd = a.kind === 'white-dwarf' ? a : b;
       const other = wd === a ? b : a;
       const nmA = a.name, nmB = b.name;
       hideEntityVisual(other);
       other.status = 'supernova';
       triggerTypeIaSupernova(wd, `${nmA} × ${nmB} 突破钱德拉塞卡极限，引发耀眼 Ia 型热核超新星！`);
       continue;
      }
      continue;
     }

     // --- White Dwarf x BH or Neutron ---
     if ((a.kind === 'white-dwarf' && (b.kind === 'bh' || b.kind === 'neutron')) ||
         (b.kind === 'white-dwarf' && (a.kind === 'bh' || a.kind === 'neutron'))) {
      const wd = a.kind === 'white-dwarf' ? a : b;
      const other = wd === a ? b : a;
      const minR = other.radius * 2.4 + wd.radius;
      if (d2 < minR * minR) {
       if (!config.allowBreakup || wd.noBreakup || other.noBreakup) {
        const cd = pairCooldowns.get(pairKeyFor(a, b));
        if (!cd || runtime.simTime >= cd) handleElasticBounce(a, b);
        continue;
       }
       if (other.kind === 'bh') handleNeutronBlackHole(wd, other);
       else triggerTypeIaSupernova(wd, `${wd.name} 撞击 ${other.name}，引爆高能 Ia 型热核超新星！`);
       continue;
      }
      continue;
     }

     // --- Star x Star ---
     if (a.kind === 'star' && b.kind === 'star') {
      const minR = (a.radius + b.radius) * 0.92;
      if (d2 < minR * minR) {
       if (!config.allowBreakup || a.noBreakup || b.noBreakup) {
        const cd = pairCooldowns.get(pairKeyFor(a, b));
        if (!cd || runtime.simTime >= cd) handleElasticBounce(a, b);
        continue;
       }
       if (seg.t < 0.99) {
        a.pos.lerpVectors(a.prevPos, a.pos, seg.t);
        b.pos.lerpVectors(b.prevPos, b.pos, seg.t);
       }
       handleStarStarCollision(a, b);
       continue;
      }
      continue;
     }

     // --- Neutron x Neutron ---
     if (a.kind === 'neutron' && b.kind === 'neutron') {
      const minR = (a.radius + b.radius) * 1.55;
      if (d2 < minR * minR) {
       if (!config.allowBreakup || a.noBreakup || b.noBreakup) {
        const cd = pairCooldowns.get(pairKeyFor(a, b));
        if (!cd || runtime.simTime >= cd) handleElasticBounce(a, b);
        continue;
       }
       handleKilonova(a, b);
       continue;
      }
      continue;
     }

     // --- Neutron x BH ---
     if ((a.kind === 'neutron' && b.kind === 'bh') || (a.kind === 'bh' && b.kind === 'neutron')) {
      const ns = a.kind === 'neutron' ? a : b;
      const bh = a.kind === 'bh' ? a : b;
      const minR = bh.radius * 2.5 + ns.radius;
      if (d2 < minR * minR) {
       if (!config.allowBreakup || ns.noBreakup || bh.noBreakup) {
        const cd = pairCooldowns.get(pairKeyFor(a, b));
        if (!cd || runtime.simTime >= cd) handleElasticBounce(a, b);
        continue;
       }
       handleNeutronBlackHole(ns, bh);
       continue;
      }
      continue;
     }

     // --- Neutron x Star ---
     if ((a.kind === 'neutron' && b.kind === 'star') || (a.kind === 'star' && b.kind === 'neutron')) {
      const ns = a.kind === 'neutron' ? a : b;
      const st = a.kind === 'star' ? a : b;
      const minR = (st.radius + ns.radius) * 0.95;
      if (d2 < minR * minR) {
       if (!config.allowBreakup || ns.noBreakup || st.noBreakup) {
        const cd = pairCooldowns.get(pairKeyFor(a, b));
        if (!cd || runtime.simTime >= cd) handleElasticBounce(a, b);
        continue;
       }
       const pos = st.pos.clone(), vel = st.vel.clone(), tm = st.mass + ns.mass;
       const nsName = ns.name, stName = st.name;
       hideEntityVisual(ns);
       hideEntityVisual(st);
       triggerSupernovaAt(pos, vel, {
        totalMass: Math.max(tm, 13.0),
        title: '脉冲星贯穿 · 诱发超新星',
        detail: `${nsName} 击穿 ${stName} 核心，引发极超新星坍缩`,
        spawnRemnant: true
       });
       continue;
      }
      continue;
     }

     // --- Light body (planet/moon/comet/probe) x BH, Neutron, or White Dwarf ---
     const aLight = isLightKind(a.kind);
     const bLight = isLightKind(b.kind);
     const aCompact = isCompactKind(a.kind);
     const bCompact = isCompactKind(b.kind);

     if ((aLight && bCompact) || (bLight && aCompact)) {
      const p = aLight ? a : b;
      const attr = aCompact ? a : b;
      if (p.kind === 'probe') {
       const hitR = attr.radius * 1.9;
       if (d2 < hitR * hitR && config.allowBreakup && !p.noBreakup) {
        hideEntityVisual(p);
        p.status = 'vaporized';
        stats.vaporized++;
        spawnShockwave(p.pos, { maxRadius: 10, flashSize: 8, dur: 1.2, colorA: [0.6, 1.0, 0.9], colorB: [1.0, 0.6, 0.2] });
        announceEvent('探测器坠毁', `${p.name} 落入 ${attr.name} 视界`, 'tde');
       }
       continue;
      }
      if (attr.kind === 'white-dwarf') {
       const hitR = (attr.radius + p.radius) * 1.05;
       if (d2 < hitR * hitR) {
        if (!config.allowBreakup || p.noBreakup) {
         const cd = pairCooldowns.get(pairKeyFor(a, b));
         if (!cd || runtime.simTime >= cd) handleElasticBounce(a, b);
         continue;
        }
        handleStellarImpact(p, attr);
        checkMassCollapse(attr);
       }
       continue;
      }
      const rocheR = attr.kind === 'bh'
       ? rocheRadiusFor(p.radius, attr.mass, attr.radius)
       : Math.max(7.2, attr.radius * 4.5 + p.radius);
      if (d2 < Math.pow(rocheR * 1.9, 2)) {
       const d = Math.sqrt(d2);
       const stress = 1 - THREE.MathUtils.smoothstep(d, rocheR * 0.94, rocheR * 1.9);
       if (stress > (p._maxTidalThisStep || 0)) {
        p._maxTidalThisStep = stress;
        p._tidalTarget = attr;
       }
       if (d < rocheR * 1.32) {
        if (config.allowBreakup && !p.noBreakup) {
         p.tidalDamage += (0.45 + stress * 1.65) * h;
        }
        if (rand() < Math.min(0.85, (0.22 + stress * 0.65) * h * 26)) {
         vA.copy(attr.pos).sub(p.pos).normalize();
         const side = vB.crossVectors(vA, vUp).normalize();
         const sign = rand() < 0.72 ? 1 : -1;
         spawnDebris(
          p.pos.x + vA.x * p.radius * 1.35 * sign + (rand() - 0.5) * p.radius * 0.5,
          p.pos.y + (rand() - 0.5) * p.radius * 0.45,
          p.pos.z + vA.z * p.radius * 1.35 * sign + (rand() - 0.5) * p.radius * 0.5,
          p.vel.x + vA.x * 4.5 * sign + side.x * 2.4, p.vel.y + (rand() - 0.5) * 1.2, p.vel.z + vA.z * 4.5 * sign + side.z * 2.4,
          p.color.r, p.color.g, p.color.b, 1.1 + rand() * 1.5, 0.55 + stress * 0.45, 12 + rand() * 10, p.isGasOrIce ? 1 : 0
         );
        }
       }
       if (config.allowBreakup && !p.noBreakup && (d <= rocheR * 1.02 || p.tidalDamage >= 1.0)) {
        disruptPlanetTDE(p, attr);
        continue;
       }
      }
      continue;
     }

     // --- Light body x Star ---
     if ((aLight && b.kind === 'star') || (bLight && a.kind === 'star')) {
      const p = aLight ? a : b;
      const st = a.kind === 'star' ? a : b;
      const minR = (st.radius + p.radius) * 0.92;
      if (d2 < minR * minR) {
       if (!config.allowBreakup || p.noBreakup) {
        const distNow = Math.max(a.pos.distanceTo(b.pos), 0.1);
        const norm = vA.copy(b.pos).sub(a.pos).divideScalar(distNow);
        handleElasticBounce(a, b, norm, distNow);
       } else {
        handleStellarImpact(p, st);
       }
       continue;
      }
      continue;
     }

     // --- Planet/Moon/Comet x Planet/Moon/Comet ---
     if ((aLight && a.kind !== 'probe') && (bLight && b.kind !== 'probe')) {
      // Planetary Roche Limit Tidal Disruption -> Saturn-like Debris Ring Formation!
      const heavy = a.mass >= b.mass ? a : b;
      const small = heavy === a ? b : a;
      if (
       config.allowBreakup && !config.conservation && !small.noBreakup &&
       heavy.kind === 'planet' && heavy.radius >= 2.8 &&
       heavy.mass >= small.mass * 10 &&
       (small.kind === 'moon' || small.kind === 'comet' || small.radius <= heavy.radius * 0.48)
      ) {
       const rochePlanetary = heavy.radius * 2.42;
       if (d2 < rochePlanetary * rochePlanetary) {
        const d = Math.sqrt(d2);
        const stress = 1 - THREE.MathUtils.smoothstep(d, heavy.radius * 1.45, rochePlanetary);
        if (stress > (small._maxTidalThisStep || 0)) {
         small._maxTidalThisStep = stress;
         small._tidalTarget = heavy;
        }
        small.tidalDamage = (small.tidalDamage || 0) + (0.55 + stress * 1.85) * h;
        if (rand() < Math.min(0.8, (0.28 + stress * 0.65) * h * 26)) {
         vA.copy(heavy.pos).sub(small.pos).normalize();
         const side = vB.crossVectors(vA, vUp).normalize();
         const sgn = rand() < 0.5 ? 1 : -1;
         spawnDebris(
          small.pos.x + vA.x * small.radius * 1.15 * sgn,
          small.pos.y + (rand() - 0.5) * 0.4,
          small.pos.z + vA.z * small.radius * 1.15 * sgn,
          small.vel.x + side.x * 3.8 * sgn, small.vel.y + (rand() - 0.5) * 0.6, small.vel.z + side.z * 3.8 * sgn,
          small.color.r, small.color.g, small.color.b, 0.9 + rand() * 1.1, 0.5 + stress * 0.4, 14 + rand() * 10, small.isGasOrIce ? 1 : 0
         );
        }
        if (d <= heavy.radius * 1.55 || small.tidalDamage >= 1.0) {
         const smName = small.name;
         const smCol = [
          THREE.MathUtils.clamp(small.color.r * 0.9 + 0.14, 0.35, 1),
          THREE.MathUtils.clamp(small.color.g * 0.9 + 0.14, 0.35, 1),
          THREE.MathUtils.clamp(small.color.b * 0.9 + 0.16, 0.35, 1)
         ];
         const radial = vA.copy(small.pos).sub(heavy.pos);
         const orbitDist = Math.max(heavy.radius * 1.65, radial.length());
         radial.normalize();
         const tang = vB.crossVectors(vUp, radial).normalize();
         for (let k = 0; k < 110; k++) {
          const arcAng = (k / 110) * Math.PI * 1.65 - 0.35;
          const ca = Math.cos(arcAng), sa = Math.sin(arcAng);
          const rx = radial.x * ca + tang.x * sa;
          const rz = radial.z * ca + tang.z * sa;
          const rRing = orbitDist * (0.86 + rand() * 0.42);
          const vOrb = Math.sqrt(Math.max(0.5, Math.abs(gUnit()) * heavy.mass * Math.max(1, (config.planetGravityBoost || 1) * 0.35) / Math.max(rRing, 1.5)));
          const tx = -rz, tz = rx;
          spawnDebris(
           heavy.pos.x + rx * rRing,
           heavy.pos.y + (rand() - 0.5) * 0.45,
           heavy.pos.z + rz * rRing,
           heavy.vel.x + tx * vOrb + (rand() - 0.5) * 1.1,
           heavy.vel.y + (rand() - 0.5) * 0.4,
           heavy.vel.z + tz * vOrb + (rand() - 0.5) * 1.1,
           smCol[0], smCol[1], smCol[2], 0.85 + rand() * 1.15, 0.62, 18 + rand() * 14, small.isGasOrIce ? 1 : 0
          );
         }
         runtime.onBeforeCataclysm?.();
         attachOrBoostDebrisRing(heavy, { color: smCol, heat: 0.72, density: 0.94 });
         hideEntityVisual(small);
         small.status = 'shredded';
         stats.shredded = (stats.shredded || 0) + 1;
         spawnShockwave(small.pos, { maxRadius: Math.max(10, heavy.radius * 3.2), flashSize: 9, dur: 1.5, colorA: smCol, colorB: [0.85, 0.92, 1.0] });
         announceEvent('洛希极限 · 潮汐解体成环', `${smName} 跌入 ${heavy.name} 洛希极限被潮汐撕裂，残骸铺展为持久碎屑星环！`, 'tde', 24.0, heavy.id);
         unlockEgg('roche-ring', `${smName} 跌入 ${heavy.name} 洛希极限化作持久行星星环！`);
         continue;
        }
       }
      }

      const minR = (a.radius + b.radius) * 0.96;
      if (d2 < minR * minR) {
       const cd = pairCooldowns.get(pairKeyFor(a, b));
       if (cd && runtime.simTime < cd) continue;
       if (seg.t < 0.99) {
        a.pos.lerpVectors(a.prevPos, a.pos, seg.t);
        b.pos.lerpVectors(b.prevPos, b.pos, seg.t);
       }
       handlePlanetImpact(a, b);
       continue;
      }
     }
    }
   }

   // Decay tidal stress smoothly for bodies outside Roche zones
   for (const e of ents) {
    if (!e.alive || e.dimensionState) continue;
    if ((e._maxTidalThisStep || 0) > 0.005) {
     e.tidalStress = Math.max((e.tidalStress || 0) * Math.exp(-h * 2.5), e._maxTidalThisStep);
    } else {
     e.tidalStress = (e.tidalStress || 0) * Math.exp(-h * 2.4);
     if (e.tidalDamage) e.tidalDamage = Math.max(0, e.tidalDamage - h * 0.25);
    }
   }
  }

  // Update system barycenter & barycenter velocity across all alive bodies
  let sumM = 0, bx = 0, by = 0, bz = 0, vx = 0, vy = 0, vz = 0;
  for (const e of runtime.sim.entities) {
   if (!e.alive || e.dimensionState) continue;
   sumM += e.mass;
   bx += e.pos.x * e.mass; by += e.pos.y * e.mass; bz += e.pos.z * e.mass;
   vx += e.vel.x * e.mass; vy += e.vel.y * e.mass; vz += e.vel.z * e.mass;
  }
  if (sumM > 1e-4) {
   runtime.sim.barycenter.set(bx / sumM, by / sumM, bz / sumM);
   runtime.sim.baryVel.set(vx / sumM, vy / sumM, vz / sumM);
   runtime.sim.barySpeed = Math.hypot(vx / sumM, vz / sumM);
  }

  // Easter Egg monitors: Three-Body Chaos (>=3 stars) & All-Consumed Singularity Void!
  const aliveStars = runtime.sim.entities.filter(e => e.alive && e.kind === 'star');
  runtime.threeBodyActive = aliveStars.length >= 3;
  if (runtime.threeBodyActive && !unlockedEggs.has('three-body')) {
   unlockEgg('three-body', '场内已集齐三颗恒星，行星标签切换实时恒纪元 / 乱纪元温态！');
  }
  const aliveWorlds = runtime.sim.entities.filter(e => e.alive && (e.kind === 'planet' || e.kind === 'moon' || e.kind === 'comet'));
  const aliveBHs = runtime.sim.entities.filter(e => e.alive && e.kind === 'bh');
  if (!runtime.voidPrompted && aliveStars.length === 0 && aliveWorlds.length === 0 && aliveBHs.length >= 1) {
   runtime.voidPrompted = true;
   unlockEgg('big-bang', '万物已被奇点吞噬殆尽，宇宙陷入寂静——点击右侧按钮以大爆炸重开新星系！', {
    label: '✦ 奇点大爆炸重开',
    onClick: () => triggerPhenomenon('big-bang')
   });
  }

  // Relativistic Pulsar Bipolar Jet Sweeping: radiation push, thermal spike & civilization gamma alert
  const alivePulsars = runtime.sim.entities.filter(e => e.alive && !e.dimensionState && e.kind === 'neutron');
  if (alivePulsars.length > 0) {
   const beamMaxLen = 32;
   for (const ns of alivePulsars) {
    let axis = ns._beamAxis;
    if (!axis) {
     const yaw = (ns.spinAngle || 0) + (ns.seed || 0);
     const sT = Math.sin(0.56), cT = Math.cos(0.56);
     axis = vD.set(-sT * Math.cos(yaw), cT, sT * Math.sin(yaw)).normalize();
    }
    for (const target of runtime.sim.entities) {
     if (!target.alive || target.dimensionState || target === ns || !isLightKind(target.kind)) continue;
     vA.copy(target.pos).sub(ns.pos);
     const axial = vA.dot(axis);
     const absAx = Math.abs(axial);
     if (absAx < 3.2 || absAx > beamMaxLen) continue;
     vB.copy(vA).addScaledVector(axis, -axial); // perpendicular offset from jet core
     const coneR = 0.85 + absAx * 0.135 + target.radius;
     const perpSq = vB.lengthSq();
     if (perpSq > coneR * coneR) continue;
     const proximity = 1 - Math.sqrt(perpSq) / coneR;
     const falloff = (1 - absAx / beamMaxLen) * (0.45 + 0.55 * proximity);
     const stepDt = Math.min(dtSim, 0.25);
     if (!target.pinned) {
      const pushDir = axial >= 0 ? 1 : -1;
      const pushMag = (2.8 * falloff * stepDt) / Math.max(target.mass * 8, 0.12);
      target.vel.addScaledVector(axis, pushDir * Math.min(pushMag, 1.8));
     }
     if (target.kind !== 'probe') {
      target.temperature = Math.min(4200, (target.temperature || 280) + 680 * falloff * stepDt);
      target.lavaHeat = Math.min(1.0, Math.max(target.lavaHeat || 0, 0.32 + 0.52 * falloff));
      target.tempHold = Math.max(target.tempHold || 0, 1.8);
      if (target.impactDir) target.impactDir.copy(ns.pos).sub(target.pos).normalize();
     }
     if (rand() < Math.min(0.85, 0.28 + falloff * 0.6)) {
      const dirSign = axial >= 0 ? 1 : -1;
      spawnDebris(
       target.pos.x + (rand() - 0.5) * target.radius,
       target.pos.y + (rand() - 0.5) * target.radius,
       target.pos.z + (rand() - 0.5) * target.radius,
       target.vel.x + axis.x * dirSign * (8 + rand() * 8),
       target.vel.y + axis.y * dirSign * (8 + rand() * 8),
       target.vel.z + axis.z * dirSign * (8 + rand() * 8),
       0.62, 0.88, 1.0, 0.9 + rand() * 1.2, 0.85, 4 + rand() * 4, 1
      );
     }
     const lastHit = target._lastPulsarSweep || -99;
     if (runtime.simTime - lastHit > 3.5) {
      target._lastPulsarSweep = runtime.simTime;
      runtime.onPulsarBeamHit?.(ns, target, falloff);
     }
    }
   }
  }

  stepDebris(dtSim);
 }

 function stepDebris(dtSim) {
  if (!runtime.sim || dtSim <= 0) return;
  const G = gUnit();
  const heavy = runtime.sim.entities
   .filter(e => e.alive && (e.kind === 'bh' || e.kind === 'star' || e.kind === 'neutron' || e.kind === 'white-dwarf'))
   .sort((a, b) => b.mass - a.mass)
   .slice(0, 4);

  const nH = heavy.length;
  const debrisSubs = Math.min(12, Math.max(2, Math.ceil(dtSim / 0.06)));
  const h = dtSim / debrisSubs;
  let aliveCount = 0;

  for (let i = 0; i < MAX_DEBRIS; i++) {
   let life = dLife[i];
   if (life <= 0) continue;
   life -= dtSim / dMaxLife[i];
   if (life <= 0) {
    dLife[i] = 0;
    continue;
   }

   const i3 = i * 3;
   let px = dPos[i3], py = dPos[i3 + 1], pz = dPos[i3 + 2];
   let vx = dVel[i3], vy = dVel[i3 + 1], vz = dVel[i3 + 2];
   let absorbed = false;

   for (let sub = 0; sub < debrisSubs; sub++) {
    let ax = 0, ay = 0, az = 0;
    let heated = false;
    for (let k = 0; k < nH; k++) {
     const attr = heavy[k];
     const dx = attr.pos.x - px, dy = attr.pos.y - py, dz = attr.pos.z - pz;
     const r2 = dx * dx + dy * dy + dz * dz;
     const capR = attr.kind === 'bh' ? attr.radius * 1.85 : attr.radius * 0.95;
     if (r2 < capR * capR) {
      absorbed = true;
      if (attr.kind === 'bh') {
       attr.flare = Math.min(1.8, (attr.flare || 0) + 0.008);
      }
      break;
     }
     const soft2 = attr.kind === 'bh' ? 9.0 : 16.0;
     const acc = (G * attr.mass) / Math.pow(r2 + soft2, 1.5);
     ax += dx * acc; ay += dy * acc; az += dz * acc;
     if (attr.kind === 'bh' && r2 < Math.pow(attr.radius * 8.2, 2)) heated = true;
    }
    if (absorbed) break;

    vx += ax * h; vy += ay * h; vz += az * h;
    if (heated) {
     const dragK = Math.exp(-0.18 * h);
     vx *= dragK; vy *= dragK; vz *= dragK;
     dHeat[i] = Math.min(1.0, dHeat[i] + h * 0.55);
    } else {
     dHeat[i] = Math.max(0.08, dHeat[i] * Math.exp(-0.065 * h));
    }
    px += vx * h; py += vy * h; pz += vz * h;
   }

   if (absorbed) {
    dLife[i] = 0;
    continue;
   }
   dPos[i3] = px; dPos[i3 + 1] = py; dPos[i3 + 2] = pz;
   dVel[i3] = vx; dVel[i3 + 1] = vy; dVel[i3 + 2] = vz;
   dLife[i] = life;
   aliveCount++;
  }

  runtime.activeDebrisCount = aliveCount;
  dPosAttr.needsUpdate = true;
  dColAttr.needsUpdate = true;
  dSizeAttr.needsUpdate = true;
  dHeatAttr.needsUpdate = true;
  dLifeAttr.needsUpdate = true;
 }

 // ==========================================================================
 // 11. APPLY 3D VISUALS, DYNAMIC LIGHT, METRIC WELLS & LABELS
 // ==========================================================================

 let transactionDepth = 0;
 function conserved(handler,args,isCataclysm=true) {
  if (isCataclysm && !transactionDepth) runtime.onBeforeCataclysm?.();
  if (!config.conservation || transactionDepth) return handler(...args);
  const checkpoint = runtime.conservation.beginTransaction();
  transactionDepth++;
  let result;
  try { result = handler(...args); }
  finally { transactionDepth--; }
  const audit = runtime.conservation.endTransaction(checkpoint);
  if (!audit.ok) {
   const rollback = runtime.conservation.abortTransaction(checkpoint);
   for (const e of rollback.restored) if (!runtime.sim.entities.includes(e)) runtime.sim.entities.push(e);
   for (const e of rollback.discarded) hideEntityVisual(e);
   announceEvent('守恒约束保留了物质', '本次灾变超出可用能量，天体已恢复。可增加碰撞速度或光粒能级。', 'info');
   return false;
  }
  if (runtime.sim?.bh?.alive) config.bhMass = runtime.sim.bh.mass;
  return result;
 }
 function triggerSupernovaAt(...args) { return conserved(classic_triggerSupernovaAt,args); }
 function handleStarStarCollision(...args) { return conserved(classic_handleStarStarCollision,args); }
 function handleStellarTDE(...args) { return conserved(classic_handleStellarTDE,args); }
 function handleBlackHoleMerger(...args) { return conserved(classic_handleBlackHoleMerger,args); }
 function handleKilonova(...args) { return conserved(classic_handleKilonova,args); }
 function handleNeutronBlackHole(...args) { return conserved(classic_handleNeutronBlackHole,args); }
 function disruptPlanetTDE(...args) { return conserved(classic_disruptPlanetTDE,args); }
 function handleElasticBounce(...args) { return conserved(classic_handleElasticBounce,args,false); }
 function triggerTypeIaSupernova(...args) { return conserved(classic_triggerTypeIaSupernova,args); }
 function triggerSpinBreakup(...args) { return conserved(classic_triggerSpinBreakup,args); }
 function handleGrazingStrip(...args) { return conserved(classic_handleGrazingStrip,args); }
 function handlePlanetImpact(...args) { return conserved(classic_handlePlanetImpact,args); }
 function handleStellarImpact(...args) { return conserved(classic_handleStellarImpact,args); }
 function checkMassCollapse(...args) { return conserved(classic_checkMassCollapse,args); }
 function detonateBody(...args) { return conserved(classic_detonateBody,args); }

 return {triggerSupernovaAt, handleStarStarCollision, handleStellarTDE, handleBlackHoleMerger, handleKilonova, handleNeutronBlackHole, disruptPlanetTDE, handleElasticBounce, triggerTypeIaSupernova, triggerSpinBreakup, pairKeyFor, handleGrazingStrip, handlePlanetImpact, handleStellarImpact, checkMassCollapse, detonateBody, stepPhysics, stepDebris};
}
