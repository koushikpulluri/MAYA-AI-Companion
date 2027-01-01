import type {Item,PlanRequest} from './planner.cjs';
import {confirmedReminder} from './plannerLanguage.cjs';

export function alertVoice(speak:(text:string)=>void,clock=Date.now){
 let queue:Item[]=[],pending:Item|undefined,last:Item|undefined;
 let next=0,deadline=0,askedAt=0;
 function delivered(item:Item){
   last=item;askedAt=clock();pending=undefined;
 }
 function fallback(){
   const item=pending;
   if(!item)return;
   delivered(item);
   const water=/\b(?:drink|have) (?:some |a glass of )?water\b/i.test(item.text);
   speak(item.kind==='timer'?"Time's up!":water?'Have you had some water yet?':
    'A little reminder. '+item.text.slice(0,160)+'. Have you done that yet?');
 }
 function current(){
   return last&&clock()-askedAt<90000?last:undefined;
 }
 return {
  enqueue(items:Item[]){queue.push(...items)},
  clear(){queue=[];last=pending=undefined;next=0},
  prune(rows:Item[]){
    const active=(i:Item)=>rows.some(r=>r.id===i.id&&r.ring&&r.due===i.due);
    queue=queue.filter(active);
    if(last&&!active(last))last=undefined;
    if(pending&&!active(pending))pending=undefined;
  },
  pump(ready:boolean,send:(item:Item)=>boolean){
    if(pending&&clock()>=deadline){fallback();return true}
    const item=queue[0];
    if(pending||!item||clock()<next)return false;
    const sent=ready&&send(item);
    if(!sent&&clock()-item.due<8000)return false;
    last=undefined;pending=queue.shift();deadline=next=clock()+6000;
    if(!sent)fallback();
    return true;
  },
  event(kind:string){
    if(!pending)return;
    if(kind==='audio')delivered(pending);
    else if(kind==='boundary'||kind==='turn'||kind==='interrupted')fallback();
  },
  scope(data:unknown){
    const a=data as PlanRequest|undefined,item=current();
    if(item&&a&&!a.id&&!a.query&&(!a.kind||a.kind===item.kind)&&(a.op==='snooze'||a.op==='dismiss'))
      return {...a,id:item.id};
    return data;
  },
  reply(text:string){
    const item=current();
    last=undefined;
    if(item?.kind==='reminder'&&confirmedReminder(text))return item.id;
  }
 };
}
