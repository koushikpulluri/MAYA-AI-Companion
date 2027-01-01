// Build the offline Windows package exclusively from the audited app and pinned local runtime.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const run=(file,args,opts={})=>require('node:child_process').execFileSync(file,args,{stdio:'inherit',windowsHide:true,...opts});
process.chdir(path.resolve(__dirname,'..'));
const pkg=require('../package.json');
if(process.platform!=='win32'||process.arch!=='x64'||pkg.version!=='0.8.7-beta.2')throw Error('Expected Windows x64 and MAYA 8.7.1 beta');
run(process.execPath,['tools/privacy-audit.cjs']);
const runtime='node_modules/electron/dist/';
if(fs.readFileSync(runtime+'version','utf8').trim().replace(/^v/,'')!==pkg.devDependencies.electron)throw Error('Electron version mismatch');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'maya-pack-')),stage=path.join(tmp,'payload'),app='resources/app/';
const file=path.resolve('release/MAYA-Setup-8.7.1-Beta-x64.exe');
const compiler=path.join(process.env.SystemRoot,'Microsoft.NET/Framework64/v4.0.30319/csc.exe');
const zip=path.join(tmp,'app.zip'),manifest=path.join(tmp,'files.txt');
function copy(source,target){
 if(!fs.lstatSync(source).isFile())throw Error('Unexpected package entry '+source);
 const dest=path.join(stage,target);
 fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(source,dest);
}
function compile(dest,flags){
 run(compiler,['/nologo','/target:winexe','/platform:x64','/win32icon:'+path.resolve('public/avatar1.ico'),
 '/r:System.IO.Compression.dll','/r:System.IO.Compression.FileSystem.dll','/r:System.Windows.Forms.dll','/r:Microsoft.CSharp.dll',
 '/out:'+dest,...flags,path.resolve('tools/Setup.cs')]);
}
const hash=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
try{
 for(const f of 'chrome_100_percent.pak chrome_200_percent.pak d3dcompiler_47.dll dxcompiler.dll dxil.dll ffmpeg.dll icudtl.dat libEGL.dll libGLESv2.dll LICENSE LICENSES.chromium.html resources.pak snapshot_blob.bin v8_context_snapshot.bin version vk_swiftshader_icd.json vk_swiftshader.dll vulkan-1.dll'.split(' '))copy(runtime+f,f);
 copy(runtime+'electron.exe','MAYA.exe');
 for(const f of fs.readdirSync(runtime+'locales'))if(/^[\w-]+\.pak$/.test(f))copy(runtime+'locales/'+f,'locales/'+f);
 fs.cpSync('dist',path.join(stage,app,'dist'),{recursive:true});
 for(const f of ['tools/desktop.ps1','tools/browser.ps1','tools/Controls.cs','tools/ocr.ps1','tools/chrome-host.cjs','chrome/manifest.json','chrome/worker.js'])copy(f,app+f);
 for(const name of ['react','react-dom','scheduler'])copy('node_modules/'+name+'/LICENSE',app+'licenses/'+name+'.txt');
 fs.writeFileSync(path.join(stage,app,'package.json'),JSON.stringify({name:pkg.name,productName:'MAYA',version:pkg.version,main:pkg.main}));
 function hashes(){
  return fs.readdirSync(stage,{recursive:true}).filter(f=>fs.statSync(path.join(stage,f)).isFile()).map(f=>hash(path.join(stage,f))+' '+f).join('\n');
 }
 fs.writeFileSync(manifest,hashes());
 compile(path.join(stage,'Uninstall.exe'),['/define:REMOVE','/resource:'+manifest+',files']);
 fs.writeFileSync(manifest,hashes());
 run(path.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe'),['-NoProfile','-NonInteractive','-Command',
 "$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::CreateFromDirectory($env:STAGE,$env:ARCHIVE,[IO.Compression.CompressionLevel]::Fastest,$false)"],{env:{...process.env,STAGE:stage,ARCHIVE:zip}});
 const out=path.join(tmp,'Package.exe');
 compile(out,['/resource:'+zip+',payload','/resource:'+manifest+',files']);
 run(out,['--verify']);
 fs.mkdirSync('release',{recursive:true});
 fs.copyFileSync(out,file);
 if(hash(file)!==hash(out))throw Error('Copy failed');
 console.log('Verified installer',file,fs.statSync(file).size,hash(file));
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
