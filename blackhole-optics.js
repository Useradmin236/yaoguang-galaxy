// Shared, zero-build black-hole optics for Guixu and sandbox black holes.
// radius is the apparent dark-core radius in world units, not a solar mass.
// This is a Schwarzschild-inspired bent-ray proxy, not a Kerr geodesic solver.
// A single emitting flow produces the direct disk and both lensed images.
// No asset downloads, secondary scene renders, or CPU pixel readbacks.

export const BLACK_HOLE_OPTICS_TIERS = Object.freeze({
 full: Object.freeze({ steps: 72, octaves: 4, backgroundSize: 1024 }),
 balanced: Object.freeze({ steps: 48, octaves: 3, backgroundSize: 768 }),
 software: Object.freeze({ steps: 28, octaves: 2, backgroundSize: 384 })
});

const rendererProfiles = new WeakMap();

export function selectBlackHoleOpticsQuality(renderer, mobile = null) {
 let gpu = renderer && rendererProfiles.has(renderer) ? rendererProfiles.get(renderer) : null;
 if (gpu === null) {
  gpu = '';
  try {
   const gl = renderer?.getContext();
   const debug = gl?.getExtension('WEBGL_debug_renderer_info');
   if (debug) gpu = String(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL));
  } catch { /* A renderer without debug information still has a balanced tier. */ }
  if (renderer) rendererProfiles.set(renderer, gpu);
 }
 const handheld = mobile ?? (typeof matchMedia === 'function' &&
  (matchMedia('(max-width: 760px)').matches || matchMedia('(pointer: coarse)').matches));
 return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(gpu) ? 'software' :
  handheld || !gpu ? 'balanced' : 'full';
}

