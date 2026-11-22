import {STELLAR_LIGHTING_GLSL} from './stellar-lighting.js';

// Renderer-independent, bounded massive remnants. Units follow the sandbox:
// thermal = mass * .002 * temperature; potential uses the SAME softened kernel
// as force. Hook multipliers/softening must be symmetric and position-independent.
// Host gravity must disable force caps to use this potential.
export function createConservationEngine({
 THREE, getG=()=>150, getExternal=()=>[], onBirth=()=>null, onAbsorb=()=>{}, onEvent=()=>{},
 getPairGravityMult=()=>1,
 getSoftening=(a,b)=>a.cloud!=null&&b.cloud!=null?.08:Math.max(.25,((a.radius||0)+(b.radius||0))*.28),
 coolingRate=.045, ambientTemperature=280
}){
 const fragments=[], clouds=new Map(), heatCapacity=.002, budget=64;
 const vector=()=>new THREE.Vector3();
 const finite=(n,label)=>{if(!Number.isFinite(n))throw new TypeError(label+' must be finite');return n;};
 const nonnegative=(n,label)=>{finite(n,label);if(n<0)throw new RangeError(label+' must be nonnegative');return n;};
 nonnegative(coolingRate,'coolingRate');nonnegative(ambientTemperature,'ambientTemperature');
 let serial=0, clock=0, births=0, transaction=null,evolving=false,hostStep=null;
 const checkpoints=new WeakMap();
 const emptyFlow=()=>({mass:0,momentum:[0,0,0],energy:0});
 const newAccounts=()=>({
  initial:emptyFlow(),imported:emptyFlow(),exported:emptyFlow(),boundary:emptyFlow(),
  injected:0,radiated:0,numerical:0,numericalGain:0,numericalDissipation:0,hostNumerical:0,
  hostMomentumError:[0,0,0],hostMassError:0,
  supportImpulse:[0,0,0],collisionHeat:0,budgetHeat:0,resolution:{collision:0,budget:0,birth:0,absorb:0,transaction:0},
  transactions:0,substepLimitHits:0
 });
 let accounts=newAccounts(), last=null;
 const external=()=>[...new Set(getExternal())].filter(b=>b.alive!==false&&b.mass>0&&!fragments.includes(b));
 const scene=()=>[...fragments,...external()];
 function heat(b){
  // Explicit zero is meaningful; storedThermal is an absolute heat inventory.
  return nonnegative(b.thermal??b.storedThermal??b.mass*heatCapacity*(b.temperature??280),'thermal');
 }
 function setHeat(b,value){b.thermal=value;if(b.cloud==null)b.storedThermal=value;b.temperature=b.mass?value/(b.mass*heatCapacity):0;}
 function kernel(a,b){
  const soft=nonnegative(getSoftening(a,b),'softening');
  const strength=finite(getG(),'G')*finite(getPairGravityMult(a,b),'pair gravity multiplier');
  const r2=a.pos.distanceToSquared(b.pos)+soft*soft;
  if(!(r2>0))throw new RangeError('coincident gravity requires positive softening');
  return {r2,strength};
 }
 function pairPotential(a,b){const {r2,strength}=kernel(a,b);return -strength*a.mass*b.mass/Math.sqrt(r2);}
 function totals(list=fragments){
  const momentum=vector(), center=vector();let mass=0,kinetic=0,thermal=0,potential=0,binding=0;
  for(const b of list){
   nonnegative(b.mass,'mass');mass+=b.mass;momentum.addScaledVector(b.vel,b.mass);center.addScaledVector(b.pos,b.mass);
   kinetic+=.5*b.mass*b.vel.lengthSq();thermal+=heat(b);binding+=finite(b.bindingEnergy??0,'bindingEnergy');
  }
  for(let i=0;i<list.length;i++)for(let j=i+1;j<list.length;j++)potential+=pairPotential(list[i],list[j]);
  if(mass)center.divideScalar(mass);
  return {mass,momentum,center,kinetic,thermal,potential,binding,energy:kinetic+thermal+potential+binding};
 }
 const plain=t=>({...t,momentum:t.momentum.toArray(),center:t.center.toArray()});
 function flowAdd(flow,t,sign=1){
  flow.mass+=sign*t.mass;flow.energy+=sign*t.energy;
  for(let i=0;i<3;i++)flow.momentum[i]+=sign*t.momentum.getComponent(i);
 }
 function difference(a,b){return {mass:a.mass-b.mass,momentum:a.momentum.clone().sub(b.momentum),energy:a.energy-b.energy};}
 function observe(){
  const t=totals(scene());
  if(last&&!transaction&&!evolving&&!hostStep)flowAdd(accounts.boundary,difference(t,last));
  if(!evolving)last=t;return t;
 }
 last=totals(scene());flowAdd(accounts.initial,last);
 function finish(){last=totals(scene());}
 function bookNumerical(error,host=false){
  accounts.numerical+=error;if(host)accounts.hostNumerical+=error;
  if(error<0)accounts.numericalDissipation-=error;else accounts.numericalGain+=error;
 }
 function cloneBody(b){
  return {...b,pos:b.pos.clone(),vel:b.vel.clone(),thermal:heat(b),bindingEnergy:b.bindingEnergy??0,
   origins:b.origins?{...b.origins}:undefined,acc:vector(),next:vector()};
 }
 function mergeIn(list,a,b,kind,all,diagnostics){
  const before=totals(all()).potential, mass=a.mass+b.mass;
  const relative=a.vel.clone().sub(b.vel);
  const lost=.5*a.mass*b.mass/mass*relative.lengthSq();
  a.pos.multiplyScalar(a.mass).addScaledVector(b.pos,b.mass).divideScalar(mass);
  a.vel.multiplyScalar(a.mass).addScaledVector(b.vel,b.mass).divideScalar(mass);
  const thermal=heat(a)+heat(b)+lost;
  a.mass=mass;a.radius=Math.cbrt(a.radius**3+b.radius**3);
  a.bindingEnergy=(a.bindingEnergy??0)+(b.bindingEnergy??0);
  a.age=Math.max(a.age||0,b.age||0);
  // Budget coarsening alone is NOT evidence of physical accretion.
  a.gathered=kind==='budget'?Math.max(a.gathered||1,b.gathered||1):(a.gathered||1)+(b.gathered||1);
  for(const [id,m] of Object.entries(b.origins||{[b.cloud]:b.mass}))a.origins[id]=(a.origins[id]||0)+m;
  list.splice(list.indexOf(b),1);setHeat(a,thermal);
  const remap=before-totals(all()).potential;
  // Eliminated pair separations remain unresolved binding energy. This is NOT
  // heat or an integration correction; the signed remap is separately audited.
  a.bindingEnergy+=remap;diagnostics.resolution[kind]+=remap;
  if(kind==='budget')diagnostics.budgetHeat+=lost;else diagnostics.collisionHeat+=lost;
 }
 function makeRoom(list,needed,all,diagnostics){
  while(list.length+needed>budget){
   let pair=null,score=Infinity;
   for(let i=0;i<list.length;i++)for(let j=i+1;j<list.length;j++){
    const a=list[i],b=list[j],s=a.pos.distanceToSquared(b.pos);
    if(s<score){score=s;pair=[a,b];}
   }
   if(!pair)throw new RangeError('particle budget cannot hold incoming matter');
   mergeIn(list,...pair,'budget',all,diagnostics);
  }
 }
 function ejecta(sources,id,{spread=null,energy=0}={}){
  const t=totals(sources), count=24, meanVelocity=t.momentum.clone().divideScalar(t.mass);
  const relative=Math.max(0,t.kinetic-.5*t.mass*meanVelocity.lengthSq());
  const radius=spread??Math.max(1.7,Math.cbrt(sources.reduce((n,s)=>n+(s.radius||1)**3,0))*1.2);
  nonnegative(radius,'spread');
  const expansion=Math.min(Math.sqrt(2*Math.abs(getG())*t.mass/Math.max(radius,.08))*.24,
   Math.sqrt(Math.max(0,relative+energy)*.012/t.mass));
  const offsets=[],speeds=[],pm=vector(),vm=vector();
  for(let i=0;i<count;i++){
   const y=1-2*(i+.5)/count,angle=i*2.399963229728653;
   const dir=new THREE.Vector3(Math.cos(angle)*Math.sqrt(1-y*y),y*.55,Math.sin(angle)*Math.sqrt(1-y*y));
   const p=dir.clone().multiplyScalar(radius*(.55+.4*(i*13%23)/23)),v=dir.multiplyScalar(expansion*(.7+.3*(i*7%19)/19));
   offsets.push(p);speeds.push(v);pm.add(p);vm.add(v);
  }
  pm.divideScalar(count);vm.divideScalar(count);
  const result=[];
  for(let i=0;i<count;i++){
   const mass=i===count-1?t.mass-result.reduce((n,f)=>n+f.mass,0):t.mass/count;
   result.push({id:'fragment-'+id+'-'+i,cloud:id,origins:{[id]:mass},mass,
    pos:t.center.clone().add(offsets[i].sub(pm)),vel:meanVelocity.clone().add(speeds[i].sub(vm)),
    radius:Math.max(.10,Math.cbrt(mass)*.65),thermal:t.thermal*mass/t.mass,
    bindingEnergy:t.binding*mass/t.mass,age:0,gathered:1,acc:vector(),next:vector()});
  }
  return {result,t};
 }
 function fracture(sources,{energy=0,spread=null}={}){
  nonnegative(energy,'energy');observe();
  const list=[...new Set(sources)].filter(s=>s.mass>0);if(!list.length)return null;
  const beforeList=scene(),before=totals(beforeList),incoming=list.filter(s=>!beforeList.includes(s));
  const imported=totals(incoming);
  for(const a of incoming)for(const b of beforeList)imported.energy+=pairPotential(a,b);
  const id=serial+1,{result}=ejecta(list,id,{spread,energy});
  // Build and validate the entire transformation before changing live matter.
  const planned=fragments.filter(f=>!list.includes(f)).map(cloneBody);
  const ext=external().filter(b=>!list.includes(b)),diag={resolution:{budget:0},collisionHeat:0,budgetHeat:0};
  makeRoom(planned,result.length,()=>[...planned,...ext],diag);planned.push(...result);
  const target=before.energy+imported.energy+energy;
  const delta=target-totals([...planned,...ext]).energy;
  const available=result.reduce((n,f)=>n+f.thermal,0);
  if(available+delta<-1e-9*Math.max(1,Math.abs(target)))throw new RangeError('fracture needs additional energy: '+(-available-delta));
  for(const f of result)setHeat(f,Math.max(0,(available+delta)*f.mass/list.reduce((n,s)=>n+s.mass,0)));
  for(const s of list)if(beforeList.includes(s)&&!fragments.includes(s))s.alive=false;
  fragments.splice(0,fragments.length,...planned);serial=id;
  const mass=result.reduce((n,f)=>n+f.mass,0);
  clouds.set(id,{mass,start:clock,stage:0,initialSpread:spreadOf(result)});
  flowAdd(accounts.imported,imported);accounts.injected+=energy;
  accounts.resolution.budget+=diag.resolution.budget;accounts.budgetHeat+=diag.budgetHeat;finish();
  onEvent('撞碎 · 引力残骸云',mass.toFixed(5)+' M☉ 转为 '+result.length+' 团真实物质，动能与势能变化进入热库。','shatter');
  return id;
 }
 function spreadOf(list){
  const t=totals(list);return t.mass?list.reduce((n,f)=>n+f.mass*f.pos.distanceToSquared(t.center),0)/t.mass:0;
 }
 function gathering(ids){
  for(const id of ids){const c=clouds.get(Number(id));if(c&&c.stage===0){
   c.stage=1;onEvent('残骸云回拢','自引力收缩或真实碰撞已发生；相对动能转入热库。','merger');
  }}
 }
 function kick(h,ext){
  for(let i=0;i<fragments.length;i++)for(let j=i+1;j<fragments.length;j++){
   const a=fragments[i],b=fragments[j];if(a.dimensionState||b.dimensionState)continue;const {r2,strength}=kernel(a,b),d=b.pos.clone().sub(a.pos);
   const impulse=d.multiplyScalar(h*strength*a.mass*b.mass/Math.pow(r2,1.5));
   a.vel.addScaledVector(impulse,1/a.mass);b.vel.addScaledVector(impulse,-1/b.mass);
  }
  for(const b of ext)for(const f of fragments){
   if(f.dimensionState)continue;
   const {r2,strength}=kernel(f,b),impulse=b.pos.clone().sub(f.pos).multiplyScalar(h*strength*f.mass*b.mass/Math.pow(r2,1.5));
   f.vel.addScaledVector(impulse,1/f.mass);
   if(!b.pinned)b.vel.addScaledVector(impulse,-1/b.mass);
   else for(let i=0;i<3;i++)accounts.supportImpulse[i]+=impulse.getComponent(i);
  }
 }
 function timeStep(remaining,ext,slots){
  let h=Math.min(.018,remaining);
  const all=[...fragments,...ext];
  for(let i=0;i<fragments.length;i++)for(let j=i+1;j<all.length;j++){
   const a=all[i],b=all[j],{r2,strength}=kernel(a,b);
   if(strength)h=Math.min(h,.12*Math.sqrt(Math.pow(r2,1.5)/(Math.abs(strength)*(a.mass+b.mass))));
  }
  if(h<remaining/slots){h=remaining/slots;accounts.substepLimitHits++;}
  return h;
 }
 function transfer(f,body,kind,before=totals(scene())){
  if(kind==='absorb'){
   const mass=body.mass+f.mass,lost=.5*body.mass*f.mass/mass*body.vel.distanceToSquared(f.vel);
   const thermal=heat(body)+heat(f)+lost;
   body.pos.multiplyScalar(body.mass).addScaledVector(f.pos,f.mass).divideScalar(mass);
   body.vel.multiplyScalar(body.mass).addScaledVector(f.vel,f.mass).divideScalar(mass);
   body.mass=mass;body.radius=Math.cbrt(body.radius**3+f.radius**3);
   body.bindingEnergy=(body.bindingEnergy??0)+(f.bindingEnergy??0);setHeat(body,thermal);
   accounts.collisionHeat+=lost;
  }else{
   body.mass=f.mass;body.pos.copy(f.pos);body.vel.copy(f.vel);
   body.bindingEnergy=f.bindingEnergy??0;setHeat(body,heat(f));
  }
  fragments.splice(fragments.indexOf(f),1);
  if(external().includes(body)){
   const remap=before.potential-totals(scene()).potential;
   body.bindingEnergy+=remap;accounts.resolution[kind]+=remap;
  }else{
   // An adapter returning a detached object exports real energy, including all
   // gravitational interactions removed from the live domain.
   const after=totals(scene()),remap=before.potential-after.potential;
   body.bindingEnergy+=remap;accounts.resolution[kind]+=remap;
   flowAdd(accounts.exported,difference(before,after));
  }
 }
 function step(dt){
  finite(dt,'dt');if(!(dt>0))return;
  if(transaction)throw new Error('step cannot run inside a disaster transaction');
  observe();if(!fragments.length)return;
  let remaining=dt;evolving=true;
  try{
  for(let k=0;remaining>0&&k<512;k++){
   const ext=external(),h=timeStep(remaining,ext,512-k),before=totals(scene());
   kick(h*.5,ext);for(const f of fragments)if(!f.dimensionState){f.pos.addScaledVector(f.vel,h);f.age+=h;}
   kick(h*.5,ext);
   const error=totals(scene()).energy-before.energy;
   // Includes error from the host/fragment operator split: this engine kicks,
   // but does not drift external bodies a second time.
   bookNumerical(error);
   clock+=h;remaining=Math.max(0,remaining-h);
   for(let i=0;i<fragments.length;i++)for(let j=fragments.length-1;j>i;j--){
    const a=fragments[i],b=fragments[j];
    if(a.dimensionState||b.dimensionState)continue;
    if(a.pos.distanceToSquared(b.pos)<(a.radius+b.radius)**2){
     gathering(new Set([...Object.keys(a.origins),...Object.keys(b.origins)]));
     mergeIn(fragments,a,b,'collision',scene,accounts);
    }
   }
   for(const [id,c] of clouds)if(c.stage===0){
    const members=fragments.filter(f=>f.origins[id]>0);
    if(members.length>1&&spreadOf(members)<c.initialSpread*.72)gathering([id]);
   }
   for(let i=fragments.length-1;i>=0;i--){
    const f=fragments[i];if(f.dimensionState)continue;
    const radiation=Math.max(0,heat(f)-f.mass*heatCapacity*ambientTemperature)*(-Math.expm1(-coolingRate*h));
    setHeat(f,heat(f)-radiation);accounts.radiated+=radiation;
    const absorber=external().find(b=>!b.pinned&&b.pos.distanceToSquared(f.pos)<=(b.radius+f.radius*.4)**2);
    if(absorber){transfer(f,absorber,'absorb');onAbsorb(absorber,f);continue;}
    const gathered=Object.entries(f.origins).some(([id,m])=>clouds.get(Number(id))?.stage===1&&m>=clouds.get(Number(id)).mass*.36);
    if(f.age>5.5&&f.gathered>=6&&gathered){
     const type=f.mass>=8?'bh':f.mass>=1.8?'star-red':f.mass>=.9?'brown-dwarf':'rocky';
     const data={type,mass:f.mass,pos:f.pos.clone(),vel:f.vel.clone(),temperature:heat(f)/(f.mass*heatCapacity),
      thermal:heat(f),storedThermal:heat(f),bindingEnergy:f.bindingEnergy??0,radius:Math.max(.8,Math.cbrt(f.mass)*3.2)};
     const beforeBirth=totals(scene()),body=onBirth(data);
     if(body){transfer(f,body,'birth',beforeBirth);births++;
      onEvent('原星凝结成型','继承 '+f.mass.toFixed(5)+' M☉、合动量与热库；冷却损失记入辐射。','merger');}
    }
   }
  }
  }finally{evolving=false;finish();}
 }
 function targets(target){
  const list=target==null?fragments:scene().filter(f=>f===target||f.id===target);
  if(target!=null&&list.length!==1)throw new RangeError('target must identify one live fragment or external entity');
  return list;
 }
 function injectEnergy(amount,target=null){
  nonnegative(amount,'energy');observe();const list=targets(target),mass=list.reduce((n,f)=>n+f.mass,0);
  if(amount&&!mass)throw new RangeError('no remnant heat reservoir');
  for(const f of list)setHeat(f,heat(f)+amount*f.mass/mass);
  accounts.injected+=amount;finish();return amount;
 }
 function recordRadiation(amount,target=null){
  nonnegative(amount,'radiation');observe();const list=targets(target),available=list.reduce((n,f)=>n+heat(f),0);
  const emitted=Math.min(amount,available);
  if(available)for(const f of list)setHeat(f,heat(f)*(1-emitted/available));
  accounts.radiated+=emitted;finish();return emitted;
 }
 // energyError is the actual physical residual after declared flows.
 // accountingResidual subtracts measured numerical drift ONLY to audit the
 // bookkeeping; it must never be presented as physical conservation accuracy.
 function ledger(){
  const t=observe(),a=accounts;
  const energyError=t.energy+a.exported.energy+a.radiated-a.initial.energy-a.imported.energy-a.injected-a.boundary.energy;
  const momentumError=t.momentum.clone();
  for(let i=0;i<3;i++)momentumError.setComponent(i,momentumError.getComponent(i)+a.exported.momentum[i]-a.initial.momentum[i]-a.imported.momentum[i]-a.boundary.momentum[i]-a.supportImpulse[i]);
  return {...structuredClone(a),current:plain(t),energyError,numericalError:a.numerical,
   hostNumericalError:a.hostNumerical,accountingResidual:energyError-a.numerical,
   massError:t.mass+a.exported.mass-a.initial.mass-a.imported.mass-a.boundary.mass,
   momentumError:momentumError.toArray()};
 }
 function stats(){
  const l=ledger(),t=totals();let externalPotential=0;
  for(const f of fragments)for(const b of external())externalPotential+=pairPotential(f,b);
  return {fragments:fragments.length,mass:t.mass,momentum:t.momentum.toArray(),
   kinetic:t.kinetic,thermal:t.thermal,potential:t.potential+externalPotential,selfPotential:t.potential,
   externalPotential,binding:t.binding,energy:t.energy+externalPotential,sceneEnergy:l.current.energy,sceneMass:l.current.mass,
   radiated:accounts.radiated,births,clouds:clouds.size,clock,
   energyError:l.energyError,numericalError:l.numericalError,hostNumericalError:l.hostNumericalError,accountingResidual:l.accountingResidual,
   massError:l.massError,momentumError:l.momentumError,substepLimitHits:accounts.substepLimitHits};
 }
 function bodyRecord(b,index){
  return {id:b.id??null,index,mass:b.mass,pos:b.pos.toArray(),vel:b.vel.toArray(),radius:b.radius??0,
   thermal:heat(b),bindingEnergy:b.bindingEnergy??0,alive:b.alive!==false,pinned:!!b.pinned,
   cloud:b.cloud,origins:b.origins?{...b.origins}:undefined,age:b.age??0,gathered:b.gathered??1};
 }
 // JSON-compatible physical state. Restore requires the same host identities;
 // the adapter owns entity-list reinsertion and rebuilding disposed visuals.
 function capture(){
  observe();return {version:1,G:getG(),clock,serial,births,coolingRate,ambientTemperature,
   fragments:fragments.map(bodyRecord),clouds:[...clouds].map(([id,c])=>[id,{...c}]),
   external:external().map(b=>bodyRecord(b,[...new Set(getExternal())].indexOf(b))),accounts:structuredClone(accounts)};
 }
 function decode(r){
  nonnegative(r.mass,'snapshot mass');if(!(r.mass>0))throw new RangeError('snapshot mass must be positive');
  for(const key of ['pos','vel'])if(!Array.isArray(r[key])||r[key].length!==3||!r[key].every(Number.isFinite))throw new TypeError('invalid snapshot '+key);
  nonnegative(r.radius,'snapshot radius');nonnegative(r.thermal,'snapshot thermal');finite(r.bindingEnergy,'snapshot binding');
  nonnegative(r.age,'snapshot age');nonnegative(r.gathered,'snapshot gathered');
  return {...r,pos:new THREE.Vector3(...r.pos),vel:new THREE.Vector3(...r.vel),acc:vector(),next:vector(),
   origins:r.origins?{...r.origins}:undefined};
 }
 function applyBody(body,plan){
  body.mass=plan.mass;body.pos.copy(plan.pos);body.vel.copy(plan.vel);body.radius=plan.radius;
  body.bindingEnergy=plan.bindingEnergy??0;body.alive=plan.alive!==false;body.pinned=!!plan.pinned;setHeat(body,plan.thermal);
 }
 function restore(state){
  if(transaction)throw new Error('finish the pending transaction before restore');
  if(state?.version!==1||!Array.isArray(state.fragments)||state.fragments.length>budget)throw new TypeError('invalid conservation snapshot');
  if(state.G!==getG()||state.coolingRate!==coolingRate||state.ambientTemperature!==ambientTemperature)throw new RangeError('snapshot physics configuration differs');
  const nextFragments=state.fragments.map(decode);
  const ids=new Set(nextFragments.map(f=>f.id));if(ids.size!==nextFragments.length)throw new TypeError('duplicate fragment id');
  const raw=[...new Set(getExternal())],plans=state.external.map(r=>{
   const body=r.id==null?raw[r.index]:raw.find(b=>b.id===r.id);
   if(!body)throw new RangeError('snapshot external entity is missing: '+r.id);
   return [body,decode(r)];
  });
  if(raw.some(b=>b.alive!==false&&b.mass>0&&!plans.some(([p])=>p===b)))throw new RangeError('restore requires the same external entity identities');
  const nextAccounts=structuredClone(state.accounts);
  const checkNumbers=o=>{for(const v of Object.values(o)){if(typeof v==='number')finite(v,'snapshot ledger');else if(v&&typeof v==='object')checkNumbers(v);}};
  checkNumbers(nextAccounts);nonnegative(state.clock,'snapshot clock');nonnegative(state.serial,'snapshot serial');nonnegative(state.births,'snapshot births');
  const nextClouds=state.clouds.map(([id,c])=>{nonnegative(c.mass,'cloud mass');nonnegative(c.start,'cloud start');nonnegative(c.initialSpread,'cloud spread');return [id,{...c}];});
  for(const [body,plan] of plans)applyBody(body,plan);
  fragments.splice(0,fragments.length,...nextFragments);clouds.clear();for(const [id,c] of nextClouds)clouds.set(id,c);
  accounts=nextAccounts;clock=state.clock;serial=state.serial;births=state.births;finish();return stats();
 }
 function beginTransaction(){
  if(transaction)throw new Error('nested conservation transactions are not supported');
  const t=observe(),checkpoint={totals:plain(t)};
  checkpoints.set(checkpoint,{before:scene().map(b=>({ref:b,body:cloneBody(b),
   scalars:Object.fromEntries(Object.entries(b).filter(([,v])=>v==null||['number','string','boolean'].includes(typeof v)))})),totals:t,
   accounts:structuredClone(accounts),clouds:[...clouds].map(([id,c])=>[id,{...c}]),serial,clock,births});
  transaction=checkpoint;return checkpoint;
 }
 // Bracket ONLY the host integrator. Transactions and radiation inside this
 // bracket are deducted; unaccounted host energy is numerical drift, not an
 // external energy source. Call step(dt) after closing the host bracket.
 function beginHostStep(){
  if(hostStep||transaction||evolving)throw new Error('host step already active or solver busy');
  const before=observe(),checkpoint={};
  hostStep={checkpoint,before,accounts:structuredClone(accounts)};return checkpoint;
 }
 function endHostStep(checkpoint){
  if(!hostStep||hostStep.checkpoint!==checkpoint)throw new Error('invalid host step checkpoint');
  if(transaction)throw new Error('finish or abort the event transaction before ending the host step');
  const {before,accounts:a}=hostStep,after=totals(scene()),b=accounts;
  const energyChange=after.energy-before.energy;
  const knownEnergy=(b.imported.energy-a.imported.energy)-(b.exported.energy-a.exported.energy)+
   (b.injected-a.injected)-(b.radiated-a.radiated)+(b.numerical-a.numerical);
  const error=energyChange-knownEnergy;
  const massError=after.mass-before.mass-(b.imported.mass-a.imported.mass)+(b.exported.mass-a.exported.mass);
  const momentumError=after.momentum.clone().sub(before.momentum);
  for(let i=0;i<3;i++){
   momentumError.setComponent(i,momentumError.getComponent(i)-(b.imported.momentum[i]-a.imported.momentum[i])+
    (b.exported.momentum[i]-a.exported.momentum[i])-(b.supportImpulse[i]-a.supportImpulse[i]));
   b.hostMomentumError[i]+=momentumError.getComponent(i);
  }
  bookNumerical(error,true);b.hostMassError+=massError;hostStep=null;finish();
  return {energyError:error,massError,momentumError:momentumError.toArray()};
 }
 function endTransaction(checkpoint,{energy=0}={}){
  nonnegative(energy,'energy');
  const cp=checkpoints.get(checkpoint);if(!cp||transaction!==checkpoint)throw new Error('invalid or consumed transaction checkpoint');
  const ext=external().map(b=>({ref:b,body:cloneBody(b)})),planned=fragments.map(cloneBody);
  const all=()=>[...planned,...ext.map(p=>p.body).filter(b=>b.alive!==false&&b.mass>0)];
  const current=totals(all()),diff=cp.totals.mass-current.mass;
  const changed=new Set();
  const beforeByRef=new Map(cp.before.map(p=>[p.ref,p.body]));
  function isChanged(a,b){return !a||a.mass!==b.mass||a.radius!==b.radius||!a.pos.equals(b.pos)||!a.vel.equals(b.vel)||heat(a)!==heat(b);}
  for(const p of ext)if(isChanged(beforeByRef.get(p.ref),p.body))changed.add(p.body);
  const beforeById=new Map(cp.before.filter(p=>p.body.cloud!=null).map(p=>[p.body.id,p.body]));
  for(const f of planned)if(isChanged(beforeById.get(f.id),f))changed.add(f);
  const report={ok:false,massRecovered:Math.max(0,diff),massRemoved:Math.max(0,-diff),
   momentumCorrection:[0,0,0],thermalAdded:0,thermalRemoved:0,kineticRemoved:0,
   potentialChange:0,bindingRemap:0,energyError:0,requiredEnergy:0};
  const diag={resolution:{budget:0},collisionHeat:0,budgetHeat:0};let newCloud=null;
  if(diff>1e-12*Math.max(1,cp.totals.mass)){
   const donors=cp.before.map(p=>{
    const now=p.body.cloud!=null?planned.find(f=>f.id===p.body.id):ext.find(q=>q.ref===p.ref)?.body;
    return {source:p.body,lost:Math.max(0,p.body.mass-(now?.mass||0))};
   }).filter(p=>p.lost>0);
   const missing=donors.reduce((n,p)=>n+p.lost,0);
   const sources=donors.map(p=>{
    const mass=diff*p.lost/missing,fraction=mass/p.source.mass;
    return {...cloneBody(p.source),mass,thermal:heat(p.source)*fraction,bindingEnergy:(p.source.bindingEnergy??0)*fraction};
   });
   const id=serial+1,{result}=ejecta(sources,id);
   makeRoom(planned,result.length,all,diag);planned.push(...result);for(const f of result)changed.add(f);
   newCloud=[id,{mass:diff,start:clock,stage:0,initialSpread:spreadOf(result)}];
  }else if(diff<0){
   const gains=all().map(b=>{
    const old=b.cloud!=null?beforeById.get(b.id):beforeByRef.get(ext.find(p=>p.body===b)?.ref);
    return {body:b,gain:Math.max(0,b.mass-(old?.mass||0))};
   }).filter(p=>p.gain>0);
   const total=gains.reduce((n,p)=>n+p.gain,0);
   for(const {body,gain} of gains){
    const oldMass=body.mass,newMass=Math.max(0,oldMass+diff*gain/total),fraction=newMass/oldMass;
    body.mass=newMass;body.thermal*=fraction;body.bindingEnergy*=fraction;
    if(body.origins)for(const id of Object.keys(body.origins))body.origins[id]*=fraction;
    changed.add(body);if(!newMass){body.alive=false;const i=planned.indexOf(body);if(i>=0)planned.splice(i,1);}
   }
  }
  const oldFor=b=>b.cloud!=null?beforeById.get(b.id):beforeByRef.get(ext.find(p=>p.body===b)?.ref);
  for(const b of all())if(isChanged(oldFor(b),b))changed.add(b);
  // Resolve a genuine reduction of degrees of freedom at BEFORE positions.
  // Deleted contributors are assigned to gained mass; their internal binding
  // and removed pair interactions survive. Actual subsequent displacement is
  // still paid from the event's kinetic/thermal budget.
  const live=all(),groups=live.map(b=>({body:b,old:oldFor(b),parts:[],remaining:b.mass}));
  const losses=[];
  for(const p of cp.before){
   const g=groups.find(g=>g.old===p.body||(g.old&&g.old.id===p.body.id&&p.body.cloud!=null));
   const kept=g?Math.min(p.body.mass,g.remaining):0;
   if(kept){g.parts.push({body:p.body,mass:kept});g.remaining-=kept;}
   if(p.body.mass>kept)losses.push({body:p.body,mass:p.body.mass-kept});
  }
  const gained=groups.reduce((n,g)=>n+g.remaining,0),lost=losses.reduce((n,p)=>n+p.mass,0);
  if(live.length<cp.before.length&&gained>0&&Math.abs(gained-lost)<1e-9*Math.max(1,lost)){
   for(const p of losses){
    const destinations=groups.filter(g=>g.remaining>0).sort((a,b)=>a.body.pos.distanceToSquared(p.body.pos)-b.body.pos.distanceToSquared(p.body.pos));
    let remaining=p.mass;
    for(const g of destinations){const m=Math.min(remaining,g.remaining);g.parts.push({body:p.body,mass:m});g.remaining-=m;remaining-=m;if(remaining<=1e-12)break;}
   }
   const reference=groups.map(g=>{
    const b=cloneBody(g.body);b.pos.set(0,0,0);b.bindingEnergy=0;
    for(const p of g.parts){b.pos.addScaledVector(p.body.pos,p.mass);b.bindingEnergy+=(p.body.bindingEnergy??0)*p.mass/p.body.mass;}
    b.pos.divideScalar(b.mass);g.body.bindingEnergy=b.bindingEnergy;changed.add(g.body);return b;
   });
   report.bindingRemap=cp.totals.potential-totals(reference).potential;
  }else{
   // A radius change alters softening, not the spatial orbit. Retain just that
   // kernel remap as unresolved binding, leaving real displacement in heat.
   const hybrid=live.map(b=>{const old=oldFor(b);return old?{...b,radius:old.radius,kind:old.kind,subType:old.subType}:b;});
   report.bindingRemap=totals(hybrid).potential-totals(live).potential;
  }
  const remapTargets=live.filter(b=>changed.has(b)),remapMass=remapTargets.reduce((n,b)=>n+b.mass,0);
  if(remapMass)for(const b of remapTargets)b.bindingEnergy+=report.bindingRemap*b.mass/remapMass;
  const affected=all().filter(b=>changed.has(b)),moving=affected.filter(b=>!b.pinned);
  const mass=moving.reduce((n,b)=>n+b.mass,0),correction=cp.totals.momentum.clone().sub(totals(all()).momentum);
  report.momentumCorrection=correction.toArray();
  if(correction.length()>1e-10&&!mass){report.reason='momentum-constraint';return report;}
  if(mass)for(const b of moving)b.vel.addScaledVector(correction,1/mass);
  const injected=accounts.injected-cp.accounts.injected,radiated=accounts.radiated-cp.accounts.radiated;
  const target=cp.totals.energy+energy+injected-radiated;
  let delta=target-totals(all()).energy;
  report.potentialChange=totals(all()).potential-cp.totals.potential;
  if(delta>=0){
   const sinkMass=affected.reduce((n,b)=>n+b.mass,0);
   if(delta>1e-10&&!sinkMass){report.reason='no-heat-reservoir';report.requiredEnergy=0;return report;}
   if(sinkMass)for(const b of affected)b.thermal+=delta*b.mass/sinkMass;
   report.thermalAdded=delta;
  }else{
   // Remove only unbudgeted energy made by the old handler. This cancellation
   // is reported explicitly; it is not fictitious radiation.
   let excess=-delta;
   const available=affected.reduce((n,b)=>n+b.thermal,0),remove=Math.min(excess,available);
   if(available)for(const b of affected)b.thermal*=1-remove/available;
   report.thermalRemoved=remove;excess-=remove;
   const movingTotals=totals(moving),mean=mass?movingTotals.momentum.clone().divideScalar(mass):vector();
   const relative=moving.reduce((n,b)=>n+.5*b.mass*b.vel.distanceToSquared(mean),0),damp=Math.min(excess,relative);
   if(relative)for(const b of moving)b.vel.sub(mean).multiplyScalar(Math.sqrt(Math.max(0,1-damp/relative))).add(mean);
   report.kineticRemoved=damp;excess-=damp;
   if(excess>1e-9*Math.max(1,Math.abs(target))){report.reason='insufficient-energy';report.requiredEnergy=excess;report.energyError=excess;return report;}
  }
  report.energyError=totals(all()).energy-target;
  for(const p of ext)if(changed.has(p.body))applyBody(p.ref,p.body);
  fragments.splice(0,fragments.length,...planned);
  if(newCloud){serial=newCloud[0];clouds.set(...newCloud);
   onEvent('撞碎 · 引力残骸云',diff.toFixed(5)+' M☉ 从灾变事务恢复为真实残骸。','shatter');}
  const resolution={...accounts.resolution};
  accounts={...structuredClone(cp.accounts),injected:cp.accounts.injected+injected+energy,radiated:cp.accounts.radiated+radiated,
   resolution,collisionHeat:accounts.collisionHeat,budgetHeat:accounts.budgetHeat+diag.budgetHeat,transactions:cp.accounts.transactions+1};
  accounts.resolution.budget+=diag.resolution.budget;
  accounts.resolution.transaction+=report.bindingRemap;
  checkpoints.delete(checkpoint);transaction=null;finish();report.ok=true;return report;
 }
 function abortTransaction(checkpoint){
  const cp=checkpoints.get(checkpoint);if(!cp||transaction!==checkpoint)throw new Error('invalid or consumed transaction checkpoint');
  const oldExternal=cp.before.filter(p=>p.body.cloud==null),oldRefs=new Set(oldExternal.map(p=>p.ref));
  const discarded=external().filter(b=>!oldRefs.has(b));
  for(const b of discarded)b.alive=false;
  for(const p of oldExternal){
   for(const [key,value] of Object.entries(p.ref))if((value==null||['number','string','boolean'].includes(typeof value))&&!(key in p.scalars))delete p.ref[key];
   Object.assign(p.ref,p.scalars);applyBody(p.ref,p.body);
  }
  fragments.splice(0,fragments.length,...cp.before.filter(p=>p.body.cloud!=null).map(p=>cloneBody(p.body)));
  clouds.clear();for(const [id,c] of cp.clouds)clouds.set(id,{...c});
  serial=cp.serial;clock=cp.clock;births=cp.births;accounts=structuredClone(cp.accounts);
  checkpoints.delete(checkpoint);transaction=null;last=cp.totals;
  // The adapter must reinsert restored references removed from its entity list,
  // and synchronize visuals. This solver cannot recreate destroyed GPU objects.
  return {restored:oldExternal.map(p=>p.ref),discarded,fragmentsRestored:fragments.length};
 }
 function reset(){
  fragments.length=0;clouds.clear();serial=0;clock=0;births=0;transaction=null;hostStep=null;
  accounts=newAccounts();last=totals(scene());flowAdd(accounts.initial,last);
 }
 return {fragments,fracture,step,stats,totals,reset,capture,restore,ledger,injectEnergy,recordRadiation,
  beginTransaction,endTransaction,abortTransaction,beginHostStep,endHostStep};
}

