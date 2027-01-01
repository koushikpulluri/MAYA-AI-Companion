let port,controller,backgroundId,videoResults=[];
const badge=text=>chrome.action.setBadgeText({text});
chrome.action.onClicked.addListener(()=>{
 if(port){backgroundId=undefined;videoResults=[];controller?.abort();port.disconnect();port=null;badge('');return}
 const p=port=chrome.runtime.connectNative('com.maya.companion');
 badge('...');
 p.onDisconnect.addListener(()=>{void chrome.runtime.lastError;if(port===p){backgroundId=undefined;videoResults=[];controller?.abort();port=null;badge('OFF')}});
 p.onMessage.addListener(async m=>{
  if(m.ready){badge('ON');return}
  if(m.cancel){if(controller?.id===m.cancel)controller.abort();return}
  const job=controller=new AbortController();job.id=m.id;badge('RUN');
  try{
    const text=await operate(m,job.signal);
    if(!job.signal.aborted&&p===port)p.postMessage({id:m.id,text});
  }catch(e){if(!job.signal.aborted&&p===port)p.postMessage({id:m.id,error:e.message})}
  finally{if(p===port&&controller===job)badge('ON')}
 });
});
const allowed=/^https:\/\/(www\.youtube\.com|www\.google\.com|mail\.google\.com|github\.com)\//;
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function operate({step:s,url,background},signal){
 const a=s.action,t=s.target;
 const active=async()=> (await chrome.tabs.query({active:true,lastFocusedWindow:true}))[0];
 let tab=background&&backgroundId?await chrome.tabs.get(backgroundId).catch(()=>null):await active();
 signal.throwIfAborted();
 if(a==='tab'){
   const item=(await chrome.tabs.query({lastFocusedWindow:true})).find(x=>x.index===+t-1);
   if(!item||!allowed.test(item.url))throw Error('Choose a supported Chrome tab.');
   signal.throwIfAborted();if(background)backgroundId=item.id;else await chrome.tabs.update(item.id,{active:true});
   return 'Tab selected.';
 }
 signal.throwIfAborted();
 if(a==='mailSearch')url=(tab?.url?.match(/^https:\/\/mail\.google\.com\/mail\/u\/\d+\//)?.[0]||'https://mail.google.com/mail/u/0/')+'#search/'+encodeURIComponent(t);
 if(a==='draft')url='https://mail.google.com/mail/u/0/';
 if(url){
   if(!allowed.test(url))throw Error('Unsupported website.');
   const same=tab?.url&&new URL(tab.url).origin===new URL(url).origin;
   if(a==='draft'&&same){await chrome.tabs.update(tab.id,{active:true})}
   else if(same&&['google','youtube','mailSearch'].includes(a)&&(!background||tab.id===backgroundId)){
     tab=await chrome.tabs.update(tab.id,{url});
   }else tab=await chrome.tabs.create({url,active:!background||a==='draft'});
   if(background)backgroundId=tab.id;
   await wait(320);
 }
 if(!tab||background&&!backgroundId)throw Error('Open a supported tab in this mode first.');
 const id=tab.id;
 if(!background&&allowed.test(tab.url||url||'')){
    signal.throwIfAborted();await chrome.windows.update(tab.windowId,{focused:true});
 }
 async function check(){
   signal.throwIfAborted();
   const now=await chrome.tabs.get(id);
   if(!allowed.test(now.url)||(!background&&(!now.active||(await active())?.id!==id)))throw Error('Tab changed or unsupported. Switch back and retry.');
   signal.throwIfAborted();return now;
 }
 for(let n=0;n<28;n++){
   signal.throwIfAborted();const current=await chrome.tabs.get(id);
   if(current.status==='complete'&&current.url)break;
   await wait(240);
 }
 await check();
 if(a==='back'||a==='forward'||a==='refresh'){
   await chrome.tabs[a==='back'?'goBack':a==='forward'?'goForward':'reload'](id);
   return 'Navigation requested.';
 }
 if(a==='closeTab'){await chrome.tabs.remove(id);return 'Closed Chrome tab.'}
 if(url&&a!=='draft'&&a!=='youtube')return 'Loaded '+new URL((await check()).url).hostname;
 if((a.startsWith('mail')||['draft','attach','reviewSend'].includes(a))&&new URL((await check()).url).hostname!=='mail.google.com')throw Error('Open Gmail first.');
 const inspect=async (action,target=t,value=s.value)=>{
   await check();
   const [result]=await chrome.scripting.executeScript({target:{tabId:id},func:page,args:[{action,target,value:value||'',body:s.body||''},background]});
   if(result?.result?.error)throw Error(result.result.error);
   return result?.result;
 };
 // Only retry an observation. A click, field edit or send is never repeated.
 async function find(action){
   for(let i=0;i<=3;i++){
     const v=await inspect(action);
     if(v&&!v.wait)return v;
     if(i<3)await wait(350*(i+1));
   }
   throw Error('No unique matching control after three retries. Check the active page.');
 }
 if(a==='youtube'||a==='videoResult'){
   const host=new URL((await check()).url).hostname;
   if(host!=='www.youtube.com')throw Error('Select the YouTube results tab.');
   if(a==='youtube'||!videoResults.length||videoResults[0].tab!==id||new URL((await check()).url).pathname==='/results'){
     const list=await find('results');videoResults=list.map(x=>({...x,tab:id}));
   }
   if(a==='youtube')return 'YouTube results ready. '+videoResults.length+' regular videos found.';
   const item=videoResults[+t-1];if(!item)throw Error('That result is unavailable.');
   await check();await chrome.tabs.update(id,{url:item.href});await wait(400);
   const current=await check();
   if(new URL(current.url).searchParams.get('v')!==new URL(item.href).searchParams.get('v'))throw Error('Video navigation could not be verified.');
   return 'Opened video '+t+'.';
 }
 if(a==='draft'){
   await find('composeReady');await inspect('compose');await find('editorReady');
   await inspect('populate');await wait(450);
   return await inspect('verifyDraft');
 }
 if(a==='mailReply'){await inspect(a);await find('replyReady');return await inspect('replyWrite')}
 if(a==='mailEdit'||a==='mailFormat'||a==='attach'||a==='reviewSend')await find('editorReady');
 if(a==='player'||a==='seek'||a==='speed')await find('playerReady');
 const result=await inspect(a);
 if(typeof result!=='string')throw Error('No matching control.');
 return result;
}
async function page(s,background){
 const a=s.action,t=s.target,v=s.value,mail=location.hostname==='mail.google.com';
 const visible=e=>e&&e.getClientRects().length&&!e.hidden&&getComputedStyle(e).visibility!=='hidden';
 const all=(selector,node=document)=>Array.from(node.querySelectorAll(selector)).filter(visible);
 const error=error=>({error}),wait={wait:true};
 function mark(el,label='',detail=false){
   if(background)return;
   el.scrollIntoView({block:'nearest'});
   const r=el.getBoundingClientRect(),box=document.createElement('div');
   Object.assign(box.style,{position:'fixed',left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px',border:'3px solid #986aff',borderRadius:'7px',pointerEvents:'none',zIndex:2147483647});
   if(detail){const tag=document.createElement('span');tag.textContent='➜ '+label.slice(0,64);Object.assign(tag.style,{background:'#51328b',color:'white',position:'absolute',top:r.top>44?'-34px':'100%',padding:'6px',whiteSpace:'nowrap'});box.append(tag)}
   document.documentElement.append(box);setTimeout(()=>box.remove(),detail?5000:650);
 }
 if(a==='results'){
   const list=all('ytd-video-renderer a#video-title').filter(el=>el.origin===location.origin&&el.pathname==='/watch'&&el.search.includes('v=')).slice(0,20);
   return list.length?list.map(el=>({href:el.href})):wait;
 }
 if(a==='scroll'){const y=scrollY;scrollBy({top:(t==='up'?-1:1)*innerHeight*.8,behavior:'instant'});return y===scrollY?'Page edge reached.':'Scrolled.'}
 if(a==='guide'||a==='clickLink'){
   const matches=all(a==='guide'?'button,a,[role=button],input':'a').filter(e=>[e.innerText,e.placeholder,e.getAttribute('aria-label')].some(x=>x?.trim().toLowerCase()===t.toLowerCase()));
   if(matches.length!==1)return error('Choose a unique visible label.');
   const el=matches[0];mark(el,t,true);
   if(a==='guide')return 'Highlighted for five seconds.';
   if(mail||el.origin!==location.origin||el.download||el.target==='_blank')return error('Only same-site links in the same tab are supported.');
   el.click();return 'Link requested.';
 }
 if(mail){
   if(a==='mailRead'){
     const bodies=all('.a3s.aiL');if(!bodies.length)return error('Open an email first.');
     return bodies.at(-1).innerText.slice(0,2500);
   }
   if(a==='mailReply'||a==='replyReady'||a==='replyWrite'){
     const editors=all('[contenteditable=true][role=textbox]');
     if(a==='mailReply'){
        const buttons=all('[role=button],button').filter(e=>(e.getAttribute('aria-label')||e.innerText||'').trim()==='Reply');
        if(editors.length||buttons.length!==1||!all('.a3s.aiL').length)return error('Open one message with a unique Reply button.');
        buttons[0].click();return 'Reply requested.';
     }
     if(editors.length!==1)return a==='replyReady'?wait:error('Select one empty reply.');
     const field=editors[0];
     if(field.textContent.trim()||field.querySelector('img,.gmail_quote'))return error('Check the reply manually. Existing content was preserved.');
     if(a==='replyReady')return 'Ready';
     field.focus();field.innerText=v;field.dispatchEvent(new Event('input',{bubbles:true}));mark(field);
     return field.innerText.trim()===v.trim()?'Reply drafted. Review and send manually.':error('Check the reply manually.');
   }
   const subjects=all('input[name=subjectbox]');
   if(a==='composeReady'||a==='compose'){
     if(subjects.length)return error('Another draft is open. Finish it first.');
     const el=all('.T-I.T-I-KE,[role=button][gh=cm]')[0];
     if(!el)return wait;
     if(a==='compose'){mark(el);el.click()}
     return 'Ready';
   }
   if(subjects.length!==1)return a==='editorReady'?wait:error('Select one Gmail draft.');
   const subject=subjects[0],box=subject.closest('[role=dialog]')||subject.closest('form');
   const body=box&&all('[role=textbox][contenteditable=true]',box)[0];
   if(!body)return a==='editorReady'?wait:error('Gmail editor unavailable.');
   if(a==='editorReady')return 'Ready';
   function set(el,text){el.focus();if(el.isContentEditable)el.innerText=text;else el.value=text;el.dispatchEvent(new Event('input',{bubbles:true}));mark(el)}
   if(a==='populate'){
     const to=all('input[role=combobox],input[name=to],textarea[name=to]',box)[0];
     if(!to||subject.value||body.innerText.trim()||to.value)return error('An empty compose window is required. Check signatures and recipients.');
     set(to,t);to.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',keyCode:13,bubbles:true}));to.blur();set(subject,v);set(body,s.body);return 'Populated';
   }
   if(a==='verifyDraft'){
     const recipients=all('[email],[data-hovercard-id]',box).filter(e=>!body.contains(e)).map(e=>e.getAttribute('email')||e.getAttribute('data-hovercard-id')).filter(Boolean);
     if(subject.value!==v||body.innerText.trim()!==s.body.trim()||!recipients.length||!recipients.every(x=>x===t))return error('Draft opened but recipient or text is unverified. Review Gmail manually. Nothing sent.');
     return 'Draft fields matched. Check the account before sending.';
   }
   if(a==='mailEdit'){const el=t==='subject'?subject:body;set(el,v);return (el===subject?el.value:el.innerText.trim())===v.trim()?'Draft updated.':error('Check the edited draft.')}
   if(a==='mailFormat'){
     const sel=getSelection(),r=document.createRange();r.selectNodeContents(body);sel.removeAllRanges();sel.addRange(r);
     const ok=document.execCommand(t);sel.removeAllRanges();return ok?'Draft body formatting applied.':error('Formatting unavailable.');
   }
   if(a==='attach'||a==='reviewSend'){
     const el=all('[role=button],button',box).find(e=>(a==='attach'?/attach files/i:/^send\b/i).test(e.getAttribute('aria-label')||e.innerText||''));
     if(!el)return error('Button unavailable. Check Gmail.');
     mark(el,a==='attach'?'Choose your attachment':'Check the recipient, then click Send',true);
     if(a==='attach')el.click();
     return a==='attach'?'Choose a file in Gmail.':'Send highlighted. You make the final click.';
   }
   return error('This operation is unavailable in Gmail.');
 }
 if(a==='read')return document.body.innerText.slice(0,2500);
 if(a==='fill'){
   const fields=all('input[type=search],textarea[name=q],input[name=q],input[name=search_query]').filter(e=>!e.value&&[e.placeholder,e.getAttribute('aria-label')].includes(t));
   if(fields.length!==1)return error('Choose one empty search field.');
   const el=fields[0];el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));mark(el);return el.value===v?'Field filled.':error('Field unchanged.');
 }
 const video=all('video')[0];
 if(!video||video.readyState<1)return wait;
 if(a==='playerReady')return 'Ready';
 if(a==='seek'){video.currentTime=Math.min(+t,video.duration);return 'Seek requested.'}
 if(a==='speed'){video.playbackRate=+t;return video.playbackRate===+t?'Playback speed updated.':error('Rate unavailable.')}
 if(a==='player'){
   if(t==='play'){try{await video.play()}catch{return error('Press Play once to allow playback.')}}
   else if(t==='pause')video.pause();
   else if(t==='mute'||t==='unmute')video.muted=t==='mute';
   else if(t==='fullscreen'){const el=document.querySelector('.ytp-fullscreen-button');if(!el)return error('Fullscreen unavailable.');el.click();return 'Fullscreen requested.'}
   else return error('Unknown player request.');
   return 'Player is '+(video.paused?'paused':'playing')+(video.muted?', muted.':'.');
 }
 return error('Unsupported page action.');
}
