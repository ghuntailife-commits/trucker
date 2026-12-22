const {chromium}=require('playwright'),fs=require('fs'),assert=require('node:assert/strict');
(async()=>{
 process.chdir(__dirname);
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined,args:['--no-sandbox']});
 try{
 const ctx=await browser.newContext(), p=await ctx.newPage(), inbox=await ctx.newPage(),dispatch=await ctx.newPage();
 const host='https://mobile.impact.ailife.com';
 let fixture=fs.readFileSync('test.mjs','utf8').split('`')[1].replace('${plan}','WLEX4FN');
 const tabs=new Map([[1,inbox],[2,dispatch]]);
 const calls=[];
 let scenario='normal',mark=0;
 await ctx.route('**/*',async r=>{
   const {pathname,search}=new URL(r.request().url());
   if(pathname==='/Account/Login')return r.fulfill({contentType:'text/html',body:'Sign in'});
   if(pathname==='/Lead/Inbox'&&scenario==='expireAfterOne'&&calls.length>mark)return r.fulfill({status:302,headers:{location:host+'/Account/Login'}});
   if(pathname==='/Lead/Inbox')return r.fulfill({contentType:'text/html',body:`
     <select id="ddlUserId"><option>Me</option><option>Other</option></select>
     <select id="ddlBankTypeId"><option>All</option></select>
     <select id="ddlCallStatus"><option>All</option></select>
     <select id="ddlLanguages"><option>All Languages</option></select>
     <p id="range"></p><table></table>
     <li class="paginate_button"><a onclick="show(0)">1</a></li>
     <li class="paginate_button next"><a onclick="show(1)">Next</a></li>
     <script>function show(n){document.querySelector('table').innerHTML='<tr><th>Name</th><th>City</th><th>Zip</th><th>Type</th><th></th></tr>'+['POS','List Lead','POS','Vendor'].slice(2*n,2*n+2).map((type,i)=>'<tr><td><a href="/Lead/InboxDetail?item='+(n*2+i)+'">Example '+(n*2+i)+'</a></td><td></td><td></td><td>'+type+'</td><td></td></tr>').join('');document.getElementById('range').textContent='Showing '+(2*n+1)+' to '+(2*n+2)+' of 4 entries'}show(0)</script>`});
   if(pathname==='/Lead/InboxDetail'){
     calls.push(r.request().url());
     if(scenario==='redirect'||r.request().headers().referer!==host+'/Lead/Inbox')return r.fulfill({status:302,headers:{location:host+'/Lead/Inbox'}});
     const text=fixture.replace('${id}',search.endsWith('0')?'1234567':'1234568');
     let body=text.replace(/Plan Coverage.*\n([^\n]+)/,
       '</pre><table><tr><th>Plan Coverage AnnPrem Cease Age</th></tr><tr><td>$1</td></tr></table><pre>');
     if(scenario==='broken'&&search.endsWith('0'))body=body.replace('</table>','<tr><td>AD&D 500.00 1.00 01/50</td></tr></table>');
     if(scenario==='rider'&&search.endsWith('0'))body=body.replace('</table>','<tr><td>AD&D 500.00 1.00 01/50 40</td></tr></table>');
     if(scenario==='pending')body+='\nPolicy Pending data\n'+body.slice(body.indexOf('Insured'),body.indexOf('Comments:')).replace('Stage Active','StatusCode Submitted');
     return r.fulfill({contentType:'text/html',body:'<pre>'+body+'\nThis household has additional policies routing to a different office.</pre>'});
   }
   if(pathname==='/dialog')return r.fulfill({contentType:'text/html',body:'<div role="dialog" aria-label="Import POS policies"><textarea aria-label="Policy text">existing notes</textarea><button onclick="document.title=1">Save</button></div>'});
   if(['/review.html','/review.js'].includes(pathname))return r.fulfill({path:'dist'+pathname});
   return r.abort();
 });
 await inbox.goto(host+'/Lead/Inbox');await dispatch.goto('https://www.dispatchdialer.com/dialog');
 await p.exposeFunction('api',async(op,id,key,args)=>{
   if(op==='execute'){let target=tabs.get(id);return [{documentId:'d'+id,result:await target.evaluate('('+key+')(...'+JSON.stringify(args)+')')}]}
   if(op==='open'){assert.equal(id,host+'/Lead/Inbox');let t=await ctx.newPage();tabs.set(3,t);await t.goto(id);return {id:3}}
   if(op==='get'){await tabs.get(id).waitForLoadState();return {status:'complete',url:tabs.get(id).url()}}
   if(op==='close'){await tabs.get(id).close();tabs.delete(id)}
 });
 await p.addInitScript(()=>{window.chrome={...window.chrome,scripting:{executeScript:({target,func,args})=>window.api('execute',target.tabId,func.toString(),args)},tabs:{create:({url})=>window.api('open',url),get:id=>window.api('get',id),remove:id=>window.api('close',id),query:async()=>[{id:2,windowId:1}],update:async()=>({windowId:1})},windows:{update:async()=>{}},permissions:{request:async()=>true,remove:async()=>true}}});
 p.on('pageerror',e=>console.log(e.message));
 await p.goto('https://example.invalid/review.html#1');p.setDefaultTimeout(12000);
 const click=id=>p.click('#'+id), status=()=>p.innerText('#status');
 await inbox.selectOption('#ddlUserId','Other');await click('scan');await p.waitForSelector('#scan:enabled');assert.match(await status(),/Select Me/);
 await inbox.selectOption('#ddlUserId','Me');
 await click('sample');await p.waitForSelector('#review:not([hidden])');
 assert.match(await status(),/Test only.*Entries checked · 1.*Unique policies · 1.*Plan rows including repeats · 1/);
 assert.equal(await p.isVisible('#routing'),true);assert.equal(calls.length,1);assert.equal(await p.isVisible('#testnote'),true);
 assert.equal(await p.isEnabled('#send'),false);
 assert.equal(await dispatch.inputValue('textarea'),'existing notes');
 // the test fills an empty preview, says to cancel, and still never presses anything in Dispatch
 await dispatch.fill('textarea','');await click('confirm');await click('send');
 await p.waitForFunction(()=>/press Cancel\. This was a test/.test(document.querySelector('#status').textContent));
 assert.match(await dispatch.inputValue('textarea'),/1234567/);assert.equal(await dispatch.title(),'');
 await dispatch.fill('textarea','existing notes');await click('stop');
 scenario='redirect';
 await click('sample');await p.waitForSelector('#sample:enabled');
 assert.match(await status(),/All entries held/);assert.match(await p.innerText('#held'),/1\. Example 0 \(Impact would not open it\)/);
 scenario='pending';
 await click('sample');await p.waitForSelector('#review:not([hidden])');
 assert.match(await status(),/Unique policies · 1.*repeats · 2/);
 assert.match(await p.innerText('#routing'),/Pending copies ignored/);await click('stop');
 assert.equal(await p.innerText('#held'),'');
 scenario='normal';
 await click('scan');await click('capture');await click('stop');await p.waitForTimeout(650);assert.match(await status(),/discarded/);
 await click('scan');await click('capture');
 await p.waitForFunction(()=>!document.querySelector('#review').hidden||!document.querySelector('#scan').disabled);
 console.log(await status());assert.equal(await p.innerText('#unique'),'2');
 assert.ok(calls.every(url=>/[02]$/.test(url)));assert.equal(await p.innerText('#pos'),'2');
 await click('confirm');await click('send');await p.waitForSelector('#issues:not(:empty)');assert.match(await p.innerText('#issues'),/already has text/);
 assert.equal(await dispatch.inputValue('textarea'),'existing notes');await dispatch.fill('textarea','');
 await click('confirm');await click('send');await p.waitForFunction(()=>/Text transferred/.test(document.querySelector('#status').textContent));
 assert.match(await dispatch.inputValue('textarea'),/1234567[\s\S]+1234568/);await click('stop');assert.equal(await dispatch.title(),'');
 scenario='rider';
 await dispatch.fill('textarea','');
 await p.click('summary');
 await p.fill('#retryList','1. Example 0 (Plan row mismatch)');
 mark=calls.length;
 await click('retry');await p.waitForSelector('#capture:not([hidden])');
 assert.match(await status(),/Matched 1 held entries out of 2/);
 await click('capture');await p.waitForSelector('#review:not([hidden])');
 assert.equal(calls.length-mark,1);assert.match(calls.at(-1),/item=0$/);
 assert.equal(await p.innerText('#held'),'');
 await click('confirm');await click('send');await p.waitForSelector('#issues:not(:empty)');
 assert.match(await p.innerText('#issues'),/AD&D update/);assert.equal(await dispatch.inputValue('textarea'),'');
 await dispatch.locator('textarea').evaluate(el=>el.dataset.impactParser='add-v1');
 await click('confirm');await click('send');await p.waitForFunction(()=>/Text transferred/.test(document.querySelector('#status').textContent));
 assert.match(await dispatch.inputValue('textarea'),/AD&D 500.00/);assert.equal(await dispatch.title(),'');
 await click('stop');
 scenario='broken';
 await dispatch.fill('textarea','');
 await click('scan');await click('capture');
 await p.waitForSelector('#review:not([hidden])');assert.match(await p.innerText('#held'),/1\. Example 0 \(Plan row mismatch\)/);
 await click('confirm');await click('send');await p.waitForFunction(()=>/Text transferred/.test(document.querySelector('#status').textContent));
 const filtered=await dispatch.inputValue('textarea');
 assert.doesNotMatch(filtered,/1234567/);assert.match(filtered,/1234568/);
 assert.equal(await dispatch.title(),'');
 await click('stop');
 // sign-in lost after the first entry: what was read is kept, and Resume reads only the rest
 scenario='normal';await dispatch.fill('textarea','');
 await click('scan');await p.waitForSelector('#capture:not([hidden])');
 const before=calls.length;scenario='expireAfterOne';mark=calls.length;await click('capture');
 await p.waitForSelector('#resume:not([hidden])');
 assert.match(await status(),/Paused after 1 of 2.*Sign in to Impact again/);assert.equal(await p.isVisible('#review'),false);
 await inbox.goto(host+'/Account/Login');await click('resume');
 await p.waitForFunction(()=>/Paused after 1 of 2/.test(document.querySelector('#status').textContent)&&!document.querySelector('#resume').hidden);
 scenario='normal';await inbox.goto(host+'/Lead/Inbox');await click('resume');
 await p.waitForSelector('#review:not([hidden])');
 assert.equal(await p.innerText('#unique'),'2');assert.equal(calls.length-before,2);
 await click('stop');
 // the inbox is not the same one any more: start again, never mix two batches
 await click('scan');await p.waitForSelector('#capture:not([hidden])');scenario='expireAfterOne';mark=calls.length;await click('capture');
 await p.waitForSelector('#resume:not([hidden])');scenario='normal';
 await inbox.evaluate(()=>{const r=document.getElementById('range');r.textContent=r.textContent.replace('of 4','of 5')});
 await click('resume');await p.waitForSelector('#scan:enabled');assert.match(await status(),/inbox changed since this batch started/);
 assert.equal(await p.isVisible('#resume'),false);
 // a box behind another Dispatch window (inert or aria-hidden) is never filled
 const {preview}=await import('./page.mjs');
 for(const wrap of ['inert','aria-hidden="true"']){
   await dispatch.evaluate(w=>{document.body.innerHTML=`<div ${w}><div role="dialog" aria-label="Import POS policies"><textarea aria-label="Policy text"></textarea></div></div>`},wrap);
   assert.equal(await dispatch.evaluate(preview,'POLICY'),'locked');assert.equal(await dispatch.inputValue('textarea'),'');
 }
 await dispatch.evaluate(()=>{document.body.innerHTML='<div role="dialog" aria-label="Import POS policies"><textarea aria-label="Policy text"></textarea></div>'});
 assert.equal(await dispatch.evaluate(preview,'POLICY'),'filled');
 console.log('Passed inbox guard, cancellation, mixed paging, preview and no-save, inert and hidden box checks.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
