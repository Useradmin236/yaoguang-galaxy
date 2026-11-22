// Pure logic: real Three.js math/geometry, no renderer, DOM or browser.
const assert=require('node:assert/strict');
const {test}=require('node:test');
const THREE=require('three');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const imports=Promise.all(['sandbox-weapons.js','sandbox-civilizations.js'].map(file=>import(pathToFileURL(path.resolve(__dirname,'..',file)).href)));
const V=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);
const near=(a,b,eps=1e-7)=>assert.ok(Math.abs(a-b)<eps,String(a)+' != '+b);
const body=(id,pos,vel=V(),extra={})=>({id,name:id,pos,prevPos:pos.clone(),vel,radius:.5,mass:1,kind:'planet',alive:true,...extra});
async function setup(options={}){
 const [{createSandboxWeapons}]=await imports;
 const scene=new THREE.Scene(),parent=new THREE.Group();scene.add(parent);
 return {weapons:createSandboxWeapons({THREE,parent,...options}),scene,parent};
}
function disposals(resource){let count=0;resource.addEventListener('dispose',()=>count++);return ()=>count;}
function geometryVertices(object){
 object.updateWorldMatrix(true,true);const out=[];
 object.traverse(o=>{
  const attr=o.geometry?.getAttribute('position');if(!attr)return;
  for(let i=0;i<attr.count;i++)out.push(V().fromBufferAttribute(attr,i).applyMatrix4(o.matrixWorld));
 });return out;
}
const star=()=>body('sun',V(),V(),{kind:'star',mass:6.1,radius:4.8,temperature:10000});
const earth=(id='earth',extra={})=>body(id,V(Math.sqrt(3400),0,0),V(),{habitable:true,subType:'rocky',temperature:285,...extra});

test('swept CCD selects first contact, handles moving targets, tangent and misses',async()=>{
 const [{sweptSphereImpact}]=await imports;
 near(sweptSphereImpact(V(-20),V(20),V(),V(),1),19/40);
 near(sweptSphereImpact(V(-10),V(10),V(5),V(-5),1),14/30);
 near(sweptSphereImpact(V(-2,1),V(2,1),V(),V(),1),.5);
 assert.equal(sweptSphereImpact(V(-2,1.01),V(2,1.01),V(),V(),1),null);
 assert.equal(sweptSphereImpact(V(),V(),V(),V(),1),0);
 assert.equal(sweptSphereImpact(V(2),V(3),V(),V(),1),null);
});

test('projection anchors arbitrary inclined translated planes and preserves tangent coordinates',async()=>{
 const [{createFoilProjection}]=await imports;const origin=V(17,-23,9);
 for(const normal of [V(1),V(0,1),V(0,0,1),V(2,-3,5),V(-.07,.8,.31)]){
  const n=normal.clone().normalize(),point=V(12,14,-37),height=point.clone().sub(origin).dot(n);
  const projected=point.clone().applyMatrix4(createFoilProjection(THREE,origin,normal));
  near(projected.clone().sub(origin).dot(n),0);near(point.clone().sub(projected).cross(n).length(),0);
  near(point.clone().applyMatrix4(createFoilProjection(THREE,origin,normal,.5)).sub(origin).dot(n),height*.5);
 }
 assert.throws(()=>createFoilProjection(THREE,origin,V()),/nonzero/);
});

test('foil physically drifts exactly two simulation seconds; pause freezes every clock',async()=>{
 const {weapons:w}=await setup(),f=w.placeFoil(V(4,5,6),{drift:V(.2,-.1,.3),tilt:39});
 const pId=w.launchParticle(V(100),V(101));w.placePortal(V(-100));
 w.update(0);near(f.age,0);near(f.pos.distanceTo(V(4,5,6)),0);
 w.setPaused(true);w.update(1);near(f.age,0);near(w.particles[0].age,0);near(w.portals[0].material.uniforms.uTime.value,0);
 w.setPaused(false);w.update(1);near(f.pos.distanceTo(V(4.2,4.9,6.3)),0);
 w.update(1.5);near(f.pos.distanceTo(V(4.4,4.8,6.6)),0);near(f.radius,3.15);
 w.update(1);near(f.pos.distanceTo(V(4.4,4.8,6.6)),0);
 const state=w.stats();w.update(NaN);w.update(-1);w.update(1,{paused:true});assert.deepEqual(w.stats(),state);
 assert.equal(w.particles[0].id,pId);w.dispose();
});

