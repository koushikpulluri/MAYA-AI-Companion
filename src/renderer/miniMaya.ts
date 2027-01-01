import * as T from 'three';

// Original miniature for checking camera angles and expression timing.
export function miniature(){
  const root=new T.Group(),head=new T.Group();
  root.add(head);head.position.y=2.26;
  const skin=0xffc6a7,hair=0x241c31,ink=0x26172a,gold=0xffbf55;
  const sphere=new T.SphereGeometry(1,32,20);
  const colors=new Map<number,T.MeshStandardMaterial>();
  function part(parent:T.Object3D,c:number,x:number,y:number,z:number,g:T.BufferGeometry=sphere){
    if(!colors.has(c))colors.set(c,new T.MeshStandardMaterial({color:c,roughness:.76}));
    const m=new T.Mesh(g,colors.get(c));m.position.set(x,y,z);parent.add(m);return m;
  }
  function oval(p:T.Object3D,c:number,x:number,y:number,z:number,w:number,h:number,d:number,tilt=0){
    const m=part(p,c,x,y,z);m.scale.set(w,h,d);m.rotation.z=tilt;return m;
  }
  function line(p:T.Object3D,c:number,points:number[][],radius:number){
    return part(p,c,0,0,0,new T.TubeGeometry(new T.CatmullRomCurve3(points.map(([x,y,z])=>new T.Vector3(x,y,z))),24,radius,8,false));
  }
  oval(head,hair,0,.05,-.16,.77,.82,.65);
  oval(head,skin,0,-.04,.07,.657,.66,.59);
  const eyes:T.Group[]=[];
  for(const s of [-1,1]){
    oval(head,skin,s*.634,-.15,.02,.095,.14,.1);
    oval(head,gold,s*.683,-.3,.09,.029,.069,.029);
    for(let j=0;j<4;j++){
      const x=s*(.67-.09*j),z=.12-.19*j;
      oval(head,hair,x,.07,z,.16,.69,.22,s*.14);
      oval(head,hair,x+s*.043,-.54,z-.04,.15,.36,.19,s*-.32);
    }
    const eye=new T.Group();eyes.push(eye);head.add(eye);
    eye.position.set(s*.254,-.115,.604);eye.rotation.y=s*.34;
    oval(eye,0xfff6ee,0,0,0,.134,.135,.042);
    oval(eye,ink,0,.01,.026,.102,.135,.038);
    oval(eye,0x925031,0,-.027,.048,.078,.089,.023);
    oval(eye,ink,0,.023,.063,.057,.084,.016);
    oval(eye,0xffffff,-.033,.061,.082,.029,.034,.012);
    line(eye,ink,[[-.128,.076,.035],[0,.143,.04],[.128,.076,.035]],.018);
    oval(head,0xf18d86,s*.346,-.285,.515,.094,.032,.019).rotation.y=s*.5;
    line(head,hair,[[s*.14,.125,.647],[s*.255,.159,.603],[s*.37,.136,.55]],.015);
    part(head,ink,s*.26,-.111,.676,new T.TorusGeometry(.226,.013,10,64)).rotation.y=s*.24;
    line(head,ink,[[s*.48,-.08,.64],[s*.637,-.06,.35],[s*.67,-.09,.09]],.012);
    oval(head,hair,s*.461,.39,.373,.206,.481,.201,s*.53);
    oval(root,skin,s*.344,1.045,0,.115,.47,.127,s*.105);
    oval(root,skin,s*.395,.524,.049,.098,.26,.099,-s*.01);
    oval(root,0xeee0ca,s*.168,.288,0,.187,.47,.218);
    oval(root,0xfff8ef,s*.17,-.101,.049,.195,.129,.277);
    line(root,0x64413b,[[s*.235,1.32,.178],[s*.208,1.49,.073],[s*.22,1.37,-.15]],.024);
  }
  line(head,ink,[[-.04,-.08,.731],[0,-.07,.747],[.04,-.08,.731]],.012);
  line(head,0x9c4848,[[-.076,-.36,.576],[0,-.385,.57],[.076,-.36,.576]],.012);
  oval(head,hair,-.118,.528,.503,.226,.445,.151,-.83);
  oval(head,hair,.202,.561,.484,.195,.382,.15,.62);
  line(head,hair,[[-.18,.762,.02],[.036,.99,.05],[.17,.919,.01]],.025);
  oval(root,skin,0,1.48,0,.132,.24,.135);
  oval(root,skin,0,1.327,0,.348,.18,.193);
  oval(root,0xd49c71,0,1.057,0,.333,.39,.23);
  oval(root,0xeee0ca,0,.669,0,.36,.248,.241);
  const skirt=part(root,0x866086,0,.635,0,new T.CylinderGeometry(.307,.44,.404,48));
  skirt.scale.z=.72;
  const hem=part(root,0xf5d7a6,0,.464,0,new T.CylinderGeometry(.427,.435,.021,48));
  hem.scale.z=.73;
  const belt=part(root,0x563959,0,.833,0,new T.CylinderGeometry(.308,.32,.066,48));
  belt.scale.z=.76;
  part(root,gold,0,.833,.243,new T.TorusGeometry(.032,.008,8,32));
  line(root,gold,[[-.136,1.476,.089],[0,1.312,.207],[.136,1.476,.089]],.009);
  part(root,gold,0,1.264,.228,new T.TorusGeometry(.048,.014,10,32,4.71)).rotation.z=.67;
  return {root,animate(t:number,blink:number){
    head.rotation.z=.038*Math.sin(t*1.36);
    head.rotation.y=.064*Math.sin(.96*t);
    for(const eye of eyes)eye.scale.y=1-.96*blink;
  }};
}
