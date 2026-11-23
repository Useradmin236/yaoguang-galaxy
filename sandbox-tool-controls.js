// Pointer aiming and spatial previews for the shared toy framework.
export function createWeaponControls({THREE,parent,camera,canvas,pickEntity,rayToPlane,launchParticle,placeFoil,placePortal,placeWhiteHole=()=>{},getTilt=()=>0,onLaunch=()=>{}}) {
 const preview=new THREE.Group();parent.add(preview);preview.visible=false;
 const ring=new THREE.Mesh(new THREE.RingGeometry(.94,1,64),new THREE.MeshBasicMaterial({color:0x88cfff,transparent:true,opacity:.65,side:THREE.DoubleSide,depthWrite:false}));preview.add(ring);
 const lineGeometry=new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(),new THREE.Vector3()]);
 const line=new THREE.Line(lineGeometry,new THREE.LineDashedMaterial({color:0xa9dfff,dashSize:1,gapSize:.5,transparent:true,opacity:.48,depthWrite:false}));parent.add(line);line.visible=false;
 const hud=document.createElement('div');hud.id='sb-weapon-aim';hud.className='sb-weapon-aim';hud.hidden=true;hud.setAttribute('aria-live','polite');document.body.append(hud);
 let tool=null,down=null;const target=new THREE.Vector3(),origin=new THREE.Vector3();let lastX=0,lastY=0;
 const names={particle:'光粒 · 点射 / 按住蓄力',foil:'二向箔 · 点击投放',wormhole:'虫洞 · 依次安放两端',whitehole:'白洞喷泉 · 点击投放斥力奇点'};
 function aim(x,y){
  lastX=x;lastY=y;
  const entity=pickEntity(x,y);
  if(tool==='particle'&&entity)target.copy(entity.pos);
  else if(!rayToPlane(x,y,0,target))return false;
  origin.copy(camera.position).addScaledVector(target.clone().sub(camera.position).normalize(),10);
  preview.position.copy(target);
  const tilt=tool==='foil'?getTilt():0;
  ring.rotation.set(-Math.PI/2+THREE.MathUtils.degToRad(tilt),0,0);
  const radius=tool==='wormhole'?5:tool==='foil'?6:tool==='whitehole'?4.2:Math.max(entity?.radius||1,1.2);
  ring.scale.setScalar(radius);preview.visible=!!tool;
  line.visible=tool==='particle';
  if(line.visible){const a=lineGeometry.attributes.position;a.setXYZ(0,origin.x,origin.y,origin.z);a.setXYZ(1,target.x,target.y,target.z);a.needsUpdate=true;line.computeLineDistances();}
  hud.style.left=`${Math.min(innerWidth-225,Math.max(12,x+18))}px`;hud.style.top=`${Math.max(85,Math.min(innerHeight-120,y+22))}px`;hud.hidden=!tool;
  hud.textContent=names[tool]+(entity&&tool==='particle'?` · ${entity.name}`:'');
  return true;
 }
 function select(next){tool=next;down=null;preview.visible=false;line.visible=false;hud.hidden=!next;canvas.style.cursor=next?'crosshair':'';}
 function pointerDown(e){
  if(!tool||e.button!==0||!aim(e.clientX,e.clientY))return false;
  down={time:performance.now(),id:e.pointerId};try{canvas.setPointerCapture(e.pointerId);}catch{}
  e.preventDefault();e.stopImmediatePropagation();return true;
 }
 function pointerMove(e){if(!tool)return false;aim(e.clientX,e.clientY);return true;}
 function pointerUp(e){
  if(!tool||!down||down.id!==e.pointerId)return false;
  if(e.type==='pointercancel'){down=null;return true;}
  aim(e.clientX,e.clientY);
  if(tool==='particle'){const energy=1+Math.min(3,(performance.now()-down.time)/650);launchParticle(origin.clone(),target.clone(),{energy});onLaunch();}
  else if(tool==='foil')placeFoil(target.clone(),{tilt:getTilt()});
  else if(tool==='whitehole')placeWhiteHole(target.clone());
  else placePortal(target.clone(),camera.position.clone().sub(target).normalize());
  down=null;try{canvas.releasePointerCapture(e.pointerId);}catch{}return true;
 }
 function update(){if(down&&tool==='particle'){const e=1+Math.min(3,(performance.now()-down.time)/650);hud.textContent=`光粒蓄能 ${e.toFixed(1)} · 松开发射`;ring.scale.setScalar(1.5+e*.3);}}
 function reset(){select(null);}
 return {select,pointerDown,pointerMove,pointerUp,update,reset,get tool(){return tool;},dispose(){preview.removeFromParent();line.removeFromParent();ring.geometry.dispose();ring.material.dispose();lineGeometry.dispose();line.material.dispose();hud.remove();}};
}