export function createRemnantDisplay({THREE,parent,engine,lighting=null}){
 const rock=new THREE.IcosahedronGeometry(1,1),vertices=rock.attributes.position;
 for(let i=0;i<vertices.count;i++){const x=vertices.getX(i),y=vertices.getY(i),z=vertices.getZ(i),s=1+.12*Math.sin(x*17+y*11+z*7);vertices.setXYZ(i,x*s,y*s,z*s);}rock.computeVertexNormals();
 const material=new THREE.ShaderMaterial({uniforms:lighting?.uniforms||{uStarCount:{value:0},uStarPositions:{value:[new THREE.Vector3(),new THREE.Vector3(),new THREE.Vector3()]},uStarColors:{value:[new THREE.Color(),new THREE.Color(),new THREE.Color()]},uStarPowers:{value:[0,0,0]},uLightDistance:{value:40},uLightExposure:{value:1},uPrimaryPosition:{value:new THREE.Vector3()},uUsePrimary:{value:0}},
  vertexShader:`varying vec3 vWorld,vNormal,vRock,vTint;
   void main(){mat4 pose=modelMatrix*instanceMatrix;vWorld=(pose*vec4(position,1.)).xyz;vNormal=normalize(mat3(pose)*normal);vRock=position;vTint=instanceColor;gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);}`,
  fragmentShader:`varying vec3 vWorld,vNormal,vRock,vTint;
   ${STELLAR_LIGHTING_GLSL}
   void main(){vec3 N=normalize(vNormal),light=vec3(.12);for(int i=0;i<3;i++){if(i>=uStarCount)break;vec3 L=normalize(stellarPosition(i)-vWorld);light+=stellarRadiance(i,vWorld)*max(dot(N,L),0.);}
    float grain=.65+.35*sin(dot(vRock,vec3(29.,17.,23.))),crack=pow(1.-abs(sin(dot(vRock,vec3(9.,15.,6.)))),14.);
    float heat=clamp((vTint.g-.25)*2.,0.,1.);vec3 crust=vec3(.22,.105,.055)*grain;
    vec3 emission=mix(vec3(.7,.04,.002),vec3(1.,.46,.05),heat)*(.22+crack*1.4)*heat;
    gl_FragColor=vec4(crust*light+emission,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`});
 const mesh=new THREE.InstancedMesh(rock,material,64);mesh.setColorAt(0,new THREE.Color(1,.5,.035));
 mesh.name='Massive gravitational remnants';mesh.frustumCulled=false;mesh.count=0;parent.add(mesh);
 const dummy=new THREE.Object3D(),color=new THREE.Color();
 const positions=new Float32Array(64*3),geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));
 const glow=new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
  vertexShader:'void main(){vec4 p=modelViewMatrix*vec4(position,1.);gl_PointSize=clamp(160./max(-p.z,1.),2.,20.);gl_Position=projectionMatrix*p;}',
  fragmentShader:'void main(){float r=length(gl_PointCoord*2.-1.);if(r>1.)discard;float a=exp(-r*r*5.)*(1.-smoothstep(.4,1.,r))*.38;gl_FragColor=vec4(1.,.35,.06,a);}'});
 const points=new THREE.Points(geometry,glow);points.frustumCulled=false;parent.add(points);
 function update(){
  const visible=engine.fragments.filter(f=>!f.dimensionState);
  mesh.count=visible.length;geometry.setDrawRange(0,mesh.count);
  visible.forEach((f,i)=>{dummy.position.copy(f.pos);dummy.scale.setScalar(f.radius);dummy.rotation.set(f.age*.4,i*.8,f.age*.2);dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);color.setRGB(1,.25+Math.min(.5,f.thermal/Math.max(f.mass*30,.01)),.035);mesh.setColorAt(i,color);f.pos.toArray(positions,i*3);});
  mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;geometry.attributes.position.needsUpdate=true;
 }
 return {mesh,points,update,dispose(){parent.remove(mesh,points);mesh.geometry.dispose();mesh.material.dispose();geometry.dispose();points.material.dispose();}};
}
