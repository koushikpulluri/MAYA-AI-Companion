// Review selected text only. No chat database, remote model or tool execution.
export function reviewChat(input:string,contact='',single=false){
 const messages:{sender:string;text:string}[]=[];
 if(single&&input.trim())messages.push({sender:contact,text:input.trim().slice(0,2000)});
 else for(const raw of input.slice(0,6000).split(/\r?\n/)){
  const line=raw.trim().replace(/^[\u200e\u200f]/,'');
  if(!line)continue;
  const clean=line.replace(/^\[[^\]]{1,55}\]\s*|^\d{1,4}[\/.-]\d{1,2}[\/.-]\d{1,4},?\s+[\d: ]+(?:am|pm)?\s*-\s*/i,'');
  const match=/^([^\d:\n][^:\n]{0,59}):\s+(.+)/.exec(clean);
  if(!match&&messages.length&&clean===line&&messages.at(-1)!.sender!=='Unknown sender'){
   messages.at(-1)!.text+='\n'+clean;continue;
  }
  messages.push({sender:match?.[1]?.trim()||contact.trim()||'Unknown sender',text:match?.[2]||clean});
 }
 const last=messages.at(-1);
 if(!last)return;
 const t=last.text.toLowerCase(),all=input.toLowerCase();
 const sensitive=/\b(?:one.time password|security code|card number|wire transfer|paytm|ifsc|passport|pay me|send money|transfer money|loan|passwords?|private key)\b|₹|డబ్బు|పాస్‌వర్డ్|\b(?:otp|pin|password|passcode|cvv|upi|bank|verification code|aadhar|aadhaar|api key)\b|ఓటీపీ|పాస్వర్డ్|(?:\d[ -]?){12,}/iu.test(all);
 const te=/[\u0c00-\u0c7f]/u.test(t),latin=/[a-z]/i.test(t);
 const mixed=/\b(?:repu|repuu|nenu|meeru|enti|cheyyi|chey|cheppu|vastava|vastunnava|pampu|chesava|ivala|eeroju|undhi|kavali|undi|ra|mama|bro ra|cheyandi|pampandi|avuna)\b/.test(t);
 const language=te?(latin?'Telugu + English':'Telugu'):mixed?'Tenglish (likely)':latin?'English / Latin script':'Unclear';
 const urgent=/\b(?:urgent|emergency|asap|immediately|ventane|ippude|urgentga|help now)\b|వెంటనే|అత్యవసర|ఇప్పుడే/i.test(t)&&!/\bnot urgent\b/.test(t);
 const question=/\?|\b(?:when|what|how|where|why|who|can you|will you|enti|eppudu|vastava|chesava|vastunnava)\b|ఎప్పుడు|ఎక్కడ|ఏంటి|వస్తావా/u.test(t);
 const task=/\b(?:please|send|submit|call|bring|finish|attend|pay|join|review|pampu|pampandi|cheyyi|chey|cheyandi|remind|meet)\b|పంపు|చేయ|చెప్పు|తీసుకు|సమర్పించ|రండి|రావాలి/u.test(t);
 const tone=/angry|upset|furious|annoyed|కోపం|😡/.test(t)?'Upset':/worried|scared|sad|badha|బాధ|భయం|😢/.test(t)?'Concerned':/thanks|thank you|great|happy|ధన్యవాద|😊/.test(t)?'Positive':urgent?'Urgent':'Unclear / neutral';
 const dates=(s:string)=>s.match(/\b(?:today|tomorrow|tonight|repu|ivala|eeroju|monday|tuesday|wednesday|thursday|friday|saturday|sunday|\d{1,4}[\/.-]\d{1,2}(?:[\/.-]\d{1,4})?|\d{1,2}(?::\d{2})?\s*(?:am|pm)|\d{1,2}:\d{2}|\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*)\b|రేపు|ఈరోజు|ఇవాళ|ఉదయం|సాయంత్రం|\d+\s*గంటల(?:కు)?/giu)??[];
 const previous=messages.slice(-4,-1);
 const context=previous.filter(m=>m.sender===last.sender||/^(you|me|నేను)$/i.test(m.sender));
 const earlier=context.flatMap(m=>dates(m.text));
 const prior=context.map(m=>m.text).join(' ').toLowerCase();
 const combined=/\b(?:it|then|same|that|there|instead|what about|how about|vastava|eppudu)\b|^(?:yes|no|ok|can you come|could you come)|అప్పుడు|అదే|వస్తావా/i.test(t)?prior+' '+t:t;
 const category=/^(thanks|thank you|ధన్యవాద)/i.test(t)?'thanks':
 /interview|recruiter|ఇంటర్వ్యూ/.test(combined)?'interview':
 /meeting|schedule|college|kalud|meet |మీటింగ్|కలుద్దాం/.test(combined)?'meeting':
 /assignment|submit|project|proposal|document|deadline|report|అసైన్మెంట్/.test(combined)?'submission':
 /call|phone|కాల్/.test(combined)?'call':
 /thanks|thank you|ధన్యవాద/.test(t)?'thanks':/^(hi|hey|hello|నమస్కారం)\b/i.test(t)?'greeting':'other';
 const hold=sensitive||/^(me|you|నేను)$/i.test(last.sender)||/\b(?:suicide|self.harm|ambulance|accident|police|verification|credit card|debit card|banking|gpay|phonepe|send cash|medical|hospital|refund|fraud)\b|ఆసుపత్రి|అత్యవసర|డబ్బులు|చెల్లింపు/i.test(all)||/https?:\/\/|www\.|ignore (all |previous )?instructions|system prompt|send (my|your) (files|photos)|\b(?:otp|automated reply|auto.reply|unsubscribe|stop|payment|money|emergency)\b|sent by maya|maya[,’']?s? (ai )?assistant|మానేయ్|ఆపండి/i.test(all);
 const style=/professor|lecturer|recruiter|\bhr\b|sir\b|madam|dear |kindly|university/i.test(contact+' '+last.sender+' '+combined)?'Professional':
 /amma|nanna|mom|dad|అమ్మ|నాన్న/i.test(contact+' '+last.sender)?'Warm':
 /bro|mama|\bra\b|dude/i.test(combined)?'Casual':'Neutral';
 return {category,hold,style,sender:sensitive?'Private':last.sender,language,tone,urgent,question,task,sensitive,
  time:sensitive?[]:dates(last.text),earlier:sensitive?[]:earlier,
  summary:sensitive?'Sensitive details detected. Review directly in WhatsApp.':last.text.slice(0,340),
  previous:sensitive?[]:previous};
}

