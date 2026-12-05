import * as THREE from 'three';
import {LOOK} from './looks.js';
import {ecologyForWorld} from './world-ecologies.js';
import {createStellarLighting,STELLAR_LIGHTING_GLSL} from './stellar-lighting.js';

const noise=`
float hash(vec3 p){p=fract(p*.3183099+vec3(.1,.2,.3));p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float noise3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*noise3(p);p=p*2.03+vec3(11.1,3.7,9.2);a*=.5;}return v;}
`;
const vertex=`varying vec3 vLocal,vNormal,vWorld;varying vec2 vUv;
void main(){vUv=uv;vLocal=position;vNormal=normalize((vec4(normalMatrix*normal,0.)*viewMatrix).xyz);vWorld=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);}`;
const surfaceVertex=`varying vec3 vLocal,vNormal,vWorld,vAxisX,vAxisY,vAxisZ;varying vec2 vUv;varying float vRadius;
void main(){vUv=uv;vLocal=position;vNormal=normalize((vec4(normalMatrix*normal,0.)*viewMatrix).xyz);vWorld=(modelMatrix*vec4(position,1.)).xyz;
vAxisX=modelMatrix[0].xyz;vAxisY=modelMatrix[1].xyz;vAxisZ=modelMatrix[2].xyz;vRadius=length(vAxisX);
gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);}`;

export const hdrBoost={value:0};
export const stellarLighting=createStellarLighting();
export function getStellarLighting(lightPosition){if(lightPosition)stellarLighting.uniforms.uPrimaryPosition.value=lightPosition;return stellarLighting;}
export function updateStellarLighting(sources,options){return stellarLighting.update(sources,options);}
export function resetStellarLighting(lightPosition){return stellarLighting.reset(lightPosition);}
const loader=new THREE.TextureLoader(),textures=new Map();
const fallback=(rgba)=>{const t=new THREE.DataTexture(new Uint8Array(rgba),1,1);t.needsUpdate=true;return t;};
const flatRelief=fallback([128,0,0,255]),flatMaterial=fallback([220,0,0,255]);
const textureFailures=new Set();
export function getTextureFailures(){return [...textureFailures];}
function texture(name,color=true){
 const key=`${name}:${color}`;if(textures.has(key))return textures.get(key);
 const t=loader.load('./vendor/textures/'+name,()=>{},undefined,()=>{textureFailures.add(name);console.warn('[world texture unavailable]',name);});
 t.colorSpace=color?THREE.SRGBColorSpace:THREE.NoColorSpace;t.wrapS=THREE.RepeatWrapping;t.wrapT=THREE.ClampToEdgeWrapping;t.anisotropy=8;
 textures.set(key,t);return t;
}
const cloudDensity=new WeakMap();
function densityUniform(def,ecology){let u=cloudDensity.get(def);if(!u){u={value:def.cloud??ecology.cloud??0};cloudDensity.set(def,u);}return u;}
const CITY={2:[.6,.66],5:[.85,.6],6:[.8,.62]};
const CLOUD_DRIFT=.004/(Math.PI*2),SHELL=1.035;
const resolve=(def)=>ecologyForWorld(def);
const lightUniforms=(lightPosition,options={})=>({...((options.lighting||getStellarLighting(lightPosition)).uniforms),uLight:{value:lightPosition}});
const dusk=`vec3 dusk(float sc){return mix(vec3(.42,.30,.85),vec3(1.,.50,.26),smoothstep(-.16,.08,sc));}`;
const sphereUv=`vec2 sphereUv(vec3 d){return vec2(atan(d.z,-d.x)*.159154943,1.-acos(clamp(d.y,-1.,1.))*.318309886);}`;

