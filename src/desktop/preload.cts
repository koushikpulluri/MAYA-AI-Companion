import { contextBridge, ipcRenderer } from 'electron';
contextBridge.exposeInMainWorld('maya', {
  erase:(scope:string)=>ipcRenderer.invoke('maya:erase',scope),
  desk:(a:unknown)=>ipcRenderer.invoke('maya:desk',a),
  onDesk:(cb:(command:unknown)=>void)=>{
   const receive=(_:Electron.IpcRendererEvent,command:unknown)=>cb(command);
   ipcRenderer.on('maya:desk-event',receive);
   return ()=>ipcRenderer.removeListener('maya:desk-event',receive);
  },
  startup:(value?:boolean)=>ipcRenderer.invoke('maya:startup',value),
  whatsapp:(a:unknown)=>ipcRenderer.invoke('maya:whatsapp',a),
  onWhatsApp:(cb:(s:unknown,text?:string)=>void)=>{
    const listener=(_:Electron.IpcRendererEvent,s:unknown,text?:string)=>cb(s,text);
    ipcRenderer.on('maya:wa-state',listener);
    return ()=>ipcRenderer.removeListener('maya:wa-state',listener);
  },
  study:(a:unknown)=>ipcRenderer.invoke('maya:study',a),
  planner:(a:unknown)=>ipcRenderer.invoke('maya:planner',a),
  auto:(a:unknown)=>ipcRenderer.invoke('maya:auto',a),
  screen:(action:unknown)=>ipcRenderer.invoke('maya:screen',action),
  check: () => ipcRenderer.invoke('maya:check'),
  theme: (choice?: string) => ipcRenderer.invoke('maya:theme',choice),
  microphone: (enabled:boolean) => ipcRenderer.invoke('maya:microphone',enabled),
  preferences:(value?:unknown)=>ipcRenderer.invoke('maya:preferences',value),
  live:(op:string,id:string,data?:unknown)=>ipcRenderer.invoke('maya:live',op,id,data),
  listen:(callback:(id:string,event:unknown)=>void)=>{
    const listener=(_:Electron.IpcRendererEvent,id:string,event:unknown)=>callback(id,event);
    ipcRenderer.on('maya:voice',listener);
    return ()=>ipcRenderer.removeListener('maya:voice',listener);
  },
  talk:(value?:unknown)=>ipcRenderer.invoke('maya:talk',value),
  wake:(value?:unknown)=>ipcRenderer.invoke('maya:wake',value),
  background:(mode:string)=>ipcRenderer.invoke('maya:background',mode),
  halt:(callback:()=>void)=>{
    const stop=()=>callback();
    ipcRenderer.on('maya:halt',stop);
    return ()=>ipcRenderer.removeListener('maya:halt',stop);
  },
  memoryNote:(callback:(text:string)=>void)=>{
    const notify=(_:Electron.IpcRendererEvent,text:string)=>callback(text);
    ipcRenderer.on('maya:memory-note',notify);
    return ()=>ipcRenderer.removeListener('maya:memory-note',notify);
  },
  memories:(action:unknown)=>ipcRenderer.invoke('maya:memories',action),
  avatar:(value?:unknown)=>ipcRenderer.invoke('maya:avatar',value),
  profiles: (action:unknown) => ipcRenderer.invoke('maya:profiles',action)
});
