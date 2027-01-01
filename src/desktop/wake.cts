import {readFileSync,writeFileSync,renameSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import type {SafeStorage} from 'electron';

export type WakeConfig={phrase:string;sensitivity:number;templates:number[][][]};
export function validWake(x:unknown):x is WakeConfig{
  const v=x as WakeConfig;
  return !!v && Object.keys(v).length===3 && typeof v.phrase==='string' &&
    /^[\p{L}\p{M}\p{N} '-]{2,48}$/u.test(v.phrase) && v.phrase.trim().length>=2 &&
    Number.isInteger(v.sensitivity) && v.sensitivity>=0 && v.sensitivity<=100 &&
    Array.isArray(v.templates) && v.templates.length===3 &&
    v.templates.every(t=>Array.isArray(t) && t.length>=12 && t.length<=150 &&
      t.every(r=>Array.isArray(r) && r.length===12 && r.every(n=>Number.isFinite(n)&&Math.abs(n)<=1)));
}

export function wakeStore(folder:string,cipher:Pick<SafeStorage,'encryptString'|'decryptString'|'isEncryptionAvailable'>){
  const file=join(folder,'wake.bin');
  return (value?:unknown):WakeConfig|null=>{
    if(value===null){rmSync(file,{force:true});return null}
    if(value===undefined){
      let bytes:Buffer;
      try{bytes=readFileSync(file)}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return null;throw e}
      const config=JSON.parse(cipher.decryptString(bytes));
      if(!validWake(config))throw Error('Invalid saved wake phrase');
      return config;
    }
    if(!validWake(value) || !cipher.isEncryptionAvailable())throw Error('Cannot save wake settings');
    try{
      writeFileSync(file+'.tmp',cipher.encryptString(JSON.stringify(value)));
      renameSync(file+'.tmp',file);
    }finally{rmSync(file+'.tmp',{force:true})}
    return value;
  };
}
