// Optional integration test. A disposable Chrome profile, synthetic HTML and no live site requests.
const assert=require('node:assert/strict');
const {chromium}=require('playwright-core'),cp=require('child_process'),fs=require('fs');
(async()=>{
const b=await chromium.launch({channel:'chrome',headless:false,args:['--no-first-run']});
try{
const p=await b.newPage();p.on('pageerror',console.log);
await p.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<title>MAYA-615-Synthetic</title><a href="/watch?v=aa">First</a><a href="/watch?v=bb">Second</a><a href="/watch?v=cc">Third</a><button aria-label="Play (k)" onclick="this.ariaLabel=this.ariaLabel.startsWith(\'Play\')?\'Pause (k)\':\'Play (k)\'">Play</button><button aria-label="Mute (m)" onclick="this.ariaLabel=this.ariaLabel.startsWith(\'Mute\')?\'Unmute (m)\':\'Mute (m)\'">Sound</button><button onclick="document.querySelector(\'form\').hidden=false">Compose</button><form hidden><input role="combobox" aria-label="To"><input aria-label="Subject"><div contenteditable role="textbox" aria-label="Message Body" style="height:100px"></div></form>'}));
await p.goto('https://www.youtube.com/results?search_query=test');
await p.waitForTimeout(900);
async function run(action,target='',body=''){
 const script=fs.readFileSync('tools/browser.ps1','utf8').replace('$windows=[Controls]::Windows(\'chrome\')',"$windows=@(Get-Process chrome | Where-Object {$_.MainWindowTitle -like 'MAYA-615-Synthetic*'}|ForEach-Object {$_.MainWindowHandle})");
 assert.ok(script.includes("MainWindowTitle -like 'MAYA-615-Synthetic*'")&&!script.includes("[Controls]::Windows('chrome')"));
 fs.writeFileSync('tools/.test-browser-615.ps1',script);
 const desktop=fs.readFileSync('tools/desktop.ps1','utf8').replace("'browser.ps1'","'.test-browser-615.ps1'");
 assert.ok(desktop.includes("'.test-browser-615.ps1'"));
 fs.writeFileSync('tools/.test-desktop-615.ps1',desktop);
 const x=await new Promise(resolve=>{
   const proc=cp.execFile('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','RemoteSigned','-File','tools/.test-desktop-615.ps1'],{windowsHide:true,timeout:24000,encoding:'utf8'},(err,stdout,stderr)=>resolve({status:err?.code??(err?1:0),stdout,stderr}));
   proc.stdin.end(Buffer.from(JSON.stringify({action,target,value:action==='mailEdit'?'Edited':'Trial',body})).toString('base64')+'\n');
 });
 assert.equal(x.status,0,x.stderr);if(action==='draft')assert.ok((x.stderr.match(/maya-point /g)||[]).length>=4); console.log(action,x.stdout.trim());
}
await p.bringToFront();await run('videoResult','2');await p.waitForTimeout(500); assert.equal(new URL(p.url()).searchParams.get('v'),'bb');
await p.waitForTimeout(800);await run('player','play');assert.equal(await p.locator('button').first().getAttribute('aria-label'),'Pause (k)');
await run('player','pause');await run('player','pause');assert.equal(await p.locator('button').first().getAttribute('aria-label'),'Play (k)');
await run('player','mute');assert.equal(await p.locator('button').nth(1).getAttribute('aria-label'),'Unmute (m)');
await run('player','unmute');assert.equal(await p.locator('button').nth(1).getAttribute('aria-label'),'Mute (m)');
await p.goto('https://www.youtube.com/results?search_query=test');await run('videoResult','3');assert.equal(new URL(p.url()).searchParams.get('v'),'cc');
await p.goto('https://mail.google.com/mail/u/0/#inbox');await p.waitForTimeout(800);
await run('draft','test@example.com','Body text\nSecond paragraph with enough words to check the long message path and spaces.');await p.waitForTimeout(500);assert.equal(await p.getByLabel('To',{exact:true}).inputValue(),'test@example.com');
assert.equal(await p.getByLabel('Subject').inputValue(),'Trial');
assert.match(await p.getByLabel('Message Body').innerText(),/Body text\nSecond paragraph/);
await run('mailEdit','subject');assert.equal(await p.getByLabel('Subject').inputValue(),'Edited');console.log('Chrome fixture assertions passed');
}finally{await b.close();fs.rmSync('tools/.test-desktop-615.ps1',{force:true});fs.rmSync('tools/.test-browser-615.ps1',{force:true})}
})().catch(e=>{console.error(e);process.exitCode=1})