export function surfaceMaterial(def,lightPosition,options={}){
 const e=resolve(def),custom=!!def.id,city=custom&&CITY[def.kind]||(e.habitable?[.65,.64]:[0,1]);
 const u={...lightUniforms(lightPosition,options),uKind:{value:def.kind||0},uSeed:{value:def.seed||3},uTime:{value:0},uCloud:densityUniform(def,e),
  uRing:{value:def.ring??e.ring??0},uPalette:{value:new THREE.Vector3(...LOOK.palette)},uDiagram:{value:LOOK.diagram},uHdr:options.hdrBoost||hdrBoost,
  uMap:{value:texture(e.albedo)},uRelief:{value:e.relief?texture(e.relief,false):flatRelief},uMaterial:{value:e.material?texture(e.material,false):flatMaterial},
  uHasRelief:{value:e.relief?1:0},uHasMaterial:{value:e.material?1:0},uClouds:{value:e.clouds?texture(e.clouds,false):flatRelief},uHasCloud:{value:e.clouds?1:0},
  uDrift:{value:options.cloudDrift??CLOUD_DRIFT},uTint:{value:new THREE.Color(def.atmosphere??e.atmosphere??'#000000')},
  uAtmo:{value:(def.atmosphere??e.atmosphere)?1:0},uRough:{value:e.roughness},uMetal:{value:e.metalness},uIce:{value:e.ice},uBump:{value:e.bump},
  uGas:{value:e.family==='gas'?1:0},uEmission:{value:e.emission?e.emissionStrength||0:0},uCity:{value:city[0]},uCityLo:{value:city[1]},
  uCivilization:{value:def.civilization??(custom&&CITY[def.kind]?1:0)}};
 const mat=new THREE.ShaderMaterial({uniforms:u,vertexShader:surfaceVertex,fragmentShader:`
precision highp float;
varying vec3 vLocal,vNormal,vWorld,vAxisX,vAxisY,vAxisZ;varying vec2 vUv;varying float vRadius;
uniform sampler2D uMap,uRelief,uMaterial,uClouds;
uniform float uSeed,uTime,uCloud,uRing,uDiagram,uHdr,uHasRelief,uHasMaterial,uHasCloud,uDrift,uAtmo,uRough,uMetal,uIce,uBump,uGas,uEmission,uCity,uCityLo,uCivilization;
uniform vec3 uPalette,uTint;
${noise}
${STELLAR_LIGHTING_GLSL}
${sphereUv}
${dusk}
vec3 localDirection(vec3 d){return normalize(vec3(dot(d,vAxisX)/dot(vAxisX,vAxisX),dot(d,vAxisY)/dot(vAxisY,vAxisY),dot(d,vAxisZ)/dot(vAxisZ,vAxisZ)));}
void main(){
 vec3 p=normalize(vLocal);vec2 uv=vec2(vUv.x+uSeed*.031,vUv.y);
 // Authored geographic boundaries stay sharp; mipmaps handle distant filtering.
 vec3 color=texture2D(uMap,uv).rgb,data=texture2D(uRelief,uv).rgb,md=texture2D(uMaterial,uv).rgb;
 float water=data.g*uHasRelief;
 float rough=mix(uRough,md.r,uHasMaterial),metal=mix(uMetal,md.g,uHasMaterial),ice=mix(uIce,md.b,uHasMaterial);
 rough=mix(rough,.075,water);rough=clamp(rough,.075,.99);
 float height=mix(dot(color,vec3(.2126,.7152,.0722)),data.r,uHasRelief);
 // Sphere-space micro detail has neither a longitude seam nor stretched pole noise.
 float detail=1.-smoothstep(.003,.018,length(fwidth(p)));
 height+=(noise3(p*170.+uSeed)-.5)*.023*detail*(1.-water)*(1.-uGas);
 vec3 N=normalize(vNormal),Ng=N,V=normalize(cameraPosition-vWorld);
 vec3 dx=dFdx(vWorld),dy=dFdy(vWorld),r1=cross(dy,N),r2=cross(N,dx);float det=dot(dx,r1);
 vec3 grad=sign(det)*(dFdx(height)*r1+dFdy(height)*r2);
 if(abs(det)>.000000001)N=normalize(abs(det)*N-grad*vRadius*uBump*mix(1.,.05,uGas));
 vec3 lit=color*.024;float nightLight=0.,totalDay=0.;vec3 air=vec3(0.);
 for(int i=0;i<3;i++){
  if(i>=uStarCount)break;
  vec3 L=normalize(stellarPosition(i)-vWorld),radiance=stellarRadiance(i,vWorld);
  float ndl=max(dot(N,L),0.),sc=dot(Ng,L);totalDay+=ndl;
  nightLight+=smoothstep(-.12,.07,sc)*dot(radiance,vec3(.2126,.7152,.0722));
  float shadow=1.;vec3 Ll=localDirection(L);
  if(uRing>0.){
   float t=-p.y/(Ll.y+(Ll.y>=0.?.0001:-.0001));vec3 hit=p+Ll*t;float r=length(hit.xz);
   shadow*=1.-step(0.,t)*smoothstep(1.34,1.5,r)*(1.-smoothstep(2.18,2.38,r))*.48*uRing;
  }
  if(uHasCloud>.5){
   float facing=dot(p,Ll);vec3 pc=normalize(p+Ll*(.014/max(facing,.18)));
   vec2 d=sphereUv(pc)-sphereUv(p);d.x=fract(d.x+.5)-.5;
   vec2 cuv=vec2(vUv.x+d.x-uTime*uDrift+uSeed*.031,vUv.y+d.y);
   float c=texture2D(uClouds,cuv,1.).r;float cover=smoothstep(.16,.97,c)*min(uCloud*1.35,1.);
   shadow*=1.-cover*.64*smoothstep(-.05,.25,facing);
  }
  vec3 H=normalize(L+V);float ndv=max(dot(N,V),.001),ndh=max(dot(N,H),0.),vdh=max(dot(V,H),0.);
  float a=max(rough*rough,.018),a2=a*a,den=ndh*ndh*(a2-1.)+1.;
  float D=a2/(3.14159265*den*den+.00001),k=(rough+1.)*(rough+1.)*.125;
  float G=(ndl/(ndl*(1.-k)+k))*(ndv/(ndv*(1.-k)+k));
  vec3 F0=mix(vec3(mix(.035,.052,ice)),color,metal),F=F0+(1.-F0)*pow(1.-vdh,5.);
  vec3 spec=D*G*F/max(4.*ndl*ndv,.001);
  lit+=(color*(1.-metal*.88)*(1.-F)*pow(ndl,.88)+spec*ndl)*radiance*shadow;
  if(uAtmo>.5){
   float haze=1.-exp(-.065/(max(dot(Ng,V),0.)+.16)),sun=smoothstep(-.22,.45,sc);
   float warm=(1.-smoothstep(.02,.4,sc))*.65;
   air+=mix(uTint,dusk(sc)*dot(uTint,vec3(.3,.5,.2))*1.7,warm)*radiance*haze*sun*.48;
  }
 }
 lit+=air;
 if(uEmission>0.){
  float fissure=data.b,pulse=.91+.09*sin(uTime*1.9+fbm(p*9.)*12.);
  vec3 magma=mix(vec3(1.,.12,.008),vec3(1.,.72,.22),smoothstep(.45,.98,fissure));
  lit+=magma*fissure*uEmission*pulse*mix(.55,1.3,uHdr);
 }
 if(uCity>0.&&uCivilization>0.){
  float night=1.-smoothstep(.008,.15,nightLight),land=(1.-smoothstep(.2,.55,water))*(1.-smoothstep(.4,.85,ice));
  float shore=smoothstep(.03,.3,texture2D(uRelief,uv,4.5).g);
  float core=smoothstep(uCityLo,uCityLo+.12,fbm(p*7.+uSeed*1.37)+shore*.12);
  float towns=noise3(p*46.+uSeed*2.1),grain=noise3(p*170.-uSeed);
  float sharp=core*smoothstep(.45,.82,towns)*smoothstep(.55,.88,grain)*1.25+core*smoothstep(.66,.92,towns)*.22;
  lit+=vec3(1.,.62,.30)*mix(core*.04,sharp,detail)*land*night*uCity*uCivilization*mix(.5,1.25,uHdr);
 }
 lit*=uPalette;
 if(uDiagram>.5){
  float lum=dot(lit,vec3(.2126,.7152,.0722));lit=mix(lit,vec3(.52,.79,.98)*lum,.55);
  vec2 grid=abs(fract(vUv*vec2(24.,12.)-.5)-.5)/max(fwidth(vUv*vec2(24.,12.)),vec2(.0001));
  float line=1.-min(min(grid.x,grid.y),1.);lit+=vec3(.19,.36,.48)*line*.24*(.18+min(totalDay,1.));
 }
 gl_FragColor=vec4(lit,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`});mat.userData.ecologyId=e.id;return mat;
}

