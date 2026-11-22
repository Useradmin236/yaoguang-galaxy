// Renderer-independent civilization clock. Main calls update with simulation
// seconds after temperatures/poses/weapons, and routes impacts to notifyDisaster.
// getVisual may return a visual, surface Mesh, or the uniforms object itself.
// Warm land/night masking already belongs to surface.material's shader.
const clamp=(n,lo=0,hi=1)=>Math.max(lo,Math.min(hi,n));
const number=(n,fallback)=>Number.isFinite(n)?n:fallback;
const visualOf=e=>e.dynVisual||e.visual||e.body?.visual||e.body||null;
const keyOf=e=>typeof e==='object'?(e.id??e):e;
const catastrophic=e=>e.alive===false||!!e.dimensionState||['supernova','disrupted','shattered','vaporized','merged','deleted','spin-breakup','kilonova','collapsed'].includes(e.status);
const unstable=e=>e.stable===false||e.unstable===true||e.orbitUnstable===true||e.coreUnstable===true||number(e.tidalStress,0)>.65||number(e.tidalDamage,0)>.35||number(e.lavaHeat,0)>.45;

function uniformSets(visual){
 const out=new Set(),seen=new Set();
 const visit=v=>{
  if(!v||seen.has(v))return;seen.add(v);
  if(Array.isArray(v)){v.forEach(visit);return;}
  if(v.uCivilization?.value!==undefined)out.add(v);
  if(v.uniforms?.uCivilization)out.add(v.uniforms);
  if(v.material)visit(v.material);
  for(const key of ['surface','mesh','root','visual','dynVisual'])visit(v[key]);
  if(v.children)v.children.forEach(visit);
 };
 visit(visual);return out;
}
function eligible(entity,visual){
 if(entity.habitable===false||entity.isGasOrIce||!['planet','moon'].includes(entity.kind))return false;
 const ecology=entity.ecology&&typeof entity.ecology==='object'?entity.ecology:visual?.ecology||visualOf(entity)?.ecology;
 if(entity.habitable===true)return true;
 if(ecology)return ecology.habitable===true&&ecology.family!=='gas'&&ecology.family!=='ice';
 return entity.subType!=='gas'&&entity.subType!=='moon-ice'; // legacy rocky bodies
}
function coordinates(p){return p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z);}
function stellarFlux(entity,entities,referenceDistanceSq){
 let flux=0,unstableFlux=0,sources=0;
 if(!coordinates(entity.pos))return {flux:0,stable:false};
 for(const source of entities){
  if(source===entity||catastrophic(source)||!coordinates(source.pos))continue;
  if(source.kind!=='star'&&source.kind!=='white-dwarf'&&!source.isStar)continue;
  const dx=entity.pos.x-source.pos.x,dy=entity.pos.y-source.pos.y,dz=entity.pos.z-source.pos.z;
  const distanceSq=Math.max(dx*dx+dy*dy+dz*dz,(number(source.radius,0)+2.5)**2);
  const luminosity=Math.max(0,number(source.luminosity,source.kind==='white-dwarf'?.35:number(source.mass,6.1)/6.1));
  const contribution=luminosity*referenceDistanceSq/distanceSq;
  flux+=contribution;if(unstable(source))unstableFlux+=contribution;else if(contribution>0)sources++;
 }
 return {flux,stable:sources>0&&unstableFlux<=flux*.15};
}