const FLOW_GLSL = `
float bhHash(vec3 p){
 p=fract(p*.1031);p+=dot(p,p.yzx+33.33);
 return fract((p.x+p.y)*p.z);
}
float bhNoise(vec3 p){
 vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(bhHash(i),bhHash(i+vec3(1,0,0)),f.x),
                mix(bhHash(i+vec3(0,1,0)),bhHash(i+vec3(1,1,0)),f.x),f.y),
            mix(mix(bhHash(i+vec3(0,0,1)),bhHash(i+vec3(1,0,1)),f.x),
                mix(bhHash(i+vec3(0,1,1)),bhHash(i+vec3(1,1,1)),f.x),f.y),f.z);
}
float bhTurbulence(vec3 p){
 float n=0.,a=.56;
 for(int j=0;j<4;j++){
  if(j>=uOctaves)break;
  n+=bhNoise(p)*a;p=p*2.07+vec3(7.3,13.1,3.9);a*=.48;
 }
 return n;
}
vec3 bhEddies(vec3 p,float age,float rate){
 float r=length(p.xz);
 // Spiral shear aligns plasma filaments along Keplerian flow without polar seams.
 float a=age*rate+uSeed+1.95/max(r,.9);
 mat2 spin=mat2(cos(a),-sin(a),sin(a),cos(a));
 vec3 q=vec3(spin*p.xz*1.08,p.y*4.2+uSeed*.17);
 float large=bhNoise(q*.82+vec3(0.,0.,age*.025));
 vec3 warp=vec3(large,bhNoise(q.yzx+4.7),bhNoise(q.zxy+11.3))-.5;
 // Higher-contrast filamentary shear + dark dust lanes for cosmic scale.
 float eddies=bhTurbulence(q*2.75+warp*1.85);
 float fine=bhNoise(q*6.2+warp*2.4);
 float filaments=mix(eddies,pow(clamp(fine,0.,1.),1.35),.34);
 float dust=smoothstep(.44,.76,bhNoise(q*1.65+warp*2.15));
 return vec3(large,filaments,dust);
}
// All images sample this same Cartesian, differentially rotating flow.
// No radial sine stripes or polar-coordinate seam at +/- pi.
vec4 bhPlasma(vec3 p,vec3 toObserver){
 float r=length(p.xz);
 float innerFade=smoothstep(1.26,1.62,r);
 float outerFade=1.-smoothstep(3.15,4.95,r);
 float edge=innerFade*outerFade;
 if(edge<.0005)return vec4(0.);
 float rate=.88/pow(max(r,1.28),1.5);
 float age=mod(uTime,24.),weight=pow(sin(age*.130899694),2.);
 vec3 flow=mix(bhEddies(p,mod(uTime+12.,24.),rate),bhEddies(p,age,rate),weight);
 float large=flow.x,eddies=flow.y,dust=flow.z;
 // Sharp, layered plasma wisps with inner ISCO ridge.
 float iscoRidge=exp(-pow((r-1.68)/.36,2.))*.62;
 float curls=smoothstep(.42,.80,eddies+large*.20);
 float flicker=.84+.16*sin(uTime*(.45+large*.6)+eddies*14.);
 float hotSpot=pow(max(curls,0.),2.6)*flicker;
 float density=edge*(.18+eddies*.82+hotSpot*.85+iscoRidge*.55)*(1.-dust*.72);
 float beta=.50*sqrt(1.45/max(r,1.45));
 vec3 tangent=vec3(-p.z,0.,p.x)/max(r,.001);
 float approach=dot(tangent,toObserver);
 float doppler=sqrt(1.-beta*beta)/max(1.-beta*approach,.28);
 float gravity=sqrt(max(1.-.3849/max(length(p),.4),.02));
 float frequency=doppler*gravity;
 float heat=pow(1.48/max(r,1.42),.78)*(1.+hotSpot*.34+iscoRidge*.35+uFlare*.14);
 vec3 deepRed=vec3(.34,.048,.012);
 vec3 amber=vec3(.98,.46,.12);
 vec3 goldWhite=vec3(1.,.86,.64);
 vec3 blueWhite=vec3(.82,.92,1.);
 vec3 warm=mix(deepRed,amber,clamp(heat*.95,0.,1.));
 warm=mix(warm,goldWhite,smoothstep(.65,1.25,heat));
 vec3 hot=mix(warm,blueWhite,.68*smoothstep(.98,1.42,frequency));
 hot=mix(hot,vec3(.97,.98,1.),hotSpot*.24);
 hot*=mix(vec3(1.),clamp(uPalette,vec3(.65),vec3(1.2)),.14);
 // Strong yet filmic relativistic beaming so approaching side blazes while receding side dims.
 float rawBeaming=clamp(pow(doppler,3.2)*gravity,.11,3.9);
 float beaming=rawBeaming/(1.+rawBeaming*.32);
 return vec4(hot*beaming*(.68+heat*.56)*(1.+uFlare*.62),density);
}
`;

const VERTEX_GLSL = `
varying vec2 vPlane;
void main(){
 vPlane=position.xy;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`;

