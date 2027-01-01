import {createServer,type Server,type Socket} from 'node:net';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import * as fs from 'node:fs';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {check,type Step} from './actions.cjs';
const host='com.maya.companion';
const origin='chrome-extension://mmalceagnndmphgflokchmoienmpbnod/';
const registry='HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts\\'+host;
const reg=join(process.env.SystemRoot||'C:\\Windows','System32','reg.exe');
export class ChromeBridge{
 private server?:Server;
 private peer?:Socket;
 private reply?:(v:any)=>void;
 constructor(private dir:string){}
 get online(){return !!this.peer&&!this.peer.destroyed}
 async install(remove=false){
   check(this.dir);
   if(remove){
     this.close();
     await promisify(execFile)(reg,['delete',registry,'/f'],{windowsHide:true});
     for(const name of ['session.json','host.cjs','host.json','host.cmd'])fs.rmSync(join(this.dir,name),{force:true});return;
   }
   const node=join(process.env.ProgramFiles||'C:\\Program Files','nodejs','node.exe');
   check(fs.existsSync(node)&&!/[%"!\r\n]/.test(this.dir+node),'Install Node.js in Program Files first.');
   fs.mkdirSync(this.dir,{recursive:true});
   const cmd=join(this.dir,'host.cmd'),json=join(this.dir,'host.json');
   fs.copyFileSync(join(__dirname,'../../tools/chrome-host.cjs'),join(this.dir,'host.cjs'));
   fs.writeFileSync(cmd,'@echo off\r\n"'+node+'" "%~dp0host.cjs" "%~1"\r\n');
   fs.writeFileSync(json,JSON.stringify({name:host,description:'MAYA desktop link',type:'stdio',path:cmd,allowed_origins:[origin]}));
   await promisify(execFile)(reg,['add',registry,'/ve','/t','REG_SZ','/d',json,'/f'],{windowsHide:true});
   this.listen();
 }
 listen(){
   if(!this.dir||this.server||!fs.existsSync(join(this.dir,'host.json')))return;
   const pipe='\\\\.\\pipe\\maya-'+randomUUID(),token=randomUUID();
   const server=this.server=createServer(s=>{
     let buf='';
     s.setTimeout(3000,()=>s.destroy());s.on('error',()=>s.destroy());
     s.on('close',()=>{if(this.peer===s){this.peer=undefined;this.reply?.({error:'Chrome disconnected.'})}});
     s.setEncoding('utf8').on('data',data=>{
       buf+=data;if(buf.length>131072)return s.destroy();
       while(buf.includes('\n')){
         const i=buf.indexOf('\n');let msg;
         try{msg=JSON.parse(buf.slice(0,i))}catch{return s.destroy()}
         buf=buf.slice(i+1);
         if(this.peer!==s){
           if(!msg||msg.token!==token||this.peer||this.server!==server)return s.destroy();
           s.setTimeout(0);this.peer=s;s.write('{"ready":true}\n');
         }else if(msg&&typeof msg.id==='string')this.reply?.(msg);
       }
     });
   });
   server.on('error',()=>{if(this.server===server)this.close()});
   server.listen(pipe,()=>{if(this.server===server)try{fs.writeFileSync(join(this.dir,'session.json'),JSON.stringify({pipe,token}))}catch{this.close()}});
 }
 close(){this.peer?.destroy();this.peer=undefined;this.reply?.({error:'Link closed.'});const active=this.server;this.server?.close();this.server=undefined;if(active&&this.dir)try{fs.rmSync(join(this.dir,'session.json'),{force:true})}catch{/* A closed pipe can no longer accept the expired token. */}}
 send(step:Step,background:boolean,signal:AbortSignal,url?:string){
   signal.throwIfAborted();
   check(this.online&&!this.reply,'Connect the MAYA Chrome extension first.');
   const peer=this.peer!,id=randomUUID();
   return new Promise<string>((resolve,reject)=>{
     const stop=()=>{peer.write(JSON.stringify({cancel:id})+'\n');finish({error:signal.aborted?'Stopped.':'Chrome took too long. Check the tab.'})};
     const timer=setTimeout(stop,18000);
     const finish=(v:any)=>{
       if(v.id&&v.id!==id)return;
       clearTimeout(timer);this.reply=undefined;signal.removeEventListener('abort',stop);
       if(v.error||typeof v.text!=='string')reject(Error(String(v.error||'Invalid Chrome result.').slice(0,180)));
       else resolve(v.text.slice(0,3500));
     };
     this.reply=finish;signal.addEventListener('abort',stop,{once:true});
     peer.write(JSON.stringify({id,step,url,background})+'\n');
   });
 }
}
