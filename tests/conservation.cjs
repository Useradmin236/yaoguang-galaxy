const assert=require('node:assert/strict');
const {test}=require('node:test');
const THREE=require('three');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const modulePromise=import(pathToFileURL(path.resolve(__dirname,'../sandbox-conservation.js')).href);
const v=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);
const body=(id,mass,pos=v(),vel=v(),extra={})=>({id,mass,pos,vel,radius:.01,temperature:0,alive:true,...extra});
const near=(actual,expected,tolerance=1e-9,label='value')=>assert.ok(Math.abs(actual-expected)<=tolerance,label+': '+actual+' vs '+expected);
const nearVector=(actual,expected,tol=1e-9)=>assert.ok(new THREE.Vector3(...actual).distanceTo(expected)<=tol,'vector '+actual+' vs '+expected.toArray());
function audit(e,tol=1e-8){
 const l=e.ledger();
 near(l.massError,0,tol,'mass ledger');nearVector(l.momentumError,v(),tol);
 near(l.accountingResidual,0,tol,'energy accounting');
 near(l.energyError,l.numericalGain-l.numericalDissipation,tol,'reported physical drift');
 return l;
}

test('destruction -> self-gravity -> live newborn: physical inventories and radiation',async()=>{
 const {createConservationEngine}=await modulePromise,entities=[],events=[];
 let e;
 e=createConservationEngine({THREE,getExternal:()=>entities,onEvent:(...a)=>events.push([...a,e.stats().clock]),
  onBirth:data=>{const b={...data,id:'newborn',alive:true};entities.push(b);return b;}});
 const sources=[body('a',.12,v(-1),v(24,2),{radius:1.2,temperature:280}),
  body('b',.12,v(1),v(-24,2),{radius:1.2,temperature:280})];
 // Analytic two-source energy includes softened gravitational binding.
 const originalEnergy=.24*.002*280+(.12*24**2+.5*.24*2**2)-150*.12**2/Math.sqrt(4+.672**2);
 near(e.totals(sources).energy,originalEnergy);
 e.fracture(sources,{spread:4});
 near(e.stats().mass,.24);nearVector(e.stats().momentum,v(0,.48));
 near(e.ledger().current.energy,originalEnergy,1e-8);
 const variance=()=>{const t=e.totals();return e.fragments.reduce((n,f)=>n+f.mass*f.pos.distanceToSquared(t.center),0)/t.mass;};
 const initialSpread=variance();e.step(.16);
 assert.ok(variance()>initialSpread,'bound ejecta must first visibly disperse');
 for(let i=0;i<160;i++)e.step(.08);
 assert.ok(entities.length>0,'bound massive fragments must actually form a live body');
 assert.ok(events.findIndex(a=>a[0]==='撞碎 · 引力残骸云')<events.findIndex(a=>a[0]==='残骸云回拢'));
 assert.ok(events.findIndex(a=>a[0]==='残骸云回拢')<events.findIndex(a=>a[0]==='原星凝结成型'));
 assert.ok(events.find(a=>a[0]==='残骸云回拢')[3]>.5,'gathering follows flight, not an immediate overlapping fixture');
 const l=audit(e);
 near(l.current.mass,.24);nearVector(l.current.momentum,v(0,.48),1e-8);
 near(l.current.energy+l.radiated-originalEnergy,l.numericalError,1e-8);
 assert.ok(l.radiated>0,'cooling emits real booked energy');
 assert.ok(l.collisionHeat>0,'inelastic collision heat is real');
 assert.ok(Math.abs(l.numericalError)<originalEnergy*.01,'resolved collapse drift stays below 1%');
 for(const b of entities){near(b.thermal,b.mass*.002*b.temperature);near(b.storedThermal,b.thermal);}
});

test('64-particle budget retains every cloud and never fakes accretion',async()=>{
 const {createConservationEngine}=await modulePromise,e=createConservationEngine({THREE,getG:()=>0,coolingRate:0});
 for(let i=0;i<12;i++){
  e.fracture([body('source-'+i,1,v(i*10),v(1,2,3),{thermal:10})]);
  assert.ok(e.fragments.length<=64);
  near(e.stats().mass,i+1,1e-10);nearVector(e.stats().momentum,v(i+1,2*(i+1),3*(i+1)),1e-9);
  near(e.ledger().current.energy,17*(i+1),1e-8);
 }
 const l=audit(e);assert.ok(l.resolution.budget===0);
 assert.ok(e.fragments.every(f=>f.gathered===1),'compression must not masquerade as physical mergers');
 const inherited=e.fragments.reduce((map,f)=>{for(const [id,m] of Object.entries(f.origins))map[id]=(map[id]||0)+m;return map;},{});
 assert.equal(Object.keys(inherited).length,12);
 for(const mass of Object.values(inherited))near(mass,1);
});

