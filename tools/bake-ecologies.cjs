// Deterministic, offline original assets. No downloads, API, or runtime build.
// node tools/bake-ecologies.cjs [--only=lava,ice-fractures] [--width=2048]
const fs=require('node:fs');
const path=require('node:path');
const {PNG}=require('pngjs');
const {createNoise3D}=require('simplex-noise');
const root=path.resolve(__dirname,'../vendor/textures/ecologies');
const widthArg=process.argv.find(a=>a.startsWith('--width='));
const W=widthArg?Number(widthArg.split('=')[1]):2048,H=W/2;
if(!Number.isInteger(W)||W<256||W>4096||W%2)throw new RangeError('width must be even, 256..4096');
const only=process.argv.find(a=>a.startsWith('--only='))?.split('=')[1].split(',');
const ids=['archipelago','desert-canyon','lava','ice-fractures','carbon-craters','metal-core','crystal-core','hot-jupiter'];
if(only?.some(id=>!ids.includes(id)))throw new RangeError('Unknown ecology in --only');
fs.mkdirSync(root,{recursive:true});
function random(seed){return()=>{seed|=0;seed=seed+0x6d2b79f5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*clamp(t));
const pixels=(w=W,h=H)=>new PNG({width:w,height:h});
function put(img,k,rgb){for(let c=0;c<3;c++)img.data[k+c]=Math.round(clamp(rgb[c],0,255));img.data[k+3]=255;}
function save(name,img){fs.writeFileSync(path.join(root,name),PNG.sync.write(img,{filterType:4}));}
const report={license:'MIT (project original)',generator:'tools/bake-ecologies.cjs',resolution:[W,H],
 channels:{albedo:'sRGB RGB',relief:'linear R height / G ocean / B emission',material:'linear R roughness / G metalness / B ice'},worlds:[]};
for(const id of ids){
 if(only&&!only.includes(id))continue;
 const seed=1301+ids.indexOf(id)*173,rand=random(seed),n=createNoise3D(rand);
 const f=(x,y,z,oct=5)=>{let sum=0,a=.5;for(let j=0;j<oct;j++){sum+=n(x,y,z)*a;x=x*2.03+13.1;y=y*2.03+7.9;z=z*2.03+3.4;a*=.5;}return sum;};
 const craters=Array.from({length:96},()=>{const y=rand()*2-1,a=rand()*Math.PI*2,r=Math.sqrt(1-y*y),size=.016+Math.pow(rand(),2)*.19;return {x:Math.cos(a)*r,y,z:Math.sin(a)*r,lat:Math.asin(y),size,edge:1-Math.cos(size)};});
 const sites=Array.from({length:32},()=>{const y=rand()*2-1,a=rand()*Math.PI*2,r=Math.sqrt(1-y*y);return [Math.cos(a)*r,y,Math.sin(a)*r,rand()];});
 const color=pixels(),relief=pixels(),material=pixels();
 let waterSum=0,areaSum=0;
 for(let j=0;j<H;j++){
  const lat=(.5-j/(H-1))*Math.PI,y=Math.sin(lat),rr=Math.cos(lat);
  const rowCraters=craters.filter(c=>Math.abs(lat-c.lat)<c.size*1.65);
  for(let i=0;i<W;i++){
   const lon=i/(W-1)*Math.PI*2,x=-Math.cos(lon)*rr,z=Math.sin(lon)*rr,k=(j*W+i)*4;
   const broad=f(x*3,y*3,z*3),fine=n(x*118,y*118,z*118),fold=f(x*16,y*16,z*16,3);
   let h=.5,water=0,emit=0,rough=.85,metal=0,ice=0,rgb=[100,100,100];
   if(id==='archipelago'){
    const terrain=f(x*4.8+broad*.4,y*4.8,z*4.8-broad*.4,7)+n(x*12,y*12,z*12)*.06;
    const elevation=terrain-.115;water=1-smooth(-.008,.01,elevation);
    const shelf=Math.pow(smooth(-.16,.005,elevation),2);
    rgb=mix([4,18,45],[28,126,149],shelf);
    let land=mix([58,100,47],[176,170,122],smooth(.015,.22,elevation));
    land=mix(land,[224,207,158],Math.exp(-Math.pow(elevation/.02,2))*.8);
    rgb=mix(rgb,land,1-water);ice=smooth(.88,.98,Math.abs(y)+fold*.04);
    rgb=mix(rgb,[227,239,240],ice);water*=1-ice;rough=.8;
    h=.44+Math.max(0,elevation)*.8+fine*.006*(1-water);
   }else if(id==='desert-canyon'){
    const cut=Math.exp(-Math.pow((z+.18*Math.sin(x*5)+broad*.2)/.022,2));
    const tributary=Math.pow(1-smooth(0,.07,Math.abs(n(x*6,y*6,z*6)+broad*.2)),2);
    const dunes=Math.sin(x*132+y*26+fold*13)*.5+.5;
    const plateau=smooth(-.12,.18,broad);
    h=.43+plateau*.22-cut*.23-tributary*.08+dunes*.012;
    rgb=mix([116,48,30],[205,132,78],plateau);rgb=mix(rgb,[61,29,25],clamp(cut*.85+tributary*.45));
    const strata=Math.sin(h*220+fold*3)*.5+.5;rgb=rgb.map(v=>v*(.85+strata*.16+dunes*.08+fine*.025));
    ice=smooth(.93,.99,Math.abs(y));rgb=mix(rgb,[213,224,224],ice);rough=.96;
   }else if(id==='lava'){
    const tectonic=n(x*4.5+broad*.2,y*4.5,z*4.5)+fold*.18;
    const river=1-smooth(.005,.07,Math.abs(tectonic));
    const branches=1-smooth(.004,.018,Math.abs(n(x*19,y*19,z*19)+fold*.3));
    emit=clamp(river*.92+branches*.27*smooth(-.12,.18,broad));
    h=.49+broad*.18+fold*.025-river*.055+fine*.009;
    rgb=mix([18,20,24],[54,42,36],smooth(-.2,.3,broad));rgb=mix(rgb,[183,52,14],emit*.65);rough=.92-emit*.58;
   }else if(id==='ice-fractures'){
    const stress=n(x*3.6+fold*.22,y*3.6,z*3.6)+broad*.35;
    const crack=1-smooth(.008,.05,Math.abs(stress));
    const cross=1-smooth(.005,.023,Math.abs(n(x*8+19,y*8,z*8)+fold*.15));
    const ridges=Math.exp(-Math.pow((Math.abs(stress)-.064)/.015,2));
    h=.57+broad*.04-crack*.09-cross*.025+ridges*.036+fine*.004;
    rgb=mix([167,195,211],[237,240,222],smooth(-.2,.28,broad));
    rgb=mix(rgb,[113,49,40],crack*.78);rgb=mix(rgb,[43,79,116],cross*.65);
    ice=1-clamp(crack*.75+cross*.2);rough=.2+crack*.5+ridges*.15;
   }else if(id==='carbon-craters'||id==='metal-core'){
    let basin=0,rim=0,peak=0,rays=0;
    for(const c of rowCraters){
     const dd=1-(x*c.x+y*c.y+z*c.z);if(dd>c.edge*2.7)continue;
     const t=Math.sqrt(Math.max(0,dd)/c.edge);
     basin+=Math.exp(-Math.pow(t/.72,4))*.13;
     rim+=Math.exp(-Math.pow((t-.98)/.12,2))*.12;
     peak+=Math.exp(-Math.pow(t/.13,2))*.052;
     const a=Math.atan2(y-c.y,z-c.z);
     rays+=Math.pow(.5+.5*Math.sin(a*23+c.x*40),10)*Math.exp(-Math.pow((t-1.2)/.38,2))*.18;
    }
    if(id==='carbon-craters'){
     h=clamp(.52+broad*.055-basin+rim+peak+fine*.013);
     rgb=mix([25,25,29],[76,72,73],smooth(-.3,.3,broad));rgb=rgb.map(v=>v*(1+rim*2-basin*1.6)+rays*140);rough=.99;
    }else{
     const fault=1-smooth(.015,.075,Math.abs(n(x*4,y*4,z*4)+fold*.1));
     h=clamp(.51+broad*.12-basin*.4+rim*.45-fault*.065+fine*.005);
     rgb=mix([86,107,131],[179,187,191],smooth(-.2,.25,broad));rgb=mix(rgb,[138,74,41],fault*.9);
     metal=.85+smooth(-.2,.3,broad)*.15;rough=.18+fault*.35+Math.abs(fold)*.32;
    }
   }else if(id==='crystal-core'){
    let best=-2,second=-2,facet=0;
    for(const s of sites){const d=x*s[0]+y*s[1]+z*s[2];if(d>best){second=best;best=d;facet=s[3];}else if(d>second)second=d;}
    const edge=1-smooth(.001,.024,best-second);
    const terraces=Math.floor((1-best)*95)/95;
    h=.63-terraces*.95-edge*.09+fine*.002;
    rgb=mix([38,82,111],[177,222,216],facet);rgb=mix(rgb,[15,32,52],edge*.8);
    rough=.13+facet*.2+edge*.2;metal=.6+facet*.25;ice=.15;
   }else if(id==='hot-jupiter'){
    const dx=Math.atan2(Math.sin(lon-2.15),Math.cos(lon-2.15)),dy=(lat+.28)*2.7;
    const d=Math.hypot(dx,dy),a=Math.atan2(dy,dx);
    const storm=Math.exp(-d*d*8);
    const wind=y*46+fold*1.5+storm*Math.sin(a+d*19)*4;
    const band=.5+.5*Math.sin(wind);
    rgb=mix([32,13,23],[179,72,37],band);rgb=mix(rgb,[230,125,55],storm*(.5+.5*Math.sin(d*30+a*2)));
    emit=storm*Math.exp(-d*d*40)*.7;h=.5+fold*.003;rough=.96;
   }
   const grain=1+fine*.035;rgb=rgb.map(v=>v*grain);
   put(color,k,rgb);put(relief,k,[clamp(h)*255,water*255,emit*255]);put(material,k,[clamp(rough)*255,metal*255,ice*255]);
   waterSum+=water*rr;areaSum+=rr;
  }
 }
 save(`${id}-albedo.png`,color);save(`${id}-relief.png`,relief);save(`${id}-material.png`,material);
 report.worlds.push({id,seed,waterFraction:+(waterSum/areaSum).toFixed(4)});
 console.log(`${id}: ${W}x${H}, albedo / relief / material`);
}
// Shared weather is original as well: spherical wind shear and a spiral vortex.
for(const id of ['cyclone','dust']){
 const n=createNoise3D(random(id==='cyclone'?7021:881)),C=Math.min(W,1024),D=C/2,img=pixels(C,D);
 for(let j=0;j<D;j++)for(let i=0;i<C;i++){
  const lat=(.5-j/(D-1))*Math.PI,lon=i/(C-1)*Math.PI*2;
  const wind=lon+Math.sin(lat*5)*.25,r=Math.cos(lat),x=-Math.cos(wind)*r,y=Math.sin(lat),z=Math.sin(wind)*r;
  const vapor=n(x*5,y*9,z*5)*.5+n(x*17,y*28,z*17)*.17+n(x*58,y*66,z*58)*.065;
  const dx=Math.atan2(Math.sin(lon-3.8),Math.cos(lon-3.8)),dy=(lat-.15)*1.5,d=Math.hypot(dx,dy);
  const swirl=Math.sin(Math.atan2(dy,dx)*2+d*35),cyclone=Math.exp(-d*d*9)*smooth(-.2,.65,swirl)*(1-Math.exp(-d*d*180));
  const v=id==='cyclone'?clamp(smooth(.01,.36,vapor)+cyclone*.86):smooth(-.04,.43,vapor)*.72;
  put(img,(j*C+i)*4,[v*255,v*255,v*255]);
 }
 save(`${id}-clouds.png`,img);
}
// Partial runs update only their records and keep the current full inventory.
const manifest=path.join(root,'manifest.json');
if(only&&fs.existsSync(manifest)){
 const previous=JSON.parse(fs.readFileSync(manifest,'utf8'));
 report.worlds=previous.worlds.filter(w=>!only.includes(w.id)).concat(report.worlds);
}
fs.writeFileSync(manifest,JSON.stringify(report,null,2)+'\n');
