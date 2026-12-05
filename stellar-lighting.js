import * as THREE from 'three';

// The objects in uniforms (and the three vectors in each array) never change.
// Call update once after physics, before rendering. All materials can share a rig.
// Sources: {id, kind:'star', alive, pos:Vector3, radius, temperature, color:Color},
// with optional luminosity/lightPower (relative to a radius=4.8, T=10000 K star).
// By default rank intrinsic power; referencePosition ranks received flux there.
export const MAX_STELLAR_LIGHTS = 3;
export const STELLAR_LIGHTING_GLSL = `
uniform int uStarCount;
uniform vec3 uStarPositions[3],uStarColors[3];
uniform float uStarPowers[3],uLightDistance,uLightExposure;
uniform vec3 uPrimaryPosition;
uniform float uUsePrimary;
vec3 stellarPosition(int i){return (i==0&&uUsePrimary>.5)?uPrimaryPosition:uStarPositions[i];}
vec3 stellarRadiance(int i,vec3 world){
 if(i==0&&uUsePrimary>.5)return uStarColors[0];
 vec3 delta=stellarPosition(i)-world;
 float d2=dot(delta,delta);
 float flux=uStarPowers[i]*uLightDistance*uLightDistance/max(d2,4.);
 // A soft shoulder avoids three overlapping stars bleaching the whole world.
 return uStarColors[i]*(2.*flux/(1.+flux))*uLightExposure;
}
`;

function temperatureColor(k, out) {
 const t=Math.max(10,Math.min(400,k/100));
 const r=t<=66?255:329.698727446*Math.pow(t-60,-.1332047592);
 const g=t<=66?99.4708025861*Math.log(t)-161.1195681661:288.1221695283*Math.pow(t-60,-.0755148492);
 const b=t>=66?255:t<=19?0:138.5177312231*Math.log(t-10)-305.0447927307;
 return out.setRGB(Math.max(0,Math.min(255,r))/255,Math.max(0,Math.min(255,g))/255,Math.max(0,Math.min(255,b))/255,THREE.SRGBColorSpace);
}

export function stellarPower(source) {
 const trans=Number.isFinite(source.dysonTransmission)?Math.max(0.05,Math.min(1,source.dysonTransmission)):1;
 const explicit=source.luminosity??source.lightPower;
 if(Number.isFinite(explicit)) return Math.max(0,explicit)*trans;
 const red=source.variant==='red'||source.subType==='star-red';
 const temperature=Number.isFinite(source.temperature)&&source.temperature>0?source.temperature:red?3800:12000;
 const radius=Math.max(.05,source.radius??source.baseRadius??4.8);
 return Math.min(1000,Math.pow(radius/4.8,2)*Math.pow(temperature/10000,4))*trans;
}

export function createStellarLighting({lightPosition=new THREE.Vector3(),referenceDistance=40,exposure=1}={}) {
 const positions=Array.from({length:3},()=>new THREE.Vector3());
 const colors=Array.from({length:3},()=>new THREE.Color());
 const powers=[0,0,0];
 const selected=[null,null,null],scores=[-Infinity,-Infinity,-Infinity];
 const ids=[null,null,null];
 const uniforms={
  uStarCount:{value:1},uStarPositions:{value:positions},uStarColors:{value:colors},uStarPowers:{value:powers},
  uLightDistance:{value:referenceDistance},uLightExposure:{value:exposure},
  uPrimaryPosition:{value:lightPosition},uUsePrimary:{value:1}
 };
 const rig={uniforms,selectedIds:ids,
  reset(position=lightPosition){
   lightPosition=position;
   // Reference the existing moving primary light for the legacy single-star path.
   uniforms.uPrimaryPosition.value=lightPosition;uniforms.uUsePrimary.value=1;
   colors[0].setRGB(.82,.94,1.06); powers[0]=1;
   uniforms.uStarCount.value=1;
   for(let i=1;i<3;i++){powers[i]=0;ids[i]=null;}
   ids[0]='primary';return rig;
  },
  update(sources,{referencePosition=null,fallback=false,exposure:nextExposure}={}){
   if(Number.isFinite(nextExposure))uniforms.uLightExposure.value=Math.max(0,nextExposure);
   selected.fill(null);scores.fill(-Infinity);
   for(const source of sources||[]){
    if(!source||source.alive===false||source.visible===false)continue;
    if(source.kind!=='star'&&!source.isStar&&!Number.isFinite(source.luminosity)&&!Number.isFinite(source.lightPower))continue;
    const pos=source.pos||source.position;
    if(!pos||!Number.isFinite(pos.x)||!Number.isFinite(pos.y)||!Number.isFinite(pos.z))continue;
    const power=stellarPower(source);if(power<=0)continue;
    const score=referencePosition?power/Math.max(4,pos.distanceToSquared(referencePosition)):power;
    for(let slot=0;slot<3;slot++)if(score>scores[slot]){
     for(let j=2;j>slot;j--){scores[j]=scores[j-1];selected[j]=selected[j-1];}
     scores[slot]=score;selected[slot]=source;break;
    }
   }
   let count=0;uniforms.uUsePrimary.value=0;
   for(let i=0;i<3;i++){
    const s=selected[i];if(!s){powers[i]=0;ids[i]=null;continue;}
    positions[i].copy(s.pos||s.position);powers[i]=stellarPower(s);ids[i]=s.id??null;
    if(s.lightColor||s.color){
     const c=s.lightColor||s.color;
     if(c.isColor)colors[i].copy(c);else colors[i].set(c);
    }else temperatureColor(s.temperature||(s.subType==='star-red'?3800:12000),colors[i]);
    count++;
   }
   uniforms.uStarCount.value=count;
   if(!count&&fallback)rig.reset();
   return rig;
  }
 };
 return rig.reset();
}
