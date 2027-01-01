import {join} from 'node:path';
import {BrowserWindow,session} from 'electron';
import {check,domains,type Step} from './actions.cjs';

export function address(s:Step){
  const q=encodeURIComponent(s.target);
  if(s.action==='draft')return 'https://mail.google.com/mail/u/0/?view=cm&fs=1&to='+q+'&su='+encodeURIComponent(s.value!)+'&body='+encodeURIComponent(s.body!);
  if(s.action==='google')return 'https://www.google.com/search?q='+q;
  if(s.action==='youtube')return 'https://www.youtube.com/results?search_query='+q;
  const host=domains[s.target.toLowerCase()];check(typeof host==='string');return 'https://'+host+'/';
}
// Serialized into an isolated world. Data is passed as JSON only.
function page(task:Step){
  const links=Array.from(document.links).filter(a=>a instanceof HTMLAnchorElement&&a.offsetWidth>0) as HTMLAnchorElement[];
  if(task.action==='read')return document.body.innerText.slice(0,3500)+'\n'+links.slice(0,6).map(a=>a.href).join('\n');
  if(task.action==='scroll'){const old=window.scrollY;window.scrollBy({top:innerHeight*.75*(task.target==='down'?1:-1),behavior:'instant'});return window.scrollY!==old?'Scrolled.':'No page movement.'}
  if(task.action==='clickLink'||task.action==='download'){
    const found=links.filter(a=>a.innerText.trim()===task.target);
    return found.length===1?found[0]!.href:'';
  }
  if(task.action==='draft'){
    const subject=document.querySelector<HTMLInputElement>('input[name=subjectbox]');
    const box=subject?.closest('[role=dialog]')||subject?.closest('form');
    const content=box?.querySelector<HTMLElement>('[contenteditable=true][role=textbox]');
    const recipients=Array.from(box?.querySelectorAll<HTMLInputElement>('[email],[data-hovercard-id],input[name=to]')||[])
      .filter(el=>!content?.contains(el)).map(el=>el.getAttribute('email')||el.getAttribute('data-hovercard-id')||el.value).filter(Boolean);
    return subject?.value===task.value&&content?.innerText.trim()===task.body?.trim()&&
      recipients.length>0&&recipients.every(email=>email===task.target)?'Draft fields matched. Check the account and send manually in Gmail.':'';
  }
  if(task.action==='fill'){
    const fields=Array.from(document.querySelectorAll<HTMLInputElement>('input,textarea')).filter(e=>
      e.offsetWidth&&!e.disabled&&!e.readOnly&&['search','text','textarea'].includes(e.type)&&
      !/pass|otp|card|secret|token|pin|code/i.test(e.outerHTML.slice(0,500))&&
      [e.getAttribute('aria-label'),e.placeholder,e.labels?.[0]?.innerText].includes(task.target));
    if(fields.length!==1)return '';
    const el=fields[0]!;
    if(el.value)return '';
    el.value=task.value!;el.dispatchEvent(new Event('input',{bubbles:true}));
    return el.value===task.value?'Field filled. Review before submission.':'';
  }
  return '';
}
export class WebTasks{
  private tabs:BrowserWindow[]=[];
  private current?:BrowserWindow;
  private safe(raw:string){
    try{const u=new URL(raw);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&
      [...Object.values(domains),'accounts.google.com','consent.google.com','consent.youtube.com'].includes(u.hostname)}catch{return false}
  }
  stop(){if(this.current&&!this.current.isDestroyed()){this.current.webContents.stop();this.current.show()}}
  close(){for(const w of this.tabs.slice())if(!w.isDestroyed())w.destroy()}
  async run(s:Step,background:boolean,signal:AbortSignal,save?:(url:string,session:Electron.Session)=>Promise<string>){
    const a=s.action;
    if(a==='tab'){
      const t=this.tabs[Number(s.target)-1];check(t,'No such MAYA browser window.');
      this.current=t;t.show();t.focus();return 'Browser window selected.';
    }
    if(['google','youtube','website','draft'].includes(a)){
      check(this.tabs.length<10,'Close a browser window before opening another.');
      const isolated=session.fromPartition('persist:maya-browser');
      isolated.setPermissionRequestHandler((_c,_p,reply)=>reply(false));
      isolated.setPermissionCheckHandler(()=>false);
      isolated.setDisplayMediaRequestHandler((_r,reply)=>reply({}));
      if(!isolated.listenerCount('will-download'))isolated.on('will-download',e=>e.preventDefault());
      const win=new BrowserWindow({icon:join(__dirname,'..','avatar1.ico'),show:!background||a==='draft',width:1150,height:820,autoHideMenuBar:true,
        webPreferences:{session:isolated,sandbox:true,nodeIntegration:false,contextIsolation:true,webSecurity:true,devTools:false}});
      this.current=win;this.tabs.push(win);
      const wc=win.webContents;
      wc.setWindowOpenHandler(()=>({action:'deny'}));
      wc.on('will-navigate',(e,url)=>{if(!this.safe(url))e.preventDefault()});
      wc.on('will-redirect',(e,url)=>{if(!this.safe(url))e.preventDefault()});
      win.on('closed',()=>{this.tabs=this.tabs.filter(t=>t!==win);if(this.current===win)this.current=this.tabs.at(-1)});
      try{await win.loadURL(address(s))}catch{if(!win.isDestroyed())win.show();throw Error('Page could not load. Check the connection or sign-in.')}
      signal.throwIfAborted();
      if(a!=='draft')return 'Loaded '+new URL(wc.getURL()).hostname+' in browser window '+(this.tabs.indexOf(win)+1);
    }
    const w=this.current;check(w&&!w.isDestroyed(),'Open a MAYA browser window first.');
    const wc=w.webContents,url=new URL(wc.getURL());
    check(this.safe(url.href)&&!url.hostname.startsWith('accounts.'),'Finish sign-in manually.');
    if(a!=='draft')check(!['mail.google.com','drive.google.com','web.whatsapp.com'].includes(url.hostname)||['back','scroll'].includes(a),'Private pages allow only scrolling and back navigation.');
    if(a==='back'){check(wc.navigationHistory.canGoBack(),'No previous page.');wc.navigationHistory.goBack();return 'Back requested.'}
    if(a==='draft')check(url.hostname==='mail.google.com','Gmail sign-in required.');
    if(a==='fill')check(['www.google.com','www.youtube.com'].includes(url.hostname),'Filling is limited to public search pages.');
    const inspect=()=>wc.executeJavaScriptInIsolatedWorld(101,[{code:'('+page.toString()+')('+JSON.stringify(s)+')'}]) as Promise<string>;
    let result=await inspect();
    for(let i=0;a==='draft'&&!result&&i<10;i++){await new Promise(r=>setTimeout(r,400));signal.throwIfAborted();result=await inspect()}
    signal.throwIfAborted();
    check(result,a==='draft'?'Could not verify the Gmail draft. Inspect Compose manually. Nothing was sent.':'No unique matching control.');
    if(a==='clickLink'||a==='download'){
      check(this.safe(result)&&new URL(result).origin===url.origin,'Only same-site supported links are allowed.');
      if(a==='download'){check(save);return save(result,wc.session)}
      await w.loadURL(result);return 'Link opened.';
    }
    return result;
  }
}