const FRAGMENT_GLSL = `
precision highp float;
varying vec2 vPlane;
uniform float uTime,uSeed,uFlare,uHdr,uAngularSpan,uBackgroundReady,uBackgroundGain;
uniform int uSteps,uOctaves;
uniform vec3 uObserver,uRight,uUp,uPalette;
uniform vec2 uScreenCenter;
uniform float uScreenRadius;
uniform vec4 uCaptureRect;
uniform sampler2D uBackground;
${FLOW_GLSL}
void main(){
 float impact=length(vPlane);
 if(impact>5.45)discard;
 float pixel=max(fwidth(impact),.0001);
 vec2 dir2=impact>.0001?vPlane/impact:vec2(1.,0.);
 vec3 side=normalize(uRight*dir2.x+uUp*dir2.y);
 // Subtle Kerr-like D-shaped shadow asymmetry along the approaching tangent.
 float approach=dot(vec3(-side.z,0.,side.x),uObserver);
 float kerrShift=1.-.055*clamp(approach,-1.,1.);
 // u=1/r. Null-ray orbital equation u''+u=1.5*rs*u*u;
 // Rays with impact < 1 STILL march through the near foreground accretion disk
 // before plunging into the event horizon, eliminating the artificial "black ball" look.
 float b=max(impact*kerrShift,.02),u=1./24.;
 float velocity=sqrt(max(1./(b*b)-u*u+.3849*u*u*u,0.));
 float phi=asin(clamp(b/24.,0.,.95));
 float stepPhi=uAngularSpan/float(uSteps);
 vec3 prev=(uObserver*cos(phi)+side*sin(phi))/u;
 vec3 light=vec3(0.);
 float transmission=1.;
 float captured=0.;
 for(int i=0;i<72;i++){
  if(i>=uSteps||transmission<.015)break;
  float accel=-u+.57735*u*u;
  float midU=u+velocity*stepPhi*.5;
  float midV=velocity+accel*stepPhi*.5;
  u+=midV*stepPhi;
  velocity+=(-midU+.57735*midU*midU)*stepPhi;
  phi+=stepPhi;
  if(u>2.45){captured=1.;break;}
  if(u<1./26.)break;
  vec3 next=(uObserver*cos(phi)+side*sin(phi))/u;
  vec3 segment=next-prev;
  float distance=length(segment);
  float dy=segment.y;
  float closest=abs(dy)>.00001?clamp(-prev.y/dy,0.,1.):.5;
  vec3 p=mix(prev,next,closest);
  float r=length(p.xz),height=.055+r*.034;
  if(r>1.25&&r<4.95&&abs(p.y)<height*3.4){
   // Analytic vertical column prevents a thin flow falling between coarse steps.
   float column=exp(-pow(p.y/height,2.))*
    min(distance,height*1.77245/max(abs(dy)/max(distance,.0001),.022));
   vec4 plasma=bhPlasma(p,normalize(-segment));
   float absorption=1.-exp(-plasma.a*column*1.85);
   light+=transmission*plasma.rgb*absorption;
   transmission*=1.-absorption;
  }
  prev=next;
 }
 // Shadow mask comes from real ray capture + smooth critical-curve fallback, never a hard sphere cutout.
 float shadowEdge=1.-smoothstep(.94-pixel*2.,1.04+pixel*2.,b);
 float shadow=max(captured,shadowEdge);
 // Soft, organic relativistic photon glow blended into the inner accretion plasma (no hard geometric outline).
 float ringWidth=max(.032,pixel*2.2);
 float photonPrimary=exp(-pow((b-1.028)/ringWidth,2.));
 float photonHalo=exp(-pow((b-1.08)/(ringWidth*3.6),2.))*.34;
 float ringNoise=.68+.32*bhNoise(vec3(side*7.5+uTime*.024));
 float ringDoppler=.14+.86*smoothstep(-.65,.85,approach);
 vec3 ringColor=mix(vec3(.78,.28,.06),vec3(.84,.93,1.),smoothstep(-.1,.65,approach));
 float ringEnergy=(photonPrimary*.26+photonHalo*.45)*ringDoppler*ringNoise*(1.+uFlare*.35);
 light+=transmission*ringColor*ringEnergy;
 float diskAlpha=1.-transmission;
 float opacity=clamp(max(shadow,diskAlpha+transmission*ringEnergy*.38),0.,1.);
 // Map emission alone through Three's current output pipeline.
 gl_FragColor=vec4(light/max(opacity,.001)*mix(.86,1.,uHdr),opacity);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 if(uBackgroundReady>.5){
  vec2 screenDelta=gl_FragCoord.xy-uScreenCenter;
  float screenR=length(screenDelta)/max(uScreenRadius,1.);
  float lens=smoothstep(1.02,1.26,screenR)*(1.-smoothstep(2.55,3.55,screenR));
  float bend=.115*exp(-pow((screenR-1.50)/.76,2.));
  vec2 displaced=gl_FragCoord.xy-screenDelta/max(length(screenDelta),.001)*
   uScreenRadius*bend*uBackgroundGain;
  vec2 uv=(displaced-uCaptureRect.xy)/uCaptureRect.zw;
  vec2 margin=min(uv,1.-uv);
  float safe=smoothstep(0.,.06,min(margin.x,margin.y));
  lens*=safe*uBackgroundGain*(1.-shadow);
  vec2 inset=.5/uCaptureRect.zw;
  vec3 background=texture2D(uBackground,clamp(uv,inset,1.-inset)).rgb;
  float backgroundAlpha=(1.-opacity)*lens;
  float combined=opacity+backgroundAlpha;
  gl_FragColor.rgb=(gl_FragColor.rgb*opacity+background*backgroundAlpha)/max(combined,.001);
  gl_FragColor.a=combined;
 }
 if(gl_FragColor.a<.0005)discard;
}`;

