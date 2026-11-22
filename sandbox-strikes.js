// Directed plasma penetration and delayed stellar failure for particle strikes.
export function createStrikeController({THREE,spawnDebris,spawnShockwave,detonate,onDisaster=()=>{},onEvent=()=>{},getConservation=()=>null}) {
 let clock=0;const pending=[];
 function strike(entity,{position,direction,energy=1}) {
  if(!entity.alive)return;
  onDisaster(entity,{reason:'光粒轰击',severity:1,instant:true});
  const solver=getConservation();if(solver)solver.injectEnergy(energy*12*Math.max(entity.mass,.01),entity);
  entity.impactDir?.copy(direction);entity.flare=Math.max(entity.flare||0,2.2);
  if(entity.kind==='bh') { onEvent('光粒被事件视界吞噬',entity.name+' 的吸积流骤然闪焰，蓝白光核消失在暗处。','info');return; }
  const point=position||entity.pos;
  const axis=direction.clone().normalize(),side=new THREE.Vector3().crossVectors(axis,new THREE.Vector3(0,1,0)).normalize();if(side.lengthSq()<.1)side.set(1,0,0);
  const up=new THREE.Vector3().crossVectors(axis,side).normalize();
  const count=entity.kind==='star'?280:160;
  for(let i=0;i<count;i++) {
   const a=i*2.39996323,w=Math.sqrt((i+.5)/count),out=i%2?1:-1;
   const origin=entity.pos.clone().addScaledVector(axis,entity.radius*out*.98);
   const velocity=entity.vel.clone().addScaledVector(axis,out*(28+energy*14)*(1-w*.24)).addScaledVector(side,Math.cos(a)*w*5).addScaledVector(up,Math.sin(a)*w*5);
   spawnDebris(origin.x,origin.y,origin.z,velocity.x,velocity.y,velocity.z,.62,.84,1,1+w*2,.95,2.2+w*1.5,1);
  }
  spawnShockwave(point,{maxRadius:entity.radius*3,flashSize:entity.radius*4,dur:.65,colorA:[.8,.94,1],colorB:[.3,.55,1],tiltX:Math.PI*.5,tiltZ:.2});
  if(entity.kind==='star'||entity.kind==='white-dwarf'||entity.kind==='neutron') {
   entity.coreUnstable=true;entity.flare=3;pending.push({entity,due:clock+.8});
   onEvent('光粒刺穿恒星核心',entity.name+' 的对跖点喷出定向等离子体，核心正在失衡。','supernova');
  }else if(energy>=.7)detonate(entity.id);
  else {entity.lavaHeat=1;entity.temperature=Math.max(entity.temperature||280,2400);entity.tempHold=20;onEvent('白炽贯穿伤口',entity.name+' 的地壳留下熔融裂谷与高速喷出羽流。','impact');}
 }
 function update(dt){clock+=dt;for(let i=pending.length-1;i>=0;i--)if(pending[i].due<=clock){if(pending[i].entity.alive)detonate(pending[i].entity.id);pending.splice(i,1);}}
 function reset(){pending.length=0;clock=0;}
 return {strike,update,reset,get pending(){return pending.length;}};
}
