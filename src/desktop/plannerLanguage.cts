import type {PlanRequest} from './planner.cjs';

export function clockReport(ms:number){
 const stamp=new Intl.DateTimeFormat('en-IN',{weekday:'long',year:'numeric',month:'long',day:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit',hour12:true,timeZoneName:'short'}).format(ms);
 return stamp+' ('+Intl.DateTimeFormat().resolvedOptions().timeZone+')';
}
const numbers:Record<string,number>={a:1,an:1,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,fifteen:15,twenty:20,thirty:30,forty:40,sixty:60,oka:1};
export function duration(text:string){
 const m=/^(\d+|[a-z]+)\s*(seconds?|secs?|minutes?|mins?|hours?|hrs?)$/i.exec(text.trim().toLowerCase());
 if(!m)return;
 const n=Number(m[1])||numbers[m[1]!];
 if(n&&Number.isInteger(n))return n*(m[2]!.startsWith('h')?3600:m[2]!.startsWith('m')?60:1);
}
export function wallTime(value:string,now:number){
 const m=/^(?:(today|tomorrow)\s+)?(?:at\s+)?(\d{1,2}|[a-z]+)(?::(\d\d))?\s*(am|pm)?$/i.exec(value.trim().toLowerCase().replace(/\./g,''));
 if(!m)return;
 let hour=Number(m[2]??'');
 if(!Number.isInteger(hour))hour=numbers[m[2]!]??-1;
 const minute=Number(m[3]||0);
 if(minute>59||hour<0||hour>23)return;
 if(m[4]){
  if(hour>12||hour===0)return;
  hour=hour%12+(m[4]==='pm'?12:0);
 }else if(!m[3]&&hour>0&&hour<=12)return;
 const d=new Date(now);
 if(m[1]==='tomorrow')d.setDate(d.getDate()+1);
 d.setHours(hour,minute,0,0);
 if(!m[1]&&d.getTime()<=now)d.setDate(d.getDate()+1);
 if(d.getHours()===hour&&d.getMinutes()===minute)return d.getTime();
}
export function plannerIntent(input:string):PlanRequest|undefined{
 const q=input.trim().replace(/^(?:(?:hey |hi )?maya[, ]+)?(?:please )?/i,'').replace(/[?.!\s]+$/,'').replace(/\s+/g,' ');
 if(/^(?:(?:tell me |give me |show me )?(?:the )?(?:current |local |today['’]?s )?(?:date|time|day)(?: and (?:time|date))?(?: now| today)?|what(?:['’]s| is)? (?:the |today['’]?s )?(?:current |local )?(?:time|day|date)(?: and (?:time|date))?(?: is it| is today| today| now| right now)*|time entha|ఇప్పుడు సమయం ఎంత)$/i.test(q))return {op:'clock'};
 if(/^(?:plan (?:my|the) day|(?:give me |show me |what(?:'s| is) )?(?:my )?(?:morning briefing|daily plan|evening review|schedule for today|plan for today|plan for the day|tasks for today)|what(?:'s| is) on my (?:agenda|schedule|list|calendar|plan)(?: for)? today|what should i do today|today plan enti|నా రోజు ప్లాన్ చేయి)$/i.test(q))return {op:'today'};
 if(/^(?:what(?:'s| is) (?:the )?(?:date and time|time and date)(?: today| now)?|what(?:'s| is) (?:the )?date today|what(?:'s| is) today(?:'s|’s) date|tell me (?:the )?time now|what (?:date|day) is it today|date enti|ఈ రోజు తేదీ ఎంత)$/i.test(q))return {op:'clock'};
 if(/^(?:(?:what(?:['’]s| is| are)?|show|tell|give|read|list|plan)(?: me)? )?(?:my |our |the )?(?:(?:daily|today['’]?s|morning|evening) (?:plan|schedule|tasks|summary|briefing|review)|(?:plan|tasks|schedule|day|to-do list)(?: for)? today|do i have (?:to do )?today)$/i.test(q))return {op:'today'};
 const timer=/^(?:(?:set|start|create)(?: up)? (?:me )?(?:(?:a|an|another|new) )?(?:timer (?:for |of )?)?)(\d+|[a-z]+)[ -]*(seconds?|secs?|minutes?|mins?|hours?|hrs?)(?: timer)?(?: again| please)?$/i.exec(q);
 if(timer&&/\btimer\b/i.test(q)){
  const seconds=duration(timer[1]+' '+timer[2]);
  if(seconds)return {op:'add',kind:'timer',seconds,text:'Timer'};
 }
 if(/^(?:how many timers (?:are running|are active)|(?:show|list)(?: me)?(?: my)? (?:running|active) timers|(?:is there|do i have) (?:a|an) (?:running |active )?timer(?: running)?)$/i.test(q))return {op:'list',kind:'timer'};
 const follow=/^(?:no[, ]+|not yet[, ]+)?(?:snooze(?: (?:it|this|that|the reminder|the timer|this reminder|this timer))?|remind me again|ask me again) (?:for |after |in )?(.+?)\s*(?:,? please)?$/i.exec(q);
 if(follow){
  const seconds=duration(follow[1]!);
  if(seconds)return {op:'snooze',seconds,kind:/\btimer\b/i.test(q)?'timer':/\breminder\b/i.test(q)?'reminder':undefined};
 }
 const choice=/^(snooze|dismiss)(?: (?:this|the|my|that))?(?: (?:reminder|timer|alert|it))?(?: for (.+))?$/i.exec(q);
 if(choice){
  const seconds=choice[2]?duration(choice[2]):undefined;
  if(choice[2]&&(!seconds||choice[1]!.toLowerCase()!=='snooze'))return;
  return {op:choice[1]!.toLowerCase(),kind:/\btimer\b/i.test(q)?'timer':/\breminder\b/i.test(q)?'reminder':undefined,seconds};
 }
 const find=/^(?:what did i (?:note|save|write)(?: down)? about|what(?:'s| is) in my notes? (?:about|on)|what do my notes say about|search my notes for) (.+)$/i.exec(q);
 if(find)return {op:'list',kind:'note',query:find[1]};
 const note=/^(?:show|find|read|search|retrieve|open|recall|tell)(?: me)? (?:my |the )?(?:(latest|last|most recent) )?(?:saved )?notes?(?: (?:about|on|for|regarding|containing|related to) (.+))?$/i.exec(q);
 if(note)return {op:'list',kind:'note',query:note[2]||'',latest:!!note[1]};
 if(/^what (?:components|parts|materials|tools) (?:am i using|do i use|did i use) (?:in|for) my project$/i.test(q))return {op:'list',kind:'note',query:'project components'};
 if(!/^remind me\b/i.test(q)||/\b(?:and then|instead|unless|except|weekdays|weekends)\b/i.test(q))return;
 const body=q.replace(/^remind me\s+/i,'').replace(/\b([ap])\.m\.?/gi,'$1m');
 const relative=/^(?:to )?(.+?) (?:in|after) ([a-z0-9]+\s*(?:seconds?|secs?|minutes?|mins?|hours?|hrs?))$/i.exec(body);
 const first=/^(?:in|after) (.+?)[, ]+to (.+)$/i.exec(body);
 if(relative||first){
  const seconds=duration((relative?.[2]??first?.[1])!);
  const text=(relative?.[1]??first?.[2])!.replace(/,$/,'');
  if(seconds&&!/\b(?:daily|every|tomorrow|today)\b/i.test(text))return {op:'add',kind:'reminder',seconds,text};
 }
 const everyday=/\b(?:daily|every day|everyday)\b/i;
 const repeat=everyday.test(body)?'daily':'once';
 const bare=body.replace(everyday,'').replace(/\s+/g,' ').trim();
 const at=/^(?:to )?(.+?) (?:at |(tomorrow |today )at )(\w+(?::\d\d)?\s*(?:a\.?m|p\.?m)?)(?: (tomorrow|today))?$/i.exec(bare);
 const before=/^((?:(?:tomorrow|today) )?at [^,]+?)[, ]+to (.+)$/i.exec(bare);
 if(at||before){
  const when=before?before[1]!:[at![2]?.trim()||at![4],at![3]].filter(Boolean).join(' ');
  const text=(before?.[2]??at![1])!.trim();
  if(wallTime(when,Date.now())&&!/\b(?:every|tomorrow|today|at \d)\b/i.test(text))return {op:'add',kind:'reminder',when,text,repeat};
 }
}
export function relevantNotes(query:string,text:string){
 const tokens=(s:string)=>s.toLowerCase().normalize('NFKC').match(/[\p{L}\p{N}\p{M}]+/gu)?.map(w=>w.length>4?w.replace(/s$/,''):w)||[];
 const ignore=new Set('what where saved save about note notes find read tell using the my and are for with does this that have'.split(' '));
 const words=new Set(tokens(text));
 return [...new Set(tokens(query))].reduce((n,w)=>n+(w.length>=2&&!ignore.has(w)&&words.has(w)?1:0),0);
}
export function spokenResult(output:string){
 if(!output.startsWith('{'))return output;
 try{
  const data=JSON.parse(output);
  if(data.activeTimers!==undefined&&!data.total)return 'There are no running timers.';
  const list=data.items.map((i:{text:string;when:string;priority:string})=>
    (i.priority==='high'?'High priority, ':'')+i.text+(i.when?' at '+i.when.slice(11):'')).join('. ');
  return (data.today?'Today, '+data.completedToday+' tasks completed. ':'')+(list|| (data.today?'No pending items.':'No matching notes found.'));
 }catch{return 'Please check Planner.'}
}
export function confirmedReminder(text:string){
 return /^(?:(?:yes|yeah|yep)(?:,? i (?:did|have|drank (?:it|water|some water)))?|i (?:already )?(?:did it|have|drank some water|have had water|have drunk water)|i did|done|i drank (?:it|water)|yes i drank water|avunu|taaganu|అవును|తాగాను)[.! ]*$/iu.test(text.trim().replace(/^(?:hey )?maya[, ]+/i,'').replace(/[, ]+maya[.! ]*$/i,''));
}