export function cloudMaterial(def,lightPosition,options={}){
 const e=resolve(def);
 return new THREE.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{...lightUniforms(lightPosition,options),uSeed:{value:def.seed||3},uDensity:densityUniform(def,e),
  uTint:{value:new THREE.Color(e.id==='desert-canyon'||e.id==='venus'?'#c6a68d':'#e8f3ff')},uHdr:options.hdrBoost||hdrBoost,uMap:{value:e.clouds?texture(e.clouds,false):flatRelief}},vertexShader:vertex,fragmentShader:`
 varying vec3 vLocal,vNormal,vWorld;varying vec2 vUv;uniform float uSeed,uDensity,uHdr;uniform vec3 uTint;uniform sampler2D uMap;
 ${STELLAR_LIGHTING_GLSL}
 void main(){
  float c=texture2D(uMap,vec2(vUv.x+uSeed*.031,vUv.y)).r,alpha=smoothstep(.16,.97,c)*min(uDensity*1.35,1.);
  if(alpha<.002)discard;vec3 illumination=vec3(.025),N=normalize(vNormal),V=normalize(cameraPosition-vWorld);
  for(int i=0;i<3;i++){if(i>=uStarCount)break;vec3 L=normalize(stellarPosition(i)-vWorld);
   float day=max(dot(N,L),0.),forward=pow(max(dot(-V,L),0.),7.)*.14;
   illumination+=stellarRadiance(i,vWorld)*(day*1.08+forward*smoothstep(-.15,.25,dot(N,L)));
  }
  gl_FragColor=vec4(uTint*illumination,alpha*.67);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
 }`});
}

