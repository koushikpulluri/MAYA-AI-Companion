import {useEffect,useState} from 'react';
import {Captions} from './Captions';
import {VideoAvatar} from './VideoAvatar';
import {motionFor} from './motion';
type View={size?:number;min?:boolean;max?:boolean;due:number;sharing:boolean;second:boolean;phase:string;caption:string;face:boolean;subtitle:boolean;muted:boolean;busy:boolean};
declare global{interface Window{companion:{listen(cb:(v:View)=>void):void;command(op:string):void}}}
export function Companion(){
 const [v,set]=useState<View>();
 useEffect(()=>{
   document.documentElement.classList.add('companionMode');
   window.companion.listen(set);
   let pass=false;
   const move=(e:MouseEvent)=>{
    const el=document.elementFromPoint(e.clientX,e.clientY);
    const through=!el?.closest('.floatZoom,.companionControls,.grip,.figure,.sizeHandle,.captionBox,.floatAlarm');
    if(through!==pass){pass=through;window.companion.command(pass?'pass':'catch')}
   };
   window.addEventListener('mousemove',move);
   return ()=>window.removeEventListener('mousemove',move);
 },[]);
 if(!v)return null;
 const button=(op:string,label:string)=> <button onClick={()=>window.companion.command(op)}>{label}</button>;
 return <div className={'satellite '+(v.face?'round':'')}>
  <div className="floatBar"><div className="grip" title="Double-click to switch portrait size" onDoubleClick={()=>window.companion.command('face')}>⠿ MAYA · {v.muted?'Muted':v.phase}</div>
   <div className="floatZoom" role="group" aria-label="Avatar size">
    <button disabled={v.min} aria-label="Decrease avatar size" title="Smaller" onClick={()=>window.companion.command('shrink')}>−</button>
    <button aria-label="Reset avatar size" title="Reset to default size" onClick={()=>window.companion.command('defaultSize')}>{v.size??100}%</button>
    <button disabled={v.max} aria-label="Increase avatar size" title="Larger" onClick={()=>window.companion.command('grow')}>+</button>
   </div>
  </div>
  {v.due>0&&<div className="floatAlarm">{button('planner',v.due+' due · Review')}</div>}
  <div className="figure"><VideoAvatar second={v.second} motion={motionFor(v.phase,v.phase==='Working')}/></div>
  {v.caption&&v.subtitle&&<Captions small text={v.caption}/>}
  <div className="companionControls">
   {button('talk',v.busy?'End':'Talk')}{button('mic',v.muted?'Unmute':'Mic')}{button('screen',v.sharing?'Stop share':'Screen')}
   {button('subtitles',v.subtitle?'CC on':'CC off')}{button('stop','Stop')}{button('restore','Restore')}
  </div>
 </div>
}
