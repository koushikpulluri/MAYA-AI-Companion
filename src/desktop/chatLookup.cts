// Executed one step at a time in an isolated world. No access to WhatsApp stores.
export type Step='ready'|'search'|'match'|'open'|'header'|'read';
export function chatStep(step:Step,name:string){
 const clean=(s:string)=>s.normalize('NFKC').replace(/[\u200e\u200f\u202a-\u202e]/g,'').trim().replace(/\s+/g,' ').toLowerCase();
 const visible=(e:Element)=>e.getClientRects().length>0&&getComputedStyle(e).visibility!=='hidden';
 const side=document.querySelector('#side');
 const box=side?.querySelector<HTMLElement>('[contenteditable="true"][role="textbox"],[contenteditable="true"],input[type="search"]');
 const pane=document.querySelector('#pane-side');
 const main=document.querySelector('#main');
 const title=main?.querySelector('header [data-testid="conversation-info-header-chat-title"],header span[title]')||main?.querySelector('header span[dir="auto"]');
 const same=!!title&&visible(title)&&clean(title.getAttribute('title')||title.textContent||'')===clean(name);
 if(step==='ready')return box&&visible(box)&&pane?'ready':'wait';
 if(step==='header')return same?'yes':'wait';
 if(step==='read'){
  if(!main||!same)return 'changed';
  const nodes=Array.from(main.querySelectorAll<HTMLElement>('.message-in,.message-out')).filter(visible);
  const last=nodes.at(-1);
  if(!last)return 'wait';
  if(last.classList.contains('message-out'))return 'outgoing';
  const rect=last.getBoundingClientRect();
  if(rect.top>=innerHeight||rect.bottom<0||main.querySelector('[data-icon="down"],[data-testid="scroll-to-bottom"]'))return 'scrolled';
  const text=Array.from(last.querySelectorAll<HTMLElement>('span.selectable-text,.copyable-text [data-testid="msg-text"]'))
   .filter(e=>visible(e)&&!e.closest('[data-testid*="quoted"],[aria-label="Quoted message"]')&&!e.parentElement?.closest('span.selectable-text'));
  if(text.length!==1)return 'unsupported';
  const line=text[0]!.innerText.trim();
  return line&&line.length<=2000?'text '+line:'unsupported';
 }
 if(!box||!pane||!visible(box))return 'wait';
 const value=()=>clean(box instanceof HTMLInputElement?box.value:box.innerText);
 if(step==='search'){
  box.focus();
  if(box instanceof HTMLInputElement)box.select();
  else {const range=document.createRange();range.selectNodeContents(box);const sel=getSelection();sel?.removeAllRanges();sel?.addRange(range)}
  if(document.activeElement!==box||!document.execCommand('insertText',false,name))return 'failed';
  return 'ok';
 }
 if(value()!==clean(name))return 'changed';
 const rows=new Set<HTMLElement>();
 for(const e of pane.querySelectorAll<HTMLElement>('span[title],span[dir="auto"]')){
  if(!visible(e)||clean(e.title||e.textContent||'')!==clean(name))continue;
  const row=e.closest<HTMLElement>('[role="row"],[role="listitem"],[data-testid="cell-frame-container"]');
  if(!row||(row.querySelector('span[title]')||row.querySelector('span[dir="auto"]'))!==e)continue;
  rows.add(row);
 }
 if(rows.size>1)return 'ambiguous';
 if(!rows.size)return 'wait';
 if(step==='open'){
  const row=[...rows][0]!;
  const target=row.querySelector<HTMLElement>('span[title],span[dir="auto"]')!;
  for(const type of ['mousedown','mouseup','click'])target.dispatchEvent(new MouseEvent(type,{bubbles:true,cancelable:true,view:window,button:0}));
 }
 return 'ok';
}
export async function lookupChat(run:(s:Step)=>Promise<string>,reply:boolean,delay=(n:number)=>new Promise<void>(r=>setTimeout(r,n))){
 async function poll(step:Step,limit:number){
  for(let i=0;i<limit;i++){const value=await run(step);if(value!=='wait')return value;await delay(250)}
  return 'timeout';
 }
 if(await poll('ready',60)!=='ready')throw Error('Open WhatsApp and check that your chats and search bar are visible.');
 if(await run('search')!=='ok')throw Error('Could not enter the contact in WhatsApp search.');
 await delay(650);
 const match=await poll('match',24);
 await delay(400);
 const opened=match==='ok'?await run('open'):match;
 if(opened==='ambiguous')throw Error('Multiple matches. Open the right chat and select the message yourself.');
 if(opened!=='ok'||await poll('header',20)!=='yes')throw Error('Could not verify an exact chat. Check the saved name and try again.');
 if(!reply)return '';
 await delay(600);
 const line=await poll('read',12);
 await delay(350);
 if(line==='outgoing')throw Error('You sent the latest message. No reply drafted.');
 if(line==='scrolled')throw Error('Scroll to the latest message and try again.');
 if(!line.startsWith('text ')||await run('read')!==line)throw Error('Could not verify the latest incoming text. Select it manually.');
 return line.slice(5);
}