test('analytic softened binary: orbit, force/potential consistency and visible numerical drift',async()=>{
 const {createConservationEngine}=await modulePromise;
 const e=createConservationEngine({THREE,getG:()=>1,getSoftening:()=>.5,coolingRate:0});
 const speed=Math.sqrt(2/4.25**1.5),energy=speed**2-1/Math.sqrt(4.25);
 const s=e.capture();
 s.fragments=[[-1,speed],[1,-speed]].map(([x,vy],i)=>({id:'f'+i,cloud:i+1,origins:{[i+1]:1},
  mass:1,pos:[x,0,0],vel:[0,vy,0],radius:.01,thermal:0,bindingEnergy:0,age:0,gathered:1}));
 s.clouds=[[1,{mass:1,start:0,stage:0,initialSpread:0}],[2,{mass:1,start:0,stage:0,initialSpread:0}]];
 s.accounts.initial={mass:2,momentum:[0,0,0],energy};e.restore(s);
 e.step(.001);
 // At +1 the Newton/Plummer initial acceleration points toward -1.
 near(e.fragments[1].vel.x/.001,-2/4.25**1.5,2e-7,'softened acceleration');
 for(let i=0;i<150;i++)e.step(.04);
 for(const f of e.fragments)near(f.pos.length(),1,5e-5,'binary orbital radius');
 const l=audit(e);near(l.current.energy,energy,1e-6);
 assert.ok(l.numericalGain+l.numericalDissipation>0,'integration errors are reported, not converted to heat');
 near(l.current.thermal,0);near(l.current.binding,0);
});

test('external reaction and pinned support: momentum transfer is symmetric',async()=>{
 const {createConservationEngine}=await modulePromise;
 for(const pinned of [false,true]){
  const star=body('star',2,v(10),v(),{pinned});
  const e=createConservationEngine({THREE,getG:()=>3,getExternal:()=>[star],coolingRate:0,
   getSoftening:()=>.5,getPairGravityMult:()=>2});
  e.fracture([body('debris',1,v(),v(),{thermal:100})],{spread:.1});
  const before=e.ledger().current.momentum;e.step(.001);
  const l=audit(e);
  if(pinned){nearVector(star.vel.toArray(),v());assert.ok(l.supportImpulse[0]>0);}
  else {assert.ok(star.vel.x<0);nearVector(l.current.momentum,new THREE.Vector3(...before),1e-8);}
 }
});

test('absorption preserves pre-existing heat, COM, mass and momentum',async()=>{
 const {createConservationEngine}=await modulePromise;
 const host=body('host',3,v(),v(0,2),{radius:2,thermal:0,storedThermal:999});
 const e=createConservationEngine({THREE,getG:()=>0,getExternal:()=>[host],coolingRate:0});
 e.fracture([body('source',1,v(),v(4),{thermal:8})],{spread:0});
 near(e.ledger().current.thermal,8); // thermal:0 beats stale temperature/storedThermal.
 e.step(.01);
 assert.equal(e.fragments.length,0);near(host.mass,4);
 nearVector(host.vel.toArray(),v(1,1.5));nearVector(host.pos.toArray(),v(.01));
 // Initial K=14, final K=6.5: 7.5 units become heat.
 near(host.thermal,15.5);near(host.storedThermal,15.5);audit(e);
});

test('explicit injection, clamped radiation and exact zero heat',async()=>{
 const {createConservationEngine}=await modulePromise,e=createConservationEngine({THREE,getG:()=>0,coolingRate:0});
 e.fracture([body('cold',1,v(),v(),{thermal:0,temperature:900})]);
 near(e.stats().thermal,0);near(e.injectEnergy(12),12);near(e.recordRadiation(5),5);
 near(e.stats().thermal,7);near(e.recordRadiation(100),7);near(e.stats().thermal,0);
 near(e.ledger().radiated,12);audit(e);
 const state=JSON.stringify(e.capture());
 assert.throws(()=>e.injectEnergy(-1));assert.throws(()=>e.step(Infinity));assert.throws(()=>e.recordRadiation(1,'missing'));
 assert.equal(JSON.stringify(e.capture()),state,'invalid calls are atomic');
});

