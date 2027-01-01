import {useLayoutEffect,useRef,useState,type PointerEvent,type KeyboardEvent} from 'react';

type Box={x:number;y:number;width:number};
const key='maya.composer.v1';
function read():Box|null{
 try{
  const v=JSON.parse(localStorage.getItem(key)||'null');
  if(v&&[v.x,v.y,v.width].every(Number.isFinite))return v;
 }catch{}
 return null;
}
export function useComposer(sharing:boolean){
 const ref=useRef<HTMLDivElement>(null);
 const saved=useRef<Box|null>(null);
 const held=useRef<{id:number;start:Box;x:number;y:number;resize:boolean}|null>(null);
 function place(request:Box|null,commit=false){
  const el=ref.current,main=el?.parentElement;
  if(!el||!main)return;
  const w=main.clientWidth,h=main.clientHeight;
  const share=main.querySelector<HTMLElement>('.sharingBar');
  const top=Math.min(Math.max(58,share?share.offsetTop+share.offsetHeight+8:0),Math.max(8,h-145));
  const end=Math.max(top,h-el.offsetHeight-80);
  const width=Math.min(w-24,Math.max(200,request?.width??Math.min(455,w*.44)));
  const x=Math.max(12,Math.min(w-width-12,request?.x??w-width-Math.min(36,Math.max(12,w*.02))));
  const y=Math.min(end,Math.max(top,request?.y??h*.77-el.offsetHeight/2));
  Object.assign(el.style,{left:x+'px',top:y+'px',width:width+'px'});
  const mic=main.querySelector<HTMLElement>('#talk');
  if(mic){
   const center=Math.round((h-mic.offsetHeight)*(w<=820||h<=576 ? .35 : .46));
   const clearance=mic.offsetHeight+10;
   const conflict=x+width>mic.offsetLeft-10&&y<center+clearance&&y+el.offsetHeight>center-10;
   mic.style.top=(conflict?(y>center?y-clearance:y+el.offsetHeight+10):center)+'px';
  }
  if(commit){
   saved.current=request?{x,y,width}:null;
   try{if(request)localStorage.setItem(key,JSON.stringify(saved.current));else localStorage.removeItem(key)}catch{}
  }
 }
 useLayoutEffect(()=>{
  const main=ref.current!.parentElement!;
  saved.current=read();
  const draw=()=>place(saved.current);
  draw();
  const observer=new ResizeObserver(draw);
  observer.observe(main);
  const bar=main.querySelector('.sharingBar');
  if(bar)observer.observe(bar);
  return ()=>observer.disconnect();
 },[sharing]);
 function box(){const el=ref.current!;return {x:el.offsetLeft,y:el.offsetTop,width:el.offsetWidth}}
 function change(b:Box,dx:number,dy:number,resize:boolean,commit=false){
  // Grow towards the left when the right edge reaches the window.
  place(resize?{...b,width:b.width+dx}:{...b,x:b.x+dx,y:b.y+dy},commit);
 }
 function handle(resize:boolean){
  return {
   onPointerDown(e:PointerEvent<HTMLButtonElement>){
    if(e.button!==0||held.current)return;
    e.currentTarget.setPointerCapture(e.pointerId);
    held.current={id:e.pointerId,start:box(),x:e.clientX,y:e.clientY,resize};
   },
   onPointerMove(e:PointerEvent<HTMLButtonElement>){
    const d=held.current;
    if(d?.id===e.pointerId)change(d.start,e.clientX-d.x,e.clientY-d.y,d.resize);
   },
   onLostPointerCapture(e:PointerEvent<HTMLButtonElement>){
    if(held.current?.id===e.pointerId){held.current=null;place(box(),true)}
   },
   onKeyDown(e:KeyboardEvent<HTMLButtonElement>){
    if(e.key==='Home'){place(null,true);return}
    if(!e.key.startsWith('Arrow'))return;
    e.preventDefault();
    const step=e.shiftKey?32:8;
    change(box(),e.key==='ArrowLeft'?-step:e.key==='ArrowRight'?step:0,e.key==='ArrowUp'?-step:e.key==='ArrowDown'?step:0,resize,true);
   }
  };
 }
 return {ref,handle,reset:()=>place(null,true)};
}

const steps=[
 ['.composer','Write to MAYA','Type here and press Enter or click the arrow. Drag the dots to move the bar. Drag the right edge to resize it.'],
 ['#talk','Talk hands-free','Choose Talk to start and End to finish. Mute mic at the bottom left pauses your microphone. Unmute mic lets you continue.'],
 ['header nav button:nth-child(2)','Share your screen','Choose a screen or window to share. Keep private details hidden and stop sharing when you’re done.'],
 ['header nav','Your tools','Open Memories to manage saved details, Planner for reminders and notes, or WhatsApp to connect your account.'],
 ['.camera','Keep MAYA nearby','Click Float for a smaller companion. In Settings › General you can replay this tour or reset the message bar.']
] as const;
export function Tour({finish}:{finish:()=>void}){
 const [index,show]=useState(0);
 const dialog=useRef<HTMLDialogElement>(null);
 const [target,title,text]=steps[index]!;
 useLayoutEffect(()=>{
  const el=dialog.current!;
  el.showModal();
  return ()=>el.close();
 },[]);
 useLayoutEffect(()=>{
  const el=dialog.current!,ring=el.querySelector<HTMLElement>('.tourRing')!,card=el.querySelector<HTMLElement>('article')!;
  const node=document.querySelector(target)!;
  function align(){
   const r=node.getBoundingClientRect(),w=card.offsetWidth;
   Object.assign(ring.style,{top:r.top-4+'px',left:r.left-4+'px',width:r.width+8+'px',height:r.height+8+'px'});
   const below=innerHeight-r.bottom>r.top;
   Object.assign(card.style,{left:Math.max(10,Math.min(innerWidth-w-10,r.left+(r.width-w)/2))+'px',
     top:below?r.bottom+14+'px':'auto',bottom:below?'auto':innerHeight-r.top+14+'px',
     maxHeight:Math.max(100,(below?innerHeight-r.bottom:r.top)-24)+'px'});
   card.scrollTop=0;
  }
  align();
  const observer=new ResizeObserver(align);observer.observe(node);observer.observe(document.body);
  window.addEventListener('resize',align);
  return ()=>{observer.disconnect();window.removeEventListener('resize',align)};
 },[target]);
 return <dialog className="mayaTour" ref={dialog} aria-labelledby="tourTitle" onCancel={e=>{e.preventDefault();finish()}}>
  <div className="tourRing"/>
  <article>
   <div aria-live="polite"><small>MAYA  /  {index+1} of {steps.length}</small>
    <h2 id="tourTitle">{title}</h2><p>{text}</p></div>
   <div className="tourActions">
    <button onClick={finish}>Skip tour</button>
    {index>0&&<button onClick={()=>show(index-1)}>Back</button>}
    <button className="primary" onClick={()=>index===steps.length-1?finish():show(index+1)}>{index===steps.length-1?'Done':'Next'}</button>
   </div>
  </article>
 </dialog>;
}
