const {chromium}=require('playwright');
const fs=require('node:fs');
const path=require('node:path');
(async()=>{
 const dir='qa-visual';fs.mkdirSync(dir,{recursive:true});
 const report={commit:process.env.GITHUB_SHA||'local',shots:[],errors:[],visualReview:'PENDING_HUMAN_OR_CHATGPT'};
 let browser;
 try{
 browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const page=await browser.newPage({viewport:{width:393,height:873},hasTouch:true});
 page.on('pageerror',e=>report.errors.push(String(e)));
 await page.goto('http://127.0.0.1:8000/playtest.html?visualQA=1');
 await page.waitForFunction(()=>!!window.RCQA?.captureView,{},{timeout:60000});
 await page.locator('#rn').fill('Visual QA');await page.locator('#rgo').click();await page.locator('#go').click();
 report.geometry=await page.evaluate(()=>RCQA.inspectGeometry());
 report.correction=await page.evaluate(()=>RCQA.correctVisualDuplicates(false));
 const names=await page.evaluate(()=>RCQA.visualShots());
 for(const phase of ['before','after']){
 if(phase==='after')report.applied=await page.evaluate(()=>RCQA.correctVisualDuplicates(true));
 for(const name of names)for(const night of [false,true]){
 const fire=name==='fireplace'&&night;
 const shot=await page.evaluate(({name,night,fire})=>RCQA.captureView(name,night,fire),{name,night,fire});
 const file=phase+'-'+name+'-'+(night?'night':'day')+'.png';
 const png=Buffer.from(shot.png.split(',')[1],'base64');
 if(png.length<1000||png.readUInt32BE(0)!==0x89504e47)throw Error('Invalid capture '+file);
 fs.writeFileSync(path.join(dir,file),png);report.shots.push({...shot.stats,phase,file,bytes:png.length});
 }
 }
 report.afterGeometry=await page.evaluate(()=>RCQA.inspectGeometry());
 report.comparison=report.shots.filter(s=>s.phase==='before').map(a=>{const b=report.shots.find(s=>s.phase==='after'&&s.name===a.name&&s.night===a.night);return {name:a.name,night:a.night,drawCallDelta:b.calls-a.calls,triangleDelta:b.triangles-a.triangles}});
 }catch(e){report.errors.push(String(e))}finally{
 if(browser)await browser.close();
 fs.writeFileSync(path.join(dir,'report.json'),JSON.stringify(report,null,2));
 const rows=report.shots.map(s=>'<figure><img loading="lazy" src="'+s.file+'"><figcaption>'+s.file+' | '+s.calls+' DC | '+s.triangles+' triangles</figcaption></figure>').join('');
 fs.writeFileSync(path.join(dir,'index.html'),'<!doctype html><meta charset="utf-8"><title>Visual QA</title><style>body{background:#222;color:#eee;font:16px system-ui}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px}figure{margin:0}img{width:100%}</style><h1>Roman Civitas Visual QA</h1><p>Visual review pending. Capture success is not visual approval.</p><main>'+rows+'</main>');
 console.log(JSON.stringify(report,null,2));
 if(report.errors.length||report.geometry?.issues.length||report.afterGeometry?.issues.length||report.shots.length!==28)process.exitCode=1;
 }
})().catch(e=>{console.error(e);process.exitCode=1});
