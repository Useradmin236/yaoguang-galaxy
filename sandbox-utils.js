// Shared units, numeric controls and deterministic helpers.
export const NOISE_GLSL = `
float hash3(vec3 p){p=fract(p*.3183099+vec3(.1,.2,.3));p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float noise3(vec3 x){
 vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(
  mix(mix(hash3(i),hash3(i+vec3(1,0,0)),f.x),mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),f.x),f.y),
  mix(mix(hash3(i+vec3(0,0,1)),hash3(i+vec3(1,0,1)),f.x),mix(hash3(i+vec3(0,1,1)),hash3(i+vec3(1,1,1)),f.x),f.y),
  f.z);
}
float fbm3(vec3 p){
 float v=0.,a=.5;
 for(int i=0;i<5;i++){v+=a*noise3(p);p=p*2.03+vec3(11.7,5.3,7.9);a*=.5;}
 return v;
}
`;

export const PLANET_MASSES = Object.freeze({
 jixi: 0.038,
 mingai: 0.11,
 lingxi: 0.068,
 suxian: 0.145,
 xunqi: 0.058,
 qitang: 0.074
});

export const MU_STAR_BASE = 920;
export const STAR_MASS = 6.1;
export const STAR_RADIUS = 5.1;
export const DEFAULT_ORBIT_SPREAD = 2.0;
export const MAX_DEBRIS = 4200;
export const TRAIL_LEN = 110;
export const MAX_SHOCKS = 20;
export const PREVIEW_STEPS = 72;
export const MAX_ALIVE_BODIES = 48;
export const ARENA_LIMIT = 680;

export function isLightKind(kind) {
 return kind === 'planet' || kind === 'moon' || kind === 'comet' || kind === 'probe';
}
export function isCompactKind(kind) {
 return kind === 'bh' || kind === 'neutron' || kind === 'white-dwarf';
}
export function isGravitatingKind(kind) {
 return kind === 'bh' || kind === 'star' || kind === 'neutron' || kind === 'white-dwarf' || kind === 'planet';
}
export function speedToSlider(speed) {
 if (speed <= 0) return 0;
 const clamped = Math.max(0.05, Math.min(100, speed));
 return (Math.log(clamped / 0.05) / Math.log(2000)) * 100;
}
export function sliderToSpeed(val) {
 const v = Math.max(0, Math.min(100, Number(val) || 0));
 const raw = 0.05 * Math.pow(2000, v / 100);
 if (raw < 0.2) return +raw.toFixed(2);
 if (raw < 2) return +raw.toFixed(2);
 if (raw < 10) return +raw.toFixed(1);
 return Math.round(raw);
}
export function formatSpeedMult(spd) {
 if (spd <= 0) return '0';
 if (spd < 0.02) return `${+spd.toFixed(4)}`;
 if (spd < 0.2) return `${+spd.toFixed(3)}`;
 if (spd < 2) return `${+spd.toFixed(2)}`;
 if (spd < 10) return `${+spd.toFixed(1)}`;
 return `${Math.round(spd)}`;
}
export function visualRadiusFor(r) {
 if (!Number.isFinite(r)) return 2.0;
 if (r <= 18) return Math.max(0.25, r);
 return Math.min(42, 18 + Math.log1p(r - 18) * 6.0);
}
export function parseNumericInput(raw) {
 if (typeof raw === 'number') return Number.isFinite(raw) ? raw : NaN;
 const cleaned = String(raw ?? '').trim().replace(/,/g, '');
 const m = cleaned.match(/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/i);
 if (!m) return NaN;
 const v = Number(m[0]);
 return Number.isFinite(v) ? v : NaN;
}
export function formatCompactNum(v, decimals = 2) {
 if (!Number.isFinite(v)) return '0';
 if (Math.abs(v) >= 1000) return String(Math.round(v));
 if (Math.abs(v) >= 100) return String(+v.toFixed(Math.min(decimals, 1)));
 return String(+v.toFixed(decimals));
}

export function makeRand(seed) {
 let s = seed | 0;
 return () => {
  s = (s + 0x6D2B79F5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
 };
}

export function lookTone(LOOK) {
 if (LOOK?.diagram) {
  return {
   grid: [0.42, 0.78, 0.98],
   accent: [0.85, 0.94, 1.0],
   roche: 0x7ac4ee,
   bary: 0x9cd8ff
  };
 }
 if (/nebula/.test(LOOK?.sky || '')) {
  return {
   grid: [0.70, 0.56, 0.96],
   accent: [0.95, 0.80, 0.98],
   roche: 0xd4a8ff,
   bary: 0xe6c8ff
  };
 }
 if (LOOK?.starTint && LOOK.starTint[2] < 0.95) {
  return {
   grid: [0.86, 0.72, 0.50],
   accent: [1.0, 0.86, 0.62],
   roche: 0xe6be84,
   bary: 0xf4d8a6
  };
 }
 return {
  grid: [0.54, 0.78, 0.96],
  accent: [0.96, 0.78, 0.54],
  roche: 0xe4b578,
  bary: 0x9fd0f0
 };
}

export function kindLabel(e) {
 if (e.kind === 'bh') return '克尔黑洞';
 if (e.kind === 'star') return e.subType === 'star-red' ? '红巨星' : '主序蓝星';
 if (e.kind === 'white-dwarf') return '致密白矮星';
 if (e.kind === 'neutron') return '磁化脉冲星';
 if (e.kind === 'probe') return '弹弓探测器';
 if (e.kind === 'moon') return '冰质卫星';
 if (e.kind === 'comet') return '冰核彗星';
 if (e.subType === 'brown-dwarf') return '暗红褐矮星';
 return e.isGasOrIce ? '气态巨行星' : '岩质行星';
}

