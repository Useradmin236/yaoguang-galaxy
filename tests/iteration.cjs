const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const chromium=require('./browser.cjs');
const BASE=(process.env.PREVIEW_URL||'http://127.0.0.1:43178').replace(/\/$/,'');
const OUT=path.resolve(process.env.ITERATION_OUT||'artifacts/iteration');fs.mkdirSync(OUT,{recursive:true});
const SHOTS=new Set((process.env.ITERATION_SHOTS||'').split(',').filter(Boolean));
(async()=>{
 const report={startedAt:new Date().toISOString(),base:BASE,renderer:'SwiftShader',checks:[],errors:[],warnings:[],outbound:[],screenshots:[],metrics:{}};
 const browser=await chromium.launch({headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try{
  const page=await browser.newPage({viewport:{width:1440,height:960},deviceScaleFactor:1});
  page.on('pageerror',e=>report.errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text());if(m.type()==='warning'&&/THREE|WebGL|shader|GL_INVALID/i.test(m.text()))report.warnings.push(m.text());});
  await page.route('**/*',async route=>{
   const url=route.request().url();
   if(!url.startsWith(BASE)&&!url.startsWith('data:')){report.outbound.push(url);return route.abort();}
   if(url===BASE+'/app.js'){const response=await route.fetch();const body=(await response.text()).replace('window.observatory={','window.__iteration={THREE,navigate,armMotherEffects(){cometAge=8;echoUntil=effectTime+10},get comet(){return comet},get echo(){return echo},get scene(){return scene},get camera(){return camera},get controls(){return controls},get bodies(){return bodies},get blackHole(){return blackHole},get star(){return star},get corona(){return corona},get halo(){return halo}};window.observatory={');return route.fulfill({response,body});}
   return route.continue();
  });
  const shot=async name=>{if(SHOTS.size&&!SHOTS.has(name))return;await page.mouse.move(6,Math.floor(page.viewportSize().height/2));await page.waitForTimeout(120);await page.screenshot({path:path.join(OUT,name+'.png')});report.screenshots.push(name+'.png');console.log('SHOT '+name);};
  const mark=name=>{report.checks.push(name);console.log('PASS '+name);};
  const advance=async seconds=>page.evaluate(seconds=>{const sb=observatory.sandbox;sb.setSpeed(1);for(let t=0;t<seconds;t+=.04)sb.update({dt:.04});sb.setSpeed(0);},seconds);
  const frame=async (pos,target)=>page.evaluate(({pos,target})=>{const r=__iteration;if(observatory.sandbox.active)observatory.sandbox.setCameraView('overview',true);r.controls.target.set(...target);r.camera.position.set(...pos);r.camera.lookAt(r.controls.target);r.controls.update();},{pos,target});
  await page.goto(BASE+'/?intro=0&post=1');await page.waitForFunction(()=>observatory.ready&&document.querySelector('#loading').classList.contains('done'));
  await shot('01-observatory');await page.click('#play-toggle');await shot('02-quiet-laboratory');await page.click('#play-close');
  await page.evaluate(()=>__iteration.navigate('guixu',null,false));await page.waitForFunction(()=>observatory.mode==='singularity'&&document.querySelector('#flight-status').hidden,null,{timeout:30000});
  await page.evaluate(()=>{const r=__iteration;r.controls.minDistance=.2;r.controls.maxDistance=1000;r.controls.target.copy(r.blackHole.root.position);r.camera.position.copy(r.blackHole.root.position).add(new r.THREE.Vector3(0,8,38));r.camera.lookAt(r.controls.target);r.controls.update();});
  await shot('03-hidden-singularity');
  for(const [name,offset] of [['04-blackhole-edge',[0,1,38]],['05-blackhole-oblique',[24,18,30]],['06-blackhole-polar',[1,43,2]]]){
   await page.evaluate(offset=>{const r=__iteration;r.camera.position.copy(r.blackHole.root.position).add(new r.THREE.Vector3(...offset));r.camera.lookAt(r.controls.target);},offset);await shot(name);
  }
  await page.evaluate(()=>__iteration.navigate(null,null,false));await page.waitForFunction(()=>observatory.mode==='system'&&document.querySelector('#flight-status').hidden,null,{timeout:30000});
  await page.evaluate(()=>{__iteration.armMotherEffects();const sb=observatory.sandbox;sb.enter();sb.setSpeed(0);sb.setAutoBulletTime(false);});
  await page.waitForFunction(()=>!__iteration.comet.visible&&!__iteration.echo.visible&&!__iteration.comet.userData.belt.visible,null,{timeout:5000});mark('observatory comet, echo and static belt yield to sandbox');
  await page.waitForFunction(()=>__iteration.scene.getObjectByName('Roche mass transfer')?.visible===false,null,{timeout:5000});mark('distant black hole does not draw a Roche transfer bridge');
  await shot('07-director-default');
  const coverage=await page.evaluate(()=>{const elements=['#sb-cam-bar','#sandbox-dock'];return elements.reduce((sum,s)=>{const r=document.querySelector(s).getBoundingClientRect();return sum+r.width*r.height;},0)/(innerWidth*innerHeight);});
  assert.ok(await page.locator('[data-tool="grab"]').isVisible(),'original toolbar must directly expose grab');
  assert.ok(await page.locator('[data-cam="top"]').isVisible(),'original camera bar must directly expose views');
  report.metrics.defaultHudFraction=coverage;
  await page.evaluate(()=>observatory.sandbox.selectEntity('jixi'));await shot('08-inspector-full');await page.locator('#sb-insp-temp-num').scrollIntoViewIfNeeded();await shot('09-inspector-parameters');await page.keyboard.press('Escape');await page.keyboard.press('h');
  assert.equal(await page.evaluate(()=>observatory.sandbox.stats().hudHidden),true);await shot('10-cinema');await page.keyboard.press('h');
  await page.setViewportSize({width:390,height:844});await shot('11-mobile-director');await page.evaluate(()=>observatory.sandbox.selectEntity('jixi'));await shot('12-mobile-inspector');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=390),true);await page.setViewportSize({width:1440,height:960});await page.keyboard.press('Escape');mark('original toolbar, full inspector, cinema and 390px');
  if(process.argv.includes('--stage3')){
   await page.evaluate(()=>{const sb=observatory.sandbox;sb.reset();sb.setSpeed(0);sb.setConservation(true);sb.flingBody('jixi',[400,0,0],[0,0,0]);});
   const mass=await page.evaluate(()=>observatory.sandbox.stats().fieldMass);await page.evaluate(()=>observatory.sandbox.detonateBody('jixi'));assert.ok(await page.evaluate(()=>observatory.sandbox.stats().conservation.fragments)>0);assert.ok(Math.abs(await page.evaluate(()=>observatory.sandbox.stats().fieldMass)-mass)<1e-8);await advance(12);const reborn=await page.evaluate(()=>observatory.sandbox.stats());assert.ok(reborn.conservation.births>0,'real fragments must gather and condense');assert.ok(Math.abs(reborn.fieldMass-mass)<1e-8);mark('destruction retains matter through gravitational rebirth');
  }else{
   await page.evaluate(()=>{
    const sb=observatory.sandbox;sb.reset();sb.setSpeed(0);sb.setAllowBreakup(false);
    window.__portraits=[];const types=['archipelago','desert-canyon','lava','ice-fractures','carbon-craters','metal-core','crystal-core','saturn-bands','jupiter-storms','neptune-cyclones','uranus-haze','hot-jupiter'];
    types.forEach((type,i)=>{const e=sb.spawnBody('world-'+type,[370+(i%4)*17,0,-17+Math.floor(i/4)*17],[0,0,0],{pinned:true,noBreakup:true,radius:4,temperature:type==='lava'?1200:288});if(e){e.tempHold=1000;__portraits.push(e);}});
    sb.spawnBody('star-blue',[330,30,30],[0,0,0],{pinned:true,noBreakup:true});sb.spawnBody('star-red',[460,8,-30],[0,0,0],{pinned:true,noBreakup:true});
   });await frame([396,83,57],[396,0,0]);await shot('13-ecology-constellation');
   for(const [name,index] of [['14-ocean-closeup',0],['15-ice-closeup',3],['16-metal-closeup',5]]){const p=await page.evaluate(index=>__portraits[index].pos.toArray(),index);await frame([p[0]+3,p[1]+4,p[2]+16],p);await shot(name);}
   await page.evaluate(()=>{window.__probe=observatory.sandbox.spawnBody('probe',[410,0,65],[0,0,0],{pinned:true,noBreakup:true,radius:3});});await frame([417,5,77],[410,0,65]);await shot('17-probe');assert.equal(await page.evaluate(()=>__portraits[0].dynVisual.crust.uniforms.uFrost.value),0,'temperate ecology must not render frost');
   await page.evaluate(()=>{const sb=observatory.sandbox;sb.reset();sb.setSpeed(0);sb.setAllowBreakup(false);window.__civil=sb.spawnBody('world-archipelago',[500,0,0],[0,0,0],{pinned:true,noBreakup:true,radius:4,temperature:288});__civil.tempHold=1000;sb.spawnBody('star-blue',[450,0,0],[0,0,0],{pinned:true,noBreakup:true,mass:6.1});});await advance(90);await frame([514,3,9],[500,0,0]);await shot('18-civilization-night');
   report.metrics.civilizationLevel=await page.evaluate(()=>__civil.civilizationLevel);assert.ok(report.metrics.civilizationLevel>0,'stable habitable night must acquire civilization');mark('ecology assets, probe and civilization');
   await page.evaluate(()=>{__civil.tempHold=0;observatory.sandbox.flingBody(__civil.id,[650,0,0],[0,0,0]);});await advance(25);await frame([664,3,9],[650,0,0]);await shot('34-civilization-extinguished');assert.equal(await page.evaluate(()=>__civil.civilizationLevel),0);
   await page.evaluate(()=>{const sb=observatory.sandbox;sb.reset();sb.setSpeed(0);sb.setConservation(true);sb.setAutoBulletTime(false);sb.flingBody('jixi',[400,0,0],[0,0,0]);sb.detonateBody('jixi');});await frame([413,14,23],[400,0,0]);await shot('19-matter-shattered');
   const matter=await page.evaluate(()=>observatory.sandbox.stats().fieldMass),initialFragments=await page.evaluate(()=>observatory.sandbox.stats().conservation.fragments);
   let gathering=null;for(let t=0;t<2.7;t+=.04){await advance(.04);const state=await page.evaluate(()=>observatory.sandbox.stats().conservation);if(state.fragments>1&&state.fragments<initialFragments){gathering={...state,simulationSeconds:t+.04};break;}}
   assert.ok(gathering,'capture real multi-fragment gathering before condensation');report.metrics.gathering={fragments:gathering.fragments,simulationSeconds:gathering.simulationSeconds};await frame([407,8,13],[400,0,0]);await shot('20-matter-gathering');await frame([413,14,23],[400,0,0]);await advance(10);await shot('21-newborn');const c=await page.evaluate(()=>observatory.sandbox.stats());assert.ok(c.conservation.births>0,'fragments must form a newborn');assert.ok(Math.abs(c.fieldMass-matter)<1e-7);report.metrics.rebirth={massBefore:matter,massAfter:c.fieldMass,births:c.conservation.births};mark('massive self-gravitating rebirth');
   await page.evaluate(()=>{const sb=observatory.sandbox;sb.reset();sb.setSpeed(0);sb.setAutoBulletTime(false);window.__victim=sb.spawnBody('world-desert-canyon',[400,0,0],[0,0,0],{pinned:true,noBreakup:true,radius:4});sb.fireParticle([370,0,0],[400,0,0],{energy:3});});await advance(.15);await frame([412,12,20],[400,0,0]);await shot('22-particle-planet');assert.equal(await page.evaluate(()=>__victim.alive),false);
   await page.evaluate(()=>{const sb=observatory.sandbox;window.__struckStar=sb.spawnBody('star-blue',[460,0,0],[0,0,0],{pinned:true,noBreakup:true,mass:8});sb.fireParticle([430,0,0],[460,0,0],{energy:4});});await advance(.16);await frame([478,13,29],[460,0,0]);await shot('23-particle-stellar-penetration');await advance(1.1);await shot('24-particle-supernova');assert.equal(await page.evaluate(()=>__struckStar.alive),false);mark('particle CCD, penetration and delayed supernova');
   await page.evaluate(()=>{const sb=observatory.sandbox;sb.reset();sb.setSpeed(0);sb.setAllowBreakup(false);window.__foilWorld=sb.spawnBody('world-saturn-bands',[400,0,0],[0,0,0],{pinned:true,noBreakup:true,radius:4});sb.placeFoil([400,0,0],{tilt:18});});await advance(3.5);await frame([420,19,28],[400,0,0]);await shot('25-foil-flattening');await advance(3);await shot('26-foil-portrait');assert.ok(await page.evaluate(()=>observatory.sandbox.stats().weapons.flatPrints)>0);await page.evaluate(()=>observatory.sandbox.restoreDimensions());assert.equal(await page.evaluate(()=>observatory.sandbox.stats().weapons.flatPrints),0);mark('progressive dimensional portrait and private restore');
   await page.evaluate(()=>{const sb=observatory.sandbox;sb.reset();sb.setSpeed(0);sb.setGravityScale(0);sb.placePortal([400,0,0],[1,0,0]);sb.placePortal([440,0,0],[-1,0,0]);window.__traveler=sb.spawnBody('probe',[396,0,0],[20,0,0],{noBreakup:true,radius:1.2});sb.fireParticle([390,2.5,0],[400,2.5,0]);});await advance(.25);await frame([420,18,54],[420,0,0]);await shot('27-wormhole-transit');assert.ok(await page.evaluate(()=>__traveler.portalTransits)>0);assert.ok(Math.abs(await page.evaluate(()=>__traveler.vel.length())-20)<1e-7);assert.ok(await page.evaluate(()=>observatory.sandbox.stats().weapons.portalTransits)>=2);mark('paired portal transfers probe and particle, preserving traversal speed');
  }
  await page.evaluate(()=>{observatory.sandbox.reset();observatory.sandbox.setSpeed(0);observatory.sandbox.setGravityScale(1);observatory.sandbox.setCameraView('overview',true);});
  await page.click('[data-tool="spawn"]');await shot('28-workshop-previews');
  await page.click('#sb-toys-btn');await shot('29-toy-box');await page.click('#sb-toys-btn');
  await page.click('#sb-laws-btn');await shot('30-conservation-laws');await page.click('#sb-laws-btn');
  await page.setViewportSize({width:390,height:844});if(!await page.locator('#sb-spawn-bar').isVisible())await page.click('[data-tool="spawn"]');await shot('31-mobile-workshop');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=390),true);
  await page.click('#sb-laws-btn');await shot('32-mobile-laws');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=390),true);
  const textureFailures=await page.evaluate(async()=>{const m=await import('./materials.js');return m.getTextureFailures();});assert.deepEqual(textureFailures,[]);
  assert.deepEqual(report.errors,[]);assert.deepEqual(report.warnings,[]);assert.deepEqual(report.outbound,[]);mark('zero errors, WebGL warnings or outbound requests');report.passed=true;
 }finally{report.finishedAt=new Date().toISOString();fs.writeFileSync(path.join(OUT,'report.json'),JSON.stringify(report,null,2));await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
