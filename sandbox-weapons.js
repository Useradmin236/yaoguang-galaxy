// Main owns physics integration, strike effects and durable saves. Positions
// and drift velocities use world coordinates; dt uses simulation seconds.
// getVisuals(entity) accepts Object3D roots or {root|mesh|surface} wrappers.
const EPS=1e-8;
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const live=e=>e&&e.alive!==false&&!e.dimensionState&&e.pos&&e.vel;

// First swept-sphere contact, rather than time of closest approach.
export function sweptSphereImpact(a0,a1,b0,b1,radius){
 const x=a0.x-b0.x,y=a0.y-b0.y,z=a0.z-b0.z;
 const vx=a1.x-a0.x-b1.x+b0.x,vy=a1.y-a0.y-b1.y+b0.y,vz=a1.z-a0.z-b1.z+b0.z;
 const c=x*x+y*y+z*z-radius*radius;
 if(c<=0)return 0;
 const a=vx*vx+vy*vy+vz*vz,b=x*vx+y*vy+z*vz,disc=b*b-a*c;
 if(a<EPS||b>=0||disc<0)return null;
 const t=(-b-Math.sqrt(disc))/a;return t>=0&&t<=1?t:null;
}

// P(x)=x-fraction*n*dot(n,x-origin). Final thickness is exactly zero.
export function createFoilProjection(THREE,origin,normal,fraction=1){
 const n=normal.clone().normalize();if(n.lengthSq()<EPS)throw new RangeError('Foil normal must be nonzero');
 const s=clamp(fraction,0,1),{x,y,z}=n,t=s*n.dot(origin);
 return new THREE.Matrix4().set(1-s*x*x,-s*x*y,-s*x*z,x*t,-s*y*x,1-s*y*y,-s*y*z,y*t,-s*z*x,-s*z*y,1-s*z*z,z*t,0,0,0,1);
}

function copyState(value,seen=new Map()){
 if(value===null||typeof value!=='object')return value;
 if(seen.has(value))return seen.get(value);
 if(value.isTexture)return value; // sampler ownership stays with its source
 if(ArrayBuffer.isView(value))return value.slice();
 if(value instanceof Date)return new Date(value);
 if(typeof value.clone==='function')return value.clone();
 const out=value instanceof Set?new Set():value instanceof Map?new Map():Array.isArray(value)?[]:{};
 seen.set(value,out);
 if(value instanceof Set)for(const v of value)out.add(copyState(v,seen));
 else if(value instanceof Map)for(const [k,v] of value)out.set(copyState(k,seen),copyState(v,seen));
 else for(const [k,v] of Object.entries(value))out[k]=copyState(v,seen);
 return out;
}