// getEnvironment can override {habitable,temperature,flux,stable,reason}; useful
// when main has richer orbit/thermal rules. getTemperature(e,entities) can simply
// return equilibriumTempAt(e.pos). No implicit star is invented without a source.
export function evaluateCivilizationEnvironment(entity,entities,{getVisual=visualOf,getTemperature=null,getThreat=()=>false,getEnvironment=null,
 minTemperature=250,maxTemperature=315,minFlux=.55,maxFlux=1.7,referenceDistanceSq=3400}={}){
 const visual=getVisual(entity),star=stellarFlux(entity,entities,referenceDistanceSq);
 const supplied=getTemperature?getTemperature(entity,entities):entity.temperature;
 let environment={habitable:eligible(entity,visual),temperature:number(supplied,285*Math.pow(star.flux,.25)),flux:star.flux,stable:star.stable,reason:null};
 if(getEnvironment)environment={...environment,...getEnvironment(entity,entities)};
 const rawThreat=getThreat(entity),threat=typeof rawThreat==='object'&&rawThreat!==null?clamp(number(rawThreat.severity,1)):typeof rawThreat==='number'?clamp(rawThreat):rawThreat?1:0;
 environment.threat=threat;
 if(catastrophic(entity)){environment.stable=false;environment.reason=entity.dimensionState?'dimension':entity.status||'destroyed';}
 else if(threat>0){environment.stable=false;environment.reason=rawThreat?.reason||'foil';}
 else if(!environment.habitable){environment.stable=false;environment.reason='uninhabitable';}
 else if(unstable(entity)){environment.stable=false;environment.reason='unstable';}
 else if(!environment.stable){environment.reason=environment.reason||'stellar-instability';}
 else if(!Number.isFinite(environment.temperature)||!Number.isFinite(environment.flux)||environment.temperature<minTemperature||environment.flux<minFlux){environment.stable=false;environment.reason='cold';}
 else if(environment.temperature>maxTemperature||environment.flux>maxFlux){environment.stable=false;environment.reason='hot';}
 return environment;
}

