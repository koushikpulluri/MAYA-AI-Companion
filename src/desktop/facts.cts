export type Hint={category:string;quote:string};
export const groups=['Identity','Relationship','Life','Preference','Goal','Milestone','Behavior','Project','Important date'];
export const memoryTool={
  name:'note_fact',
  description:'For each new durable fact the user volunteers about themself, family, studies, goals, important dates, habits or preferences, silently propose a short exact quote from the current user utterance in its original language. Never include questions, guesses, examples, requests to forget, secrets, sensitive health, contact or financial information. Do not announce tool calls.',
  parameters:{type:'OBJECT',properties:{
    category:{type:'STRING',enum:groups},quote:{type:'STRING'}
  },required:['category','quote']}
};
const relative:Record<string,string>={
  mother:'mother',mom:'mother',mum:'mother',mummy:'mother',amma:'mother','అమ్మ':'mother',
  dad:'father',father:'father',daddy:'father',nanna:'father','నాన్న':'father',
  sister:'sister',akka:'sister',chelli:'sister','అక్క':'sister','చెల్లి':'sister',
  brother:'brother',anna:'brother',thammudu:'brother','అన్న':'brother','తమ్ముడు':'brother',
  wife:'wife',husband:'husband',daughter:'daughter',son:'son'
};
const word=String.raw`[\p{L}\p{M}]+(?:[ '-][\p{L}\p{M}]+){0,3}`;
const roles=Object.keys(relative).join('|');
const family=new RegExp("^(?:(?:my|naa?|maa?|నా|మా) )?("+roles+")(?:['’]s|s)? (?:name is |name |is called |is named |is |peru |peeru |పేరు )("+word+")$",'iu');
const personal=new RegExp("^(?:my name is|my name['’]s|name:|call me|naa? (?:peru|peeru)|నా పేరు) ("+word+")$",'iu');
const cleanName=(s:string)=>!/\b(?:was|here|there|is|not|and|or|please|what|the|a|in|very|my|at|from|working|studying|going|doing|fine|good|called|happy|retired|teacher|doctor|engineer|sick|great|late|having|living|dead)\b/i.test(s);
export function displayName(s:string){
  const n=s.trim().replace(/[.!।]+$/u,'').match(personal)?.[1];
  return n&&cleanName(n)?n:'';
}
export function details(s:string){
  const name=displayName(s);
  if(name)return {category:'Identity',text:'My name is '+name};
  const m=s.match(family);
  if(m&&cleanName(m[2]!))return {category:'Relationship',text:'My '+relative[m[1]!.toLowerCase()]+"'s name is "+m[2]};
  const patterns:[string,RegExp][]=[
    ['Important date',/^(?:my (?:[\p{L}'’]+ ){0,3}(?:birthday|anniversary|exam|interview|graduation|wedding|deadline|appointment|date of birth)|naa? (?:birthday|exam|interview)|నా (?:పుట్టినరోజు|పరీక్ష)) .+/iu],
    ['Milestone',/^(?:i (?:have |just |recently |finally )*(?:completed|graduated|passed|finished|won|got selected|started)|i['’]ve (?:finished|completed|passed)) .+/i],
    ['Behavior',/^i (?:usually|always|often|normally|regularly|tend to) .+/i],
    ['Preference',/^(?:i (?:really )?(?:like |love |prefer |enjoy |want you to speak )|my favou?rite .+ is|please (?:speak|reply|respond) in|naaku .+ ishtam|నాకు .+ ఇష్టం|telugu lo matladu)/iu],
    ['Goal',/^(?:my (?:goal|dream|ambition) is|i (?:want to (?:be|become|learn|build|study|master|work)|plan to|hope to|am (?:currently )?learning)|i['’]m learning) .+/i],
    ['Project',/^(?:i(?: am|['’]m) (?:currently )?(?:building|developing|working on)|my project is) .+/i],
    ['Life',/^(?:i (?:live in|am from|study at|work at|work as|am (?:studying|pursuing))|i['’]m (?:from|studying|pursuing)|my (?:hometown|college|university|hobby|occupation) is|naa? ooru|నా ఊరు) .+/iu],
    ['Relationship',/^my (?:mother|mom|dad|father|sister|brother|wife|husband|daughter|son) (?:studies|is|works|likes|has|completed|lives|wants) .+/i]
  ];
  const category=patterns.find(([,r])=>r.test(s))?.[0];
  return category?{category,text:s}:undefined;
}
export function slot(s:string){
  if(displayName(s))return 'name';
  return s.match(/^My (mother|father|sister|brother|wife|husband|son|daughter)'s name is /i)?.[1]?.toLowerCase();
}