const atmosphereVertex=`varying vec3 vWorld,vCenter;varying float vRadius;
void main(){vWorld=(modelMatrix*vec4(position,1.)).xyz;vCenter=(modelMatrix*vec4(0.,0.,0.,1.)).xyz;vRadius=length(modelMatrix[0].xyz);gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);}`;
export function atmosphereMaterial(color,lightPosition,shell=SHELL,options={}){
 return new THREE.ShaderMaterial({side:THREE.BackSide,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
  uniforms:{...lightUniforms(lightPosition,options),uTint:{value:new THREE.Color(color)},uHdr:options.hdrBoost||hdrBoost,uShell:{value:shell}},vertexShader:atmosphereVertex,fragmentShader:`
 varying vec3 vWorld,vCenter;varying float vRadius;uniform vec3 uTint;uniform float uHdr,uShell;
 ${STELLAR_LIGHTING_GLSL}
 ${dusk}
 void main(){
  vec3 ro=cameraPosition,rd=normalize(vWorld-ro),oc=ro-vCenter;float Ra=vRadius,Rp=Ra/uShell,shell=Ra-Rp;
  float b=dot(oc,rd),c=dot(oc,oc),h=b*b-(c-Ra*Ra);if(h<=0.)discard;h=sqrt(h);
  float t0=max(-b-h,0.),t1=-b+h,hp=b*b-(c-Rp*Rp);
  if(hp>0.){float tp=-b-sqrt(hp);if(tp>0.)t1=min(t1,tp);}if(t1<=t0)discard;
  float dt=(t1-t0)/8.;vec3 col=vec3(0.);
  for(int i=0;i<3;i++){
   if(i>=uStarCount)break;vec3 L=normalize(stellarPosition(i)-vCenter),radiance=stellarRadiance(i,vCenter);
   float mu=dot(rd,L),phase=.75*(1.+mu*mu)+.35*pow(max(mu,0.),8.);
   for(int j=0;j<8;j++){
    vec3 s=oc+rd*(t0+(float(j)+.5)*dt);float r=length(s),dens=exp(-clamp((r-Rp)/shell,0.,1.)*3.2),sc=dot(s/r,L);
    float sun=smoothstep(-.24,.12,sc),warm=1.-smoothstep(.02,.4,sc);
    vec3 tint=uTint*(1.-warm*.7)+dusk(sc)*dot(uTint,vec3(.3,.5,.2))*warm*1.5;
    col+=tint*dens*sun*dt/(Ra*.42)*phase*radiance;
   }
  }
  col*=mix(.95,1.4,uHdr);col=mix(col/(1.+col*.6),col,uHdr);
  gl_FragColor=vec4(col,1.);
  #include <colorspace_fragment>
 }`});
}