export function createCivilizationEngine(options={}){
 const config={settleTime:30,growthTime:60,fadeTime:4,recoveryTime:12,lightThreshold:.025,maxFluxRate:.3,...options};
 for(const key of ['settleTime','growthTime','fadeTime','recoveryTime'])if(!Number.isFinite(config[key])||config[key]<0||(key!=='settleTime'&&config[key]===0))throw new RangeError('Invalid civilization '+key);
 const states=new Map();let lastEntities=[],lastContext={},paused=false;
 const context=overrides=>({...config,...overrides});
 function newState(entity){
  return {entity,id:entity.id??null,level:clamp(number(entity.civilizationLevel,0)),stableTime:Math.max(0,number(entity.civilizationStableTime,0)),recovery:0,lastFlux:null,phase:'dormant',reason:null,announced:false};
 }
 function ensure(entity){
  const key=keyOf(entity);let state=states.get(key);
  if(!state){state=newState(entity);states.set(key,state);}state.entity=entity;return state;
 }
 function snapshot(s){return {id:s.id,level:s.level,stableTime:s.stableTime,recovery:s.recovery,lastFlux:s.lastFlux,phase:s.phase,reason:s.reason,announced:s.announced};}
 function apply(state,ctx){
  const e=state.entity;e.civilizationLevel=state.level;e.civilizationStableTime=state.stableTime;e.civilizationState=state.phase;
  for(const uniforms of uniformSets((ctx.getVisual||visualOf)(e)))uniforms.uCivilization.value=state.level;
 }
 function signal(state,wasLit,ctx){
  const lit=state.level>=config.lightThreshold;
  const onEvent=ctx.onEvent||(()=>{});
  if(lit&&!state.announced){state.announced=true;onEvent('夜面文明微光',(state.entity.name||state.id||'宜居行星')+' 的夜面陆地悄然亮起暖金星火。','info');}
  else if(!lit&&wasLit&&state.announced){state.announced=false;onEvent('夜面星火熄灭',(state.entity.name||state.id||'行星')+' 的文明灯火因 '+(state.reason||'环境失衡')+' 消退。','info');}
 }
 function fade(state,dt,severity=1){state.level=Math.max(0,state.level-dt*severity/config.fadeTime);}
 function update(dt,entities=lastEntities,overrides={}){
  if(paused||overrides.paused||!Number.isFinite(dt)||dt<=0)return;
  const ctx=context(overrides);lastContext=ctx;lastEntities=entities||[];
  const present=new Set();
  for(const entity of lastEntities){
   if(!entity)continue;
   const key=keyOf(entity);present.add(key);
   const state=ensure(entity),env=evaluateCivilizationEnvironment(entity,lastEntities,ctx),wasLit=state.level>=config.lightThreshold;
   // Rapid incident-flux changes catch orbital disturbances while ordinary
   // gradual orbital motion remains eligible. Explicit main stability wins.
   const rate=state.lastFlux>0&&env.flux>0?Math.abs(Math.log(env.flux/state.lastFlux))/dt:0;
   if(env.stable&&rate>config.maxFluxRate){env.stable=false;env.reason='orbit-change';}
   state.lastFlux=Number.isFinite(env.flux)?env.flux:null;
   if(catastrophic(entity)){
    state.level=0;state.stableTime=0;state.recovery=0;state.phase='extinct';state.reason=env.reason;
   }else if(!env.stable){
    state.stableTime=0;state.recovery=Math.max(0,state.recovery-dt);
    state.reason=env.reason;fade(state,dt,Math.max(.5,env.threat||1));
    state.phase=state.level>0?'fading':'dormant';
   }else{
    const held=Math.min(dt,state.recovery);state.recovery-=held;
    if(held>0){state.stableTime=0;fade(state,held);state.phase=state.level>0?'fading':'recovering';}
    const available=dt-held;
    if(available>0){
     const before=state.stableTime;state.stableTime+=available;
     const growing=Math.max(0,state.stableTime-config.settleTime)-Math.max(0,before-config.settleTime);
     state.level=clamp(state.level+growing/config.growthTime);state.reason=null;
     state.phase=state.level>0?'developing':'incubating';
     if(state.level===1)state.phase='established';
    }
   }
   signal(state,wasLit,ctx);apply(state,ctx);
  }
  // Removed entities cannot retain a live clock or references indefinitely.
  for(const [key,state] of states)if(!present.has(key)){
   state.level=0;state.stableTime=0;state.phase='extinct';apply(state,ctx);states.delete(key);
  }
 }
 function notifyDisaster(entity,{reason='impact',severity=1,hold=config.recoveryTime,instant=false}={}){
  if(!entity||typeof entity!=='object')throw new TypeError('notifyDisaster requires the entity object');
  const state=ensure(entity),wasLit=state.level>=config.lightThreshold;severity=clamp(number(severity,1));
  if(severity===0)return snapshot(state);
  state.reason=reason;state.stableTime=0;state.recovery=Math.max(state.recovery,Math.max(0,number(hold,config.recoveryTime))*severity);
  if(instant)state.level*=1-severity;
  state.phase=state.level>0?'fading':'recovering';signal(state,wasLit,context(lastContext));apply(state,context(lastContext));return snapshot(state);
 }
 function getState(entityOrId){
  if(entityOrId===undefined)return [...states.values()].map(snapshot);
  const s=states.get(keyOf(entityOrId));return s?snapshot(s):null;
 }
 function serialize(){return {version:1,paused,states:[...states.values()].filter(s=>s.id!==null).map(snapshot)};}
 function reset(entities=lastEntities,overrides={}){
  const ctx=context(overrides);
  for(const e of new Set([...lastEntities,...(entities||[])])){
   const state=states.get(keyOf(e))||newState(e);state.level=0;state.stableTime=0;state.phase='dormant';apply(state,ctx);
  }
  states.clear();lastEntities=entities||[];lastContext=ctx;
 }
 function restore(saved,entities=lastEntities,overrides={}){
  if(saved?.version!==1||!Array.isArray(saved.states))throw new TypeError('Expected civilization snapshot version 1');
  reset(entities,overrides);paused=!!saved.paused;
  const byId=new Map(saved.states.map(s=>[s.id,s]));
  for(const e of entities){
   const record=byId.get(e.id);if(!record)continue;
   const s=ensure(e);
   s.level=clamp(number(record.level,0));s.stableTime=Math.max(0,number(record.stableTime,0));s.recovery=Math.max(0,number(record.recovery,0));
   s.lastFlux=Number.isFinite(record.lastFlux)?record.lastFlux:null;s.phase=typeof record.phase==='string'?record.phase:'dormant';s.reason=record.reason||null;s.announced=!!record.announced;
   if(catastrophic(e)){s.level=0;s.stableTime=0;s.phase='extinct';}
   apply(s,context(overrides));
  }
  return getState();
 }
 function setPaused(value=true){paused=!!value;return paused;}
 return {update,notifyDisaster,getState,serialize,restore,reset,setPaused};
}
export const createSandboxCivilizations=createCivilizationEngine;
