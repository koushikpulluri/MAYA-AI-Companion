import {createServer} from 'node:http';
import {createHmac,timingSafeEqual} from 'node:crypto';
import {reviewChat} from './review.cjs';

export type Config={phone:string;secret:string;verify:string;token:string;support:string};
export function businessConfig(env=process.env):Config|undefined{
 const {MAYA_WA_PHONE_ID:phone,MAYA_WA_APP_SECRET:secret,MAYA_WA_VERIFY:verify,MAYA_WA_TOKEN:token,MAYA_WA_SUPPORT:support}=env;
 if(phone&&/^\d{6,24}$/.test(phone)&&secret&&secret.length>=16&&verify&&verify.length>=16&&token&&support&&/^(?:\+[\d ]{8,20}|[\w.+-]+@[\w.-]+\.[a-z]+)$/i.test(support))
  return {phone,secret,verify,token,support};
}
export type Inbound={from:string;id:string;text:string;time:number};
export function decode(cfg:Config,bytes:Buffer,sig:string){
 const digest=createHmac('sha256',cfg.secret).update(bytes).digest();
 if(!/^sha256=[\da-f]{64}$/.test(sig)||!timingSafeEqual(digest,Buffer.from(sig.slice(7),'hex')))throw Error('Invalid signature');
 const payload=JSON.parse(bytes.toString());
 const batch:Inbound[]=[];
 if(payload.object!=='whatsapp_business_account')return batch;
 for(const entry of payload.entry??[])for(const change of entry.changes??[]){
  const v=change.value;
  if(change.field!=='messages'||v?.metadata?.phone_number_id!==cfg.phone)continue;
  for(const m of v.messages??[]){
   if(m.type==='text'&&typeof m.from==='string'&&/^\d{7,15}$/.test(m.from)&&typeof m.id==='string'&&m.id.length>0&&m.id.length<512&&
     typeof m.text?.body==='string'&&m.text.body.length<=2000&&/^\d{10}$/.test(m.timestamp))
    batch.push({from:m.from,id:m.id,text:m.text.body,time:Number(m.timestamp)*1000});
  }
 }
 return batch;
}
export function webhook(cfg:Config,receive:(m:Inbound)=>void){
 return createServer({requestTimeout:10000},async(req,res)=>{
  function finish(code:number,body=''){res.writeHead(code,{'Content-Type':'text/plain'});res.end(body)}
  try{
   const u=new URL(req.url||'/', 'http://localhost');
   if(u.pathname!=='/whatsapp')return finish(404);
   if(req.method==='GET'){
    const p=u.searchParams;
    if(p.get('hub.mode')==='subscribe'&&p.get('hub.verify_token')===cfg.verify)return finish(200,p.get('hub.challenge')||'');
    return finish(403);
   }
   if(req.method!=='POST')return finish(405);
   const chunks:Buffer[]=[];let size=0;
   for await(const b of req){if((size+=b.length)>256000)return finish(413);chunks.push(b)}
   const messages=decode(cfg,Buffer.concat(chunks),String(req.headers['x-hub-signature-256']||''));
   for(const item of messages)receive(item);
   finish(200);
  }catch{finish(403)}
 });
}
export function acknowledgement(text:string,support:string){
 const r=reviewChat(text);
 if(!r||r.hold||r.urgent||r.tone==='Upset'||r.tone==='Concerned'||/MAYA|assistant|auto.?reply|automated|bot\b|refund|complaint|legal|medical|hospital|unsubscribe|do not contact|remove me/i.test(text))return '';
 const te=r.language.startsWith('Telugu'),mixed=r.language.startsWith('Tenglish');
 const greeting=r.category==='thanks'?'You’re welcome!':r.category==='meeting'?'Thanks for your meeting request. Availability is not confirmed.':r.question?'Thanks for your question.':'Thanks for your message.';
 return (te?'మీ సందేశం అందింది. సహాయం కోసం సంప్రదించండి':mixed?'Mee message vachindi. Help kosam contact cheyyandi':greeting+' For human help, contact')+' '+support+'.\n— Automated by MAYA, AI assistant';
}
export async function sendBusiness(cfg:Config,m:Inbound,text:string,signal:AbortSignal,request=fetch){
 const response=await request('https://graph.facebook.com/v27.0/'+cfg.phone+'/messages',{method:'POST',redirect:'error',signal,
  headers:{Authorization:'Bearer '+cfg.token,'Content-Type':'application/json'},
  body:JSON.stringify({messaging_product:'whatsapp',to:m.from,type:'text',text:{body:text,preview_url:false}})});
 if(!response.ok)throw Error('Provider rejected');
 const data=await response.json() as {messages?:{id?:string}[]};
 if(!data.messages?.[0]?.id)throw Error('Missing receipt');
}
