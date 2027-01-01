// Model space landmarks use pixels of the supplied portrait, positive Z toward camera.
// Sweep closed cross sections. Front UVs project onto the original, unedited artwork.
// Hidden surfaces, hair locks and fabric folds are authored here.
import * as T from 'three';
import {readFileSync,writeFileSync} from 'node:fs';
const chunks=[],bufferViews=[],accessors=[],meshes=[],nodes=[];
let bytes=0;
function block(buf){
  const id=bufferViews.push({buffer:0,byteOffset:bytes,byteLength:buf.length})-1;
  const pad=Buffer.alloc((4-buf.length%4)%4);
  chunks.push(buf,pad);bytes+=buf.length+pad.length;return id;
}
function attr(values,width,type,indices=false){
  const data=indices?new Uint32Array(values):new Float32Array(values);
  const a={bufferView:block(Buffer.from(data.buffer)),componentType:indices?5125:5126,count:data.length/width,type};
  if(width===3){
    const box=new T.Box3().setFromArray(data);
    a.min=box.min.toArray();a.max=box.max.toArray();
  }
  return accessors.push(a)-1;
}
const skin=0xffbea1,cloth=0xd3a588,ivory=0xf6dece,hair=0x392637;
function sweep(name,rows,color,{project=true,n=48,shape=()=>0,limit=1.02,fold=0}={}){
  const p=[],uv=[],rgb=[],groups=[[],[]];
  const path=rows[0].map((_,k)=>new T.SplineCurve(rows.map((r,i)=>new T.Vector2(i,r[k]??0))));
  const m=(rows.length-1)*4;
  for(let i=0;i<=m;i++){
    const [y,x,rx,z,rz]=path.slice(0,5).map(c=>c.getPoint(i/m).y);
    for(let j=0;j<=n;j++){
      const a=j*2*Math.PI/n-Math.PI,cos=Math.cos(a),sin=Math.sin(a);
      const f=fold*Math.cos(a*16)*Math.sin(Math.PI*i/m);
      const X=x+sin*(Math.max(.2,rx)+f);
      const Z=z+cos*(Math.max(.2,rz)+f)+shape(X,y,a);
      p.push((X-536)/920,(1536-y)/920,Z/920);
      let u=X,v=y;
      if(name.startsWith('Layer')||name.startsWith('Fringe')){
        const k=Number(name.split(' ')[1]);
        u=399+((k*37)%115)+Math.sin(a)*22+10*Math.sin(6*i/m+k);
        v=84+118*i/m+8*Math.cos(k);
      }
      if(name.startsWith('Face')){
        v=Math.max(68,y);
        if(y<94)u=480+(X-480)*.8;
        if(y>375 && Math.abs(a)>.67){u=sin<0?393:628;v=Math.min(y,385)}
      }
      if(name.includes('arm')){u=x+sin*rx*.82;v=Math.min(1380,Math.max(name.startsWith('Right')?523:488,y))}
      if(name==='Pleated trousers'){v=Math.min(y,1526);u=Math.min(777,Math.max(295,X));if(y<1050)u=Math.max(371,Math.min(724,u))}
      if(name.startsWith('Shoulders')){v=Math.max(487+Math.abs(X-534)*.17,y);u=Math.max(390,Math.min(703,X))}
      uv.push(u/1024,v/1536);
      const base=typeof color==='function'?color(y,a):color;
      const fabric=name==='Pleated trousers'||(name.startsWith('Shoulders')&&y>610);
      const folds=fabric?.10*Math.sin(14*a+.003*y)+.06*Math.cos(24*a-.004*y):0;
      const seam=name==='Pleated trousers' && Math.abs(a)>3.09 ? -.24:0;
      const c=new T.Color(base).multiplyScalar(Math.max(.32,.76+.23*Math.abs(cos)-.14*sin+folds+seam));
      if(name==='Pleated trousers'&& y<983)c.multiplyScalar(.81);
      if(name.startsWith('Shoulders')&&y>840)c.multiplyScalar(.88);
      rgb.push(c.r,c.g,c.b);
      if(i&&j){
        const b=i*(n+1)+j;
        groups[project && Math.abs(a-Math.PI/n)<limit?0:1].push(b-n-2,b-1,b,b-n-2,b,b-n-1);
      }
    }
  }
  const position=attr(p,3,'VEC3');
  const primitives=[];
  for(const [k,idx] of groups.entries())if(idx.length){
    primitives.push({attributes:{POSITION:position,[k?'COLOR_0':'TEXCOORD_0']:k?attr(rgb,3,'VEC3'):attr(uv,2,'VEC2')},indices:attr(idx,1,'SCALAR',true),material:k});
  }
  nodes.push({name,mesh:meshes.push({name,primitives})-1});
}
const solid={project:false,n:16};
sweep('Neck',[[326,554,61,-10,52],[422,556,56,-9,65],[468,554,74,-6,74],[515,552,114,-6,77]],skin);
sweep('Shoulders and camisole',[[466,541,63,-9,49],[488,523,150,-7,88],[523,542,241,-5,99],[565,550,231,-5,111],[626,551,194,2,125],[700,555,183,14,143],[774,554,167,5,127],[847,554,150,0,112],[913,553,156,0,117]],(y,a)=>y<610?(Math.abs(Math.abs(a)-2.34)<.057?0x51302c:skin):cloth,{shape:(x,y,a)=>Math.cos(a)>0?-13*Math.exp(-(((x-560)/40)**2+((y-706)/75)**2)):0});
sweep('High waist',[[898,552,151,0,117],[910,552,161,0,121],[948,552,163,0,122],[960,552,154,0,118]],0xe6c5b4);
sweep('Pleated trousers',[[949,552,159,0,119],[990,551,198,0,137],[1087,543,244,-6,164],[1160,538,276,-10,175],[1228,534,273,-11,177],[1300,533,294,-8,174],[1392,532,286,-5,166],[1536,531,259,0,152],[1536,531,252,0,147]],ivory,{limit:.77,fold:7,shape:(x,y,a)=>-Math.sign(Math.cos(a))*Math.max(0,(y-1240)/296)*65*Math.exp(-(((x-548)/37)**2))});
sweep('Left arm',[[474,335,3,3,3],[487,337,53,0,50],[542,327,70,2,76],[648,318,60,24,65],[755,338,59,59,62],[870,381,50,98,54],[945,406,54,115,55],[1050,437,52,145,54],[1159,482,47,172,48],[1248,526,39,199,40],[1304,549,45,209,37],[1374,562,48,208,32],[1407,561,5,198,4]],skin);
sweep('Right arm',[[505,756,3,0,2],[519,755,47,0,49],[567,765,63,0,70],[661,783,46,30,60],[746,774,52,57,60],[875,720,45,106,53],[966,690,52,132,57],[1084,658,49,160,53],[1174,621,43,199,42],[1240,591,42,224,36],[1293,552,60,244,34],[1350,538,49,248,32],[1393,527,8,245,5]],skin);
const bump=(x,y,w,h)=>Math.exp(-((x/w)**2+(y/h)**2));
sweep('Face and wolf cut',[[21,464,4,-19,3],[42,478,76,-22,82],[83,486,137,-28,141],[144,490,174,-24,175],[216,497,198,-15,187],[276,501,208,-6,182],[318,505,206,-5,175],[360,506,186,-14,149],[392,512,151,-19,127],[420,524,106,-32,92],[449,526,55,-87,42],[454,520,2,-89,1]],hair,{n:80,limit:1.19,shape:(x,y,a)=>Math.cos(a)>0?20*bump(x-525,y-332,18,16)+29*bump(x-531,y-379,57,38)+19*bump(x-548,y-409,49,29)+12*bump(x-521,y-277,94,58):0});
for(let i=0;i<23;i++){
  const a=1.20+i*(2*Math.PI-2.40)/22,s=Math.sin(a),c=Math.cos(a);
  const end=425+42*Math.sin(i*1.89)+15*c;
  const row=(y,r,w,swirl=0)=>[y,494+s*r+swirl,w,-15+c*r,w*.82];
  sweep('Layer '+i,[row(16+i%4*6,17,2),row(63,106,23),row(143,165,41),row(235,189,36,8),row(332,182,33,14),row(end-29,148,21,9),row(end-7,164,8,13),row(end,192,1,13)],(y,t)=>{
    const shine=10*Math.exp(-(((y-132-15*Math.sin(t))/13)**2));
    return new T.Color([0x342338,0x291d30,0x432c44,0x352239][i%4]).multiplyScalar(.8+shine*.24+.23*Math.cos(3*t)+.3*Math.sin(i)).getHex();
  },{n:16,limit:4});
}
for(let i=0;i<14;i++){
  const a=1.19+i*(2*Math.PI-2.38)/13,s=Math.sin(a),c=Math.cos(a);
  const row=(y,r,w,d=0)=>[y,493+s*r+d,w,-9+c*r,w*.9];
  const y=268+71*Math.sin(i*5);
  sweep('Fringe '+i,[row(17,12,1),row(65,120,17,-15),row(120,171,24,-19),
    row(y-47,208,20,-7),row(y-9,215,11,13),row(y,237,1,19)],hair,{n:14,limit:4});
}
for(const side of [-1,1]){
  const x=side<0?438:644,y=side<0?368:323;
  sweep('Gold hoop '+side,[[y-9,x,1,143,1],[y,x,3,146,3],[y+13,x,2,146,2],[y+16,x,1,145,1]],0xf5b643,solid);
}
const image=block(readFileSync('public/maya32.webp'));
const doc={asset:{version:'2.0',generator:'MAYA 3.2'},extensionsUsed:['KHR_materials_unlit','EXT_texture_webp'],extensionsRequired:['EXT_texture_webp'],
  scene:0,scenes:[{nodes:nodes.map((_,i)=>i)}],nodes,meshes,buffers:[{byteLength:bytes}],bufferViews,accessors,
  images:[{bufferView:image,mimeType:'image/webp'}],textures:[{extensions:{EXT_texture_webp:{source:0}}}],
  materials:[0,1].map(i=>({doubleSided:true,extensions:{KHR_materials_unlit:{}},pbrMetallicRoughness:{metallicFactor:0,...(i?{}:{baseColorTexture:{index:0}})}}))};
const json=JSON.stringify(doc),body=Buffer.from(json.padEnd(Math.ceil(json.length/4)*4));
const ints=(...xs)=>Buffer.from(new Uint32Array(xs).buffer);
writeFileSync('src/renderer/MAYA.glb',Buffer.concat([ints(0x46546c67,2,28+body.length+bytes,body.length,0x4e4f534a),body,ints(bytes,0x004e4942),...chunks]));
