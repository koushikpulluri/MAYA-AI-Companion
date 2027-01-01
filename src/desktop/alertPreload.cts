import {ipcRenderer} from 'electron';
ipcRenderer.once('maya:alert-data',(_,data)=>{
 document.getElementById('heading')!.textContent=data.kind==='timer'?"Time’s up!":data.kind==='task'?'Task due':'A little reminder';
 const water=data.kind==='reminder'&&/\b(?:drink|have) (?:some |a glass of )?water\b/i.test(data.text);
 document.getElementById('text')!.textContent=water?'Have you had some water yet?':data.text;
 document.getElementById('review')!.textContent=data.count>1?'Review '+data.count:'Planner';
 const actions=document.getElementById('actions')!;
 const form=document.getElementById('choices') as HTMLFormElement;
 const amount=document.getElementById('amount') as HTMLInputElement;
 const unit=document.getElementById('unit') as HTMLSelectElement;
 unit.onchange=()=>{amount.max=String(86400/Number(unit.value))};
 function choose(show:boolean){
   actions.hidden=show;form.hidden=!show;
   ipcRenderer.send('maya:alert-choice',show?'editing':'back');
   if(show){amount.focus();amount.select()}
 }
 document.getElementById('back')!.onclick=()=>choose(false);
 for(const b of document.querySelectorAll<HTMLButtonElement>('button[data-op]'))b.onclick=()=>{
   if(b.dataset.op==='snooze')choose(true);
   else ipcRenderer.send('maya:alert-choice',b.dataset.op);
 };
 form.onsubmit=e=>{
   e.preventDefault();
   ipcRenderer.send('maya:alert-choice','snooze',amount.valueAsNumber*Number(unit.value));
 };
});
ipcRenderer.on('maya:alert-result',(_,result)=>{
 document.getElementById('heading')!.textContent=result.error?'Could not save':'Done';
 document.getElementById('text')!.textContent=result.error||result.message;
 if(!result.error){
   document.getElementById('choices')!.hidden=true;
   document.getElementById('actions')!.hidden=false;
 }
 if(!result.error)for(const b of document.querySelectorAll('footer button'))(b as HTMLButtonElement).disabled=true;
});
