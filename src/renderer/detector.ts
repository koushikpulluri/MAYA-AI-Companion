// 16 kHz mono. Store spectral shapes only. Each row covers 20 ms.
export type Pattern=number[][];
const bands=Array.from({length:32},(_,i)=>2*Math.cos(2*Math.PI*180*Math.pow(32,i/31)/16000));
const taper=Float64Array.from({length:320},(_,i)=>.54-.46*Math.cos(2*Math.PI*i/319));
const basis=Array.from({length:12},(_,k)=>bands.map((_,i)=>Math.cos(Math.PI*(k+1)*(i+.5)/bands.length)));

export function feature(frame:Int16Array){
  const signal=new Float64Array(320);
  for(let i=0;i<320;i++)signal[i]=(frame[i]!-.95*(frame[i-1]||0))*taper[i]!;
  const log=bands.map(c=>{
    let a=0,b=0;
    for(const x of signal){const y=x+c*a-b;b=a;a=y}
    return Math.log(1+a*a+b*b-c*a*b);
  });
  // Project out overall loudness and retain the low-order spectral envelope.
  const coeff=basis.map(row=>row.reduce((sum,w,i)=>sum+w*log[i]!,0));
  const norm=Math.hypot(...coeff)||1;
  return coeff.map(v=>Math.round(1000*v/norm)/1000);
}

// Band-limited dynamic time warping allows variation in speaking speed.
export function distance(a:Pattern,b:Pattern){
  const n=a.length,m=b.length;
  if(!n || !m || Math.min(n,m)<.58*Math.max(n,m))return 2;
  let prev=new Float64Array(m+1).fill(Infinity);
  prev[0]=0;
  for(let i=1;i<=n;i++){
    const next=new Float64Array(m+1).fill(Infinity);
    for(let j=1;j<=m;j++){
      if(Math.abs(i/n-j/m)>.22)continue;
      let cost=0;
      for(let k=0;k<12;k++)cost+=(a[i-1]![k]!-b[j-1]![k]!)**2;
      next[j]=Math.min(prev[j-1]!+cost,prev[j]!+.5*cost+.05,next[j-1]!+.5*cost+.05);
    }
    prev=next;
  }
  return prev[m]!/(n+m);
}
export function matches(sample:Pattern,templates:Pattern[],sensitivity:number){
  const scores=templates.map(t=>distance(sample,t)).sort((a,b)=>a-b);
  return templates.length===3 && (scores[1]??2)<.08+.0022*sensitivity;
}

export class Segmenter{
  private floor=45;
  private rows:Pattern=[];
  private quiet=0;
  private overflow=false;
  private lead:Pattern=[];
  push(pcm:Int16Array):Pattern|undefined{
    let e=0;
    for(const v of pcm)e+=v*v;
    const rms=Math.sqrt(e/pcm.length);
    const active=rms>Math.max(95,this.floor*2.8);
    // Let the noise estimate recover after a sustained sound.
    if(this.overflow)this.floor=.88*this.floor+.12*Math.min(450,rms);
    else if(!active && !this.rows.length)this.floor=.95*this.floor+.05*Math.min(450,rms);
    if(!active && !this.rows.length && !this.overflow){
      this.lead=rms>this.floor*1.3?[feature(pcm.subarray(0,320)),feature(pcm.subarray(320))]:[];
      return;
    }
    this.quiet=active?0:this.quiet+1;
    if(!this.overflow){
      if(!this.rows.length)this.rows.push(...this.lead);
      this.lead=[];
      this.rows.push(feature(pcm.subarray(0,320)),feature(pcm.subarray(320)));
      if(this.rows.length>166){this.rows=[];this.overflow=true}
    }
    if(this.quiet<8)return;
    const result=this.rows.slice(0,-16);
    this.rows=[];this.overflow=false;this.quiet=0;
    if(result.length>=12)return result;
  }
}

// Training only. Wait for explicit confirmation and find the strongest sustained
// sound in the take. A single click or two short spikes cannot set the threshold.
export function trainingExample(frames:Int16Array[]):Pattern|undefined{
  const levels=frames.map(frame=>Math.sqrt(frame.reduce((sum,x)=>sum+x*x,0)/frame.length));
  const sorted=[...levels].sort((a,b)=>b-a);
  const peak=sorted[3]??0;
  const floor=sorted[Math.floor(sorted.length*.85)]??0;
  if(peak<140 || peak<floor*2)return;
  const threshold=Math.max(100,floor*2,peak*.07);
  const detector=new Segmenter();
  const silence=new Int16Array(640);
  let strength=0,best=0,quiet=0,active=0,result:Pattern|undefined;
  for(let i=0;i<frames.length+8;i++){
    const level=levels[i]??0;
    const loud=level>=threshold;
    if(loud){strength+=Math.min(level,peak);active++;quiet=0}
    else quiet++;
    const pattern=detector.push(loud?frames[i]!:silence);
    if(pattern && active>=6 && strength>best){best=strength;result=pattern}
    if(quiet>=8){active=0;strength=0}
  }
  return result;
}