/**
 * Reusable visual/material API. Add root to the scene/parent yourself.
 * update({time,camera?,radius?,flare?}) never changes root.position or tilt.
 * Camera is refreshed in onBeforeRender, including when simulation is paused.
 * setQuality('auto'|'full'|'balanced'|'software') sets a maximum sampling tier;
 * projected-size LOD can reduce it further. Geometry is owned by this component.
 * Dispose only this API; sandbox shared geometries are never used or disposed.
 */
export function createBlackHoleOptics({
 THREE, radius = 1, LOOK = {}, hdrBoost = { value: 0 }, seed = 0,
 quality = 'auto', tilt = .24, roll = -.18, pickData = null,
 background = true, renderer = null
}) {
 if (!THREE) throw new TypeError('createBlackHoleOptics requires THREE');
 if (quality !== 'auto' && !BLACK_HOLE_OPTICS_TIERS[quality]) throw new RangeError('Unknown black-hole quality');
 const root = new THREE.Group();
 root.name = 'Bent-ray black hole';
 const tiltGroup = new THREE.Group();
 tiltGroup.rotation.set(tilt, 0, roll);
 root.add(tiltGroup);
 const surface = new THREE.Mesh(new THREE.SphereGeometry(.85, 24, 16),
  new THREE.MeshBasicMaterial({ visible: false }));
 surface.name = 'Event horizon raycast core';
 const pickProxy = new THREE.Mesh(new THREE.SphereGeometry(2.4, 20, 12),
  new THREE.MeshBasicMaterial({ visible: false }));
 pickProxy.name = 'Black-hole selection proxy';
 if (pickData) {
  Object.assign(surface.userData, pickData);
  Object.assign(pickProxy.userData, pickData);
 }
 root.add(surface, pickProxy);

 const emptyTexture = new THREE.DataTexture(new Uint8Array(4), 1, 1);
 emptyTexture.needsUpdate = true;
 const uniforms = {
  uTime: { value: 0 }, uSeed: { value: Number(seed) || 0 }, uFlare: { value: 0 },
  uHdr: typeof hdrBoost === 'object' ? hdrBoost : { value: Number(hdrBoost) || 0 },
  uSteps: { value: 48 }, uOctaves: { value: 3 }, uAngularSpan: { value: 4.55 },
  uObserver: { value: new THREE.Vector3(0, .25, 1).normalize() },
  uRight: { value: new THREE.Vector3(1, 0, 0) },
  uUp: { value: new THREE.Vector3(0, 1, 0) },
  uPalette: { value: new THREE.Vector3(...(LOOK.palette || [1, 1, 1])) },
  uBackground: { value: emptyTexture }, uBackgroundReady: { value: 0 },
  uBackgroundGain: { value: background ? 1 : 0 },
  uScreenCenter: { value: new THREE.Vector2() }, uScreenRadius: { value: 1 },
  uCaptureRect: { value: new THREE.Vector4(0, 0, 1, 1) }
 };
 const material = new THREE.ShaderMaterial({
  name: 'Continuous bent-ray accretion flow', uniforms,
  vertexShader: VERTEX_GLSL, fragmentShader: FRAGMENT_GLSL,
  transparent: true, depthWrite: false, depthTest: true,
  blending: THREE.NormalBlending
 });
 const opticsMesh = new THREE.Mesh(new THREE.PlaneGeometry(11.6, 11.6), material);
 opticsMesh.name = 'Integrated accretion flow and photon images';
 opticsMesh.renderOrder = 7;
 // Billboard rotation is late-bound; use a rotation-invariant bounding sphere.
 opticsMesh.geometry.computeBoundingSphere();
 root.add(opticsMesh);

 const jetMaterial = new THREE.ShaderMaterial({
  uniforms: { uTime: uniforms.uTime, uFlare: uniforms.uFlare, uHdr: uniforms.uHdr },
  transparent: true, depthWrite: false, side: THREE.DoubleSide,
  blending: THREE.AdditiveBlending,
  vertexShader: `varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader: `
   varying vec2 vUv;uniform float uTime,uFlare,uHdr;
   void main(){
    float width=pow(max(sin(vUv.x*3.14159),0.),5.);
    float envelope=smoothstep(.02,.18,vUv.y)*pow(1.-vUv.y,3.);
    float flow=.78+.22*sin(vUv.y*19.-uTime*1.4);
    float alpha=width*envelope*flow*(.015+uFlare*.12);
    gl_FragColor=vec4(vec3(.48,.72,1.)*mix(.85,1.,uHdr),alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`
 });
 const jetGeometry = new THREE.CylinderGeometry(.30, .055, 7.2, 16, 1, true);
 jetGeometry.translate(0, 4.6, 0);
 const northJet = new THREE.Mesh(jetGeometry, jetMaterial);
 const southJet = new THREE.Mesh(jetGeometry, jetMaterial);
 southJet.rotation.x = Math.PI;
 tiltGroup.add(northJet, southJet);

 const center = new THREE.Vector3(), cameraPos = new THREE.Vector3(), viewCenter = new THREE.Vector3();
 const worldScale = new THREE.Vector3(), projected = new THREE.Vector3();
 const rootQuaternion = new THREE.Quaternion(), inverseRoot = new THREE.Quaternion();
 const diskQuaternion = new THREE.Quaternion(), inverseDisk = new THREE.Quaternion();
 const cameraQuaternion = new THREE.Quaternion(), basisQuaternion = new THREE.Quaternion();
 const viewport = new THREE.Vector4(), drawingSize = new THREE.Vector2(), copyOrigin = new THREE.Vector2();
 let requestedQuality = quality, activeQuality = 'balanced', currentRadius = 1;
 let snapshot = null, snapshotKey = '', disposed = false;

 function refreshCamera(camera) {
  if (!camera) return;
  root.updateWorldMatrix(true, true);
  camera.updateWorldMatrix(true, false);
  root.getWorldPosition(center);
  camera.getWorldPosition(cameraPos);
  root.getWorldQuaternion(rootQuaternion);
  camera.getWorldQuaternion(cameraQuaternion);
  inverseRoot.copy(rootQuaternion).invert();
  opticsMesh.quaternion.copy(inverseRoot).multiply(cameraQuaternion);
  opticsMesh.updateWorldMatrix(false, false);
  tiltGroup.getWorldQuaternion(diskQuaternion);
  inverseDisk.copy(diskQuaternion).invert();
  uniforms.uObserver.value.copy(cameraPos).sub(center);
  if (uniforms.uObserver.value.lengthSq() < 1e-10) {
   uniforms.uObserver.value.set(0, 0, 1).applyQuaternion(cameraQuaternion);
  }
  uniforms.uObserver.value.normalize().applyQuaternion(inverseDisk);
  // The orbital screen basis must be perpendicular to the observer, even when
  // the black hole lies off the optical axis. Keep camera roll continuous.
  basisQuaternion.copy(inverseDisk).multiply(cameraQuaternion);
  uniforms.uRight.value.set(1, 0, 0).applyQuaternion(basisQuaternion);
  const observer = uniforms.uObserver.value;
  uniforms.uRight.value.addScaledVector(observer, -uniforms.uRight.value.dot(observer));
  if (uniforms.uRight.value.lengthSq() < 1e-10) {
   uniforms.uRight.value.set(0, 1, 0).applyQuaternion(basisQuaternion).cross(observer);
  }
  uniforms.uRight.value.normalize();
  uniforms.uUp.value.crossVectors(observer, uniforms.uRight.value).normalize();
 }

 function projectedRadius(camera, viewHeight) {
  root.getWorldScale(worldScale);
  const r = Math.max(Math.abs(worldScale.x), Math.abs(worldScale.y), Math.abs(worldScale.z));
  const viewZ = viewCenter.copy(center).applyMatrix4(camera.matrixWorldInverse).z;
  if (camera.isOrthographicCamera) {
   return r * viewHeight * camera.zoom / Math.max(camera.top - camera.bottom, .001);
  }
  return r * viewHeight * camera.projectionMatrix.elements[5] / Math.max(-viewZ * 2, .001);
 }

 function samplingFor(renderer, pixels) {
  const ceiling = requestedQuality === 'auto' ? selectBlackHoleOpticsQuality(renderer) : requestedQuality;
  const tier = ceiling === 'software' || pixels < 12 ? 'software' :
   ceiling === 'balanced' || pixels < 36 ? 'balanced' : 'full';
  activeQuality = tier;
  const sampling = BLACK_HOLE_OPTICS_TIERS[tier];
  uniforms.uSteps.value = sampling.steps;
  uniforms.uOctaves.value = sampling.octaves;
  return sampling;
 }

 opticsMesh.onBeforeRender = (renderer, scene, camera) => {
  if (disposed) return;
  refreshCamera(camera);
  uniforms.uBackgroundReady.value = 0;
  renderer.getCurrentViewport(viewport);
  const pixels = projectedRadius(camera, viewport.w);
  const sampling = samplingFor(renderer, pixels);
  if (!background || pixels < 1.25 || !renderer.copyFramebufferToTexture) return;
  projected.copy(center).project(camera);
  if (projected.z < -1 || projected.z > 1) return;
  const target = renderer.getRenderTarget();
  // A multisampled FBO cannot be copied without resolving it. Its host may use
  // screenLens in a resolved post pass; the emitting optics continue normally.
  if (target?.samples > 0) return;
  renderer.getDrawingBufferSize(drawingSize);
  const fullWidth = target?.width ?? drawingSize.x;
  const fullHeight = target?.height ?? drawingSize.y;
  const x = viewport.x + (projected.x * .5 + .5) * viewport.z;
  const y = viewport.y + (projected.y * .5 + .5) * viewport.w;
  const extent = Math.min(Math.ceil(pixels * 3.6 + 3), sampling.backgroundSize / 2);
  // Bucket allocation sizes so a moving/zooming view does not recreate a GPU
  // texture for every one-pixel change in apparent radius. Copy stays in bounds.
  const bucket = sampling === BLACK_HOLE_OPTICS_TIERS.software ? 32 : 64;
  const size = Math.min(Math.ceil(extent * 2 / bucket) * bucket, sampling.backgroundSize);
  const width = Math.min(fullWidth, size), height = Math.min(fullHeight, size);
  const left = THREE.MathUtils.clamp(Math.floor(x - width / 2), 0, fullWidth - width);
  const bottom = THREE.MathUtils.clamp(Math.floor(y - height / 2), 0, fullHeight - height);
  if (width < 2 || height < 2) return;
  const type = target?.texture?.type ?? THREE.UnsignedByteType;
  const format = target?.texture?.format ?? THREE.RGBAFormat;
  const key = `${width}:${height}:${type}:${format}`;
  if (key !== snapshotKey) {
   snapshot?.dispose();
   snapshot = new THREE.FramebufferTexture(width, height);
   snapshot.type = type;
   snapshot.format = format;
   snapshot.minFilter = snapshot.magFilter = THREE.LinearFilter;
   snapshot.colorSpace = THREE.NoColorSpace;
   snapshotKey = key;
  }
  copyOrigin.set(left, bottom);
  renderer.copyFramebufferToTexture(snapshot, copyOrigin);
  uniforms.uBackground.value = snapshot;
  uniforms.uScreenCenter.value.set(x, y);
  uniforms.uScreenRadius.value = pixels;
  uniforms.uCaptureRect.value.set(left, bottom, width, height);
  uniforms.uBackgroundReady.value = 1;
 };

 function update({ time = 0, camera = null, radius: nextRadius, flare = 0 } = {}) {
  if (disposed) return;
  uniforms.uTime.value = Number.isFinite(time) ? time : 0;
  uniforms.uFlare.value = Number.isFinite(flare) ? THREE.MathUtils.clamp(flare, 0, 2) : 0;
  if (nextRadius !== undefined) {
   currentRadius = Number.isFinite(nextRadius) ? Math.max(.0001, nextRadius) : currentRadius;
   root.scale.setScalar(currentRadius);
  }
  if (camera) refreshCamera(camera);
 }

 function setQuality(next = 'auto') {
  if (next !== 'auto' && !BLACK_HOLE_OPTICS_TIERS[next]) throw new RangeError('Unknown black-hole quality');
  requestedQuality = next;
  samplingFor(renderer, Infinity);
 }

 function screenLens(camera) {
  const empty = { x: .5, y: .5, radius: 0, strength: 0, localBackground: false };
  if (!camera || disposed || !root.visible) return empty;
  refreshCamera(camera);
  projected.copy(center).project(camera);
  const x = projected.x * .5 + .5, y = projected.y * .5 + .5;
  if (projected.z < -1 || projected.z > 1 || x < -.25 || x > 1.25 || y < -.25 || y > 1.25) return empty;
  const r = THREE.MathUtils.clamp(projectedRadius(camera, 1), 0, .28);
  // Do not inflate a distant egg into a several-pixel, always-on lens.
  const presence = THREE.MathUtils.smoothstep(r, .00035, .003);
  const local = background && uniforms.uBackgroundReady.value > .5;
  const strength = local ? 0 : presence * (.16 + THREE.MathUtils.smoothstep(r, .012, .11) * .35);
  return { x, y, radius: r, strength, localBackground: local };
 }

 function dispose() {
  if (disposed) return;
  disposed = true;
  opticsMesh.onBeforeRender = () => {};
  root.removeFromParent();
  const geometries = new Set(), materials = new Set();
  root.traverse(object => {
   if (object.geometry) geometries.add(object.geometry);
   for (const mat of Array.isArray(object.material) ? object.material : [object.material]) {
    if (mat) materials.add(mat);
   }
  });
  geometries.forEach(geometry => geometry.dispose());
  materials.forEach(mat => mat.dispose());
  snapshot?.dispose();
  emptyTexture.dispose();
  uniforms.uBackgroundReady.value = 0;
 }

 update({ radius });
 setQuality(quality);
 return {
  root, tilt: tiltGroup, surface, pickProxy, opticsMesh, material, uniforms,
  colorHex: '#f2be7e', update, setQuality, screenLens, dispose,
  get quality() { return activeQuality; },
  get sampling() { return BLACK_HOLE_OPTICS_TIERS[activeQuality]; }
 };
}

/**
 * Injection adapter for createSandboxBodyFactory({blackHoleFactory}).
 * The current sandbox calls update(age, entity); update(entity, age, camera)
 * is also accepted for callers that already pass their camera explicitly.
 * lighting/lightPosition are intentionally unnecessary for emissive plasma.
 * Host integration:
 * blackHoleFactory: options => createSandboxBlackHoleVisual({...options, renderer})
 */
export function createSandboxBlackHoleVisual({
 THREE, seed = 0, radius = 1, hdrBoost = { value: 0 }, LOOK = {},
 renderer = null, camera = null, quality = 'auto', background = true,
 pickData = null
}) {
 const optics = createBlackHoleOptics({
  THREE, seed, radius, hdrBoost, LOOK, renderer, quality, background, pickData
 });
 return {
  root: optics.root,
  tilt: optics.tilt,
  surface: optics.surface,
  pickProxy: optics.pickProxy,
  colorHex: optics.colorHex,
  material: optics.material,
  uniforms: optics.uniforms,
  optics,
  update(entityOrAge, ageOrEntity, currentCamera = camera) {
   const legacyOrder = typeof entityOrAge === 'number';
   const entity = (legacyOrder ? ageOrEntity : entityOrAge) || {};
   const age = legacyOrder ? entityOrAge : ageOrEntity;
   optics.update({
    time: Number.isFinite(age) ? age : 0,
    radius: entity.radius,
    flare: entity.flare || 0,
    camera: currentCamera
   });
  },
  setQuality: optics.setQuality,
  screenLens: optics.screenLens,
  dispose: optics.dispose,
  get quality() { return optics.quality; },
  get sampling() { return optics.sampling; }
 };
}
