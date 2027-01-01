export function cards(text:string){
 return text.split(/\r?\n/).flatMap(line=>{
  const split=line.indexOf('::');
  if(split<1)return [];
  const front=line.slice(0,split).trim(),back=line.slice(split+2).trim();
  return front&&back?[{front,back}]:[];
 });
}