test('JSON capture/restore reproduces trajectory, radiation, lineage and external reaction',async()=>{
 const {createConservationEngine}=await modulePromise;
 const host=body('host',2,v(20));
 const e=createConservationEngine({THREE,getExternal:()=>[host]});
 e.fracture([body('source',.24,v(),v(0,2),{thermal:70})]);e.step(.3);
 const saved=JSON.parse(JSON.stringify(e.capture())),identity=e.fragments;
 e.step(.2);const expected=e.capture();
 e.restore(saved);assert.equal(e.fragments,identity);e.step(.2);
 assert.deepEqual(e.capture(),expected,'all integration and accounting state replays');
 const invalid=JSON.parse(JSON.stringify(saved));invalid.fragments[0].thermal=-1;
 const before=e.capture();assert.throws(()=>e.restore(invalid));assert.deepEqual(e.capture(),before);
 e.reset();assert.equal(e.fragments.length,0);assert.equal(e.stats().radiated,0);assert.equal(e.stats().births,0);audit(e);
});

test('transaction recovers deleted mass and cancels ambient impulse without inventing energy',async()=>{
 const {createConservationEngine}=await modulePromise;
 const doomed=body('doomed',1,v(-3),v(2),{thermal:20}),ambient=body('ambient',2,v(10),v(0,1),{thermal:10});
 const entities=[doomed,ambient],e=createConservationEngine({THREE,getG:()=>0,getExternal:()=>entities});
 const cp=e.beginTransaction();doomed.alive=false;ambient.vel.add(v(30,7));
 const result=e.endTransaction(cp);
 assert.equal(result.ok,true);near(result.massRecovered,1);assert.ok(result.kineticRemoved>0);
 assert.equal(doomed.alive,false);assert.equal(ambient.mass,2);
 const l=audit(e);near(l.current.mass,3);nearVector(l.current.momentum,v(2,2));
 near(l.current.energy,cp.totals.energy,1e-8);near(l.injected,0);near(l.radiated,0);
 assert.equal(l.transactions,1);
});

test('transaction removes synthetic mass and accounts real potential release as heat',async()=>{
 const {createConservationEngine}=await modulePromise;
 const a=body('a',1,v(-3),v(),{thermal:100}),b=body('b',1,v(3),v(),{thermal:100});
 const e=createConservationEngine({THREE,getG:()=>2,getSoftening:()=>.5,getExternal:()=>[a,b]});
 const cp=e.beginTransaction();a.mass=3;a.pos.set(-1,0,0);b.pos.set(1,0,0);
 const r=e.endTransaction(cp,{energy:5});
 assert.equal(r.ok,true);near(r.massRemoved,2);near(a.mass,1);
 assert.ok(r.potentialChange<0);assert.ok(r.thermalAdded>0);
 near(e.ledger().current.energy,cp.totals.energy+5);near(e.ledger().injected,5);audit(e);
});

test('infeasible transaction remains atomic and abort restores physical state and unlocks',async()=>{
 const {createConservationEngine}=await modulePromise;
 const a=body('a',1,v(-.1)),b=body('b',1,v(.1)),entities=[a,b];
 const e=createConservationEngine({THREE,getG:()=>10,getSoftening:()=>.5,getExternal:()=>entities});
 const before=e.capture(),cp=e.beginTransaction();
 a.pos.set(-10,0,0);b.pos.set(10,0,0);a.radius=3;a.mass=1.2;
 const newborn=body('accidental',.3,v(5));entities.push(newborn);
 const afterMutation=[a.mass,b.mass,newborn.mass,a.pos.x];
 const failed=e.endTransaction(cp);
 assert.equal(failed.ok,false);assert.equal(failed.reason,'insufficient-energy');assert.ok(failed.requiredEnergy>0);
 assert.deepEqual([a.mass,b.mass,newborn.mass,a.pos.x],afterMutation,'failed repair applies no partial mutations');
 const aborted=e.abortTransaction(cp);
 assert.equal(newborn.alive,false);assert.ok(aborted.discarded.includes(newborn));assert.ok(aborted.restored.includes(a));
 assert.deepEqual(e.capture(),before);audit(e);
 const next=e.beginTransaction();assert.equal(e.endTransaction(next).ok,true);
 assert.throws(()=>e.endTransaction(next));assert.throws(()=>e.abortTransaction(cp));
});

