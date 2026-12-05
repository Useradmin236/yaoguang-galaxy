import { createSandboxDynamics } from './sandbox-dynamics.js';
// Interactive N-Body Cosmic Sandbox 2.0 for Yaoguang Observatory.
// Full Velocity Verlet mutual gravity across original + dynamically spawned bodies
// (rocky planets, ringed gas giants, comet clusters, blue/red giant stars, rotating
// twin-beam pulsars, procedural Kerr black holes, and gravitational-slingshot probes).
// Features unrestricted 3D camera freedom (pan, WASD/QE flight, follow-cam, quick views),
// pull-back slingshot spawning with 72-step gravity-bent trajectory prediction,
// live body inspector with mass-induced self-collapse, and full cataclysm physics:
// Star x Star supernovae & remnants, Star x BH stellar TDE + GRB, BH x BH gravitational-wave
// ringdown mergers, NS x NS kilonovae, Roche planetary TDE, molten mergers & shatters.

import { resetStellarLighting } from './materials.js';
import { createSandboxBlackHoleVisual } from './blackhole-optics.js';
import { SPAWN_CATALOG, createSandboxBodyFactory } from './sandbox-bodies.js';
import {
 SANDBOX_SCENARIOS,
 SANDBOX_PHENOMENA,
 SANDBOX_EGGS,
 SANDBOX_WONDERS_CHALLENGES,
 computeEraTag,
 applySandboxScenario
} from './sandbox-scenarios.js';

import { NOISE_GLSL, PLANET_MASSES, MU_STAR_BASE, STAR_MASS, STAR_RADIUS, DEFAULT_ORBIT_SPREAD, MAX_DEBRIS, TRAIL_LEN, MAX_SHOCKS, PREVIEW_STEPS, MAX_ALIVE_BODIES, ARENA_LIMIT, isLightKind, isCompactKind, isGravitatingKind, speedToSlider, sliderToSpeed, formatSpeedMult, visualRadiusFor, parseNumericInput, formatCompactNum, makeRand, lookTone, kindLabel } from './sandbox-utils.js';
import { integrateAccelerations, segmentMinDistSq } from './sandbox-physics.js';
import { createBanner, createCameraBar, createInspector, createDock, closeDockPanels } from './sandbox-ui.js';
import { createConservationEngine, createRemnantDisplay } from './sandbox-conservation.js';
import { createSandboxWeapons } from './sandbox-weapons.js';
import { createCivilizationEngine } from './sandbox-civilizations.js';
import { createWeaponControls } from './sandbox-tool-controls.js';
import { createStrikeController } from './sandbox-strikes.js';
import { createSandboxAudio } from './sandbox-audio.js';
import { createSandboxWonders } from './sandbox-wonders.js';

