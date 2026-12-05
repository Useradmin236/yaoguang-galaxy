// Procedural zero-asset Web Audio synthesizer for the Cosmic Sandbox.
// Muted by default; activates cleanly on explicit user toggle without external files.

export function createSandboxAudio() {
 let ctx = null;
 let master = null;
 let droneOsc = null;
 let droneSub = null;
 let droneFilter = null;
 let droneGain = null;
 let stopTimer = null;
 let enabled = false;

 function ensureContext() {
  if (ctx) return true;
  const AudioCtx = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
  if (!AudioCtx) return false;
  try {
   ctx = new AudioCtx();
   master = ctx.createGain();
   master.gain.value = 0.28;
   master.connect(ctx.destination);
   return true;
  } catch {
   ctx = null;
   return false;
  }
 }

 function startDrone() {
  if (!ctx || !master || droneOsc) return;
  if (stopTimer) { clearTimeout(stopTimer); stopTimer = null; }
  try {
   droneFilter = ctx.createBiquadFilter();
   droneFilter.type = 'lowpass';
   droneFilter.frequency.value = 145;
   droneGain = ctx.createGain();
   droneGain.gain.value = 0.0001;
   droneGain.gain.exponentialRampToValueAtTime(0.085, ctx.currentTime + 0.9);

   droneOsc = ctx.createOscillator();
   droneOsc.type = 'sine';
   droneOsc.frequency.value = 55;
   droneSub = ctx.createOscillator();
   droneSub.type = 'triangle';
   droneSub.frequency.value = 82.4;

   droneOsc.connect(droneFilter);
   droneSub.connect(droneFilter);
   droneFilter.connect(droneGain);
   droneGain.connect(master);
   droneOsc.start();
   droneSub.start();
  } catch { /* ignore headless audio restriction */ }
 }

 function stopDrone() {
  if (stopTimer) { clearTimeout(stopTimer); stopTimer = null; }
  if (!droneOsc) return;
  try {
   const now = ctx ? ctx.currentTime : 0;
   const o1 = droneOsc, o2 = droneSub, flt = droneFilter, gn = droneGain;
   droneOsc = null;
   droneSub = null;
   droneFilter = null;
   droneGain = null;
   if (gn && ctx) {
    gn.gain.cancelScheduledValues(now);
    gn.gain.setTargetAtTime(0.0001, now, 0.08);
   }
   stopTimer = setTimeout(() => {
    stopTimer = null;
    try { o1.stop(); o1.disconnect(); } catch {}
    try { o2.stop(); o2.disconnect(); } catch {}
    try { flt?.disconnect(); } catch {}
    try { gn?.disconnect(); } catch {}
   }, 320);
  } catch {}
 }

 function setEnabled(on) {
  enabled = !!on;
  if (!enabled) {
   stopDrone();
   return false;
  }
  if (!ensureContext()) {
   enabled = false;
   return false;
  }
  try {
   if (ctx.state === 'suspended') ctx.resume();
   startDrone();
  } catch {}
  return true;
 }

 function play(kind = 'impact', intensity = 1) {
  if (!enabled || !ctx || !master) return;
  try {
   if (ctx.state === 'suspended') ctx.resume();
   const now = ctx.currentTime;
   const amp = Math.min(1.4, Math.max(0.2, intensity));

   if (kind === 'particle') {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1680, now);
    osc.frequency.exponentialRampToValueAtTime(190, now + 0.28);
    g.gain.setValueAtTime(0.14 * amp, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.30);
    osc.connect(g); g.connect(master);
    osc.start(now); osc.stop(now + 0.32);
   } else if (kind === 'foil') {
    [528, 792, 1188].forEach((freq, idx) => {
     const osc = ctx.createOscillator();
     const g = ctx.createGain();
     osc.type = 'sine';
     osc.frequency.setValueAtTime(freq, now + idx * 0.06);
     osc.frequency.exponentialRampToValueAtTime(freq * 0.94, now + 1.4);
     g.gain.setValueAtTime(0.0001, now + idx * 0.06);
     g.gain.linearRampToValueAtTime(0.06 * amp, now + idx * 0.06 + 0.14);
     g.gain.exponentialRampToValueAtTime(0.0001, now + 1.5);
     osc.connect(g); g.connect(master);
     osc.start(now + idx * 0.06); osc.stop(now + 1.55);
    });
   } else if (kind === 'gw') {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(52, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.36);
    osc.frequency.exponentialRampToValueAtTime(64, now + 1.05);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.22 * amp, now + 0.30);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 1.15);
    osc.connect(g); g.connect(master);
    osc.start(now); osc.stop(now + 1.18);
   } else if (kind === 'dyson') {
    [330, 495, 660].forEach((freq, idx) => {
     const osc = ctx.createOscillator();
     const g = ctx.createGain();
     osc.type = 'triangle';
     osc.frequency.setValueAtTime(freq, now + idx * 0.05);
     g.gain.setValueAtTime(0.0001, now + idx * 0.05);
     g.gain.linearRampToValueAtTime(0.065 * amp, now + idx * 0.05 + 0.10);
     g.gain.exponentialRampToValueAtTime(0.0001, now + 0.95);
     osc.connect(g); g.connect(master);
     osc.start(now + idx * 0.05); osc.stop(now + 1.0);
    });
   } else if (kind === 'chrono-slow' || kind === 'chrono-fast') {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    const fast = kind === 'chrono-fast';
    osc.frequency.setValueAtTime(fast ? 220 : 520, now);
    osc.frequency.exponentialRampToValueAtTime(fast ? 880 : 120, now + 0.48);
    g.gain.setValueAtTime(0.11 * amp, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.52);
    osc.connect(g); g.connect(master);
    osc.start(now); osc.stop(now + 0.55);
   } else if (kind === 'pulsar-beam') {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.24);
    g.gain.setValueAtTime(0.08 * amp, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
    osc.connect(g); g.connect(master);
    osc.start(now); osc.stop(now + 0.28);
   } else if (kind === 'wormhole' || kind === 'whitehole') {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(kind === 'whitehole' ? 140 : 260, now);
    osc.frequency.exponentialRampToValueAtTime(kind === 'whitehole' ? 620 : 480, now + 0.42);
    g.gain.setValueAtTime(0.12 * amp, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
    osc.connect(g); g.connect(master);
    osc.start(now); osc.stop(now + 0.48);
   } else {
    // Deep sub-bass cosmic impact / supernova boom
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(kind === 'supernova' ? 118 : 92, now);
    osc.frequency.exponentialRampToValueAtTime(26, now + (kind === 'supernova' ? 0.95 : 0.45));
    g.gain.setValueAtTime(0.24 * amp, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + (kind === 'supernova' ? 1.0 : 0.48));
    osc.connect(g); g.connect(master);
    osc.start(now); osc.stop(now + (kind === 'supernova' ? 1.05 : 0.5));
   }
  } catch {}
 }

 function dispose() {
  stopDrone();
  if (ctx) {
   try { ctx.close(); } catch {}
   ctx = null;
   master = null;
  }
  enabled = false;
 }

 return {
  setEnabled,
  play,
  dispose,
  get enabled() { return enabled; }
 };
}
