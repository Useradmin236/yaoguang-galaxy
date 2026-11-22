const assert=require('node:assert/strict');
const chromium=require('./browser.cjs');
const BASE=process.env.PREVIEW_URL||'http://127.0.0.1:43179';
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const errors=[],warnings=[],outbound=[];
 try{
  const page=await browser.newPage({viewport:{width:1440,height:960}});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());if(m.type()==='warning'&&/THREE|WebGL|shader|GL_INVALID/i.test(m.text()))warnings.push(m.text());});
  await page.route('**/*',async route=>{
   const url=route.request().url();
   if(!url.startsWith(BASE)&&!url.startsWith('data:')){outbound.push(url);return route.abort();}
   if(url===BASE+'/app.js'){const response=await route.fetch();const body=(await response.text()).replace('window.observatory={','window.__toys={get camera(){return camera},get controls(){return controls}};window.observatory={');return route.fulfill({response,body});}
   return route.continue();
  });
  await page.goto(BASE+'/?intro=0&post=1');
  await page.waitForFunction(()=>observatory.ready&&document.querySelector('#loading').classList.contains('done'));
  await page.evaluate(()=>{const s=observatory.sandbox;s.enter();s.setSpeed(0);s.setAutoBulletTime(false);s.setAllowBreakup(false);window.victim=s.spawnBody('world-desert-canyon',[400,0,0],[0,0,0],{pinned:true,noBreakup:true,radius:4});__toys.controls.target.set(400,0,0);__toys.camera.position.set(400,12,55);__toys.camera.lookAt(__toys.controls.target);__toys.controls.update();});
  const advance=seconds=>page.evaluate(seconds=>{const s=observatory.sandbox;s.setSpeed(1);for(let t=0;t<seconds;t+=.04)s.update({dt:.04});s.setSpeed(0);},seconds);
  await page.waitForTimeout(200);
  await page.keyboard.press('4');await page.mouse.move(720,480);await page.mouse.down();
  await page.waitForTimeout(700);
  await page.waitForFunction(()=>document.querySelector('#sb-weapon-aim').textContent.includes('蓄能'),{},{timeout:10000});
  await page.mouse.up();
  assert.equal(await page.evaluate(()=>observatory.sandbox.stats().weapons.particles),1);
  await advance(.4);assert.equal(await page.evaluate(()=>victim.alive),false);
  await page.keyboard.press('Escape');assert.equal(await page.evaluate(()=>observatory.sandbox.tool),'orbit');
  console.log('PASS real pointer charge, aimed planetary hit and Esc');
  await page.evaluate(()=>{const s=observatory.sandbox;window.struck=s.spawnBody('star-blue',[460,0,0],[0,0,0],{pinned:true,noBreakup:true,mass:8});s.fireParticle([430,0,0],[460,0,0],{energy:4});});
  await advance(.16);assert.equal(await page.evaluate(()=>struck.alive&&struck.coreUnstable),true);
  await advance(1);assert.equal(await page.evaluate(()=>struck.alive),false);
  console.log('PASS stellar penetration followed by delayed supernova');
  await page.evaluate(()=>{const s=observatory.sandbox;s.reset();s.setSpeed(0);s.setAllowBreakup(false);s.saveSnapshot(true);window.foilBody=s.spawnBody('world-saturn-bands',[400,0,0],[0,0,0],{pinned:true,noBreakup:true,radius:4});s.placeFoil([400,0,0],{tilt:31});});
  await advance(6);assert.ok(await page.evaluate(()=>observatory.sandbox.stats().weapons.flatPrints)>0);
  await page.evaluate(()=>observatory.sandbox.restoreDimensions());
  assert.equal(await page.evaluate(()=>observatory.sandbox.stats().weapons.flatPrints),0);
  assert.ok(await page.evaluate(()=>observatory.sandbox.stats().entities.some(e=>e.id===foilBody.id)));
  await page.evaluate(()=>observatory.sandbox.restoreSnapshot());
  assert.equal(await page.evaluate(()=>observatory.sandbox.stats().entities.some(e=>e.id===foilBody.id)),false);
  console.log('PASS private dimensional restore preserves the user snapshot slot');
  await page.evaluate(()=>{const s=observatory.sandbox;s.reset();s.setSpeed(0);s.setGravityScale(0);s.placePortal([400,0,0],[1,0,0]);s.placePortal([440,0,0],[-1,0,0]);window.traveler=s.spawnBody('probe',[396,0,0],[20,0,0],{noBreakup:true});s.fireParticle([390,1,0],[400,1,0]);});
  await advance(.25);assert.ok(await page.evaluate(()=>traveler.portalTransits)>0);assert.ok(Math.abs(await page.evaluate(()=>traveler.vel.length())-20)<1e-7);
  assert.ok(await page.evaluate(()=>observatory.sandbox.stats().weapons.portalTransits)>=2);
  console.log('PASS body and light particle portal traversal with preserved speed');
  assert.deepEqual(errors,[]);assert.deepEqual(warnings,[]);assert.deepEqual(outbound,[]);
  console.log('PASS toys browser: zero errors, WebGL warnings and outbound requests');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
