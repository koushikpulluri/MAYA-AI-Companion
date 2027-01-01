import {useEffect,useRef,useState} from 'react';
import {clipStore,keyGreen,release,roles,videoElement,type Clip,type Motion} from './motion';

export function VideoAvatar({second,motion,zoom=100,suspended=false}:{second:boolean;motion:Motion;zoom?:number;suspended?:boolean}){
  const ref=useRef<HTMLCanvasElement>(null);
  const [status,setStatus]=useState('loading');
  const scale=useRef(1);scale.current=(second?1.15:1)*zoom/100;
  const control=useRef<((mode:Motion,paused:boolean)=>void)|null>(null);
  useEffect(()=>{
    const canvas=ref.current!,ctx=canvas.getContext('2d')!;
    let width=720,layout=0;
    const resize=()=>{layout=0};
    const observer=new ResizeObserver(resize);observer.observe(canvas);
    window.addEventListener('resize',resize);
    const layer=()=>{const c=document.createElement('canvas');c.width=c.height=width;return c};
    const frame=layer(),prev=layer(),paint=frame.getContext('2d',{willReadFrequently:true})!;
    const clips=new Map<Clip,HTMLVideoElement>(),urls:string[]=[];
    let dead=false,mode:Motion='idle',paused=false,current:HTMLVideoElement|undefined;
    let lastTime=0,generation=0;
    let callback=0,raf=0,start=0,visible=false,blend=false;
    setStatus('loading');
    function stop(){
      generation++;
      cancelAnimationFrame(raf);
      current?.cancelVideoFrameCallback(callback);
      current?.pause();
    }
    function fail(){
      if(dead)return;
      dead=true;stop();setStatus('Avatar video unavailable. Choose another avatar in Settings.');
    }
    function draw(){
      if(dead)return;
      const t=blend?Math.min(1,(performance.now()-start)/(second?260:190)):1;
      ctx.clearRect(0,0,width,width);
      if(t<1){
        ctx.globalAlpha=1-t;ctx.drawImage(prev,0,0);
        ctx.globalCompositeOperation='lighter';
      }
      ctx.globalAlpha=t;ctx.drawImage(frame,0,0);
      ctx.globalCompositeOperation='source-over';ctx.globalAlpha=1;
      if(t<1)raf=requestAnimationFrame(draw);
      else blend=false;
    }
    function render(){
      const v=current;
      if(dead||!v||paused||document.hidden)return;
      try{
        if(visible&&v.currentTime+.3<lastTime)beginBlend();
        lastTime=v.currentTime;
        // Reallocate only when the displayed size crosses a bucket, never on every frame.
        if(!layout)layout=Math.min(canvas.clientWidth,canvas.clientHeight)||720;
        const target=Math.max(320,Math.min(720,Math.ceil(layout*devicePixelRatio*scale.current/64)*64));
        if(target!==width){
          width=target;
          for(const c of [frame,prev,canvas])c.width=c.height=width;
          blend=false;
        }
        const h=v.videoHeight;
        paint.drawImage(v,(v.videoWidth-h)/2,0,h,h,0,0,width,width);
        const image=paint.getImageData(0,0,width,width);
        keyGreen(image.data);paint.putImageData(image,0,0);
        if(blend&&!start)start=performance.now();
        cancelAnimationFrame(raf);draw();
        if(!visible){visible=true;setStatus('ready')}

        callback=v.requestVideoFrameCallback(render);
      }catch{fail()}
    }
    function beginBlend(){
      blend=visible;start=0;
      if(blend){
        const p=prev.getContext('2d')!;
        p.clearRect(0,0,width,width);p.drawImage(canvas,0,0);
      }
    }
    function sync(){
      if(paused||document.hidden||dead){stop();return}
      const next=clips.get(mode==='idle'||(second&&mode==='working')?'listening':mode);
      if(!next)return;
      if(current===next&&!next.paused)return;
      stop();
      if(next.error)return fail();
      canvas.dataset.clip=next.src.split('/').pop()||'';
      beginBlend();lastTime=0;
      if(next!==current)next.currentTime=0;
      current=next;
      callback=next.requestVideoFrameCallback(render);
      const ticket=generation;
      next.play().catch(()=>{if(ticket===generation&&!dead)fail()});
    }
    control.current=(m,p)=>{mode=m;paused=p;sync()};
    document.addEventListener('visibilitychange',sync);
    Promise.all(roles.map(async role=>{
      if(second&&role==='working')return;
      const file=second?undefined:await clipStore(role).catch(()=>undefined);
      if(dead)return;
      const v=videoElement();
      clips.set(role,v);v.loop=true;v.preload='none';
      v.onerror=()=>{if(current===v)fail()};
      if(dead)return;
      if(file){const url=URL.createObjectURL(file);urls.push(url);v.src=url}
      else v.src='./clips/'+(second?'avatar2/':'')+role+'.webm';
    })).then(()=>{if(!dead)sync()}).catch(fail);
    return ()=>{
      dead=true;control.current=null;stop();
      observer.disconnect();window.removeEventListener('resize',resize);
      document.removeEventListener('visibilitychange',sync);
      clips.forEach(release);urls.forEach(url=>URL.revokeObjectURL(url));
    };
  },[second]);
  useEffect(()=>control.current?.(motion,suspended),[motion,second,suspended]);
  const style={transform:'scale('+(second?1.15:1)*zoom/100+')'};
  return <>
    <canvas hidden={status!=='ready'} className="clip" data-avatar={second?2:1} ref={ref} width={720} height={720} style={style} data-motion={motion}
      data-ready={status==='ready'} aria-label={'MAYA '+motion}/>
    {status!=='ready'&&status!=='loading'&&<small role="alert">{status}</small>}
  </>;
}
