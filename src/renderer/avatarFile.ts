export const maxSize=64*1024*1024;
export function validateModel(data:ArrayBuffer){
  const d=new DataView(data);
  const word=(i:number)=>d.getUint32(i,true);
  if(data.byteLength<32 || data.byteLength>maxSize || word(0)!==0x46546c67 ||
     word(4)!==2 || word(8)!==data.byteLength || word(16)!==0x4e4f534a ||
     word(12)>Math.min(12*1024*1024,data.byteLength-20))throw Error('Expected a binary glTF 2 model.');
  const json=JSON.parse(new TextDecoder().decode(new Uint8Array(data,20,word(12))));
  if(json.asset?.version!=='2.0' || !json.meshes?.length || !json.scenes?.length ||
    json.buffers?.length!==1 || json.buffers[0].uri!==undefined ||
    (json.images??[]).some((im:{uri?:string;bufferView?:number})=>im.uri!==undefined || !Number.isInteger(im.bufferView)))
    throw Error('Use a self-contained model with embedded textures.');
  if(json.nodes?.length>5000 || json.meshes.length>1000 || json.images?.length>128 ||
    (json.accessors??[]).reduce((n:number,a:{count:number})=>n+Math.abs(a.count),0)>20000000)
    throw Error('Model too complex.');
}
export const views=['Front','Side','Back','Free'] as const;
export type View=typeof views[number];
export const angles={Front:0,Side:Math.PI/2,Back:Math.PI};
