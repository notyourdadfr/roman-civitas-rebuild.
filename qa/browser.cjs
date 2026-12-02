const {chromium}=require('playwright');
const fs=require('fs');
(async()=>{let browser,page;const report={results:[],errors:[],fatal:null};try{
browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
page=await browser.newPage({viewport:{width:393,height:873},hasTouch:true});
page.on('pageerror',e=>report.errors.push(String(e)));
await page.goto('http://127.0.0.1:8000/playtest.html');
await page.waitForFunction(()=>!!window.RCQA,{},{timeout:60000});
await page.locator('#rn').fill('QA Citizen');
await page.locator('#rgo').click();
await page.locator('#go').click();
report.results=await page.evaluate(()=>RCQA.run());
report.results.push(...await page.evaluate(()=>RCQA.walkTest()));
report.results.push(...await page.evaluate(()=>RCQA.activityTest()));
report.results.push(...await page.evaluate(()=>RCQA.navigationTest()));
report.results.push(...await page.evaluate(()=>RCQA.resourceTest()));
report.results.push(...await page.evaluate(()=>RCQA.homesteadTest()));
report.results.push(...await page.evaluate(()=>RCQA.livestockTest()));
report.results.push(...await page.evaluate(()=>RCQA.warehouseTest()));
report.results.push(...await page.evaluate(()=>RCQA.landscapeTest()));
report.results.push(...await page.evaluate(()=>RCQA.interiorTest()));
report.results.push(...await page.evaluate(()=>RCQA.economyTest()));
report.results.push(...await page.evaluate(()=>RCQA.survivalTest()));
for(const width of [320,360,393,430]){await page.setViewportSize({width,height:873});await page.waitForTimeout(400);report.results.push(await page.evaluate(()=>{const inv=document.getElementById('inv'),s=document.getElementById('survivalHUD'),menu=document.getElementById('menub'),bag=document.getElementById('bagb');const a=inv.getBoundingClientRect(),b=s?.getBoundingClientRect();const overlap=(x,y)=>x.left<y.right&&x.right>y.left&&x.top<y.bottom&&x.bottom>y.top;return {name:'HUD layout '+innerWidth+'px',pass:!!b&&s.parentNode===inv&&b.top>=a.top&&b.bottom<=a.bottom+1&&b.right<=a.right+1&&a.right<=innerWidth&&!overlap(a,menu.getBoundingClientRect())&&!overlap(a,bag.getBoundingClientRect())}}))}
await page.setViewportSize({width:393,height:873});
report.results.push(...await page.evaluate(()=>RCQA.foodTest()));
report.results.push(...await page.evaluate(()=>RCQA.comfortTest()));
report.results.push(...await page.evaluate(()=>RCQA.stabilityTest()));
report.results.push(...await page.evaluate(()=>RCQA.woodTest()));
report.results.push(...await page.evaluate(()=>RCQA.stoneTest()));
report.results.push(...await page.evaluate(()=>RCQA.workshopTest()));
report.results.push(...await page.evaluate(()=>RCQA.productionTest()));
report.results.push(...await page.evaluate(()=>RCQA.industryTest()));
report.results.push(...await page.evaluate(()=>RCQA.industryStabilityTest()));
report.results.push(...await page.evaluate(()=>RCQA.visualTest()));
report.results.push(...await page.evaluate(()=>RCQA.environmentTest()));
report.results.push(...await page.evaluate(()=>RCQA.rebuildTest()));
report.results.push(...await page.evaluate(()=>RCQA.villageTest()));
report.results.push(...await page.evaluate(()=>RCQA.citizenTest()));
report.results.push(...await page.evaluate(()=>RCQA.heritageTest()));
report.performance=await page.evaluate(()=>new Promise(resolve=>{const times=[];let last;function frame(t){if(last!==undefined)times.push(t-last);last=t;if(times.length<90)requestAnimationFrame(frame);else{const sorted=[...times].sort((a,b)=>a-b);resolve({samples:times.length,meanFrameMs:times.reduce((a,b)=>a+b,0)/times.length,p95FrameMs:sorted[Math.floor(sorted.length*.95)],viewport:[innerWidth,innerHeight],hud:document.getElementById('fps')?.textContent||''})}}requestAnimationFrame(frame)}));
await page.screenshot({path:'qa-screen.png',timeout:10000});
}catch(e){report.fatal=String(e)}finally{
if(page)try{await page.screenshot({path:'qa-screen.png',timeout:10000})}catch(e){report.errors.push(String(e))}
fs.writeFileSync('qa-report.json',JSON.stringify(report,null,2));
console.log(JSON.stringify(report,null,2));
if(browser)await browser.close();
if(report.fatal||report.errors.length||report.results.length!==205||report.results.some(r=>!r.pass))process.exitCode=1;
}})().catch(e=>{console.error(e);process.exitCode=1});