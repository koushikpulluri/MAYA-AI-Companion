import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {angles,validateModel} from '../.test-output/probe.js';
import {triangle,rig} from './avatar-fixture.mjs';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {VRMLoaderPlugin} from '@pixiv/three-vrm';

test('avatar loader accepts local GLB geometry',async()=>{
  const data=triangle().buffer;
  validateModel(data);
  const asset=await new GLTFLoader().register(p=>new VRMLoaderPlugin(p)).parseAsync(data,'');
  assert.equal(asset.scene.children[0].geometry.attributes.position.count,3);
});
test('avatar rejects URL and disk references',()=>{
  for(const uri of ['file:///secret','https://example.invalid/image.png','../foo','data:image/png;base64,AAA']){
    assert.throws(()=>validateModel(triangle({images:[{uri}]}).buffer));
    assert.throws(()=>validateModel(triangle({buffers:[{uri}]}).buffer));
  }
});
test('avatar rejects broken headers, missing geometry and oversized meshes',()=>{
  for(const data of [new ArrayBuffer(2),triangle().buffer.slice(0,55),triangle({meshes:[]}).buffer,
    triangle({accessors:[{count:99999999}]}).buffer])assert.throws(()=>validateModel(data));
});
test('view presets rotate a quarter and half turn',()=>{
  assert.deepEqual(angles,{Front:0,Side:Math.PI/2,Back:Math.PI});
});

test('VRM 1.0 rig exposes both arms and the head',async()=>{
  const data=rig().buffer;
  validateModel(data);
  const {userData:{vrm}}=await new GLTFLoader().register(p=>new VRMLoaderPlugin(p)).parseAsync(data,'');
  for(const name of ['leftUpperArm','rightUpperArm','head'])assert.ok(vrm.humanoid.getNormalizedBoneNode(name));
  vrm.update(0);
});

test('MAYA geometry is finite and embeds the reference artwork unchanged',async()=>{
  const {readFileSync}=await import('node:fs');
  const b=readFileSync('src/renderer/MAYA.glb');
  validateModel(b.buffer.slice(b.byteOffset,b.byteOffset+b.length));
  const doc=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));
  const offset=28+b.readUInt32LE(12);
  const image=doc.bufferViews[doc.images[0].bufferView];
  assert.deepEqual(b.subarray(offset+image.byteOffset,offset+image.byteOffset+image.byteLength),readFileSync('public/maya32.webp'));
  assert.ok(doc.nodes.length>30);
  for(const a of doc.accessors.filter(a=>a.componentType===5126)){
    const v=doc.bufferViews[a.bufferView];
    for(let i=0;i<v.byteLength;i+=4)assert.ok(Number.isFinite(b.readFloatLE(offset+v.byteOffset+i)));
  }
});
import {keyGreen,motionFor,validateClip} from '../.test-output/probe.js';
test('video follows playback, interruption, wake and task events',()=>{
  assert.deepEqual(['Wake standby','Listening','Speaking','Listening','Idle'].map(s=>motionFor(s)),['idle','listening','speaking','listening','idle']);
  assert.equal(motionFor('Listening',true),'working');
  assert.equal(motionFor('Speaking',true),'speaking');
});
test('green removal preserves warm and neutral colors and softens edges',()=>{
  const pixels=new Uint8ClampedArray([12,188,30,255,239,182,153,255,22,20,21,255,38,76,42,255]);
  keyGreen(pixels);
  assert.equal(pixels[3],0);
  assert.deepEqual([...pixels.slice(4,12)],[239,182,153,255,22,20,21,255]);
  assert.ok(pixels[15]>0&&pixels[15]<255&&pixels[13]<50);
});
test('video import rejects wrong extension, empty and oversized files before decoding',async()=>{
  for(const file of [{name:'a.mov',size:3},{name:'b.webm',size:0},{name:'c.webm',size:50*1024*1024}])
    await assert.rejects(validateClip(file),/48 MB/);
});

test('both new avatar clips ship with the app and the provider name stays at key entry',()=>{
 for(const role of ['listening','speaking']){
  const file='clips/avatar2/'+role+'.webm';
  assert.ok(readFileSync('public/'+file).equals(readFileSync('dist/'+file)));
 }
 const files=['Settings','Avatar','Memories','Screen','Voice','VoicePicker','Profiles','main','Microphone'];
 const ui=files.map(f=>readFileSync('src/renderer/'+f+'.tsx','utf8')).join(' ');
 assert.equal(ui.replace('Gemini API key','').includes('Gemini'),false);
 assert.doesNotMatch(ui,/Mini MAYA|Import 3D|Restore portrait|Motion preview/i);
});
