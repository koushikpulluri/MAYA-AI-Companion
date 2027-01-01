import {useLayoutEffect,useRef,useState} from 'react';

export function Captions({text,small=false}:{text:string;small?:boolean}){
 const key=small?'caption.float':'caption.main';
 const min=12,max=small?24:36;
 const limit=(n:number)=>Math.min(max,Math.max(min,n));
 const [size,set]=useState(()=>{try{return limit(Number(localStorage.getItem(key))||(small?13:16))}catch{return 16}});
 const drag=useRef<{x:number;y:number;initial:number} | null>(null);
 const box=useRef<HTMLDivElement>(null);
 const sentences=text.trim().split(/(?<=[.!?。！？।])\s+(?=\S)/u);
 const latest=sentences.at(-1)||text;
 useLayoutEffect(()=>{const el=box.current;if(el)el.scrollTop=el.scrollHeight},[text,size]);
 function resize(n:number){
  const value=limit(Math.round(n));set(value);
  try{localStorage.setItem(key,String(value))}catch{}
 }
 return <div className={small?'floatText captionBox':'subtitles captionBox'} style={{fontSize:size,width:small?'94%':'min(48vw, '+Math.max(210,size*17)+'px)'}}>
  <div ref={box} dir="auto">{latest}</div>
  <button aria-label="Resize subtitles" title="Drag to resize subtitles or use the arrow keys" role="slider" aria-valuemin={min} aria-valuemax={max} aria-valuenow={size}
   onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);drag.current={x:e.clientX,y:e.clientY,initial:size}}}
   onPointerMove={e=>{const d=drag.current;if(d)resize(d.initial+(e.clientX-d.x+e.clientY-d.y)/7)}}
   onLostPointerCapture={()=>{drag.current=null}}
   onKeyDown={e=>{if(['ArrowUp','ArrowRight','ArrowDown','ArrowLeft'].includes(e.key)){e.preventDefault();resize(size+(['ArrowUp','ArrowRight'].includes(e.key)?1:-1))}}}>
   <svg viewBox="0 0 18 18" aria-hidden="true"><path d="M3 15 15 3M9 15l6-6" stroke="currentColor" strokeWidth="2"/></svg>
  </button>
 </div>
}
