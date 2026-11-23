// Directed plasma penetration and delayed stellar failure for particle strikes.
export function createStrikeController({THREE,parent=null,spawnDebris,spawnShockwave,detonate,onDisaster=()=>{},onEvent=()=>{},getConservation=()=>null}) {
 let clock=0;const pending=[],jets=[];
 const jetGeometry=parent?new THREE.CylinderGeometry(.04,.62,1,24,1,true):null;
 const coreJetGeometry=parent?new THREE.CylinderGeometry(.015,.18,1,16,1,true):null;
 const upAxis=new THREE.Vector3(0,1,0);
 function clearJet(j){j.mesh.removeFromParent();j.mesh.traverse(o=>{if(o.material)o.material.dispose();});}
 function strike(entity,{position,direction,energy=1}) {
  if(!entity.alive)return;
  onDisaster(entity,{reason:'光粒轰击',severity:1,instant:true});
  const solver=getConservation();if(solver)solver.injectEnergy(energy*12*Math.max(entity.mass,.01),entity);
  entity.impactDir?.copy(direction);entity.flare=Math.max(entity.flare||0,2.6);
  if(entity.kind==='bh') { onEvent('光粒被事件视界吞噬',entity.name+' 的吸积流骤然闪焰，蓝白光核消失在暗处。','info');return; }
  const point=position||entity.pos;
  const axis=direction.clone().normalize(),side=new THREE.Vector3().crossVectors(axis,new THREE.Vector3(0,1,0)).normalize();if(side.lengthSq()<.1)side.set(1,0,0);
  if(parent)for(const sign of [-1,1]){
   const group=new THREE.Group();
   const outerMat=new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending,
    uniforms:{uAge:{value:0}},
    vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec2 vUv;uniform float uAge;void main(){
     float axial=smoothstep(0.,.08,vUv.y)*pow(max(0.,1.-vUv.y),1.45);
     float edge=pow(max(sin(vUv.x*3.14159),0.),1.25);
     float spiral=.55+.45*sin(vUv.y*28.-uAge*34.+vUv.x*18.8495);
     float wisps=.62+.38*sin(vUv.y*52.-uAge*48.-vUv.x*12.566);
     vec3 hotCore=mix(vec3(1.,.94,.82),vec3(1.,.56,.18),smoothstep(0.,.38,vUv.y));
     vec3 plasma=mix(hotCore,vec3(.32,.72,1.),smoothstep(.22,.82,vUv.y));
     float life=max(0.,1.-uAge/.78);
     gl_FragColor=vec4(plasma*(1.15+spiral*.35),edge*axial*spiral*wisps*.72*life);
     #include <tonemapping_fragment>
     #include <colorspace_fragment>
    }`});
   const innerMat=new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending,
    uniforms:{uAge:{value:0}},
    vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec2 vUv;uniform float uAge;void main(){
     float axial=smoothstep(0.,.05,vUv.y)*pow(max(0.,1.-vUv.y),1.8);
     float pulse=.76+.24*sin(vUv.y*46.-uAge*56.);
     vec3 color=mix(vec3(1.,1.,1.),vec3(.62,.88,1.),smoothstep(0.,.75,vUv.y));
     gl_FragColor=vec4(color*1.45,axial*pulse*.92*max(0.,1.-uAge/.62));
     #include <tonemapping_fragment>
     #include <colorspace_fragment>
    }`});
   const outerMesh=new THREE.Mesh(jetGeometry,outerMat);
   const innerMesh=new THREE.Mesh(coreJetGeometry,innerMat);
   group.add(outerMesh,innerMesh);
   const out=axis.clone().multiplyScalar(sign),origin=entity.pos.clone().addScaledVector(out,entity.radius*.94);
   group.quaternion.setFromUnitVectors(upAxis,out);group.position.copy(origin).addScaledVector(out,1.2);
   const widthScale=Math.max(1.2,entity.radius*.48);
   group.scale.set(widthScale,2.4,widthScale);parent.add(group);
   jets.push({mesh:group,outerMat,innerMat,out,origin,age:0,energy,widthScale});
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
  for(let i=jets.length-1;i>=0;i--){const j=jets[i];j.age+=dt;if(j.age>.78){clearJet(j);jets.splice(i,1);continue;}const length=2.4+j.age*(28+j.energy*10);const widen=j.widthScale*(1+j.age*1.1);j.mesh.scale.set(widen,length,widen);j.mesh.position.copy(j.origin).addScaledVector(j.out,length*.5);j.outerMat.uniforms.uAge.value=j.age;j.innerMat.uniforms.uAge.value=j.age;}
 }
 function reset(){pending.length=0;clock=0;jets.forEach(clearJet);jets.length=0;}
 return {strike,update,reset,dispose(){reset();jetGeometry?.dispose();coreJetGeometry?.dispose();},get pending(){return pending.length;}};
}
