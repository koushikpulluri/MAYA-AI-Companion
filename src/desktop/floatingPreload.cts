import {ipcRenderer,contextBridge} from 'electron';
contextBridge.exposeInMainWorld('companion',{
  command:(op:string)=>ipcRenderer.send('companion-command',op),
  listen:(cb:(v:unknown)=>void)=>{
    let cache:unknown;
    ipcRenderer.on('companion-state',(_,value)=>{cache=value;cb(cache)});
    ipcRenderer.send('companion-command','ready');
  }
});
