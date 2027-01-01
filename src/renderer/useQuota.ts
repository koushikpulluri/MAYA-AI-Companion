import {useEffect,useState} from 'react';
import {usage} from './exchange';

export function useQuota(profile=''){
  const [,tick]=useState(0);
  const {wait,attempts}=usage(profile);
  useEffect(()=>{
    if(!wait)return;
    const timer=setTimeout(()=>tick(n=>n+1),1000);
    return ()=>clearTimeout(timer);
  },[wait,profile]);
  const delay=wait>=3600?Math.floor(wait/3600)+'h '+Math.floor(wait%3600/60)+'m':wait<60?wait+'s':Math.floor(wait/60)+'m '+wait%60+'s';
  return {wait,caption:wait?'Local retry pause: '+delay:'Live requests from MAYA since launch: '+attempts};
}
