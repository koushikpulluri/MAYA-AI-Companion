export function triangle(extra={}){
  const json={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],
    meshes:[{primitives:[{attributes:{POSITION:0}}]}],buffers:[{byteLength:36}],
    bufferViews:[{buffer:0,byteLength:36}],accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3',max:[1,1,0],min:[-1,-1,0]}],...extra};
  const text=JSON.stringify(json);
  const bytes=Buffer.from(text.padEnd(Math.ceil(text.length/4)*4));
  const b=Buffer.alloc(28+bytes.length+36);
  [0x46546c67,2,b.length,bytes.length,0x4e4f534a].forEach((x,i)=>b.writeUInt32LE(x,i*4));
  bytes.copy(b,20);b.writeUInt32LE(36,20+bytes.length);b.writeUInt32LE(0x004e4942,24+bytes.length);
  Buffer.from(new Float32Array([-1,-1,0,1,-1,0,0,1,0]).buffer).copy(b,28+bytes.length);
  return b;
}

// Minimal rig for offline loader tests. Geometry is a single triangle.
export function rig(){
  const nodes=[{mesh:0}],humanBones={};
  function bone(name,parent,x,y){
    const node=nodes.length;
    nodes.push({name,translation:[x,y,0]});
    humanBones[name]={node};
    if(parent)(nodes[humanBones[parent].node].children??=[]).push(node);
  }
  bone('hips',null,0,1);bone('spine','hips',0,.22);bone('chest','spine',0,.22);
  bone('neck','chest',0,.11);bone('head','neck',0,.13);
  for(const side of ['left','right']){
    const s=side==='left'?1:-1;
    bone(side+'UpperArm','chest',s*.18,0);
    bone(side+'LowerArm',side+'UpperArm',s*.27,0);
    bone(side+'Hand',side+'LowerArm',s*.28,0);
    bone(side+'UpperLeg','hips',s*.1,0);
    bone(side+'LowerLeg',side+'UpperLeg',0,-.45);
    bone(side+'Foot',side+'LowerLeg',0,-.45);
  }
  return triangle({scenes:[{nodes:[0,1]}],nodes,extensionsUsed:['VRMC_vrm'],
    extensions:{VRMC_vrm:{specVersion:'1.0',meta:{name:'Test rig',authors:['MAYA'],licenseUrl:'https://vrm.dev/licenses/1.0/'},humanoid:{humanBones}}}});
}
