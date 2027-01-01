import * as T from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {VRMLoaderPlugin,VRMUtils,type VRM} from '@pixiv/three-vrm';
import {miniature} from './miniMaya';
import {maxSize,validateModel,angles,type View} from './avatarFile';

export async function stage(canvas:HTMLCanvasElement,model:File|'mini'|'maya',signal:AbortSignal,fail:()=>void){
  let root:T.Object3D,vrm:VRM|undefined,animate:ReturnType<typeof miniature>['animate']|undefined;
  if(model==='mini')({root,animate}=miniature());
  else{
    if(model==='maya'){
      const {default:url}=await import('./MAYA.glb?inline');
      const digits=atob(url.slice(url.indexOf(',')+1));
      model=new File([Uint8Array.from(digits,c=>c.charCodeAt(0))],'MAYA.glb');
    }
    if(model.size>maxSize || !/\.(vrm|glb)$/i.test(model.name))throw Error();
    const data=await model.arrayBuffer();
    validateModel(data);
    if(signal.aborted)return;
    const manager=new T.LoadingManager().setURLModifier(url=>{
      if(!url.startsWith('blob:'))throw Error('External resources disabled');
      return url;
    });
    const loader=new GLTFLoader(manager).register(parser=>new VRMLoaderPlugin(parser));
    const asset=await loader.parseAsync(data,'');
    vrm=asset.userData.vrm;
    if(vrm){
      VRMUtils.rotateVRM0(vrm);
      for(const side of ['left','right'] as const){
        const arm=vrm.humanoid.getNormalizedBoneNode(`${side}UpperArm`);
        if(arm)arm.rotation.z=side==='left'?-1.23:1.23;
      }
      vrm.update(0);
    }
    root=asset.scene;
  }
  if(signal.aborted){VRMUtils.deepDispose(root);return}
  let renderer:T.WebGLRenderer|undefined,frame=0;
  signal.addEventListener('abort',()=>{
    cancelAnimationFrame(frame);
    VRMUtils.deepDispose(root);
    renderer?.dispose();
  },{once:true});
  const bounds=new T.Box3().setFromObject(root,true),size=bounds.getSize(new T.Vector3());
  const extent=Math.max(size.x,size.y,size.z);
  if(!Number.isFinite(extent)||extent<=0)throw Error();
  const scene=new T.Scene(),pivot=new T.Group(),offset=new T.Group();
  offset.add(root);offset.position.copy(bounds.getCenter(new T.Vector3())).negate();
  pivot.add(offset);pivot.scale.setScalar(2/extent);scene.add(pivot);
  scene.add(new T.HemisphereLight(0xfff6ff,0xffdded,1.76));
  const key=new T.DirectionalLight(0xfff0dd,2.05);key.position.set(2,4,5);scene.add(key);
  const rim=new T.DirectionalLight(0xd6bfff,3);rim.position.set(-3,3,-4);scene.add(rim);
  const camera=new T.OrthographicCamera(-1,1,1,-1,.01,30);
  camera.position.z=5;
  renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
  canvas.addEventListener('webglcontextlost',fail,{signal});
  let w=0,h=0,last=0,angle=0,tilt=0,zoom=1,view:View='Front';
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  canvas.addEventListener('pointerdown',e=>{
    if(view==='Free')canvas.setPointerCapture(e.pointerId);
  },{signal});
  canvas.addEventListener('pointermove',e=>{
    if(view!=='Free'||!canvas.hasPointerCapture(e.pointerId))return;
    angle+=e.movementX*.012;
    tilt=T.MathUtils.clamp(tilt+e.movementY*.009,-.65,.65);
  },{signal});
  function draw(now:number){
    if(signal.aborted)return;
    frame=requestAnimationFrame(draw);
    if(now-last<32||document.hidden||canvas.hidden)return;
    const dt=Math.min(.08,(now-last)/1000);last=now;
    try{
      const width=canvas.clientWidth,height=canvas.clientHeight;
      if(!width||!height)return;
      if(width!==w||height!==h){w=width;h=height;renderer!.setSize(w,h,false)}
      const half=1.065*Math.max(1,Math.max(size.x,size.z)*h/(extent*w))/zoom;
      camera.top=half;camera.bottom=-half;camera.left=-half*w/h;camera.right=-camera.left;
      camera.position.y=(1-1/zoom)*size.y/extent;
      camera.updateProjectionMatrix();
      pivot.rotation.set(tilt,angle,0,'XYZ');
      const t=reduced.matches?0:now/1000,blink=Math.max(0,1-Math.abs((t%4.2)-3.9)/.095);
      animate?.(t,blink);
      vrm?.expressionManager?.setValue('blink',blink);
      vrm?.update(dt);
      renderer!.render(scene,camera);
    }catch{cancelAnimationFrame(frame);fail()}
  }
  frame=requestAnimationFrame(draw);
  return (next:View,percent:number)=>{
    view=next;zoom=percent/100;
    if(view!=='Free'){angle=angles[view];tilt=0}
  };
}
