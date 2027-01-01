const { app, BrowserWindow } = require('electron');
const assert = require('node:assert/strict');
const { setTimeout: wait } = require('node:timers/promises');
const { writeFileSync } = require('node:fs');
const { join } = require('node:path');
const dir = process.env.MAYA_TEST_DIR;
if (!dir) throw new Error('Use npm run test:window');
const limit = setTimeout(() => app.exit(2), 30000);
async function until(check, label) {
  for(let n=0; n<60; n++) {
    if(await check()) return;
    await wait(70);
  }
  throw new Error(label);
}
app.once('browser-window-created', (_,win) => {
  win.once('show', () => run(win).catch(e => {console.error(e); app.exit(1)}));
});
require('../dist/desktop/main.cjs');

async function run(win) {
  require('./check-storage.cjs')();
  const js = code => win.webContents.executeJavaScript(code);
  assert.equal(await js('document.title'), 'MAYA');
  assert.equal(await js('typeof require + typeof process'), 'undefinedundefined');
  assert.equal(await js('Object.keys(window.maya).join()'),require('./expected-bridge.cjs').join());
  assert.equal(await js('typeof window.maya.study'),'function');
  assert.equal(await js('window.maya.study({op:"recent"}).then(r=>r.sources.length)'),0);
  assert.equal(await js('window.open("about:blank") === null'), true);
  const click = async selector => js('document.querySelector('+JSON.stringify(selector)+').click()');
  await until(()=>js('document.querySelector(".clip")?.dataset.ready==="true" || document.querySelector(".portrait img")?.naturalWidth > 0'),'portrait');
  await until(()=>win.getChildWindows().some(c=>c.isVisible()),'separate setup window');
  const popup=win.getChildWindows()[0];
  const setupJS=code=>popup.webContents.executeJavaScript(code);
  await until(()=>setupJS('!!document.querySelector("#setup-next")'),'first launch choices');
  await setupJS('document.querySelector("#setup-next").click()');
  await until(()=>setupJS('!!document.querySelector("#offline")'),'offline choice');
  const refreshed=new Promise(resolve=>win.webContents.once('did-finish-load',resolve));
  await setupJS('document.querySelector("#offline").click()');
  await refreshed;
  await until(()=>popup.isDestroyed() && win.isEnabled(),'setup closes after offline choice');
  await until(()=>js('document.querySelector("#drawer") && !document.querySelector("#drawer").open && !document.querySelector("main").inert'),'desktop interactive');
  await until(()=>js('!!document.querySelector(".mayaTour[open]")'),'first launch tour');
  await click('.tourActions button:first-child');
  await until(()=>js('!document.querySelector(".mayaTour")'),'skip tour');
  await click('[aria-label="Zoom in"]');
  await until(()=>js('document.querySelector(".tools output").textContent==="110%"'),'zoom');
  await click('[aria-label="Reset view"]');
  await click('.themes [data-theme="light"]');
  await until(()=>js('matchMedia("(prefers-color-scheme: light)").matches'),'light');
  await click('.themes [data-theme="dark"]');
  await until(()=>js('matchMedia("(prefers-color-scheme: dark)").matches'),'dark');
  await click('.themes [data-theme="system"]');
  await until(()=>js('!document.querySelector("main").inert && !document.querySelector("#drawer").open'),'draft accessible');
  assert.equal(typeof WebSocket,'function');
  assert.equal(await js(`(async()=>{
    const ctx=new OfflineAudioContext(1,640,16000);
    await ctx.audioWorklet.addModule('./voice-frame.js');
    const worklet=new AudioWorkletNode(ctx,'maya-frame',{numberOfOutputs:0});
    worklet.port.close();
    return ctx.sampleRate;
  })()`),16000);
  await click('#talk');
  await until(()=>js('document.querySelector(".status output").textContent.includes("Select a voice profile")'),'offline Live guard');
  assert.equal(await js('document.querySelector("dialog").open'),false);
  assert.equal(await js('document.querySelector("#talk").getAttribute("aria-pressed")'),'false');
  await js('document.querySelector(".composer input").focus()');
  await until(()=>js('document.activeElement === document.querySelector(".composer input")'),'right-side draft');
  for (const name of ['Memories','Share Screen','Settings']) {
    const selector='[aria-label="'+name+'"]';
    assert.ok(await js('(()=>{const b=document.querySelector('+JSON.stringify(selector)+');const r=b.getBoundingClientRect();return b.contains(document.elementFromPoint(r.x+10,r.y+10))})()'));
    await click(selector);
    await until(()=>js('document.querySelector("#panel-title").textContent') .then(title=>title===name),name);
  }
  await until(()=>js('document.querySelector("dialog").open'),'settings');
  await click('.tabs button:nth-child(2)');
  await until(()=>js('document.querySelectorAll(".avatarChoice [role=group] button").length===2'),'Avatar choices');
  await click('.avatarChoice [role=group] button:last-child');
  await until(()=>js('document.querySelector(".clip")?.dataset.avatar==="2" && document.querySelector(".clip").dataset.ready==="true"'),'second avatar');
  await click('.avatarChoice [role=group] button:first-child');
  await until(()=>js('document.querySelector(".clip")?.dataset.avatar==="1"'),'original avatar');
  await click('.tabs button:last-child');
  await until(()=>js('!!document.querySelector("#check")'),'about');
  await click('#check');
  await until(()=>js('document.querySelector("#check + output")?.textContent.includes("Check passed")'),'IPC check');
  await click('[aria-label="Close panel"]');
  await until(()=>js('!document.querySelector("dialog").open'),'close');
  // Exercise compact layout before the asynchronous native maximize/restore animation.
  win.setSize(540,430);
  await until(()=>js('innerWidth <= 720'), 'compact viewport');
  await click('[aria-label="Settings"]');
  await until(()=>js('document.querySelector("dialog > select")?.offsetWidth > 0'),'compact selector');
  await js('const s=document.querySelector("dialog > select");s.value="Voice";s.dispatchEvent(new Event("change",{bubbles:true}))');
  await until(()=>js('!!document.querySelector("#mic-toggle")'),'microphone test available');
  await until(()=>js('document.querySelector("#voice-name")?.options.length===7'),'voice choices');
  assert.equal(await js('document.querySelector("#preview-voice").disabled'),true);
  await until(()=>js('document.querySelector("#continuous")?.checked && document.querySelector("#standby")?.checked'),'Talk defaults');
  await until(()=>js('document.querySelector("#wake-phrase")?.value==="Hey Maya"'),'wake phrase editor');
  assert.equal(await js('document.querySelector("#speaker-toggle").textContent'),'Test speaker');
  assert.equal(await js('document.querySelector("#speaker-device").value'),'');
  assert.equal(await js('document.querySelector("#mic-toggle").textContent'),'Start mic test');
  assert.ok(await js('document.querySelector(".scroll").scrollWidth <= document.querySelector(".scroll").clientWidth'));
  await click('[aria-label="Close panel"]');
  assert.equal(await js('document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight'),true);
  win.maximize();
  await until(()=>win.isMaximized(),'maximize');
  win.unmaximize();
  await until(()=>!win.isMaximized(),'restore size');
  // No microphone or Gemini needed to check the minimized session indicator.
  assert.equal(await js('window.maya.background("local")'),true);
  win.minimize();
  await until(()=>win.isMinimized(),'minimize');
  assert.equal(await js('new Promise(resolve=>setTimeout(()=>resolve(true),100))'),true);
  require('../dist/desktop/window.cjs').bringForward();
  await until(()=>!win.isMinimized() && win.isVisible(),'bring forward');
  win.maximize();
  await until(()=>win.isMaximized(),'maximize after standby restore');
  assert.equal(await js('window.maya.background("off")'),true);
  assert.equal(BrowserWindow.getAllWindows().length,1);
  win.once('closed', () => {
    clearTimeout(limit);
    writeFileSync(join(dir,'result.txt'),'passed');
  });
  win.close();
}