// A neutral metallic / photovoltaic material using the same stellar uniforms.
// No scene PointLights or environment download is required for the probe.
export function probeMaterial(finish,lightPosition,options={}){
 return new THREE.ShaderMaterial({uniforms:{...lightUniforms(lightPosition,options),uFinish:{value:finish==='foil'?1:finish==='solar'?2:0}},vertexShader:vertex,fragmentShader:`
 varying vec3 vLocal,vNormal,vWorld;varying vec2 vUv;uniform float uFinish;
 ${noise}
 ${STELLAR_LIGHTING_GLSL}
 void main(){
  vec3 N=normalize(vNormal),V=normalize(cameraPosition-vWorld),p=vLocal,base=vec3(.45,.51,.58);float rough=.25;
  if(uFinish>.5&&uFinish<1.5){
   float folds=sin(p.x*44.+noise3(p*16.)*4.)*sin(p.y*37.+p.z*9.);
   base=mix(vec3(.28,.12,.018),vec3(.82,.51,.09),folds*.5+.5);rough=.2+abs(folds)*.19;
   vec3 dx=dFdx(vWorld),dy=dFdy(vWorld),r1=cross(dy,N),r2=cross(N,dx);float det=dot(dx,r1);
   vec3 grad=sign(det)*(dFdx(folds)*r1+dFdy(folds)*r2);
   if(abs(det)>.00000001)N=normalize(abs(det)*N-grad*.008);
  }else if(uFinish>1.5){
   vec2 cells=vUv*vec2(14.,6.);vec2 g=abs(fract(cells)-.5),aa=fwidth(cells);
   float grid=max(smoothstep(.46-aa.x,.48+aa.x,g.x),smoothstep(.45-aa.y,.49+aa.y,g.y));
   float traces=.5+.5*sin(vUv.y*640.);base=mix(vec3(.008,.035,.14)*(1.+traces*.12),vec3(.27,.42,.61),grid*.8);rough=.16;
  }else base*=.94+.06*sin(p.z*240.);
  vec3 col=base*.075+vec3(.014,.026,.042)*pow(1.-max(dot(N,V),0.),3.);
  for(int i=0;i<3;i++){if(i>=uStarCount)break;vec3 L=normalize(stellarPosition(i)-vWorld),H=normalize(L+V),radiance=stellarRadiance(i,vWorld);
   float diffuse=max(dot(N,L),0.),spec=pow(max(dot(N,H),0.),mix(160.,24.,rough));
   col+=(base*diffuse*.65+mix(vec3(.64,.72,.81),base,.6)*spec*1.8)*radiance;
  }
  gl_FragColor=vec4(col,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
 }`});
}

export function ringMaterial(radius,strength,lightPosition,options={}){
 return new THREE.ShaderMaterial({side:THREE.DoubleSide,transparent:true,depthWrite:false,
  uniforms:{...lightUniforms(lightPosition,options),uRadius:{value:radius},uWorldRadius:{value:radius},uStrength:{value:strength},uCenter:{value:new THREE.Vector3()},uMap:{value:texture('2k_saturn_ring_alpha.webp')}},vertexShader:vertex,fragmentShader:`
 varying vec3 vLocal,vWorld,vNormal;uniform float uRadius,uWorldRadius,uStrength;uniform vec3 uCenter;uniform sampler2D uMap;
 ${STELLAR_LIGHTING_GLSL}
 void main(){
  float r=length(vLocal.xy)/uRadius;vec4 ring=texture2D(uMap,vec2((r-1.28)/1.15,.5));float alpha=(.2+ring.a*.7)*uStrength;
  alpha*=smoothstep(1.28,1.43,r)*(1.-smoothstep(2.28,2.43,r));alpha*=1.-.92*exp(-pow((r-1.91)*66.,2.));alpha*=1.-.5*exp(-pow((r-2.15)*95.,2.));
  vec3 illumination=vec3(.035);
  for(int i=0;i<3;i++){if(i>=uStarCount)break;vec3 L=normalize(stellarPosition(i)-vWorld),rel=vWorld-uCenter;float t=dot(-rel,L);
   float closest=length(rel+L*max(t,0.)),shadow=mix(.07,1.,smoothstep(uWorldRadius*.96,uWorldRadius*1.035,closest));
   illumination+=(.3+.7*abs(dot(normalize(vNormal),L)))*shadow*stellarRadiance(i,vWorld);
  }
  gl_FragColor=vec4((ring.rgb*.77+vec3(.1))*illumination,alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
 }`});
}

