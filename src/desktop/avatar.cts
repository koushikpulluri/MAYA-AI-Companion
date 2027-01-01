import {readFileSync,writeFileSync,renameSync,statSync,rmSync} from 'node:fs';
import {join} from 'node:path';

export type Selection={kind:'video'|'video2'};
export function avatarStore(folder:string){
  // Keep older imported model data intact when upgrading.
  const path=join(folder,'character-choice.txt');
  return (v?:Selection):Selection|undefined=>{
    if(v===undefined){
      try{
        if(statSync(path).size<=8&&readFileSync(path,'utf8').trim()==='video2')return {kind:'video2'};
      }catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return {kind:'video2'};throw Error('Cannot read avatar choice')}
      return {kind:'video'};
    }
    if(!v||!['video','video2'].includes(v.kind)||Object.keys(v).length!==1)throw Error('Invalid avatar choice');
    try{
      writeFileSync(path+'.tmp',v.kind);
      renameSync(path+'.tmp',path);
    }finally{rmSync(path+'.tmp',{force:true})}
  };
}
