// Chrome native messaging framing. Only forward replies to this user's running app.
const fs=require('node:fs'),net=require('node:net'),path=require('node:path');
if(process.argv[2]!=='chrome-extension://mmalceagnndmphgflokchmoienmpbnod/')process.exit(1);
const {pipe,token}=JSON.parse(fs.readFileSync(path.join(__dirname,'session.json'),'utf8'));
if(!/^\\\\\.\\pipe\\maya-[a-f0-9-]+$/.test(pipe))process.exit(1);
const socket=net.connect(pipe,()=>socket.write(JSON.stringify({token})+'\n'));
socket.on('error',()=>process.exit(1)).on('close',()=>process.exit(0));
let input=Buffer.alloc(0),pending='';
socket.setEncoding('utf8').on('data',s=>{
 pending+=s;
 if(pending.length>131072)process.exit(1);
 while(pending.includes('\n')){
  const i=pending.indexOf('\n'),data=Buffer.from(pending.slice(0,i)),size=Buffer.alloc(4);
  pending=pending.slice(i+1);size.writeUInt32LE(data.length);
  process.stdout.write(Buffer.concat([size,data]));
 }
});
process.stdin.on('end',()=>socket.end()).on('data',chunk=>{
 input=Buffer.concat([input,chunk]);
 while(input.length>=4){
  const n=input.readUInt32LE(0);if(n>65536)process.exit(1);
  if(input.length<n+4)break;
  socket.write(JSON.stringify(JSON.parse(input.subarray(4,n+4).toString()))+'\n');
  input=input.subarray(n+4);
 }
});
