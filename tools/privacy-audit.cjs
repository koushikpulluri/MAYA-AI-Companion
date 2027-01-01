// Read-only checks. Never print a matched key or private text.
const fs=require('node:fs'),path=require('node:path');
function inspect(root){
 const findings=[];
 const assets=new Set(['alert.css','alert.html','avatar1.ico','avatar1.png','index.html','maya.png','maya32.webp','voice-frame.js']);
 function walk(dir){
  for(const file of fs.readdirSync(dir,{withFileTypes:true})){
   const full=path.join(dir,file.name),relative=path.relative(root,full).split(path.sep).join('/');
   if(file.isDirectory()&&['assets','desktop','clips','clips/avatar2'].includes(relative)){walk(full);continue}
   if(!file.isFile()||!(assets.has(relative)||/^assets\/index-[\w-]+\.(js|css)$/.test(relative)||
      /^desktop\/[\w-]+\.cjs$/.test(relative)&&fs.existsSync(path.join(__dirname,'../src',relative.replace(/\.cjs$/,'.cts')))||
      /^clips\/(avatar2\/)?(listening|working|speaking)\.webm$/.test(relative))){
    findings.push('Unexpected file or link in application output');continue;
   }
   if(/\.(?:js|cjs|css|html)$/.test(relative)){
    const s=fs.readFileSync(full,'utf8');
    if(/AIza[\w-]{35}|-----BEGIN (?:RSA |EC )?PRIVATE KEY-----|[a-z]:[\\/]+users[\\/]+[^\\/]+[\\/]|(?:koushik|kaushik|కౌశిక్|కౌశిక)|[\w.+-]+@(?:gmail|outlook|yahoo)\.com/i.test(s))
     findings.push('Possible personal identifier or credential in '+relative);
   }
  }
 }
 walk(root);return findings;
}
module.exports={inspect};
if(require.main===module){
 const root=path.resolve(__dirname,'../dist');
 if(!fs.existsSync(path.join(root,'desktop/main.cjs'))||!fs.existsSync(path.join(root,'index.html')))throw Error('Build first');
 const problems=inspect(root);
 if(problems.length){console.error([...new Set(problems)].join('\n'));process.exitCode=1}
 else console.log('Built app file allowlist and text privacy checks passed. Media and final installer require separate review.');
}