test('light particle has a tiny core and a needle behind the flight direction',async()=>{
 const {weapons:w}=await setup();w.launchParticle(V(1,2,3),V(2,2,3),{energy:20});
 const p=w.particles[0];p.mesh.updateWorldMatrix(true,true);
 assert.equal(p.energy,4);near(p.mesh.children[0].geometry.parameters.radius,.055);
 const core=p.mesh.children[0].getWorldPosition(V()),tail=p.mesh.children[1].getWorldPosition(V());
 assert.ok(tail.sub(core).dot(p.vel)<0);near(p.mesh.getWorldPosition(V()).distanceTo(p.pos),0);w.dispose();
});

test('particles release private geometry on impact expiry reset; shared glow lives until dispose',async()=>{
 const victim=body('victim',V(10)),hits=[];
 const {weapons:w}=await setup({getEntities:()=>[victim],onStrike:(...args)=>hits.push(args)});
 w.launchParticle(V(),V(100));const p=w.particles[0],released=p.mesh.children.map(o=>disposals(o.geometry)),shared=disposals(p.mesh.children[0].material);
 w.update(.1);assert.equal(hits.length,1);assert.equal(hits[0][0],victim);near(hits[0][1].position.x,10-.565);
 released.forEach(count=>assert.equal(count(),1));assert.equal(shared(),0);victim.alive=false;
 w.launchParticle(V(),V(100));const expired=w.particles[0].mesh.children.map(o=>disposals(o.geometry));
 w.update(12);expired.forEach(count=>assert.equal(count(),1));
 w.launchParticle(V(),V(100));const reset=w.particles[0].mesh.children.map(o=>disposals(o.geometry));
 w.reset();reset.forEach(count=>assert.equal(count(),1));w.dispose();w.dispose();assert.equal(shared(),1);
});

test('particle chooses earliest moving target and supports an absent alive flag',async()=>{
 const nearBody=body('near',V(7)),farBody=body('far',V(13));delete nearBody.alive;
 const hits=[],{weapons:w}=await setup({getEntities:()=>[farBody,nearBody],onStrike:e=>hits.push(e.id)});
 w.launchParticle(V(),V(100));w.update(.2);assert.deepEqual(hits,['near']);w.dispose();
 const target=body('moving',V(10,-3),V(0,-60));target.prevPos=V(10,3);
 const movingHits=[],{weapons:m}=await setup({getEntities:()=>[target],onStrike:e=>movingHits.push(e.id)});
 m.launchParticle(V(),V(100),{speed:200});m.update(.1);assert.deepEqual(movingHits,['moving']);m.dispose();
});

test('portal CCD keeps remaining displacement kinetic energy and rolled exit orientation',async()=>{
 const {weapons:w}=await setup(),entry=w.placePortal(V(),V(1,0,0));
 const q=new THREE.Quaternion().setFromUnitVectors(V(0,0,1),V(0,1,0)).multiply(new THREE.Quaternion().setFromAxisAngle(V(0,0,1),.7));
 const exit=w.placePortal(V(50,20,-30),V(0,1,0),{quaternion:q}),previous=V(10,1,0);
 const e=body('comet',V(-30,5,0),V(-40,4,0),{radius:.2,mass:3,history:[V()]});
 const speed=e.vel.length(),kinetic=.5*e.mass*speed*speed;assert.equal(w.portalCrossing(e,previous,1),true);
 const rotation=exit.quaternion.clone().multiply(new THREE.Quaternion().setFromAxisAngle(V(0,1,0),Math.PI)).multiply(entry.quaternion.clone().invert());
 const velocity=V(-40,4,0).applyQuaternion(rotation);
 const expected=exit.pos.clone().add(V(0,2,0).applyQuaternion(rotation)).addScaledVector(exit.normal,Math.sign(velocity.dot(exit.normal))*.202).add(V(-30,3,0).applyQuaternion(rotation));
 near(e.pos.distanceTo(expected),0);near(e.vel.length(),speed);near(.5*e.mass*e.vel.lengthSq(),kinetic,1e-9);
 near(previous.distanceTo(e.pos),0);near(e.prevPos.distanceTo(e.pos),0);assert.equal(e.history.length,0);assert.equal(e.portalTransits,1);
 assert.equal(w.portalCrossing(e,e.pos.clone().addScaledVector(e.vel,-.1),.1),false);w.dispose();
});

