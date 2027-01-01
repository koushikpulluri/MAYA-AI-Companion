import {desktopCapturer,type BrowserWindow,type Session,type DesktopCapturerSource} from 'electron';
import {randomUUID} from 'node:crypto';

export type Source={display?:string;id:string;name:string;thumb:Uint8Array};
export type DisplayRequest={op:'assist'|'pauseAssist'|'camera'|'background'|'foreground'}|{op:'grab';task?:number}|{op:'list';kind:'screen'|'window'}|{op:'select';id:string}|{op:'stop'}|
  {op:'frame';task?:number;jpeg:string;question?:string};
export type ScreenReply=Source[]|boolean|Uint8Array;
export function validFrame(data:unknown):data is string{
  if(typeof data!=='string'||data.length<16||data.length>900000||data.length%4||
    !data.startsWith('/9j/')||!/^[a-zA-Z0-9+/]+={0,2}$/.test(data))return false;
  const bytes=Buffer.from(data,'base64');
  return bytes.at(-2)===255&&bytes.at(-1)===217;
}
export function screenGate(win:BrowserWindow,session:Session,trusted:string,floating=()=>false){
  const sources=new Map<string,DesktopCapturerSource>();
  let selected:DesktopCapturerSource|undefined,until=0,generation=0,granted=false,last=0;
  let background=false;
  function stop(){
    background=false;
    generation++;sources.clear();selected=undefined;granted=false;until=0;last=0;
  }
  session.setDisplayMediaRequestHandler((_req,reply)=>reply({}));
  async function grab(){
    const source=selected,epoch=generation;
    if(!source||(win.isMinimized()&&!background&&!floating()))return false;
    const kind=source.id.startsWith('screen:')?'screen':'window';
    const all=await desktopCapturer.getSources({types:[kind],thumbnailSize:{width:1920,height:1080},fetchWindowIcons:false});
    if(epoch!==generation||(win.isMinimized()&&!background&&!floating()))return false;
    const current=all.find(x=>x.id===source.id&&x.display_id===source.display_id);
    if(!current||current.thumbnail.isEmpty())return false;
    granted=true;
    return current.thumbnail.toJPEG(94);
  }
  async function list(kind:'screen'|'window'):Promise<Source[]>{
    stop();
    if(kind!=='window'&&kind!=='screen')return [];
    const epoch=generation;
    const all=await desktopCapturer.getSources({types:[kind],thumbnailSize:{width:360,height:204},fetchWindowIcons:false});
    if(epoch!==generation)return [];
    until=Date.now()+120000;
    return all.filter(item=>item.id.split(':').slice(0,2).join(':')!==win.getMediaSourceId().split(':').slice(0,2).join(':')).map((item,i)=>{
      const id=randomUUID();sources.set(id,item);
      return {id,...(kind==='screen'&&item.display_id?{display:item.display_id}:{}),name:kind==='screen'?'Screen '+(i+1):item.name.slice(0,160),thumb:item.thumbnail.isEmpty()?new Uint8Array():item.thumbnail.toJPEG(78)};
    });
  }
  function select(id:string){
    const source=sources.get(id);
    if(!source||Date.now()>until)return false;
    selected=source;sources.clear();until=Date.now()+4000;
    return true;
  }
  function permit(jpeg:unknown){
    if(!granted||(win.isMinimized()&&!background&&!floating())||!validFrame(jpeg)||Date.now()-last<1000)return false;
    last=Date.now();return true;
  }
  function once(jpeg:string){
    const epoch=generation;
    let data:string|undefined=jpeg;
    return ()=>{const result=epoch===generation?data:undefined;data=undefined;return result};
  }
  return {sharing:()=>granted,canAssist:()=>granted&&!!selected?.id.startsWith('screen:'),camera(){stop();granted=true},background(value:boolean){background=value&&!!selected&&granted;return background},grab,list,select,stop,permit,once};
}
