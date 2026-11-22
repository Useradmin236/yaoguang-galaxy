// Asset-only catalog: native ESM, no Three.js / DOM dependency, safe to use offline.
// relief: R height, G water. New relief B is emissive fissures. material: R roughness,
// G metalness, B ice. All scalar channels use linear sampling; albedo uses sRGB.
const world=(id)=>({albedo:`worlds/${id}-albedo.webp`,relief:`worlds/${id}-relief.webp`});
const baked=(id)=>({albedo:`ecologies/${id}-albedo.png`,relief:`ecologies/${id}-relief.png`,material:`ecologies/${id}-material.png`,emission:true});
const cloud=(id)=>`worlds/${id}-clouds.webp`;
const rows=[
 {id:'archipelago',label:'蓝海群岛',family:'rocky',color:'#539fbb',...baked('archipelago'),clouds:'ecologies/cyclone-clouds.png',cloud:.64,atmosphere:'#70b8ff',roughness:.72,habitable:true,topology:'火山岛弧、浅海大陆架、极地冰盖'},
 {id:'ocean',label:'全球深海',family:'rocky',color:'#266b9b',...world('lingxi'),clouds:cloud('lingxi'),cloud:.72,atmosphere:'#5bafff',roughness:.7,habitable:true,topology:'全球洋、零散岛屿、深海与热带气旋'},
 {id:'alpine',label:'银白高地',family:'rocky',color:'#bbcdd0',...world('jixi'),clouds:cloud('jixi'),cloud:.18,atmosphere:'#8dbad4',roughness:.8,topology:'大片高反照高地、冰冠、浅青海湾'},
 {id:'forest',label:'苔青生物圈',family:'rocky',color:'#79a784',...world('xunqi'),clouds:cloud('xunqi'),cloud:.43,atmosphere:'#8abccb',roughness:.86,habitable:true,topology:'连片苔青大陆、河口、湿润水岸'},
 {id:'temperate',label:'赭粉大陆',family:'rocky',color:'#c79f95',...world('qitang'),clouds:cloud('qitang'),cloud:.32,atmosphere:'#c8b4bf',roughness:.85,habitable:true,topology:'暖色大陆、低地平原、温带海岸'},
 {id:'desert-canyon',label:'赤土裂谷',family:'rocky',color:'#c98258',...baked('desert-canyon'),clouds:'ecologies/dust-clouds.png',cloud:.15,atmosphere:'#ba7450',roughness:.96,topology:'深切峡谷、风积沙丘、台地层理、极冠'},
 {id:'lava',label:'熔岩炼狱',family:'rocky',color:'#ff6c29',...baked('lava'),atmosphere:'#a64125',roughness:.87,emissionStrength:2.2,topology:'玄武岩板块、熔岩河网、白炽裂谷'},
 {id:'ice-fractures',label:'红褐冰裂月',family:'ice',color:'#c0dbea',...baked('ice-fractures'),roughness:.29,ice:1,topology:'交错红褐裂纹、冰脊、破碎冰筏'},
 {id:'ice-shell',label:'银蓝冰壳',family:'ice',color:'#dbd9c7',...world('suxian'),roughness:.34,ice:1,ring:1,topology:'宽缓冰褶皱、浅蓝裂隙、碎冰环'},
 {id:'carbon-craters',label:'焦炭陨坑',family:'rocky',color:'#64616b',...baked('carbon-craters'),roughness:.99,topology:'高密度叠压环形山、中央峰、撞击放射纹'},
 {id:'moon-craters',label:'死寂月海',family:'rocky',color:'#bcb5ac',albedo:'2k_moon.webp',roughness:.96,bump:.035,topology:'真实月海、古老撞击盆地、辐射纹'},
 {id:'mercury',label:'重撞击岩星',family:'rocky',color:'#a69b8d',albedo:'2k_mercury.webp',roughness:.89,bump:.04,topology:'水星重叠陨坑、明亮喷出物'},
 {id:'venus',label:'硫黄火山高原',family:'rocky',color:'#cfa15b',albedo:'2k_venus_surface.webp',clouds:'ecologies/dust-clouds.png',cloud:.2,atmosphere:'#d39f58',roughness:.93,bump:.035,topology:'金星雷达衍生火山高原与褶皱'},
 {id:'metal-core',label:'剥离金属核',family:'rocky',color:'#9eaaba',...baked('metal-core'),roughness:.28,metalness:1,topology:'铁镍冷银板块、赤铜断层、锤击坑'},
 {id:'crystal-core',label:'晶簇裸核',family:'rocky',color:'#80bed1',...baked('crystal-core'),roughness:.22,metalness:.65,topology:'球面晶胞、几何棱脊、碎晶沟槽'},
 {id:'saturn-bands',label:'丝绒环巨星',family:'gas',color:'#c2b5ac',...world('mingai'),atmosphere:'#b4a3be',roughness:.95,ring:.75,topology:'原创细密急流条纹、嵌入涡旋、宽尘环'},
 {id:'jupiter-storms',label:'风暴木星',family:'gas',color:'#d8b288',albedo:'2k_jupiter.webp',atmosphere:'#d4ac84',roughness:.98,topology:'木星风暴带、大红斑、多尺度涡旋'},
 {id:'neptune-cyclones',label:'钴蓝冰巨星',family:'gas',color:'#417de2',albedo:'2k_neptune.jpg',atmosphere:'#4b89ed',roughness:.9,topology:'海王星深钴蓝云带、高速气旋'},
 {id:'uranus-haze',label:'青碧雾巨星',family:'gas',color:'#96dbde',albedo:'2k_uranus.jpg',atmosphere:'#8ed3d9',roughness:.95,ring:.12,topology:'天王星低对比纬向雾层、薄环'},
 {id:'hot-jupiter',label:'焦灼热木星',family:'gas',color:'#d05c42',...baked('hot-jupiter'),atmosphere:'#cf6045',roughness:.94,emissionStrength:.45,topology:'强剪切红黑急流、椭圆热涡、发光风暴眼'}
];
export const WORLD_ECOLOGIES=Object.freeze(rows.map(row=>Object.freeze({cloud:0,atmosphere:null,roughness:.8,metalness:0,ice:0,bump:.018,habitable:false,...row})));
const byId=new Map(WORLD_ECOLOGIES.map(row=>[row.id,row]));
const authored={jixi:'alpine',mingai:'saturn-bands',lingxi:'ocean',suxian:'ice-shell',xunqi:'forest',qitang:'temperate'};
export function getWorldEcology(id){return byId.get(typeof id==='object'?id?.id:id)||null;}
export function ecologyForWorld(def={}) {
 return getWorldEcology(def.ecologyId||def.ecology||authored[def.id])||getWorldEcology(['alpine','jupiter-storms','ocean','moon-craters','ice-fractures','forest','temperate'][def.kind]||'moon-craters');
}
export function selectWorldEcology(seed=1,{family=null,allowed=null,exclude=[],habitable=null}={}) {
 const pool=WORLD_ECOLOGIES.filter(e=>(!family||e.family===family)&&(!allowed||allowed.includes(e.id))&&!exclude.includes(e.id)&&(habitable===null||!!e.habitable===habitable));
 if(!pool.length)throw new RangeError('Ecology filter selected no worlds');
 let n=(Number(seed)||0)|0;n=Math.imul(n^(n>>>16),0x45d9f3b);n=Math.imul(n^(n>>>16),0x45d9f3b);n=(n^(n>>>16))>>>0;
 return pool[n%pool.length];
}
// New ids are separate from the existing rocky/gas/moon-ice compatibility ids.
export const ECOLOGY_SPAWN_CATALOG=Object.freeze(WORLD_ECOLOGIES.map(e=>Object.freeze({
 id:`world-${e.id}`,ecology:e.id,label:e.label,short:e.label,icon:e.family==='gas'?'◎':e.family==='ice'?'◦':'●',
 kind:e.family==='ice'?'moon':'planet',isGasOrIce:e.family!=='rocky',mass:e.family==='gas'?.65:e.family==='ice'?.008:.14,
 radius:e.family==='gas'?3.75:e.family==='ice'?1.05:2.35,color:e.color,hint:e.topology
})));