export function starMaterial(){return new THREE.ShaderMaterial({uniforms:{uTime:{value:0},uHdr:hdrBoost},vertexShader:vertex,fragmentShader:`varying vec3 vLocal;varying vec3 vNormal;varying vec3 vWorld;uniform float uTime,uHdr;${noise}
void main(){
 vec3 p=normalize(vLocal);float t=uTime*.009;
 // A B-type photosphere reads as blue-white light. Broad cloud-shaped
 // contrast would instead make it resemble another cool planetary surface.
 vec3 drift=vec3(t,-t*.28,t*.17);
 vec3 flow=vec3(noise3(p*4.+drift),noise3(p*4.+drift+17.),noise3(p*4.+drift-11.))-.5;
 vec3 q=p+flow*.065;
 float cells=noise3(q*52.+drift*1.7);
 float fine=noise3(q*113.-drift*.6);
 float currents=fbm(q*12.+drift*.4);
 float detail=1.-smoothstep(.018,.065,max(length(dFdx(p)),length(dFdy(p))));
 float textureLight=(cells-.5)*.17+(fine-.5)*.045;
 float mu=max(dot(normalize(vNormal),normalize(cameraPosition-vWorld)),0.);
 float limb=pow(mu,.72);
 vec3 color=mix(vec3(.07,.28,.78),vec3(.37,.78,1.50),limb);
 color*=.96+((currents-.5)*.22+textureLight*detail)*mix(1.,2.1,uHdr);
 float brightCell=smoothstep(.54,.76,cells)*detail;
 color+=vec3(.025,.04,.055)*brightCell*limb;
 // HDR path: the photosphere exceeds 1.0 so the bloom pass turns the disc
 // into a light source; tone mapping happens later in the output pass.
 color*=mix(1.,1.3,uHdr);
 gl_FragColor=vec4(color,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`});}

export function coronaMaterial(){return new THREE.ShaderMaterial({side:THREE.BackSide,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,uniforms:{uTime:{value:0},uHdr:hdrBoost,uCenter:{value:new THREE.Vector3(0,0,0)},uRadii:{value:new THREE.Vector3(5.1,4.85,5.1)}},vertexShader:vertex,fragmentShader:`
varying vec3 vLocal;varying vec3 vNormal;varying vec3 vWorld;uniform float uTime,uHdr;uniform vec3 uCenter,uRadii;${noise}
void main(){
 vec3 p=normalize(vLocal),viewDirection=normalize(vWorld-cameraPosition);
 // Distance to the actual oblate photosphere in ray space keeps the inner
 // corona attached to the limb from every camera angle, including close-up and N-body drift.
 vec3 radii=max(uRadii,vec3(.5));
 vec3 origin=(cameraPosition-uCenter)/radii,ray=viewDirection/radii;
 float nearest=-dot(origin,ray)/dot(ray,ray);
 float altitude=max(length(origin+ray*nearest)-1.,0.);
 float mu=abs(dot(normalize(vNormal),-viewDirection));
 float veil=fbm(p*9.+vec3(uTime*.007,0.,0.));
 float filaments=.83+smoothstep(.30,.68,veil)*.17;
 float inner=exp(-altitude*36.);
 float outer=exp(-altitude*15.);
 float fade=smoothstep(0.,.21,mu);
 vec3 tint=mix(vec3(.07,.31,.74),vec3(.38,.69,1.),inner)*mix(1.,1.5,uHdr);
 // Small prominences: ridged noise loops hugging the limb, drifting slowly.
 float ridge=1.-abs(noise3(p*6.+vec3(0.,uTime*.004,uTime*.002))*2.-1.);
 float loops=pow(ridge,5.)*smoothstep(.45,.75,noise3(p*2.3-uTime*.0015));
 float prom=loops*exp(-altitude*16.)*(1.-exp(-altitude*70.));
 tint+=vec3(.30,.36,.62)*prom*mix(.8,1.3,uHdr);
 gl_FragColor=vec4(tint,(inner*.46+outer*.12+prom*.24)*fade*filaments);
#include <colorspace_fragment>
}`});}