test('host changes are visible boundary flows, never mislabeled as solver accuracy',async()=>{
 const {createConservationEngine}=await modulePromise,host=body('host',1);
 const e=createConservationEngine({THREE,getG:()=>0,getExternal:()=>[host]});
 host.vel.set(3,0,0);
 const l=e.ledger();near(l.boundary.energy,4.5);nearVector(l.boundary.momentum,v(3));
 near(l.numericalError,0);audit(e);
});

test('cold merger retains removed internal gravitational binding; radius remap is explicit',async()=>{
 const {createConservationEngine}=await modulePromise;
 const a=body('a',1,v(-1)),b=body('b',1,v(1));
 const e=createConservationEngine({THREE,getG:()=>2,getSoftening:(a,b)=>.5*(a.radius+b.radius),
  getExternal:()=>[a,b]});
 const cp=e.beginTransaction();a.mass=2;a.pos.set(0,0,0);a.radius=2;b.alive=false;
 const r=e.endTransaction(cp);assert.equal(r.ok,true);assert.ok(r.bindingRemap<0);
 near(a.bindingEnergy,-2/Math.sqrt(4+.01**2));near(e.ledger().current.energy,cp.totals.energy);audit(e);
 b.alive=true;b.mass=1;b.pos.set(10,0,0);b.thermal=0;
 const next=e.beginTransaction();a.radius=3;
 const remap=e.endTransaction(next);assert.equal(remap.ok,true);
 assert.ok(remap.bindingRemap<0);near(remap.thermalAdded,0,1e-9);audit(e);
});

test('host bracket exposes integration errors, deducts event budgets and radiation once',async()=>{
 const {createConservationEngine}=await modulePromise;
 const a=body('a',1,v(),v(),{thermal:20}),b=body('b',1,v(10),v(),{thermal:10});
 const entities=[a,b],e=createConservationEngine({THREE,getG:()=>0,getExternal:()=>entities});
 const host=e.beginHostStep();
 assert.throws(()=>e.beginHostStep());
 a.vel.set(3,0,0); // Deliberate host integrator error: +4.5 energy, +3 momentum.
 const cp=e.beginTransaction();b.alive=false;
 assert.equal(e.endTransaction(cp,{energy:2}).ok,true);
 near(e.recordRadiation(5,a),5);
 const r=e.endHostStep(host);
 near(r.energyError,4.5);near(r.massError,0);nearVector(r.momentumError,v(3));
 const l=e.ledger();near(l.boundary.energy,0);near(l.hostNumericalError,4.5);
 near(l.energyError,4.5);near(l.accountingResidual,0);near(l.injected,2);near(l.radiated,5);
 nearVector(l.hostMomentumError,v(3));
 assert.throws(()=>e.endHostStep(host));
 const clean=e.beginHostStep();const abort=e.beginTransaction();a.pos.set(99,0,0);e.abortTransaction(abort);
 near(e.endHostStep(clean).energyError,0);
});

test('transaction-created remnants complete a self-gravity rebirth with a bounded real energy budget',async()=>{
 const {createConservationEngine}=await modulePromise;
 const source=body('source',.24,v(),v(0,2),{radius:1.5,thermal:70}),entities=[source],born=[];
 const e=createConservationEngine({THREE,getExternal:()=>entities,
  onBirth:data=>{const b={...data,alive:true,id:'birth'};born.push(b);entities.push(b);return b;}});
 const before=e.ledger().current,cp=e.beginTransaction();source.alive=false;
 assert.equal(e.endTransaction(cp).ok,true);near(e.ledger().current.energy,before.energy);
 for(let i=0;i<100;i++)e.step(.08);
 assert.ok(born.length>0);const l=audit(e);
 near(l.current.mass,before.mass);nearVector(l.current.momentum,new THREE.Vector3(...before.momentum),1e-8);
 near(l.current.energy+l.radiated-before.energy,l.numericalError,1e-8);
 near(l.imported.mass,0);near(l.injected,0);
});
