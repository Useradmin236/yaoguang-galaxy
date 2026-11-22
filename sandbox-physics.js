// Pairwise gravity and swept collision geometry; renderer independent.
import { isLightKind } from './sandbox-utils.js';
export function segmentMinDistSq(a0, a1, b0, b1) {
  const rx = a0.x - b0.x, ry = a0.y - b0.y, rz = a0.z - b0.z;
  const vx = (a1.x - a0.x) - (b1.x - b0.x);
  const vy = (a1.y - a0.y) - (b1.y - b0.y);
  const vz = (a1.z - a0.z) - (b1.z - b0.z);
  const vv = vx * vx + vy * vy + vz * vz;
  let t = 0;
  if (vv > 1e-9) {
   t = -(rx * vx + ry * vy + rz * vz) / vv;
   if (t < 0) t = 0;
   else if (t > 1) t = 1;
  }
  const dx = rx + vx * t, dy = ry + vy * t, dz = rz + vz * t;
  return { d2: dx * dx + dy * dy + dz * dz, t };
 }

export function integrateAccelerations(entities, G, pairGravityMult, useAcc = true, conservative = false) {
  for (let i = 0; i < entities.length; i++) {
   const e = entities[i];
   (useAcc ? e.acc : e.accNext).set(0, 0, 0);
  }
  for (let i = 0; i < entities.length; i++) {
   const a = entities[i];
   if (!a.alive) continue;
   const accA = useAcc ? a.acc : a.accNext;
   for (let j = i + 1; j < entities.length; j++) {
    const b = entities[j];
    if (!b.alive) continue;
    const accB = useAcc ? b.acc : b.accNext;

    const dx = b.pos.x - a.pos.x;
    const dy = b.pos.y - a.pos.y;
    const dz = b.pos.z - a.pos.z;
    const r2 = dx * dx + dy * dy + dz * dz;

    const heavyPair = !isLightKind(a.kind) || !isLightKind(b.kind);
    const soft = heavyPair ? (a.radius + b.radius) * 0.28 + 0.95 : (a.radius + b.radius) * 0.20 + 0.28;
    const denom = Math.pow(r2 + soft * soft, 1.5);
    const pairG = G * pairGravityMult(a.kind, b.kind);
    const inv = pairG / denom;

    const r = Math.sqrt(r2);
    const cap = 125 / (r + 0.42);
    const fA = conservative ? inv * b.mass : Math.sign(inv) * Math.min(Math.abs(inv * b.mass), cap);
    const fB = conservative ? inv * a.mass : Math.sign(inv) * Math.min(Math.abs(inv * a.mass), cap);

    if (!a.pinned) {
     accA.x += dx * fA; accA.y += dy * fA; accA.z += dz * fA;
    }
    if (!b.pinned) {
     accB.x -= dx * fB; accB.y -= dy * fB; accB.z -= dz * fB;
    }
   }
  }
 }