test('portal selects earliest throat and rejects an aperture miss or oversized body',async()=>{
 const {weapons:w}=await setup();w.placePortal(V(),V(1,0,0));w.placePortal(V(10),V(1,0,0));
 const e=body('earliest',V(-5),V(-25),{radius:.1});w.portalCrossing(e,V(20),1);
 assert.ok(e.pos.x>0&&e.pos.x<16); // B at x=10 must be reached first
 const miss=body('miss',V(-10,9),V(-20));assert.equal(w.portalCrossing(miss,V(10,9),1),false);
 const large=body('giant',V(-10),V(-20),{radius:5});assert.equal(w.portalCrossing(large,V(10),1),false);w.dispose();
});

test('entities and conservation remnants share portal CCD with deduplicated updates',async()=>{
 const entity=body('planet',V(-4),V(-8)),remnant=body('remnant',V(-4,1),V(-8),{radius:.1});
 entity.prevPos=V(4);delete remnant.prevPos;delete remnant.alive;
 const {weapons:w}=await setup({getEntities:()=>[entity]});w.placePortal(V());w.placePortal(V(100),V(-1,0,0));
 w.update(1,{remnants:[entity,remnant]});assert.equal(entity.portalTransits,1);assert.equal(remnant.portalTransits,1);
 near(entity.vel.length(),8);near(remnant.vel.length(),8);assert.equal(w.stats().portalTransits,2);w.dispose();
});

test('particle hits after portal exit without teleport bridge hits; pre-entry victim wins',async()=>{
 const ghost=body('bridge',V(50)),victim=body('exit-victim',V(107)),strikes=[];
 const {weapons:w}=await setup({getEntities:()=>[ghost,victim],onStrike:e=>strikes.push(e.id)});
 w.placePortal(V(),V(1,0,0));w.placePortal(V(100),V(1,0,0));w.launchParticle(V(5),V(-100),{speed:20});w.update(1);
 assert.deepEqual(strikes,['exit-victim']);assert.equal(w.stats().portalTransits,1);w.dispose();
 const before=body('before',V(2)),hits=[],{weapons:b}=await setup({getEntities:()=>[before],onStrike:e=>hits.push(e.id)});
 b.placePortal(V());b.placePortal(V(100));b.launchParticle(V(5),V(-100),{speed:20});b.update(1);
 assert.deepEqual(hits,['before']);assert.equal(b.stats().portalTransits,0);b.dispose();
});

test('teleported moving target never collides along its teleport bridge',async()=>{
 const target=body('transiting',V(-10),V(-20),{radius:.1});target.prevPos=V(10);
 const strikes=[],{weapons:w}=await setup({getEntities:()=>[target],onStrike:e=>strikes.push(e.id)});
 w.placePortal(V());w.placePortal(V(100),V(1,0,0));w.launchParticle(V(50,-10),V(50,10),{speed:20});w.update(1);
 assert.deepEqual(strikes,[]);assert.equal(target.portalTransits,1);w.dispose();
});

