// Directed plasma penetration and delayed stellar failure for particle strikes.
export function createStrikeController({THREE,parent=null,spawnDebris,spawnShockwave,detonate,onDisaster=()=>{},onEvent=()=>{},getConservation=()=>null}) {
 let clock=0;const pending=[],jets=[];
 const jetGeometry=parent?new THREE.CylinderGeometry(.035,.14,1,12,1,true):null;
 const upAxis=new THREE.Vector3(0,1,0);
 function clearJet(j){j.mesh.removeFromParent();j.mesh.material.dispose();}
 function strike(entity,{position,direction,energy=1}) {
  if(!entity.alive)return;
  onDisaster(entity,{reason:'光粒轰击',severity:1,instant:true});
  const solver=getConservation();if(solver)solver.injectEnergy(energy*12*Math.max(entity.mass,.01),entity);
  entity.impactDir?.copy(direction);entity.flare=Math.max(entity.flare||0,2.2);
  if(entity.kind==='bh') { onEvent('光粒被事件视界吞噬',entity.name+' 的吸积流骤然闪焰，蓝白光核消失在暗处。','info');return; }
  const point=position||entity.pos;
  const axis=direction.clone().normalize(),side=new THREE.Vector3().crossVectors(axis,new THREE.Vector3(0,1,0)).normalize();if(side.lengthSq()<.1)side.set(1,0,0);
  if(parent)for(const sign of [-1,1]){
   const material=new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending,
    uniforms:{uAge:{value:0}},
    vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec2 vUv;uniform float uAge;void main(){
     float edge=pow(max(sin(vUv.x*3.14159),0.),1.5),fade=1.-smoothstep(.12,1.,vUv.y);
     float stream=.72+.28*sin(vUv.y*39.-uAge*28.+sin(vUv.x*21.)*2.);
     vec3 color=mix(vec3(1.,.82,.56),vec3(.30,.63,1.),smoothstep(0.,.6,vUv.y));
     gl_FragColor=vec4(color,edge*fade*stream*.58*max(0.,1.-uAge/.65));
     #include <tonemapping_fragment>
     #include <colorspace_fragment>
    }`});
   const mesh=new THREE.Mesh(jetGeometry,material),out=axis.clone().multiplyScalar(sign),origin=entity.pos.clone().addScaledVector(out,entity.radius*.98);
   mesh.quaternion.setFromUnitVectors(upAxis,out);mesh.position.copy(origin).addScaledVector(out,1);mesh.scale.y=2;parent.add(mesh);
   jets.push({mesh,out,origin,age:0,energy});
   if(jets.length>24)clearJet(jets.shift());
  }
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
 function update(dt){clock+=dt;for(let i=pending.length-1;i>=0;i--)if(pending[i].due<=clock){if(pending[i].entity.alive)detonate(pending[i].entity.id);pending.splice(i,1);}
  for(let i=jets.length-1;i>=0;i--){const j=jets[i];j.age+=dt;if(j.age>.65){clearJet(j);jets.splice(i,1);continue;}const length=2+j.age*(24+j.energy*8);j.mesh.scale.y=length;j.mesh.position.copy(j.origin).addScaledVector(j.out,length*.5);j.mesh.material.uniforms.uAge.value=j.age;}
 }
 function reset(){pending.length=0;clock=0;jets.forEach(clearJet);jets.length=0;}
 return {strike,update,reset,dispose(){reset();jetGeometry?.dispose();},get pending(){return pending.length;}};
}