export function createSandboxWeapons({THREE,parent,camera,getEntities=()=>[],getVisuals=()=>[],onStrike=()=>{},onFlatten=()=>{},capture=()=>null,restore=()=>{},onEvent=()=>{},onTransit=()=>{},onWhiteHolePulse=()=>{},skyTexture=null}={}){
 if(!THREE||!parent)throw new TypeError('THREE and parent are required');
 const root=new THREE.Group();root.name='Cosmic toys';parent.add(root);
 const particles=[],portals=[],foils=[],prints=[],whiteHoles=[];
 const ownedGeometry=new Set(),ownedMaterial=new Set(),visibility=new Map(),entityUndo=new Map();
 let elapsed=0,serial=0,restorePoint=null,hasCheckpoint=false,paused=false,disposed=false,paths=new Map(),transitCount=0;
 const axisZ=new THREE.Vector3(0,0,1),flip=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),Math.PI);
 const ownGeometry=g=>(ownedGeometry.add(g),g),ownMaterial=m=>(ownedMaterial.add(m),m);
 const rayMaterial=ownMaterial(new THREE.MeshBasicMaterial({color:0xe4faff,transparent:true,opacity:.98,depthWrite:false,blending:THREE.AdditiveBlending}));
 const glowMaterial=ownMaterial(new THREE.MeshBasicMaterial({color:0x688cff,transparent:true,opacity:.18,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide}));
 // Local fallback texture keeps the engine independent of DOM/TextureLoader.
 function makeSky(){
  const data=new Uint8Array(128*64*4);
  for(let i=0;i<128*64;i++){const star=(i*16807%127)<2?130+(i%120):0;data.set([3+star,6+star,14+star,255],i*4);}
  const texture=new THREE.DataTexture(data,128,64);texture.colorSpace=THREE.SRGBColorSpace;texture.wrapS=THREE.RepeatWrapping;texture.needsUpdate=true;return texture;
 }
 const sky=skyTexture||makeSky();
 const portalShader=ownMaterial(new THREE.ShaderMaterial({side:THREE.DoubleSide,transparent:true,depthWrite:false,
  uniforms:{uTime:{value:0},uSky:{value:sky},uPhase:{value:0},uPulse:{value:0},uAccent:{value:new THREE.Vector3(.38,.76,1.)}},
  vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:[
   'varying vec2 vUv;uniform float uTime,uPhase,uPulse;uniform vec3 uAccent;uniform sampler2D uSky;',
   'void main(){vec2 p=vUv*2.-1.;float r=length(p);if(r>1.)discard;',
   'float a=atan(p.y,p.x);',
   'float throat=smoothstep(1.,.58,r);',
   'float swirl=a+1.45/(r+.22)-uTime*1.35;',
   'float bend=.09/max(.08,r);',
   'vec2 uv=vec2(swirl*.159155+uPhase,.5+asin(clamp(p.y*.85,-1.,1.))*.34+bend*.11);',
   'vec3 stars=max(texture2D(uSky,uv).rgb*2.8,vec3(.012,.024,.055));',
   'vec2 cell=floor(uv*vec2(380.,190.)),f=fract(uv*vec2(380.,190.))-.5;',
   'float seed=fract(sin(dot(cell,vec2(127.1,311.7)))*43758.5453);',
   'stars+=vec3(.74,.88,1.)*step(.984,seed)*exp(-dot(f,f)*160.);',
   'float ring1=exp(-pow((r-.78)/(.042+uPulse*.025),2.));',
   'float ring2=exp(-pow((r-.87)/.085,2.))*.32;',
   'float filaments=.62+.38*sin(a*14.-uTime*2.8+r*24.)*cos(a*7.+uTime*1.7);',
   'vec3 halo=mix(uAccent,vec3(.88,.95,1.),ring1*.38)*(ring1*.58+ring2*.42)*(filaments+uPulse*.85);',
   'float alpha=clamp(throat*.90+ring1*.78+ring2*.42,0.,1.)*(1.-smoothstep(.92,1.,r));',
   'gl_FragColor=vec4(stars*throat*(1.05+bend*.55)+halo,alpha);',
   '#include <tonemapping_fragment>',
   '#include <colorspace_fragment>',
   '}'
  ].join('\n')
 }));
 const whiteHoleShader=ownMaterial(new THREE.ShaderMaterial({side:THREE.DoubleSide,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
  uniforms:{uTime:{value:0}},
  vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:[
   'varying vec2 vUv;uniform float uTime;',
   'void main(){vec2 p=vUv*2.-1.;float r=length(p);if(r>1.)discard;',
   'float a=atan(p.y,p.x);',
   'float core=exp(-r*r*9.5);',
   'float wave1=exp(-pow(fract(r*2.4-uTime*.85)-.5,2.)*34.)*(1.-r);',
   'float rays=.68+.32*sin(a*12.-uTime*3.6+r*14.)*cos(a*6.+uTime*2.2);',
   'float halo=pow(max(0.,1.-r),2.2)*rays;',
   'vec3 col=mix(vec3(.42,.78,1.),vec3(1.,.98,.94),clamp(core*1.4+wave1*.5,0.,1.));',
   'float alpha=clamp(core*1.15+halo*.78+wave1*.48,0.,1.)*(1.-smoothstep(.88,1.,r));',
   'gl_FragColor=vec4(col*(1.15+core*.85),alpha);',
   '#include <tonemapping_fragment>',
   '#include <colorspace_fragment>',
   '}'
  ].join('\n')
 }));
 const foilMaterial=ownMaterial(new THREE.ShaderMaterial({side:THREE.DoubleSide,transparent:true,depthWrite:false,
  uniforms:{uTime:{value:0},uRadius:{value:.15},uGain:{value:.3},uExtent:{value:2}},
  vertexShader:'uniform float uExtent;varying vec2 vLocal;void main(){vLocal=position.xy*uExtent;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:[
   'varying vec2 vLocal;uniform float uTime,uRadius,uGain;',
   'float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}',
   'float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);}',
   'void main(){float r=length(vLocal),edge=uRadius-r,aa=max(fwidth(r),.002);if(edge < -aa*2.)discard;',
   'vec2 p=vLocal*.18,warp=vec2(noise(p+uTime*.045),noise(p.yx-uTime*.034));',
   'float field=noise(p+warp*3.1),grain=noise(p*3.4+warp);',
   'float silk=pow(.5+.5*sin((field*.72+grain*.28)*46.-uTime*.45),8.);',
   'vec2 grid=abs(fract(vLocal*.28-.5)-.5)/max(fwidth(vLocal*.28),vec2(.001));float lines=1.-min(1.,min(grid.x,grid.y));',
   'float rings=pow(.5+.5*cos(r*1.8-uTime*.8),14.)*.45;',
   'float width=min(.65,.04+uRadius*.014),front=exp(-pow(edge/max(width,aa),2.));',
   'float fringe=exp(-pow((edge-width*2.2)/max(width*.7,aa),2.));',
   'float ripple=.75+.25*sin(atan(vLocal.y,vLocal.x)*32.+field*15.-uTime*.9);',
   'vec3 canvasCol=mix(vec3(.08,.24,.48),vec3(.22,.56,.88),silk*.65+rings*.5);',
   'vec3 ink=canvasCol*(.11+lines*.14+silk*.22+rings*.16);',
   'vec3 silver=mix(vec3(.45,.82,1.),vec3(.96,.99,1.),clamp(front*.8+grain*.4,0.,1.));',
   'float alpha=uGain*(.12+lines*.10+silk*.16+rings*.12+front*.88+fringe*.32)*smoothstep(-aa,aa,edge);',
   'gl_FragColor=vec4(ink+silver*(front*ripple*1.35+fringe*.42),clamp(alpha,0.,.96));}'
  ].join('\n')
 }));

 function assertOpen(){if(disposed)throw new Error('Sandbox weapons have been disposed');}
 function releaseGeometry(g){if(ownedGeometry.delete(g))g.dispose();}
 function releaseMaterial(m){if(ownedMaterial.delete(m))m.dispose();}
 function removeTree(tree){
  tree.removeFromParent();
  tree.traverse(o=>{
   releaseGeometry(o.geometry);
   for(const m of Array.isArray(o.material)?o.material:[o.material])
    if(m!==rayMaterial&&m!==glowMaterial&&m!==portalShader&&m!==foilMaterial&&m!==whiteHoleShader)releaseMaterial(m);
  });
 }
 function privateMaterial(source){
  const m=ownMaterial(source.clone());
  if(source.uniforms){
   // UniformsUtils clones sampler wrappers. Those unused private wrappers can
   // be released; original textures/materials are never disposed by this module.
   const originals=new Set(),copies=new Set();
   const textures=(v,set)=>{if(v?.isTexture)set.add(v);else if(Array.isArray(v))v.forEach(x=>textures(x,set));else if(v&&typeof v==='object'&&!v.clone)Object.values(v).forEach(x=>textures(x,set));};
   textures(source.uniforms,originals);textures(m.uniforms,copies);
   for(const t of copies)if(!originals.has(t))t.dispose();
   m.uniforms=copyState(source.uniforms);
   if(m.uniforms.uCivilization)m.uniforms.uCivilization.value=0;
  }
  m.side=THREE.DoubleSide;m.depthWrite=false;return m;
 }
 function worldPose(object,pos,quaternion=new THREE.Quaternion(),scale=new THREE.Vector3(1,1,1)){
  root.updateWorldMatrix(true,false);
  object.matrix.copy(root.matrixWorld).invert().multiply(new THREE.Matrix4().compose(pos,quaternion,scale));
  object.matrix.decompose(object.position,object.quaternion,object.scale);
  object.matrixAutoUpdate=false;object.matrixWorldNeedsUpdate=true;
 }
 function launchParticle(from,to,{energy=1,speed=220}={}){
  assertOpen();const direction=to.clone().sub(from);
  if(direction.lengthSq()<EPS||!Number.isFinite(speed)||speed<=0)return null;
  direction.normalize();
  const mesh=new THREE.Group();mesh.name='Blue-white light particle';
  const core=new THREE.Mesh(ownGeometry(new THREE.SphereGeometry(.055,12,8)),rayMaterial);
  const needle=new THREE.Mesh(ownGeometry(new THREE.CylinderGeometry(.003,.045,4.2,10,1,true)),rayMaterial);
  // Group +Z is backward; local -Z is flight direction.
  needle.rotation.x=Math.PI*.5;needle.position.z=2.15;
  const cone=new THREE.Mesh(ownGeometry(new THREE.ConeGeometry(.25,1.55,18,1,true)),glowMaterial);
  cone.rotation.x=-Math.PI*.5;cone.position.z=.82;mesh.add(core,needle,cone);root.add(mesh);
  const p={id:++serial,pos:from.clone(),prev:from.clone(),vel:direction.multiplyScalar(speed),energy:clamp(Number.isFinite(energy)?energy:1,.2,4),age:0,mesh,cooldown:0};
  particles.push(p);particlePose(p);
  onEvent('光粒发射','蓝白光核已出膛 · 能级 '+p.energy.toFixed(1),'info');return p.id;
 }
 function particlePose(p){worldPose(p.mesh,p.pos,new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,0,-1),p.vel.clone().normalize()));}
 function placePortal(position,normal=new THREE.Vector3(1,0,0),{radius=5,quaternion=null,silent=false}={}){
  assertOpen();if(normal.lengthSq()<EPS||!(radius>0))throw new RangeError('Portal normal/radius must be nonzero');
  if(portals.length>=2){for(const p of portals)removeTree(p.group);portals.length=0;}
  const isB=portals.length===1;
  const group=new THREE.Group(),material=privateMaterial(portalShader);material.uniforms.uPhase.value=portals.length*.47;
  material.uniforms.uAccent.value.set(isB?1.0:0.35,isB?0.74:0.78,isB?0.42:1.0);
  group.add(new THREE.Mesh(ownGeometry(new THREE.CircleGeometry(radius*1.28,88)),material));
  const q=quaternion?quaternion.clone().normalize():new THREE.Quaternion().setFromUnitVectors(axisZ,normal.clone().normalize());
  root.add(group);worldPose(group,position,q);
  const p={pos:position.clone(),normal:axisZ.clone().applyQuaternion(q),radius,group,material,quaternion:q,pulse:0};portals.push(p);
  if(portals.length===2)for(let i=0;i<2;i++){const far=portals[1-i].normal;portals[i].material.uniforms.uPhase.value=.5+Math.atan2(far.z,far.x)/(Math.PI*2);}
  if(!silent)onEvent(portals.length===2?'虫洞已连通':'虫洞 A 已落位',portals.length===2?'物质与光粒可从另一端沿对应方向穿出，动能保持。':'再次点选空间，安放另一端。','info');return p;
 }
 function placeWhiteHole(position,{radius=4.6,strength=420,silent=false}={}){
  assertOpen();
  if(whiteHoles.length>=3)removeTree(whiteHoles.shift().group);
  const group=new THREE.Group();group.name='White hole fountain';
  const mat=privateMaterial(whiteHoleShader);
  const planeA=new THREE.Mesh(ownGeometry(new THREE.PlaneGeometry(radius*3.4,radius*3.4)),mat);
  const planeB=new THREE.Mesh(ownGeometry(new THREE.PlaneGeometry(radius*3.4,radius*3.4)),mat);
  planeB.rotation.x=Math.PI*.5;
  group.add(planeA,planeB);
  root.add(group);worldPose(group,position);
  const wh={id:++serial,pos:position.clone(),radius,strength,group,material:mat,age:0,emitClock:0};
  whiteHoles.push(wh);
  if(!silent)onEvent('白洞喷泉开启','斥力奇点已注入深空，持续向外喷涌蓝白物质流并推开周围天体。','slingshot');
  return wh;
 }
 function planMotion(object,start,end,dt){
  const direct={start:start.clone(),end:end.clone(),t0:0,t1:1,velocity:object.vel.clone()};
  const cooldown=Math.max(0,(object.portalCooldown||0)-dt);
  if(portals.length!==2||cooldown>0)return {segments:[direct],end:end.clone(),cooldown};
  let crossing=null;
  for(let i=0;i<2;i++){
   const a=portals[i],b=portals[1-i],d0=start.clone().sub(a.pos).dot(a.normal),d1=end.clone().sub(a.pos).dot(a.normal);
   if(d0*d1>0||Math.abs(d0-d1)<EPS)continue;
   const t=d0/(d0-d1),hit=start.clone().lerp(end,t),offset=hit.clone().sub(a.pos);
   const aperture=a.radius*.93-Math.max(0,object.radius||0);
   if(aperture<0||offset.lengthSq()>aperture*aperture||(crossing&&crossing.t<=t))continue;
   const rotation=b.quaternion.clone().multiply(flip).multiply(a.quaternion.clone().invert());
   const velocity=object.vel.clone().applyQuaternion(rotation),remainder=end.clone().sub(hit).applyQuaternion(rotation);
   const sign=Math.sign(velocity.dot(b.normal))||1;
   const exit=b.pos.clone().add(offset.applyQuaternion(rotation)).addScaledVector(b.normal,sign*(Math.max(0,object.radius||0)+.002));
   crossing={i,t,hit,exit,rotation,velocity,end:exit.clone().add(remainder)};
  }
  if(!crossing)return {segments:[direct],end:end.clone(),cooldown};
  const c=crossing;
  return {crossing:c,cooldown:.7,end:c.end,segments:[
   {...direct,end:c.hit,t1:c.t},
   {start:c.exit,end:c.end,t0:c.t,t1:1,velocity:c.velocity}
  ]};
 }
 function applyMotion(object,previous,plan){
  object.pos.copy(plan.end);object.portalCooldown=plan.cooldown;
  if(!plan.crossing)return false;
  const c=plan.crossing;object.vel.copy(c.velocity);previous.copy(object.pos);object.prevPos?.copy(object.pos);
  if(object.history)object.history.length=0;
  if(object.visual?.history)object.visual.history.length=0;
  object.portalTransits=(object.portalTransits||0)+1;transitCount++;
  portals[c.i].pulse=portals[1-c.i].pulse=1;
  onTransit(object,{entry:portals[c.i],exit:portals[1-c.i],entryPosition:c.hit.clone(),exitPosition:c.exit.clone(),fraction:c.t,rotation:c.rotation.clone()});
  onEvent('虫洞穿越',(object.name||'光粒')+' 从 '+(c.i?'B':'A')+' 门穿出，速度模长保持。','slingshot');return true;
 }
 function portalCrossing(object,previous,dt){
  if(disposed||paused||!(dt>0)||!Number.isFinite(dt)||!live(object))return false;
  const plan=planMotion(object,previous,object.pos,dt);paths.set(object,plan.segments);return applyMotion(object,previous,plan);
 }
 function contact(plan,targets){
  let best=null;
  const at=(s,t)=>s.start.clone().lerp(s.end,(t-s.t0)/(s.t1-s.t0));
  for(const target of targets){
   if(!live(target)||target.collidable===false)continue;
   const targetPaths=paths.get(target)||[{start:target.prevPos||target.pos,end:target.pos,t0:0,t1:1}];
   for(const a of plan.segments)for(const b of targetPaths){
    const lo=Math.max(a.t0,b.t0),hi=Math.min(a.t1,b.t1);
    if(hi<lo||a.t1-a.t0<EPS||b.t1-b.t0<EPS)continue;
    const a0=at(a,lo),a1=at(a,hi),b0=at(b,lo),b1=at(b,hi);
    const t=sweptSphereImpact(a0,a1,b0,b1,Math.max(0,target.radius||0)+.065);
    if(t===null)continue;
    const time=lo+(hi-lo)*t;if(best&&best.time<=time)continue;
    best={target,time,position:a0.lerp(a1,t),direction:a.velocity.clone().normalize()};
   }
  }
  return best;
 }
 function placeFoil(pos,{tilt=0,azimuth=0,normal=null,quaternion=null,drift=null,sealedDuration=2,expansionSpeed=6,flattenDuration=2.5}={}){
  assertOpen();
  if(sealedDuration<0||!(expansionSpeed>0)||!(flattenDuration>0))throw new RangeError('Invalid foil timing');
  let q;
  if(quaternion)q=quaternion.clone().normalize();
  else if(normal){if(normal.lengthSq()<EPS)throw new RangeError('Foil normal must be nonzero');q=new THREE.Quaternion().setFromUnitVectors(axisZ,normal.clone().normalize());}
  else q=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),THREE.MathUtils.degToRad(azimuth)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),-Math.PI/2+THREE.MathUtils.degToRad(tilt)));
  if(!hasCheckpoint){restorePoint=copyState(capture());hasCheckpoint=true;}
  const material=privateMaterial(foilMaterial),mesh=new THREE.Mesh(ownGeometry(new THREE.PlaneGeometry(2,2)),material);root.add(mesh);
  const f={id:++serial,pos:pos.clone(),normal:axisZ.clone().applyQuaternion(q),quaternion:q,mesh,material,age:0,radius:.15,captured:new Set(),
   velocity:drift?drift.clone():new THREE.Vector3(.13,.045,0).applyQuaternion(q),sealedDuration,expansionSpeed,flattenDuration};
  foils.push(f);foilPose(f);
  onEvent('二向箔 · 封装漂移','晶莹薄片静默漂移两秒，封装解除后平面匀速扩张。','info');return f;
 }
 function foilPose(f){
  const extent=Math.max(2,f.radius+.8);f.material.uniforms.uExtent.value=extent;
  worldPose(f.mesh,f.pos,f.quaternion,new THREE.Vector3(extent,extent,1));
 }
 function visualRoots(entity){
  const objects=new Set(),seen=new Set();
  const visit=value=>{
   if(!value||seen.has(value))return;seen.add(value);
   if(Array.isArray(value)){value.forEach(visit);return;}
   if(value.isObject3D){objects.add(value);return;}
   for(const key of ['root','mesh','surface','ring','clouds','atmosphere','visual','dynVisual','body','satellites','moons','dust','visuals'])visit(value[key]);
  };
  visit(getVisuals(entity));visit(entity);
  return [...objects].filter(o=>{for(let p=o.parent;p;p=p.parent)if(objects.has(p))return false;return true;});
 }
 function rememberEntity(entity){
  if(entityUndo.has(entity))return;
  const fields={};
  for(const key of ['dimensionState','civilizationLevel','pinned','dimensionEscaped'])fields[key]={had:Object.hasOwn(entity,key),value:entity[key]};
  entityUndo.set(entity,fields);
 }
 function paintSprites(tree){
  const sprites=[];tree.traverse(o=>{if(o.isSprite)sprites.push(o);});
  for(const sprite of sprites){
   const source=sprite.material,geometry=ownGeometry(new THREE.PlaneGeometry(1,1));
   geometry.translate(.5-sprite.center.x,.5-sprite.center.y,0);geometry.rotateZ(source.rotation||0);
   // Freeze the photographed billboard direction, then it becomes ordinary
   // UV geometry that can truly collapse onto the foil's arbitrary plane.
   if(camera){
    const pos=new THREE.Vector3(),q=new THREE.Quaternion(),scale=new THREE.Vector3();sprite.matrixWorld.decompose(pos,q,scale);
    const facing=new THREE.Matrix4().compose(pos,camera.getWorldQuaternion(new THREE.Quaternion()),scale);
    geometry.applyMatrix4(sprite.matrixWorld.clone().invert().multiply(facing));
   }
   const material=ownMaterial(new THREE.MeshBasicMaterial({map:source.map,alphaMap:source.alphaMap,color:source.color,opacity:source.opacity,
    transparent:source.transparent,blending:source.blending,alphaTest:source.alphaTest,depthTest:source.depthTest,depthWrite:false,
    toneMapped:source.toneMapped,side:THREE.DoubleSide}));
   const mesh=new THREE.Mesh(geometry,material);THREE.Object3D.prototype.copy.call(mesh,sprite,false);
   for(const child of [...sprite.children])mesh.add(child);
   if(sprite.parent){const parent=sprite.parent,index=parent.children.indexOf(sprite);parent.remove(sprite);parent.add(mesh);parent.children.splice(parent.children.indexOf(mesh),1);parent.children.splice(index,0,mesh);}
   else tree=mesh;
  }
  return tree;
 }
 function makePrint(entity,foil,firstStep){
  // A cloud render root may be supplied for many physical fragments. Capture
  // that shared visual once, while keeping a dimensional record per entity.
  const originals=visualRoots(entity).filter(o=>{for(let p=o;p;p=p.parent)if(visibility.has(p))return false;return true;});
  const group=new THREE.Group();group.name='Dimensional portrait '+(entity.name||entity.id||'dust');
  const snapshots=[];rememberEntity(entity);
  for(const visual of originals){
   visual.updateWorldMatrix(true,true);
   const clone=paintSprites(visual.clone(true));
   clone.traverse(o=>{
    // Geometry is private per drawable: instanced shared geometry can have
    // different transforms and must bake independently on the final plane.
    if(o.geometry&&!ownedGeometry.has(o.geometry))o.geometry=ownGeometry(o.geometry.clone());
    if(o.material){const copy=m=>ownedMaterial.has(m)?m:privateMaterial(m);o.material=Array.isArray(o.material)?o.material.map(copy):copy(o.material);}
    if(o.matrixAutoUpdate)o.updateMatrix();
    o.matrixAutoUpdate=false;o.frustumCulled=false;o.onBeforeRender=()=>{};
   });
   clone.visible=visual.visible;
   snapshots.push({clone,matrix:visual.matrixWorld.clone()});group.add(clone);
   if(!visibility.has(visual))visibility.set(visual,visual.visible);visual.visible=false;
  }
  root.add(group);
  const record={entity,foil,group,snapshots,originals,age:0,complete:false,firstStep};prints.push(record);
  entity.dimensionState='flattening';entity.civilizationLevel=0;entity.pinned=true;
  projectPrint(record,0);
  onEvent('三维空间开始展平',(entity.name||'尘埃')+' 的纹理、环带、卫星与尘埃沿平面铺展。','info');return record;
 }
 function projectPrint(record,fraction){
  const projection=createFoilProjection(THREE,record.foil.pos,record.foil.normal,fraction);
  record.group.updateWorldMatrix(true,false);const inverse=record.group.matrixWorld.clone().invert();
  for(const {clone,matrix} of record.snapshots){clone.matrix.multiplyMatrices(inverse,projection).multiply(matrix);clone.matrixWorldNeedsUpdate=true;}
 }
 function finishPrint(record){
  // Bake private vertices, keeping the model matrix invertible for UV shaders
  // and normalMatrix. Nothing on the original visual is flattened in place.
  const projection=createFoilProjection(THREE,record.foil.pos,record.foil.normal,1);
  record.group.updateWorldMatrix(true,false);const inverse=record.group.matrixWorld.clone().invert();
  for(const {clone,matrix} of record.snapshots){
   clone.matrix.multiplyMatrices(inverse,matrix);clone.updateWorldMatrix(true,true);
   clone.traverse(o=>{
    if(!o.geometry)return;
    const transform=o.matrixWorld.clone().invert().multiply(projection).multiply(o.matrixWorld);
    o.geometry.applyMatrix4(transform);
    if(o.isMesh&&o.geometry.getAttribute('normal'))o.geometry.computeVertexNormals();
    o.geometry.computeBoundingSphere();o.geometry.computeBoundingBox();
   });
  }
 }
 function isFoilThreatened(entity,{margin=8,leadTime=2}={}){
  if(!entity?.pos)return false;if(entity.dimensionState)return true;
  return foils.some(f=>{
   const delta=entity.pos.clone().sub(f.pos),height=delta.dot(f.normal),radial=delta.addScaledVector(f.normal,-height).length();
   const futureRadius=f.radius+Math.max(0,leadTime-Math.max(0,f.sealedDuration-f.age))*f.expansionSpeed;
   return Math.abs(height)<80+(entity.radius||0)&&radial<futureRadius+(entity.radius||0)+margin;
  });
 }
 function undoLocal(){
  for(const [o,visible] of visibility)o.visible=visible;visibility.clear();
  for(const [entity,fields] of entityUndo)for(const [key,saved] of Object.entries(fields)){
   if(saved.had)entity[key]=saved.value;else delete entity[key];
  }
  entityUndo.clear();
 }
 function clearDimensions(){for(const f of foils)removeTree(f.mesh);for(const p of prints)removeTree(p.group);foils.length=0;prints.length=0;undoLocal();}
 function restoreDimensions(){
  if(disposed)return false;
  const had=hasCheckpoint||portals.length>0||whiteHoles.length>0,checkpoint=restorePoint;restorePoint=null;hasCheckpoint=false;clearDimensions();
  for(const p of portals)removeTree(p.group);portals.length=0;
  for(const w of whiteHoles)removeTree(w.group);whiteHoles.length=0;
  if(checkpoint!==null&&checkpoint!==undefined)restore(copyState(checkpoint));
  if(had)onEvent('时空复原','维度画卷、虫洞与白洞已收起，恢复三维时空状态。','reset');return had;
 }
 function reset(){
  for(const p of particles)removeTree(p.mesh);particles.length=0;
  for(const p of portals)removeTree(p.group);portals.length=0;
  for(const w of whiteHoles)removeTree(w.group);whiteHoles.length=0;
  clearDimensions();restorePoint=null;hasCheckpoint=false;elapsed=0;paths.clear();transitCount=0;
 }
 function dispose(){
  if(disposed)return;reset();
  for(const g of [...ownedGeometry])releaseGeometry(g);for(const m of [...ownedMaterial])releaseMaterial(m);
  if(!skyTexture)sky.dispose();root.removeFromParent();disposed=true;
 }
 function update(dt,{remnants=[],paused:framePaused=false}={}){
  if(disposed||paused||framePaused||!Number.isFinite(dt)||dt<=0)return;
  elapsed+=dt;paths=new Map();
  const entities=[...new Set(getEntities())],targets=[...new Set([...entities,...remnants])];
  for(const portal of portals){portal.material.uniforms.uTime.value=elapsed;portal.pulse=Math.max(0,portal.pulse-dt*3);portal.material.uniforms.uPulse.value=portal.pulse;}
  for(const wh of whiteHoles){
   wh.age+=dt;wh.emitClock+=dt;wh.material.uniforms.uTime.value=elapsed;
   if(camera&&wh.group.children[0])wh.group.children[0].quaternion.copy(camera.quaternion);
   for(const body of targets){
    if(!live(body)||body.pinned)continue;
    const dx=body.pos.x-wh.pos.x,dy=body.pos.y-wh.pos.y,dz=body.pos.z-wh.pos.z;
    const d2=dx*dx+dy*dy+dz*dz+18;
    if(d2>180*180)continue;
    const invD=1/Math.sqrt(d2),acc=wh.strength/d2;
    body.vel.x+=dx*invD*acc*dt;body.vel.y+=dy*invD*acc*dt;body.vel.z+=dz*invD*acc*dt;
   }
   if(wh.emitClock>=0.08){wh.emitClock=0;onWhiteHolePulse(wh.pos,wh.radius);}
  }
  // Call after main integration / applyVisualPoses. Remnants without prevPos
  // are reconstructed from vel*dt; provide prevPos for accelerated trajectories.
  for(const body of targets)if(live(body)){
   const previous=body.prevPos||body.pos.clone().addScaledVector(body.vel,-dt);portalCrossing(body,previous,dt);
  }
  for(let i=particles.length-1;i>=0;i--){
   const p=particles[i];p.age+=dt;p.prev.copy(p.pos);
   // Preserve onStrike's entity contract. Remnants participate in portal/foil
   // transport; main's stellar/planetary strike handler receives getEntities().
   const end=p.pos.clone().addScaledVector(p.vel,dt),plan=planMotion(p,p.prev,end,dt),hit=contact(plan,entities);
   if(hit){
    if(plan.crossing&&hit.time>=plan.crossing.t)applyMotion(p,p.prev,plan);
    p.pos.copy(hit.position);removeTree(p.mesh);particles.splice(i,1);
    onStrike(hit.target,{position:hit.position,direction:hit.direction,energy:p.energy,particleId:p.id,speed:p.vel.length()});continue;
   }
   applyMotion(p,p.prev,plan);
   if(p.age>=12){removeTree(p.mesh);particles.splice(i,1);continue;}
   particlePose(p);
  }
  for(const foil of foils){
   const before=foil.age;foil.age+=dt;
   foil.pos.addScaledVector(foil.velocity,Math.max(0,Math.min(foil.sealedDuration,foil.age)-Math.min(foil.sealedDuration,before)));
   foil.radius=.15+Math.max(0,foil.age-foil.sealedDuration)*foil.expansionSpeed;
   foil.material.uniforms.uRadius.value=foil.radius;foil.material.uniforms.uTime.value=elapsed;
   foil.material.uniforms.uGain.value=foil.age<foil.sealedDuration?.5:1;foilPose(foil);
   if(foil.age<foil.sealedDuration)continue;
   for(const e of targets){
    if(!live(e)||foil.captured.has(e.id??e))continue;
    const delta=e.pos.clone().sub(foil.pos),height=delta.dot(foil.normal),radial=delta.addScaledVector(foil.normal,-height),distance=radial.length(),radius=e.radius||0;
    if(distance>foil.radius+radius||Math.abs(height)>80+radius)continue;
    const outward=distance>EPS?e.vel.dot(radial)/distance:0;
    if(outward>Math.max(12,foil.expansionSpeed)&&distance>foil.radius-radius){rememberEntity(e);e.dimensionEscaped=true;continue;}
    const touchedAge=foil.sealedDuration+Math.max(0,distance-radius-.15)/foil.expansionSpeed;
    const delay=clamp(touchedAge-before,0,dt);
    foil.captured.add(e.id??e);makePrint(e,foil,dt-delay);
   }
  }
  for(const p of prints){
   if(p.complete)continue;
   p.age+=p.firstStep??dt;delete p.firstStep;
   const fraction=Math.min(1,p.age/p.foil.flattenDuration),ease=fraction*fraction*(3-2*fraction);
   if(fraction<1)projectPrint(p,ease);
   else {finishPrint(p);p.complete=true;p.entity.dimensionState='flat';onFlatten(p.entity);onEvent('二维星图留存',(p.entity.name||'尘埃')+' 已嵌入平面画卷，可一键时空复原。','info');}
  }
 }
 function stats(){return {particles:particles.length,portals:portals.length,whiteHoles:whiteHoles.length,portalTransits:transitCount,
  foils:foils.map(f=>({id:f.id,age:f.age,radius:f.radius,pos:f.pos.toArray(),normal:f.normal.toArray(),armed:f.age>=f.sealedDuration})),
  flattening:prints.filter(p=>!p.complete).length,flatPrints:prints.filter(p=>p.complete).length,paused,disposed};}
 function setPaused(value=true){paused=!!value;return paused;}
 return {root,particles,portals,whiteHoles,foils,prints,launchParticle,placePortal,placeWhiteHole,placeFoil,restoreDimensions,update,reset,stats,portalCrossing,setPaused,isFoilThreatened,dispose};
}