test('UV canvas includes satellites dust and transformed parents; no source resource disposal',async()=>{
 const scene=new THREE.Scene(),parent=new THREE.Group();parent.position.set(9,-2,4);parent.rotation.z=.3;scene.add(parent);
 const originalRoot=new THREE.Group();originalRoot.position.set(3,7,-2);scene.add(originalRoot);
 const map=new THREE.Texture(),geo=new THREE.SphereGeometry(1,12,8);
 const mat=new THREE.ShaderMaterial({uniforms:{uTime:{value:17},uCivilization:{value:.8},uMap:{value:map}},vertexShader:'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'void main(){gl_FragColor=vec4(1.);}'});
 const surface=new THREE.Mesh(geo,mat),ring=new THREE.Mesh(new THREE.RingGeometry(1.4,2,12),new THREE.MeshBasicMaterial());ring.rotation.x=.8;originalRoot.add(surface,ring);
 const moon=new THREE.Mesh(geo,mat);moon.position.set(7,5,3);scene.add(moon);
 const dust=new THREE.Points(new THREE.BufferGeometry().setFromPoints([V(3,5,6),V(4,8,9)]),new THREE.PointsMaterial());scene.add(dust);
 const hidden=new THREE.Mesh(geo,mat);hidden.visible=false;originalRoot.add(hidden);
 const originalGeo=Array.from(geo.attributes.position.array),uv=Array.from(geo.attributes.uv.array);
 const sourceCounts=[geo,mat,map,ring.geometry,ring.material,dust.geometry,dust.material].map(disposals);
 const e=body('canvas',originalRoot.position.clone(),V(),{radius:2,civilizationLevel:.8,pinned:false}),[{createSandboxWeapons}]=await imports;
 const w=createSandboxWeapons({THREE,parent,getEntities:()=>[e],getVisuals:()=>[originalRoot,surface,ring,moon,dust]});
 const f=w.placeFoil(V(3,7,-2),{normal:V(2,-3,5),drift:V(),sealedDuration:0});
 w.update(.1);assert.equal(w.prints.length,1);const print=w.prints[0];assert.equal(print.snapshots.length,3);
 assert.equal(originalRoot.visible,false);assert.equal(moon.visible,false);assert.equal(dust.visible,false);
 const copy=print.snapshots[0].clone.children[0];assert.notEqual(copy.geometry,geo);assert.notEqual(copy.material,mat);assert.equal(copy.material.uniforms.uMap.value,map);
 assert.deepEqual(Array.from(copy.geometry.attributes.uv.array),uv);assert.equal(copy.material.uniforms.uCivilization.value,0);
 mat.uniforms.uTime.value=999;geo.attributes.position.setX(0,999);
 assert.equal(copy.material.uniforms.uTime.value,17);assert.deepEqual(Array.from(copy.geometry.attributes.position.array),originalGeo);
 const privateCounts=[];print.group.traverse(o=>{if(o.geometry)privateCounts.push(disposals(o.geometry));if(o.material)privateCounts.push(disposals(o.material));});
 w.update(3);assert.equal(e.dimensionState,'flat');
 for(const p of geometryVertices(print.group))near(p.clone().sub(f.pos).dot(f.normal),0,2e-5);
 assert.deepEqual(Array.from(copy.geometry.attributes.uv.array),uv);assert.equal(print.snapshots[0].clone.children[2].visible,false);
 const vertices=geometryVertices(print.group).map(p=>p.toArray());w.update(1);assert.deepEqual(geometryVertices(print.group).map(p=>p.toArray()),vertices);
 w.restoreDimensions();privateCounts.forEach(count=>assert.equal(count(),1));
 assert.equal(originalRoot.visible,true);assert.equal(moon.visible,true);assert.equal(dust.visible,true);assert.equal(hidden.visible,false);
 assert.equal(e.pinned,false);assert.equal(e.civilizationLevel,.8);assert.equal(Object.hasOwn(e,'dimensionState'),false);
 w.dispose();sourceCounts.forEach(count=>assert.equal(count(),0));near(geo.attributes.position.getX(0),999);
});

test('foil checkpoint is captured once privately copied and consumed once including falsy payload',async()=>{
 let captures=0;const restores=[],source={entities:[{id:'x',pos:[1,2,3]}]};
 const {weapons:w}=await setup({capture:()=>{captures++;return source;},restore:s=>restores.push(s)});
 w.placeFoil(V());w.placeFoil(V(20));source.entities[0].pos[0]=99;
 assert.equal(captures,1);assert.equal(Object.hasOwn(w,'restorePoint'),false);assert.equal(w.restoreDimensions(),true);assert.equal(restores[0].entities[0].pos[0],1);
 assert.equal(w.restoreDimensions(),false);assert.equal(restores.length,1);w.placeFoil(V());assert.equal(captures,2);w.reset();assert.equal(w.restoreDimensions(),false);w.dispose();
 const {weapons:f}=await setup({capture:()=>0,restore:s=>restores.push(s)});f.placeFoil(V());f.restoreDimensions();assert.equal(restores.at(-1),0);f.dispose();
});

test('only outward escape outrunning the front is spared; threat follows the foil plane',async()=>{
 const outward=body('outward',V(1),V(30)),inward=body('inward',V(1,.2),V(-30,-30));
 const {weapons:w}=await setup({getEntities:()=>[outward,inward]});w.placeFoil(V(),{normal:V(0,0,1),sealedDuration:0,drift:V()});w.update(.1);
 assert.equal(outward.dimensionEscaped,true);assert.equal(outward.dimensionState,undefined);assert.equal(inward.dimensionState,'flattening');
 assert.equal(w.isFoilThreatened(body('near',V(2,2))),true);assert.equal(w.isFoilThreatened(body('high',V(2,2,200))),false);w.dispose();
});

test('civilization needs continuous temperate time and drives original and dynamic uniforms',async()=>{
 const [, {createCivilizationEngine}]=await imports;
 const original={surface:new THREE.Mesh(new THREE.SphereGeometry(),new THREE.ShaderMaterial({uniforms:{uCivilization:{value:0}}}))};
 const dynamic={uniforms:{uCivilization:{value:0}},ecology:{habitable:true,family:'rocky'}},a=earth('original'),b=earth('dynamic'),events=[];
 const engine=createCivilizationEngine({getVisual:e=>e===a?original:dynamic,getTemperature:()=>285,onEvent:(...v)=>events.push(v),settleTime:2,growthTime:4});
 const entities=[star(),a,b];engine.update(2,entities);near(a.civilizationLevel,0);engine.update(1,entities);near(a.civilizationLevel,.25);
 near(original.surface.material.uniforms.uCivilization.value,.25);near(dynamic.uniforms.uCivilization.value,.25);
 engine.update(1,entities);near(a.civilizationLevel,.5);assert.equal(events.filter(e=>e[0]==='夜面文明微光').length,2);
 const snapshot=engine.serialize();engine.update(0,entities);assert.deepEqual(engine.serialize(),snapshot);
 engine.setPaused(true);engine.update(20,entities);assert.deepEqual(engine.serialize().states,snapshot.states);engine.setPaused(false);engine.update(2,entities);near(a.civilizationLevel,1);
 original.surface.geometry.dispose();original.surface.material.dispose();
});

test('no stars unstable sources ineligible ecology and thermal imbalance block accumulation',async()=>{
 const [, {createCivilizationEngine}]=await imports,e=earth(),s=star();
 const engine=createCivilizationEngine({settleTime:1,growthTime:1,getTemperature:()=>285});
 engine.update(100,[e]);near(e.civilizationLevel,0);s.unstable=true;engine.update(100,[s,e]);near(e.civilizationStableTime,0);
 s.unstable=false;e.habitable=false;engine.update(100,[s,e]);near(e.civilizationLevel,0);e.habitable=true;engine.update(3,[s,e]);near(e.civilizationLevel,1);
 engine.update(2,[s,e],{getTemperature:()=>500});assert.ok(e.civilizationLevel<1);near(e.civilizationStableTime,0);assert.equal(engine.getState(e).reason,'hot');
 engine.update(10,[s,e],{getTemperature:()=>100});near(e.civilizationLevel,0);assert.equal(engine.getState(e).reason,'cold');
});

test('disasters orbit shocks foil threat and dimensional death extinguish lights with recovery',async()=>{
 const [, {createCivilizationEngine}]=await imports,e=earth(),s=star(),uniforms={uCivilization:{value:0}},events=[];
 const engine=createCivilizationEngine({getVisual:()=>uniforms,getTemperature:()=>285,onEvent:(...v)=>events.push(v),settleTime:1,growthTime:1,fadeTime:2,recoveryTime:3});
 engine.update(2,[s,e]);near(e.civilizationLevel,1);engine.notifyDisaster(e,{reason:'particle',hold:3});
 engine.update(1,[s,e]);near(e.civilizationLevel,.5);near(e.civilizationStableTime,0);
 engine.update(1,[s,e]);near(e.civilizationLevel,0);assert.equal(events.filter(e=>e[0]==='夜面星火熄灭').length,1);
 engine.update(3,[s,e]);near(e.civilizationLevel,1);e.pos.multiplyScalar(1.3);engine.update(.1,[s,e]);assert.equal(engine.getState(e).reason,'orbit-change');
 e.pos.divideScalar(1.3);engine.update(10,[s,e]);near(e.civilizationLevel,1);
 engine.update(1,[s,e],{getThreat:()=>true});near(e.civilizationLevel,.5);assert.equal(engine.getState(e).reason,'foil');
 e.dimensionState='flattening';engine.update(.01,[s,e]);near(e.civilizationLevel,0);near(uniforms.uCivilization.value,0);
 delete e.dimensionState;engine.update(2,[s,e]);near(e.civilizationLevel,1);engine.notifyDisaster(e,{reason:'annihilation',instant:true});near(e.civilizationLevel,0);near(uniforms.uCivilization.value,0);
});

test('civilization time step invariance private reads and versioned main-owned save restore',async()=>{
 const [, {createCivilizationEngine}]=await imports,s=star(),a=earth('a'),b=earth('b'),opts={settleTime:2,growthTime:4,getTemperature:()=>285};
 const one=createCivilizationEngine(opts),many=createCivilizationEngine(opts);one.update(5,[s,a]);for(let i=0;i<50;i++)many.update(.1,[s,b]);near(a.civilizationLevel,b.civilizationLevel);
 const saved=one.serialize(),state=one.getState(a);state.level=999;saved.states.find(s=>s.id==='a').level=.4;near(one.getState(a).level,.75);
 const replacement=earth('a'),uniforms={uCivilization:{value:0}};one.restore(saved,[s,replacement],{getVisual:()=>uniforms});
 near(replacement.civilizationLevel,.4);near(uniforms.uCivilization.value,.4);one.update(1,[s,replacement],{getVisual:()=>uniforms});near(replacement.civilizationLevel,.65);
 one.update(1,[s]);assert.equal(one.getState('a'),null);near(replacement.civilizationLevel,0);assert.throws(()=>one.restore({version:9,states:[]},[s]),/version 1/);
 one.reset([s,replacement]);near(replacement.civilizationLevel,0);assert.deepEqual(one.getState(),[]);
});

test('foil arming and front arrival leave only actual post-contact time for flattening',async()=>{
 const e=body('center',V()),{weapons:w}=await setup({getEntities:()=>[e]});
 w.placeFoil(V(),{drift:V()});w.update(2);near(w.prints[0].age,0);assert.equal(e.dimensionState,'flattening');
 w.update(1.25);near(w.prints[0].age,1.25);assert.equal(e.dimensionState,'flattening');w.update(1.25);assert.equal(e.dimensionState,'flat');w.dispose();
 const edge=body('edge',V(12),V(),{radius:.15}),{weapons:f}=await setup({getEntities:()=>[edge]});
 f.placeFoil(V(),{drift:V()});f.update(4);near(f.prints[0].age,.05);assert.equal(edge.dimensionState,'flattening');f.dispose();
});

test('a shared remnants render root is copied and released once for multiple entities',async()=>{
 const root=new THREE.Group(),source=new THREE.Mesh(new THREE.SphereGeometry(),new THREE.MeshBasicMaterial());root.add(source);
 const a=body('dust-a',V()),b=body('dust-b',V(.2));
 const {weapons:w,scene}=await setup({getEntities:()=>[a,b],getVisuals:()=>root});scene.add(root);
 const sourceCounts=[source.geometry,source.material].map(disposals);
 w.placeFoil(V(),{sealedDuration:0,drift:V()});w.update(.1);assert.equal(w.prints.length,2);
 assert.equal(w.prints.reduce((n,p)=>n+p.snapshots.length,0),1);
 const cloned=w.prints[0].snapshots[0].clone.children[0],privateCounts=[cloned.geometry,cloned.material].map(disposals);
 w.reset();assert.equal(root.visible,true);privateCounts.forEach(c=>assert.equal(c(),1));w.dispose();sourceCounts.forEach(c=>assert.equal(c(),0));
 source.geometry.dispose();source.material.dispose();
});

test('remnant transit does not change the main entity-only strike callback contract',async()=>{
 const remnant=body('fragment',V(3)),planet=body('planet',V(8)),strikes=[];
 const {weapons:w}=await setup({getEntities:()=>[planet],onStrike:e=>strikes.push(e.id)});
 w.launchParticle(V(),V(100));w.update(.1,{remnants:[remnant]});assert.deepEqual(strikes,['planet']);w.dispose();
});

test('direct uniforms adapters retain dynamic ecology eligibility',async()=>{
 const [, {createCivilizationEngine}]=await imports,s=star();
 const e=earth('lava');delete e.habitable;e.dynVisual={ecology:{family:'rocky',habitable:false},uniforms:{uCivilization:{value:0}}};
 const engine=createCivilizationEngine({getVisual:e=>e.dynVisual?.uniforms,getTemperature:()=>285,settleTime:0,growthTime:1});
 engine.update(10,[s,e]);near(e.civilizationLevel,0);e.dynVisual.ecology={family:'rocky',habitable:true};engine.update(1,[s,e]);near(e.civilizationLevel,1);near(e.dynVisual.uniforms.uCivilization.value,1);
});

test('sprite halos become frozen UV paint geometry on an arbitrary final plane',async()=>{
 const camera=new THREE.PerspectiveCamera();camera.position.set(7,9,12);camera.lookAt(0,0,0);camera.updateMatrixWorld();
 const map=new THREE.Texture(),material=new THREE.SpriteMaterial({map,color:0x78bfff,rotation:.3}),sprite=new THREE.Sprite(material);sprite.scale.set(4,3,1);
 const sourceCounts=[map,material,sprite.geometry].map(disposals),e=body('halo',V());
 const {weapons:w,scene}=await setup({camera,getEntities:()=>[e],getVisuals:()=>sprite});scene.add(sprite);
 const foil=w.placeFoil(V(),{normal:V(2,3,-1),sealedDuration:0,drift:V()});w.update(.1);
 const paint=w.prints[0].snapshots[0].clone;assert.equal(paint.isMesh,true);assert.equal(paint.material.map,map);assert.equal(paint.geometry.attributes.uv.count,4);
 const frozen=geometryVertices(paint).map(p=>p.toArray());camera.position.set(-10,-2,4);camera.lookAt(0,0,0);assert.deepEqual(geometryVertices(paint).map(p=>p.toArray()),frozen);
 w.update(3);for(const p of geometryVertices(paint))near(p.clone().sub(foil.pos).dot(foil.normal),0,1e-6);
 w.restoreDimensions();w.dispose();sourceCounts.forEach(c=>assert.equal(c(),0));material.dispose();map.dispose();
});
