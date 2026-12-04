'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const rules=require('./heritage-rules.json'),t=rules.thresholds;
const key=s=>s.name+'-'+(s.night?'night':'day');
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
function evaluate(current,baseline,browser,stress,pixels){
 const errors=[],warnings=[],comparisons=[];
 const perf=browser.performance;
 if(perf&&(!Number.isFinite(perf.meanFrameMs)||!Number.isFinite(perf.p95FrameMs)||perf.meanFrameMs<=0||perf.p95FrameMs<=0||perf.samples<90))errors.push('Invalid software renderer timing');
 if(!current.technicalPass||current.errors?.length||current.architecture?.failed!==0||current.afterArchitecture?.failed!==0||current.shots?.length!==36||current.details?.length!==114)errors.push('V3 technical gate failed');
 if(current.commit!==(process.env.GITHUB_SHA||current.commit))errors.push('Stale candidate evidence');
 if(baseline.commit!==rules.baseline.sourceCommit||!baseline.technicalPass)errors.push('Invalid baseline');
 if(browser.fatal||browser.errors?.length||browser.results?.length!==304||browser.results?.some(x=>!x.pass))errors.push('Gameplay regression');
 if(!stress.length||stress.some(x=>!x.pass))errors.push('Isolated red-team tests failed');
 const ref=new Map(baseline.shots.filter(s=>s.phase==='before').map(s=>[key(s),s]));
 const shots=current.shots.filter(s=>s.phase==='before');
 if(shots.length!==18||new Set(shots.map(key)).size!==18||ref.size!==18)errors.push('Missing or duplicate camera evidence');
 for(const s of shots){const k=key(s),b=ref.get(k),p=pixels[k];if(!b||!p||![s.calls,s.triangles,b.calls,b.triangles,p.changedRatio,p.meanDelta].every(Number.isFinite)){errors.push('Missing metrics '+k);continue}
 const calls=s.calls-b.calls,triangles=s.triangles-b.triangles;
 if(calls>Math.max(t.drawCallsAllowance,b.calls*t.drawCallsGrowth))errors.push('Draw-call regression '+k);
 if(triangles>Math.max(t.triangleAllowance,b.triangles*t.triangleGrowth))errors.push('Triangle regression '+k);
 const changed=p.changedRatio>t.changedRatioReview||p.meanDelta>t.meanDeltaReview;
 if(changed)warnings.push('Visual change requires review: '+k);
 comparisons.push({shot:k,drawCallDelta:calls,triangleDelta:triangles,...p,review:changed});
 }
 return {schema:4,commit:current.commit,baseline:rules.baseline,technicalPass:errors.length===0,status:errors.length?'FAIL':warnings.length?'REVIEW':'PASS_TECHNICAL',errors,warnings,comparisons,gameplay:{passed:browser.results?.filter(x=>x.pass).length||0,total:browser.results?.length||0,performance:browser.performance||null},stress,androidPhysical:'NOT_RUN',aestheticReview:'PENDING_CHATGPT',releaseApproved:false,sourcePolicy:'READ_ONLY',knownBugs:rules.bugs};
}
function selfTest(){const shots=Array.from({length:18},(_,i)=>({name:'s'+i,night:false,phase:'before',calls:100,triangles:100000}));const baseline={commit:rules.baseline.sourceCommit,technicalPass:true,shots};const current={...baseline,architecture:{failed:0},afterArchitecture:{failed:0},details:Array.from({length:114},()=>({})),shots:[...shots,...shots.map(s=>({...s,phase:'after'}))],commit:process.env.GITHUB_SHA||'test',errors:[]};const browser={results:Array.from({length:304},()=>({pass:true})),errors:[]};const stress=[{pass:true}];const pixels=Object.fromEntries(shots.map(s=>[key(s),{changedRatio:0,meanDelta:0}]));assert.equal(evaluate(current,baseline,browser,stress,pixels).status,'PASS_TECHNICAL');assert.equal(evaluate({...current,technicalPass:false},baseline,browser,stress,pixels).status,'FAIL');assert.equal(evaluate({...current,shots:current.shots.map((s,i)=>i===0?{...s,calls:150}:s)},baseline,browser,stress,pixels).status,'FAIL');assert.equal(evaluate(current,baseline,browser,stress,{...pixels,'s0-day':{changedRatio:.2,meanDelta:20}}).status,'REVIEW');assert.equal(evaluate(current,baseline,browser,[{pass:false}],pixels).status,'FAIL');assert.equal(evaluate(current,baseline,browser,stress,{}).status,'FAIL');assert.equal(evaluate(current,{...baseline,commit:'wrong'},browser,stress,pixels).status,'FAIL');assert.equal(evaluate(current,baseline,{...browser,results:[]},stress,pixels).status,'FAIL');console.log('8 quality gate self-tests passed')}
async function run(){
 const {chromium}=require('playwright'),dir='qa-evidence',out='qa-visual',stress=[],pixels={};let browser,report;
 fs.mkdirSync(dir,{recursive:true});fs.mkdirSync(out,{recursive:true});
 try{
 const current=read(dir+'/report.json'),baseline=read('qa-baseline/qa-evidence/report.json'),game=read('qa-report.json');
 browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const compare=await browser.newPage();
 for(const s of current.shots.filter(s=>s.phase==='before')){const k=key(s),f='before-'+k+'.jpg.b64';const a=fs.readFileSync(path.join(dir,f),'utf8').trim(),b=fs.readFileSync(path.join('qa-baseline/qa-evidence',f),'utf8').trim();
 pixels[k]=await compare.evaluate(async({a,b,threshold})=>{async function decode(s){const im=new Image();im.src='data:image/jpeg;base64,'+s;await im.decode();const c=document.createElement('canvas');c.width=im.width;c.height=im.height;const x=c.getContext('2d');x.drawImage(im,0,0);return {w:c.width,h:c.height,d:x.getImageData(0,0,c.width,c.height).data}}const x=await decode(a),y=await decode(b);if(x.w!==y.w||x.h!==y.h)throw Error('baseline image dimensions mismatch');let changed=0,sum=0;for(let i=0;i<x.d.length;i+=4){const d=(Math.abs(x.d[i]-y.d[i])+Math.abs(x.d[i+1]-y.d[i+1])+Math.abs(x.d[i+2]-y.d[i+2]))/3;sum+=d;if(d>threshold)changed++}return {changedRatio:changed/(x.d.length/4),meanDelta:sum/(x.d.length/4)}},{a,b,threshold:t.pixelDelta});}
 await compare.close();
 const url='http://127.0.0.1:'+(process.env.QA_PORT||8002)+'/playtest.html';
 const ctx=await browser.newContext({viewport:{width:393,height:873},hasTouch:true}),other=await browser.newContext({viewport:{width:393,height:873},hasTouch:true});
 const p=await ctx.newPage(),q=await other.newPage(),pageErrors=[];p.on('pageerror',e=>pageErrors.push(String(e)));q.on('pageerror',e=>pageErrors.push(String(e)));
 const check=(name,pass,details)=>stress.push({name,pass:!!pass,details});
 const patrol=[];
 const capture=async(label)=>{await p.waitForTimeout(450);const jpg=await p.screenshot({type:'jpeg',quality:76,timeout:15000});const file='patrol-'+label+'.jpg.b64';fs.writeFileSync(path.join(dir,file),jpg.toString('base64'));fs.writeFileSync(path.join(out,'patrol-'+label+'.jpg'),jpg);patrol.push({label,file,bytes:jpg.length,hud:await p.locator('#fps').textContent()});};
 await p.goto(url);await p.waitForFunction(()=>!!window.RCQA);await p.locator('#rn').fill('QA V4 Synthetic');await p.locator('#rgo').click();await p.locator('#go').click();
 const identity=await p.evaluate(()=>localStorage.getItem('rc_qa_identity_v1'));
 check('Synthetic identity created',!!identity);
 await capture('spawn');
 // The game legitimately initializes starter progress on first load. Verify isolation
 // with distinct synthetic markers in the real QA storage key, not absence of defaults.
 const fresh=await other.storageState();
 const original=await p.evaluate(()=>{const k='rc_qa_progress_v1',raw=localStorage.getItem(k);if(!raw)throw Error('Synthetic progress missing');const v=JSON.parse(raw);v.__qaIsolationProbe='context-A';localStorage.setItem(k,JSON.stringify(v));return raw});
 try{
 await q.goto(url);await q.waitForFunction(()=>!!window.RCQA);
 const second=await q.evaluate(()=>({identity:localStorage.getItem('rc_qa_identity_v1'),progress:JSON.parse(localStorage.getItem('rc_qa_progress_v1')||'null')}));
 const initialPass=fresh.origins.length===0&&second.identity===null&&second.progress!==null&&second.progress.__qaIsolationProbe===undefined;
 await q.evaluate(()=>{const k='rc_qa_progress_v1',v=JSON.parse(localStorage.getItem(k));v.__qaIsolationProbe='context-B';localStorage.setItem(k,JSON.stringify(v))});
 const first=await p.evaluate(()=>JSON.parse(localStorage.getItem('rc_qa_progress_v1')).__qaIsolationProbe);
 check('Separate context cannot see identity or progress',initialPass&&first==='context-A',{freshStorage:fresh.origins.length===0,secondIdentityAbsent:second.identity===null,secondDefaultProgress:!!second.progress,firstMarkerRetained:first==='context-A',secondSawFirstMarker:second.progress?.__qaIsolationProbe!==undefined});
 }finally{await p.evaluate(raw=>localStorage.setItem('rc_qa_progress_v1',raw),original)}
 for(let i=0;i<3;i++){const result=await p.evaluate(()=>[...RCQA.run(),...RCQA.navigationTest(),...RCQA.stabilityTest()]);check('Repeated isolated gameplay batch '+(i+1),result.length>0&&result.every(r=>r.pass),{total:result.length,failed:result.filter(r=>!r.pass)});}
 // Exercise all existing plot teleports in an isolated context; these are player-perspective
 // evidence, not controlled golden camera comparisons or built-house certification.
 for(const id of ['HR-001','HR-002','HR-003','HR-004']){
 const ok=await p.evaluate(id=>RCQA.go(id),id);check('Patrol reaches '+id,ok===true);if(ok)await capture(id.toLowerCase());
 }
 check('Patrol captures complete',patrol.length===5);
 await p.reload();await p.waitForFunction(()=>!!window.RCQA);
 check('Synthetic identity survives reload',await p.evaluate(()=>localStorage.getItem('rc_qa_identity_v1'))===identity);
 check('No page errors in stress run',pageErrors.length===0,pageErrors);
 await ctx.close();await other.close();
 report=evaluate(current,baseline,game,stress,pixels);
 report.schema=5;report.patrol=patrol;report.performanceScope='Software Chromium timing only; Android physical NOT_RUN';
 }catch(e){report={schema:4,commit:process.env.GITHUB_SHA||'local',technicalPass:false,status:'FAIL',errors:[String(e)],stress,androidPhysical:'NOT_RUN',releaseApproved:false}}
 finally{if(browser)await browser.close();for(const d of [dir,out])fs.writeFileSync(path.join(d,'quality.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));if(!report.technicalPass)process.exitCode=1;}
}
if(process.argv.includes('--self-test'))selfTest();else run().catch(e=>{console.error(e);process.exitCode=1});
