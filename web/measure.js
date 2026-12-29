'use strict';
// World coordinates and physical units stay independent of canvas resolution.
const Measure=(()=>{
  function scale(c,p,cam,w,h,edit,compact=false){
    const perPixel=p.meters/cam.z;
    const target=perPixel*Math.min(edit?114:136,w*.29);
    if(!(target>0&&Number.isFinite(target)))return;
    const unit=10**Math.floor(Math.log10(target));
    const meters=([5,2,1].find(n=>n*unit<=target)||1)*unit;
    const label=meters>=1000?meters/1000+' km':+meters.toPrecision(6)+' m';
    const length=meters/perPixel,barWidth=Math.max(50,length),box=barWidth+20;
    // Keep clear of the palette on a narrow editor and the map credits below.
    const x=compact?8:edit?16:w-box-18,y=compact?h-55:edit?(w>=705?17:w>=570?70:118):h-174;
    c.save();
    rect(c,x,y,box,35,6,'#fffffff0');
    const start=x+box/2-length/2,line=y+25;
    textAt(c,label,x+box/2,y+11,edit?12:13,700,'#193c39','center',0,box-6);
    c.beginPath();c.moveTo(start,line-6);c.lineTo(start,line);
    c.lineTo(start+length,line);c.lineTo(start+length,line-6);
    c.moveTo(start+length/2,line);c.lineTo(start+length/2,line-3);
    trace(c,2,'#193c39');
    c.restore();
    return {meters,length};
  }

  // A cubic may be far from the chord. Use the actual sampled path, retaining
  // the original point-list index so labels and depots don't affect insertion.
  function nearest(v,e,z,g,p){
    const samples=(g||geometry(e,p.meters,p.geo?.radius,true)).samples;
    let near=10/z,index=-1,point=v,edge;
    for(let i=1;i<samples.length;i++){
      const a=samples[i-1],b=samples[i],x=b.x-a.x,y=b.y-a.y;
      const square=x*x+y*y;
      if(!square)continue;
      const t=((v.x-a.x)*x+(v.y-a.y)*y)/square;
      const foot=mixPt(a,b,clamp(t)),d=dist(v,foot);
      if(d<near){
        near=d;
        const endpoint=(i===1&&t<=0)||(i===samples.length-1&&t>=1);
        point=endpoint?v:foot;edge=endpoint?undefined:b.edge;
      }
    }
    if(edge!=null)index=e.points.indexOf(e.points.filter(onRoute)[edge]);
    return {index,point};
  }

  function trial(p,e,v,index){
    const points=e.points.filter(onRoute);
    const slot=index>=0?points.indexOf(e.points[index]):points.length;
    if(slot<=0)return;
    const appended={x:v.x,y:v.y,kind:'station'};
    points.splice(slot,0,appended);
    const g=geometry({points},p.meters,p.geo?.radius,p.smoothRoute);
    const count=points.slice(0,slot).filter(n=>n.kind==='station').length;
    const from=g.nodes[count-1]?.s,to=g.nodes[count].s;
    return {g,from,to};
  }

  function preview(c,p,cam,w,h,e,v,index=-1){
    const route=trial(p,e,v,index);
    if(!route)return;
    const {g,from=0,to}=route,screen=projection(cam,w,h);
    const first=screen(g.at(from));
    c.save();c.beginPath();c.moveTo(first.x,first.y);
    for(const pt of g.samples){
      if(pt.s<=from)continue;
      const q=screen(pt);c.lineTo(q.x,q.y);
      if(pt.s>=to)break;
    }
    c.setLineDash([6,6]);trace(c,2.5,e.color);
    c.restore();
  }

  function distance(c,p,cam,w,h,e,v,index=-1){
    const route=trial(p,e,v,index);
    if(!route||route.from===undefined)return;
    const km=(route.to-route.from)*p.meters/1000;
    const label='距上站  '+(km>0&&km<.001?'< 0.001':km.toFixed(km<.1?3:2))+' km';
    const point=projection(cam,w,h)(v);
    c.save();
    c.font='600 13px "Arial",'+fontStack;
    const width=Math.min(c.measureText(label).width+22,w-10),height=29;
    let x=point.x+15,y=point.y+15;
    if(x+width>w-10)x=point.x-width-15;
    if(y+height>h-98)y=point.y-height-15;
    x=clamp(x,5,w-width-5);y=clamp(y,5,h-height-5);
    rect(c,x,y,width,height,7,'#103f38f5');
    textAt(c,label,x+width/2,y+height/2+.5,13,600,'white','center',0,width-12);
    c.restore();
    return km;
  }

  return {scale,nearest,preview,distance};
})();
