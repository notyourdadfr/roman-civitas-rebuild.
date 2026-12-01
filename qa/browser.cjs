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
}catch(e){report.fatal=String(e)}finally{
if(page)try{await page.screenshot({path:'qa-screen.png',timeout:10000})}catch(e){report.errors.push(String(e))}
fs.writeFileSync('qa-report.json',JSON.stringify(report,null,2));
console.log(JSON.stringify(report,null,2));
if(browser)await browser.close();
if(report.fatal||report.errors.length||report.results.length!==47||report.results.some(r=>!r.pass))process.exitCode=1;
}})().catch(e=>{console.error(e);process.exitCode=1});