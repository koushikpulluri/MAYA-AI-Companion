import {useEffect,useState} from 'react';
import type {Selection} from '../desktop/avatar.cjs';
type Kind=Selection['kind'];
export function useAvatar(reset:()=>void){
  const [model,set]=useState<Kind>(),[busy,pending]=useState(false),[message,notice]=useState('');
  const [favourite,fav]=useState<Kind|undefined>(()=>{const k=localStorage.getItem('maya.favourite');return k==='video'||k==='video2'?k:undefined});
  function heart(kind:Kind){
    if(favourite===kind){localStorage.removeItem('maya.favourite');fav(undefined)}
    else{localStorage.setItem('maya.favourite',kind);fav(kind)}
  }
  useEffect(()=>{
    let active=true;
    window.maya.avatar().then(v=>{if(active)set(favourite??(v.kind==='video2'?'video2':'video'))})
      .catch(()=>{if(active){set('video');notice('Could not load your selection.')}});
    return ()=>{active=false};
  },[]);
  async function choose(kind:Kind){
    if(busy||kind===model)return;
    pending(true);
    try{await window.maya.avatar({kind});set(kind);reset();notice('')}
    catch{notice('Could not save your selection. Please try again.')}
    finally{pending(false)}
  }
  return {model,busy,message,choose,heart,favourite};
}
export function Character({avatar}: {avatar:ReturnType<typeof useAvatar>}){
  return <section className="avatarChoice">
    <h3>Choose your avatar</h3>
    <div role="group" aria-label="Avatar">{(['video','video2'] as const).map((kind,i)=>
      <button key={kind} disabled={!avatar.model||avatar.busy} aria-pressed={avatar.model===kind}
        onClick={()=>avatar.choose(kind)}>Avatar {i+1}</button>)}</div>
    <div className="hearts">{(['video','video2'] as const).map((kind,i)=><button key={kind} aria-label={'Favourite Avatar '+(i+1)} aria-pressed={avatar.favourite===kind} onClick={()=>avatar.heart(kind)}>{avatar.favourite===kind?'\u2665 Favourite':'\u2661 Favourite'}</button>)}</div>
    <p>{avatar.favourite?'Your favourite opens at startup. Switch freely for this session.':'The last avatar you choose opens at startup.'}</p>
    {avatar.message&&<p role="alert">{avatar.message}</p>}
  </section>
}
