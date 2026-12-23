/* Divide a long labelled terminal drawing between complete module rows. The
   vector SVG download stays continuous. Paper sections repeat all identifying
   header text, use the same net names and never split a module. */
import {DRAWING_HEADING} from './schematic25-layout.mjs';
function y0(i){
  if(i.kind==='poly')return Math.min(...i.points.map(p=>p[1]));
  if(i.kind==='line')return Math.min(i.y1,i.y2);
  return i.y;
}
function rebase(i,delta){
  const o={...i};if(o.kind==='poly')o.points=o.points.map(([x,y])=>[x,y+delta]);
  else if(o.kind==='line'){o.y1+=delta;o.y2+=delta;}else o.y+=delta;
  return o;
}
export function printSheets(s){
  const rows=s.printRows, per=6;
  if(s.layout!=='net-labels'||!rows||rows.count<=per)return [s];
  const start=rows.top,h=rows.increment,end=start+h*rows.count,header=s.items.filter(i=>y0(i)<start);
  const footer=s.items.filter(i=>y0(i)>=end);
  const total=Math.ceil(rows.count/per),pages=[];
  for(let n=0;n<total;n++){
    const lo=n*per,hi=Math.min(lo+per,rows.count),a=start+lo*h,b=start+hi*h;
    const rowsHere=s.items.filter(i=>y0(i)>=a&&y0(i)<b).map(i=>rebase(i,-lo*h));
    const foot=footer.map(i=>rebase(i,-h*(rows.count-(hi-lo))));
    const title=header.map(i=>i.kind==='text'&&i.text===DRAWING_HEADING?{...i,text:i.text+' ('+(n+1)+' of '+total+')'}:i);
    pages.push({...s,items:[...title,...rowsHere,...foot],height:s.height-(rows.count-(hi-lo))*h});
  }
  return pages;
}
