'use strict';
const assert=require('node:assert/strict');
const {createServer}=require('node:http');
const {readFile,mkdir,writeFile}=require('node:fs/promises');
const path=require('node:path');
const {chromium}=require('playwright');
const dist=path.resolve(__dirname,'../dist'),evidenceDir=path.resolve(__dirname,'../test-results/selection');
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.svg':'image/svg+xml','.pdf':'application/pdf'};
const results=[],external=[],pageErrors=[],requests=[];let browser,origin;
const server=createServer(async(request,response)=>{
 requests.push(request.url);
 try{
  if(!['GET','HEAD'].includes(request.method)){response.writeHead(405);response.end();return;}
  const pathname=decodeURIComponent(new URL(request.url,'http://localhost').pathname);
  const file=path.resolve(dist,'.'+(pathname==='/'?'/index.html':pathname));
  if(!file.startsWith(dist+path.sep)){response.writeHead(403);response.end();return;}
  const body=await readFile(file);
  response.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});
  response.end(request.method==='HEAD'?undefined:body);
 }catch{response.writeHead(404);response.end('Not found');}
});
async function check(name,work){await work();results.push({name,passed:true});console.log('PASS '+name);}
async function context(options={},init){
 const ctx=await browser.newContext({acceptDownloads:true,...options});
 if(init)await ctx.addInitScript(init);
 await ctx.route('**/*',route=>{if(new URL(route.request().url()).origin===origin)return route.continue();external.push(route.request().url());return route.abort('blockedbyclient');});
 const page=await ctx.newPage();page.on('pageerror',error=>pageErrors.push(error.message));
 await page.goto(origin,{waitUntil:'networkidle'});
 await page.waitForFunction(()=>/^99 questions/.test(document.querySelector('#result-count').textContent));
 return {ctx,page};
}
async function count(page,expected){
 await page.waitForFunction(n=>document.querySelector('#saved-count').textContent===String(n),expected);
 assert.equal(await page.locator('#saved-count').textContent(),String(expected));
}
async function choose(page,id,keyboard=false){
 await page.locator('#search').fill(String(id));
 const save=page.locator('[data-save="'+id+'"]').first();
 if(keyboard){await save.focus();await page.keyboard.press('Enter');}else await save.tap();
 assert.equal(await page.locator('[data-save="'+id+'"]').first().getAttribute('aria-pressed'),'true');
}
async function downloadSelection(page){
 const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#export-selection').click()]);
 assert.equal(download.suggestedFilename(),'book-of-questions-selection.json');
 const stream=await download.createReadStream();assert.ok(stream);
 const chunks=[];for await(const chunk of stream)chunks.push(chunk);
 return Buffer.concat(chunks).toString('utf8');
}
async function importSelection(page,text,keyboard=false){
 const file={name:'selection.json',mimeType:'application/json',buffer:Buffer.from(text)};
 if(keyboard){
  await page.locator('#export-selection').focus();await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'import-selection');
  const [chooser]=await Promise.all([page.waitForEvent('filechooser'),page.keyboard.press('Enter')]);
  await chooser.setFiles(file);
 }else await page.locator('#selection-file').setInputFiles(file);
 await page.waitForFunction(()=>document.querySelector('#selection-file').value==='');
}
async function assertVisibleControls(page){
 assert.equal(await page.locator('#selection-status').getAttribute('role'),'status');
 assert.equal(await page.locator('#selection-status').getAttribute('aria-live'),'polite');
 for(const id of ['export-selection','import-selection']){
  await page.locator('#'+id).scrollIntoViewIfNeeded();const box=await page.locator('#'+id).boundingBox();
  assert.ok(box&&box.height>=44&&box.width>=44,id+' must be a usable touch target.');
 }
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'No horizontal scrolling');
}
async function main(){
 await mkdir(evidenceDir,{recursive:true});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 origin='http://127.0.0.1:'+server.address().port;browser=await chromium.launch({headless:true});
 const desktop=await context({viewport:{width:1440,height:1000}});let backup;
 await check('Desktop first use, keyboard save, and dialog focus recovery',async()=>{
  await count(desktop.page,0);await choose(desktop.page,82,true);await count(desktop.page,1);
  const open=desktop.page.locator('[data-question="82"]').last();await open.focus();await desktop.page.keyboard.press('Enter');
  await desktop.page.waitForFunction(()=>document.querySelector('#reader').open);await desktop.page.keyboard.press('Escape');
  assert.equal(await desktop.page.locator('#reader').evaluate(node=>node.open),false);
  assert.equal(await desktop.page.evaluate(()=>document.activeElement.dataset.question),'82');
  await desktop.page.locator('#search').fill('2');await desktop.page.locator('[data-save="2"]').click();await count(desktop.page,2);
 });
 await check('Downloaded backup contains only versioned question IDs',async()=>{
  backup=await downloadSelection(desktop.page);const parsed=JSON.parse(backup);
  assert.deepEqual(Object.keys(parsed).sort(),['format','questionIds','version']);
  assert.equal(parsed.format,'book-of-questions-selection');assert.equal(parsed.version,1);assert.deepEqual(parsed.questionIds,[2,82]);
  const authored=await desktop.page.locator('[data-question="2"] .question-text').textContent();assert.ok(authored.length>10);assert.ok(!backup.includes(authored));
 });
 await check('Reload, selection printing, and accessible controls',async()=>{
  await desktop.page.reload({waitUntil:'networkidle'});await count(desktop.page,2);await assertVisibleControls(desktop.page);
  await desktop.page.locator('#saved-filter').click();assert.equal(await desktop.page.locator('#question-list > li').count(),2);
  await desktop.page.evaluate(()=>{window.print=()=>{window.printRequested=true;};});
  await desktop.page.locator('#print-selection').click();
  assert.equal(await desktop.page.locator('#print-content article').count(),2);
  assert(await desktop.page.evaluate(()=>window.printRequested));
  await desktop.page.screenshot({path:path.join(evidenceDir,'desktop.png'),fullPage:true});
 });
 await check('Malformed, unsupported, and oversize imports preserve choices',async()=>{
  const before=await desktop.page.evaluate(()=>localStorage.getItem('boq-selection'));
  const envelope=ids=>JSON.stringify({format:'book-of-questions-selection',version:1,questionIds:ids});
  const invalid=['{','null','[82]','{}',JSON.stringify({format:'other',version:1,questionIds:[2]}),JSON.stringify({format:'book-of-questions-selection',version:2,questionIds:[2]}),envelope([2,100]),envelope([2,'82']),envelope([2,1.5]),envelope([null]),JSON.stringify({format:'book-of-questions-selection',version:1,questionIds:[2],padding:'é'.repeat(9000)})];
  const requestCount=requests.length;
  for(const text of invalid){
   await importSelection(desktop.page,text);await count(desktop.page,2);
   assert.match(await desktop.page.locator('#selection-status').textContent(),/Import didn.t change your selection/);
   assert.equal(await desktop.page.evaluate(()=>localStorage.getItem('boq-selection')),before);
  }
  assert.equal(requests.length,requestCount,'Imports must not send choices to a server');
 });
 await check('Fresh keyboard import and repeat-file recovery',async()=>{
  const fresh=await context({viewport:{width:1280,height:900}});
  try{
   await count(fresh.page,0);await importSelection(fresh.page,backup,true);await count(fresh.page,2);
   await importSelection(fresh.page,backup,true);await count(fresh.page,2);
   assert.match(await fresh.page.locator('#selection-status').textContent(),/0 new questions added/);
  }finally{await fresh.ctx.close();}
 });
 await check('Mobile touch use and additive or empty import',async()=>{
  const mobile=await context({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  try{
   await importSelection(mobile.page,backup);await count(mobile.page,2);await choose(mobile.page,99);await count(mobile.page,3);
   await importSelection(mobile.page,backup);await count(mobile.page,3);
   await importSelection(mobile.page,JSON.stringify({format:'book-of-questions-selection',version:1,questionIds:[]}));await count(mobile.page,3);
   await mobile.page.locator('#reset').tap();await mobile.page.locator('#saved-filter').tap();
   assert.equal(await mobile.page.locator('#question-list > li').count(),3);await assertVisibleControls(mobile.page);
   await mobile.page.screenshot({path:path.join(evidenceDir,'mobile.png'),fullPage:true});
  }finally{await mobile.ctx.close();}
 });
 await check('Blocked storage warns, retains this visit, and permits backup',async()=>{
  const blocked=await context({viewport:{width:1280,height:900}},()=>{Object.defineProperty(window,'localStorage',{configurable:true,get(){throw new DOMException('Storage disabled by acceptance test','SecurityError');}});});
  try{
   await choose(blocked.page,82,true);await count(blocked.page,1);
   assert.match(await blocked.page.locator('#selection-status').textContent(),/couldn.t save this selection/);
   assert.deepEqual(JSON.parse(await downloadSelection(blocked.page)).questionIds,[82]);
   await importSelection(blocked.page,backup);await count(blocked.page,2);
   assert.match(await blocked.page.locator('#selection-status').textContent(),/couldn.t save this selection/);
   await blocked.page.reload({waitUntil:'networkidle'});await count(blocked.page,0);
   await blocked.page.screenshot({path:path.join(evidenceDir,'storage-blocked.png'),fullPage:true});
  }finally{await blocked.ctx.close();}
 });
 await check('Corrupt browser storage fails visibly without breaking browsing',async()=>{
  const corrupt=await context({},()=>localStorage.setItem('boq-selection','[82,100]'));
  try{
   await count(corrupt.page,0);assert.match(await corrupt.page.locator('#selection-status').textContent(),/invalid|couldn.t be restored/);
   await choose(corrupt.page,2,true);await count(corrupt.page,1);
  }finally{await corrupt.ctx.close();}
 });
 await desktop.ctx.close();
 await check('No external requests or uncaught browser errors',async()=>{assert.deepEqual(external,[]);assert.deepEqual(pageErrors,[]);});
}
main().catch(error=>{results.push({name:'Acceptance run',passed:false,error:error.stack});console.error(error);process.exitCode=1;}).finally(async()=>{
 if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));
 await mkdir(evidenceDir,{recursive:true});await writeFile(path.join(evidenceDir,'results.json'),JSON.stringify({results,external,pageErrors},null,2)+'\n');
});