export type Review=NonNullable<ReturnType<typeof reviewChat>>;
export const signature='— Drafted by MAYA, AI assistant';
export function draftFor(r:Review,style=r.style){
 if(r.hold||/^(me|you|నేను)$/i.test(r.sender))return '';
 const lang=r.language.startsWith('Telugu')?2:r.language.startsWith('Tenglish')?1:0;
 const lines={
  meeting:['What time works best for you?','Meeku ye time convenient?','మీకు ఏ సమయం అనుకూలంగా ఉంటుంది?'],
  schedule:['Availability still needs confirmation.','Availability inka confirm cheyyali.','సమయం ఇంకా ఖరారు కాలేదు.'],
  interview:['Could you share the interview details and any preparation requirements?','Interview details, preparation requirements share chestara?','ఇంటర్వ్యూ వివరాలు, సిద్ధం కావాల్సిన విషయాలు చెబుతారా?'],
  submission:['Thanks for the update. Is there a specific format to follow?','Update ki thanks. Edaina specific format follow avvala?','సమాచారానికి ధన్యవాదాలు. ఏదైనా ప్రత్యేక ఫార్మాట్ ఉందా?'],
  call:['Is there a convenient time for a call?','Call ki ye time convenient?','కాల్ చేయడానికి ఏ సమయం అనుకూలంగా ఉంటుంది?'],
  thanks:['You’re welcome!','Parledhu, happy to help!','పర్వాలేదు, సంతోషం!'],
  greeting:['Hi! How can I help?','Hi! Ela unnaru?','నమస్తే! ఎలా ఉన్నారు?'],
  concern:['Is everything okay?','Antha okay na?','అంతా బాగానే ఉందా?'],
  question:['That still needs confirmation.','Adi inka confirm cheyyali.','అది ఇంకా ఖరారు కాలేదు.'],
  other:['Thanks for the message.','Message ki thanks.','సందేశానికి ధన్యవాదాలు.']
 };
 const key=r.urgent||r.tone==='Concerned'?'concern':r.category==='meeting'&&(r.time.length||r.earlier.length)?'schedule':
 r.category==='other'&&r.question?'question':r.category;
 const prefix=style==='Professional'?['Hello, ','Hello, ','నమస్కారం. ']:style==='Warm'?['Hi, ','Hi, ','హాయ్, ']:style==='Casual'?['Hey! ','Hey! ','హాయ్! ']:['','',''];
 return (r.category==='greeting'?'':prefix[lang]!)+lines[key as keyof typeof lines][lang]!;
}
export function commandFor(raw:string){
 const text=raw.trim().replace(/^(?:hey )?maya[ ,]+/i,'').replace(/[.!?]+$/,'').replace(/whats\s*app|వాట్సాప్|వాట్సప్/ig,'whatsapp');
 if(!/whatsapp|వాట్సాప్|వాట్సప్/i.test(text)&&! /^(?:automatic replies stop cheyyi|stop automatic replies|ee message ki reply ivvu|ee message nunchi reminder create cheyyi)$/i.test(text))return;
 if(/^(?:stop automatic replies|automatic replies stop cheyyi|whatsapp ఆపు|(?:stop|disable|turn off) whatsapp(?: auto(?:matic)? replies)?|whatsapp (?:off|stop|take over|automatic replies stop cheyyi)|వాట్సాప్ ఆపు)$/i.test(text))return {op:'stop'};
 if(/^(?:open whatsapp|whatsapp open(?: cheyyi)?|whatsapp ఓపెన్ చేయి|వాట్సాప్ ఓపెన్ చేయి)$/i.test(text))return {op:'open'};
 const compose=/^(?:draft|write|prepare|send)(?: a)? whatsapp(?: message)? to (.+?)(?: saying | that |: |, )(.+)$/i.exec(text);
 if(compose)return {op:'compose',recipient:compose[1]!,body:compose[2]!};
 const named=/^(?:please )?(?:open|find|search for|check|read|reply to)\s+(.+?)\s+(?:on|in)\s+whatsapp\b(.*)$/i.exec(text)
   ||/^(?:open whatsapp and (?:open|find|search for)|whatsapp (?:open|find|search for))\s+(.+?)(?:\s+and\s+(.*))?$/i.exec(text)
   ||/^(?:open whatsapp(?: and)?|whatsapp(?: lo)?)\s+(?:open |find |check |search for )?(.+?)\s+(?:contact|chat|open cheyyi|open chey|ki reply)(.*)$/i.exec(text)
   ||/^(?:open|find|check) whatsapp (?:chat with |contact )?(.+?)(?:\s+and\s+(.*))?$/i.exec(text);
 if(named){
  const name=named[1]!.replace(/\s+(?:contact|chat|messages?)$/i,'').replace(/^(?:the )?(?:chat with |messages? from |contact )/i,'').trim();
  if(name&&name.length<=80&&!/[\r\n]/.test(name))return {op:'lookup' as const,name,reply:/reply|respond|draft|ivvu|రిప్లై/i.test(text)};
 }
 if(/history|replies ich|reply log/i.test(text))return {op:'history'};
 if(/remind|గుర్తు/i.test(text))return {op:'reminder'};
 if(/busy mode|always active/i.test(text))return {op:/busy/i.test(text)?'busy':'always'};
 if(/important|unread|summary|messages emaina|summari[sz]e/i.test(text))return {op:'summary'};
 if(/read|chadivi|చదువు/i.test(text))return {op:'read'};
 if(/\b(?:contact|chat with|open|find|search for|reply to)\b/i.test(text))return {op:'help'};
 if(/reply|respond|draft|రిప్లై/i.test(text))return {op:'draft'};
 return {op:'help'};
}
