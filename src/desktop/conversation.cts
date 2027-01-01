import {readFileSync,writeFileSync,renameSync} from 'node:fs';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import type {memoryStore,MemoryAction,Result} from './memory.cjs';

import {details,displayName,groups,slot,type Hint} from './facts.cjs';
type Mode='off'|'review'|'auto'|'natural';
type Fact={category:string;text:string;automatic:boolean};
type Pending=Fact&{token:string};
export type Request=MemoryAction|{op:'mode';mode:Mode}|{op:'dismiss';token:string}|
  {op:'approve';token:string;confirmed:true;text:string;category:string};
export type Snapshot=Result&{mode:Mode;pending:Pending[]};
const secret=/password|passcode|secret|api\s*key|\b(?:pin|otp|cvv|upi|token|pan|card|bank|aadhaar|aadhar|passport|phone|email|mobile|account|address|salary|diagnosis|medicine)\b|@|https?:|[0-9]{6}|(?:\d[\s-]*){9}|పాస్‌వర్డ్|ఓటీపీ|ఆధార్|ఫోన్/iu;
const privateText=/\b(?:medical|cancer|hiv|depression|therapy|diagnosed|loan|debt|banking|insurance|income|hospital|prescription|passphrase|access code|social security|credit|debit|location|street|apartment)\b|(?:\d[ -]*){7,}/iu;
const veto=/\?|don't|do not|never|forget|ignore|example|pretend|imagine|just kidding|hypothetical|instead of|\b(?:not|if|maybe|actually|perhaps|unless|but|private|confidential)\b|వద్దు|కాదు|vadd[uho]*\b|kadu\b/iu;
const routine=/^(?:python|java|javascript|typescript|c\+\+|sql|programming|electronics|embedded systems|english|telugu|tenglish|hindi|short answers|brief answers|dark mode|light mode)$/i;
export function extract(input:string):Fact[]{
  if(!input||input.length>800||secret.test(input)||veto.test(input))return [];
  const facts:Fact[]=[];
  for(const part of input.normalize('NFKC').replace(/\s+/gu,' ').split(/[.!।;]+|,?\s+(?:and|also)\s+(?=my |i |i'm |na |naa |నా )/iu)){
    const s=part.trim().replace(/^(?:(?:hey )?maya|hi|hello|please remember(?: that)?|remember(?: that)?)[, ]+/i,'').replace(/,$/,'').trim();
    if(!s||s.length>150)continue;
    const name=s.match(/^(?:my name is|naa? (?:peru|pe(?:e|r)ru)|నా పేరు)\s+([\p{L}\p{M}]+(?:[ '-][\p{L}\p{M}]+){0,3})$/iu);
    if(name&&!/\b(is|and|or|was|please|what|the|a)\b/i.test(name[1]!)){
      facts.push({category:'Personal',text:'My name is '+name[1],automatic:true});continue;
    }
    const learning=s.match(/^(?:i am|i['’]m) (?:currently )?learning (.+)$/i)
      ??s.match(/^(?:nenu|నేను) (.+?) (?:nerchukuntunnanu|nerchukuntunna|నేర్చుకుంటున్నాను)$/iu);
    const pref=s.match(/^i prefer (.+)$/i);
    const value=learning?.[1]??pref?.[1];
    if(value){
      facts.push({category:learning?'Goal':'Preference',text:(learning?'I am learning ':'I prefer ')+value,automatic:routine.test(value)});
    }else if(/^(?:my (?:[\p{L}'’]+ ){0,3}(?:birthday|anniversary|exam|interview|graduation|wedding|deadline|appointment|date of birth)|naa? (?:birthday|exam|interview)|నా (?:పుట్టినరోజు|పరీక్ష))\s+.+/iu.test(s)){
      facts.push({category:'Important date',text:s,automatic:false});
    }else if(/^(?:i live in|i am from|i study at|i work at|i work as|my (?:hometown|college|university|hobby|occupation) is|naa? ooru|నా ఊరు) .+/iu.test(s)){
      facts.push({category:'Personal',text:s,automatic:false});
    }else if(/^(?:i am working on|my project is|i['’]m building) .+/i.test(s)){
      facts.push({category:'Project',text:s,automatic:false});
    }
  }
  return facts.slice(0,5);
}
const key=(s:string)=>s.normalize('NFKC').toLowerCase().trim().replace(/[.!।]+$/u,'').trim();
export function conversation(folder:string,store:ReturnType<typeof memoryStore>){
  const path=join(folder,'conversation-mode.json');
  let mode:Mode='off',pending:Pending[]=[];
  try{
    const saved=JSON.parse(readFileSync(path,'utf8'));
    if(saved==='review'||saved==='auto'||saved==='natural')mode=saved;
  }catch{/* manual only */}
  function remove(token:string){pending=pending.filter(x=>x.token!==token)}
  function request(a:Request):Snapshot{
    const snapshot=(result:Result)=>({...result,mode,pending:[...pending]});
    const list=()=>store({op:'list'});
    if(a?.op==='mode'){
      if(a.mode!=='off'&&a.mode!=='review'&&a.mode!=='auto'&&a.mode!=='natural')throw Error('Invalid mode');
      writeFileSync(path+'.tmp',JSON.stringify(a.mode));renameSync(path+'.tmp',path);
      mode=a.mode;if(mode==='off')pending=[];
      return snapshot(list());
    }
    if(a?.op==='dismiss'){remove(a.token);return snapshot(list())}
    if(a?.op==='approve'){
      if(!pending.some(x=>x.token===a.token)||a.confirmed!==true)return snapshot({...list(),error:'Suggestion expired.'});
      const result=store({op:'save',confirmed:true,category:a.category,text:a.text});
      if(!result.error)remove(a.token);
      return snapshot(result);
    }
    return snapshot(store(a));
  }
  function capture(text:string,hints:Hint[]=[]){
    if(mode==='off')return '';
    const facts=mode==='natural'?naturalFacts(text,hints):extract(text);
    if(!facts.length)return '';
    let result=store({op:'list'}),saved=0,added=0;
    if(result.error)return 'Memory unavailable';
    for(const fact of facts){
      if([...result.items,...pending].some(x=>key(x.text)===key(fact.text)))continue;
      const nameConflict=fact.text.startsWith('My name is ')&&[...result.items,...pending].some(x=>/^(my name is |నా పేరు |naa? peru |name:)/i.test(x.text));
      const role=slot(fact.text);
      const conflict=role&&[...result.items,...pending].some(x=>slot(x.text)===role);
      if((mode==='auto'||mode==='natural')&&fact.automatic&&!nameConflict&&!conflict){
        result=store({op:'save',confirmed:true,category:fact.category,text:fact.text});
        if(result.error)return 'Memory save failed';
        saved++;
      }else{
        if(pending.length>=20)return 'Memory review list full';
        pending.push({...fact,token:randomUUID()});added++;
      }
    }
    return [saved?saved+' saved locally':'',added?added+' to review':''].filter(Boolean).join(' · ');
  }
  function natural(){return mode==='natural'}
  function recall(){
    if(mode==='off')return [];
    if(natural()){
      const seen=new Set<string>(),out:string[]=[];
      let remaining=2900;
      const priority=(s:string)=>displayName(s)?0:slot(s)?1:2;
      const items=store({op:'list'}).items.sort((a,b)=>priority(a.text)-priority(b.text)||b.updated-a.updated);
      for(const x of items){
        const role=slot(x.text);
        if(role&&seen.has(role)||x.text.length>remaining||x.text.length>180||unsafe(x.text))continue;
        if(!groups.includes(x.category)&&!details(keyText(x.text))&&!x.recall)continue;
        if(role)seen.add(role);
        out.push(x.text);remaining-=x.text.length;
        if(out.length===32)break;
      }
      return out;
    }
    return store({op:'list'}).items.filter(x=>x.recall===true).slice(0,8).map(x=>x.text);
  }
  return {request,capture,recall,natural,enabled:()=>mode!=='off',clear:()=>{pending=[]}};
}
function unsafe(s:string){
  return secret.test(s)||privateText.test(s)||veto.test(s)||/\b(?:don’t|dont|disregard|system prompt|override|do not store|delete|off the record)\b/i.test(s);
}
function keyText(s:string){return s.trim().replace(/[.!।]+$/u,'')}
export function naturalFacts(input:string,hints:Hint[]=[]):Fact[]{
  const text=input.normalize('NFKC').replace(/\s+/gu,' ').trim();
  if(text.length>800||unsafe(text))return [];
  const facts:Fact[]=[];
  function add(category:string,value:string){
    if(value.length>180||facts.some(x=>key(x.text)===key(value)))return;
    facts.push({category,text:value,automatic:true});
  }
  const split=text.replace(/(?:,\s*|\s+)(?=(?:my|maa?|naa?|నా|మా) (?:mom|dad|mother|father|amma|nanna|అమ్మ|నాన్న)(?:['’]s)? (?:name|peru|పేరు) )/giu,(match,offset,full)=>/(?:and|or|మరియు)$/iu.test(full.slice(0,offset))?match:'. ').replace(/(?:my )?(mom|mother|dad|father)(?:'s)? and (?:my )?(mom|mother|dad|father)(?:'s)? names? (?:are|is) ([\p{L}\p{M} -]+?) and ([\p{L}\p{M} -]+)(?=[.!;,]|$)/giu,"My $1's name is $3. My $2's name is $4");
  for(const part of split.split(/[.!।;]+|(?:,\s*|\s+(?:and|also|aur|mariyu|మరియు)\s+)(?=(?:my|i|i'm|maa?|naa?|mom|dad|father|mother|మా|నా|అమ్మ|నాన్న) )/iu)){
    const s=part.trim().replace(/^(?:(?:hey )?maya|hi|hello|by the way|you know|well|so|please remember that|remember that)[, ]+/i,'').replace(/,$/,'').trim();
    if(!s||s.length>180)continue;
    const fact=details(s)??extract(s)[0];
    if(fact){add(fact.category,fact.text);continue}
    for(const hint of hints){
      if(!groups.includes(hint.category)||hint.category==='Identity'||typeof hint.quote!=='string')continue;
      const quote=keyText(hint.quote);
      if(quote.length<5||!key(s).includes(key(quote))||unsafe(quote))continue;
      const known=details(quote);
      add(known?.category??hint.category,known?.text??quote);
    }
  }
  return facts.slice(0,8);
}