export function createCosmicSandbox({
 THREE,
 scene,
 camera,
 renderer,
 controls,
 bodies = [],
 blackHole = null,
 star = null,
 corona = null,
 halo = null,
 lightPosition = null,
 belt = null,
 dust = null,
 LOOK,
 hdrBoost,
 singularityDef,
 onEvent = () => {},
 onEnter = () => {},
 onExit = () => {}
}) {
 const tone = lookTone(LOOK);
 const rand = makeRand(4099);
 const bodyFactory = createSandboxBodyFactory({ THREE, lightPosition, hdrBoost, LOOK, blackHoleFactory: options => createSandboxBlackHoleVisual({ ...options, renderer, camera }) });
 const observatoryCivilizations = new Map(bodies.map(b => [b, b.surface?.material?.uniforms?.uCivilization?.value ?? 0]));

 const root = new THREE.Group();
 root.name = 'Cosmic Sandbox';
 root.visible = false;
 scene.add(root);

 const dynamicGroup = new THREE.Group();
 dynamicGroup.name = 'Sandbox dynamic bodies';
 root.add(dynamicGroup);

 // Saved baselines for pristine restoration on exit.
 const baseStarScale = star ? star.scale.clone() : new THREE.Vector3(5.1, 4.85, 5.1);
 const baseCoronaScale = corona ? corona.scale.clone() : new THREE.Vector3(5.75, 5.75, 5.75);
 const baseBhRadius = singularityDef?.radius || 2.1;
 const baseBhMass = singularityDef?.massSolar || 12.4;

 // Configuration state
 const config = {
  tool: 'orbit', // 'orbit' | 'spawn' | 'grab'
  spawnType: 'moon-ice',
  spawnMode: 'orbit', // 'stationary' | 'orbit' | 'slingshot'
  spawnRetrograde: false,
  spawnY: 0,
  scenario: 'default',
  showScenarios: false,
  showLaws: false,
  timeScale: 1,
  bhMass: baseBhMass,
  gravityScale: 1,
  planetGravityBoost: 3.0,
  orbitSpread: DEFAULT_ORBIT_SPREAD,
  drag: 0,
  collisionMode: 'realistic', // 'realistic' | 'accrete' | 'elastic'
  allowBreakup: true,
  conservation: false,
  hudHidden: false,
  radarOpen: false,
  logOpen: false,
  overlays: false,
  autoBulletTime: true
 };

 let savedSnapshot = null;
 const pairCooldowns = new Map();
 const eventLog = [];
 const MAX_EVENT_LOG = 40;

 const unlockedEggs = new Set();
 const unlockedChallenges = new Set();
 let voidPrompted = false;
 let threeBodyActive = false;

 let active = false;
 let simTime = 0;
 let simAge = 0;
 let bulletTimer = 0;
 let bulletDuration = 1.65;
 let bulletFloor = 0.18;
 let bloomSurge = 0;
 let rippleSurge = 0;
 let bannerTimer = 0;
 let lastSimTimeFromHost = 0;
 let spawnCounter = 0;
 const typeCounters = Object.create(null);

 // Camera freedom, WASD flight & Follow-cam state
 let savedControls = null;
 let followEntity = null;
 const followLastPos = new THREE.Vector3();
 let selectedEntity = null;
 let camAnim = null;
 const keysHeld = new Set();

 // Pairwise Orbital Director state (Body A <-> Body B interactive maneuvers)
 const pairState = {
  targetId: null,
  pickingTarget: false,
  mode: 'orbit', // 'collide' | 'escape' | 'orbit' | 'slingshot'
  collideOblique: false,
  collideSpeedMult: 1.0,
  escapeMult: 1.35,
  orbitEcc: 0.0,
  orbitRadius: null, // null = system auto-adjusts safe radius!
  orbitRetrograde: false,
  slingshotSafety: 1.35,
  slingshotFollow: true,
  vecExpanded: false
 };

 // Gravitational-wave metric ripple pulse (BH mergers / Kilonovae / Supernovae)
 const gwWave = {
  active: false,
  origin: new THREE.Vector3(),
  radius: 0,
  amp: 0,
  speed: 68
 };

 // Reusable scratch vectors
 const vA = new THREE.Vector3();
 const vB = new THREE.Vector3();
 const vC = new THREE.Vector3();
 const vD = new THREE.Vector3();
 const vUp = new THREE.Vector3(0, 1, 0);
 const qTmp = new THREE.Quaternion();
 const raycaster = new THREE.Raycaster();
 const pointerNDC = new THREE.Vector2();
 const dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
 const planeHit = new THREE.Vector3();

 // ==========================================================================
 // 1. MULTI-WELL SPACETIME METRIC GRID + GRAVITATIONAL-WAVE RIPPLES
 // ==========================================================================
 const wellUniforms = [
  new THREE.Vector4(-64, 4, 22, baseBhMass),
  new THREE.Vector4(0, 0, 0, STAR_MASS),
  new THREE.Vector4(0, 0, 0, 0),
  new THREE.Vector4(0, 0, 0, 0)
 ];
 const starUniforms = [
  new THREE.Vector4(0, 0, 0, 1),
  new THREE.Vector4(0, 0, 0, 0),
  new THREE.Vector4(0, 0, 0, 0),
  new THREE.Vector4(0, 0, 0, 0)
 ];
 const gridUniforms = {
  uWells: { value: wellUniforms },
  uStars: { value: starUniforms },
  uShowHZ: { value: 0 },
  uGwOrigin: { value: new THREE.Vector3() },
  uGwRadius: { value: 0 },
  uGwAmp: { value: 0 },
  uStrength: { value: 0 },
  uPhase: { value: 0 },
  uColor: { value: new THREE.Vector3(...tone.grid) },
  uAccent: { value: new THREE.Vector3(...tone.accent) },
  uHdr: hdrBoost
 };
 const gridGeo = new THREE.PlaneGeometry(760, 760, 148, 148);
 gridGeo.rotateX(-Math.PI / 2);
 const gridMat = new THREE.ShaderMaterial({
  uniforms: gridUniforms,
  transparent: true,
  depthWrite: false,
  side: THREE.DoubleSide,
  blending: THREE.AdditiveBlending,
  vertexShader: `
   uniform vec4 uWells[4];
   uniform vec3 uGwOrigin;
   uniform float uGwRadius,uGwAmp,uStrength,uPhase;
   varying vec2 vXZ;
   varying float vMaxWell,vMinDist,vGwGlow;
   void main(){
    vec3 pos=position;
    float drop=0.;
    float maxW=0.;
    float minD=999.;
    for(int i=0;i<4;i++){
     float m=uWells[i].w;
     if(m<=.05)continue;
     float d=length(pos.xz-uWells[i].xz);
     minD=min(minD,d);
     float mScale=clamp(m/12.4,.22,4.5);
     float w=1./(1.+pow(d/(14.2*pow(mScale,.34)),2.));
     drop+=w*(8.2+6.4*pow(mScale,.45));
     maxW=max(maxW,w*clamp(m/10.,.35,1.25));
    }
    float gwD=length(pos.xz-uGwOrigin.xz);
    float gwEnv=exp(-pow((gwD-uGwRadius)/18.,2.))*uGwAmp;
    float gwOsc=sin((gwD-uGwRadius)*.34)*gwEnv;
    pos.y+=(-min(drop,36.)+gwOsc*5.0)*uStrength;
    vXZ=pos.xz;vMaxWell=clamp(maxW,0.,1.25);vMinDist=minD;vGwGlow=gwEnv;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(pos,1.);
   }`,
  fragmentShader: `
   precision highp float;
   varying vec2 vXZ;
   varying float vMaxWell,vMinDist,vGwGlow;
   uniform vec4 uStars[4];
   uniform float uShowHZ,uStrength,uHdr;
   uniform vec3 uColor,uAccent;
   void main(){
    float dist=length(vXZ);
    float radialFade=1.-smoothstep(255.,375.,dist);
    if(radialFade<=.002)discard;
    vec2 coord=vXZ/18.;
    vec2 fw=max(fwidth(coord),vec2(.001));
    vec2 g=abs(fract(coord-.5)-.5)/(fw*.9);
    float cartLine=1.-min(min(g.x,g.y),1.);
    // Polar AU concentric reference rings (1 AU = 31.4 units) + Cardinal 0/90/180/270 axes!
    float au=dist/31.4;
    float auFw=max(fwidth(au),.002);
    float ringDist=abs(fract(au-.5)-.5)/(auFw*1.05);
    float polarRing=(1.-min(ringDist,1.))*step(.65,au);
    float isMajor=smoothstep(.45,.55,abs(fract(au*.5-.25)-.5)*2.);
    float axFwX=max(fwidth(vXZ.x),.04);
    float axFwZ=max(fwidth(vXZ.y),.04);
    float axisLine=max(1.-min(abs(vXZ.x)/(axFwX*1.15),1.),1.-min(abs(vXZ.y)/(axFwZ*1.15),1.))*step(16.,dist);
    float clearCore=smoothstep(3.8,9.8,vMinDist);
    float baseVis=(.034+vMaxWell*.25+vGwGlow*.48)*radialFade*uStrength*clearCore;
    float polarVis=(polarRing*(.12+.09*isMajor)+axisLine*.11)*radialFade*clearCore*uStrength;
    // Live multi-star composite Habitable Zone isotherm band (250 K ~ 315 K, restrained star-chart aesthetic)
    float hzAlpha=0.;
    vec3 hzCol=vec3(.34,.78,.74);
    if(uShowHZ>.01){
     float flux=0.;
     for(int i=0;i<4;i++){
      float lum=uStars[i].w;
      if(lum<=.001)continue;
      float sd=max(length(vXZ-uStars[i].xz),6.);
      flux+=lum*(3400./(sd*sd));
     }
     float tempK=flux>.0001?285.*pow(flux,.25):45.;
     float band=smoothstep(318.,308.,tempK)*smoothstep(246.,256.,tempK);
     float innerRim=exp(-pow((tempK-315.)/2.3,2.));
     float outerRim=exp(-pow((tempK-250.)/2.3,2.));
     float gridAccent=band*cartLine*.085;
     hzAlpha=(band*.038+(innerRim+outerRim)*.115+gridAccent)*uShowHZ*radialFade*clearCore*uStrength;
     hzCol=mix(vec3(.36,.74,.86),vec3(.38,.82,.68),smoothstep(250.,315.,tempK));
    }
    vec3 baseCol=mix(uColor,uAccent,clamp(vMaxWell*.78,0.,1.));
    baseCol=mix(baseCol,vec3(.88,.76,1.),clamp(vGwGlow*.85,0.,1.));
    vec3 polarCol=mix(vec3(.62,.86,1.),uAccent,isMajor*.55);
    float totalAlpha=clamp(cartLine*baseVis+polarVis+hzAlpha,0.,1.);
    vec3 col=(baseCol*(cartLine*baseVis)+polarCol*polarVis+hzCol*hzAlpha)/max(totalAlpha,.001)*mix(.86,1.08,uHdr);
    gl_FragColor=vec4(col,totalAlpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`
 });
 const metricGrid = new THREE.Mesh(gridGeo, gridMat);
 metricGrid.position.y = -7.8;
 metricGrid.renderOrder = 1;
 root.add(metricGrid);

 function triggerGravityWave(pos, amp = 1.0) {
  gwWave.active = true;
  gwWave.origin.copy(pos);
  gwWave.radius = 2;
  gwWave.amp = Math.max(gwWave.amp, amp);
  if (typeof wonders !== 'undefined' && wonders) {
   wonders.spawnGravitationalWave(pos, { amp, maxRadius: Math.min(180, 96 + amp * 34) });
  }
 }

 // ==========================================================================
 // 2. REAL-GRAVITY DEBRIS PARTICLE POOL (4200 PARTICLES, 1 DRAW CALL)
 // ==========================================================================
 const dPos = new Float32Array(MAX_DEBRIS * 3);
 const dVel = new Float32Array(MAX_DEBRIS * 3);
 const dCol = new Float32Array(MAX_DEBRIS * 3);
 const dSize = new Float32Array(MAX_DEBRIS);
 const dHeat = new Float32Array(MAX_DEBRIS);
 const dLife = new Float32Array(MAX_DEBRIS);
 const dMaxLife = new Float32Array(MAX_DEBRIS);
 const dKind = new Uint8Array(MAX_DEBRIS); // 0 = lava/rock, 1 = plasma/cyan, 2 = kilonova violet
 let debrisCursor = 0;
 let activeDebrisCount = 0;

 const debrisGeo = new THREE.BufferGeometry();
 const dPosAttr = new THREE.BufferAttribute(dPos, 3);
 const dColAttr = new THREE.BufferAttribute(dCol, 3);
 const dSizeAttr = new THREE.BufferAttribute(dSize, 1);
 const dHeatAttr = new THREE.BufferAttribute(dHeat, 1);
 const dLifeAttr = new THREE.BufferAttribute(dLife, 1);
 debrisGeo.setAttribute('position', dPosAttr);
 debrisGeo.setAttribute('aColor', dColAttr);
 debrisGeo.setAttribute('aSize', dSizeAttr);
 debrisGeo.setAttribute('aHeat', dHeatAttr);
 debrisGeo.setAttribute('aLife', dLifeAttr);

 const debrisMat = new THREE.ShaderMaterial({
  uniforms: { uHdr: hdrBoost },
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  vertexShader: `
   attribute vec3 aColor;
   attribute float aSize,aHeat,aLife;
   varying vec3 vColor;
   varying float vHeat,vLife;
   void main(){
    vColor=aColor;vHeat=aHeat;vLife=aLife;
    if(aLife<=.001){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=0.;return;}
    vec4 mv=modelViewMatrix*vec4(position,1.);
    float sz=aSize*(1.+aHeat*.42)*310./max(-mv.z,24.);
    gl_PointSize=clamp(sz,1.15,7.4);
    gl_Position=projectionMatrix*mv;
   }`,
  fragmentShader: `
   precision highp float;
   varying vec3 vColor;
   varying float vHeat,vLife;
   uniform float uHdr;
   void main(){
    if(vLife<=.001)discard;
    float d=length(gl_PointCoord-.5);
    if(d>.5)discard;
    float core=exp(-d*d*26.);
    float soft=pow(1.-smoothstep(.04,.5,d),2.6);
    vec3 ember=vec3(.96,.30,.06);
    vec3 gold=vec3(1.,.74,.32);
    vec3 hotCore=vec3(1.,.95,.84);
    vec3 hotLava=mix(ember,gold,smoothstep(.25,.75,vHeat));
    hotLava=mix(hotLava,hotCore,smoothstep(.76,1.0,vHeat)*core);
    // Preserve custom hue (blue supernova plasma / violet kilonova) while keeping glowing core
    vec3 col=mix(vColor,mix(vColor*1.35,hotLava,.62),clamp(vHeat*.82,0.,1.));
    col*=mix(.86,1.18,uHdr)*(1.+core*.35);
    float fade=smoothstep(0.,.18,vLife);
    gl_FragColor=vec4(col,clamp((soft*.42+core*.28)*fade,0.,1.));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`
 });
 const debrisPoints = new THREE.Points(debrisGeo, debrisMat);
 debrisPoints.name = 'Sandbox gravity debris';
 debrisPoints.frustumCulled = false;
 debrisPoints.renderOrder = 4;
 root.add(debrisPoints);

 function spawnDebris(x, y, z, vx, vy, vz, r, g, b, size, heat, maxLife, kind = 0) {
  const i = debrisCursor;
  debrisCursor = (debrisCursor + 1) % MAX_DEBRIS;
  const i3 = i * 3;
  dPos[i3] = x; dPos[i3 + 1] = y; dPos[i3 + 2] = z;
  dVel[i3] = vx; dVel[i3 + 1] = vy; dVel[i3 + 2] = vz;
  dCol[i3] = r; dCol[i3 + 1] = g; dCol[i3 + 2] = b;
  dSize[i] = size;
  dHeat[i] = heat;
  dLife[i] = 1.0;
  dMaxLife[i] = maxLife;
  dKind[i] = kind;
 }

 function clearDebris() {
  dLife.fill(0);
  dHeat.fill(0);
  dLifeAttr.needsUpdate = true;
  activeDebrisCount = 0;
 }

 // ==========================================================================
 // 3. SHOCKWAVE RINGS & VOLUMETRIC IMPACT / SUPERNOVA FLASHES (POOLED)
 // ==========================================================================
 const shocks = [];
 const shockRingGeo = new THREE.RingGeometry(0.58, 1.0, 96);
 const flashPlaneGeo = new THREE.PlaneGeometry(1, 1);

 for (let i = 0; i < MAX_SHOCKS; i++) {
  const ringUniforms = {
   uAge: { value: 0 },
   uFade: { value: 0 },
   uColorA: { value: new THREE.Vector3(1, 0.92, 0.78) },
   uColorB: { value: new THREE.Vector3(1, 0.45, 0.16) },
   uHdr: hdrBoost
  };
  const ringMat = new THREE.ShaderMaterial({
   uniforms: ringUniforms,
   transparent: true,
   depthWrite: false,
   side: THREE.DoubleSide,
   blending: THREE.AdditiveBlending,
   vertexShader: `varying vec2 vPos;void main(){vPos=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
   fragmentShader: `
    precision highp float;
    varying vec2 vPos;
    uniform float uAge,uFade,uHdr;
    uniform vec3 uColorA,uColorB;
    void main(){
     float r=length(vPos);
     float crest=exp(-pow((r-.88)*15.,2.));
     float inner=smoothstep(.58,.88,r)*exp(-max(.88-r,0.)*6.5)*.48;
     float ang=atan(vPos.y,vPos.x);
     float wisps=.78+.22*sin(ang*10.+uAge*2.8)*cos(ang*6.-uAge*1.9);
     vec3 col=mix(uColorB,uColorA,crest)*mix(.88,1.24,uHdr);
     gl_FragColor=vec4(col,clamp((crest+inner)*wisps*uFade*.78,0.,1.));
     #include <tonemapping_fragment>
     #include <colorspace_fragment>
    }`
  });
  const ring = new THREE.Mesh(shockRingGeo, ringMat);
  ring.visible = false;
  ring.renderOrder = 5;
  root.add(ring);

  const flashUniforms = {
   uFade: { value: 0 },
   uColor: { value: new THREE.Vector3(1, 0.9, 0.72) },
   uHdr: hdrBoost
  };
  const flashMat = new THREE.ShaderMaterial({
   uniforms: flashUniforms,
   transparent: true,
   depthWrite: false,
   blending: THREE.AdditiveBlending,
   vertexShader: `varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
   fragmentShader: `
    precision highp float;
    varying vec2 vUv;
    uniform float uFade,uHdr;
    uniform vec3 uColor;
    void main(){
     vec2 p=(vUv-.5)*2.;
     float r=length(p);
     if(r>1.)discard;
     float core=exp(-r*r*18.);
     float halo=exp(-r*4.2)*.55;
     float sx=exp(-abs(p.y)*56.)*exp(-abs(p.x)*3.5)*.45;
     float sy=exp(-abs(p.x)*56.)*exp(-abs(p.y)*3.5)*.45;
     float a=(core+halo+sx+sy)*uFade*(1.-smoothstep(.76,1.,r))*.52;
     vec3 col=mix(uColor,vec3(1.),core*.45)*mix(.88,1.15,uHdr);
     gl_FragColor=vec4(col,clamp(a,0.,1.));
     #include <tonemapping_fragment>
     #include <colorspace_fragment>
    }`
  });
  const flash = new THREE.Mesh(flashPlaneGeo, flashMat);
  flash.visible = false;
  flash.renderOrder = 6;
  root.add(flash);

  shocks.push({
   active: false,
   age: 0,
   dur: 2.4,
   maxRadius: 18,
   flashSize: 16,
   ring,
   ringUniforms,
   flash,
   flashUniforms
  });
 }

 let shockCursor = 0;
 function spawnShockwave(pos, {
  maxRadius = 20,
  flashSize = 18,
  dur = 2.4,
  colorA = [1.0, 0.94, 0.80],
  colorB = [1.0, 0.44, 0.14],
  tiltX = Math.PI * 0.5,
  tiltZ = 0
 } = {}) {
  const s = shocks[shockCursor];
  shockCursor = (shockCursor + 1) % MAX_SHOCKS;
  s.active = true;
  s.age = 0;
  s.dur = dur;
  s.maxRadius = maxRadius;
  s.flashSize = flashSize;
  s.ring.position.copy(pos);
  s.ring.rotation.set(tiltX + (rand() - 0.5) * 0.3, 0, tiltZ + (rand() - 0.5) * 0.3);
  s.ring.scale.setScalar(1);
  s.ring.visible = true;
  s.ringUniforms.uColorA.value.set(...colorA);
  s.ringUniforms.uColorB.value.set(...colorB);
  s.flash.position.copy(pos);
  s.flash.scale.setScalar(flashSize);
  s.flash.visible = true;
  s.flashUniforms.uColor.value.set(...colorA);
 }

 // ==========================================================================
 // 4. DYNAMIC STELLAR ROCHE-LOBE PLASMA BRIDGE (CLOSEST STAR -> BH)
 // ==========================================================================
 const veilSegs = 56;
 const veilPos = new Float32Array((veilSegs + 1) * 2 * 3);
 const veilUv = new Float32Array((veilSegs + 1) * 2 * 2);
 const veilIdx = [];
 for (let i = 0; i <= veilSegs; i++) {
  const u = i / veilSegs;
  veilUv[i * 4] = u; veilUv[i * 4 + 1] = 0;
  veilUv[i * 4 + 2] = u; veilUv[i * 4 + 3] = 1;
  if (i < veilSegs) {
   const k = i * 2;
   veilIdx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
  }
 }
 const veilGeo = new THREE.BufferGeometry();
 veilGeo.setAttribute('position', new THREE.BufferAttribute(veilPos, 3));
 veilGeo.setAttribute('uv', new THREE.BufferAttribute(veilUv, 2));
 veilGeo.setIndex(veilIdx);
 const veilUniforms = { uAge: { value: 0 }, uStrength: { value: 0 }, uHdr: hdrBoost };
 const veilMat = new THREE.ShaderMaterial({
  uniforms: veilUniforms,
  transparent: true,
  depthWrite: false,
  side: THREE.DoubleSide,
  blending: THREE.AdditiveBlending,
  vertexShader: `varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader: `
   precision highp float;
   varying vec2 vUv;
   uniform float uAge,uStrength,uHdr;
   ${NOISE_GLSL}
   void main(){
    float across=abs(vUv.y-.5)*2.;
    float core=exp(-across*across*6.2);
    float wisps=fbm3(vec3(vUv.x*8.5-uAge*1.8,vUv.y*3.6,uAge*.32));
    float strands=smoothstep(.24,.84,wisps);
    float env=smoothstep(0.,.10,vUv.x)*(1.-smoothstep(.88,1.,vUv.x));
    vec3 col=mix(vec3(.52,.80,1.),vec3(.96,.94,.88),smoothstep(.08,.50,vUv.x));
    col=mix(col,vec3(.98,.64,.32),smoothstep(.48,.94,vUv.x));
    float alpha=core*(.40+.60*strands)*env*uStrength*.62;
    gl_FragColor=vec4(col*mix(.88,1.26,uHdr),clamp(alpha,0.,1.));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`
 });
 const rocheVeil = new THREE.Mesh(veilGeo, veilMat);
 rocheVeil.name = 'Roche mass transfer';
 rocheVeil.frustumCulled = false;
 rocheVeil.visible = false;
 rocheVeil.renderOrder = 3;
 root.add(rocheVeil);

 // ==========================================================================
 // 5. ORIGINAL PLANET MOLTEN/TIDAL CRUST SHELLS & TRAILS
 // ==========================================================================
 const crustSphereGeo = new THREE.SphereGeometry(1, 40, 28);
 function createCrustShell(isGasOrIce) {
  const uniforms = {
   uTime: { value: 0 },
   uHeat: { value: 0 },
   uTidal: { value: 0 },
   uFrost: { value: 0 },
   uSpinGlow: { value: 0 },
   uImpactDir: { value: new THREE.Vector3(1, 0, 0) },
   uIsGas: { value: isGasOrIce ? 1 : 0 },
   uHdr: hdrBoost
  };
  const mat = new THREE.ShaderMaterial({
   uniforms,
   transparent: true,
   depthWrite: false,
   blending: THREE.AdditiveBlending,
   vertexShader: `
    varying vec3 vLocal,vNormal,vWorld;
    void main(){
     vLocal=normalize(position);
     vNormal=normalize(mat3(modelMatrix)*normal);
     vWorld=(modelMatrix*vec4(position,1.)).xyz;
     gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);
    }`,
   fragmentShader: `
    precision highp float;
    varying vec3 vLocal,vNormal,vWorld;
    uniform float uTime,uHeat,uTidal,uFrost,uSpinGlow,uIsGas,uHdr;
    uniform vec3 uImpactDir;
    ${NOISE_GLSL}
    void main(){
     float energy=max(max(uHeat,uTidal),max(uFrost*.65,uSpinGlow));
     if(energy<=.005)discard;
     vec3 p=normalize(vLocal);
     float n1=fbm3(p*3.8+vec3(0.,uTime*.08,0.));
     float r1=1.-abs(noise3(p*6.4+vec3(n1*1.8,uTime*.12,-uTime*.06))*2.-1.);
     float r2=1.-abs(noise3(p*12.5-vec3(uTime*.09,n1*1.5,0.))*2.-1.);
     float cracks=pow(r1,4.6)*.85+pow(r2,5.8)*.55;
     float hemi=smoothstep(-.28,.92,dot(p,normalize(uImpactDir)));
     float crater=smoothstep(.65,.98,dot(p,normalize(uImpactDir)))*uHeat;
     float impactMask=(cracks*(.35+.85*hemi)+crater*.95)*uHeat;
     vec3 V=normalize(cameraPosition-vWorld);
     float limb=pow(1.-abs(dot(normalize(vNormal),V)),2.4);
     float tidalMask=(cracks*.78+limb*.72)*uTidal;
     float eqBand=exp(-pow(p.y*5.2,2.))*(.55+.45*r1)*uSpinGlow;
     float frostMask=(limb*.82+pow(max(n1,0.),2.2)*.38)*uFrost;
     float hotTotal=clamp(impactMask+tidalMask+eqBand*.95,0.,1.5);
     vec3 lavaCol=mix(vec3(.92,.24,.04),vec3(1.,.74,.26),smoothstep(.15,.72,hotTotal));
     lavaCol=mix(lavaCol,vec3(1.,.96,.88),smoothstep(.68,1.25,hotTotal));
     vec3 gasCol=mix(vec3(.38,.78,1.),vec3(1.,.84,.58),smoothstep(.25,.95,hotTotal));
     vec3 hotCol=mix(lavaCol,gasCol,uIsGas*(uTidal/(max(uHeat,uTidal)+.001)));
     vec3 frostCol=vec3(.58,.86,1.);
     vec3 col=(hotCol*hotTotal+frostCol*frostMask*.65)/(max(hotTotal+frostMask*.65,.001))*mix(.92,1.48,uHdr);
     float alpha=clamp(hotTotal*.92+frostMask*.42,0.,1.);
     gl_FragColor=vec4(col,alpha);
     #include <tonemapping_fragment>
     #include <colorspace_fragment>
    }`
  });
  const mesh = new THREE.Mesh(crustSphereGeo, mat);
  mesh.visible = false;
  mesh.renderOrder = 3;
  return { mesh, uniforms };
 }

 function createTrailLine(colorHex, parentGroup) {
  const posArr = new Float32Array(TRAIL_LEN * 3);
  const colArr = new Float32Array(TRAIL_LEN * 3);
  const c = new THREE.Color(colorHex || '#9ec6e4');
  for (let i = 0; i < TRAIL_LEN; i++) {
   const fade = Math.pow(i / (TRAIL_LEN - 1), 1.65);
   colArr[i * 3] = c.r * fade;
   colArr[i * 3 + 1] = c.g * fade;
   colArr[i * 3 + 2] = c.b * fade;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  const mat = new THREE.LineBasicMaterial({
   vertexColors: true,
   transparent: true,
   opacity: 0.68,
   depthWrite: false,
   blending: THREE.AdditiveBlending
  });
  const line = new THREE.Line(geo, mat);
  line.frustumCulled = false;
  parentGroup.add(line);
  return line;
 }

 const planetVisuals = bodies.map(b => {
  const isGas = b.def.kind === 1 || b.def.kind === 4;
  const crust = createCrustShell(isGas);
  (b.tilt || b.root).add(crust.mesh);
  const trail = createTrailLine(b.def.color || '#9ec6e4', root);
  return { body: b, crust, trail, history: [], baseRadius: b.def.radius };
 });

 // ==========================================================================
 // 6. OPTIONAL PHYSICS OVERLAYS (ROCHE LIMIT, BARYCENTER, VELOCITY ARROWS)
 // ==========================================================================
 const overlaysGroup = new THREE.Group();
 overlaysGroup.name = 'Sandbox physics overlays';
 overlaysGroup.visible = false;
 root.add(overlaysGroup);

 const rocheRingPts = [];
 for (let i = 0; i < 96; i++) {
  if (i % 2 === 1) continue;
  const a0 = (i / 96) * Math.PI * 2;
  const a1 = ((i + 0.62) / 96) * Math.PI * 2;
  rocheRingPts.push(Math.cos(a0), 0, Math.sin(a0), Math.cos(a1), 0, Math.sin(a1));
 }
 const rocheLimitRing = new THREE.LineSegments(
  new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(rocheRingPts, 3)),
  new THREE.LineBasicMaterial({ color: tone.roche, transparent: true, opacity: 0.88, depthWrite: false, blending: THREE.AdditiveBlending })
 );
 overlaysGroup.add(rocheLimitRing);

 const innerRingPts = [];
 for (let i = 0; i <= 72; i++) {
  const a = (i / 72) * Math.PI * 2;
  innerRingPts.push(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)));
 }
 const captureRing = new THREE.LineLoop(
  new THREE.BufferGeometry().setFromPoints(innerRingPts),
  new THREE.LineBasicMaterial({ color: 0xf07a52, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending })
 );
 overlaysGroup.add(captureRing);

 // Selected planet Hill Sphere capture ring (paired with Roche limit when overlays are enabled)
 const hillSphereRing = new THREE.LineSegments(
  new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(rocheRingPts, 3)),
  new THREE.LineBasicMaterial({ color: 0x6dd6c8, transparent: true, opacity: 0.72, depthWrite: false, blending: THREE.AdditiveBlending })
 );
 hillSphereRing.visible = false;
 overlaysGroup.add(hillSphereRing);

 const baryLinkGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(6), 3));
 const baryLink = new THREE.Line(
  baryLinkGeo,
  new THREE.LineBasicMaterial({ color: tone.bary, transparent: true, opacity: 0.42, depthWrite: false, blending: THREE.AdditiveBlending })
 );
 overlaysGroup.add(baryLink);

 const baryReticle = new THREE.Group();
 const crossPts = [-2.2, 0, 0, 2.2, 0, 0, 0, 0, -2.2, 0, 0, 2.2, 0, -1.6, 0, 0, 1.6, 0];
 baryReticle.add(new THREE.LineSegments(
  new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(crossPts, 3)),
  new THREE.LineBasicMaterial({ color: tone.bary, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending })
 ));
 const baryCirclePts = [];
 for (let i = 0; i <= 36; i++) {
  const a = (i / 36) * Math.PI * 2;
  baryCirclePts.push(new THREE.Vector3(Math.cos(a) * 1.45, 0, Math.sin(a) * 1.45));
 }
 baryReticle.add(new THREE.LineLoop(
  new THREE.BufferGeometry().setFromPoints(baryCirclePts),
  new THREE.LineBasicMaterial({ color: tone.bary, transparent: true, opacity: 0.78, depthWrite: false, blending: THREE.AdditiveBlending })
 ));
 overlaysGroup.add(baryReticle);

 // Pooled velocity arrows (up to 24 alive non-static entities)
 const MAX_ARROWS = 24;
 const velArrows = [];
 for (let i = 0; i < MAX_ARROWS; i++) {
  const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(18), 3));
  const line = new THREE.LineSegments(
   geo,
   new THREE.LineBasicMaterial({ color: 0x9ec6e4, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending })
  );
  line.visible = false;
  line.frustumCulled = false;
  overlaysGroup.add(line);
  velArrows.push(line);
 }

 // ==========================================================================
 // 7. INTERACTIVE SELECTION, SLINGSHOT SPAWN GHOST & 72-STEP TRAJECTORY PREVIEW
 // ==========================================================================
 const guidesGroup = new THREE.Group();
 guidesGroup.name = 'Sandbox interactive guides';
 root.add(guidesGroup);

 const circlePts = [];
 for (let i = 0; i <= 64; i++) {
  const a = (i / 64) * Math.PI * 2;
  circlePts.push(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)));
 }
 const hoverRing = new THREE.LineLoop(
  new THREE.BufferGeometry().setFromPoints(circlePts),
  new THREE.LineBasicMaterial({ color: 0xe6f2ff, transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending })
 );
 hoverRing.visible = false;
 guidesGroup.add(hoverRing);

 const selectRing = new THREE.LineLoop(
  new THREE.BufferGeometry().setFromPoints(circlePts),
  new THREE.LineBasicMaterial({ color: 0x8ad8ff, transparent: true, opacity: 0.92, depthWrite: false, blending: THREE.AdditiveBlending })
 );
 selectRing.visible = false;
 guidesGroup.add(selectRing);

 // Spawn ghost ring + vertical elevation drop stem to Y = 0
 const spawnGhostRing = new THREE.LineLoop(
  new THREE.BufferGeometry().setFromPoints(circlePts),
  new THREE.LineBasicMaterial({ color: 0x7efae0, transparent: true, opacity: 0.78, depthWrite: false, blending: THREE.AdditiveBlending })
 );
 spawnGhostRing.visible = false;
 guidesGroup.add(spawnGhostRing);

 const spawnStemGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(6), 3));
 const spawnStem = new THREE.Line(
  spawnStemGeo,
  new THREE.LineBasicMaterial({ color: 0x7efae0, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending })
 );
 spawnStem.visible = false;
 guidesGroup.add(spawnStem);

 // Slingshot elastic aim vector (arrow from spawn/drag point along launch velocity)
 const aimArrowGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(18), 3));
 const aimArrow = new THREE.LineSegments(
  aimArrowGeo,
  new THREE.LineBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.92, depthWrite: false, blending: THREE.AdditiveBlending })
 );
 aimArrow.visible = false;
 aimArrow.frustumCulled = false;
 guidesGroup.add(aimArrow);

 // Up to 120-step real N-body gravity-bent predicted trajectory (72 steps on mobile)
 const TRAJ_PREVIEW_STEPS = 120;
 const previewPos = new Float32Array(TRAJ_PREVIEW_STEPS * 3);
 const previewCol = new Float32Array(TRAJ_PREVIEW_STEPS * 3);
 const previewGeo = new THREE.BufferGeometry();
 previewGeo.setAttribute('position', new THREE.BufferAttribute(previewPos, 3));
 previewGeo.setAttribute('color', new THREE.BufferAttribute(previewCol, 3));
 const previewLine = new THREE.Line(
  previewGeo,
  new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.90, depthWrite: false, blending: THREE.AdditiveBlending })
 );
 previewLine.visible = false;
 previewLine.frustumCulled = false;
 guidesGroup.add(previewLine);

 const previewMarker = new THREE.Mesh(
  new THREE.RingGeometry(0.75, 1.0, 32),
  new THREE.MeshBasicMaterial({ color: 0xffc864, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })
 );
 previewMarker.rotation.x = -Math.PI / 2;
 previewMarker.visible = false;
 guidesGroup.add(previewMarker);

 // Pairwise Orbital Director 3D Guides: Target B ring, A<->B link line & live maneuver preview
 const pairTargetRing = new THREE.LineLoop(
  new THREE.BufferGeometry().setFromPoints(circlePts),
  new THREE.LineBasicMaterial({ color: 0xffc66e, transparent: true, opacity: 0.92, depthWrite: false, blending: THREE.AdditiveBlending })
 );
 pairTargetRing.visible = false;
 guidesGroup.add(pairTargetRing);

 const pairLinkGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(6), 3));
 const pairLinkLine = new THREE.Line(
  pairLinkGeo,
  new THREE.LineBasicMaterial({ color: 0x8ad8ff, transparent: true, opacity: 0.44, depthWrite: false, blending: THREE.AdditiveBlending })
 );
 pairLinkLine.visible = false;
 pairLinkLine.frustumCulled = false;
 guidesGroup.add(pairLinkLine);

 const pairPrevPos = new Float32Array(PREVIEW_STEPS * 3);
 const pairPrevCol = new Float32Array(PREVIEW_STEPS * 3);
 const pairPrevGeo = new THREE.BufferGeometry();
 pairPrevGeo.setAttribute('position', new THREE.BufferAttribute(pairPrevPos, 3));
 pairPrevGeo.setAttribute('color', new THREE.BufferAttribute(pairPrevCol, 3));
 const pairPreviewLine = new THREE.Line(
  pairPrevGeo,
  new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.88, depthWrite: false, blending: THREE.AdditiveBlending })
 );
 pairPreviewLine.visible = false;
 pairPreviewLine.frustumCulled = false;
 guidesGroup.add(pairPreviewLine);

 // ==========================================================================
 // 8. SIMULATION DATA & PHYSICS HELPERS
 // ==========================================================================
 let sim = null;
 const stats = {
  disrupted: 0,
  stellarTdes: 0,
  impacts: 0,
  mergers: 0,
  shatters: 0,
  vaporized: 0,
  supernovae: 0,
  typeIaSupernovae: 0,
  starMergers: 0,
  bhMergers: 0,
  kilonovae: 0,
  collapses: 0,
  slingshots: 0,
  bigBangs: 0,
  spinBreakups: 0,
  elasticBounces: 0,
  grazingStrips: 0,
  ringsFormed: 0,
  shredded: 0,
  moonsBorn: 0,
  chthonianStrips: 0,
  spawned: 0,
  lastEvent: '',
  lastEnergy1e32J: 0
 };

 function escapeVelocityFor(e) {
  if (!e) return 0;
  const G = Math.abs(gUnit());
  return Math.sqrt((2 * G * Math.max(e.mass, 1e-4)) / Math.max(e.radius, 0.25));
 }

 function criticalSpinFor(e) {
  if (!e || e.kind === 'bh' || e.kind === 'probe') return Infinity;
  const G = Math.abs(gUnit());
  const r = Math.max(e.radius, 0.45);
  const base = Math.sqrt((G * Math.max(e.mass, 0.002)) / (r * r * r));
  if (e.kind === 'neutron') return Math.max(18, base * 1.4);
  if (e.kind === 'white-dwarf') return base * 1.35;
  return Math.max(0.25, base);
 }

 function defaultSpinFor(kind, subType) {
  if (kind === 'bh' || kind === 'probe') return 0;
  if (kind === 'neutron') return 3.6;
  if (kind === 'white-dwarf') return 0.9;
  if (kind === 'star') return 0.14;
  if (kind === 'moon') return 0.18;
  if (kind === 'comet') return 0.26;
  if (subType === 'brown-dwarf') return 0.42;
  if (subType === 'gas') return 0.36;
  return 0.22;
 }

 function equilibriumTempAt(pos, exclude = null) {
  if (!sim) return 260;
  let flux = 0;
  for (const st of sim.entities) {
   if (!st.alive || st === exclude) continue;
   if (st.kind !== 'star' && st.kind !== 'white-dwarf') continue;
   const d = Math.max(pos.distanceTo(st.pos), st.radius + 2.5);
   const trans = (st.kind === 'star' && typeof wonders !== 'undefined' && wonders) ? wonders.getDysonTransmission(st.id) : 1.0;
   const lum = (st.kind === 'white-dwarf' ? 0.35 : (st.mass / STAR_MASS)) * trans;
   flux += lum * (3400 / (d * d));
  }
  if (flux <= 1e-4) return 45;
  return THREE.MathUtils.clamp(Math.round(285 * Math.pow(flux, 0.25)), 40, 4200);
 }

 function pairGravityMult(kindA, kindB) {
  return (isLightKind(kindA) && isLightKind(kindB)) ? config.planetGravityBoost : 1.0;
 }

 // Exact continuous closest approach between moving segments a0->a1 and b0->b1

 function computeOrbitTelemetry(e) {
  if (!sim || !e || !e.alive) return null;
  if (e.pinned) {
   return { attr: null, speed: 0, vCirc: 0, vEscAttr: 0, ecc: 0, hillR: 0, rocheMargin: 100, label: '📌 空间锚定' };
  }
  const attr = dominantAttractorNear(e.pos, e, e.kind);
  const speed = e.vel.length();
  if (!attr) {
   return { attr: null, speed, vCirc: 0, vEscAttr: 0, ecc: 0, hillR: 0, rocheMargin: 100, label: speed < 0.25 ? '静止' : '自由漂流' };
  }
  const G = Math.abs(gUnit()) * pairGravityMult(e.kind, attr.kind);
  const mu = Math.max(G * (attr.mass + e.mass), 1e-4);
  const relPos = e.pos.clone().sub(attr.pos);
  const relVel = e.vel.clone().sub(attr.vel);
  const r = Math.max(relPos.length(), 1);
  const v2 = relVel.lengthSq();
  const vRel = Math.sqrt(v2);
  const vCirc = Math.sqrt(mu / r);
  const vEscAttr = Math.sqrt((2 * mu) / r);
  const hVec = relPos.clone().cross(relVel);
  const specE = 0.5 * v2 - mu / r;
  const eccSq = Math.max(0, 1 + (2 * specE * hVec.lengthSq()) / (mu * mu));
  const ecc = Math.min(9.9, Math.sqrt(eccSq));
  const hillR = r * Math.cbrt((e.mass * config.planetGravityBoost) / Math.max(3 * attr.mass, 0.03));
  let rocheR = 0;
  if (attr.kind === 'bh') rocheR = rocheRadiusFor(e.radius, attr.mass, attr.radius);
  else if (attr.kind === 'neutron') rocheR = Math.max(7.2, attr.radius * 4.5 + e.radius);
  const rocheMargin = rocheR > 0 ? Math.max(0, Math.round(((r - rocheR) / rocheR) * 100)) : 999;

  let label = '椭圆轨道';
  if (speed < 0.22 && vRel < 0.28) label = '静止';
  else if (ecc >= 0.99 || vRel >= vEscAttr * 0.99) label = '双曲线逃逸';
  else if (ecc <= 0.14) label = '近圆轨道';
  else if (ecc >= 0.65) label = '高偏心椭圆';
  return { attr, speed, vRel, vCirc, vEscAttr, ecc, hillR, rocheMargin, label };
 }

 function pushEventLog(title, detail, badge = 'event', entityId = null) {
  eventLog.unshift({
   t: +simTime.toFixed(1),
   title,
   detail,
   badge,
   entityId
  });
  if (eventLog.length > MAX_EVENT_LOG) eventLog.length = MAX_EVENT_LOG;
  renderEventLogUI();
 }

 function unlockEgg(id, customDetail = null, action = null) {
  const eggDef = SANDBOX_EGGS.find(x => x.id === id);
  const chalDef = eggDef ? null : SANDBOX_WONDERS_CHALLENGES.find(x => x.id === id);
  const def = eggDef || chalDef;
  if (!def) return false;
  const bucket = eggDef ? unlockedEggs : unlockedChallenges;
  const first = !bucket.has(id);
  bucket.add(id);
  if (first || action) {
   const prefix = eggDef ? '★ 彩蛋' : '✦ 奇观手记';
   showBanner(`${prefix} · ${def.title}`, customDetail || def.desc, 'egg', action);
   pushEventLog(`${prefix} · ${def.title}`, customDetail || def.desc, 'egg', null);
   updateDockUI();
  }
  return first;
 }

 function bhVisualScale(massSolar = config.bhMass) {
  return THREE.MathUtils.clamp(Math.pow(Math.max(massSolar, 0.2) / baseBhMass, 0.35), 0.45, 3.2);
 }

 function rocheRadiusFor(planetRadius, bhMass = config.bhMass, bhRadiusOverride = null) {
  const bhR = bhRadiusOverride ?? (baseBhRadius * bhVisualScale(bhMass));
  return THREE.MathUtils.clamp(
   bhR * 4.55 * Math.pow(Math.max(bhMass, 1) / baseBhMass, 1 / 3) * Math.pow(Math.max(planetRadius, 0.8) / 2.8, 0.36),
   9.8,
   38.0
  );
 }

 function stellarRocheRadius(starRadius, bh) {
  return THREE.MathUtils.clamp(
   bh.radius * 4.35 * Math.cbrt(Math.max(bh.mass, 2) / baseBhMass) + starRadius * 1.4,
   13.5,
   42.0
  );
 }

 function gUnit() {
  return (MU_STAR_BASE / STAR_MASS) * config.gravityScale;
 }

 function triggerBulletTime(duration = 1.6, floor = 0.18) {
  if (!config.autoBulletTime || config.timeScale <= 0.25) return;
  bulletDuration = duration;
  bulletFloor = floor;
  bulletTimer = Math.max(bulletTimer, duration);
 }

 function announceEvent(title, detail, badge = 'event', energy1e32J = 0, entityId = null) {
  stats.lastEvent = `${title} · ${detail}`;
  if (energy1e32J > 0) stats.lastEnergy1e32J = energy1e32J;
  showBanner(title, detail, badge);
  pushEventLog(title, detail, badge, entityId);
  onEvent({ title, detail, badge, energy1e32J });
  updateDockUI();
 }

 function applyBlastImpulse(origin, strength, maxDist = 115) {
  if (!sim) return;
  for (const e of sim.entities) {
   if (!e.alive || e.kind === 'bh') continue;
   vA.copy(e.pos).sub(origin);
   const d = vA.length();
   if (d < 1.5 || d > maxDist) continue;
   vA.divideScalar(d);
   const falloff = Math.pow(1 - d / maxDist, 1.5);
   const massRes = 1 / Math.pow(Math.max(e.mass, 0.08), 0.25);
   const dv = Math.min(26, strength * falloff * massRes);
   e.vel.addScaledVector(vA, dv);
  }
 }

 // Dynamic Labels container for spawned entities
 const dynamicLabelsEl = document.createElement('div');
 dynamicLabelsEl.id = 'sandbox-labels';
 dynamicLabelsEl.hidden = true;
 document.body.append(dynamicLabelsEl);

 function createDynamicLabel(entity) {
  const el = document.createElement('span');
  el.className = `sb-dyn-label sb-kind-${entity.kind}`;
  el.innerHTML = `${entity.name} <small></small>`;
  el.hidden = true;
  dynamicLabelsEl.append(el);
  return el;
 }

 function removeImpactRing(e) {
  if (!e || !e.impactRing) return;
  const host = e.isOriginal ? e.body?.root : e.dynVisual?.root;
  if (host) host.remove(e.impactRing.mesh);
  e.impactRing.dispose();
  e.impactRing = null;
 }

 function attachOrBoostDebrisRing(entity, { color = null, heat = 0.95, density = 0.85, tiltX = null, tiltZ = null, silent = false } = {}) {
  if (!entity || !entity.alive || entity.kind === 'bh' || entity.kind === 'probe') return null;
  const host = entity.isOriginal ? entity.body?.root : entity.dynVisual?.root;
  if (!host) return null;
  const colArr = color || [
   THREE.MathUtils.clamp(entity.color.r * 0.8 + 0.25, 0.35, 1),
   THREE.MathUtils.clamp(entity.color.g * 0.78 + 0.22, 0.3, 1),
   THREE.MathUtils.clamp(entity.color.b * 0.75 + 0.18, 0.25, 1)
  ];
  if (entity.impactRing) {
   entity.impactRing.heat = Math.max(entity.impactRing.heat, heat);
   entity.impactRing.density = Math.min(1.0, entity.impactRing.density + 0.16);
   entity.impactRing.uniforms.uColor.value.lerp(new THREE.Vector3(...colArr), 0.45);
   entity.impactRing.color = entity.impactRing.uniforms.uColor.value.toArray();
   return entity.impactRing;
  }
  const ring = bodyFactory.createImpactRing(entity.radius, {
   color: colArr,
   heat,
   density,
   tiltX: tiltX ?? ((rand() - 0.5) * 0.26),
   tiltZ: tiltZ ?? ((rand() - 0.5) * 0.36 + 0.14),
   seed: 1.5 + rand() * 8
  });
  host.add(ring.mesh);
  entity.impactRing = ring;
  stats.ringsFormed++;
  if (!silent) updateDockUI();
  return ring;
 }

 function condenseImpactMoonlet(host, strippedMass, normalDir, silent = true) {
  if (!sim || !host || !host.alive) return null;
  const aliveDynamic = sim.entities.filter(e => !e.isOriginal && e.alive).length;
  if (aliveDynamic >= MAX_ALIVE_BODIES - 3) return null;
  const tang = new THREE.Vector3(-normalDir.z, 0, normalDir.x);
  if (tang.lengthSq() < 1e-4) tang.set(1, 0, 0);
  else tang.normalize();
  const orbitR = Math.max(host.radius * 3.25, host.radius + 3.6);
  const mPos = host.pos.clone().addScaledVector(tang, orbitR).add(new THREE.Vector3(0, (rand() - 0.5) * 1.1, 0));
  const mVel = circularVelocityAround(mPos, host, 'moon', false);
  const mMass = THREE.MathUtils.clamp(strippedMass * 0.26, 0.004, 0.025);
  const mRad = THREE.MathUtils.clamp(Math.cbrt(mMass / 0.008) * 0.85, 0.72, 1.18);
  const moon = spawnSingleEntity('moon-ice', mPos, mVel, {
   mass: mMass,
   radius: mRad,
   temperature: Math.min(2400, Math.max(1150, host.temperature || 1200)),
   name: `${host.name}·新生月`,
   silent
  });
  if (moon) {
   moon.lavaHeat = 0.75;
   stats.moonsBorn++;
  }
  return moon;
 }

 function stripToChthonianCore(e, reason = '剧烈剥离') {
  if (!e || !e.alive || !e.isGasOrIce || e.kind !== 'planet' || e.isChthonian) return false;
  e.isChthonian = true;
  e.isGasOrIce = false;
  e.subType = 'rocky';
  e.mass = Math.max(0.028, e.mass * 0.42);
  e.targetRadius = Math.max(1.25, e.radius * 0.62);
  e.lavaHeat = 1.0;
  e.temperature = Math.max(e.temperature || 1600, 2250);
  if (e.isOriginal && e.body?.ring) e.body.ring.visible = false;
  if (e.isOriginal && e.body?.clouds) e.body.clouds.visible = false;
  if (!e.isOriginal && e.dynVisual?.ring) e.dynVisual.ring.visible = false;
  stats.chthonianStrips++;
  // Blast stripped gas cloud outward
  for (let i = 0; i < 220; i++) {
   const theta = rand() * Math.PI * 2, u = rand() * 2 - 1, s = Math.sqrt(Math.max(0, 1 - u * u));
   const dx = Math.cos(theta) * s, dy = u, dz = Math.sin(theta) * s;
   const spd = 4 + rand() * 11;
   spawnDebris(e.pos.x + dx * e.radius, e.pos.y + dy * e.radius, e.pos.z + dz * e.radius, e.vel.x + dx * spd, e.vel.y + dy * spd * 0.7, e.vel.z + dz * spd, 0.52, 0.84, 1.0, 1.3 + rand() * 2.1, 0.65, 20 + rand() * 14, 1);
  }
  announceEvent('气态剥离 · 冥府岩核', `${e.name} 因${reason}剥去厚重气壳，裸露出炽热致密岩核（Chthonian）！`, 'tde', 0, e.id);
  return true;
 }

 function disposeDynamicEntity(e) {
  if (!e || e.isOriginal) return;
  removeImpactRing(e);
  if (e.dynVisual) {
   dynamicGroup.remove(e.dynVisual.root);
   e.dynVisual.dispose();
   e.dynVisual = null;
  }
  if (e.trail) {
   dynamicGroup.remove(e.trail);
   e.trail.geometry.dispose();
   e.trail.material.dispose();
   e.trail = null;
  }
  if (e.labelEl) {
   e.labelEl.remove();
   e.labelEl = null;
  }
 }

 function gcDeadDynamicEntities() {
  if (!sim) return;
  let removed = false;
  for (let i = sim.entities.length - 1; i >= 0; i--) {
   const e = sim.entities[i];
   if (e.isOriginal || e.alive) continue;
   if ((e.trailFade ?? 0) > 0.02 && sim.entities.length < MAX_ALIVE_BODIES + 14) continue;
   disposeDynamicEntity(e);
   sim.entities.splice(i, 1);
   removed = true;
  }
  if (removed && Array.isArray(sim.planets)) {
   sim.planets = sim.planets.filter(e => e.isOriginal || sim.entities.includes(e));
  }
 }

 function clearDynamicEntities() {
  if (!sim) {
   dynamicLabelsEl.replaceChildren();
   return;
  }
  for (const e of sim.entities) {
   removeImpactRing(e);
   if (e.isOriginal) continue;
   disposeDynamicEntity(e);
  }
  sim.entities = sim.entities.filter(e => e.isOriginal);
  if (Array.isArray(sim.planets)) sim.planets = sim.planets.filter(e => e.isOriginal);
  dynamicLabelsEl.replaceChildren();
 }

 function hideEntityVisual(e) {
  removeImpactRing(e);
  e.alive = false;
  if (selectedEntity === e) selectEntity(null);
  if (followEntity === e) followBody(null);
  if (drag.target === e) endDrag(false);

  if (e.isOriginal) {
   if (e.kind === 'planet' && e.body) {
    e.body.root.visible = false;
    e.visual.crust.mesh.visible = false;
    for (const m of e.body.moons) m.mesh.visible = false;
   } else if (e.id === 'yaoguang') {
    if (star) star.visible = false;
    if (corona) corona.visible = false;
    if (halo) halo.visible = false;
   } else if (e.id === (singularityDef?.id || 'guixu')) {
    if (blackHole) blackHole.root.visible = false;
   }
  } else {
   if (e.dynVisual) e.dynVisual.root.visible = false;
   if (e.labelEl) e.labelEl.hidden = true;
  }
 }

 function dominantAttractorNear(pos, exclude = null, subjectKind = 'planet') {
  if (!sim) return null;
  let best = null;
  let bestPull = -1;
  for (const e of sim.entities) {
   if (!e.alive || e === exclude) continue;
   if (!isGravitatingKind(e.kind)) continue;
   if (e.kind === 'planet' && e.mass < 0.03) continue;
   // Heavy stellar/compact subjects only lock onto heavy bodies unless none exist
   if (!isLightKind(subjectKind) && e.kind === 'planet') continue;
   const d = Math.max(pos.distanceTo(e.pos), e.radius + 1.5);
   const mult = pairGravityMult(subjectKind, e.kind);
   const pull = (e.mass * mult) / (d * d);
   if (pull > bestPull) {
    bestPull = pull;
    best = e;
   }
  }
  return best;
 }

 function circularVelocityAround(pos, attractor, subjectKind = 'planet', retrograde = false) {
  if (!attractor) return new THREE.Vector3();
  const G = Math.abs(gUnit()) * pairGravityMult(subjectKind, attractor.kind);
  const rel = pos.clone().sub(attractor.pos);
  const r = Math.max(rel.length(), attractor.radius * 1.85 + 2.2);
  const tang = new THREE.Vector3(-rel.z, 0, rel.x);
  if (tang.lengthSq() < 1e-4) tang.set(1, 0, 0);
  else tang.normalize();
  if (retrograde) tang.negate();
  const vMag = Math.sqrt((G * attractor.mass) / r);
  return tang.multiplyScalar(vMag).add(attractor.vel);
 }

 function nextNameFor(def, customName) {
  if (customName) return customName;
  typeCounters[def.id] = (typeCounters[def.id] || 0) + 1;
  return `${def.short} #${typeCounters[def.id]}`;
 }

 function enforceBodyCap() {
  if (!sim) return;
  const aliveDynamic = sim.entities.filter(e => !e.isOriginal && e.alive);
  if (aliveDynamic.length < MAX_ALIVE_BODIES) return;
  const victim = aliveDynamic.find(e => e.kind === 'comet' || e.kind === 'probe') || aliveDynamic[0];
  if (victim && config.conservation) conservation.fracture([victim]);
  if (victim) hideEntityVisual(victim);
 }

 function spawnSingleEntity(typeId, posVec, velVec = null, opts = {}) {
  if (!sim) return null;
  const def = SPAWN_CATALOG.find(c => c.id === typeId) || SPAWN_CATALOG[0];
  enforceBodyCap();

  spawnCounter++;
  const seed = opts.seed ?? spawnCounter * 17 + 31;
  const radius = opts.radius ?? def.radius;
  const mass = opts.mass ?? def.mass;
  const dynVisual = bodyFactory.createVisual(def.id, seed, radius, opts);
  dynVisual.root.position.copy(posVec);
  dynamicGroup.add(dynVisual.root);

  let vel;
  if (velVec) {
   vel = velVec.clone();
  } else if (opts.stationary) {
   vel = new THREE.Vector3(0, 0, 0);
  } else {
   const attr = dominantAttractorNear(posVec, null, def.kind);
   vel = circularVelocityAround(posVec, attr, def.kind, !!opts.retrograde);
  }

  const colorHex = opts.colorHex || dynVisual.colorHex || def.color;
  const trail = createTrailLine(colorHex, dynamicGroup);
  const initSpin = opts.spinRate ?? defaultSpinFor(def.kind, def.id);
  const initTemp = opts.temperature ?? (def.id === 'brown-dwarf' ? 1280 : isLightKind(def.kind) ? equilibriumTempAt(posVec) : 6000);
  const entity = {
   id: opts.id || `dyn-${def.id}-${spawnCounter}`,
   name: nextNameFor(def, opts.name),
   kind: def.kind,
   subType: def.id,
   seed,
   isOriginal: false,
   isGasOrIce: !!def.isGasOrIce,
   color: new THREE.Color(colorHex),
   baseRadius: radius,
   radius,
   targetRadius: radius,
   mass,
   pos: posVec.clone(),
   prevPos: posVec.clone(),
   vel,
   acc: new THREE.Vector3(),
   accNext: new THREE.Vector3(),
   alive: true,
   status: 'intact',
   mergedCount: 0,
   tidalStress: 0,
   tidalDamage: 0,
   lavaHeat: 0,
   flare: opts.initialFlare || 0,
   spinRate: initSpin,
   spinAngle: rand() * Math.PI * 2,
   spinDamage: 0,
   oblateXZ: 1,
   oblateY: 1,
   temperature: initTemp,
   tempHold: 0,
   noBreakup: !!opts.noBreakup,
   pinned: !!opts.pinned,
   impactDir: new THREE.Vector3(1, 0, 0),
   trailFade: 1,
   dynVisual,
   trail,
   history: [posVec.clone()],
   labelEl: null,
   baseSpeed: vel.length(),
   peakSpeed: vel.length(),
   slingshotFlash: 0,
   slingshotAwarded: false
  };
  entity.labelEl = createDynamicLabel(entity);
  sim.entities.push(entity);
  if (entity.kind === 'planet' || entity.kind === 'moon' || entity.kind === 'comet') sim.planets.push(entity);
  stats.spawned++;
  computeAccelerations(sim.entities, true);
  return entity;
 }

 function spawnBody(typeId, posArr, velArr = null, opts = {}) {
  if (!active || !sim) return null;
  const def = SPAWN_CATALOG.find(c => c.id === typeId) || SPAWN_CATALOG[0];
  const basePos = Array.isArray(posArr)
   ? new THREE.Vector3(posArr[0], posArr[1], posArr[2])
   : posArr.clone();
  const baseVel = Array.isArray(velArr)
   ? new THREE.Vector3(velArr[0], velArr[1], velArr[2])
   : velArr ? velArr.clone() : null;

  if (def.cluster && !opts.single) {
   const spawned = [];
   const n = def.cluster;
   for (let i = 0; i < n; i++) {
    const ang = (i / n) * Math.PI * 2 + rand() * 0.5;
    const rad = i === 0 ? 0 : 2.6 + rand() * 3.8;
    const p = basePos.clone().add(new THREE.Vector3(Math.cos(ang) * rad, (rand() - 0.5) * 1.8, Math.sin(ang) * rad));
    let v;
    if (baseVel) v = baseVel.clone();
    else if (opts.stationary) v = new THREE.Vector3(0, 0, 0);
    else v = circularVelocityAround(p, dominantAttractorNear(p, null, def.kind), def.kind, !!opts.retrograde);
    if (!opts.stationary) {
     v.x += (rand() - 0.5) * 2.2;
     v.y += (rand() - 0.5) * 0.8;
     v.z += (rand() - 0.5) * 2.2;
    }
    spawned.push(spawnSingleEntity(def.id, p, v, { ...opts, single: true }));
   }
   if (!opts.silent) {
    showBanner('投放彗星簇', opts.stationary ? '5 颗冰核彗星已静止放置' : '5 颗冰核彗星已进入轨道', 'info');
   }
   updateDockUI();
   return spawned[0];
  }

  const ent = spawnSingleEntity(def.id, basePos, baseVel, opts);
  if (ent && !opts.silent) {
   const spdNote = ent.vel.length() < 0.05 ? '静止放置 (0 km/s)' : `初速 ${(ent.vel.length() * 6.5).toFixed(0)} km/s`;
   showBanner(`已创建 · ${ent.name}`, `${kindLabel(ent)} · ${spdNote}`, 'info');
  }
  updateDockUI();
  return ent;
 }

 function initSimulation(hostSimTime = lastSimTimeFromHost, spreadOverride = null) {
  weaponControls.reset(); weapons.reset(); strikes.reset(); civilizations.reset(); if (typeof wonders !== 'undefined' && wonders) wonders.reset();
  delete dustEntity.dimensionState; delete dustEntity.pinned; debrisPoints.visible=true;
  conservation.reset();
  clearDynamicEntities();
  clearDebris();
  for (const s of shocks) {
   s.active = false;
   s.ring.visible = false;
   s.flash.visible = false;
  }
  gwWave.active = false;
  gwWave.amp = 0;

  stats.disrupted = 0;
  stats.stellarTdes = 0;
  stats.impacts = 0;
  stats.mergers = 0;
  stats.shatters = 0;
  stats.vaporized = 0;
  stats.supernovae = 0;
  stats.typeIaSupernovae = 0;
  stats.starMergers = 0;
  stats.bhMergers = 0;
  stats.kilonovae = 0;
  stats.collapses = 0;
  stats.slingshots = 0;
  stats.spinBreakups = 0;
  stats.elasticBounces = 0;
  stats.grazingStrips = 0;
  stats.ringsFormed = 0;
  stats.shredded = 0;
  stats.moonsBorn = 0;
  stats.chthonianStrips = 0;
  stats.spawned = 0;
  stats.lastEvent = '';
  stats.lastEnergy1e32J = 0;
  pairCooldowns.clear();
  eventLog.length = 0;
  renderEventLogUI();

  spawnCounter = 0;
  for (const k of Object.keys(typeCounters)) delete typeCounters[k];
  selectedEntity = null;
  followEntity = null;
  voidPrompted = false;
  threeBodyActive = false;
  bulletTimer = 0;
  bloomSurge = 0;
  rippleSurge = 0;
  simTime = 0;
  simAge = 0;

  const spread = spreadOverride ?? config.orbitSpread;
  const G = Math.abs(gUnit());
  const bhMass = config.bhMass;
  const bhScale = bhVisualScale(bhMass);
  const bhR = baseBhRadius * bhScale;

  if (star) star.visible = true;
  if (corona) corona.visible = true;
  if (halo) halo.visible = true;
  if (blackHole) blackHole.root.visible = true;

  // Wide calm binary placement so all 6 planets sit strictly inside Alkaid's Hill sphere
  const baseBhDir = new THREE.Vector3(-64, 4.2, 22).normalize();
  const bhDist = spread >= 1.35 ? Math.max(210, 145 * spread) : 67.8 * Math.max(0.85, spread);
  const bhPos = baseBhDir.multiplyScalar(bhDist);
  const starPos = new THREE.Vector3(0, 0, 0);
  const sep = bhPos.length();
  const totalBinMass = STAR_MASS + bhMass;
  const binEccFactor = spread >= 1.35 ? 0.98 : 0.68;
  const vBin = Math.sqrt((G * totalBinMass) / sep) * binEccFactor;
  const tangBH = new THREE.Vector3(-bhPos.z / sep, 0, bhPos.x / sep);

  const bhVel = tangBH.clone().multiplyScalar(vBin * (STAR_MASS / totalBinMass));
  const starVel = tangBH.clone().multiplyScalar(-vBin * (bhMass / totalBinMass));

  const starEntity = {
   id: 'yaoguang',
   name: '瑶光',
   kind: 'star',
   subType: 'star-blue',
   isOriginal: true,
   color: new THREE.Color('#a4d4ff'),
   mass: STAR_MASS,
   baseRadius: STAR_RADIUS,
   radius: STAR_RADIUS,
   targetRadius: STAR_RADIUS,
   pos: starPos,
   prevPos: starPos.clone(),
   vel: starVel,
   acc: new THREE.Vector3(),
   accNext: new THREE.Vector3(),
   alive: true,
   status: 'intact',
   tidalStress: 0,
   tidalDamage: 0,
   flare: 0,
   spinRate: 0.14,
   spinAngle: 0,
   spinDamage: 0,
   oblateXZ: 1,
   oblateY: 1,
   temperature: 15500,
   tempHold: 0,
   noBreakup: false,
   pinned: false,
   baseSpeed: starVel.length(),
   peakSpeed: starVel.length(),
   slingshotFlash: 0,
   slingshotAwarded: false
  };

  const bhEntity = {
   id: singularityDef?.id || 'guixu',
   name: singularityDef?.name || '归墟',
   kind: 'bh',
   subType: 'bh',
   isOriginal: true,
   color: new THREE.Color('#f2be7e'),
   mass: bhMass,
   baseRadius: baseBhRadius,
   radius: bhR,
   targetRadius: bhR,
   pos: bhPos,
   prevPos: bhPos.clone(),
   vel: bhVel,
   acc: new THREE.Vector3(),
   accNext: new THREE.Vector3(),
   alive: true,
   status: 'intact',
   flare: 0,
   spinRate: 0,
   spinAngle: 0,
   spinDamage: 0,
   oblateXZ: 1,
   oblateY: 1,
   temperature: 0,
   tempHold: 0,
   noBreakup: true,
   pinned: false,
   baseSpeed: bhVel.length(),
   peakSpeed: bhVel.length(),
   slingshotFlash: 0,
   slingshotAwarded: false
  };

  const planets = planetVisuals.map((pv, idx) => {
   const b = pv.body;
   const d = b.def;
   const a = d.phase + (hostSimTime / d.period) * Math.PI * 2;
   const orbR = d.orbit * spread;
   const pos = new THREE.Vector3(Math.cos(a) * orbR, 0, Math.sin(a) * orbR);
   const r = Math.max(pos.length(), 7);
   const tang = new THREE.Vector3(-pos.z / r, 0, pos.x / r);
   const vOrb = Math.sqrt((G * STAR_MASS) / r);
   const vel = tang.multiplyScalar(vOrb).add(starVel);

   b.root.visible = true;
   b.root.position.copy(pos);
   b.root.scale.set(1, 1, 1);
   b.root.quaternion.identity();
   b.surface.scale.setScalar(pv.baseRadius);
   if (b.clouds) {
    b.clouds.visible = true;
    b.clouds.scale.setScalar(pv.baseRadius * 1.012);
   }
   if (b.atmosphere) {
    b.atmosphere.rotation.z = 0;
    b.atmosphere.scale.setScalar(pv.baseRadius * 1.06);
   }
   if (b.ring) {
    b.ring.visible = true;
    b.ring.scale.setScalar(1);
    b.ring.material.uniforms.uCenter.value.copy(pos);
   }
   for (const m of b.moons) m.mesh.visible = true;
   b.label.innerHTML = `${d.name} <small>${d.au.toFixed(2)} AU</small>`;

   pv.crust.mesh.visible = false;
   pv.crust.mesh.scale.setScalar(pv.baseRadius * 1.028);
   pv.crust.uniforms.uHeat.value = 0;
   pv.crust.uniforms.uTidal.value = 0;
   pv.crust.uniforms.uFrost.value = 0;
   pv.crust.uniforms.uSpinGlow.value = 0;
   pv.history = [pos.clone()];
   pv.trail.geometry.setDrawRange(0, 1);
   pv.trail.material.opacity = 0.68;

   const isGas = d.kind === 1 || d.kind === 4;
   const mass = PLANET_MASSES[d.id] || 0.08;
   const initT = THREE.MathUtils.clamp(Math.round(285 * Math.pow(3400 / Math.max(r * r, 25), 0.25)), 45, 2200);
   return {
    index: idx,
    id: d.id,
    name: d.name,
    kind: 'planet',
    subType: isGas ? 'gas' : 'rocky',
    isOriginal: true,
    visual: pv,
    body: b,
    isGasOrIce: isGas,
    color: new THREE.Color(d.color || '#9ec6e4'),
    baseRadius: pv.baseRadius,
    radius: pv.baseRadius,
    targetRadius: pv.baseRadius,
    mass,
    pos,
    prevPos: pos.clone(),
    vel,
    acc: new THREE.Vector3(),
    accNext: new THREE.Vector3(),
    alive: true,
    status: 'intact',
    mergedCount: 0,
    tidalStress: 0,
    tidalDamage: 0,
    lavaHeat: 0,
    spinRate: isGas ? 0.34 : 0.20,
    spinAngle: idx * 0.9,
    spinDamage: 0,
    oblateXZ: 1,
    oblateY: 1,
    temperature: initT,
    tempHold: 0,
    noBreakup: false,
    pinned: false,
    impactDir: new THREE.Vector3(1, 0, 0),
    trailFade: 1,
    baseSpeed: vel.length(),
    peakSpeed: vel.length(),
    slingshotFlash: 0,
    slingshotAwarded: false
   };
  });

  sim = {
   star: starEntity,
   bh: bhEntity,
   starInitPos: starPos.clone(),
   bhInitPos: bhPos.clone(),
   spreadUsed: spread,
   planets,
   entities: [starEntity, bhEntity, ...planets],
   barycenter: new THREE.Vector3(),
   baryVel: new THREE.Vector3(),
   barySpeed: 0
  };

  computeAccelerations(sim.entities, true);
  applyVisualPoses(0);
  updateInspectorUI();
  updateCamBarUI();
  updateDockUI();
 }

 function computeAccelerations(entities, useAcc = true) {
  integrateAccelerations(entities, gUnit(), pairGravityMult, useAcc, config.conservation);
 }

 // ==========================================================================
 // 9. CATACLYSM HANDLERS: SUPERNOVA, STELLAR TDE, BH MERGER, KILONOVA,
 //    SELF-COLLAPSE, ROCHE TDE & PLANETARY GIANT IMPACTS
 // ==========================================================================


 function applyVisualPoses(dtReal) {
  if (!sim) return;

  // Pick brightest surviving Star (prefer Alkaid) for dynamic world lighting
  const primaryStar = (sim.star?.alive ? sim.star : null)
   || sim.entities.find(e => e.alive && e.kind === 'star')
   || sim.entities.find(e => e.alive && e.kind === 'neutron')
   || sim.entities.find(e => e.alive && e.kind === 'bh');
  if (lightPosition && primaryStar) {
   lightPosition.lerp(primaryStar.pos, 0.25);
  }

  // Decay flares & slingshot flashes
  for (const e of sim.entities) {
   if (e.flare) e.flare *= Math.exp(-dtReal * 1.15);
   if (e.slingshotFlash) e.slingshotFlash *= Math.exp(-dtReal * 1.2);
  }
  bloomSurge *= Math.exp(-dtReal * 1.6);
  rippleSurge *= Math.exp(-dtReal * 1.8);

  // Alkaid original mesh pose
  const st = sim.star;
  if (st && st.alive) {
   const tidalBH = st._tidalTarget?.alive ? st._tidalTarget : (sim.bh?.alive ? sim.bh : null);
   const sbDist = tidalBH ? st.pos.distanceTo(tidalBH.pos) : 999;
   const starTidal = tidalBH ? THREE.MathUtils.smoothstep(sbDist, 66, 20) * THREE.MathUtils.clamp(tidalBH.mass / 12.4, 0.4, 2.2) : 0;
   const scaleMul = visualRadiusFor(st.radius) / STAR_RADIUS;
   const ox = st.oblateXZ || 1, oy = st.oblateY || 1;
   if (star) {
    star.visible = true;
    star.position.copy(st.pos);
    const stretch = 1 + Math.min(0.45, starTidal * 0.22 + (st.tidalStress || 0) * 0.35);
    const squash = 1 / Math.sqrt(stretch);
    star.scale.set(baseStarScale.x * scaleMul * stretch * ox, baseStarScale.y * scaleMul * squash * oy, baseStarScale.z * scaleMul * squash * ox);
    if (tidalBH && starTidal > 0.05) star.rotation.y = -Math.atan2(tidalBH.pos.z - st.pos.z, tidalBH.pos.x - st.pos.x);
    else star.rotation.y = st.spinAngle || 0;
   }
   if (corona) {
    corona.visible = true;
    corona.position.copy(st.pos);
    corona.scale.set(
     baseCoronaScale.x * scaleMul * ox * (1 + Math.min(0.32, starTidal * 0.08 + (st.flare || 0) * 0.20)),
     baseCoronaScale.y * scaleMul * oy * (1 + Math.min(0.32, starTidal * 0.08 + (st.flare || 0) * 0.20)),
     baseCoronaScale.z * scaleMul * ox * (1 + Math.min(0.32, starTidal * 0.08 + (st.flare || 0) * 0.20))
    );
    if (corona.material?.uniforms?.uCenter) corona.material.uniforms.uCenter.value.copy(st.pos);
    if (corona.material?.uniforms?.uRadii) {
     corona.material.uniforms.uRadii.value.set(baseStarScale.x * scaleMul * ox, baseStarScale.y * scaleMul * oy, baseStarScale.z * scaleMul * ox);
    }
   }
   if (halo) {
    halo.visible = true;
    halo.position.copy(st.pos);
   }
  }

  // Dynamic Stellar Roche-Lobe Plasma Bridge between closest alive Star & BH
  let closestPair = null;
  let closestDist = Infinity;
  for (const a of sim.entities) {
   if (!a.alive || a.kind !== 'star') continue;
   for (const b of sim.entities) {
    if (!b.alive || b.kind !== 'bh') continue;
    const d = a.pos.distanceTo(b.pos);
    if (d < closestDist) {
     closestDist = d;
     closestPair = [a, b];
    }
   }
  }
  if (closestPair) {
   const [pSt, pBh] = closestPair;
   const bridgeStrength = THREE.MathUtils.clamp((1 - THREE.MathUtils.smoothstep(closestDist, 24, 64)) * Math.min(1.35, pBh.mass / 10), 0, 1);
   if (bridgeStrength > 0.01) {
    rocheVeil.visible = true;
    vA.copy(pBh.pos).sub(pSt.pos);
    vB.copy(vA).divideScalar(Math.max(closestDist, 1));
    vC.crossVectors(vB, vUp);
    if (vC.lengthSq() < 1e-4) vC.set(1, 0, 0);
    else vC.normalize();
    const start = pSt.pos.clone().addScaledVector(vB, pSt.radius);
    const c1 = start.clone().lerp(pBh.pos, 0.35).addScaledVector(vC, closestDist * 0.19).add(new THREE.Vector3(0, 1.8, 0));
    const c2 = start.clone().lerp(pBh.pos, 0.76).addScaledVector(vC, closestDist * 0.13).add(new THREE.Vector3(0, 0.9, 0));
    const vAttr = rocheVeil.geometry.attributes.position;
    for (let i = 0; i <= veilSegs; i++) {
     const t = i / veilSegs, omt = 1 - t;
     const x = omt * omt * omt * start.x + 3 * omt * omt * t * c1.x + 3 * omt * t * t * c2.x + t * t * t * pBh.pos.x;
     const y = omt * omt * omt * start.y + 3 * omt * omt * t * c1.y + 3 * omt * t * t * c2.y + t * t * t * pBh.pos.y;
     const z = omt * omt * omt * start.z + 3 * omt * omt * t * c1.z + 3 * omt * t * t * c2.z + t * t * t * pBh.pos.z;
     const halfW = (2.8 * (1 - t * 0.70) + 0.48) * (0.65 + 0.35 * Math.sin(t * Math.PI));
     vAttr.setXYZ(i * 2, x - vC.x * halfW, y - 0.3 * halfW, z - vC.z * halfW);
     vAttr.setXYZ(i * 2 + 1, x + vC.x * halfW, y + 0.3 * halfW, z + vC.z * halfW);
    }
    vAttr.needsUpdate = true;
    veilUniforms.uAge.value = simAge;
    veilUniforms.uStrength.value = bridgeStrength;
   } else {
    rocheVeil.visible = false;
   }
  } else {
   rocheVeil.visible = false;
  }

  // Update all original planets + dynamic spawned bodies
  const aliveStarsForEra = sim.entities.filter(x => x.alive && x.kind === 'star');
  for (const e of sim.entities) {
   const tempHeat = isLightKind(e.kind) && e.kind !== 'probe' ? THREE.MathUtils.smoothstep(e.temperature || 280, 1050, 2650) : 0;
   const tempFrost = isLightKind(e.kind) && e.kind !== 'probe' ? 1 - THREE.MathUtils.smoothstep(e.temperature || 280, 55, 185) : 0;
   const spinGlow = THREE.MathUtils.smoothstep(e._spinRatio || 0, 0.78, 1.22);
   const ox = e.oblateXZ || 1;
   const oy = e.oblateY || 1;

   if (e.isOriginal && e.kind === 'planet') {
    const pv = e.visual;
    const b = e.body;
    if (e.alive) {
     b.root.visible = true;
     b.root.position.copy(e.pos);
     const vr = visualRadiusFor(e.radius);
     const scaleFactor = vr / e.baseRadius;
     b.surface.rotation.y = e.spinAngle || 0;
     b.surface.scale.set(vr * ox, vr * oy, vr * ox);
     if (b.clouds) {
      b.clouds.rotation.y = (e.spinAngle || 0) * 1.15;
      b.clouds.scale.set(vr * 1.012 * ox, vr * 1.012 * oy, vr * 1.012 * ox);
     }
     if (b.atmosphere) {
      b.atmosphere.rotation.z = b.tilt ? b.tilt.rotation.z : 0;
      b.atmosphere.scale.set(vr * 1.06 * ox, vr * 1.06 * oy, vr * 1.06 * ox);
     }
     if (b.ring) {
      b.ring.scale.setScalar(scaleFactor * Math.max(1, ox * 0.94));
      b.ring.material.uniforms.uCenter.value.copy(e.pos);
     }
     if (e.tidalStress > 0.015 && e._tidalTarget) {
      const stretch = 1 + e.tidalStress * 1.48;
      const squash = 1 / Math.sqrt(stretch);
      vB.copy(e._tidalTarget.pos).sub(e.pos).normalize();
      qTmp.setFromUnitVectors(new THREE.Vector3(1, 0, 0), vB);
      b.root.quaternion.copy(qTmp);
      b.root.scale.set(stretch, squash, squash);
     } else {
      b.root.quaternion.identity();
      b.root.scale.set(1, 1, 1);
     }
     const effHeat = Math.max(e.lavaHeat || 0, tempHeat);
     const crustEnergy = Math.max(effHeat, e.tidalStress || 0, tempFrost * 0.6, spinGlow);
     if (crustEnergy > 0.008) {
      pv.crust.mesh.visible = true;
      pv.crust.mesh.rotation.y = e.spinAngle || 0;
      pv.crust.mesh.scale.set(vr * 1.028 * ox, vr * 1.028 * oy, vr * 1.028 * ox);
      pv.crust.uniforms.uTime.value = simAge;
      pv.crust.uniforms.uHeat.value = effHeat;
      pv.crust.uniforms.uTidal.value = e.tidalStress || 0;
      pv.crust.uniforms.uFrost.value = tempFrost;
      pv.crust.uniforms.uSpinGlow.value = spinGlow;
      pv.crust.uniforms.uImpactDir.value.copy(e.impactDir);
     } else {
      pv.crust.mesh.visible = false;
     }
     if (e.impactRing) e.impactRing.update(simAge, e);
     pushTrail(pv.history, pv.trail, e.pos, 0.66);
     const refPos = primaryStar ? primaryStar.pos : sim.barycenter;
     const eraTag = aliveStarsForEra.length >= 3 ? computeEraTag(e.pos, aliveStarsForEra) : null;
     const tag = e.pinned
      ? '📌 锚定'
      : e.mergedCount > 0
       ? `合并 ×${e.mergedCount + 1}`
       : e.tidalStress > 0.25
        ? '洛希撕裂中'
        : eraTag || `${(e.pos.distanceTo(refPos) / 31.4).toFixed(2)} AU`;
     const small = b.label.querySelector('small');
     if (small && small.textContent !== tag) small.textContent = tag;
    } else {
     e.trailFade = Math.max(0, e.trailFade - dtReal * 0.14);
     pv.trail.material.opacity = 0.52 * e.trailFade;
    }
   } else if (!e.isOriginal && e.dynVisual) {
    if (e.alive) {
     e.dynVisual.root.visible = true;
     e.dynVisual.root.position.copy(e.pos);
     if ((e.kind === 'planet' || e.kind === 'moon' || e.kind === 'comet' || e.kind === 'star') && e.tidalStress > 0.015 && e._tidalTarget) {
      const stretch = 1 + e.tidalStress * (e.kind === 'star' ? 0.55 : 1.45);
      const squash = 1 / Math.sqrt(stretch);
      vB.copy(e._tidalTarget.pos).sub(e.pos).normalize();
      qTmp.setFromUnitVectors(new THREE.Vector3(1, 0, 0), vB);
      e.dynVisual.root.quaternion.copy(qTmp);
      e.dynVisual.root.scale.set(stretch, squash, squash);
     } else if (e.kind !== 'bh' && e.kind !== 'probe') {
      e.dynVisual.root.quaternion.identity();
      e.dynVisual.root.scale.set(1, 1, 1);
     }
     const vr = visualRadiusFor(e.radius);
     const savedPhysR = e.radius;
     e.radius = vr;
     e.dynVisual.update(simAge, e);
     e.radius = savedPhysR;
     if (e.dynVisual.crust) {
      const effHeat = Math.max(e.lavaHeat || 0, tempHeat);
      const crustEnergy = Math.max(effHeat, e.tidalStress || 0, tempFrost * 0.6, spinGlow);
      if (crustEnergy > 0.008) {
       e.dynVisual.crust.mesh.visible = true;
       e.dynVisual.crust.mesh.rotation.y = e.spinAngle || 0;
       e.dynVisual.crust.mesh.scale.set(vr * 1.032 * ox, vr * 1.032 * oy, vr * 1.032 * ox);
       e.dynVisual.crust.uniforms.uTime.value = simAge;
       e.dynVisual.crust.uniforms.uHeat.value = effHeat;
       e.dynVisual.crust.uniforms.uTidal.value = e.tidalStress || 0;
       e.dynVisual.crust.uniforms.uFrost.value = tempFrost;
       e.dynVisual.crust.uniforms.uSpinGlow.value = spinGlow;
       e.dynVisual.crust.uniforms.uImpactDir.value.copy(e.impactDir);
      } else {
       e.dynVisual.crust.mesh.visible = false;
      }
     }
     if (e.impactRing) e.impactRing.update(simAge, e);
     pushTrail(e.history, e.trail, e.pos, e.kind === 'probe' ? 0.92 : 0.62);
    } else if (e.trail) {
     e.trailFade = Math.max(0, e.trailFade - dtReal * 0.14);
     e.trail.material.opacity = 0.50 * e.trailFade;
    }
   }
  }

  // Shockwaves & volumetric flashes
  for (const s of shocks) {
   if (!s.active) continue;
   s.age += dtReal;
   if (s.age >= s.dur) {
    s.active = false;
    s.ring.visible = false;
    s.flash.visible = false;
    continue;
   }
   const u = s.age / s.dur;
   const r = 1.0 + Math.pow(u, 0.56) * s.maxRadius;
   s.ring.scale.setScalar(r);
   s.ringUniforms.uAge.value = s.age;
   s.ringUniforms.uFade.value = THREE.MathUtils.smoothstep(u, 0, 0.08) * (1 - THREE.MathUtils.smoothstep(u, 0.28, 1.0));
   s.flash.quaternion.copy(camera.quaternion);
   const fFade = Math.exp(-s.age * 2.8) * (1 - u);
   s.flash.scale.setScalar(s.flashSize * (0.65 + u * 0.85));
   s.flashUniforms.uFade.value = fFade;
  }

  // Spacetime metric grid: top 4 heavy wells + expanding GW ripple
  const topHeavy = sim.entities
   .filter(e => e.alive && (e.kind === 'bh' || e.kind === 'star' || e.kind === 'neutron'))
   .sort((a, b) => b.mass - a.mass)
   .slice(0, 4);
  for (let i = 0; i < 4; i++) {
   if (topHeavy[i]) {
    wellUniforms[i].set(topHeavy[i].pos.x, topHeavy[i].pos.y, topHeavy[i].pos.z, topHeavy[i].mass);
   } else {
    wellUniforms[i].set(0, 0, 0, 0);
   }
  }
  if (gwWave.active) {
   gwWave.radius += gwWave.speed * dtReal;
   gwWave.amp *= Math.exp(-dtReal * 0.72);
   if (gwWave.amp < 0.015 || gwWave.radius > 260) {
    gwWave.active = false;
    gwWave.amp = 0;
   }
  }
  gridUniforms.uGwOrigin.value.copy(gwWave.origin);
  gridUniforms.uGwRadius.value = gwWave.radius;
  gridUniforms.uGwAmp.value = gwWave.amp;
  gridUniforms.uPhase.value = simAge;
  gridUniforms.uStrength.value = config.overlays ? 0.94 : (gwWave.active ? 0.65 : 0.12);
  gridUniforms.uShowHZ.value = config.overlays ? 1.0 : 0.0;

  // Live luminous stars for composite multi-star Habitable Zone band (coupled with Dyson dimming)
  const litStars = sim.entities
   .filter(e => e.alive && !e.dimensionState && (e.kind === 'star' || e.kind === 'white-dwarf'))
   .sort((a, b) => b.mass - a.mass)
   .slice(0, 4);
  for (let i = 0; i < 4; i++) {
   const st = litStars[i];
   if (st) {
    const trans = (st.kind === 'star' && typeof wonders !== 'undefined' && wonders) ? wonders.getDysonTransmission(st.id) : 1.0;
    const effLum = (st.kind === 'white-dwarf' ? 0.35 : (st.mass / STAR_MASS)) * trans;
    starUniforms[i].set(st.pos.x, st.pos.y, st.pos.z, effLum);
   } else {
    starUniforms[i].set(0, 0, 0, 0);
   }
  }

  if (belt) belt.position.lerp(sim.barycenter, 0.06);

  // Optional Physics Overlays (Roche ring on heaviest BH, selected planet Hill sphere, barycenter, velocity arrows)
  overlaysGroup.visible = config.overlays;
  if (config.overlays) {
   const topBH = topHeavy.find(e => e.kind === 'bh') || null;
   rocheLimitRing.visible = !!topBH;
   captureRing.visible = !!topBH;
   if (topBH) {
    const refRoche = rocheRadiusFor(3.0, topBH.mass, topBH.radius);
    rocheLimitRing.position.copy(topBH.pos);
    rocheLimitRing.scale.setScalar(refRoche);
    rocheLimitRing.rotation.y = simAge * 0.18;
    captureRing.position.copy(topBH.pos);
    captureRing.scale.setScalar(topBH.radius * 3.1);
   }
   let showHill = false;
   if (selectedEntity?.alive && isLightKind(selectedEntity.kind) && selectedEntity.kind !== 'probe') {
    const selTel = computeOrbitTelemetry(selectedEntity);
    if (selTel?.hillR && selTel.hillR > selectedEntity.radius * 1.15 && selTel.hillR < 180) {
     showHill = true;
     hillSphereRing.position.copy(selectedEntity.pos);
     hillSphereRing.scale.setScalar(selTel.hillR);
     hillSphereRing.rotation.y = -simAge * 0.14;
    }
   }
   hillSphereRing.visible = showHill;
   baryLink.visible = topHeavy.length >= 2;
   if (topHeavy.length >= 2) {
    const bArr = baryLink.geometry.attributes.position;
    bArr.setXYZ(0, topHeavy[0].pos.x, topHeavy[0].pos.y, topHeavy[0].pos.z);
    bArr.setXYZ(1, topHeavy[1].pos.x, topHeavy[1].pos.y, topHeavy[1].pos.z);
    bArr.needsUpdate = true;
   }
   baryReticle.position.copy(sim.barycenter);
   baryReticle.rotation.y = simAge * 0.5;

   const movers = sim.entities.filter(e => e.alive && (e.kind === 'planet' || e.kind === 'probe' || e.kind === 'comet' || e.kind === 'neutron')).slice(0, MAX_ARROWS);
   for (let i = 0; i < MAX_ARROWS; i++) {
    const arrow = velArrows[i];
    const p = movers[i];
    if (!p) { arrow.visible = false; continue; }
    const spd = p.vel.length();
    if (spd < 0.05) { arrow.visible = false; continue; }
    arrow.visible = true;
    arrow.material.color.copy(p.color);
    const len = Math.min(24, Math.max(3.5, spd * 1.15));
    const dir = vA.copy(p.vel).divideScalar(spd);
    const side = vB.crossVectors(dir, vUp);
    if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
    else side.normalize();
    const startX = p.pos.x + dir.x * (p.radius + 0.6);
    const startY = p.pos.y + dir.y * (p.radius + 0.6);
    const startZ = p.pos.z + dir.z * (p.radius + 0.6);
    const tipX = startX + dir.x * len, tipY = startY + dir.y * len, tipZ = startZ + dir.z * len;
    const aPos = arrow.geometry.attributes.position;
    aPos.setXYZ(0, startX, startY, startZ);
    aPos.setXYZ(1, tipX, tipY, tipZ);
    aPos.setXYZ(2, tipX, tipY, tipZ);
    aPos.setXYZ(3, tipX - dir.x * 1.65 + side.x * 0.85, tipY - dir.y * 1.65, tipZ - dir.z * 1.65 + side.z * 0.85);
    aPos.setXYZ(4, tipX, tipY, tipZ);
    aPos.setXYZ(5, tipX - dir.x * 1.65 - side.x * 0.85, tipY - dir.y * 1.65, tipZ - dir.z * 1.65 - side.z * 0.85);
    aPos.needsUpdate = true;
   }
  }

  updateInteractiveGuides();
 }

 function pushTrail(history, trail, pos, opacity) {
  const last = history[history.length - 1];
  if (!last || last.distanceToSquared(pos) > 0.42) {
   history.push(pos.clone());
   if (history.length > TRAIL_LEN) history.shift();
  }
  const arr = trail.geometry.attributes.position;
  for (let j = 0; j < history.length; j++) {
   const pt = history[j];
   arr.setXYZ(j, pt.x, pt.y, pt.z);
  }
  arr.needsUpdate = true;
  trail.geometry.setDrawRange(0, history.length);
  trail.material.opacity = opacity;
 }

 // Polar AU & Cardinal Spatial Reference Markers + Off-screen Edge Pointers
 const compassEl = document.createElement('div');
 compassEl.id = 'sandbox-compass';
 compassEl.hidden = true;
 const COMPASS_ANCHORS = [
  { text: '2 AU', pos: new THREE.Vector3(62.8, -7.8, 0), cls: 'au' },
  { text: '4 AU', pos: new THREE.Vector3(125.6, -7.8, 0), cls: 'au' },
  { text: '6 AU', pos: new THREE.Vector3(188.4, -7.8, 0), cls: 'au' },
  { text: '0°', pos: new THREE.Vector3(0, -7.8, -165), cls: 'deg' },
  { text: '90°', pos: new THREE.Vector3(165, -7.8, 0), cls: 'deg' },
  { text: '180°', pos: new THREE.Vector3(0, -7.8, 165), cls: 'deg' },
  { text: '270°', pos: new THREE.Vector3(-165, -7.8, 0), cls: 'deg' }
 ];
 const compassNodes = COMPASS_ANCHORS.map(a => {
  const s = document.createElement('span');
  s.className = `sb-compass-tag sb-compass-${a.cls}`;
  s.textContent = a.text;
  s.hidden = true;
  compassEl.append(s);
  return { ...a, el: s };
 });
 document.body.append(compassEl);

 const edgeMarkersEl = document.createElement('div');
 edgeMarkersEl.id = 'sb-edge-markers';
 edgeMarkersEl.hidden = true;
 document.body.append(edgeMarkersEl);
 const edgePool = [];
 for (let i = 0; i < 8; i++) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'sb-edge-btn';
  btn.hidden = true;
  btn.innerHTML = '<span class="sb-edge-arrow">▲</span><span class="sb-edge-dot"></span><span class="sb-edge-name"></span><small class="sb-edge-dist"></small>';
  edgeMarkersEl.append(btn);
  edgePool.push(btn);
 }

 function updateSpatialReferenceOverlays(showCompass, showEdges = showCompass) {
  if (!active || !sim || !showCompass) {
   compassEl.hidden = true;
  } else {
   compassEl.hidden = false;
   for (const cn of compassNodes) {
    vA.copy(cn.pos).project(camera);
    const x = (vA.x * 0.5 + 0.5) * innerWidth;
    const y = (-vA.y * 0.5 + 0.5) * innerHeight;
    const out = vA.z > 1 || vA.z < -1 || x < 42 || x > innerWidth - 42 || y < 86 || y > innerHeight - 130;
    cn.el.hidden = out;
    if (!out) {
     cn.el.style.left = `${x.toFixed(0)}px`;
     cn.el.style.top = `${y.toFixed(0)}px`;
    }
   }
  }

  if (!active || !sim || !showEdges) {
   edgeMarkersEl.hidden = true;
   return;
  }

  // Always-on lightweight off-screen edge beacons for escaped/distant worlds,
  // selected/followed targets, and off-screen stars/black holes (capped at 6).
  edgeMarkersEl.hidden = false;
  const refCenter = sim.star?.alive ? sim.star.pos : sim.barycenter;
  const candidates = [];
  const seen = new Set();
  const pushCandidate = (e, prio) => {
   if (!e || !e.alive || seen.has(e.id)) return;
   seen.add(e.id);
   candidates.push({ e, prio });
  };
  if (followEntity) pushCandidate(followEntity, 0);
  if (selectedEntity) pushCandidate(selectedEntity, 1);
  for (const e of sim.entities) {
   if (!e.alive || seen.has(e.id)) continue;
   const dist = e.pos.distanceTo(refCenter);
   const spd = e.vel.length();
   const isEscapingOrFar = dist > 175 || (dist > 82 && spd > 22);
   if (isEscapingOrFar) {
    pushCandidate(e, 2);
   } else if (e.kind === 'bh' || e.kind === 'star' || e.kind === 'neutron' || e.kind === 'white-dwarf') {
    pushCandidate(e, 3);
   }
  }
  candidates.sort((a, b) => a.prio - b.prio || b.e.pos.distanceTo(refCenter) - a.e.pos.distanceTo(refCenter));

  let used = 0;
  const maxBeacons = Math.min(6, edgePool.length);
  const cx = innerWidth * 0.5;
  const cy = innerHeight * 0.5;
  const padRight = 56;
  const inspRect = (inspector && !inspector.hidden && innerWidth > 760) ? inspector.getBoundingClientRect() : null;
  const padLeft = inspRect && inspRect.width > 0 ? Math.min(innerWidth * 0.42, inspRect.right + 56) : 56;
  const padTop = 68;
  const padBot = 92;
  const halfW = Math.max(80, Math.min(cx - padRight, innerWidth - cx - padRight));
  const halfH = Math.max(80, cy - Math.max(padTop, padBot));
  const placedBeacons = [];

  for (const { e } of candidates) {
   if (used >= maxBeacons) break;
   vA.copy(e.pos).project(camera);
   const behind = vA.z > 1;
   const nx = behind ? -vA.x : vA.x;
   const ny = behind ? -vA.y : vA.y;
   const sx = (nx * 0.5 + 0.5) * innerWidth;
   const sy = (-ny * 0.5 + 0.5) * innerHeight;
   const inside = !behind && sx >= 28 && sx <= innerWidth - 28 && sy >= 52 && sy <= innerHeight - 86;
   if (inside) continue;

   let dx = sx - cx;
   let dy = sy - cy;
   const len = Math.hypot(dx, dy) || 1;
   dx /= len; dy /= len;
   const scale = Math.min(halfW / Math.max(Math.abs(dx), 0.001), halfH / Math.max(Math.abs(dy), 0.001));
   const px = THREE.MathUtils.clamp(cx + dx * scale, padLeft, innerWidth - padRight);
   let py = THREE.MathUtils.clamp(cy + dy * scale, padTop, innerHeight - padBot);
   for (let tries = 0; tries < 6; tries++) {
    const clash = placedBeacons.find(p => Math.abs(p.x - px) < 96 && Math.abs(p.y - py) < 30);
    if (!clash) break;
    py = py + 32 <= innerHeight - padBot ? py + 32 : Math.max(padTop, py - 32);
   }
   placedBeacons.push({ x: px, y: py });
   const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI + 90;

   const btn = edgePool[used++];
   btn.hidden = false;
   btn.style.left = `${px.toFixed(0)}px`;
   btn.style.top = `${py.toFixed(0)}px`;
   btn.dataset.kind = e.kind;
   btn.querySelector('.sb-edge-arrow').style.transform = `rotate(${angleDeg.toFixed(1)}deg)`;
   btn.querySelector('.sb-edge-dot').style.background = `#${e.color.getHexString()}`;
   btn.querySelector('.sb-edge-name').textContent = e.name;
   const au = (e.pos.distanceTo(refCenter) / 31.4).toFixed(1);
   btn.querySelector('.sb-edge-dist').textContent = `${au} AU`;
   btn.title = `点击飞往并锁定跟随 ${e.name}`;
   btn.onclick = () => {
    selectEntity(e);
    followBody(e);
   };
  }
  for (let i = used; i < edgePool.length; i++) edgePool[i].hidden = true;
 }

 function updateLabels(show = true) {
  show = show && !config.hudHidden;
  if (!active || !sim) {
   dynamicLabelsEl.hidden = true;
   compassEl.hidden = true;
   edgeMarkersEl.hidden = true;
   return;
  }
  dynamicLabelsEl.hidden = !show;
  updateSpatialReferenceOverlays(show && config.overlays, show);
  if (!show) { for (const b of bodies) { b.label.hidden = true; for (const m of b.moons || []) if (m.label) m.label.hidden = true; } return; }

  for (const e of sim.entities) {
   if (e.isOriginal || !e.labelEl) continue;
   if (!e.alive) {
    e.labelEl.hidden = true;
    continue;
   }
   vA.copy(e.pos).project(camera);
   const x = (vA.x * 0.5 + 0.5) * innerWidth;
   const y = (-vA.y * 0.5 + 0.5) * innerHeight;
   const out = vA.z > 1 || vA.z < -1 || x < 24 || x > innerWidth - 80 || y < 86 || y > innerHeight - 135;
   e.labelEl.hidden = out;
   if (out) continue;
   const dist = Math.max(camera.position.distanceTo(e.pos), 1);
   const screenR = (e.radius / dist) * innerHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
   e.labelEl.style.left = `${x.toFixed(1)}px`;
   // Close-ups need the full projected radius: a fixed 48px offset put the
   // name in the middle of planets and across the probe's metal bus.
   const labelY = y + Math.max(16, screenR + 20);
   e.labelEl.hidden = labelY > innerHeight - 105;
   e.labelEl.style.top = `${labelY.toFixed(1)}px`;
   const small = e.labelEl.querySelector('small');
   if (small) {
    if (e.kind === 'probe') {
     const mult = e.baseSpeed > 0.5 ? (e.vel.length() / e.baseSpeed) : 1;
     small.textContent = `${(e.vel.length() * 6.5).toFixed(0)} km/s${mult >= 1.35 ? ` · ${mult.toFixed(1)}×Δv` : ''}`;
    } else if (e.kind === 'bh' || e.kind === 'star' || e.kind === 'neutron') {
     small.textContent = `${e.mass.toFixed(1)} M☉`;
    } else {
     small.textContent = e.mergedCount > 0 ? `合并 ×${e.mergedCount + 1}` : `${(e.vel.length() * 6.5).toFixed(0)} km/s`;
    }
   }
  }
  // Selected worlds get first claim on screen space; other labels fade or yield.
  const labels = sim.entities.filter(e => e.alive && !e.dimensionState).map(e => ({e, el: e.labelEl || e.body?.label})).filter(x => x.el && !x.el.hidden);
  labels.sort((a,b) => (b.e === selectedEntity) - (a.e === selectedEntity) || (b.e === followEntity) - (a.e === followEntity) || camera.position.distanceTo(a.e.pos) - camera.position.distanceTo(b.e.pos));
  const occupied = [inspector, dock.querySelector('.sb-drawer:not([hidden])')].filter(el => el && el.getClientRects().length).map(el => el.getBoundingClientRect());
  for (const {e, el} of labels) {
   const r = el.getBoundingClientRect();
   const overlap = occupied.some(o => r.left < o.right + 8 && r.right > o.left - 8 && r.top < o.bottom + 5 && r.bottom > o.top - 5);
   el.hidden = overlap;
   if (!overlap) { occupied.push(r); el.style.opacity = e === selectedEntity || e === followEntity ? '1' : '.7'; }
  }
 }

 // ==========================================================================
 // 12. CAMERA FREEDOM (FOLLOW-CAM, QUICK VIEWS, WASD/QE FREE FLIGHT)
 // ==========================================================================
 function setCameraView(preset, immediate = false) {
  if (!active || !sim) return;
  if (flycam.active) setFlyMode(false);
  const sp = Math.max(1.0, sim.spreadUsed || config.orbitSpread || 1.0);
  const center = (followEntity && followEntity.alive) ? followEntity.pos.clone() : sim.barycenter.clone();
  let targetPos = center.clone();
  let camPos;
  if (preset === 'top') {
   followEntity = null;
   targetPos.copy(sim.barycenter);
   camPos = targetPos.clone().add(new THREE.Vector3(0, Math.min(540, 230 * sp), 0.2));
  } else if (preset === 'side') {
   followEntity = null;
   targetPos.copy(sim.barycenter);
   camPos = targetPos.clone().add(new THREE.Vector3(0, 22 * Math.sqrt(sp), Math.min(500, 220 * sp)));
  } else if (preset === 'barycenter') {
   followEntity = null;
   targetPos.copy(sim.barycenter);
   camPos = targetPos.clone().add(new THREE.Vector3(-42 * Math.sqrt(sp), 96 * Math.sqrt(sp), 185 * Math.sqrt(sp)));
  } else {
   // 'overview' frames Alkaid, planet disk, and adapts if bodies flung farther out
   followEntity = null;
   const shiftX = sp >= 1.35 ? -68 * (sp / 2.0) : -14;
   targetPos.set(shiftX, 0, sp >= 1.35 ? 16 : 4);
   let maxSpan = 0;
   if (!immediate) {
    for (const e of sim.entities) {
     if (!e.alive || e.id === 'guixu') continue;
     const d = e.pos.distanceTo(sim.barycenter);
     if (d > maxSpan && d < 3200) maxSpan = d;
    }
   }
   const baseY = Math.min(290, 142 * (0.55 + sp * 0.48));
   const baseZ = Math.min(540, 265 * (0.55 + sp * 0.48));
   const expand = maxSpan > 210 ? Math.min(5.5, maxSpan / 185) : 1;
   camPos = new THREE.Vector3(shiftX - 18, baseY * expand, baseZ * expand);
  }
  if (immediate) {
   camAnim = null;
   camera.position.copy(camPos);
   controls.target.copy(targetPos);
   controls.update();
  } else {
   camAnim = {
    start: performance.now(),
    dur: 720,
    fromPos: camera.position.clone(),
    toPos: camPos,
    fromTarget: controls.target.clone(),
    toTarget: targetPos
   };
  }
  updateCamBarUI();
 }

 function focusEntity(idOrEntity) {
  if (!active || !sim) return false;
  if (flycam.active) setFlyMode(false);
  const ent = typeof idOrEntity === 'string'
   ? sim.entities.find(e => e.id === idOrEntity && e.alive)
   : (idOrEntity?.alive ? idOrEntity : null);
  if (!ent) return false;
  followEntity = null;
  const standOff = Math.max(ent.radius * 8.5, ent.kind === 'bh' ? 36 : ent.kind === 'star' ? 42 : 26);
  const dir = camera.position.clone().sub(controls.target);
  if (dir.lengthSq() < 1) dir.set(0, 0.45, 1);
  dir.normalize();
  camAnim = {
   start: performance.now(),
   dur: 560,
   fromPos: camera.position.clone(),
   toPos: ent.pos.clone().addScaledVector(dir, standOff),
   fromTarget: controls.target.clone(),
   toTarget: ent.pos.clone()
  };
  updateCamBarUI();
  updateInspectorUI();
  return true;
 }

 function followBody(idOrEntity) {
  if (!active || !sim) return false;
  if (!idOrEntity) {
   followEntity = null;
   updateCamBarUI();
   updateInspectorUI();
   return true;
  }
  const ent = typeof idOrEntity === 'string'
   ? sim.entities.find(e => e.id === idOrEntity && e.alive)
   : (idOrEntity.alive ? idOrEntity : null);
  if (!ent) return false;
  if (flycam.active) setFlyMode(false);
  followEntity = ent;
  followLastPos.copy(ent.pos);
  const standOff = Math.max(ent.radius * 7.5, ent.kind === 'bh' ? 32 : 24);
  const dir = camera.position.clone().sub(controls.target);
  if (dir.lengthSq() < 1) dir.set(0, 0.4, 1);
  dir.normalize();
  camAnim = {
   start: performance.now(),
   dur: 580,
   fromPos: camera.position.clone(),
   toPos: ent.pos.clone().addScaledVector(dir, standOff),
   fromTarget: controls.target.clone(),
   toTarget: ent.pos.clone(),
   followTarget: ent
  };
  updateCamBarUI();
  updateInspectorUI();
  return true;
 }

 function selectEntity(idOrEntity) {
  if (!active || !sim) {
   selectedEntity = null;
   updateInspectorUI();
   return null;
  }
  if (!idOrEntity) {
   selectedEntity = null;
   updateInspectorUI();
   return null;
  }
  const ent = typeof idOrEntity === 'string'
   ? sim.entities.find(e => e.id === idOrEntity && e.alive)
   : (idOrEntity.alive ? idOrEntity : null);
  selectedEntity = ent || null;
  updateInspectorUI();
  return selectedEntity;
 }

 const flycam = {
  active: false,
  yaw: 0,
  pitch: 0,
  vel: new THREE.Vector3(),
  dragging: false,
  lastX: 0,
  lastY: 0
 };

 function setFlyMode(on) {
  const next = !!on && active;
  if (flycam.active === next) return flycam.active;
  flycam.active = next;
  flycam.dragging = false;
  flycam.vel.set(0, 0, 0);
  if (next) {
   camAnim = null;
   if (followEntity) followEntity = null;
   const dir = controls.target.clone().sub(camera.position).normalize();
   if (dir.lengthSq() < 1e-4) dir.set(0, -0.2, -1).normalize();
   flycam.yaw = Math.atan2(dir.x, dir.z);
   flycam.pitch = Math.asin(THREE.MathUtils.clamp(dir.y, -0.92, 0.92));
   controls.enabled = false;
   showBanner('⌖ 星舰自由巡航已启动', 'WASD/QE 推进 · Shift 曲率加速 · 左键拖屏转向 · Esc 退出巡航', 'info');
  } else {
   controls.enabled = true;
  }
  const btn = camBar.querySelector('#sb-fly-toggle');
  if (btn) btn.setAttribute('aria-pressed', String(flycam.active));
  const hud = camBar.querySelector('#sb-fly-hud');
  if (hud) hud.hidden = !flycam.active;
  updateCamBarUI();
  return flycam.active;
 }

 function updateCameraMotion(dtReal) {
  if (!active || !sim) return;

  // Starship First-Person Flycam Mode
  if (flycam.active) {
   const cosP = Math.cos(flycam.pitch);
   const fwdVec = new THREE.Vector3(Math.sin(flycam.yaw) * cosP, Math.sin(flycam.pitch), Math.cos(flycam.yaw) * cosP).normalize();
   const rightVec = new THREE.Vector3().crossVectors(fwdVec, vUp).normalize();
   const upVec = new THREE.Vector3().crossVectors(rightVec, fwdVec).normalize();

   let fwd = 0, right = 0, vert = 0;
   if (keysHeld.has('KeyW') || keysHeld.has('ArrowUp')) fwd += 1;
   if (keysHeld.has('KeyS') || keysHeld.has('ArrowDown')) fwd -= 1;
   if (keysHeld.has('KeyD') || keysHeld.has('ArrowRight')) right += 1;
   if (keysHeld.has('KeyA') || keysHeld.has('ArrowLeft')) right -= 1;
   if (keysHeld.has('KeyE')) vert += 1;
   if (keysHeld.has('KeyQ')) vert -= 1;

   const warp = keysHeld.has('ShiftLeft') || keysHeld.has('ShiftRight');
   const thrust = warp ? 165 : 58;
   const targetVel = new THREE.Vector3();
   if (fwd || right || vert) {
    targetVel.addScaledVector(fwdVec, fwd).addScaledVector(rightVec, right).addScaledVector(upVec, vert);
    if (targetVel.lengthSq() > 0) targetVel.normalize().multiplyScalar(thrust);
   }
   flycam.vel.lerp(targetVel, 1 - Math.exp(-Math.max(dtReal, 0.004) * 5.2));
   camera.position.addScaledVector(flycam.vel, dtReal);
   controls.target.copy(camera.position).addScaledVector(fwdVec, 18);
   camera.lookAt(controls.target);

   const spdEl = camBar.querySelector('#sb-fly-speed');
   const nearEl = camBar.querySelector('#sb-fly-nearest');
   if (spdEl) {
    const spdAu = flycam.vel.length() / 31.4;
    spdEl.textContent = warp && spdAu > 0.4 ? `⌖ 曲率 ${spdAu.toFixed(2)} AU/s` : `${spdAu.toFixed(2)} AU/s`;
   }
   if (nearEl && sim.entities.length) {
    let near = null, bestD = Infinity;
    for (const e of sim.entities) {
     if (!e.alive) continue;
     const d = camera.position.distanceTo(e.pos) - e.radius;
     if (d < bestD) { bestD = d; near = e; }
    }
    if (near) nearEl.textContent = `最近：${near.name} (${Math.max(0.01, bestD / 31.4).toFixed(2)} AU)`;
   }
   return;
  }

  // Smooth one-shot camera framing transition
  if (camAnim) {
   const u = Math.min(1, (performance.now() - camAnim.start) / camAnim.dur);
   const ease = 1 - Math.pow(1 - u, 3);
   if (camAnim.followTarget && camAnim.followTarget.alive) {
    const shift = camAnim.followTarget.pos.clone().sub(camAnim.toTarget);
    camAnim.toPos.add(shift);
    camAnim.toTarget.copy(camAnim.followTarget.pos);
    followLastPos.copy(camAnim.followTarget.pos);
   }
   camera.position.lerpVectors(camAnim.fromPos, camAnim.toPos, ease);
   controls.target.lerpVectors(camAnim.fromTarget, camAnim.toTarget, ease);
   if (u >= 1) camAnim = null;
  } else if (followEntity) {
   if (followEntity.alive) {
    vA.copy(followEntity.pos).sub(followLastPos);
    camera.position.add(vA);
    controls.target.add(vA);
    followLastPos.copy(followEntity.pos);
   } else {
    followEntity = null;
    updateCamBarUI();
    updateInspectorUI();
   }
  }

  // WASD + QE free 3D flight!
  if (keysHeld.size > 0 && dtReal > 0) {
   let fwd = 0, right = 0, vert = 0;
   if (keysHeld.has('KeyW')) fwd += 1;
   if (keysHeld.has('KeyS')) fwd -= 1;
   if (keysHeld.has('KeyD')) right += 1;
   if (keysHeld.has('KeyA')) right -= 1;
   if (keysHeld.has('KeyE')) vert += 1;
   if (keysHeld.has('KeyQ')) vert -= 1;

   if (fwd || right || vert) {
    camAnim = null;
    if (followEntity) {
     followEntity = null;
     updateCamBarUI();
     updateInspectorUI();
    }
    const camDist = camera.position.distanceTo(controls.target);
    const boost = keysHeld.has('ShiftLeft') || keysHeld.has('ShiftRight') ? 2.6 : 1.0;
    const speed = Math.max(45, Math.min(2800, camDist * 0.85)) * boost * dtReal;

    camera.getWorldDirection(vA);
    vA.y = 0;
    if (vA.lengthSq() < 1e-4) vA.set(0, 0, -1);
    else vA.normalize();
    vB.crossVectors(vA, vUp).normalize();
    vC.set(0, 0, 0)
     .addScaledVector(vA, fwd * speed)
     .addScaledVector(vB, right * speed)
     .addScaledVector(vUp, vert * speed);
    camera.position.add(vC);
    controls.target.add(vC);
   }
  }
 }

 controls.addEventListener('start', () => {
  if (active) camAnim = null;
 });

 // ==========================================================================
 // 13. INTERACTIVE PICKING, GRAB & FLING, AND SLINGSHOT SPAWNING
 // ==========================================================================
 const drag = {
  hovered: null,
  target: null,
  pointerId: null,
  downX: 0,
  downY: 0,
  lastPos: new THREE.Vector3(),
  throwVel: new THREE.Vector3(),
  lastMoveMs: 0,
  moved: false
 };

 const spawnDrag = {
  active: false,
  pointerId: null,
  anchorPos: new THREE.Vector3(),
  launchVel: new THREE.Vector3(),
  hoverPos: new THREE.Vector3(),
  hoverValid: false,
  pulled: false,
  downX: 0,
  downY: 0,
  clientX: 0,
  clientY: 0
 };

 // Floating Live Aim / Launch Speed HUD Tooltip right next to cursor!
 const aimHud = document.createElement('div');
 aimHud.id = 'sb-aim-hud';
 aimHud.hidden = true;
 aimHud.innerHTML = '<strong id="sb-aim-spd">0 km/s</strong><span id="sb-aim-sub"></span>';
 document.body.append(aimHud);

 function updateAimHud(show, clientX, clientY, pos, vel, subjectKind, previewRes = null) {
  if (!show || !active || !sim) {
   aimHud.hidden = true;
   return;
  }
  const attr = dominantAttractorNear(pos, drag.target || null, subjectKind);
  const spd = vel.length();
  const kmS = (spd * 6.5).toFixed(0);
  let verdict = spd < 0.08 ? '静止放置' : '自由飞行';
  let ratioLine = '';
  let toneCls = 'cruise';

  if (attr) {
   const G = Math.abs(gUnit()) * pairGravityMult(subjectKind, attr.kind);
   const r = Math.max(pos.distanceTo(attr.pos), attr.radius * 1.85 + 2.2);
   const vCirc = Math.sqrt((G * attr.mass) / r);
   const vEsc = vCirc * Math.SQRT2;
   const vRel = vel.clone().sub(attr.vel).length();
   const cRat = vCirc > 0.01 ? vRel / vCirc : 0;
   const eRat = vEsc > 0.01 ? vRel / vEsc : 0;
   if (previewRes?.dangerHit) { verdict = '坠落撞击'; toneCls = 'danger'; }
   else if (previewRes?.isSlingshot) { verdict = '引力弹弓!'; toneCls = 'gold'; }
   else if (spd < 0.08) { verdict = '静止放置'; toneCls = 'still'; }
   else if (eRat >= 1.0) { verdict = '逃逸抛射'; toneCls = 'gold'; }
   else if (Math.abs(cRat - 1) <= 0.16) { verdict = `环绕 ${attr.name} 圆轨`; toneCls = 'cruise'; }
   else { verdict = `环绕 ${attr.name} 椭圆`; toneCls = 'cruise'; }
   ratioLine = `${cRat.toFixed(2)}×圆轨 · ${eRat.toFixed(2)}×逃逸 · ${verdict}`;
  } else {
   ratioLine = verdict;
  }

  aimHud.hidden = false;
  aimHud.dataset.tone = toneCls;
  aimHud.querySelector('#sb-aim-spd').textContent = spd < 0.08 ? '0 km/s · 静止' : `${kmS} km/s`;
  aimHud.querySelector('#sb-aim-sub').textContent = ratioLine;
  const x = Math.min(innerWidth - 235, Math.max(12, clientX + 18));
  const y = Math.min(innerHeight - 130, Math.max(18, clientY - 46));
  aimHud.style.left = `${x.toFixed(0)}px`;
  aimHud.style.top = `${y.toFixed(0)}px`;
 }

 function pickSandboxEntity(clientX, clientY) {
  if (!active || !sim) return null;
  const rect = renderer.domElement.getBoundingClientRect();
  pointerNDC.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
  raycaster.setFromCamera(pointerNDC, camera);
  const ray = raycaster.ray;

  let best = null;
  let bestScore = Infinity;
  // Every alive body is pickable — including Alkaid, stars, BHs, pulsars, planets & probes!
  for (const e of sim.entities) {
   if (!e.alive) continue;
   const distAlong = ray.direction.dot(vA.copy(e.pos).sub(ray.origin));
   if (distAlong < 0) continue;
   const closestPt = vB.copy(ray.origin).addScaledVector(ray.direction, distAlong);
   const perp = closestPt.distanceTo(e.pos);
   const pickR = e.kind === 'bh'
    ? Math.max(e.radius * 3.8, 7.5)
    : e.kind === 'star'
     ? Math.max(e.radius * 1.55, 6.8)
     : Math.max(e.radius * 2.15, 4.6);
   if (perp < pickR) {
    const score = perp / pickR + distAlong * 0.0004;
    if (score < bestScore) {
     bestScore = score;
     best = e;
    }
   }
  }
  return best;
 }

 function rayToPlane(clientX, clientY, planeY, outVec) {
  const rect = renderer.domElement.getBoundingClientRect();
  pointerNDC.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
  raycaster.setFromCamera(pointerNDC, camera);
  dragPlane.set(vUp, -planeY);
  if (!raycaster.ray.intersectPlane(dragPlane, outVec)) return false;
  const len = Math.hypot(outVec.x, outVec.z);
  if (len > ARENA_LIMIT) {
   outVec.x *= ARENA_LIMIT / len;
   outVec.z *= ARENA_LIMIT / len;
  }
  outVec.y = planeY;
  return true;
 }

 function updateAimArrow(origin, vel) {
  const spd = vel.length();
  if (spd < 0.35) {
   aimArrow.visible = false;
   return;
  }
  aimArrow.visible = true;
  const len = Math.min(44, Math.max(5, spd * 1.45));
  const dir = vA.copy(vel).divideScalar(spd);
  const side = vB.crossVectors(dir, vUp);
  if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
  else side.normalize();
  const tx = origin.x + dir.x * len, ty = origin.y + dir.y * len, tz = origin.z + dir.z * len;
  const arr = aimArrow.geometry.attributes.position;
  arr.setXYZ(0, origin.x, origin.y, origin.z);
  arr.setXYZ(1, tx, ty, tz);
  arr.setXYZ(2, tx, ty, tz);
  arr.setXYZ(3, tx - dir.x * 2.4 + side.x * 1.25, ty - dir.y * 2.4, tz - dir.z * 2.4 + side.z * 1.25);
  arr.setXYZ(4, tx, ty, tz);
  arr.setXYZ(5, tx - dir.x * 2.4 - side.x * 1.25, ty - dir.y * 2.4, tz - dir.z * 2.4 - side.z * 1.25);
  arr.needsUpdate = true;
 }

 function updateTrajectoryPreview(startPos, startVel, excludeEntity = null, bodyRadius = 2.0, subjectKind = 'planet') {
  if (!sim) { previewLine.visible = false; previewMarker.visible = false; return { dangerHit: false, isSlingshot: false, peakSpd: 0 }; }
  previewLine.visible = true;
  const G = gUnit();
  const pPos = startPos.clone();
  const pVel = startVel.clone();
  const initSpd = Math.max(startVel.length(), 1.0);
  let peakSpd = initSpd;
  let dangerHit = false;
  const markerPos = new THREE.Vector3();
  let hasMarker = false;

  const posArr = previewLine.geometry.attributes.position;
  const colArr = previewLine.geometry.attributes.color;
  const activeSteps = innerWidth <= 760 ? PREVIEW_STEPS : TRAJ_PREVIEW_STEPS;
  const stepH = activeSteps > 80 ? 0.082 : 0.095;

  for (let i = 0; i < activeSteps; i++) {
   posArr.setXYZ(i, pPos.x, pPos.y, pPos.z);
   let ax = 0, ay = 0, az = 0;
   for (const o of sim.entities) {
    if (!o.alive || o === excludeEntity) continue;
    const dx = o.pos.x - pPos.x, dy = o.pos.y - pPos.y, dz = o.pos.z - pPos.z;
    const r2 = dx * dx + dy * dy + dz * dz;
    const dangerR = o.kind === 'bh' ? o.radius * 3.8 : (o.radius + bodyRadius) * 0.98;
    if (!dangerHit && r2 < dangerR * dangerR) {
     dangerHit = true;
     markerPos.copy(pPos);
     hasMarker = true;
    }
    const soft = !isLightKind(o.kind) ? (o.radius + bodyRadius) * 0.28 + 0.95 : (o.radius + bodyRadius) * 0.20 + 0.35;
    const pairG = G * pairGravityMult(subjectKind, o.kind);
    const inv = (pairG * o.mass) / Math.pow(r2 + soft * soft, 1.5);
    ax += dx * inv; ay += dy * inv; az += dz * inv;
   }
   pVel.x += ax * stepH; pVel.y += ay * stepH; pVel.z += az * stepH;
   pPos.x += pVel.x * stepH; pPos.y += pVel.y * stepH; pPos.z += pVel.z * stepH;
   const spd = pVel.length();
   if (spd > peakSpd) {
    peakSpd = spd;
    if (!dangerHit) { markerPos.copy(pPos); hasMarker = true; }
   }
  }

  // Color-code trajectory: coral-red = impact/TDE, gold = high-Δv slingshot, cyan = cruise
  const isSlingshot = !dangerHit && peakSpd >= initSpd * 1.45;
  const cr = dangerHit ? 1.0 : isSlingshot ? 1.0 : 0.45;
  const cg = dangerHit ? 0.36 : isSlingshot ? 0.80 : 0.90;
  const cb = dangerHit ? 0.24 : isSlingshot ? 0.30 : 1.0;
  for (let i = 0; i < activeSteps; i++) {
   const fade = 1 - (i / Math.max(1, activeSteps - 1)) * 0.85;
   colArr.setXYZ(i, cr * fade, cg * fade, cb * fade);
  }
  previewLine.geometry.setDrawRange(0, activeSteps);
  posArr.needsUpdate = true;
  colArr.needsUpdate = true;

  if (hasMarker && (dangerHit || isSlingshot)) {
   previewMarker.visible = true;
   previewMarker.position.copy(markerPos);
   previewMarker.scale.setScalar((dangerHit ? 3.2 : 2.5) * (0.92 + 0.14 * Math.sin(simAge * 8)));
   previewMarker.material.color.setHex(dangerHit ? 0xff5a42 : 0xffd066);
  } else {
   previewMarker.visible = false;
  }
  return { dangerHit, isSlingshot, peakSpd };
 }

 function computePlannedSpawnVelocity(pos, def) {
  if (spawnDrag.active && spawnDrag.pulled) return spawnDrag.launchVel.clone();
  if (config.spawnMode === 'stationary') return new THREE.Vector3(0, 0, 0);
  const attr = dominantAttractorNear(pos, null, def.kind);
  return circularVelocityAround(pos, attr, def.kind, config.spawnRetrograde);
 }

 // ==========================================================================
 // 13B. PAIRWISE ORBITAL DIRECTOR (A <-> B: COLLIDE, ESCAPE, MUTUAL ORBIT, SLINGSHOT)
 // ==========================================================================
 function getPairTargetEntity(source = selectedEntity) {
  if (!sim || !source || !source.alive) return null;
  let target = pairState.targetId
   ? sim.entities.find(e => e.id === pairState.targetId && e.alive && e !== source)
   : null;
  if (!target) {
   // Default to dominant attractor, or nearest alive neighbor
   target = dominantAttractorNear(source.pos, source, source.kind);
   if (!target || target === source) {
    let bestD = Infinity;
    for (const e of sim.entities) {
     if (!e.alive || e === source) continue;
     const d = e.pos.distanceTo(source.pos);
     if (d < bestD) { bestD = d; target = e; }
    }
   }
   pairState.targetId = target ? target.id : null;
  }
  return target;
 }

 function predictPairInterceptMiss(a, b, vA0, tHit) {
  // Fast 20-step 2-body + external-star ballistic roll-forward to measure miss vector at tHit!
  const steps = 20;
  const h = tHit / steps;
  const G = gUnit();
  const pA = a.pos.clone(), velA = vA0.clone();
  const pB = b.pos.clone(), velB = b.vel.clone();
  const heavies = sim.entities.filter(e => e.alive && e !== a && e !== b && !isLightKind(e.kind));
  const pairG = G * pairGravityMult(a.kind, b.kind);
  const softAB = (!isLightKind(a.kind) || !isLightKind(b.kind))
   ? (a.radius + b.radius) * 0.28 + 0.95
   : (a.radius + b.radius) * 0.20 + 0.35;

  for (let i = 0; i < steps; i++) {
   let axA = 0, ayA = 0, azA = 0;
   let axB = 0, ayB = 0, azB = 0;
   const dx = pB.x - pA.x, dy = pB.y - pA.y, dz = pB.z - pA.z;
   const r2 = dx * dx + dy * dy + dz * dz;
   const invAB = pairG / Math.pow(r2 + softAB * softAB, 1.5);
   axA += dx * invAB * b.mass; ayA += dy * invAB * b.mass; azA += dz * invAB * b.mass;
   if (!b.pinned) {
    axB -= dx * invAB * a.mass; ayB -= dy * invAB * a.mass; azB -= dz * invAB * a.mass;
   }
   for (const o of heavies) {
    const oxA = o.pos.x - pA.x, oyA = o.pos.y - pA.y, ozA = o.pos.z - pA.z;
    const or2A = oxA * oxA + oyA * oyA + ozA * ozA;
    const invOA = (G * pairGravityMult(a.kind, o.kind) * o.mass) / Math.pow(or2A + 9, 1.5);
    axA += oxA * invOA; ayA += oyA * invOA; azA += ozA * invOA;
    if (!b.pinned) {
     const oxB = o.pos.x - pB.x, oyB = o.pos.y - pB.y, ozB = o.pos.z - pB.z;
     const or2B = oxB * oxB + oyB * oyB + ozB * ozB;
     const invOB = (G * pairGravityMult(b.kind, o.kind) * o.mass) / Math.pow(or2B + 9, 1.5);
     axB += oxB * invOB; ayB += oyB * invOB; azB += ozB * invOB;
    }
   }
   velA.x += axA * h; velA.y += ayA * h; velA.z += azA * h;
   pA.x += velA.x * h; pA.y += velA.y * h; pA.z += velA.z * h;
   if (!b.pinned) {
    velB.x += axB * h; velB.y += ayB * h; velB.z += azB * h;
    pB.x += velB.x * h; pB.y += velB.y * h; pB.z += velB.z * h;
   }
  }
  return { pA, pB, velA, velB };
 }

 function computePairPlan(a, b, mode = pairState.mode, opts = {}) {
  if (!sim || !a || !b || !a.alive || !b.alive || a === b) return null;
  const G_eff = Math.abs(gUnit()) * pairGravityMult(a.kind, b.kind);
  const totalM = Math.max(a.mass + b.mass, 1e-4);
  const mu = Math.max(G_eff * totalM, 1e-4);
  const relAB = a.pos.clone().sub(b.pos);
  const dist = Math.max(relAB.length(), 0.5);

  if (mode === 'collide') {
   const oblique = opts.oblique ?? pairState.collideOblique;
   const speedMult = THREE.MathUtils.clamp(Number(opts.speedMult ?? pairState.collideSpeedMult) || 1.0, 0.2, 20);
   const baseSpd = oblique
    ? THREE.MathUtils.clamp(dist * 0.34 + 8.5, 10.5, 22) * speedMult
    : THREE.MathUtils.clamp(dist * 0.48 + 14.0, 16.0, 48) * speedMult;
   const tHit = THREE.MathUtils.clamp(dist / Math.max(baseSpd, 4), 0.28, 4.2);

   // Initial linear intercept estimate
   const bFuture = b.pos.clone().addScaledVector(b.vel, tHit);
   const toB = bFuture.clone().sub(a.pos);
   if (toB.lengthSq() < 1e-4) toB.set(1, 0, 0);
   const dir = toB.clone().normalize();
   const perp = new THREE.Vector3(-dir.z, 0, dir.x);
   if (perp.lengthSq() < 1e-4) perp.set(1, 0, 0);
   else perp.normalize();
   const offsetAmt = oblique ? (a.radius + b.radius) * 0.68 : 0;
   const desiredOffset = perp.clone().multiplyScalar(offsetAmt);

   let vLaunch = bFuture.clone().add(desiredOffset).sub(a.pos).divideScalar(tHit);
   // 2 ballistic shooting refinements cancelling Alkaid/mutual gravity deflection!
   for (let iter = 0; iter < 2; iter++) {
    const simRes = predictPairInterceptMiss(a, b, vLaunch, tHit);
    const goal = simRes.pB.clone().add(desiredOffset);
    const miss = goal.sub(simRes.pA);
    vLaunch.addScaledVector(miss, 0.88 / tHit);
   }
   return {
    mode: 'collide',
    oblique,
    tHit,
    posA: a.pos.clone(),
    velA: vLaunch,
    posB: b.pos.clone(),
    velB: b.vel.clone(),
    color: oblique ? [1.0, 0.72, 0.28] : [1.0, 0.36, 0.24],
    previewStepH: Math.max(0.035, Math.min(0.11, (tHit * 1.15) / PREVIEW_STEPS))
   };
  }

  if (mode === 'escape') {
   const mult = THREE.MathUtils.clamp(Number(opts.mult ?? pairState.escapeMult) || 1.35, 0.5, 50);
   const uRad = relAB.lengthSq() > 1e-4 ? relAB.clone().normalize() : new THREE.Vector3(1, 0, 0);
   const uTan = new THREE.Vector3(-uRad.z, 0, uRad.x);
   if (uTan.lengthSq() < 1e-4) uTan.set(0, 0, 1);
   else uTan.normalize();
   // Consider both B's gravity and dominant attractor if heavier so escape is unmistakable
   const vEscPair = Math.sqrt((2 * mu) / Math.max(dist, a.radius + b.radius + 1));
   const vMag = Math.max(vEscPair * mult, 7.5 * mult);
   const dir = uRad.clone().multiplyScalar(0.80).addScaledVector(uTan, 0.60).normalize();
   const velA = b.vel.clone().addScaledVector(dir, vMag);
   return {
    mode: 'escape',
    mult,
    vEsc: vEscPair,
    posA: a.pos.clone(),
    velA,
    posB: b.pos.clone(),
    velB: b.vel.clone(),
    color: [0.46, 0.96, 0.86],
    previewStepH: 0.085
   };
  }

  if (mode === 'orbit') {
   const ecc = THREE.MathUtils.clamp(Number(opts.eccentricity ?? pairState.orbitEcc) || 0, 0, 0.94);
   const retro = !!(opts.retrograde ?? pairState.orbitRetrograde);
   const customR = opts.radius !== undefined ? opts.radius : pairState.orbitRadius;

   // Compute safe minimum periapsis separation so mutual orbit won't instantly collide or TDE!
   let minSafeR = Math.max((a.radius + b.radius) * 3.1, 10.5);
   if (a.kind === 'bh' || b.kind === 'bh') {
    const bh = a.kind === 'bh' ? a : b;
    const other = bh === a ? b : a;
    const roche = other.kind === 'star'
     ? stellarRocheRadius(other.radius, bh)
     : rocheRadiusFor(other.radius, bh.mass, bh.radius);
    minSafeR = Math.max(roche * 1.42, (a.radius + b.radius) * 4.2, 20);
   }

   let targetR;
   if (Number.isFinite(customR) && customR > 0) {
    targetR = Math.max(customR, (a.radius + b.radius) * 1.35);
   } else {
    // Auto-adjusted radius ("半径，系统自己调"): keep two light planets cozy inside their mutual Hill sphere!
    if (isLightKind(a.kind) && isLightKind(b.kind)) {
     const hillCap = Math.max(minSafeR * 1.55, 22 + Math.cbrt((a.mass + b.mass) * config.planetGravityBoost) * 14);
     targetR = THREE.MathUtils.clamp(dist, minSafeR * 1.15, hillCap);
    } else {
     targetR = Math.max(dist, minSafeR * 1.18);
    }
   }

   const uRad = relAB.lengthSq() > 1e-4 ? relAB.clone().normalize() : new THREE.Vector3(1, 0, 0);
   const uTan = new THREE.Vector3(-uRad.z, 0, uRad.x);
   if (uTan.lengthSq() < 1e-4) uTan.set(0, 0, 1);
   else uTan.normalize();
   if (retro) uTan.negate();

   // Place at periapsis r_p = targetR -> exact vis-viva v_rel = sqrt(mu * (1 + e) / r_p)
   // Guarantees zero collision for ANY eccentricity e in [0, 0.94]!
   const vRelMag = Math.sqrt((mu * (1 + ecc)) / Math.max(targetR, 1));
   const heavyAnchored = b.pinned || (b.mass > a.mass * 30);

   let posA, posB, velA, velB;
   if (heavyAnchored) {
    posB = b.pos.clone();
    velB = b.vel.clone();
    posA = posB.clone().addScaledVector(uRad, targetR);
    velA = velB.clone().addScaledVector(uTan, vRelMag);
   } else {
    const cmPos = a.pos.clone().multiplyScalar(a.mass).addScaledVector(b.pos, b.mass).divideScalar(totalM);
    const cmVel = a.vel.clone().multiplyScalar(a.mass).addScaledVector(b.vel, b.mass).divideScalar(totalM);
    const fracA = b.mass / totalM;
    const fracB = a.mass / totalM;
    posA = cmPos.clone().addScaledVector(uRad, targetR * fracA);
    posB = cmPos.clone().addScaledVector(uRad, -targetR * fracB);
    velA = cmVel.clone().addScaledVector(uTan, vRelMag * fracA);
    velB = cmVel.clone().addScaledVector(uTan, -vRelMag * fracB);
   }
   const semiMajor = targetR / Math.max(1 - ecc, 0.06);
   const periodEst = 2 * Math.PI * Math.sqrt((semiMajor * semiMajor * semiMajor) / mu);
   return {
    mode: 'orbit',
    ecc,
    retro,
    targetR,
    semiMajor,
    heavyAnchored,
    posA,
    velA,
    posB,
    velB,
    color: ecc < 0.12 ? [0.46, 0.86, 1.0] : [0.98, 0.82, 0.44],
    previewStepH: THREE.MathUtils.clamp((periodEst * 1.08) / PREVIEW_STEPS, 0.04, 0.24)
   };
  }

  if (mode === 'slingshot') {
   const safety = THREE.MathUtils.clamp(Number(opts.safety ?? pairState.slingshotSafety) || 1.35, 0.85, 4.5);
   // Determine safe close-approach periapsis radius around target B
   let rSafeBase;
   if (b.kind === 'bh') {
    rSafeBase = a.kind === 'probe'
     ? Math.max(b.radius * 3.5, 7.5)
     : rocheRadiusFor(a.radius, b.mass, b.radius) * 1.12;
   } else if (b.kind === 'neutron' || b.kind === 'white-dwarf') {
    rSafeBase = Math.max(b.radius * 5.0 + a.radius, 8.8);
   } else if (b.kind === 'star') {
    rSafeBase = (b.radius + a.radius) * 1.48;
   } else {
    rSafeBase = (b.radius + a.radius) * 1.65;
   }
   const rPeri = rSafeBase * safety;

   // Trailing side of B's motion steals orbital momentum for real +Δv slingshot acceleration!
   const bSpd = b.vel.length();
   const uMove = bSpd > 0.35
    ? b.vel.clone().divideScalar(bSpd)
    : new THREE.Vector3(-b.pos.z, 0, b.pos.x).normalize();
   if (uMove.lengthSq() < 1e-4) uMove.set(0, 0, 1);
   const uSide = new THREE.Vector3(-uMove.z, 0, uMove.x).normalize();

   let posA = a.pos.clone();
   let relToB = b.pos.clone().sub(posA);
   let D = relToB.length();
   let repositioned = false;
   // Auto-stage clean incoming approach leg if A is currently too close (inside danger zone) or way too far
   if (D < rPeri * 2.05 || D > Math.max(240, rPeri * 16)) {
    const stageDist = Math.max(rPeri * 3.2, 28);
    posA = b.pos.clone()
     .addScaledVector(uSide, -stageDist * 0.82)
     .addScaledVector(uMove, -stageDist * 0.56);
    relToB = b.pos.clone().sub(posA);
    D = relToB.length();
    repositioned = true;
   }

   const uToB = relToB.clone().divideScalar(Math.max(D, 1));
   // Choose lateral normal perpendicular to uToB pointing toward B's trailing side (-uMove)
   let uLat = new THREE.Vector3(-uToB.z, 0, uToB.x);
   if (uLat.lengthSq() < 1e-4) uLat.set(1, 0, 0);
   else uLat.normalize();
   if (uLat.dot(uMove) > 0) uLat.negate();

   // Exact hyperbolic periapsis angular momentum: L = r_p * sqrt(v_inf^2 + 2*mu/r_p)
   const vPeriScale = Math.sqrt(mu / Math.max(rPeri, 1));
   const vInf = THREE.MathUtils.clamp(vPeriScale * 0.62, 7.2, 34);
   const vAtD = Math.sqrt(vInf * vInf + (2 * mu) / Math.max(D, 1));
   const L = rPeri * Math.sqrt(vInf * vInf + (2 * mu) / Math.max(rPeri, 1));
   const sinAlpha = THREE.MathUtils.clamp(L / Math.max(D * vAtD, 1e-4), 0.08, 0.93);
   const cosAlpha = Math.sqrt(Math.max(0, 1 - sinAlpha * sinAlpha));

   const dirRel = uToB.clone().multiplyScalar(cosAlpha).addScaledVector(uLat, sinAlpha).normalize();
   const velA = b.vel.clone().addScaledVector(dirRel, vAtD);
   const vPeakEst = Math.sqrt(vInf * vInf + (2 * mu) / Math.max(rPeri, 1));
   return {
    mode: 'slingshot',
    safety,
    rPeri,
    repositioned,
    vPeakEst,
    posA,
    velA,
    posB: b.pos.clone(),
    velB: b.vel.clone(),
    color: [1.0, 0.84, 0.34],
    previewStepH: THREE.MathUtils.clamp((D / Math.max(vAtD, 6) * 2.15) / PREVIEW_STEPS, 0.035, 0.14)
   };
  }
  return null;
 }

 function updatePairPreviewGuide() {
  const showPair = active && sim && selectedEntity && selectedEntity.alive &&
   !spawnDrag.active && !drag.target && config.tool !== 'spawn';
  if (!showPair) {
   pairTargetRing.visible = false;
   pairLinkLine.visible = false;
   pairPreviewLine.visible = false;
   return;
  }
  const b = getPairTargetEntity(selectedEntity);
  if (!b || !b.alive || b === selectedEntity) {
   pairTargetRing.visible = false;
   pairLinkLine.visible = false;
   pairPreviewLine.visible = false;
   return;
  }

  // Warm amber reticle around target B
  pairTargetRing.visible = true;
  pairTargetRing.position.copy(b.pos);
  const tr = b.kind === 'bh' ? b.radius * 4.0 : Math.max(visualRadiusFor(b.radius) * 1.72, 2.5);
  pairTargetRing.scale.setScalar(tr);
  pairTargetRing.rotation.y = -simAge * 0.85;

  // Lightweight A <-> B tether link
  pairLinkLine.visible = true;
  const lArr = pairLinkLine.geometry.attributes.position;
  lArr.setXYZ(0, selectedEntity.pos.x, selectedEntity.pos.y, selectedEntity.pos.z);
  lArr.setXYZ(1, b.pos.x, b.pos.y, b.pos.z);
  lArr.needsUpdate = true;

  // Live 72-step 2-body + gravity preview curve for the currently selected maneuver mode!
  const plan = computePairPlan(selectedEntity, b, pairState.mode);
  if (!plan) {
   pairPreviewLine.visible = false;
   return;
  }
  pairPreviewLine.visible = true;
  const posArr = pairPreviewLine.geometry.attributes.position;
  const colArr = pairPreviewLine.geometry.attributes.color;
  const G = gUnit();
  const pA = plan.posA.clone(), vA0 = plan.velA.clone();
  const pB = plan.posB.clone(), vB0 = plan.velB.clone();
  const h = plan.previewStepH || 0.08;
  const pairG = G * pairGravityMult(selectedEntity.kind, b.kind);
  const softAB = (!isLightKind(selectedEntity.kind) || !isLightKind(b.kind))
   ? (selectedEntity.radius + b.radius) * 0.28 + 0.95
   : (selectedEntity.radius + b.radius) * 0.20 + 0.35;
  const heavies = sim.entities.filter(e => e.alive && e !== selectedEntity && e !== b && !isLightKind(e.kind));
  const [cr, cg, cb] = plan.color;

  for (let i = 0; i < PREVIEW_STEPS; i++) {
   posArr.setXYZ(i, pA.x, pA.y, pA.z);
   const fade = 1 - (i / (PREVIEW_STEPS - 1)) * 0.78;
   colArr.setXYZ(i, cr * fade, cg * fade, cb * fade);

   const dx = pB.x - pA.x, dy = pB.y - pA.y, dz = pB.z - pA.z;
   const r2 = dx * dx + dy * dy + dz * dz;
   const invAB = pairG / Math.pow(r2 + softAB * softAB, 1.5);
   let axA = dx * invAB * b.mass, ayA = dy * invAB * b.mass, azA = dz * invAB * b.mass;
   let axB = 0, ayB = 0, azB = 0;
   if (!b.pinned && !plan.heavyAnchored) {
    axB -= dx * invAB * selectedEntity.mass;
    ayB -= dy * invAB * selectedEntity.mass;
    azB -= dz * invAB * selectedEntity.mass;
   }
   for (const o of heavies) {
    const oxA = o.pos.x - pA.x, oyA = o.pos.y - pA.y, ozA = o.pos.z - pA.z;
    const invOA = (G * pairGravityMult(selectedEntity.kind, o.kind) * o.mass) / Math.pow(oxA * oxA + oyA * oyA + ozA * ozA + 9, 1.5);
    axA += oxA * invOA; ayA += oyA * invOA; azA += ozA * invOA;
    if (!b.pinned && !plan.heavyAnchored) {
     const oxB = o.pos.x - pB.x, oyB = o.pos.y - pB.y, ozB = o.pos.z - pB.z;
     const invOB = (G * pairGravityMult(b.kind, o.kind) * o.mass) / Math.pow(oxB * oxB + oyB * oyB + ozB * ozB + 9, 1.5);
     axB += oxB * invOB; ayB += oyB * invOB; azB += ozB * invOB;
    }
   }
   vA0.x += axA * h; vA0.y += ayA * h; vA0.z += azA * h;
   pA.x += vA0.x * h; pA.y += vA0.y * h; pA.z += vA0.z * h;
   if (!b.pinned && !plan.heavyAnchored) {
    vB0.x += axB * h; vB0.y += ayB * h; vB0.z += azB * h;
    pB.x += vB0.x * h; pB.y += vB0.y * h; pB.z += vB0.z * h;
   }
  }
  posArr.needsUpdate = true;
  colArr.needsUpdate = true;
 }

 function resetTrailHistory(e) {
  if (!e) return;
  if (e.isOriginal && e.visual) e.visual.history = [e.pos.clone()];
  else if (e.history) e.history = [e.pos.clone()];
 }

 function resolvePair(idA, idB) {
  if (!active || !sim) return null;
  const a = sim.entities.find(x => x.id === idA && x.alive);
  const b = sim.entities.find(x => x.id === idB && x.alive);
  if (!a || !b || a === b) return null;
  return { a, b };
 }

 function commandPairCollide(idA, idB, opts = {}) {
  const pair = resolvePair(idA, idB);
  if (!pair) return false;
  const { a, b } = pair;
  const plan = computePairPlan(a, b, 'collide', opts);
  if (!plan) return false;
  a.pinned = false;
  a.vel.copy(plan.velA);
  a.baseSpeed = a.vel.length();
  a.peakSpeed = a.baseSpeed;
  a.slingshotAwarded = false;
  a.slingshotTracked = false;
  computeAccelerations(sim.entities, true);
  const kmS = Math.round(a.vel.length() * 6.5);
  const label = plan.oblique ? '斜向擦撞拦截' : '正面定向撞击';
  announceEvent(label, `${a.name} 已以 ${kmS} km/s 锁定拦截 ${b.name}（预计 ${plan.tHit.toFixed(1)}s 命中）`, 'info', 0, a.id);
  updateInspectorUI();
  return true;
 }

 function commandPairEscape(idA, idB, opts = {}) {
  const pair = resolvePair(idA, idB);
  if (!pair) return false;
  const { a, b } = pair;
  const plan = computePairPlan(a, b, 'escape', opts);
  if (!plan) return false;
  a.pinned = false;
  a.vel.copy(plan.velA);
  a.baseSpeed = a.vel.length();
  a.peakSpeed = a.baseSpeed;
  a.slingshotAwarded = false;
  a.slingshotTracked = false;
  computeAccelerations(sim.entities, true);
  const kmS = Math.round(a.vel.length() * 6.5);
  announceEvent('逃逸轨道弹射', `${a.name} 已获 ${plan.mult.toFixed(2)}× 逃逸速度（${kmS} km/s），沿双曲线挣脱 ${b.name}`, 'info', 0, a.id);
  updateInspectorUI();
  return true;
 }

 function commandPairMutualOrbit(idA, idB, opts = {}) {
  const pair = resolvePair(idA, idB);
  if (!pair) return false;
  const { a, b } = pair;
  const plan = computePairPlan(a, b, 'orbit', opts);
  if (!plan) return false;
  a.pinned = false;
  const movedA = a.pos.distanceTo(plan.posA) > 0.2;
  const movedB = b.pos.distanceTo(plan.posB) > 0.2;
  a.pos.copy(plan.posA);
  a.prevPos.copy(plan.posA);
  a.vel.copy(plan.velA);
  a.baseSpeed = a.vel.length();
  a.peakSpeed = a.baseSpeed;
  if (movedA) resetTrailHistory(a);
  if (!plan.heavyAnchored && !b.pinned) {
   b.pos.copy(plan.posB);
   b.prevPos.copy(plan.posB);
   b.vel.copy(plan.velB);
   b.baseSpeed = b.vel.length();
   b.peakSpeed = b.baseSpeed;
   if (movedB) resetTrailHistory(b);
  }
  computeAccelerations(sim.entities, true);
  const dirTxt = plan.retro ? '逆行' : '顺行';
  const modeTxt = plan.heavyAnchored ? `${a.name} 环绕 ${b.name}` : `${a.name} ↔ ${b.name} 共同质心互绕`;
  announceEvent('双体互绕编排完成', `${modeTxt} · 偏心率 e=${plan.ecc.toFixed(2)} · 间距 ${plan.targetR.toFixed(1)}（${dirTxt}）`, 'info', 0, a.id);
  if (!plan.heavyAnchored && (plan.ecc >= 0.25 || (!isLightKind(a.kind) && !isLightKind(b.kind)))) {
   const cm = a.pos.clone().multiplyScalar(a.mass).addScaledVector(b.pos, b.mass).divideScalar(Math.max(a.mass + b.mass, 1e-4));
   spawnShockwave(cm, { maxRadius: Math.max(12, plan.targetR * 0.55), flashSize: 10, dur: 1.8, colorA: [1.0, 0.92, 0.64], colorB: [0.46, 0.86, 1.0] });
   unlockEgg('binary-dance', `${a.name} 与 ${b.name} 跳起偏心率 e=${plan.ecc.toFixed(2)} 的共同质心双星华尔兹！`);
  }
  updateInspectorUI();
  return true;
 }

 function commandPairSlingshot(idA, idB, opts = {}) {
  const pair = resolvePair(idA, idB);
  if (!pair) return false;
  const { a, b } = pair;
  const plan = computePairPlan(a, b, 'slingshot', opts);
  if (!plan) return false;
  bulletTimer = 0;
  a.pinned = false;
  if (plan.repositioned) {
   a.pos.copy(plan.posA);
   a.prevPos.copy(plan.posA);
   resetTrailHistory(a);
  }
  a.vel.copy(plan.velA);
  a.baseSpeed = a.vel.length();
  a.peakSpeed = a.baseSpeed;
  a.slingshotAwarded = false;
  a.slingshotTracked = true;
  a.slingshotTargetId = b.id;
  computeAccelerations(sim.entities, true);
  const shouldFollow = opts.follow ?? pairState.slingshotFollow;
  if (shouldFollow) followBody(a);
  const kmS = Math.round(a.vel.length() * 6.5);
  const peakKmS = Math.round(plan.vPeakEst * 6.5);
  announceEvent('引力弹弓发射', `${a.name} 正切入 ${b.name} 尾流近心点（初速 ${kmS} → 预计近点峰值 ${peakKmS} km/s）`, 'slingshot', 0, a.id);
  updateInspectorUI();
  return true;
 }

 function checkLordOfRingsEgg(host) {
  if (!sim || !host || !host.alive || host.kind !== 'planet') return;
  const hasRing = !!(host.impactRing || (host.isOriginal && host.body?.ring?.visible) || (!host.isOriginal && host.dynVisual?.ring?.visible));
  if (!hasRing) return;
  const reach = Math.max(host.radius * 18, 48);
  let moons = 0;
  for (const e of sim.entities) {
   if (!e.alive || e === host) continue;
   if (e.kind !== 'moon' && e.kind !== 'comet' && !(e.kind === 'planet' && e.mass < host.mass * 0.45)) continue;
   if (e.pos.distanceTo(host.pos) <= reach) moons++;
  }
  if (moons >= 3) {
   unlockEgg('lord-of-rings', `${host.name} 同时加冕立体星环与 ${moons} 颗伴随卫星，晋升宇宙「指环之主」！`);
  }
 }

 function spawnMoonSystem(id, count = 4) {
  if (!active || !sim) return 0;
  const host = sim.entities.find(x => x.id === id && x.alive);
  if (!host) return 0;
  const n = THREE.MathUtils.clamp(Math.round(Number(count) || 4), 1, 8);
  const isStellar = host.kind === 'star' || host.kind === 'bh';
  if (isLightKind(host.kind) && config.planetGravityBoost < 4.0) {
   config.planetGravityBoost = 5.0;
  }
  const spawned = [];
  const baseR = host.kind === 'bh'
   ? Math.max(rocheRadiusFor(1.6, host.mass, host.radius) * 1.35, host.radius * 6)
   : Math.max(host.radius * 2.8, 6.2);
  for (let i = 0; i < n; i++) {
   const r = baseR + i * Math.max(host.radius * 1.45, isStellar ? 11.5 : 4.2);
   const ang = (i / n) * Math.PI * 2 + rand() * 0.55;
   const yOff = (rand() - 0.5) * (isStellar ? 2.4 : 1.0);
   const pos = host.pos.clone().add(new THREE.Vector3(Math.cos(ang) * r, yOff, Math.sin(ang) * r));
   const typeId = isStellar ? (i % 2 === 0 ? 'rocky' : 'gas') : 'moon-ice';
   const vel = circularVelocityAround(pos, host, isStellar ? 'planet' : 'moon', false);
   const m = spawnSingleEntity(typeId, pos, vel, {
    mass: isStellar ? (typeId === 'gas' ? 0.14 : 0.05) : 0.008 + rand() * 0.006,
    radius: isStellar ? (typeId === 'gas' ? 2.4 : 1.55) : 0.68 + rand() * 0.28,
    name: `${host.name}·${isStellar ? '伴行星' : '卫星'} ${i + 1}`,
    silent: true
   });
   if (m) spawned.push(m);
  }
  computeAccelerations(sim.entities, true);
  announceEvent(isStellar ? '伴星系构建完成' : '卫星系构建完成', `已围绕 ${host.name} 生成 ${spawned.length} 颗错落环绕天体`, 'info', 0, host.id);
  checkLordOfRingsEgg(host);
  updateDockUI();
  updateInspectorUI();
  return spawned.length;
 }

 function setPairTarget(id) {
  if (!active || !sim) return false;
  const e = sim.entities.find(x => x.id === id && x.alive);
  if (!e || e === selectedEntity) return false;
  pairState.targetId = e.id;
  pairState.pickingTarget = false;
  renderer.domElement.style.cursor = config.tool === 'grab' ? 'grab' : config.tool === 'spawn' ? 'crosshair' : '';
  updateInspectorUI();
  return true;
 }

 function setPairMode(mode) {
  if (!['collide', 'escape', 'orbit', 'slingshot'].includes(mode)) return false;
  pairState.mode = mode;
  updateInspectorUI();
  return true;
 }

 function updateInteractiveGuides() {
  // Selection reticle
  if (active && selectedEntity && selectedEntity.alive) {
   selectRing.visible = true;
   selectRing.position.copy(selectedEntity.pos);
   const sr = selectedEntity.kind === 'bh' ? selectedEntity.radius * 3.8 : Math.max(visualRadiusFor(selectedEntity.radius) * 1.65, 2.2);
   selectRing.scale.setScalar(sr);
   selectRing.rotation.y = simAge * 0.7;
  } else {
   selectRing.visible = false;
  }

  // Hover / Grab halo
  const focus = drag.target || drag.hovered;
  if (active && focus && focus.alive && config.tool !== 'spawn') {
   hoverRing.visible = true;
   hoverRing.position.copy(focus.pos);
   const r = focus.kind === 'bh' ? focus.radius * 3.6 : Math.max(visualRadiusFor(focus.radius) * 1.8, 2.4);
   hoverRing.scale.setScalar(r * (drag.target ? 1.12 : 1.0));
   hoverRing.material.color.setHex(pairState.pickingTarget ? 0xffc66e : drag.target ? 0xffd59c : 0xd6ecff);
  } else {
   hoverRing.visible = false;
  }

  // Spawn ghost ring & elevation stem
  if (active && config.tool === 'spawn' && (spawnDrag.active || spawnDrag.hoverValid)) {
   const p = spawnDrag.active ? spawnDrag.anchorPos : spawnDrag.hoverPos;
   const def = SPAWN_CATALOG.find(c => c.id === config.spawnType) || SPAWN_CATALOG[0];
   spawnGhostRing.visible = true;
   spawnGhostRing.position.copy(p);
   spawnGhostRing.scale.setScalar(Math.max(def.radius * 1.35, 2.0));
   spawnGhostRing.material.color.set(def.color);
   if (Math.abs(p.y) > 0.25) {
    spawnStem.visible = true;
    const sArr = spawnStem.geometry.attributes.position;
    sArr.setXYZ(0, p.x, 0, p.z);
    sArr.setXYZ(1, p.x, p.y, p.z);
    sArr.needsUpdate = true;
   } else {
    spawnStem.visible = false;
   }
  } else {
   spawnGhostRing.visible = false;
   spawnStem.visible = false;
  }

  // Trajectory preview, aim arrow & Live Cursor Velocity HUD!
  if (active && spawnDrag.active) {
   const def = SPAWN_CATALOG.find(c => c.id === config.spawnType) || SPAWN_CATALOG[0];
   const vel = computePlannedSpawnVelocity(spawnDrag.anchorPos, def);
   updateAimArrow(spawnDrag.anchorPos, vel);
   const res = updateTrajectoryPreview(spawnDrag.anchorPos, vel, null, def.radius, def.kind);
   updateAimHud(true, spawnDrag.clientX, spawnDrag.clientY, spawnDrag.anchorPos, vel, def.kind, res);
  } else if (active && config.tool === 'spawn' && spawnDrag.hoverValid) {
   const def = SPAWN_CATALOG.find(c => c.id === config.spawnType) || SPAWN_CATALOG[0];
   const vel = computePlannedSpawnVelocity(spawnDrag.hoverPos, def);
   updateAimArrow(spawnDrag.hoverPos, vel);
   const res = updateTrajectoryPreview(spawnDrag.hoverPos, vel, null, def.radius, def.kind);
   updateAimHud(true, spawnDrag.clientX, spawnDrag.clientY, spawnDrag.hoverPos, vel, def.kind, res);
  } else if (active && drag.target && drag.target.alive) {
   updateAimArrow(drag.target.pos, drag.throwVel);
   const res = updateTrajectoryPreview(drag.target.pos, drag.throwVel, drag.target, drag.target.radius, drag.target.kind);
   updateAimHud(true, spawnDrag.clientX, spawnDrag.clientY, drag.target.pos, drag.throwVel, drag.target.kind, res);
  } else {
   aimArrow.visible = false;
   previewLine.visible = false;
   aimHud.hidden = true;
  }

  updatePairPreviewGuide();
 }

 function endDrag(applyThrow = true) {
  if (!drag.target) return;
  const entity = drag.target;
  if (applyThrow && entity.alive) {
   if (drag.moved && performance.now() - drag.lastMoveMs < 150) {
    const maxV = entity.kind === 'bh' ? 22 : entity.kind === 'star' ? 28 : 42;
    if (drag.throwVel.length() > maxV) drag.throwVel.setLength(maxV);
    entity.vel.copy(drag.throwVel);
    entity.baseSpeed = entity.vel.length();
    entity.peakSpeed = entity.baseSpeed;
    entity.slingshotAwarded = false;
   } else if (entity.kind === 'bh' || entity.kind === 'star') {
    entity.vel.multiplyScalar(0.25);
   }
  }
  drag.target = null;
  drag.pointerId = null;
  controls.enabled = !flycam.active;
  renderer.domElement.style.cursor = config.tool === 'grab' ? 'grab' : config.tool === 'spawn' ? 'crosshair' : '';
 }

 let lastClickInfo = { id: null, time: 0 };

 function onPointerDown(e) {
  if (!active || !sim || e.button !== 0) return;
  if (flycam.active && config.tool === 'orbit') {
   flycam.dragging = true;
   flycam.lastX = e.clientX;
   flycam.lastY = e.clientY;
   try { renderer.domElement.setPointerCapture(e.pointerId); } catch {}
   return;
  }
  if (weaponControls.pointerDown(e)) { controls.enabled = false; return; }

  // PAIRWISE TARGET PICKING: click any other body on canvas to designate Target B!
  if (pairState.pickingTarget && selectedEntity?.alive) {
   const picked = pickSandboxEntity(e.clientX, e.clientY);
   e.stopImmediatePropagation();
   if (picked && picked !== selectedEntity) {
    setPairTarget(picked.id);
    showBanner('已锁定目标天体 B', `双体关系：${selectedEntity.name} ↔ ${picked.name}`, 'info');
   } else {
    pairState.pickingTarget = false;
    renderer.domElement.style.cursor = config.tool === 'grab' ? 'grab' : config.tool === 'spawn' ? 'crosshair' : '';
    updateInspectorUI();
   }
   return;
  }

  // SPAWN MODE: Left click or pull-back slingshot creates new body!
  if (config.tool === 'spawn' && !e.shiftKey) {
   if (!rayToPlane(e.clientX, e.clientY, config.spawnY, planeHit)) return;
   e.stopImmediatePropagation();
   spawnDrag.active = true;
   spawnDrag.pointerId = e.pointerId;
   spawnDrag.anchorPos.copy(planeHit);
   spawnDrag.launchVel.set(0, 0, 0);
   spawnDrag.pulled = false;
   spawnDrag.downX = e.clientX;
   spawnDrag.downY = e.clientY;
   spawnDrag.clientX = e.clientX;
   spawnDrag.clientY = e.clientY;
   controls.enabled = false;
   renderer.domElement.style.cursor = 'crosshair';
   try { renderer.domElement.setPointerCapture(e.pointerId); } catch {}
   return;
  }

  // GRAB MODE (or Shift+drag in Orbit mode): grab ANY body
  const wantGrab = config.tool === 'grab' || e.shiftKey;
  if (wantGrab) {
   const picked = pickSandboxEntity(e.clientX, e.clientY);
   if (!picked) return;
   e.stopImmediatePropagation();
   drag.target = picked;
   drag.pointerId = e.pointerId;
   drag.downX = e.clientX;
   drag.downY = e.clientY;
   spawnDrag.clientX = e.clientX;
   spawnDrag.clientY = e.clientY;
   drag.lastPos.copy(picked.pos);
   drag.throwVel.copy(picked.vel);
   drag.lastMoveMs = performance.now();
   drag.moved = false;
   dragPlane.set(vUp, -picked.pos.y);
   controls.enabled = false;
   renderer.domElement.style.cursor = 'grabbing';
   try { renderer.domElement.setPointerCapture(e.pointerId); } catch {}
   return;
  }

  // ORBIT / SELECT MODE: record click start to distinguish tap-select vs orbit-drag
  drag.downX = e.clientX;
  drag.downY = e.clientY;
 }

 function onPointerMove(e) {
  if (!active || !sim) return;
  if (flycam.active && flycam.dragging) {
   const dx = e.clientX - flycam.lastX;
   const dy = e.clientY - flycam.lastY;
   flycam.lastX = e.clientX;
   flycam.lastY = e.clientY;
   flycam.yaw -= dx * 0.0042;
   flycam.pitch = THREE.MathUtils.clamp(flycam.pitch - dy * 0.0036, -1.35, 1.35);
   return;
  }
  if (config.tool === 'weapon' && (e.target === renderer.domElement || e.buttons === 1) && weaponControls.pointerMove(e)) return;
  spawnDrag.clientX = e.clientX;
  spawnDrag.clientY = e.clientY;

  if (spawnDrag.active) {
   const distPx = Math.hypot(e.clientX - spawnDrag.downX, e.clientY - spawnDrag.downY);
   if (distPx >= 10 && rayToPlane(e.clientX, e.clientY, spawnDrag.anchorPos.y, planeHit)) {
    spawnDrag.pulled = true;
    // Pull back like a slingshot -> shoot forward!
    spawnDrag.launchVel.copy(spawnDrag.anchorPos).sub(planeHit).multiplyScalar(0.58);
    if (spawnDrag.launchVel.length() > 64) spawnDrag.launchVel.setLength(64);
   } else {
    spawnDrag.pulled = false;
    spawnDrag.launchVel.set(0, 0, 0);
   }
   return;
  }

  if (drag.target) {
   if (rayToPlane(e.clientX, e.clientY, drag.target.pos.y, planeHit)) {
    const now = performance.now();
    const dtMs = Math.max(8, now - drag.lastMoveMs);
    const instVel = vA.copy(planeHit).sub(drag.target.pos).divideScalar(dtMs / 1000);
    drag.throwVel.lerp(instVel.multiplyScalar(0.42), 0.55);
    drag.target.pos.copy(planeHit);
    drag.target.vel.copy(drag.throwVel);
    drag.lastPos.copy(planeHit);
    drag.lastMoveMs = now;
    drag.moved = true;
   }
   return;
  }

  if (config.tool === 'spawn') {
   spawnDrag.hoverValid = e.target === renderer.domElement && rayToPlane(e.clientX, e.clientY, config.spawnY, spawnDrag.hoverPos);
   drag.hovered = null;
   renderer.domElement.style.cursor = 'crosshair';
   return;
  }

  drag.hovered = pickSandboxEntity(e.clientX, e.clientY);
  if (pairState.pickingTarget) {
   renderer.domElement.style.cursor = 'crosshair';
  } else if (config.tool === 'grab' || e.shiftKey) {
   renderer.domElement.style.cursor = drag.hovered ? 'grab' : '';
  } else {
   renderer.domElement.style.cursor = drag.hovered ? 'pointer' : '';
  }
 }

 function onPointerUp(e) {
  if (!active || !sim) return;
  if (flycam.active && flycam.dragging) {
   flycam.dragging = false;
   try { renderer.domElement.releasePointerCapture(e.pointerId); } catch {}
   return;
  }
  if (weaponControls.pointerUp(e)) { controls.enabled = !flycam.active; return; }

  if (spawnDrag.active) {
   if (spawnDrag.pointerId !== null && e.pointerId !== spawnDrag.pointerId) return;
   try { renderer.domElement.releasePointerCapture(e.pointerId); } catch {}
   const anchor = spawnDrag.anchorPos.clone();
   const vel = spawnDrag.pulled ? spawnDrag.launchVel.clone() : null;
   const opts = spawnDrag.pulled
    ? {}
    : { stationary: config.spawnMode === 'stationary', retrograde: config.spawnRetrograde };
   spawnDrag.active = false;
   spawnDrag.pointerId = null;
   controls.enabled = !flycam.active;
   const spawned = spawnBody(config.spawnType, anchor, vel, opts);
   if (spawned) selectEntity(spawned);
   return;
  }

  if (drag.target) {
   if (drag.pointerId !== null && e.pointerId !== drag.pointerId) return;
   try { renderer.domElement.releasePointerCapture(e.pointerId); } catch {}
   const clickedEntity = !drag.moved ? drag.target : null;
   endDrag(true);
   if (clickedEntity) selectEntity(clickedEntity);
   return;
  }

  // Orbit mode single-click -> Select body; Double-click -> Follow body!
  if (config.tool === 'orbit' && e.button === 0 && Math.hypot(e.clientX - drag.downX, e.clientY - drag.downY) < 6) {
   const picked = pickSandboxEntity(e.clientX, e.clientY);
   if (picked) {
    const now = performance.now();
    selectEntity(picked);
    if (lastClickInfo.id === picked.id && now - lastClickInfo.time < 380) {
     followBody(picked);
     lastClickInfo = { id: null, time: 0 };
    } else {
     lastClickInfo = { id: picked.id, time: now };
    }
   } else if (e.target === renderer.domElement) {
    selectEntity(null);
   }
  }
 }

 // Alt + Wheel adjusts 3D height Y when spawning or dragging!
 function onWheel(e) {
  if (!active || !e.altKey) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  const step = e.deltaY < 0 ? 3 : -3;
  if (drag.target) {
   drag.target.pos.y = THREE.MathUtils.clamp(drag.target.pos.y + step, -60, 60);
  } else {
   setSpawnY(config.spawnY + step);
  }
 }

 function onKeyDown(e) {
  if (!active) return;
  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.repeat && ['Space', 'KeyH', 'KeyZ'].includes(e.code)) return;
  if (e.code === 'KeyH') { e.preventDefault(); setHudHidden(!config.hudHidden); return; }
  if (e.code === 'KeyZ' && !e.shiftKey) { e.preventDefault(); rewindSnapshot(); return; }
  if (e.code === 'Escape') {
   e.preventDefault();
   if (pairState.pickingTarget) {
    pairState.pickingTarget = false;
    renderer.domElement.style.cursor = config.tool === 'grab' ? 'grab' : config.tool === 'spawn' ? 'crosshair' : '';
    updateInspectorUI();
    return;
   }
   if (flycam.active) { setFlyMode(false); return; }
   const hadOpenPanel = config.showScenarios || config.showLaws || dock.dataset.openPanel === 'toys' || config.tool === 'weapon' || config.tool !== 'orbit';
   closeDockPanels(dock);
   config.showScenarios = false;
   config.showLaws = false;
   const eggPanel = dock.querySelector('#sb-egg-panel');
   if (eggPanel) eggPanel.hidden = true;
   const eggBtn = dock.querySelector('#sb-egg-badge');
   if (eggBtn) eggBtn.setAttribute('aria-expanded', 'false');
   if (hadOpenPanel) { setTool('orbit'); return; }
   selectEntity(null);
   return;
  }
  if (e.code === 'KeyF' && e.shiftKey) { e.preventDefault(); setFlyMode(!flycam.active); return; }
  if (e.code === 'Digit1') { setTool('orbit'); return; }
  if (e.code === 'Digit2') { setTool('spawn'); return; }
  if (e.code === 'Digit3') { setTool('grab'); return; }
  if (e.code === 'Digit4') { setWeapon('particle'); return; }
  if (e.code === 'Digit5') { setWeapon('foil'); return; }
  keysHeld.add(e.code);
  if (e.code === 'Space') {
   e.preventDefault();
   setSpeed(config.timeScale === 0 ? 1 : 0);
  } else if (e.code === 'KeyF' && selectedEntity?.alive) {
   followBody(selectedEntity);
  } else if (e.code === 'Delete' || e.code === 'Backspace') {
   if (selectedEntity?.alive) deleteEntity(selectedEntity.id);
  }
 }
 function onKeyUp(e) {
  keysHeld.delete(e.code);
 }

 renderer.domElement.addEventListener('pointerdown', onPointerDown, true);
 renderer.domElement.addEventListener('wheel', onWheel, { passive: false, capture: true });
 window.addEventListener('pointermove', onPointerMove, { passive: true });
 window.addEventListener('pointerup', onPointerUp);
 window.addEventListener('pointercancel', onPointerUp);
 window.addEventListener('keydown', onKeyDown);
 window.addEventListener('keyup', onKeyUp);
 window.addEventListener('blur', () => {
  keysHeld.clear();
  flycam.dragging = false;
  if (drag.target) endDrag(false);
  if (spawnDrag.active) { spawnDrag.active = false; spawnDrag.pointerId = null; }
  if (active) controls.enabled = !flycam.active;
 });

 // ==========================================================================
 // 14. SANDBOX HUD: EVENT BANNER, TOP-RIGHT CAMERA BAR, INSPECTOR & DOCK
 // ==========================================================================
 const banner = createBanner();

 function showBanner(title, detail, badge = 'event', action = null) {
  banner.dataset.kind = badge;
  banner.querySelector('#sb-banner-title').textContent = title;
  banner.querySelector('#sb-banner-detail').textContent = detail;
  const actBtn = banner.querySelector('#sb-banner-act');
  if (action && action.label && typeof action.onClick === 'function') {
   actBtn.textContent = action.label;
   actBtn.hidden = false;
   actBtn.onclick = () => {
    actBtn.hidden = true;
    action.onClick();
   };
  } else {
   actBtn.hidden = true;
   actBtn.onclick = null;
  }
  banner.hidden = false;
  banner.classList.add('show');
  clearTimeout(bannerTimer);
  const timeoutMs = action ? 12000 : 4800;
  bannerTimer = setTimeout(() => {
   banner.classList.remove('show');
   bannerTimer = setTimeout(() => { if (!banner.classList.contains('show')) banner.hidden = true; }, 320);
  }, timeoutMs);
 }

 // Top-Right Spatial Camera Bar + Collapsible Star-Map Radar + Physics Event Log
 const camBar = createCameraBar();

 const radarCanvas = camBar.querySelector('#sb-radar-canvas');
 const radarCtx = radarCanvas.getContext('2d');
 const radarListEl = camBar.querySelector('#sb-radar-list');
 const logListEl = camBar.querySelector('#sb-log-list');
 let lastRadarRange = 220;
 let lastRadarCenterX = 0;
 let lastRadarCenterZ = 0;

 camBar.querySelectorAll('[data-cam]').forEach(btn => {
  btn.onclick = () => { if (flycam.active) setFlyMode(false); setCameraView(btn.dataset.cam); };
 });
 camBar.querySelector('#sb-fly-toggle').onclick = () => setFlyMode(!flycam.active);
 camBar.querySelector('#sb-follow-chip').onclick = () => followBody(null);
 camBar.querySelector('#sb-radar-toggle').onclick = () => setRadarOpen(!config.radarOpen);
 camBar.querySelector('#sb-log-toggle').onclick = () => setLogOpen(!config.logOpen);
 camBar.querySelector('#sb-log-clear').onclick = () => {
  eventLog.length = 0;
  renderEventLogUI();
 };

 // Interactive Radar Click -> Select & focus nearest body, or pan smoothly to clicked sector!
 radarCanvas.onclick = ev => {
  if (!active || !sim) return;
  const rect = radarCanvas.getBoundingClientRect();
  const nx = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
  const nz = ((ev.clientY - rect.top) / rect.height) * 2 - 1;
  const wx = lastRadarCenterX + nx * lastRadarRange;
  const wz = lastRadarCenterZ + nz * lastRadarRange;
  let nearest = null;
  let bestD = lastRadarRange * 0.14;
  for (const e of sim.entities) {
   if (!e.alive) continue;
   const d = Math.hypot(e.pos.x - wx, e.pos.z - wz);
   if (d < bestD) { bestD = d; nearest = e; }
  }
  if (nearest) {
   selectEntity(nearest);
   focusEntity(nearest.id);
  } else {
   if (flycam.active) setFlyMode(false);
   followEntity = null;
   const shift = new THREE.Vector3(wx - controls.target.x, 0, wz - controls.target.z);
   camAnim = {
    start: performance.now(),
    dur: 520,
    fromPos: camera.position.clone(),
    toPos: camera.position.clone().add(shift),
    fromTarget: controls.target.clone(),
    toTarget: new THREE.Vector3(wx, 0, wz)
   };
   updateCamBarUI();
  }
 };

 function renderEventLogUI() {
  if (!camBar) return;
  const cnt = camBar.querySelector('#sb-log-count');
  if (cnt) cnt.textContent = String(eventLog.length);
  if (!logListEl) return;
  if (eventLog.length === 0) {
   logListEl.innerHTML = '<div class="sb-log-empty">尚无重大物理事件 · 可尝试碰撞、超临界自转或引力弹弓</div>';
   return;
  }
  logListEl.innerHTML = eventLog.slice(0, 30).map((item, idx) =>
   `<button type="button" class="sb-log-item" data-log-idx="${idx}" data-kind="${item.badge}"><span class="sb-log-time">T+${item.t.toFixed(1)}s</span><div class="sb-log-copy"><strong>${item.title}</strong><small>${item.detail}</small></div></button>`
  ).join('');
  logListEl.querySelectorAll('.sb-log-item').forEach(btn => {
   btn.onclick = () => {
    const rec = eventLog[Number(btn.dataset.logIdx)];
    if (rec?.entityId) {
     selectEntity(rec.entityId);
     focusEntity(rec.entityId);
    }
   };
  });
 }

 function updateRadarUI() {
  if (!active || !sim || !config.radarOpen || !radarCtx) return;
  const w = radarCanvas.width, h = radarCanvas.height;
  const cx = w * 0.5, cy = h * 0.5, padR = w * 0.45;
  const alive = sim.entities.filter(e => e.alive);
  const center = sim.star?.alive ? sim.star.pos : sim.barycenter;
  lastRadarCenterX = center.x;
  lastRadarCenterZ = center.z;

  let maxD = 125;
  for (const e of alive) {
   const d = Math.hypot(e.pos.x - center.x, e.pos.z - center.z);
   if (d > maxD && d < 4800) maxD = d;
  }
  lastRadarRange = Math.max(125, maxD * 1.14);
  const auSpan = (lastRadarRange / 31.4).toFixed(1);
  camBar.querySelector('#sb-radar-scale').textContent = `±${auSpan} AU`;

  radarCtx.clearRect(0, 0, w, h);
  radarCtx.fillStyle = 'rgba(5, 11, 22, 0.92)';
  radarCtx.fillRect(0, 0, w, h);

  // Concentric AU circles & cardinal axes
  radarCtx.strokeStyle = 'rgba(126, 178, 224, 0.16)';
  radarCtx.lineWidth = 1;
  const maxAu = lastRadarRange / 31.4;
  const auStep = maxAu > 45 ? 15 : maxAu > 18 ? 5 : maxAu > 7 ? 2 : 1;
  for (let au = auStep; au * 31.4 < lastRadarRange; au += auStep) {
   const rr = ((au * 31.4) / lastRadarRange) * padR;
   radarCtx.beginPath();
   radarCtx.arc(cx, cy, rr, 0, Math.PI * 2);
   radarCtx.stroke();
  }
  radarCtx.beginPath();
  radarCtx.moveTo(cx - padR, cy); radarCtx.lineTo(cx + padR, cy);
  radarCtx.moveTo(cx, cy - padR); radarCtx.lineTo(cx, cy + padR);
  radarCtx.stroke();

  // Live camera look frustum cone so you ALWAYS know which way you're facing!
  const camRelX = (camera.position.x - center.x) / lastRadarRange * padR;
  const camRelZ = (camera.position.z - center.z) / lastRadarRange * padR;
  camera.getWorldDirection(vA);
  const lookAng = Math.atan2(vA.z, vA.x);
  const camX = THREE.MathUtils.clamp(cx + camRelX, 8, w - 8);
  const camZ = THREE.MathUtils.clamp(cy + camRelZ, 8, h - 8);
  radarCtx.fillStyle = 'rgba(116, 224, 248, 0.14)';
  radarCtx.beginPath();
  radarCtx.moveTo(camX, camZ);
  radarCtx.arc(camX, camZ, 38, lookAng - 0.36, lookAng + 0.36);
  radarCtx.closePath();
  radarCtx.fill();
  radarCtx.fillStyle = '#7fe8ff';
  radarCtx.beginPath();
  radarCtx.arc(camX, camZ, 2.4, 0, Math.PI * 2);
  radarCtx.fill();

  // Plot all alive celestial bodies (clamp extreme escapees onto outer rim so none vanish)
  for (const e of alive) {
   let rx = ((e.pos.x - center.x) / lastRadarRange) * padR;
   let ry = ((e.pos.z - center.z) / lastRadarRange) * padR;
   const rLen = Math.hypot(rx, ry);
   const clampedOut = rLen > padR - 2;
   if (clampedOut) {
    const s = (padR - 2) / rLen;
    rx *= s;
    ry *= s;
   }
   const px = cx + rx;
   const py = cy + ry;
   if (clampedOut) {
    radarCtx.strokeStyle = 'rgba(188, 217, 242, 0.55)';
    radarCtx.lineWidth = 1;
    radarCtx.beginPath();
    radarCtx.arc(px, py, 5.2, 0, Math.PI * 2);
    radarCtx.stroke();
   }

   const isSel = selectedEntity === e;
   const isFol = followEntity === e;
   if (isSel || isFol) {
    radarCtx.strokeStyle = isFol ? '#7efae0' : '#ffd27a';
    radarCtx.lineWidth = 1.4;
    radarCtx.beginPath();
    radarCtx.arc(px, py, 6.2, 0, Math.PI * 2);
    radarCtx.stroke();
   }

   if (e.kind === 'bh') {
    radarCtx.fillStyle = '#05070c';
    radarCtx.strokeStyle = '#f4be7a';
    radarCtx.lineWidth = 1.8;
    radarCtx.beginPath();
    radarCtx.arc(px, py, 4.4, 0, Math.PI * 2);
    radarCtx.fill();
    radarCtx.stroke();
   } else if (e.kind === 'star') {
    radarCtx.fillStyle = `#${e.color.getHexString()}`;
    radarCtx.beginPath();
    radarCtx.arc(px, py, 4.2, 0, Math.PI * 2);
    radarCtx.fill();
   } else if (e.kind === 'neutron' || e.kind === 'white-dwarf') {
    radarCtx.fillStyle = e.kind === 'white-dwarf' ? '#ffffff' : '#b8a0ff';
    radarCtx.beginPath();
    radarCtx.arc(px, py, 3.0, 0, Math.PI * 2);
    radarCtx.fill();
   } else if (e.kind === 'probe') {
    radarCtx.fillStyle = '#6df2d6';
    radarCtx.fillRect(px - 2, py - 2, 4, 4);
   } else {
    radarCtx.fillStyle = `#${e.color.getHexString()}`;
    const rDot = e.kind === 'moon' || e.kind === 'comet' ? 1.8 : 2.8;
    radarCtx.beginPath();
    radarCtx.arc(px, py, rDot, 0, Math.PI * 2);
    radarCtx.fill();
   }
  }

  // Alive body quick-focus list (sorted by astrophysical rank)
  const rank = k => k === 'bh' ? 0 : k === 'star' ? 1 : k === 'neutron' || k === 'white-dwarf' ? 2 : k === 'planet' ? 3 : k === 'probe' ? 4 : 5;
  const sorted = [...alive].sort((a, b) => rank(a.kind) - rank(b.kind) || b.mass - a.mass);
  const sig = sorted.map(e => `${e.id}:${selectedEntity === e ? 1 : 0}:${followEntity === e ? 1 : 0}:${e.impactRing ? 1 : 0}`).join('|');
  if (radarListEl.dataset.sig !== sig) {
   radarListEl.dataset.sig = sig;
   radarListEl.innerHTML = sorted.map(e => {
    const au = (e.pos.distanceTo(center) / 31.4).toFixed(1);
    const badge = e.impactRing ? '◎' : e.pinned ? '📌' : '';
    const activeCls = selectedEntity === e ? ' is-sel' : followEntity === e ? ' is-fol' : '';
    return `<button type="button" class="sb-rl-item${activeCls}" data-ent-id="${e.id}" title="单击聚焦，双击锁定追踪"><span class="sb-rl-dot" style="background:#${e.color.getHexString()}"></span><span class="sb-rl-name">${e.name}${badge ? ` <em>${badge}</em>` : ''}</span><small>${au} AU</small></button>`;
   }).join('');
   radarListEl.querySelectorAll('[data-ent-id]').forEach(btn => {
    btn.onclick = () => {
     const ent = selectEntity(btn.dataset.entId);
     if (!ent) return;
     const dist = ent.pos.distanceTo(center);
     if (dist > 190 || ent.vel.length() > 18) followBody(ent);
     else focusEntity(ent);
    };
    btn.ondblclick = () => {
     selectEntity(btn.dataset.entId);
     followBody(btn.dataset.entId);
    };
   });
  }
 }

 function setRadarOpen(on) {
  config.radarOpen = !!on;
  if (config.radarOpen) config.logOpen = false;
  updateCamBarUI();
  if (config.radarOpen) updateRadarUI();
 }

 function setLogOpen(on) {
  config.logOpen = !!on;
  if (config.logOpen) config.radarOpen = false;
  updateCamBarUI();
  if (config.logOpen) renderEventLogUI();
 }

 function updateCamBarUI() {
  const chip = camBar.querySelector('#sb-follow-chip');
  if (followEntity && followEntity.alive) {
   chip.hidden = false;
   chip.textContent = `◉ 追踪：${followEntity.name} ×`;
  } else {
   chip.hidden = true;
  }
  camBar.querySelector('#sb-radar-toggle').setAttribute('aria-pressed', String(config.radarOpen));
  camBar.querySelector('#sb-log-toggle').setAttribute('aria-pressed', String(config.logOpen));
  camBar.querySelector('#sb-radar-panel').hidden = !config.radarOpen;
  camBar.querySelector('#sb-log-panel').hidden = !config.logOpen;
 }

 function bindNumInput(el, onCommit, getFallback = null) {
  if (!el) return;
  el.addEventListener('focus', () => {
   el.dataset.prev = el.value;
   el.select();
  });
  el.addEventListener('keydown', ev => {
   ev.stopPropagation();
   if (ev.key === 'Enter') {
    ev.preventDefault();
    el.blur();
   } else if (ev.key === 'Escape') {
    ev.preventDefault();
    el.value = getFallback ? String(getFallback()) : (el.dataset.prev ?? el.value);
    el.dataset.skipCommit = '1';
    el.blur();
   }
  });
  el.addEventListener('blur', () => {
   if (el.dataset.skipCommit === '1') {
    delete el.dataset.skipCommit;
    return;
   }
   const raw = el.value.trim();
   if (raw === '' && el.dataset.allowEmpty === '1') {
    onCommit(null);
    return;
   }
   const val = parseNumericInput(raw);
   if (Number.isFinite(val)) {
    onCommit(val);
   } else if (getFallback) {
    el.value = String(getFallback());
   } else if (el.dataset.prev !== undefined) {
    el.value = el.dataset.prev;
   }
  });
 }

 // Floating Selected-Body Inspector Card (Left-middle) — Dual-Track Sliders + Free Numeric Input + Pairwise Director
 const inspector = createInspector();

 inspector.querySelector('#sb-insp-close').onclick = () => {
  pairState.pickingTarget = false;
  selectEntity(null);
 };
 inspector.querySelector('#sb-insp-follow').onclick = () => {
  if (!selectedEntity?.alive) return;
  followBody(followEntity === selectedEntity ? null : selectedEntity);
 };
 inspector.querySelector('#sb-insp-stop').onclick = () => {
  if (selectedEntity?.alive) setEntityStationary(selectedEntity.id);
 };
 inspector.querySelector('#sb-insp-circ').onclick = () => {
  if (selectedEntity?.alive) setEntityCircularOrbit(selectedEntity.id);
 };
 inspector.querySelector('#sb-insp-rev').onclick = () => {
  if (selectedEntity?.alive) reverseEntityOrbit(selectedEntity.id);
 };
 inspector.querySelector('#sb-insp-nobreakup').onclick = () => {
  if (selectedEntity?.alive) setEntityNoBreakup(selectedEntity.id, !selectedEntity.noBreakup);
 };
 inspector.querySelector('#sb-insp-pin').onclick = () => {
  if (selectedEntity?.alive) setEntityPinned(selectedEntity.id, !selectedEntity.pinned);
 };
 inspector.querySelector('#sb-insp-ring').onclick = () => {
  if (selectedEntity?.alive) addEntityRing(selectedEntity.id);
 };
 inspector.querySelector('#sb-insp-moons').onclick = () => {
  if (selectedEntity?.alive) spawnMoonSystem(selectedEntity.id, 4);
 };
 inspector.querySelector('#sb-insp-detonate').onclick = () => {
  if (selectedEntity?.alive) detonateBody(selectedEntity.id);
 };
 inspector.querySelector('#sb-insp-delete').onclick = () => {
  if (selectedEntity?.alive) deleteEntity(selectedEntity.id);
 };
 inspector.querySelector('#sb-insp-mass').oninput = ev => {
  if (selectedEntity?.alive) setEntityMass(selectedEntity.id, Number(ev.target.value));
 };
 inspector.querySelector('#sb-insp-radius').oninput = ev => {
  if (selectedEntity?.alive) setEntityRadius(selectedEntity.id, Number(ev.target.value));
 };
 inspector.querySelector('#sb-insp-speed').oninput = ev => {
  if (selectedEntity?.alive) setEntitySpeed(selectedEntity.id, Number(ev.target.value));
 };
 inspector.querySelector('#sb-insp-spin').oninput = ev => {
  if (!selectedEntity?.alive) return;
  const crit = criticalSpinFor(selectedEntity);
  const ratio = Number(ev.target.value);
  const targetSpin = Number.isFinite(crit) ? crit * ratio : 0;
  setEntitySpin(selectedEntity.id, targetSpin);
 };
 inspector.querySelector('#sb-insp-temp').oninput = ev => {
  if (selectedEntity?.alive) setEntityTemp(selectedEntity.id, Number(ev.target.value));
 };

 // Direct unrestricted numeric inputs inside Inspector!
 bindNumInput(inspector.querySelector('#sb-insp-mass-num'), val => {
  if (selectedEntity?.alive) setEntityMass(selectedEntity.id, val);
 });
 bindNumInput(inspector.querySelector('#sb-insp-radius-num'), val => {
  if (selectedEntity?.alive) setEntityRadius(selectedEntity.id, val);
 });
 bindNumInput(inspector.querySelector('#sb-insp-speed-num'), val => {
  if (selectedEntity?.alive) setEntitySpeed(selectedEntity.id, Math.max(0, val) / 6.5);
 });
 bindNumInput(inspector.querySelector('#sb-insp-spin-num'), val => {
  if (!selectedEntity?.alive) return;
  const crit = criticalSpinFor(selectedEntity);
  if (Number.isFinite(crit)) setEntitySpin(selectedEntity.id, crit * (val / 100));
 });
 bindNumInput(inspector.querySelector('#sb-insp-temp-num'), val => {
  if (selectedEntity?.alive) setEntityTemp(selectedEntity.id, val);
 });

 // Pairwise Orbital Director controls
 inspector.querySelector('#sb-pair-target').onchange = ev => {
  if (ev.target.value) setPairTarget(ev.target.value);
 };
 inspector.querySelector('#sb-pair-pick').onclick = () => {
  if (!selectedEntity?.alive) return;
  pairState.pickingTarget = !pairState.pickingTarget;
  renderer.domElement.style.cursor = pairState.pickingTarget ? 'crosshair' : (config.tool === 'grab' ? 'grab' : config.tool === 'spawn' ? 'crosshair' : '');
  if (pairState.pickingTarget) {
   showBanner('点选目标天体 B', '请在 3D 画面中直接单击另一颗天体（按 Esc 取消）', 'info');
  }
  updateInspectorUI();
 };
 inspector.querySelectorAll('[data-pairmode]').forEach(btn => {
  btn.onclick = () => setPairMode(btn.dataset.pairmode);
 });
 inspector.querySelectorAll('[data-coltype]').forEach(btn => {
  btn.onclick = () => {
   pairState.collideOblique = btn.dataset.coltype === 'oblique';
   updateInspectorUI();
  };
 });
 bindNumInput(inspector.querySelector('#sb-pair-col-spd'), val => {
  pairState.collideSpeedMult = THREE.MathUtils.clamp(val, 0.2, 20);
  updateInspectorUI();
 });
 inspector.querySelectorAll('[data-escmult]').forEach(btn => {
  btn.onclick = () => {
   pairState.escapeMult = Number(btn.dataset.escmult) || 1.35;
   updateInspectorUI();
  };
 });
 bindNumInput(inspector.querySelector('#sb-pair-esc-mult'), val => {
  pairState.escapeMult = THREE.MathUtils.clamp(val, 0.5, 50);
  updateInspectorUI();
 });
 inspector.querySelectorAll('[data-ecc]').forEach(btn => {
  btn.onclick = () => {
   pairState.orbitEcc = Number(btn.dataset.ecc) || 0;
   updateInspectorUI();
  };
 });
 bindNumInput(inspector.querySelector('#sb-pair-ecc'), val => {
  pairState.orbitEcc = THREE.MathUtils.clamp(val, 0, 0.94);
  updateInspectorUI();
 });
 bindNumInput(inspector.querySelector('#sb-pair-rad'), val => {
  pairState.orbitRadius = (val === null || val <= 0) ? null : THREE.MathUtils.clamp(val, 2, 1200);
  updateInspectorUI();
 });
 inspector.querySelector('#sb-pair-retro').onclick = () => {
  pairState.orbitRetrograde = !pairState.orbitRetrograde;
  updateInspectorUI();
 };
 inspector.querySelectorAll('[data-safe]').forEach(btn => {
  btn.onclick = () => {
   pairState.slingshotSafety = Number(btn.dataset.safe) || 1.35;
   updateInspectorUI();
  };
 });
 bindNumInput(inspector.querySelector('#sb-pair-safe'), val => {
  pairState.slingshotSafety = THREE.MathUtils.clamp(val, 0.85, 4.5);
  updateInspectorUI();
 });
 inspector.querySelector('#sb-pair-follow').onclick = () => {
  pairState.slingshotFollow = !pairState.slingshotFollow;
  updateInspectorUI();
 };
 inspector.querySelector('#sb-pair-exec').onclick = () => {
  if (!selectedEntity?.alive) return;
  const target = getPairTargetEntity(selectedEntity);
  if (!target) return;
  if (pairState.mode === 'collide') {
   commandPairCollide(selectedEntity.id, target.id, { oblique: pairState.collideOblique, speedMult: pairState.collideSpeedMult });
  } else if (pairState.mode === 'escape') {
   commandPairEscape(selectedEntity.id, target.id, { mult: pairState.escapeMult });
  } else if (pairState.mode === 'orbit') {
   commandPairMutualOrbit(selectedEntity.id, target.id, { eccentricity: pairState.orbitEcc, radius: pairState.orbitRadius, retrograde: pairState.orbitRetrograde });
  } else if (pairState.mode === 'slingshot') {
   commandPairSlingshot(selectedEntity.id, target.id, { safety: pairState.slingshotSafety, follow: pairState.slingshotFollow });
  }
 };

 // Collapsible 3D Coordinate & Velocity Vector Direct Editor
 inspector.querySelector('#sb-vec-toggle').onclick = () => {
  pairState.vecExpanded = !pairState.vecExpanded;
  updateInspectorUI();
 };
 const commitPosAxis = axis => val => {
  if (!selectedEntity?.alive) return;
  const p = [selectedEntity.pos.x, selectedEntity.pos.y, selectedEntity.pos.z];
  p[axis] = val;
  setEntityPos(selectedEntity.id, p);
 };
 const commitVelAxis = axis => val => {
  if (!selectedEntity?.alive) return;
  const v = [selectedEntity.vel.x, selectedEntity.vel.y, selectedEntity.vel.z];
  v[axis] = val / 6.5;
  setEntityVel(selectedEntity.id, v);
 };
 bindNumInput(inspector.querySelector('#sb-vec-px'), commitPosAxis(0));
 bindNumInput(inspector.querySelector('#sb-vec-py'), commitPosAxis(1));
 bindNumInput(inspector.querySelector('#sb-vec-pz'), commitPosAxis(2));
 bindNumInput(inspector.querySelector('#sb-vec-vx'), commitVelAxis(0));
 bindNumInput(inspector.querySelector('#sb-vec-vy'), commitVelAxis(1));
 bindNumInput(inspector.querySelector('#sb-vec-vz'), commitVelAxis(2));

 function updateInspectorUI() {
  if (!active || !selectedEntity || !selectedEntity.alive) {
   inspector.hidden = true;
   pairState.pickingTarget = false;
   return;
  }
  const e = selectedEntity;
  inspector.hidden = false;
  inspector.querySelector('#sb-insp-dot').style.background = `#${e.color.getHexString()}`;
  inspector.querySelector('#sb-insp-name').textContent = e.name;
  const dysonInfo = (e.kind === 'star' && typeof wonders !== 'undefined' && wonders) ? wonders.getDysonInfo(e.id) : null;
  inspector.querySelector('#sb-insp-kind').textContent = dysonInfo
   ? `${kindLabel(e)} · ☉ 戴森集能 ${dysonInfo.capturedPct}%（${dysonInfo.open ? '释放' : '遮蔽'}）`
   : kindLabel(e);

  const tel = computeOrbitTelemetry(e);
  const orbitPill = inspector.querySelector('#sb-insp-orbit-pill');
  orbitPill.textContent = tel?.label || '自由';
  orbitPill.dataset.state = e.pinned ? 'pinned' : (tel?.ecc >= 0.99 ? 'escape' : tel?.speed < 0.25 ? 'still' : 'bound');

  const spd = e.vel.length();
  const kmS = (spd * 6.5).toFixed(0);
  const mult = e.baseSpeed > 0.5 ? (spd / e.baseSpeed) : 1;
  inspector.querySelector('#sb-insp-spd').textContent = (e.kind === 'probe' || e.slingshotAwarded) && mult > 1.2
   ? `${kmS} km/s (${mult.toFixed(1)}×)`
   : `${kmS} km/s`;

  const vEsc = escapeVelocityFor(e);
  inspector.querySelector('#sb-insp-vesc').textContent = e.kind === 'bh'
   ? 'c · 视界'
   : `${(vEsc * 6.5).toFixed(1)} km/s`;

  const crit = criticalSpinFor(e);
  const spinRatio = Number.isFinite(crit) ? (e.spinRate || 0) / Math.max(crit, 0.05) : 0;
  const absSpinRatio = Math.abs(spinRatio);
  const spinRatioEl = inspector.querySelector('#sb-insp-spin-ratio');
  spinRatioEl.textContent = e.kind === 'bh' ? '克尔奇点' : e.kind === 'probe' ? '姿态稳控' : `${Math.round(absSpinRatio * 100)}%`;
  spinRatioEl.dataset.warn = absSpinRatio >= 1.0 ? 'crit' : absSpinRatio >= 0.78 ? 'hot' : '';

  const eccText = tel?.attr
   ? `e=${tel.ecc.toFixed(2)} · 希尔 ${tel.hillR.toFixed(1)}`
   : '无主引力源';
  inspector.querySelector('#sb-insp-ecc').textContent = eccText;

  // Mass slider + unrestricted direct numeric box
  const massNum = inspector.querySelector('#sb-insp-mass-num');
  if (document.activeElement !== massNum) {
   massNum.value = e.mass >= 100 ? String(Math.round(e.mass)) : e.mass >= 1 ? formatCompactNum(e.mass, 2) : e.mass >= 0.01 ? formatCompactNum(e.mass, 3) : formatCompactNum(e.mass, 4);
  }
  const massSlider = inspector.querySelector('#sb-insp-mass');
  const thresh = inspector.querySelector('#sb-insp-thresh');
  if (e.kind === 'planet' || e.kind === 'moon' || e.kind === 'comet') {
   massSlider.min = '0.005'; massSlider.max = String(Math.max(2.0, Math.min(200, e.mass * 1.2))); massSlider.step = '0.01';
   thresh.textContent = e.noBreakup ? '已锁免坍缩' : '≥1.8 点燃成星';
  } else if (e.kind === 'white-dwarf') {
   massSlider.min = '0.4'; massSlider.max = String(Math.max(1.55, Math.min(50, e.mass * 1.2))); massSlider.step = '0.02';
   thresh.textContent = e.noBreakup ? '已锁免爆' : '≥1.44 Ia超新星';
  } else if (e.kind === 'star') {
   massSlider.min = '1.0'; massSlider.max = String(Math.max(22.0, Math.min(500, e.mass * 1.2))); massSlider.step = '0.2';
   thresh.textContent = e.noBreakup ? '已锁免坍缩' : '≥20 坍缩黑洞';
  } else if (e.kind === 'bh') {
   massSlider.min = '2.0'; massSlider.max = String(Math.max(60.0, Math.min(1000, e.mass * 1.2))); massSlider.step = '0.5';
   thresh.textContent = '扩张洛希极限';
  } else if (e.kind === 'neutron') {
   massSlider.min = '1.2'; massSlider.max = String(Math.max(6.0, Math.min(200, e.mass * 1.2))); massSlider.step = '0.1';
   thresh.textContent = '致密脉冲核心';
  } else {
   massSlider.min = '0.001'; massSlider.max = '0.2'; massSlider.step = '0.005';
   thresh.textContent = '超轻弹弓载荷';
  }
  if (document.activeElement !== massSlider) {
   massSlider.value = String(Math.min(Number(massSlider.max), Math.max(Number(massSlider.min), e.mass)));
  }
  setRangePct(massSlider);

  // Radius slider + unrestricted direct numeric box
  const radRow = inspector.querySelector('#sb-insp-radius-row');
  const radSlider = inspector.querySelector('#sb-insp-radius');
  const radNum = inspector.querySelector('#sb-insp-radius-num');
  radRow.hidden = e.kind === 'probe';
  if (!radRow.hidden) {
   radSlider.min = e.kind === 'bh' ? '0.8' : '0.6';
   radSlider.max = String(Math.max(e.kind === 'star' ? 10.0 : 8.0, Math.min(60, e.targetRadius * 1.2)));
   if (document.activeElement !== radSlider) {
    radSlider.value = String(Math.min(Number(radSlider.max), Math.max(Number(radSlider.min), e.targetRadius)));
   }
   if (document.activeElement !== radNum) {
    radNum.value = formatCompactNum(e.radius, 2);
   }
   setRangePct(radSlider);
  }

  // Orbital Speed slider + unrestricted direct numeric box (km/s)
  const spdSlider = inspector.querySelector('#sb-insp-speed');
  const spdNum = inspector.querySelector('#sb-insp-speed-num');
  spdSlider.max = String(Math.max(60, Math.min(300, Math.ceil(spd * 1.2))));
  if (document.activeElement !== spdSlider) {
   spdSlider.value = String(Math.min(Number(spdSlider.max), Math.max(0, spd)));
  }
  if (document.activeElement !== spdNum) {
   spdNum.value = kmS;
  }
  setRangePct(spdSlider);
  const circBtn = inspector.querySelector('#sb-insp-circ');
  const homeStar = sim?.star?.alive ? sim.star : sim?.entities.find(x => x.alive && x.kind === 'star' && x !== e);
  const nearAttr = dominantAttractorNear(e.pos, e, e.kind);
  const refAttr = homeStar || nearAttr;
  const isFarOut = refAttr && refAttr !== e && e.pos.distanceTo(refAttr.pos) > 220;
  circBtn.textContent = isFarOut ? '拉回入轨' : '精准圆轨';
  circBtn.title = isFarOut ? `将该远距逃逸天体召回 ${refAttr.name} 星系圆轨` : '按最近主引力源自动配成精准圆轨';

  // Spin Speed slider + direct numeric box (% ω_c)
  const spinRow = inspector.querySelector('#sb-insp-spin-row');
  const spinSlider = inspector.querySelector('#sb-insp-spin');
  const spinNum = inspector.querySelector('#sb-insp-spin-num');
  spinRow.hidden = e.kind === 'bh' || e.kind === 'probe';
  if (!spinRow.hidden) {
   if (document.activeElement !== spinSlider) {
    spinSlider.value = String(Math.min(2.2, Math.max(0, absSpinRatio)));
   }
   if (document.activeElement !== spinNum) {
    spinNum.value = String(Math.round(spinRatio * 100));
   }
   const warnEl = inspector.querySelector('#sb-insp-spin-warn');
   if (absSpinRatio >= 1.0) {
    warnEl.textContent = (!config.allowBreakup || e.noBreakup) ? '超临界(锁保护)' : '超临界解体中!';
   } else {
    warnEl.textContent = '≥100% 离心解体';
   }
   setRangePct(spinSlider);
  }

  // Temperature slider + unrestricted direct numeric box (K)
  const tempRow = inspector.querySelector('#sb-insp-temp-row');
  const tempSlider = inspector.querySelector('#sb-insp-temp');
  const tempNum = inspector.querySelector('#sb-insp-temp-num');
  tempRow.hidden = !isLightKind(e.kind) || e.kind === 'probe';
  if (!tempRow.hidden) {
   const T = Math.round(e.temperature || 280);
   if (document.activeElement !== tempSlider) {
    tempSlider.value = String(Math.min(4200, Math.max(40, T)));
   }
   if (document.activeElement !== tempNum) {
    tempNum.value = String(T);
   }
   inspector.querySelector('#sb-insp-temp-state').textContent = T < 180 ? '极寒冰霜' : T < 950 ? '温和态' : T < 2550 ? '熔岩红热' : '炽烈蒸发尾!';
   setRangePct(tempSlider);
  }

  // Pairwise Orbital Director UI sync
  const pairBox = inspector.querySelector('#sb-pair-box');
  const others = sim ? sim.entities.filter(x => x.alive && x !== e) : [];
  pairBox.hidden = others.length === 0;
  if (!pairBox.hidden) {
   const target = getPairTargetEntity(e);
   const sel = inspector.querySelector('#sb-pair-target');
   const optSig = others.map(x => `${x.id}:${x.name}`).join('|');
   if (sel.dataset.sig !== optSig) {
    sel.dataset.sig = optSig;
    sel.innerHTML = others.map(x => `<option value="${x.id}">${x.name}</option>`).join('');
   }
   if (target && document.activeElement !== sel) sel.value = target.id;

   const pickBtn = inspector.querySelector('#sb-pair-pick');
   pickBtn.setAttribute('aria-pressed', String(pairState.pickingTarget));
   pickBtn.textContent = pairState.pickingTarget ? '⊕ 点选B…' : '⊕ 点选';

   const pairTel = inspector.querySelector('#sb-pair-tel');
   if (target) {
    const dNow = e.pos.distanceTo(target.pos);
    const relSpd = e.vel.clone().sub(target.vel).length() * 6.5;
    let extra = '';
    if (pairState.mode === 'slingshot') {
     const plan = computePairPlan(e, target, 'slingshot');
     if (plan) extra = ` · 预计峰值 ${Math.round(plan.vPeakEst * 6.5)} km/s`;
    } else if (pairState.mode === 'orbit' && !pairState.orbitRadius) {
     const plan = computePairPlan(e, target, 'orbit');
     if (plan) extra = ` · 自动距 ${plan.targetR.toFixed(1)}`;
    }
    pairTel.textContent = `距 ${target.name} ${dNow.toFixed(1)} (${(dNow / 31.4).toFixed(2)} AU) · 相对速 ${relSpd.toFixed(0)} km/s${extra}`;
   }

   for (const btn of inspector.querySelectorAll('[data-pairmode]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.pairmode === pairState.mode));
   }
   inspector.querySelector('#sb-pair-opts-collide').hidden = pairState.mode !== 'collide';
   inspector.querySelector('#sb-pair-opts-escape').hidden = pairState.mode !== 'escape';
   inspector.querySelector('#sb-pair-opts-orbit').hidden = pairState.mode !== 'orbit';
   inspector.querySelector('#sb-pair-opts-slingshot').hidden = pairState.mode !== 'slingshot';

   // Sync sub-controls
   inspector.querySelectorAll('[data-coltype]').forEach(btn => {
    btn.setAttribute('aria-pressed', String((btn.dataset.coltype === 'oblique') === pairState.collideOblique));
   });
   const colSpdEl = inspector.querySelector('#sb-pair-col-spd');
   if (document.activeElement !== colSpdEl) colSpdEl.value = formatCompactNum(pairState.collideSpeedMult, 2);

   const escMultEl = inspector.querySelector('#sb-pair-esc-mult');
   if (document.activeElement !== escMultEl) escMultEl.value = formatCompactNum(pairState.escapeMult, 2);
   inspector.querySelectorAll('[data-escmult]').forEach(btn => {
    btn.setAttribute('aria-pressed', String(Math.abs(Number(btn.dataset.escmult) - pairState.escapeMult) < 0.04));
   });

   const eccEl = inspector.querySelector('#sb-pair-ecc');
   if (document.activeElement !== eccEl) eccEl.value = formatCompactNum(pairState.orbitEcc, 2);
   inspector.querySelectorAll('[data-ecc]').forEach(btn => {
    btn.setAttribute('aria-pressed', String(Math.abs(Number(btn.dataset.ecc) - pairState.orbitEcc) < 0.02));
   });
   const radEl = inspector.querySelector('#sb-pair-rad');
   if (document.activeElement !== radEl) {
    radEl.value = pairState.orbitRadius ? formatCompactNum(pairState.orbitRadius, 1) : '';
   }
   const pRetro = inspector.querySelector('#sb-pair-retro');
   pRetro.setAttribute('aria-pressed', String(pairState.orbitRetrograde));
   pRetro.textContent = pairState.orbitRetrograde ? '逆行' : '顺行';

   const safeEl = inspector.querySelector('#sb-pair-safe');
   if (document.activeElement !== safeEl) safeEl.value = formatCompactNum(pairState.slingshotSafety, 2);
   inspector.querySelectorAll('[data-safe]').forEach(btn => {
    btn.setAttribute('aria-pressed', String(Math.abs(Number(btn.dataset.safe) - pairState.slingshotSafety) < 0.04));
   });
   const pFol = inspector.querySelector('#sb-pair-follow');
   pFol.setAttribute('aria-pressed', String(pairState.slingshotFollow));

   const execBtn = inspector.querySelector('#sb-pair-exec');
   const tName = target?.name || 'B';
   execBtn.dataset.mode = pairState.mode;
   execBtn.textContent = pairState.mode === 'collide'
    ? (pairState.collideOblique ? `斜向擦撞 ${tName}` : `发射撞击 ${tName}`)
    : pairState.mode === 'escape'
     ? `挣脱 ${tName} 逃逸`
     : pairState.mode === 'orbit'
      ? `与 ${tName} 配平互绕`
      : `借 ${tName} 引力弹弓`;
  }

  // Collapsible 3D Position & Velocity Vector Editor sync
  const vecToggle = inspector.querySelector('#sb-vec-toggle');
  const vecBox = inspector.querySelector('#sb-vec-box');
  vecToggle.setAttribute('aria-expanded', String(pairState.vecExpanded));
  vecToggle.textContent = pairState.vecExpanded ? '坐标与速度矢量 ▾' : '坐标与速度矢量 ▸';
  vecBox.hidden = !pairState.vecExpanded;
  if (pairState.vecExpanded) {
   const setIfIdle = (id, val) => {
    const inp = inspector.querySelector(id);
    if (inp && document.activeElement !== inp) inp.value = formatCompactNum(val, 1);
   };
   setIfIdle('#sb-vec-px', e.pos.x);
   setIfIdle('#sb-vec-py', e.pos.y);
   setIfIdle('#sb-vec-pz', e.pos.z);
   setIfIdle('#sb-vec-vx', e.vel.x * 6.5);
   setIfIdle('#sb-vec-vy', e.vel.y * 6.5);
   setIfIdle('#sb-vec-vz', e.vel.z * 6.5);
  }

  // Per-body protection locks
  const noBreakBtn = inspector.querySelector('#sb-insp-nobreakup');
  noBreakBtn.setAttribute('aria-pressed', String(!!e.noBreakup));
  noBreakBtn.textContent = e.noBreakup ? '不解体 · 已锁' : '不解体';
  const pinBtn = inspector.querySelector('#sb-insp-pin');
  pinBtn.setAttribute('aria-pressed', String(!!e.pinned));
  pinBtn.textContent = e.pinned ? '已空间锚定' : '空间锚定';

  const followBtn = inspector.querySelector('#sb-insp-follow');
  followBtn.textContent = followEntity === e ? '追踪中' : '追踪';
  followBtn.setAttribute('aria-pressed', String(followEntity === e));

  const ringBtn = inspector.querySelector('#sb-insp-ring');
  ringBtn.hidden = e.kind === 'bh' || e.kind === 'probe';
  ringBtn.textContent = e.impactRing ? '加强环' : '造星环';

  const moonsBtn = inspector.querySelector('#sb-insp-moons');
  moonsBtn.hidden = e.kind === 'probe' || e.kind === 'comet' || e.kind === 'moon';
  moonsBtn.textContent = (e.kind === 'star' || e.kind === 'bh') ? '配星系' : '配卫星';

  const detBtn = inspector.querySelector('#sb-insp-detonate');
  detBtn.hidden = e.kind === 'bh';
  detBtn.textContent = e.kind === 'white-dwarf' ? 'Ia爆发' : e.kind === 'star' ? '超新星' : e.kind === 'neutron' ? '磁星爆' : '引爆';
 }

 // Bottom Floating Sandbox Instrument Dock
 const dock = createDock(config);

 function setRangePct(el) {
  const min = Number(el.min) || 0, max = Number(el.max) || 1, val = Number(el.value);
  el.style.setProperty('--pct', Math.max(0, Math.min(100, ((val - min) / (max - min || 1)) * 100)).toFixed(1) + '%');
 }

 function syncBhMassSliderBounds() {
  const massEl = dock.querySelector('#sb-bh-mass');
  const maxNow = Math.max(60, Math.ceil(config.bhMass / 5) * 5 + 10);
  massEl.max = String(Math.min(100, maxNow));
 }

 function updateDockUI() {
  for (const btn of dock.querySelectorAll('[data-weapon]')) btn.setAttribute('aria-pressed',String(config.tool==='weapon'&&btn.dataset.weapon===weaponControls.tool));
  for (const btn of dock.querySelectorAll('[data-tool]')) {
   btn.setAttribute('aria-pressed', String(btn.dataset.tool === config.tool));
  }
  for (const btn of dock.querySelectorAll('[data-spawn]')) {
   btn.setAttribute('aria-pressed', String(btn.dataset.spawn === config.spawnType));
  }
  for (const btn of dock.querySelectorAll('[data-spawnmode]')) {
   btn.setAttribute('aria-pressed', String(btn.dataset.spawnmode === config.spawnMode));
  }
  for (const btn of dock.querySelectorAll('[data-scenario]')) {
   btn.setAttribute('aria-pressed', String(btn.dataset.scenario === config.scenario));
  }
  for (const btn of dock.querySelectorAll('[data-colmode]')) {
   btn.setAttribute('aria-pressed', String(btn.dataset.colmode === config.collisionMode));
  }
  for (const btn of dock.querySelectorAll('[data-speed]')) {
   const targetS = Number(btn.dataset.speed);
   const match = targetS === 0 ? config.timeScale === 0 : Math.abs(config.timeScale - targetS) < Math.max(0.02, targetS * 0.04);
   btn.setAttribute('aria-pressed', String(match));
  }

  const speedEl = dock.querySelector('#sb-speed-slider');
  const speedNum = dock.querySelector('#sb-speed-num');
  if (document.activeElement !== speedEl) {
   speedEl.value = String(config.timeScale > 0 ? speedToSlider(config.timeScale) : 0);
  }
  if (document.activeElement !== speedNum) {
   speedNum.value = formatSpeedMult(config.timeScale);
  }
  setRangePct(speedEl);

  const toysOpen = dock.dataset.openPanel === 'toys';
  dock.querySelector('#sb-scenario-btn').setAttribute('aria-pressed', String(config.showScenarios));
  dock.querySelector('#sb-laws-btn').setAttribute('aria-pressed', String(config.showLaws));
  dock.querySelector('#sb-toys-btn').setAttribute('aria-pressed', String(toysOpen));
  dock.querySelector('#sb-scenario-bar').hidden = !config.showScenarios;
  if (!config.showScenarios) toggleEggPanel(false);
  dock.querySelector('#sb-laws-bar').hidden = !config.showLaws;
  dock.querySelector('#sb-toys-bar').hidden = !toysOpen;
  dock.querySelector('#sb-spawn-bar').hidden = config.tool !== 'spawn' || config.showScenarios || config.showLaws || toysOpen;
  dock.querySelector('#sb-conservation-btn').setAttribute('aria-pressed', String(config.conservation));
  const remnantStats = conservation.stats();
  const fieldMass = (sim?.entities || []).filter(e => e.alive).reduce((m,e) => m + e.mass, 0) + remnantStats.mass;
  dock.querySelector('#sb-conservation-readout').textContent = config.conservation || remnantStats.fragments ? `场内 ${fieldMass.toFixed(5)} M☉ · 残骸 ${remnantStats.fragments} 团 · 新生 ${remnantStats.births}` : '默认关闭 · 开启后物质以真实碎块回拢新生';
  dock.querySelector('#sb-y-out').textContent = config.spawnY === 0 ? '0' : (config.spawnY > 0 ? `+${config.spawnY}` : String(config.spawnY));

  const retroBtn = dock.querySelector('#sb-retro-btn');
  retroBtn.setAttribute('aria-pressed', String(config.spawnRetrograde));
  retroBtn.textContent = config.spawnRetrograde ? '逆行' : '顺行';
  retroBtn.hidden = config.spawnMode === 'stationary';

  const totalNotes = SANDBOX_EGGS.length + SANDBOX_WONDERS_CHALLENGES.length;
  const doneNotes = unlockedEggs.size + unlockedChallenges.size;
  const eggBadge = dock.querySelector('#sb-egg-badge');
  eggBadge.textContent = `✦ 手记 ${doneNotes} / ${totalNotes}`;
  eggBadge.dataset.complete = String(doneNotes >= totalNotes);
  eggBadge.title = '点击展开或收起天文实验手记与隐藏奇观线索';
  renderEggPanelUI();

  const massEl = dock.querySelector('#sb-bh-mass');
  const massNum = dock.querySelector('#sb-bh-mass-num');
  syncBhMassSliderBounds();
  if (document.activeElement !== massEl) massEl.value = Math.min(Number(massEl.max), Math.max(Number(massEl.min), config.bhMass));
  if (document.activeElement !== massNum) massNum.value = formatCompactNum(config.bhMass, 1);
  setRangePct(massEl);

  const gravEl = dock.querySelector('#sb-gravity');
  const gravNum = dock.querySelector('#sb-gravity-num');
  if (document.activeElement !== gravEl) gravEl.value = THREE.MathUtils.clamp(config.gravityScale, -2, 5);
  if (document.activeElement !== gravNum) gravNum.value = formatCompactNum(config.gravityScale, 2);
  setRangePct(gravEl);

  const pGravEl = dock.querySelector('#sb-planet-grav');
  const pGravNum = dock.querySelector('#sb-planet-grav-num');
  if (document.activeElement !== pGravEl) pGravEl.value = THREE.MathUtils.clamp(config.planetGravityBoost, 1, 25);
  if (document.activeElement !== pGravNum) pGravNum.value = formatCompactNum(config.planetGravityBoost, 1);
  setRangePct(pGravEl);

  const spreadEl = dock.querySelector('#sb-spread');
  const spreadNum = dock.querySelector('#sb-spread-num');
  if (document.activeElement !== spreadEl) spreadEl.value = THREE.MathUtils.clamp(config.orbitSpread, 0.6, 3.0);
  if (document.activeElement !== spreadNum) spreadNum.value = formatCompactNum(config.orbitSpread, 2);
  setRangePct(spreadEl);

  const dragEl = dock.querySelector('#sb-drag');
  const dragNum = dock.querySelector('#sb-drag-num');
  if (document.activeElement !== dragEl) dragEl.value = Math.round(config.drag * 100);
  if (document.activeElement !== dragNum) dragNum.value = String(Math.round(config.drag * 100));
  setRangePct(dragEl);

  const brkBtn = dock.querySelector('#sb-breakup-btn');
  brkBtn.setAttribute('aria-pressed', String(!config.allowBreakup));
  brkBtn.textContent = config.allowBreakup ? '临界解体：开' : '全域不解体';

  const snapLoadBtn = dock.querySelector('#sb-snap-load');
  snapLoadBtn.disabled = !savedSnapshot;
  const snapRewindBtn = dock.querySelector('#sb-snap-rewind');
  if (snapRewindBtn) {
   snapRewindBtn.disabled = rewindHistory.length === 0;
   snapRewindBtn.textContent = rewindHistory.length > 0 ? `⟲ 回溯 (${rewindHistory.length})` : '⟲ 回溯';
  }

  const antiBtn = dock.querySelector('[data-phenom="anti-gravity"]');
  if (antiBtn) {
   antiBtn.setAttribute('aria-pressed', String(config.gravityScale < 0));
   antiBtn.innerHTML = config.gravityScale < 0 ? '<span>◈</span>恢复引力' : '<span>◈</span>反重力炸花';
  }

  dock.querySelector('#sb-bullet-btn').setAttribute('aria-pressed', String(config.autoBulletTime));
  dock.querySelector('#sb-overlay-btn').setAttribute('aria-pressed', String(config.overlays));
  dock.querySelector('#sb-telemetry').hidden = !config.overlays;
  dock.dataset.bullet = String(bulletTimer > 0.05);
  dock.dataset.antigrav = String(config.gravityScale < 0);

  const hint = dock.querySelector('#sb-hint');
  if (toysOpen || config.tool === 'weapon') {
   hint.textContent = '宇宙兵器 · 光粒点射/蓄力击穿恒星 · 二向箔降维展平三维星图 · 成对虫洞空间折跃 · 白洞喷泉强力斥力喷涌';
  } else if (config.showLaws) {
   hint.textContent = '全局物理法则 · 调高「行星互引」可贴脸捕获卫星 · 开启「物质与能量守恒」可看残骸回拢新生 · 可保存/回滚快照';
  } else if (config.showScenarios) {
   hint.textContent = '宇宙剧本与天象 · 一键体验三体乱纪元、双黑洞引力波、引力弹弓靶场、反重力炸花与奇点大爆炸';
  } else if (config.tool === 'spawn') {
   const def = SPAWN_CATALOG.find(c => c.id === config.spawnType);
   const modeStr = config.spawnMode === 'stationary' ? '单击静止 0 km/s 放置' : config.spawnMode === 'orbit' ? `单击自动${config.spawnRetrograde ? '逆行' : '顺行'}入轨（贴巨行星自动配月）` : '按住向后拉弓发射';
   hint.textContent = `造物 · 「${def?.label || ''}」：${modeStr}，拖拽随时拉弓看实时速度与逃逸比（Alt+滚轮调高度 Y）`;
  } else if (config.tool === 'grab') {
   hint.textContent = '抓取模式 · 直接拖走黑洞、恒星或行星甩出对撞（Alt+滚轮调高度 · 拖空白处旋转）';
  } else {
   hint.textContent = '自由空间 · 所有数字框均支持点击自由填数 · 单击天体可用「🔗 双体互动」玩相撞 / 逃逸 / 可调弧度互绕 / 引力弹弓';
  }

  if (sim) {
   const aliveTotal = sim.entities.filter(e => e.alive).length;
   dock.querySelector('#sb-alive').textContent = String(aliveTotal);
   dock.querySelector('#sb-cataclysms').textContent = String(stats.supernovae + stats.bhMergers + stats.kilonovae);
   dock.querySelector('#sb-tde').textContent = String(stats.disrupted);
   dock.querySelector('#sb-impacts').textContent = String(stats.impacts);
   dock.querySelector('#sb-debris').textContent = String(activeDebrisCount);
   dock.querySelector('#sb-last').textContent = stats.lastEvent || '宽间距稳态 N-Body 互引中';
  }
 }

 dock.querySelectorAll('[data-tool]').forEach(btn => {
  btn.onclick = () => {
   const m = dock.querySelector('#sb-more-menu');
   if (m) m.open = false;
   setTool(btn.dataset.tool);
  };
 });
 const moreMenuEl = dock.querySelector('#sb-more-menu');
 if (moreMenuEl) {
  moreMenuEl.addEventListener('toggle', () => {
   if (moreMenuEl.open) {
    config.showScenarios = false;
    config.showLaws = false;
    dock.dataset.openPanel = '';
    updateDockUI();
   }
  });
 }
 dock.querySelectorAll('[data-spawn]').forEach(btn => { btn.onclick = () => setSpawnType(btn.dataset.spawn); });
 dock.querySelectorAll('[data-spawnmode]').forEach(btn => { btn.onclick = () => setSpawnMode(btn.dataset.spawnmode); });
 dock.querySelectorAll('[data-scenario]').forEach(btn => { btn.onclick = () => loadScenario(btn.dataset.scenario); });
 dock.querySelectorAll('[data-phenom]').forEach(btn => { btn.onclick = () => triggerPhenomenon(btn.dataset.phenom); });
 dock.querySelectorAll('[data-colmode]').forEach(btn => { btn.onclick = () => setCollisionMode(btn.dataset.colmode); });
 dock.querySelector('#sb-scenario-btn').onclick = () => {
  closeDockPanels(dock);
  config.showScenarios = !config.showScenarios;
  if (config.showScenarios) config.showLaws = false;
  updateDockUI();
 };
 dock.querySelector('#sb-laws-btn').onclick = () => {
  closeDockPanels(dock);
  config.showLaws = !config.showLaws;
  if (config.showLaws) config.showScenarios = false;
  updateDockUI();
 };
 dock.querySelector('#sb-toys-btn').onclick = () => {
  const open = dock.dataset.openPanel !== 'toys';
  config.showScenarios = false;
  config.showLaws = false;
  if (open && config.tool === 'spawn') {
   config.tool = 'orbit';
   spawnDrag.active = false;
   spawnDrag.hoverValid = false;
   aimHud.hidden = true;
   renderer.domElement.style.cursor = '';
  }
  dock.dataset.openPanel = open ? 'toys' : '';
  updateDockUI();
 };
 function renderEggPanelUI() {
  const panel = dock.querySelector('#sb-egg-panel');
  if (!panel || panel.hidden) return;
  const all = [
   ...SANDBOX_EGGS.map(eg => ({ ...eg, done: unlockedEggs.has(eg.id), kind: 'egg' })),
   ...SANDBOX_WONDERS_CHALLENGES.map(ch => ({ ...ch, done: unlockedChallenges.has(ch.id), kind: 'challenge' }))
  ];
  panel.innerHTML = all.map(item =>
   `<div class="sb-egg-item" data-done="${item.done}" data-kind="${item.kind}"><span class="sb-egg-mark" aria-hidden="true">${item.done ? '★' : '○'}</span><div class="sb-egg-copy"><strong>${item.title}</strong><small>${item.desc}</small></div></div>`
  ).join('');
 }

 function toggleEggPanel(force = null) {
  const panel = dock.querySelector('#sb-egg-panel');
  const badge = dock.querySelector('#sb-egg-badge');
  if (!panel || !badge) return false;
  const open = force === null ? panel.hidden : !!force;
  panel.hidden = !open;
  badge.setAttribute('aria-expanded', String(open));
  if (open) renderEggPanelUI();
  return open;
 }

 dock.querySelector('#sb-egg-badge').onclick = () => toggleEggPanel();
 dock.querySelector('#sb-conservation-btn').onclick = () => setConservation(!config.conservation);
 dock.querySelector('#sb-hud-btn').onclick = () => setHudHidden(!config.hudHidden);
 dock.querySelector('#sb-retro-btn').onclick = () => setSpawnRetrograde(!config.spawnRetrograde);
 dock.querySelector('#sb-breakup-btn').onclick = () => setAllowBreakup(!config.allowBreakup);
 dock.querySelector('#sb-snap-rewind').onclick = () => rewindSnapshot();
 dock.querySelector('#sb-snap-save').onclick = () => saveSnapshot();
 dock.querySelector('#sb-snap-load').onclick = () => restoreSnapshot();
 dock.querySelector('#sb-snap-export').onclick = () => exportSnapshotJson();
 const snapFileInput = dock.querySelector('#sb-snap-file');
 dock.querySelector('#sb-snap-import').onclick = () => snapFileInput.click();
 snapFileInput.onchange = async () => {
  const file = snapFileInput.files?.[0];
  snapFileInput.value = '';
  if (!file) return;
  try {
   const text = await file.text();
   importSnapshotJson(text);
  } catch {
   showBanner('导入失败', '无法读取所选 JSON 文件', 'danger');
  }
 };
 dock.querySelectorAll('[data-speed]').forEach(btn => { btn.onclick = () => setSpeed(Number(btn.dataset.speed)); });
 dock.querySelector('#sb-speed-slider').oninput = ev => setSpeed(sliderToSpeed(ev.target.value));
 dock.querySelector('#sb-speed-slider').ondblclick = () => setSpeed(1);
 bindNumInput(dock.querySelector('#sb-speed-num'), val => setSpeed(val));
 dock.querySelector('#sb-y-down').onclick = () => setSpawnY(config.spawnY - 6);
 dock.querySelector('#sb-y-up').onclick = () => setSpawnY(config.spawnY + 6);
 dock.querySelector('#sb-bh-mass').oninput = e => setBhMass(Number(e.target.value));
 dock.querySelector('#sb-gravity').oninput = e => setGravityScale(Number(e.target.value));
 dock.querySelector('#sb-planet-grav').oninput = e => setPlanetGravityBoost(Number(e.target.value));
 dock.querySelector('#sb-spread').oninput = e => setOrbitSpread(Number(e.target.value));
 dock.querySelector('#sb-drag').oninput = e => setDrag(Number(e.target.value) / 100);
 // Double-click any law slider to snap cleanly back to its default baseline!
 dock.querySelector('#sb-bh-mass').ondblclick = () => setBhMass(baseBhMass);
 dock.querySelector('#sb-gravity').ondblclick = () => setGravityScale(1.0);
 dock.querySelector('#sb-planet-grav').ondblclick = () => setPlanetGravityBoost(3.0);
 dock.querySelector('#sb-spread').ondblclick = () => setOrbitSpread(DEFAULT_ORBIT_SPREAD);
 dock.querySelector('#sb-drag').ondblclick = () => setDrag(0);
 bindNumInput(dock.querySelector('#sb-bh-mass-num'), val => setBhMass(val));
 bindNumInput(dock.querySelector('#sb-gravity-num'), val => setGravityScale(val));
 bindNumInput(dock.querySelector('#sb-planet-grav-num'), val => setPlanetGravityBoost(val));
 bindNumInput(dock.querySelector('#sb-spread-num'), val => setOrbitSpread(val));
 bindNumInput(dock.querySelector('#sb-drag-num'), val => setDrag(val / 100));
 dock.querySelector('#sb-bullet-btn').onclick = () => setAutoBulletTime(!config.autoBulletTime);
 dock.querySelector('#sb-overlay-btn').onclick = () => setOverlays(!config.overlays);
 dock.querySelector('#sb-reset-btn').onclick = () => {
  config.bhMass = baseBhMass;
  config.gravityScale = 1.0;
  config.planetGravityBoost = 3.0;
  config.orbitSpread = DEFAULT_ORBIT_SPREAD;
  config.drag = 0;
  config.collisionMode = 'realistic';
  config.allowBreakup = true;
  config.scenario = 'default';
  reset();
  showBanner('时空复原', '宽间距稳态六星、瑶光与归墟已回到初始构型', 'reset');
 };
 dock.querySelector('#sb-exit-btn').onclick = () => exit();

 // ==========================================================================
 // 15. SCENARIO PRESETS, INSTANT PHENOMENA & PUBLIC LIFECYCLE CONTROLS
 // ==========================================================================
 function loadScenario(scenarioId) {
  if (!active) return false;
  if (!SANDBOX_SCENARIOS.some(s => s.id === scenarioId)) return false;
  config.scenario = scenarioId;
  config.showScenarios = false;
  config.showLaws = false;
  endDrag(false);
  spawnDrag.active = false;
  applySandboxScenario(scenarioId, {
   initBase: spreadOverride => initSimulation(lastSimTimeFromHost, spreadOverride),
   hide: id => {
    const e = sim?.entities.find(x => x.id === id);
    if (e) hideEntityVisual(e);
   },
   fling: (id, pos, vel) => flingBody(id, pos, vel),
   setMass: (id, m) => setEntityMass(id, m),
   setGravity: g => { config.gravityScale = g; },
   setBhMass: m => {
    config.bhMass = m;
    if (sim?.bh?.alive) {
     sim.bh.mass = m;
     sim.bh.radius = baseBhRadius * bhVisualScale(m);
     sim.bh.targetRadius = sim.bh.radius;
    }
   },
   spawn: (type, pos, vel, opts) => spawnBody(type, pos, vel, opts),
   follow: id => followBody(id),
   select: id => selectEntity(id),
   cameraView: preset => setCameraView(preset),
   banner: (t, d, b) => showBanner(t, d, b)
  });
  computeAccelerations(sim.entities, true);
  applyVisualPoses(0);
  updateDockUI();
  updateCamBarUI();
  updateInspectorUI();
  return true;
 }

 function triggerPhenomenon(id) {
  if (!active || !sim) return false;

  if (id === 'detonate-star') {
   const target = (selectedEntity?.alive && selectedEntity.kind === 'star' ? selectedEntity : null)
    || (sim.star?.alive ? sim.star : null)
    || sim.entities.filter(e => e.alive && e.kind === 'star').sort((a, b) => b.mass - a.mass)[0];
   if (target) {
    return detonateBody(target.id);
   }
   const tempStar = spawnSingleEntity('star-red', sim.barycenter.clone(), new THREE.Vector3(), { mass: 9.5, radius: 5.8, name: '临爆红巨星' });
   if (tempStar) return detonateBody(tempStar.id);
   return false;
  }

  if (id === 'comet-storm') {
   const centerAttr = sim.entities.filter(e => e.alive && (e.kind === 'bh' || e.kind === 'star')).sort((a, b) => b.mass - a.mass)[0];
   const targetPos = centerAttr ? centerAttr.pos : sim.barycenter;
   const baseAngle = rand() * Math.PI * 2;
   for (let i = 0; i < 8; i++) {
    const a = baseAngle + (i - 3.5) * 0.14;
    const dist = 84 + rand() * 24;
    const pos = new THREE.Vector3(targetPos.x + Math.cos(a) * dist, (rand() - 0.5) * 14, targetPos.z + Math.sin(a) * dist);
    const toTarget = targetPos.clone().sub(pos).normalize();
    const tang = new THREE.Vector3(-toTarget.z, 0, toTarget.x);
    const vel = toTarget.multiplyScalar(17 + rand() * 5).addScaledVector(tang, 6.5 + (rand() - 0.5) * 4);
    spawnSingleEntity('comet', pos, vel, { single: true, name: `潮汐彗星 #${i + 1}` });
   }
   showBanner('天象 · 彗星潮汐雨', '8 颗冰核彗星已从深空外缘扑向核心引力井！', 'tde');
   updateDockUI();
   return true;
  }

  if (id === 'summon-pulsar') {
   const a = rand() * Math.PI * 2;
   const pos = new THREE.Vector3(Math.cos(a) * 58, 7.5, Math.sin(a) * 58);
   const tang = new THREE.Vector3(-Math.sin(a), -0.14, Math.cos(a)).normalize();
   const vel = tang.multiplyScalar(13.5).addScaledVector(pos.clone().normalize(), -5.5);
   const psr = spawnSingleEntity('neutron', pos, vel, { mass: 2.5, radius: 1.4, name: `灯塔脉冲星 #${++typeCounters.psr || (typeCounters.psr = 1)}`, initialFlare: 1.2 });
   if (psr) selectEntity(psr);
   showBanner('天象 · 脉冲星灯塔', `${psr?.name || '脉冲星'} 正以双极光束斜切扫射星系`, 'gw');
   updateDockUI();
   return true;
  }

  if (id === 'anti-gravity') {
   if (config.gravityScale < 0) {
    setGravityScale(1.0);
    showBanner('引力恢复正常', '万有引力已恢复 1.0×，天体重新开始相互吸引', 'info');
   } else {
    setGravityScale(-1.2);
    applyBlastImpulse(sim.barycenter, 7.5, 140);
    spawnShockwave(sim.barycenter, { maxRadius: 68, flashSize: 28, dur: 2.6, colorA: [1.0, 0.86, 0.96], colorB: [0.85, 0.36, 1.0] });
    triggerGravityWave(sim.barycenter, 0.85);
   }
   return true;
  }

  if (id === 'big-bang') {
   stats.bigBangs++;
   const origin = (sim.entities.find(e => e.alive && e.kind === 'bh')?.pos || sim.barycenter || new THREE.Vector3()).clone();
   // Clear all old bodies & reset gravity
   selectEntity(null);
   followBody(null);
   config.gravityScale = 1.0;
   config.scenario = 'default';
   clearDynamicEntities();
   clearDebris();
   for (const e of sim.entities) {
    if (e.isOriginal && e.alive) hideEntityVisual(e);
   }
   voidPrompted = false;
   threeBodyActive = false;

   // Colossal polychromatic Big Bang dawn particles bursting outward beyond the newborn star's photosphere!
   for (let i = 0; i < 1400; i++) {
    const theta = rand() * Math.PI * 2;
    const u = rand() * 2 - 1;
    const s = Math.sqrt(Math.max(0, 1 - u * u));
    const dx = Math.cos(theta) * s, dy = u * 0.45, dz = Math.sin(theta) * s;
    const rOff = 6.4 + rand() * 8.5;
    const spd = 11 + Math.pow(rand(), 0.72) * 24;
    const swirl = 4.5 + rand() * 4.0;
    const tx = -Math.sin(theta), tz = Math.cos(theta);
    const band = i % 3;
    const col = band === 0 ? [0.55, 0.88, 1.0] : band === 1 ? [1.0, 0.78, 0.42] : [0.88, 0.56, 1.0];
    spawnDebris(
     origin.x + dx * rOff, origin.y + dy * rOff, origin.z + dz * rOff,
     dx * spd + tx * swirl, dy * spd, dz * spd + tz * swirl,
     col[0], col[1], col[2], 1.5 + rand() * 2.8, 0.88, 24 + rand() * 18, 1
    );
   }
   spawnShockwave(origin, { maxRadius: 88, flashSize: 56, dur: 3.6, colorA: [1.0, 0.96, 0.88], colorB: [0.46, 0.82, 1.0] });
   spawnShockwave(origin, { maxRadius: 68, flashSize: 42, dur: 2.9, colorA: [0.96, 0.80, 1.0], colorB: [0.76, 0.42, 1.0], tiltX: Math.PI * 0.3, tiltZ: 0.4 });
   spawnShockwave(origin, { maxRadius: 54, flashSize: 34, dur: 2.5, colorA: [1.0, 0.88, 0.56], colorB: [1.0, 0.46, 0.18], tiltX: Math.PI * 0.7, tiltZ: -0.5 });
   triggerGravityWave(origin, 1.25);
   bloomSurge = Math.min(0.55, bloomSurge + 0.38);
   rippleSurge = Math.min(1.0, rippleSurge + 0.85);
   triggerBulletTime(1.6, 0.22);

   // Birth a brand-new central star + 6 fresh orbiting proto-planets + 4 outer comets!
   const newStar = spawnSingleEntity('star-blue', origin, new THREE.Vector3(), { mass: 6.8, radius: 5.2, name: '创世主星', initialFlare: 1.8 });
   const G = Math.abs(gUnit());
   const protoDefs = [
    { type: 'rocky', r: 17, name: '新生熔岩星' },
    { type: 'rocky', r: 26, name: '新生海洋星' },
    { type: 'gas', r: 39, name: '新生环巨星' },
    { type: 'rocky', r: 50, name: '新生冰原星' },
    { type: 'gas', r: 64, name: '新生外巨星' },
    { type: 'rocky', r: 78, name: '新生边疆星' }
   ];
   protoDefs.forEach((pd, idx) => {
    const a = idx * 1.12 + rand() * 0.5;
    const p = origin.clone().add(new THREE.Vector3(Math.cos(a) * pd.r, (rand() - 0.5) * 2.2, Math.sin(a) * pd.r));
    const vOrb = Math.sqrt((G * newStar.mass) / pd.r);
    const v = new THREE.Vector3(-Math.sin(a) * vOrb, 0, Math.cos(a) * vOrb);
    spawnSingleEntity(pd.type, p, v, { name: pd.name });
   });
   for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    const p = origin.clone().add(new THREE.Vector3(Math.cos(a) * 90, (rand() - 0.5) * 6, Math.sin(a) * 90));
    const vOrb = Math.sqrt((G * newStar.mass) / 90) * 0.88;
    spawnSingleEntity('comet', p, new THREE.Vector3(-Math.sin(a) * vOrb, 0, Math.cos(a) * vOrb), { single: true });
   }

   setCameraView('overview');
   unlockEgg('big-bang', '奇点大爆炸重开宇宙：创世主星与全新六星原行星盘已诞生！');
   updateDockUI();
   return true;
  }

  return false;
 }

 function setTool(tool) {
  weaponControls.reset();
  closeDockPanels(dock);
  config.tool = tool === 'grab' ? 'grab' : tool === 'spawn' ? 'spawn' : 'orbit';
  if (config.tool === 'spawn') {
   config.showScenarios = false;
   config.showLaws = false;
  }
  if (config.tool !== 'grab' && drag.target) endDrag(false);
  if (config.tool !== 'spawn') {
   spawnDrag.active = false;
   spawnDrag.hoverValid = false;
   aimHud.hidden = true;
  }
  controls.enabled = !flycam.active;
  renderer.domElement.style.cursor = config.tool === 'grab' ? 'grab' : config.tool === 'spawn' ? 'crosshair' : '';
  updateDockUI();
 }

 function setSpawnType(typeId) {
  if (!SPAWN_CATALOG.some(c => c.id === typeId)) return;
  config.spawnType = typeId;
  weaponControls.reset();
  config.showScenarios = false;
  config.showLaws = false;
  if (config.tool !== 'spawn') config.tool = 'spawn';
  updateDockUI();
 }

 function setSpawnMode(mode) {
  config.spawnMode = mode === 'stationary' ? 'stationary' : mode === 'slingshot' ? 'slingshot' : 'orbit';
  updateDockUI();
 }

 function setSpawnRetrograde(on) {
  config.spawnRetrograde = !!on;
  updateDockUI();
 }

 function setSpawnY(y) {
  config.spawnY = THREE.MathUtils.clamp(Math.round(Number(y) || 0), -48, 48);
  updateDockUI();
 }

 function setSpeed(speed) {
  const s = Number(speed);
  if (!Number.isFinite(s) || s <= 0) config.timeScale = 0;
  else config.timeScale = THREE.MathUtils.clamp(s, 0.001, 1000);
  if (config.timeScale === 0 || config.timeScale <= 0.25) bulletTimer = 0;
  if (config.timeScale >= 200 && active) {
   unlockEgg('warp-drive', `时间流速跃迁至 ${Math.round(config.timeScale)}×，开启超光速级宇宙演化！`);
  }
  updateDockUI();
 }

 function setHudHidden(on) {
  config.hudHidden = !!on;
  document.body.dataset.sandboxHud = on ? 'hidden' : 'visible';
  dock.querySelector('#sb-hud-btn').setAttribute('aria-pressed', String(!!on));
  updateLabels(!on);
 }

 function setConservation(on) {
  config.conservation = !!on;
  if (sim) computeAccelerations(sim.entities, true);
  showBanner(on ? '物质与能量守恒已开启' : '守恒模式已关闭', on ? '撞击后真实碎块互引，余能入热库，残骸可重新凝结。' : '已有残骸继续演化；新的爆发采用轻量视觉。', 'info');
  updateDockUI();
 }

 function setBhMass(mass) {
  const m = Number(mass);
  if (!Number.isFinite(m) || m <= 0) return;
  config.bhMass = THREE.MathUtils.clamp(m, 0.1, 100000);
  if (sim?.bh?.alive) sim.bh.mass = config.bhMass;
  updateDockUI();
  updateInspectorUI();
 }

 function setGravityScale(scale) {
  const prev = config.gravityScale;
  const g = Number(scale);
  config.gravityScale = Number.isFinite(g) ? THREE.MathUtils.clamp(g, -50, 100) : 1.0;
  if (config.gravityScale < -0.05 && prev >= -0.05) {
   unlockEgg('anti-gravity', `引力已翻转至 ${config.gravityScale.toFixed(1)}×，整个星系进入斥力炸花态！`);
  }
  updateDockUI();
 }

 function setPlanetGravityBoost(mult) {
  const v = Number(mult);
  config.planetGravityBoost = Number.isFinite(v) ? THREE.MathUtils.clamp(v, 0, 500) : 1.0;
  if (sim) computeAccelerations(sim.entities, true);
  updateDockUI();
  updateInspectorUI();
 }

 function setOrbitSpread(spread) {
  const raw = Number(spread);
  const next = Number.isFinite(raw) && raw > 0 ? THREE.MathUtils.clamp(raw, 0.1, 20.0) : DEFAULT_ORBIT_SPREAD;
  const prev = sim?.spreadUsed || config.orbitSpread || 1.0;
  config.orbitSpread = next;
  if (active && sim && Math.abs(next - prev) > 0.005) {
   const ratio = next / prev;
   const invSqrt = 1 / Math.sqrt(ratio);
   const pivot = sim.barycenter.clone();
   const pVel = sim.baryVel.clone();
   for (const e of sim.entities) {
    if (!e.alive || e.pinned) continue;
    e.pos.sub(pivot).multiplyScalar(ratio).add(pivot);
    e.prevPos.copy(e.pos);
    e.vel.sub(pVel).multiplyScalar(invSqrt).add(pVel);
    if (e.isOriginal && e.visual) e.visual.history = [e.pos.clone()];
    else if (e.history) e.history = [e.pos.clone()];
   }
   sim.spreadUsed = next;
   computeAccelerations(sim.entities, true);
  }
  updateDockUI();
 }

 function setDrag(val) {
  config.drag = THREE.MathUtils.clamp(Number(val) || 0, 0, 1);
  updateDockUI();
 }

 function setCollisionMode(mode) {
  config.collisionMode = mode === 'accrete' ? 'accrete' : mode === 'elastic' ? 'elastic' : 'realistic';
  updateDockUI();
 }

 function setAllowBreakup(on) {
  config.allowBreakup = !!on;
  if (!config.allowBreakup && sim) {
   for (const e of sim.entities) {
    e.spinDamage = 0;
    e.tidalDamage = 0;
   }
  }
  updateDockUI();
  updateInspectorUI();
 }

 const MAX_REWIND_FRAMES = 8;
 const rewindHistory = [];
 let lastRewindStamp = -99;

 function buildSnapshotPayload(includeDust = true) {
  if (!active || !sim) return null;
  return {
   config: {
    bhMass: config.bhMass,
    gravityScale: config.gravityScale,
    planetGravityBoost: config.planetGravityBoost,
    orbitSpread: config.orbitSpread,
    drag: config.drag,
    collisionMode: config.collisionMode,
    allowBreakup: config.allowBreakup,
    conservation: config.conservation,
    timeScale: config.timeScale,
    scenario: config.scenario
   },
   spreadUsed: sim.spreadUsed,
   simTime, simAge, spawnCounter,
   conservationState: conservation.capture(),
   civilizationState: civilizations.serialize(),
   wondersState: (typeof wonders !== 'undefined' && wonders) ? wonders.capture() : null,
   eventLog: eventLog.map(event => ({ ...event })),
   tools: {
    portals: weapons.portals.map(p => ({
     pos: p.pos.toArray(),
     normal: p.normal.toArray(),
     quaternion: p.quaternion ? [p.quaternion.x, p.quaternion.y, p.quaternion.z, p.quaternion.w] : null,
     radius: p.radius || 5
    })),
    whiteHoles: (weapons.whiteHoles || []).map(w => ({
     pos: w.pos.toArray(),
     radius: w.radius || 4.6,
     strength: w.strength || 420
    })),
    particles: weapons.particles.map(p => ({ pos: p.pos.toArray(), vel: p.vel.toArray(), energy: p.energy, age: p.age }))
   },
   dust: includeDust ? {
    pos: Array.from(dPos),
    vel: Array.from(dVel),
    col: Array.from(dCol),
    size: Array.from(dSize),
    life: Array.from(dLife),
    maxLife: Array.from(dMaxLife),
    heat: Array.from(dHeat),
    kind: Array.from(dKind)
   } : null,
   entities: sim.entities.map(e => ({
    id: e.id,
    name: e.name,
    kind: e.kind,
    subType: e.subType,
    seed: e.seed,
    ecology: e.dynVisual?.ecology?.id,
    storedThermal: e.storedThermal,
    bindingEnergy: e.bindingEnergy,
    tempHold: e.tempHold,
    isOriginal: e.isOriginal,
    alive: e.alive,
    status: e.status,
    mass: e.mass,
    radius: e.radius,
    targetRadius: e.targetRadius,
    pos: [e.pos.x, e.pos.y, e.pos.z],
    vel: [e.vel.x, e.vel.y, e.vel.z],
    spinRate: e.spinRate || 0,
    spinAngle: e.spinAngle || 0,
    temperature: e.temperature || 280,
    lavaHeat: e.lavaHeat || 0,
    mergedCount: e.mergedCount || 0,
    noBreakup: !!e.noBreakup,
    pinned: !!e.pinned,
    isChthonian: !!e.isChthonian,
    isGasOrIce: !!e.isGasOrIce,
    impactRing: e.impactRing ? {
     color: [...e.impactRing.color],
     heat: e.impactRing.heat,
     density: e.impactRing.density,
     tiltX: e.impactRing.tiltX,
     tiltZ: e.impactRing.tiltZ
    } : null,
    colorHex: `#${e.color.getHexString()}`
   }))
  };
 }

 function validateSnapshotPayload(snap) {
  if (!snap || typeof snap !== 'object' || !Array.isArray(snap.entities) || !snap.config || typeof snap.config !== 'object') return false;
  for (const rec of snap.entities) {
   if (!rec || typeof rec !== 'object' || typeof rec.id !== 'string') return false;
   if (!rec.alive) continue;
   if (!Array.isArray(rec.pos) || rec.pos.length !== 3 || !rec.pos.every(Number.isFinite)) return false;
   if (!Array.isArray(rec.vel) || rec.vel.length !== 3 || !rec.vel.every(Number.isFinite)) return false;
   if (!Number.isFinite(rec.mass) || rec.mass <= 0 || !Number.isFinite(rec.radius) || rec.radius <= 0) return false;
  }
  return true;
 }

 function pushRewindPoint(force = false) {
  if (!active || !sim) return false;
  const now = performance.now() / 1000;
  if (!force && now - lastRewindStamp < 1.8) return false;
  const snap = buildSnapshotPayload(false);
  if (!snap) return false;
  rewindHistory.push(snap);
  if (rewindHistory.length > MAX_REWIND_FRAMES) rewindHistory.shift();
  lastRewindStamp = now;
  const btn = dock.querySelector('#sb-snap-rewind');
  if (btn) {
   btn.disabled = false;
   btn.textContent = `⟲ 回溯 (${rewindHistory.length})`;
  }
  return true;
 }

 function rewindSnapshot() {
  if (!active || !sim || rewindHistory.length === 0) {
   if (active) showBanner('暂无回溯记录', '黑匣子会在运行期间及重大灾变前自动留存历史状态', 'info');
   return false;
  }
  const prev = rewindHistory.pop();
  const ok = restoreSnapshot(prev, true);
  if (ok) {
   lastRewindStamp = performance.now() / 1000;
   showBanner('⟲ 黑匣子瞬时回溯', `已回到 T+${(prev.simTime || 0).toFixed(1)}s（剩余 ${rewindHistory.length} 帧可回溯）`, 'reset');
  }
  updateDockUI();
  return ok;
 }

 function saveSnapshot(silent = false) {
  const payload = buildSnapshotPayload(true);
  if (!payload) return false;
  savedSnapshot = payload;
  if (!silent) {
   try {
    const compact = { ...savedSnapshot, dust: null };
    localStorage.setItem('yaoguang_sandbox_snap_v1', JSON.stringify(compact));
   } catch {}
   showBanner('◎ 阵型快照已保存', `已定格 ${savedSnapshot.entities.filter(x => x.alive).length} 颗天体的坐标、速度、巨构与全部物理参数`, 'info');
  }
  updateDockUI();
  return true;
 }

 function exportSnapshotJson() {
  if (!active || !sim) return null;
  saveSnapshot(true);
  const payload = { version: 2, exportedAt: new Date().toISOString(), snapshot: { ...savedSnapshot, dust: null } };
  const json = JSON.stringify(payload, null, 2);
  try {
   const blob = new Blob([json], { type: 'application/json' });
   const url = URL.createObjectURL(blob);
   const a = document.createElement('a');
   a.href = url;
   a.download = `yaoguang-galaxy-snapshot-${Date.now()}.json`;
   document.body.append(a);
   a.click();
   a.remove();
   setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch {}
  showBanner('↓ 场景存档已导出', `已导出 ${savedSnapshot.entities.filter(x => x.alive).length} 颗天体的完整 JSON 存档`, 'info');
  return json;
 }

 function importSnapshotJson(rawText) {
  if (!active || !sim) return false;
  try {
   const parsed = typeof rawText === 'string' ? JSON.parse(rawText) : rawText;
   const snap = parsed?.snapshot || parsed;
   if (!validateSnapshotPayload(snap)) {
    showBanner('导入失败', 'JSON 存档格式或天体数值不合法，已保留当前宇宙', 'danger');
    return false;
   }
   const prevUserSlot = savedSnapshot;
   const ok = restoreSnapshot(snap, true);
   if (ok) {
    savedSnapshot = snap;
    updateDockUI();
    showBanner('↑ 场景存档已导入', `成功恢复 ${snap.entities.filter(x => x.alive).length} 颗天体与物理配置`, 'info');
   } else {
    savedSnapshot = prevUserSlot;
   }
   return ok;
  } catch {
   showBanner('导入失败', 'JSON 解析出错，请检查存档文件', 'danger');
   return false;
  }
 }

 function restoreSnapshot(privateSnapshot = null, silent = false) {
  const snap = privateSnapshot || savedSnapshot;
  if (!active || !validateSnapshotPayload(snap)) return false;
  Object.assign(config, snap.config);
  initSimulation(lastSimTimeFromHost, snap.spreadUsed);

  // Restore original bodies first
  for (const rec of snap.entities) {
   if (!rec.isOriginal) continue;
   const ent = sim.entities.find(x => x.id === rec.id);
   if (!ent) continue;
   if (!rec.alive) {
    hideEntityVisual(ent);
    ent.status = rec.status;
    continue;
   }
   ent.alive = true;
   ent.status = rec.status;
   ent.mass = rec.mass;
   ent.radius = rec.radius;
   ent.targetRadius = rec.targetRadius ?? rec.radius;
   ent.pos.set(...rec.pos);
   ent.prevPos.copy(ent.pos);
   ent.vel.set(...rec.vel);
   ent.spinRate = rec.spinRate ?? 0;
   ent.spinAngle = rec.spinAngle ?? 0;
   ent.temperature = rec.temperature ?? 280;
   ent.lavaHeat = rec.lavaHeat ?? 0;
   ent.mergedCount = rec.mergedCount ?? 0;
   ent.noBreakup = !!rec.noBreakup;
   ent.pinned = !!rec.pinned;
   ent.isChthonian = !!rec.isChthonian;
   if (rec.isGasOrIce !== undefined) ent.isGasOrIce = !!rec.isGasOrIce;
   if (ent.isChthonian) {
    ent.isGasOrIce = false;
    if (ent.body?.clouds) ent.body.clouds.visible = false;
    if (ent.body?.ring) ent.body.ring.visible = false;
   }
   ent.storedThermal = rec.storedThermal; ent.bindingEnergy = rec.bindingEnergy; ent.tempHold = rec.tempHold || 0;
   if (rec.impactRing) attachOrBoostDebrisRing(ent, { ...rec.impactRing, silent: true });
   ent.baseSpeed = ent.vel.length();
   ent.peakSpeed = ent.baseSpeed;
   if (ent.visual) ent.visual.history = [ent.pos.clone()];
  }

  // Recreate dynamic bodies
  for (const rec of snap.entities) {
   if (rec.isOriginal || !rec.alive) continue;
   const ent = spawnSingleEntity(rec.subType || 'rocky', new THREE.Vector3(...rec.pos), new THREE.Vector3(...rec.vel), {
    id: rec.id,
    name: rec.name,
    mass: rec.mass,
    radius: rec.radius,
    spinRate: rec.spinRate,
    temperature: rec.temperature,
    noBreakup: rec.noBreakup,
    pinned: rec.pinned,
    colorHex: rec.colorHex, seed: rec.seed, ecology: rec.ecology
   });
   if (ent) {
    ent.targetRadius = rec.targetRadius ?? rec.radius;
    ent.spinAngle = rec.spinAngle ?? 0;
    ent.lavaHeat = rec.lavaHeat ?? 0;
    ent.mergedCount = rec.mergedCount ?? 0;
    ent.isChthonian = !!rec.isChthonian;
    if (rec.isGasOrIce !== undefined) ent.isGasOrIce = !!rec.isGasOrIce;
    if (ent.isChthonian) {
     ent.isGasOrIce = false;
     if (ent.dynVisual?.clouds) ent.dynVisual.clouds.visible = false;
     if (ent.dynVisual?.ring) ent.dynVisual.ring.visible = false;
    }
    ent.storedThermal = rec.storedThermal; ent.bindingEnergy = rec.bindingEnergy; ent.tempHold = rec.tempHold || 0;
    if (rec.impactRing) attachOrBoostDebrisRing(ent, { ...rec.impactRing, silent: true });
   }
  }

  computeAccelerations(sim.entities, true);
  applyVisualPoses(0);
  updateDockUI();
  updateInspectorUI();
  simTime = snap.simTime ?? simTime; simAge = snap.simAge ?? simAge; spawnCounter = snap.spawnCounter ?? spawnCounter;
  if (snap.conservationState) {
   try { conservation.restore(snap.conservationState); } catch { conservation.reset(); }
  }
  if (snap.civilizationState) civilizations.restore(snap.civilizationState, sim.entities);
  if (snap.wondersState && typeof wonders !== 'undefined' && wonders) {
   wonders.restore(snap.wondersState, sim.entities);
  }
  if (snap.dust && Array.isArray(snap.dust.pos)) {
   dPos.set(snap.dust.pos);
   dVel.set(snap.dust.vel);
   if (snap.dust.col) dCol.set(snap.dust.col);
   if (snap.dust.size) dSize.set(snap.dust.size);
   dLife.set(snap.dust.life);
   dMaxLife.set(snap.dust.maxLife);
   dHeat.set(snap.dust.heat);
   if (snap.dust.kind) dKind.set(snap.dust.kind);
   dPosAttr.needsUpdate = true;
   dColAttr.needsUpdate = true;
   dSizeAttr.needsUpdate = true;
   dLifeAttr.needsUpdate = true;
   dHeatAttr.needsUpdate = true;
   let aliveDust = 0;
   for (let i = 0; i < MAX_DEBRIS; i++) if (dLife[i] > 0) aliveDust++;
   activeDebrisCount = aliveDust;
  }
  for (const portal of snap.tools?.portals || []) {
   if (!Array.isArray(portal.pos) || !Array.isArray(portal.normal)) continue;
   const q = Array.isArray(portal.quaternion) && portal.quaternion.length === 4
    ? new THREE.Quaternion(...portal.quaternion)
    : null;
   weapons.placePortal(new THREE.Vector3(...portal.pos), new THREE.Vector3(...portal.normal), {
    radius: Number.isFinite(portal.radius) && portal.radius > 0 ? portal.radius : 5,
    quaternion: q,
    silent: true
   });
  }
  for (const wh of snap.tools?.whiteHoles || []) {
   if (!Array.isArray(wh.pos) || wh.pos.length !== 3) continue;
   weapons.placeWhiteHole(new THREE.Vector3(...wh.pos), {
    radius: Number.isFinite(wh.radius) && wh.radius > 0 ? wh.radius : 4.6,
    strength: Number.isFinite(wh.strength) ? wh.strength : 420,
    silent: true
   });
  }
  for (const particle of snap.tools?.particles || []) {
   if (!Array.isArray(particle.pos) || !Array.isArray(particle.vel)) continue;
   weapons.launchParticle(new THREE.Vector3(...particle.pos), new THREE.Vector3(...particle.pos).add(new THREE.Vector3(...particle.vel)), { energy: particle.energy });
   const p = weapons.particles.at(-1);
   if (p) { p.vel.set(...particle.vel); p.age = particle.age || 0; }
  }
  eventLog.splice(0, eventLog.length, ...(snap.eventLog || [])); renderEventLogUI();
  applyVisualPoses(0); remnantDisplay.update();
  if (!silent) showBanner('↺ 已回滚阵型快照', `恢复 ${sim.entities.filter(e => e.alive).length} 颗天体与物理法则状态`, 'reset');
  return true;
 }

 function setOverlays(on) {
  config.overlays = !!on;
  updateDockUI();
 }

 function setAutoBulletTime(on) {
  config.autoBulletTime = !!on;
  if (!config.autoBulletTime) bulletTimer = 0;
  updateDockUI();
 }

 function setEntityMass(id, newMass) {
  if (!active || !sim) return false;
  const e = sim.entities.find(x => x.id === id && x.alive);
  if (!e) return false;
  const raw = Number(newMass);
  if (!Number.isFinite(raw) || raw <= 0) return false;
  const m = THREE.MathUtils.clamp(raw, 0.0001, 100000);
  e.mass = m;
  if (e.kind === 'bh') {
   e.targetRadius = baseBhRadius * bhVisualScale(m);
   if (e.id === (singularityDef?.id || 'guixu')) config.bhMass = m;
  } else if (e.kind === 'star') {
   e.targetRadius = THREE.MathUtils.clamp(STAR_RADIUS * Math.pow(m / STAR_MASS, 0.28), 2.4, 16.0);
  } else if (e.kind === 'planet') {
   e.targetRadius = THREE.MathUtils.clamp(e.baseRadius * Math.pow(m / Math.max(PLANET_MASSES[e.id] || 0.14, 0.04), 0.20), 0.9, 12.0);
  }
  checkMassCollapse(e);
  updateDockUI();
  updateInspectorUI();
  return true;
 }

 function setEntityRadius(id, newRadius) {
  if (!active || !sim) return false;
  const e = sim.entities.find(x => x.id === id && x.alive);
  if (!e) return false;
  const raw = Number(newRadius);
  if (!Number.isFinite(raw) || raw <= 0) return false;
  const r = THREE.MathUtils.clamp(raw, 0.15, 500);
  e.radius = r;
  e.targetRadius = r;
  updateInspectorUI();
  return true;
 }

 function setEntitySpeed(id, newSpeed) {
  if (!active || !sim) return false;
  const e = sim.entities.find(x => x.id === id && x.alive);
  if (!e) return false;
  const raw = Number(newSpeed);
  if (!Number.isFinite(raw)) return false;
  const s = THREE.MathUtils.clamp(raw, 0, 2000);
  if (s > 0.01) e.pinned = false;
  if (s <= 0.01) {
   e.vel.set(0, 0, 0);
  } else if (e.vel.lengthSq() > 1e-4) {
   e.vel.setLength(s);
  } else {
   const attr = dominantAttractorNear(e.pos, e, e.kind);
   const dir = attr ? circularVelocityAround(e.pos, attr, e.kind).sub(attr.vel) : new THREE.Vector3(1, 0, 0);
   if (dir.lengthSq() < 1e-4) dir.set(1, 0, 0);
   e.vel.copy(dir.normalize().multiplyScalar(s));
  }
  e.baseSpeed = e.vel.length();
  e.peakSpeed = e.baseSpeed;
  if (e.baseSpeed * 6.5 >= 1000) {
   spawnShockwave(e.pos, { maxRadius: Math.max(16, e.radius * 5), flashSize: 14, dur: 1.5, colorA: [0.68, 0.96, 1.0], colorB: [0.34, 0.72, 1.0] });
   unlockEgg('warp-drive', `${e.name} 突破 ${Math.round(e.baseSpeed * 6.5)} km/s 曲速破界速度！`);
  }
  updateInspectorUI();
  return true;
 }

 function setEntityPos(id, posArr) {
  if (!active || !sim || !Array.isArray(posArr) || posArr.length !== 3) return false;
  const e = sim.entities.find(x => x.id === id && x.alive);
  if (!e) return false;
  const [x, y, z] = posArr.map(Number);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return false;
  e.pos.set(
   THREE.MathUtils.clamp(x, -5000, 5000),
   THREE.MathUtils.clamp(y, -5000, 5000),
   THREE.MathUtils.clamp(z, -5000, 5000)
  );
  e.prevPos.copy(e.pos);
  resetTrailHistory(e);
  computeAccelerations(sim.entities, true);
  updateInspectorUI();
  return true;
 }

 function setEntityVel(id, velArr) {
  if (!active || !sim || !Array.isArray(velArr) || velArr.length !== 3) return false;
  const e = sim.entities.find(x => x.id === id && x.alive);
  if (!e) return false;
  const [vx, vy, vz] = velArr.map(Number);
  if (!Number.isFinite(vx) || !Number.isFinite(vy) || !Number.isFinite(vz)) return false;
  e.pinned = false;
  e.vel.set(
   THREE.MathUtils.clamp(vx, -2000, 2000),
   THREE.MathUtils.clamp(vy, -2000, 2000),
   THREE.MathUtils.clamp(vz, -2000, 2000)
  );
  e.baseSpeed = e.vel.length();
  e.peakSpeed = e.baseSpeed;
  if (e.baseSpeed * 6.5 >= 1000) {
   spawnShockwave(e.pos, { maxRadius: Math.max(16, e.radius * 5), flashSize: 14, dur: 1.5, colorA: [0.68, 0.96, 1.0], colorB: [0.34, 0.72, 1.0] });
   unlockEgg('warp-drive', `${e.name} 矢量速度突破 ${Math.round(e.baseSpeed * 6.5)} km/s 曲速破界！`);
  }
  computeAccelerations(sim.entities, true);
  updateInspectorUI();
  return true;
 }

 function setEntityStationary(id) {
  if (!active || !sim) return false;
  const e = sim.entities.find(x => x.id === id && x.alive);
  if (!e) return false;
  e.vel.set(0, 0, 0);
  e.baseSpeed = 0;
  e.peakSpeed = 0;
  updateInspectorUI();
  return true;
 }

 function setEntityCircularOrbit(id, retrograde = false) {
  if (!active || !sim) return false;
  const e = sim.entities.find(x => x.id === id && x.alive);
  if (!e) return false;
  e.pinned = false;
  let attr = dominantAttractorNear(e.pos, e, e.kind);
  if (!attr) return false;
  const homeStar = sim.star?.alive && sim.star !== e ? sim.star : sim.entities.find(x => x.alive && x.kind === 'star' && x !== e);
  const distRef = (homeStar || attr).pos.distanceTo(e.pos);
  let recalled = false;
  if (distRef > 220 && !isCompactKind(e.kind)) {
   recalled = true;
   if (homeStar) attr = homeStar;
   const rel = e.pos.clone().sub(attr.pos);
   let dirX = rel.x, dirZ = rel.z;
   const hLen = Math.hypot(dirX, dirZ);
   if (hLen < 1e-3) { dirX = 1; dirZ = 0; }
   else { dirX /= hLen; dirZ /= hLen; }
   const safeR = Math.max(82, 96 * Math.max(1, (config.orbitSpread || 1) * 0.56));
   e.pos.set(attr.pos.x + dirX * safeR, attr.pos.y, attr.pos.z + dirZ * safeR);
   e.prevPos.copy(e.pos);
   resetTrailHistory(e);
  }
  e.vel.copy(circularVelocityAround(e.pos, attr, e.kind, retrograde));
  e.baseSpeed = e.vel.length();
  e.peakSpeed = e.baseSpeed;
  if (recalled) {
   applyVisualPoses(0);
   followBody(e);
   showBanner('召回入轨', `${e.name} 已从深空召回并进入环绕 ${attr.name} 的稳定圆轨`, 'info');
  } else {
   showBanner('精准入轨', `${e.name} 已匹配环绕 ${attr.name} 的标准圆轨速度`, 'info');
  }
  updateInspectorUI();
  return true;
 }

 function reverseEntityOrbit(id) {
  if (!active || !sim) return false;
  const e = sim.entities.find(x => x.id === id && x.alive);
  if (!e) return false;
  e.pinned = false;
  const attr = dominantAttractorNear(e.pos, e, e.kind);
  if (attr) {
   e.vel.sub(attr.vel).negate().add(attr.vel);
  } else {
   e.vel.negate();
  }
  updateInspectorUI();
  return true;
 }

 function setEntitySpin(id, spinRate) {
  if (!active || !sim) return false;
  const e = sim.entities.find(x => x.id === id && x.alive);
  if (!e || e.kind === 'bh' || e.kind === 'probe') return false;
  const raw = Number(spinRate);
  if (!Number.isFinite(raw)) return false;
  e.spinRate = THREE.MathUtils.clamp(raw, -500, 500);
  const crit = criticalSpinFor(e);
  const ratio = Number.isFinite(crit) ? Math.abs(e.spinRate) / Math.max(crit, 0.05) : 0;
  const ob = Math.min(ratio, 1.38);
  e.oblateXZ = 1 + 0.30 * ob * ob;
  e.oblateY = 1 / (e.oblateXZ * e.oblateXZ);
  e._spinRatio = ratio;
  updateInspectorUI();
  return true;
 }

 function setEntityTemp(id, tempK) {
  if (!active || !sim) return false;
  const e = sim.entities.find(x => x.id === id && x.alive);
  if (!e) return false;
  const raw = Number(tempK);
  if (!Number.isFinite(raw)) return false;
  e.temperature = THREE.MathUtils.clamp(raw, 1, 100000);
  e.tempHold = 45;
  updateInspectorUI();
  return true;
 }

 function setEntityNoBreakup(id, on) {
  if (!active || !sim) return false;
  const e = sim.entities.find(x => x.id === id && x.alive);
  if (!e) return false;
  e.noBreakup = !!on;
  if (e.noBreakup) {
   e.spinDamage = 0;
   e.tidalDamage = 0;
  }
  updateInspectorUI();
  return true;
 }

 function setEntityPinned(id, on) {
  if (!active || !sim) return false;
  const e = sim.entities.find(x => x.id === id && x.alive);
  if (!e) return false;
  e.pinned = !!on;
  if (e.pinned) {
   e.vel.set(0, 0, 0);
   e.acc.set(0, 0, 0);
  }
  updateInspectorUI();
  return true;
 }

 function addEntityRing(id) {
  if (!active || !sim) return false;
  const e = sim.entities.find(x => x.id === id && x.alive);
  if (!e || e.kind === 'bh' || e.kind === 'probe') return false;
  const had = !!e.impactRing;
  attachOrBoostDebrisRing(e, { heat: 0.85, density: 0.86, silent: true });
  announceEvent(had ? '星环增密' : '碎屑星环注入', `${e.name} 赤道周围已${had ? '加厚炽热碎屑带' : '铺开持久旋转立体碎屑星环'}`, 'info', 0, e.id);
  checkLordOfRingsEgg(e);
  updateInspectorUI();
  return true;
 }

 function boostEntity(id, factor = 1.35) {
  if (!active || !sim) return false;
  const e = sim.entities.find(x => x.id === id && x.alive);
  if (!e) return false;
  e.pinned = false;
  e.vel.multiplyScalar(factor);
  if (e.vel.length() > 140) e.vel.setLength(140);
  updateInspectorUI();
  return true;
 }

 function deleteEntity(id) {
  if (!active || !sim) return false;
  const e = sim.entities.find(x => x.id === id && x.alive);
  if (!e) return false;
  const nm = e.name;
  hideEntityVisual(e);
  e.status = 'deleted';
  showBanner('已移除天体', `${nm} 已从当前沙盒移出`, 'info');
  updateDockUI();
  return true;
 }

 function enter(hostSimTime = lastSimTimeFromHost) {
  if (active) return;
  active = true;
  root.visible = true;
  dock.hidden = false;
  camBar.hidden = false;
  dynamicLabelsEl.hidden = false;
  compassEl.hidden = false;
  edgeMarkersEl.hidden = false;
  config.radarOpen = false;
  config.logOpen = false;
  document.body.dataset.sandbox = 'true';

  // Unlock responsive 3D space navigation & deep-space zoom range inside Sandbox
  savedControls = {
   enablePan: controls.enablePan,
   screenSpacePanning: controls.screenSpacePanning,
   rotateSpeed: controls.rotateSpeed,
   zoomSpeed: controls.zoomSpeed,
   panSpeed: controls.panSpeed,
   minDistance: controls.minDistance,
   maxDistance: controls.maxDistance,
   minPolarAngle: controls.minPolarAngle,
   maxPolarAngle: controls.maxPolarAngle,
   cameraFar: camera.far
  };
  controls.enablePan = true;
  controls.screenSpacePanning = true;
  controls.rotateSpeed = 0.85;
  controls.zoomSpeed = 1.35;
  controls.panSpeed = 1.45;
  controls.minDistance = 4;
  controls.maxDistance = 16000;
  controls.minPolarAngle = 0.04;
  controls.maxPolarAngle = Math.PI * 0.96;
  if (camera.far < 30000) {
   camera.far = 30000;
   camera.updateProjectionMatrix();
  }

  onEnter();
  initSimulation(hostSimTime);
  setCameraView('overview', true);
  updateCamBarUI();
  updateRadarUI();
  showBanner('宇宙演化器', '造物、抛掷与编排 · 空格暂停 · H 静看宇宙', 'info');
 }

 function reset(hostSimTime = lastSimTimeFromHost) {
  if (!active) return;
  if (sim && (simTime > 0.4 || sim.entities.some(e => !e.isOriginal && e.alive))) pushRewindPoint(true);
  if (flycam.active) setFlyMode(false);
  endDrag(false);
  spawnDrag.active = false;
  previewMarker.visible = false;
  config.scenario = 'default';
  initSimulation(hostSimTime);
 }

 function restoreObservatoryVisuals() {
  resetStellarLighting(lightPosition);
  for (const pv of planetVisuals) {
   const b = pv.body;
   if (b.surface.material.uniforms.uCivilization) b.surface.material.uniforms.uCivilization.value = observatoryCivilizations.get(b) || 0;
   b.root.visible = true;
   b.root.scale.set(1, 1, 1);
   b.root.quaternion.identity();
   b.surface.scale.setScalar(pv.baseRadius);
   if (b.clouds) {
    b.clouds.visible = true;
    b.clouds.scale.setScalar(pv.baseRadius * 1.012);
   }
   if (b.atmosphere) {
    b.atmosphere.rotation.z = 0;
    b.atmosphere.scale.setScalar(pv.baseRadius * 1.06);
   }
   if (b.ring) {
    b.ring.visible = true;
    b.ring.scale.setScalar(1);
   }
   for (const m of b.moons) m.mesh.visible = true;
   b.label.innerHTML = `${b.def.name} <small>${b.def.au.toFixed(2)} AU</small>`;
   pv.crust.mesh.visible = false;
   pv.trail.geometry.setDrawRange(0, 0);
  }
  if (star) {
   star.visible = true;
   star.position.set(0, 0, 0);
   star.scale.copy(baseStarScale);
  }
  if (corona) {
   corona.visible = true;
   corona.position.set(0, 0, 0);
   corona.scale.copy(baseCoronaScale);
   if (corona.material?.uniforms?.uCenter) corona.material.uniforms.uCenter.value.set(0, 0, 0);
   if (corona.material?.uniforms?.uRadii) corona.material.uniforms.uRadii.value.copy(baseStarScale);
  }
  if (halo) {
   halo.visible = true;
   halo.position.set(0, 0, 0);
  }
  if (blackHole) blackHole.root.visible = true;
  if (lightPosition) lightPosition.set(0, 0, 0);
  if (belt) belt.position.set(0, 0, 0);
  dust?.setGravity?.({ strength: 0 });
 }

 function exit() {
  if (!active) return;
  if (flycam.active) setFlyMode(false);
  if (typeof audio !== 'undefined' && audio) {
   audio.setEnabled(false);
   if (audioBtn) {
    audioBtn.setAttribute('aria-pressed', 'false');
    audioBtn.textContent = '♪ 音效';
   }
  }
  rewindHistory.length = 0;
  endDrag(false);
  spawnDrag.active = false;
  previewMarker.visible = false;
  keysHeld.clear();
  camAnim = null;
  followEntity = null;
  selectedEntity = null;
  active = false;
  setHudHidden(false);
  conservation.reset();
  weaponControls.reset(); weapons.reset(); strikes.reset(); civilizations.reset(); if (typeof wonders !== 'undefined' && wonders) wonders.reset();
  root.visible = false;
  rocheVeil.visible = false;
  hillSphereRing.visible = false;
  hoverRing.visible = false;
  selectRing.visible = false;
  spawnGhostRing.visible = false;
  spawnStem.visible = false;
  aimArrow.visible = false;
  previewLine.visible = false;
  pairTargetRing.visible = false;
  pairLinkLine.visible = false;
  pairPreviewLine.visible = false;
  pairState.pickingTarget = false;
  aimHud.hidden = true;
  closeDockPanels(dock);
  toggleEggPanel(false);
  config.tool = 'orbit';
  config.showScenarios = false;
  config.showLaws = false;
  config.bhMass = baseBhMass;
  config.gravityScale = 1.0;
  config.planetGravityBoost = 3.0;
  config.orbitSpread = DEFAULT_ORBIT_SPREAD;
  config.timeScale = 1.0;
  config.drag = 0;
  config.collisionMode = 'realistic';
  config.allowBreakup = true;
  config.conservation = false;
  config.overlays = false;
  config.scenario = 'default';
  dock.hidden = true;
  camBar.hidden = true;
  inspector.hidden = true;
  dynamicLabelsEl.hidden = true;
  compassEl.hidden = true;
  edgeMarkersEl.hidden = true;
  banner.hidden = true;
  banner.classList.remove('show');
  document.body.dataset.sandbox = 'false';
  renderer.domElement.style.cursor = '';

  // Restore exact Observatory OrbitControls limits & camera far plane
  if (savedControls) {
   controls.enablePan = savedControls.enablePan;
   controls.screenSpacePanning = savedControls.screenSpacePanning;
   controls.rotateSpeed = savedControls.rotateSpeed;
   controls.zoomSpeed = savedControls.zoomSpeed;
   controls.panSpeed = savedControls.panSpeed;
   controls.minDistance = savedControls.minDistance;
   controls.maxDistance = savedControls.maxDistance;
   controls.minPolarAngle = savedControls.minPolarAngle;
   controls.maxPolarAngle = savedControls.maxPolarAngle;
   if (savedControls.cameraFar && camera.far !== savedControls.cameraFar) {
    camera.far = savedControls.cameraFar;
    camera.updateProjectionMatrix();
   }
   savedControls = null;
  }

  clearDynamicEntities();
  clearDebris();
  for (const s of shocks) {
   s.active = false;
   s.ring.visible = false;
   s.flash.visible = false;
  }
  restoreObservatoryVisuals();
  sim = null;
  bulletTimer = 0;
  bloomSurge = 0;
  rippleSurge = 0;
  onExit();
 }

 function flingBody(id, posArr, velArr) {
  if (!active || !sim) return false;
  const entity = sim.entities.find(e => e.id === id);
  if (!entity || !entity.alive) return false;
  entity.pinned = false;
  if (Array.isArray(posArr) && posArr.length === 3) {
   entity.pos.set(posArr[0], posArr[1], posArr[2]);
   entity.prevPos.copy(entity.pos);
   const history = entity.isOriginal ? entity.visual?.history : entity.history;
   if (history) history.length = 0;
  }
  if (Array.isArray(velArr) && velArr.length === 3) {
   entity.vel.set(velArr[0], velArr[1], velArr[2]);
   entity.baseSpeed = entity.vel.length();
   entity.peakSpeed = entity.baseSpeed;
  }
  computeAccelerations(sim.entities, true);
  return true;
 }

 let telemetryTick = 0;
 function update({ dt = 0, hostSimTime = 0, paused = false, reducedMotion = false } = {}) {
  lastSimTimeFromHost = hostSimTime;
  if (!active || !sim) return;

  const dtReal = Math.min(dt || 0, 0.08);
  simAge += dtReal;

  let effectiveScale = config.timeScale;
  if (bulletTimer > 0) {
   bulletTimer = Math.max(0, bulletTimer - dtReal);
   const prog = 1 - bulletTimer / Math.max(bulletDuration, 0.01);
   const dip = prog < 0.7 ? bulletFloor : THREE.MathUtils.lerp(bulletFloor, 1.0, (prog - 0.7) / 0.3);
   effectiveScale *= dip;
  }

  // True 0.001x .. 1000x time scaling backed by adaptive Verlet substeps + CCD!
  const dtCap = effectiveScale > 100 ? 10.0 : 3.6;
  const dtSim = (!paused && !reducedMotion && effectiveScale > 0) ? Math.min(dtReal * effectiveScale, dtCap) : 0;
  const framePositions = dtSim > 0 ? new Map([...sim.entities,...conservation.fragments].map(e => [e,e.pos.clone()])) : null;
  if (dtSim > 0) {
   simTime += dtSim;
   const hostStep = config.conservation ? conservation.beginHostStep() : null;
   stepPhysics(dtSim);
   for (const e of sim.entities) if (e.alive && e.storedThermal != null) {
    const targetHeat = e.mass * .002 * equilibriumTempAt(e.pos, e);
    conservation.recordRadiation(Math.max(0,e.storedThermal-targetHeat) * (-Math.expm1(-.025*dtSim)),e);
   }
   if (hostStep) conservation.endHostStep(hostStep);
   conservation.step(dtSim);
  } else if (sim.bh?.alive) {
   sim.bh.mass = config.bhMass;
   sim.bh.radius = baseBhRadius * bhVisualScale(sim.bh.mass);
  }

  // Sync Dyson dimming onto live stars before lighting update
  if (typeof wonders !== 'undefined' && wonders) {
   for (const e of sim.entities) {
    if (e.alive && e.kind === 'star') e.dysonTransmission = wonders.getDysonTransmission(e.id);
    else if (e.dysonTransmission !== undefined) e.dysonTransmission = 1.0;
   }
  }
  bodyFactory.updateLighting(sim.entities, { referencePosition: controls.target });
  applyVisualPoses(dtReal);
  if (framePositions) for (const e of [...sim.entities,...conservation.fragments]) if (framePositions.has(e)) { if (!e.prevPos) e.prevPos = new THREE.Vector3(); e.prevPos.copy(framePositions.get(e)); }
  if(activeDebrisCount) {dustEntity.pos.set(0,0,0);dustEntity.vel.set(0,0,0);let count=0;for(let i=0;i<MAX_DEBRIS;i++)if(dLife[i]>0){dustEntity.pos.add(new THREE.Vector3(dPos[i*3],dPos[i*3+1],dPos[i*3+2]));count++;}if(count)dustEntity.pos.divideScalar(count);}
  weapons.update(dtSim, {remnants: conservation.fragments});
  if (typeof wonders !== 'undefined' && wonders) wonders.update(dtSim, dtReal);
  for(const e of [...sim.entities,dustEntity])if(e.dimensionState)for(const v of visualsFor(e))v.visible=false;
  strikes.update(dtSim);
  civilizations.update(dtSim, sim.entities);
  weaponControls.update();
  remnantDisplay.update();
  updateCameraMotion(dtReal);

  // Periodic black-box rewind checkpoint, dead dynamic entity GC & new wonder eggs
  if (dtSim > 0 && performance.now() / 1000 - lastRewindStamp >= 4.5) pushRewindPoint(false);
  if (telemetryTick % 30 === 0) {
   gcDeadDynamicEntities();
   if (!unlockedChallenges.has('dyson-ice-age') && typeof wonders !== 'undefined' && wonders) {
    const ws = wonders.getState();
    if (ws.dysonSwarms.some(d => d.progress >= 0.85 && !d.open)) {
     const chilled = sim.entities.find(e => e.alive && e.kind === 'planet' && (e.temperature || 280) <= 180);
     if (chilled) unlockEgg('dyson-ice-age', `戴森云遮蔽星光，${chilled.name} 降至 ${Math.round(chilled.temperature)} K 步入戴森冰河！`);
    }
   }
   if (!unlockedChallenges.has('night-lights')) {
    const civWorld = sim.entities.find(e => e.alive && (e.civilizationLevel || 0) >= 0.45);
    if (civWorld) unlockEgg('night-lights', `${civWorld.name} 在恒星宜居带内演化出可见的夜面文明微光！`);
   }
  }

  const mainBH = sim.bh?.alive ? sim.bh : sim.entities.find(e => e.alive && e.kind === 'bh');
  if (mainBH) {
   dust?.setGravity?.({
    origin: mainBH.pos,
    waveR: (simAge * 18) % 210,
    phase: simAge * 2.2,
    strength: 0.32 + Math.min(0.68, (mainBH.flare || 0) * 0.5)
   });
  }

  telemetryTick += dtReal;
  if (telemetryTick > 0.14) {
   telemetryTick = 0;
   updateDockUI();
   if (config.radarOpen) updateRadarUI();
   if (selectedEntity) updateInspectorUI();
  }
 }

 function getStats() {
  if (!sim) {
   return {
    active: false,
    alivePlanets: bodies.length,
    totalBodies: bodies.length + 2,
    aliveStars: 1,
    aliveBlackHoles: 1,
    aliveNeutronStars: 0,
    aliveWhiteDwarfs: 0,
    aliveMoons: 0,
    aliveProbes: 0,
    disrupted: 0,
    stellarTdes: 0,
    impacts: 0,
    mergers: 0,
    shatters: 0,
    vaporized: 0,
    supernovae: 0,
    typeIaSupernovae: 0,
    starMergers: 0,
    bhMergers: 0,
    kilonovae: 0,
    collapses: 0,
    slingshots: 0,
    spinBreakups: 0,
    elasticBounces: 0,
    ringsFormed: 0,
    shredded: 0,
    rewindDepth: 0,
    spawned: 0,
    activeDebris: 0,
    bhFlare: 0,
    starDisp: 0,
    bhDisp: 0,
    barycenterSpeed: 0,
    orbitSpread: config.orbitSpread,
    planetGravityBoost: config.planetGravityBoost,
    drag: config.drag,
    collisionMode: config.collisionMode,
    allowBreakup: config.allowBreakup,
    hasSnapshot: !!savedSnapshot,
    following: null,
    selectedId: null,
    enablePan: !!controls.enablePan,
    lastEvent: '',
    planets: [],
    entities: []
   };
  }
  const origPlanets = sim.entities.filter(e => e.isOriginal && e.kind === 'planet');
  return {
   active,
   simTime: +simTime.toFixed(2),
   timeScale: config.timeScale,
   alivePlanets: origPlanets.filter(p => p.alive).length,
   totalBodies: sim.entities.filter(e => e.alive).length,
   aliveStars: sim.entities.filter(e => e.alive && e.kind === 'star').length,
   aliveBlackHoles: sim.entities.filter(e => e.alive && e.kind === 'bh').length,
   aliveNeutronStars: sim.entities.filter(e => e.alive && e.kind === 'neutron').length,
   aliveWhiteDwarfs: sim.entities.filter(e => e.alive && e.kind === 'white-dwarf').length,
   aliveMoons: sim.entities.filter(e => e.alive && e.kind === 'moon').length,
   aliveProbes: sim.entities.filter(e => e.alive && e.kind === 'probe').length,
   disrupted: stats.disrupted,
   stellarTdes: stats.stellarTdes,
   impacts: stats.impacts,
   mergers: stats.mergers,
   shatters: stats.shatters,
   vaporized: stats.vaporized,
   supernovae: stats.supernovae,
   typeIaSupernovae: stats.typeIaSupernovae,
   starMergers: stats.starMergers,
   bhMergers: stats.bhMergers,
   kilonovae: stats.kilonovae,
   collapses: stats.collapses,
   slingshots: stats.slingshots,
   bigBangs: stats.bigBangs,
   spinBreakups: stats.spinBreakups,
   elasticBounces: stats.elasticBounces,
   grazingStrips: stats.grazingStrips,
   ringsFormed: stats.ringsFormed,
   shredded: stats.shredded,
   rewindDepth: rewindHistory.length,
   moonsBorn: stats.moonsBorn,
   chthonianStrips: stats.chthonianStrips,
   eventLogCount: eventLog.length,
   eventLog: eventLog.slice(0, 16),
   radarOpen: config.radarOpen,
   logOpen: config.logOpen,
   spawned: stats.spawned,
   scenario: config.scenario,
   orbitSpread: config.orbitSpread,
   planetGravityBoost: config.planetGravityBoost,
   drag: config.drag,
   collisionMode: config.collisionMode,
   allowBreakup: config.allowBreakup,
   spawnMode: config.spawnMode,
   hasSnapshot: !!savedSnapshot,
   unlockedEggs: [...unlockedEggs],
   eggCount: unlockedEggs.size,
   totalEggs: SANDBOX_EGGS.length,
   unlockedChallenges: [...unlockedChallenges],
   challengeCount: unlockedChallenges.size,
   totalChallenges: SANDBOX_WONDERS_CHALLENGES.length,
   threeBodyActive,
   antiGravityActive: config.gravityScale < 0,
   activeDebris: activeDebrisCount,
   conservationEnabled: config.conservation,
   conservation: conservation.stats(),
   fieldMass: sim.entities.filter(e => e.alive).reduce((m,e) => m + e.mass, 0) + conservation.stats().mass,
   hudHidden: config.hudHidden,
   weapons: weapons.stats(),
   civilizations: civilizations.getState(),
   bhFlare: +(sim.bh?.flare || 0).toFixed(3),
   starAlive: !!sim.star?.alive,
   bhAlive: !!sim.bh?.alive,
   starDisp: +sim.star.pos.distanceTo(sim.starInitPos).toFixed(3),
   bhDisp: +sim.bh.pos.distanceTo(sim.bhInitPos).toFixed(3),
   barycenterSpeed: +sim.barySpeed.toFixed(4),
   bhMass: +(sim.bh?.mass || config.bhMass).toFixed(2),
   rocheRadiusRef: +rocheRadiusFor(3.0, sim.bh?.mass || config.bhMass).toFixed(2),
   following: followEntity?.id || null,
   selectedId: selectedEntity?.id || null,
   enablePan: !!controls.enablePan,
   lastEvent: stats.lastEvent,
   lastEnergy1e32J: stats.lastEnergy1e32J,
   planets: origPlanets.map(p => ({
    id: p.id,
    name: p.name,
    alive: p.alive,
    status: p.status,
    radius: +p.radius.toFixed(3),
    mass: +p.mass.toFixed(3),
    mergedCount: p.mergedCount,
    lavaHeat: +p.lavaHeat.toFixed(3),
    tidalStress: +p.tidalStress.toFixed(3),
    spinRate: +(p.spinRate || 0).toFixed(3),
    spinRatio: +(p._spinRatio || 0).toFixed(2),
    temperature: Math.round(p.temperature || 280),
    noBreakup: !!p.noBreakup,
    pinned: !!p.pinned,
    hasImpactRing: !!p.impactRing,
    isChthonian: !!p.isChthonian,
    pos: [+p.pos.x.toFixed(2), +p.pos.y.toFixed(2), +p.pos.z.toFixed(2)]
   })),
   entities: sim.entities.filter(e => e.alive).map(e => ({
    id: e.id,
    name: e.name,
    kind: e.kind,
    subType: e.subType,
    mass: +e.mass.toFixed(3),
    radius: +e.radius.toFixed(3),
    speed: +e.vel.length().toFixed(2),
    escapeVel: +escapeVelocityFor(e).toFixed(2),
    spinRate: +(e.spinRate || 0).toFixed(3),
    criticalSpin: Number.isFinite(criticalSpinFor(e)) ? +criticalSpinFor(e).toFixed(3) : null,
    spinRatio: +(e._spinRatio || 0).toFixed(2),
    temperature: Math.round(e.temperature || 0),
    civilizationLevel: e.civilizationLevel || 0,
    dimensionState: e.dimensionState || null,
    portalTransits: e.portalTransits || 0,
    noBreakup: !!e.noBreakup,
    pinned: !!e.pinned,
    hasImpactRing: !!e.impactRing,
    isChthonian: !!e.isChthonian,
    pos: [+e.pos.x.toFixed(2), +e.pos.y.toFixed(2), +e.pos.z.toFixed(2)]
   }))
  };
 }

 const conservation = createConservationEngine({
  THREE, getG: gUnit,
  getPairGravityMult: (a,b) => a.cloud != null || b.cloud != null ? 1 : pairGravityMult(a.kind,b.kind),
  getSoftening: (a,b) => {
   if (a.cloud != null && b.cloud != null) return .08;
   if (a.cloud != null || b.cloud != null) return Math.max(.25,(a.radius+b.radius)*.28);
   return !isLightKind(a.kind)||!isLightKind(b.kind) ? (a.radius+b.radius)*.28+.95 : (a.radius+b.radius)*.20+.28;
  },
  getExternal: () => (sim?.entities || []).filter(e => e.alive && !e.dimensionState),
  onEvent: (title, detail, kind) => announceEvent(title, detail, kind),
  onAbsorb: body => { body.targetRadius = body.radius; if (body === sim?.bh) config.bhMass = body.mass; },
  onBirth: rec => {
   if (!sim || sim.entities.filter(e => e.alive && !e.isOriginal).length >= MAX_ALIVE_BODIES) return null;
   const born = spawnSingleEntity(rec.type, rec.pos, rec.vel, { mass: rec.mass, radius: rec.radius, temperature: rec.temperature, noBreakup: true, ecology: rec.type === 'rocky' ? 'lava' : undefined, name: '余烬 · 新生原星' });
   if (born) { born.storedThermal = rec.thermal; born.lavaHeat = 1; born.tempHold = 80; born.newbornAge = 0; attachOrBoostDebrisRing(born, {heat: .85, density: .5, silent: true}); }
   return born;
  }
 });
 const remnantDisplay = createRemnantDisplay({THREE, parent: root, engine: conservation, lighting: bodyFactory.lighting});

 const dustEntity={id:'visual-dust',name:'游离尘埃',kind:'dust',mass:0,radius:2,alive:true,pos:new THREE.Vector3(),vel:new THREE.Vector3()};
 function visualsFor(e) {
  if(e===dustEntity)return [debrisPoints];
  if(e.cloud!=null){
   if(!e.dimensionVisual)e.dimensionVisual=new THREE.Mesh(remnantDisplay.mesh.geometry,remnantDisplay.mesh.material);
   e.dimensionVisual.position.copy(e.pos);e.dimensionVisual.scale.setScalar(e.radius);e.dimensionVisual.updateMatrixWorld(true);return [e.dimensionVisual];
  }
  const list=e.dynVisual?[e.dynVisual.root]:e.body?[e.body.root,...e.body.moons.map(m=>m.mesh)]:e.id==='yaoguang'?[star,corona,halo]:e.kind==='bh'&&e.isOriginal?[blackHole.root]:[];
  if(e.impactRing?.mesh)list.push(e.impactRing.mesh);
  return list.filter(Boolean);
 }
 function capturePrivate() { return buildSnapshotPayload(true); }
 const audio=createSandboxAudio();
 const audioBtn=dock.querySelector('#sb-audio-btn');
 if(audioBtn){
  audioBtn.onclick=()=>{
   const on=audio.setEnabled(!audio.enabled);
   audioBtn.setAttribute('aria-pressed',String(on));
   audioBtn.textContent=on?'♪ 音效：开':'♪ 音效';
  };
 }
 const civilizations=createCivilizationEngine({getVisual:e=>e.dynVisual||e.body?.surface,getTemperature:e=>equilibriumTempAt(e.pos,e),getThreat:e=>weapons.isFoilThreatened(e),onEvent:(title,detail,kind)=>announceEvent(title,detail,kind)});
 const strikes=createStrikeController({THREE,parent:root,spawnDebris,spawnShockwave,detonate:id=>{audio.play('supernova',1.1);detonateBody(id);},onDisaster:(e,event)=>civilizations.notifyDisaster(e,event),onEvent:(title,detail,kind)=>announceEvent(title,detail,kind),getConservation:()=>config.conservation?conservation:null});
 const weapons=createSandboxWeapons({THREE,parent:root,camera,skyTexture:scene.background,getEntities:()=>[...(sim?.entities||[]),...(activeDebrisCount?[dustEntity]:[])],getVisuals:visualsFor,
  onStrike:(e,info)=>{audio.play('impact',1.0);strikes.strike(e,info);},onFlatten:e=>civilizations.notifyDisaster(e,{reason:'空间降维',instant:true}),
  onTransit:e=>{audio.play('wormhole',.8);if(e.dynVisual)e.dynVisual.root.position.copy(e.pos);if(e.body)e.body.root.position.copy(e.pos);},
  onWhiteHolePulse:(pos,radius)=>{
   for(let i=0;i<6;i++){
    const a=rand()*Math.PI*2,el=(rand()-.5)*Math.PI*.7,spd=24+rand()*28;
    const dx=Math.cos(a)*Math.cos(el),dy=Math.sin(el),dz=Math.sin(a)*Math.cos(el);
    spawnDebris(pos.x+dx*radius*.35,pos.y+dy*radius*.35,pos.z+dz*radius*.35,dx*spd,dy*spd,dz*spd,.62,.88,1,1.1+rand()*1.6,.92,1.6+rand()*1.4,1);
   }
  },
  capture:capturePrivate,restore:point=>restoreSnapshot(point,true),onEvent:(title,detail,kind)=>announceEvent(title,detail,kind)});
 const wonders = createSandboxWonders({
  THREE,
  parent: root,
  getEntities: () => sim?.entities || [],
  isLowPower: () => innerWidth <= 760 || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4),
  onEvent: (title, detail, kind) => announceEvent(title, detail, kind),
  onAudio: (kind, amp) => audio.play(kind, amp),
  onDysonCollapse: (starName, pos) => {
   for (let i = 0; i < 64; i++) {
    const a = rand() * Math.PI * 2, el = (rand() - 0.5) * Math.PI * 0.8, spd = 12 + rand() * 24;
    const dx = Math.cos(a) * Math.cos(el), dy = Math.sin(el), dz = Math.sin(a) * Math.cos(el);
    spawnDebris(pos.x + dx * 4, pos.y + dy * 4, pos.z + dz * 4, dx * spd, dy * spd, dz * spd, 1.0, 0.82, 0.36, 1.1 + rand() * 1.6, 0.9, 10 + rand() * 8, 1);
   }
   announceEvent('☉ 戴森云崩解', `${starName} 消亡，其巨型能源收集环阵在冲击中化作金色星尘！`, 'tde');
  }
 });

 let chronoMode = 'slow';
 const chronoModeBtn = dock.querySelector('#sb-chrono-mode');
 if (chronoModeBtn) {
  chronoModeBtn.onclick = () => {
   chronoMode = chronoMode === 'slow' ? 'fast' : 'slow';
   chronoModeBtn.dataset.mode = chronoMode;
   chronoModeBtn.textContent = chronoMode === 'fast' ? '◷ 时空场：加速 2.6×' : '◷ 时空场：减速 0.16×';
  };
 }

 function findDysonTarget(pickedEntity, clickPos) {
  if (pickedEntity?.alive && pickedEntity.kind === 'star') return pickedEntity;
  if (!sim) return null;
  let best = null, bestD = Infinity;
  for (const e of sim.entities) {
   if (!e.alive || e.kind !== 'star') continue;
   const d = clickPos ? e.pos.distanceTo(clickPos) : 0;
   if (d < bestD) { bestD = d; best = e; }
  }
  return best;
 }

 const weaponControls=createWeaponControls({THREE,parent:root,camera,canvas:renderer.domElement,pickEntity:pickSandboxEntity,rayToPlane,
  getTilt:()=>Number(dock.querySelector('#sb-foil-tilt').value),
  getChronoMode:()=>chronoMode,
  getDysonInfo:id=>wonders.getDysonInfo(id),
  launchParticle:(from,to,opts)=>{audio.play('particle',opts?.energy||1);return weapons.launchParticle(from,to,opts);},
  placeFoil:(pos,opts)=>{audio.play('foil',1);return weapons.placeFoil(pos,opts);},
  placePortal:(pos,n,opts)=>{audio.play('wormhole',.9);return weapons.placePortal(pos,n,opts);},
  placeWhiteHole:(pos,opts)=>{audio.play('whitehole',1);return weapons.placeWhiteHole(pos,opts);},
  deployDyson:(picked,pos)=>{
   const st = findDysonTarget(picked, pos);
   if (!st) { showBanner('未找到恒星', '请先在场内生成一颗恒星，再部署戴森云', 'info'); return null; }
   return wonders.deployDysonSwarm(st);
  },
  placeChrono:(pos,opts)=>wonders.placeChronoField(pos,opts),
  previewSlingshot:(anchor,vel)=>{
   const res = updateTrajectoryPreview(anchor, vel, null, 0.85, 'probe');
   return { impact: res.dangerHit, slingshot: res.isSlingshot, peakSpd: res.peakSpd };
  },
  clearSlingshotPreview:()=>{ previewLine.visible = false; previewMarker.visible = false; },
  launchSlingshot:(anchor,vel)=>{
   const p = spawnSingleEntity('probe', anchor, vel, { silent: false });
   if (p) {
    p.slingshotTracked = true;
    p.baseSpeed = Math.max(vel.length(), 1.2);
    audio.play('particle', 0.65);
    announceEvent('⌖ 引力弹弓发射', `${p.name} 以 ${Math.round(vel.length() * 6.5)} km/s 射入引力井！`, 'slingshot', 0, p.id);
   }
   return p;
  },
  onLaunch:()=>triggerBulletTime(.16,.35)});
 function setWeapon(weapon) {
  if(!['particle','foil','wormhole','whitehole','dyson','chrono','slingshot'].includes(weapon))return;
  closeDockPanels(dock);config.showScenarios=false;config.showLaws=false;endDrag(false);spawnDrag.active=false;spawnDrag.hoverValid=false;aimHud.hidden=true;
  config.tool='weapon';selectEntity(null);controls.enabled=!flycam.active;weaponControls.select(weapon);updateDockUI();
 }
 dock.querySelectorAll('[data-weapon]').forEach(button=>button.onclick=()=>setWeapon(button.dataset.weapon));
 dock.querySelector('#sb-restore-dimensions').onclick=()=>{ weapons.restoreDimensions(); wonders.clearChronoFields(); };

 // Hydrate last saved snapshot from localStorage if available
 try {
  const rawSaved = localStorage.getItem('yaoguang_sandbox_snap_v1');
  if (rawSaved && !savedSnapshot) {
   const parsed = JSON.parse(rawSaved);
   if (parsed && Array.isArray(parsed.entities) && parsed.config) savedSnapshot = parsed;
  }
 } catch {}

 const {triggerSupernovaAt, handleStarStarCollision, handleStellarTDE, handleBlackHoleMerger, handleKilonova, handleNeutronBlackHole, disruptPlanetTDE, handleElasticBounce, triggerTypeIaSupernova, triggerSpinBreakup, pairKeyFor, handleGrazingStrip, handlePlanetImpact, handleStellarImpact, checkMassCollapse, detonateBody, stepPhysics, stepDebris}=createSandboxDynamics({
  MAX_DEBRIS, THREE, announceEvent, applyBlastImpulse, attachOrBoostDebrisRing, baseBhRadius, bhVisualScale, computeAccelerations, condenseImpactMoonlet, config, criticalSpinFor, dColAttr, dHeat, dHeatAttr, dLife, dLifeAttr, dMaxLife, dPos, dPosAttr, dSizeAttr, dVel, drag, equilibriumTempAt, followBody, gUnit, hideEntityVisual, conservation, isCompactKind, isLightKind, pairCooldowns, rand, rocheRadiusFor, segmentMinDistSq, selectEntity, singularityDef, spawnDebris, spawnShockwave, spawnSingleEntity, stats, stellarRocheRadius, stripToChthonianCore, syncBhMassSliderBounds, triggerBulletTime, triggerGravityWave, triggerPhenomenon, typeCounters, unlockEgg, unlockedEggs, vA, vB, vC, vD, vUp,
  chronoScaleAt: pos => wonders.timeScaleAt(pos),
  hasChronoFields: () => wonders.hasChronoFields(),
  onBeforeCataclysm: () => pushRewindPoint(false),
  onPulsarBeamHit: (ns, target, intensity) => {
   audio.play('pulsar-beam', Math.min(1.2, 0.6 + intensity));
   civilizations.notifyDisaster(target, { reason: '脉冲星相对论喷流扫射', instant: false });
   announceEvent('✦ 脉冲星喷流扫射', `${ns.name} 相对论双极束流扫过 ${target.name}，表面骤热并受辐射压偏移`, 'tde', 0, target.id);
   unlockEgg('pulsar-beam', `${ns.name} 的相对论双极喷流扫过了 ${target.name}！`);
  },
  get active(){return active;}, set active(value){active=value;},
  get activeDebrisCount(){return activeDebrisCount;}, set activeDebrisCount(value){activeDebrisCount=value;},
  get bloomSurge(){return bloomSurge;}, set bloomSurge(value){bloomSurge=value;},
  get followEntity(){return followEntity;}, set followEntity(value){followEntity=value;},
  get rippleSurge(){return rippleSurge;}, set rippleSurge(value){rippleSurge=value;},
  get selectedEntity(){return selectedEntity;}, set selectedEntity(value){selectedEntity=value;},
  get sim(){return sim;}, set sim(value){sim=value;},
  get simTime(){return simTime;}, set simTime(value){simTime=value;},
  get threeBodyActive(){return threeBodyActive;}, set threeBodyActive(value){threeBodyActive=value;},
  get voidPrompted(){return voidPrompted;}, set voidPrompted(value){voidPrompted=value;}
 });

 return {
  get active() { return active; },
  get tool() { return config.tool; },
  get spawnType() { return config.spawnType; },
  get spawnMode() { return config.spawnMode; },
  get spawnRetrograde() { return config.spawnRetrograde; },
  get spawnY() { return config.spawnY; },
  get timeScale() { return config.timeScale; },
  get bhMass() { return sim?.bh?.alive ? sim.bh.mass : config.bhMass; },
  get gravityScale() { return config.gravityScale; },
  get planetGravityBoost() { return config.planetGravityBoost; },
  get orbitSpread() { return config.orbitSpread; },
  get drag() { return config.drag; },
  get collisionMode() { return config.collisionMode; },
  get allowBreakup() { return config.allowBreakup; },
  get overlays() { return config.overlays; },
  get autoBulletTime() { return config.autoBulletTime; },
  get starAlive() { return !active || !!sim?.star?.alive; },
  get blackHoleAlive() { return !active || !!sim?.bh?.alive; },
  get blackHolePosition() { return active && sim?.bh?.alive ? sim.bh.pos : null; },
  get blackHoleMassScale() { return active && sim?.bh?.alive ? bhVisualScale(sim.bh.mass) : 1; },
  get blackHoleGravityBoost() {
   if (!active || !sim?.bh?.alive) return 0;
   const massFactor = THREE.MathUtils.clamp((sim.bh.mass - 6) / 28, 0.15, 0.85);
   return Math.min(2.4, massFactor * 0.45 + (sim.bh.flare || 0));
  },
  get liveDistanceAu() {
   if (!active || !sim?.bh?.alive) return singularityDef?.au || 185;
   const ref = sim.star?.alive ? sim.star.pos : sim.barycenter;
   return Math.max(1.2, +(sim.bh.pos.distanceTo(ref) / 31.4 * 12).toFixed(1));
  },
  get bloomBoost() { return active ? bloomSurge : 0; },
  get rippleStrength() { return active ? rippleSurge : 0; },
  get followingId() { return followEntity?.id || null; },
  get selectedId() { return selectedEntity?.id || null; },
  get scenario() { return config.scenario; },
  get unlockedEggs() { return [...unlockedEggs]; },
  get unlockedChallenges() { return [...unlockedChallenges]; },
  isPlanetAlive(id) {
   if (!active || !sim) return true;
   const p = sim.entities.find(x => x.id === id);
   return p ? p.alive : true;
  },
  enter,
  exit,
  reset,
  update,
  updateLabels,
  setTool,
  setHudHidden,
  setConservation,
  setWeapon,
  fireParticle: (from,to,options) => weapons.launchParticle(new THREE.Vector3(...from), new THREE.Vector3(...to),options),
  placeFoil: (position,options) => weapons.placeFoil(new THREE.Vector3(...position),options),
  placePortal: (position,normal=[1,0,0]) => weapons.placePortal(new THREE.Vector3(...position),new THREE.Vector3(...normal)),
  deployDyson: (starId = null) => {
   const st = starId ? sim?.entities?.find(e => e.id === starId && e.alive) : findDysonTarget(null, new THREE.Vector3());
   return st ? wonders.deployDysonSwarm(st) : { ok: false };
  },
  placeChrono: (position, options) => wonders.placeChronoField(new THREE.Vector3(...position), options),
  setFlyMode,
  exportSnapshotJson,
  importSnapshotJson,
  rewind: rewindSnapshot,
  getRewindDepth: () => rewindHistory.length,
  toggleEggPanel,
  getWondersState: () => wonders.getState(),
  restoreDimensions: () => { weapons.restoreDimensions(); wonders.clearChronoFields(); },
  setSpawnType,
  setSpawnMode,
  setSpawnRetrograde,
  setSpawnY,
  setSpeed,
  setBhMass,
  setGravityScale,
  setPlanetGravityBoost,
  setOrbitSpread,
  setDrag,
  setCollisionMode,
  setAllowBreakup,
  saveSnapshot,
  restoreSnapshot,
  setOverlays,
  setAutoBulletTime,
  loadScenario,
  triggerPhenomenon,
  spawnBody,
  selectEntity,
  focusEntity,
  followBody,
  setRadarOpen,
  setLogOpen,
  setCameraView,
  setEntityMass,
  setEntityRadius,
  setEntitySpeed,
  setEntityPos,
  setEntityVel,
  setEntityStationary,
  setEntityCircularOrbit,
  reverseEntityOrbit,
  setEntitySpin,
  setEntityTemp,
  setEntityNoBreakup,
  setEntityPinned,
  addEntityRing,
  spawnMoonSystem,
  setPairTarget,
  setPairMode,
  commandPairCollide,
  commandPairEscape,
  commandPairMutualOrbit,
  commandPairSlingshot,
  boostEntity,
  detonateBody,
  deleteEntity,
  flingBody,
  stats: getStats
 };
}
