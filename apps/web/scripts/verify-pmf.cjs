const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createServer}=require('node:http');
const root=path.join(__dirname,'../out');
const server=createServer((req,res)=>{const url=new URL(req.url,'http://localhost');let file=path.join(root,url.pathname==='/'?'index.html':url.pathname);if(!path.extname(file))file+='.html';if(!fs.existsSync(file))return res.writeHead(404).end();res.setHeader('Content-Type',({'.html':'text/html','.js':'application/javascript','.css':'text/css','.txt':'text/plain'})[path.extname(file)]||'application/octet-stream');fs.createReadStream(file).pipe(res);});
(async()=>{await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const b=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',args:['--no-sandbox']});const ctx=await b.newContext({viewport:{width:390,height:844}});const events=[],sdk=[];
try {
 await ctx.route('https://us.i.posthog.com/**',route=>{events.push(route.request().postDataJSON());return route.fulfill({json:{status:1}})});
 await ctx.route('**/ingest/**',route=>{sdk.push(route.request().url());return route.abort()});
 await ctx.route('https://score.virtue.aws.shdkej.com/score',route=>route.fulfill({json:{source:'ai',model:'test',score:1,comment:'테스트 응답',tags:[]}}));
 await ctx.addInitScript(()=>localStorage.setItem('virtue.firstVisitConsent.v1','yes'));
 const base=process.env.LIVE_BASE||'http://127.0.0.1:'+server.address().port;
 const page=await ctx.newPage();await page.goto(base+'/?qa=1&ref=share');
 const notice=page.getByRole('region',{name:'이용 분석 설정'});await notice.waitFor();
 assert.equal(events.length,0,'old consent never enables PMF');assert.equal(sdk.length,0,'SDK cannot bypass consent');
 assert.match(await notice.innerText(),/30일/);
 if(process.env.EVIDENCE_DIR)await page.screenshot({path:process.env.EVIDENCE_DIR+'/virtue-consent.png',fullPage:true});
 await page.getByRole('button',{name:'분석 허용',exact:true}).click();
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem('virtue.firstVisit.v1.qa')||'null')?.entered);
 await page.goto(base+'/add');await page.locator('textarea').fill('비공개 테스트 메모');
 await page.getByRole('button',{name:'메모로 AI 채점',exact:true}).click();await page.getByRole('button',{name:'저장',exact:true}).click();
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem('virtue.firstVisit.v1.qa')||'null')==='seen');
 const core=events.filter(e=>e.event==='pmf_core_completed');assert.equal(core.length,1);
 assert.equal(core[0].distinct_id,events.find(e=>e.event==='first_session_started').distinct_id);
 assert.equal(core[0].properties.traffic_kind,'synthetic');assert.doesNotMatch(JSON.stringify(events),/비공개|테스트 메모|memo|score|tags/);
 // Move only the local clock; capture is intercepted and never forwarded.
 await page.clock.setFixedTime(Date.now()+2*86400000);
 await page.evaluate(()=>window.virtueFirstVisit.complete());
 assert.equal(events.filter(e=>e.event==='pmf_core_completed').length,2);
 assert.equal(events.at(-1).distinct_id,core[0].distinct_id);
 await page.goto(base+'/me');await page.getByRole('button',{name:'이용 분석 설정',exact:true}).click();
 await page.getByRole('button',{name:'허용하지 않기',exact:true}).click();
 const before=events.length;await page.evaluate(()=>window.virtueFirstVisit.complete());assert.equal(events.length,before);
 assert.equal(await page.evaluate(()=>localStorage.getItem('virtue.pmf.v1.qa')),null);
 assert.equal(sdk.length,0);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 console.log('PASS '+(process.env.LIVE_BASE?'LIVE':'LOCAL')+' renewed consent, actual deed save, linked return, no PII/SDK bypass, withdrawal, mobile overflow');
}finally{await ctx.close();await b.close();await new Promise(resolve=>server.close(resolve))}
})().catch(e=>{console.error(e.stack);process.exit(1)});
