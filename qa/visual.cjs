const {chromium}=require('playwright');
const fs=require('node:fs');
const path=require('node:path');
const port=process.env.QA_PORT||8000;
(async()=>{
 const dir='qa-visual',bridge='qa-evidence';fs.mkdirSync(dir,{recursive:true});fs.mkdirSync(bridge,{recursive:true});
 const report={schema:3,commit:process.env.GITHUB_SHA||'local',shots:[],details:[],errors:[],visualReview:'PENDING_CHATGPT',correctionStatus:'NOT_RUN'};
 let browser,page;
 const frames=new Map();
 try{
 browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 page=await browser.newPage({viewport:{width:393,height:873},hasTouch:true});
 page.on('pageerror',e=>report.errors.push(String(e)));
 page.on('console',m=>{if(m.type()==='error'&&/shader|webglprogram|gl_invalid|glsl/i.test(m.text()))report.errors.push('WebGL: '+m.text().slice(0,2000));});
 await page.goto('http://127.0.0.1:'+port+'/playtest.html?visualQA=1');
 await page.waitForFunction(()=>!!window.RCQA?.architectureDiagnostics,{},{timeout:60000});
 await page.locator('#rn').fill('Visual QA');await page.locator('#rgo').click();await page.locator('#go').click();
 await page.evaluate(()=>{RCQA.visualPaused=true});
 report.geometry=await page.evaluate(()=>RCQA.inspectGeometry());
 report.architecture=await page.evaluate(()=>RCQA.architectureDiagnostics());
 report.correction=await page.evaluate(()=>RCQA.correctVisualDuplicates(false));
 const names=await page.evaluate(()=>RCQA.visualShots());
 for(const phase of ['before','after']){
 if(phase==='after')report.applied=await page.evaluate(()=>RCQA.correctVisualDuplicates(true));
 for(const name of names)for(const night of [false,true]){
 const fire=name==='fireplace'&&night;
 const shot=await page.evaluate(({name,night,fire})=>RCQA.captureView(name,night,fire),{name,night,fire});
 const key=name+'-'+(night?'night':'day'),file=phase+'-'+key+'.png';
 const png=Buffer.from(shot.png.split(',')[1],'base64');
 if(png.length<1000||png.readUInt32BE(0)!==0x89504e47)throw Error('Invalid capture '+file);
 fs.writeFileSync(path.join(dir,file),png);report.shots.push({...shot.stats,phase,file,bytes:png.length});
 const analysis=await page.evaluate(async({png,previous})=>{
 const decode=async src=>{const im=new Image();im.src=src;await im.decode();const c=document.createElement('canvas');c.width=im.width;c.height=im.height;const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(im,0,0);return {c,ctx,data:ctx.getImageData(0,0,c.width,c.height).data}};
 const a=await decode(png);let lo=255,hi=0,changed=0,total=0;const pixels=a.data.length/4;
 for(let i=0;i<a.data.length;i+=4){const lum=(a.data[i]+a.data[i+1]+a.data[i+2])/3;lo=Math.min(lo,lum);hi=Math.max(hi,lum)}
 if(previous){const b=await decode(previous);if(b.data.length!==a.data.length)throw Error('Capture dimensions changed');for(let i=0;i<a.data.length;i+=4){const d=(Math.abs(a.data[i]-b.data[i])+Math.abs(a.data[i+1]-b.data[i+1])+Math.abs(a.data[i+2]-b.data[i+2]))/3;total+=d;if(d>18)changed++}}
 const out=document.createElement('canvas');out.width=360;out.height=Math.round(a.c.height*360/a.c.width);out.getContext('2d').drawImage(a.c,0,0,out.width,out.height);
 return {contrast:hi-lo,changedRatio:previous?changed/pixels:null,meanDelta:previous?total/pixels:null,jpeg:out.toDataURL('image/jpeg',.76).split(',')[1]};
 },{png:shot.png,previous:phase==='after'?frames.get(key):null});
 const {jpeg,...metrics}=analysis;Object.assign(report.shots.at(-1),metrics);
 if(metrics.contrast<8)report.errors.push('Nearly uniform screenshot: '+file);
 if(phase==='before')frames.set(key,shot.png);
 // Text transport lets the connected ChatGPT read images without an API key or binary artifact download.
 fs.writeFileSync(path.join(bridge,phase+'-'+key+'.jpg.b64'),jpeg);
 }
 }
 report.afterGeometry=await page.evaluate(()=>RCQA.inspectGeometry());
 report.afterArchitecture=await page.evaluate(()=>RCQA.architectureDiagnostics());
 report.comparison=report.shots.filter(s=>s.phase==='before').map(a=>{const b=report.shots.find(s=>s.phase==='after'&&s.name===a.name&&s.night===a.night);return {name:a.name,night:a.night,drawCallDelta:b.calls-a.calls,triangleDelta:b.triangles-a.triangles,changedRatio:b.changedRatio,meanDelta:b.meanDelta}});
 const rejected=report.comparison.some(s=>s.changedRatio>.03||s.meanDelta>2||s.drawCallDelta>0||s.triangleDelta>0)||report.afterGeometry.issues.length||report.afterArchitecture.failed;
 report.correctionStatus=report.applied.count===0?'NO_CANDIDATES':rejected?'REJECTED_ROLLED_BACK':'PREVIEW_ACCEPTED_NOT_PERSISTED';
 if(report.applied.count&&rejected)report.errors.push('Correction rejected by visual/geometry regression guard');
 await page.evaluate(()=>RCQA.restoreVisualDuplicates());
 const details=await page.evaluate(()=>RCQA.detailShots());
 for(const name of details)for(const night of [false,true]){
 const shot=await page.evaluate(({name,night})=>RCQA.captureView(name,night,false),{name,night});
 const key='detail-'+name+'-'+(night?'night':'day'),file=key+'.png',png=Buffer.from(shot.png.split(',')[1],'base64');
 if(png.length<1000||png.readUInt32BE(0)!==0x89504e47)throw Error('Invalid detail capture '+file);
 fs.writeFileSync(path.join(dir,file),png);
 const jpeg=await page.evaluate(async src=>{const im=new Image();im.src=src;await im.decode();const c=document.createElement('canvas');c.width=360;c.height=Math.round(im.height*360/im.width);c.getContext('2d').drawImage(im,0,0,c.width,c.height);return c.toDataURL('image/jpeg',.78).split(',')[1]},shot.png);
 fs.writeFileSync(path.join(bridge,key+'.jpg.b64'),jpeg);report.details.push({...shot.stats,file,bytes:png.length});
 }
 }catch(e){report.errors.push(String(e))}finally{
 if(page)try{await page.evaluate(()=>RCQA.restoreVisualDuplicates?.())}catch(e){report.errors.push(String(e))}
 if(browser)await browser.close();
 report.technicalPass=!(report.errors.length||report.geometry?.issues.length||report.afterGeometry?.issues.length||report.architecture?.failed||report.afterArchitecture?.failed||report.shots.length!==36||report.details.length!==114);
 fs.writeFileSync(path.join(dir,'report.json'),JSON.stringify(report,null,2));fs.writeFileSync(path.join(bridge,'report.json'),JSON.stringify(report,null,2));
 const rows=[...report.shots,...report.details].map(s=>'<figure><img loading="lazy" src="'+s.file+'"><figcaption>'+s.file+' | '+s.calls+' DC | '+s.triangles+' triangles</figcaption></figure>').join('');
 fs.writeFileSync(path.join(dir,'index.html'),'<!doctype html><meta charset="utf-8"><title>Visual QA</title><style>body{background:#222;color:#eee;font:16px system-ui}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px}figure{margin:0}img{width:100%}</style><h1>Roman Civitas Visual QA</h1><p>Technical status: '+report.technicalPass+'; aesthetic review pending.</p><main>'+rows+'</main>');
 console.log(JSON.stringify(report,null,2));if(!report.technicalPass)process.exitCode=1;
 }
})().catch(e=>{console.error(e);process.exitCode=1});
