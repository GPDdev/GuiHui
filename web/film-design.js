'use strict';
// A station diagram, a locator and one progress ruler share a 1280 × 720 grid.
const FilmDesign=(()=>{
  const ink='#102f3c',jade='#007961',signal='#ff7742',paper='#fcfcf7',muted='#436169';
  function stationPair(c,x,y,color){
    rect(c,x-3,y-13,6,26,0,color);
    for(const k of [-1,1])circle(c,x,y+14*k,6,paper,color,4);
  }
  function heading(c,tone,title,detail){
    c.save();
    c.font='700 26px Arial,'+fontStack;
    const name=c.measureText(title).width;
    c.font='600 17px Arial,'+fontStack;
    const w=clamp(Math.max(name,c.measureText(detail).width)+84,256,956);
    shadow(c,()=>rect(c,26,24,w,86,6,paper+'fa'));
    stationPair(c,53,67,tone);
    textAt(c,title,79,detail?51:67,26,700,ink,'left',0,w-70);
    textAt(c,detail,80,85,17,600,muted,'left',0,w-70);
    c.restore();
  }
  function opening(c,l,g,scene){
    const first=g.nodes.find(n=>n.s===scene.from)||g.nodes[0];
    const last=g.nodes.find(n=>n.s===scene.to)||g.nodes.at(-1);
    const route=first&&last&&first!==last?first.name+'   →   '+last.name:first?.name||'区间';
    const name=l.name||l.no||l.mode||'线路';
    const identity=l.no&&!name.includes(l.no)?l.no+'   '+name:name;
    const label=[identity,l.phase,l.action].filter(Boolean).join('  ');
    const detail=[route,l.mode,l.train].filter(Boolean).join('    /    ');
    heading(c,l.color,label,detail);
  }
  function locator(c,b,entries,view){
    const cam=FilmFrame.overview(b)||fitCamera(b.box,1152,634,4.6);
    const w=192,h=108,z=cam.z*w/1280,screen=projection({...cam,z},w,h);
    c.save();c.translate(1062,24);
    shadow(c,()=>rect(c,0,0,w,h,5,paper+'f5'));
    c.clip();
    for(let x=24;x<w;x+=24)rect(c,x,0,1,h,0,'#33576511');
    for(let y=18;y<h;y+=18)rect(c,0,y,w,1,0,'#33576511');
    for(const {g,s} of entries){
      if(!g.samples.length)continue;
      linePath(c,g,s,screen);trace(c,2.4,g.line.suspended?'#9ba2a9':g.line.color);
    }
    const pt=screen(view),k=z/view.z;
    rect(c,pt.x-640*k,pt.y-360*k,1280*k,720*k,2,'#00947c13');
    trace(c,1.5,ink);c.restore();
  }
  function status(c,entries,date,progress){
    let km=0;
    const groups=new Map(),seen=new Set();
    for(const {g,s,trial} of entries){
      if(trial||g.line.suspended)continue;
      const dl=g.km*s/(g.length||1);km+=dl;
      const l=g.line;
      if(!groups.has(l.no))groups.set(l.no,{l,km:0});
      groups.get(l.no).km+=dl;
      for(const n of g.nodes)if(!n.suspended&&n.s<=s+.0001)seen.add(n.link);
    }
    c.save();c.translate(26,602);
    shadow(c,()=>rect(c,0,0,1228,86,7,paper+'fa'));
    rect(c,0,0,222,86,[7,0,0,7],ink);
    const parsed=String(date).match(/^(\d{4})(?:[-./](.+))?$/);
    const sub=parsed?.[2]?.replace(/[-/]/g,'.');
    textAt(c,parsed?.[1]||date,18,46,46,700,paper,'left',0,sub?108:185);
    textAt(c,sub|| (parsed?'年':''),138,50,23,600,'#9de7cf','left',0,71);
    const arr=[...groups.values()];
    const rows=arr.length>18?2:1,count=Math.ceil(arr.length/rows);
    const width=Math.min(78,662/Math.max(1,count));
    for(let i=0;i<arr.length;i++){
      const {l,km}=arr[i],x=245+(i%count)*width;
      if(rows===1){
        rect(c,x,18,width-9,5,2,l.color);
        textAt(c,l.no,x,39,18,700,ink,'left',0,width-8);
        textAt(c,km.toFixed(1),x,59,13,500,muted,'left',0,width-6);
      }else{
        const y=26+Math.floor(i/count)*28;
        rect(c,x,y-8,4,16,1,l.color);
        textAt(c,l.no,x+7,y,15,700,ink,'left',0,width-12);
      }
    }
    for(const x of [915,1058])rect(c,x,16,1,50,0,'#cddcd8');
    for(const [x,title,value] of [[936,'运营车站',seen.size],[1081,'运营里程  km',km.toFixed(1)]]){
      textAt(c,title,x,24,14,600,muted);
      textAt(c,value,x,53,30,700,ink,'left',0,123);
    }
    const done=clamp(progress)*972;
    rect(c,242,77,972,2,0,'#cddcd8');
    rect(c,242,77,done,2,0,jade);
    for(let x=0;x<=972;x+=54)rect(c,242+x,74,1.5,6,0,x<done?jade:'#aec6bf');
    circle(c,242+done,78,5,signal,paper,1.5);
    c.restore();
  }
  function title(c,b,t){
    const p=b.project,a=smooth(t/.23)*(1-smooth((t-.82)/.18));
    const dates=b.steps.map(s=>s.event.date?.match(/^\d{4}/)?.[0]).filter(Boolean);
    const years=[...new Set([dates[0],dates.at(-1)])].filter(Boolean).join('   —   ');
    c.save();c.globalAlpha*=a;
    c.fillStyle='#f7f8f2eb';c.fillRect(0,0,1280,720);
    c.translate(0,15*(1-a));
    textAt(c,years,640,210,25,700,jade,'center');
    textAt(c,p.title,640,317,96,900,ink,'center',0,1110);
    const k=smooth((t-.04)/.47);
    rect(c,318,411,644,3,1,'#cbdbd6');rect(c,318,411,k*644,3,1,jade);
    for(let i=0;i<=4;i++)circle(c,318+i*161,412,6,paper,k>=i/4?jade:'#a5c0b9',3);
    circle(c,318+k*644,412,10,signal,paper,3);
    textAt(c,p.subtitle||'城市轨道交通发展史',640,490,32,600,muted,'center',0,1110);
    c.restore();
  }
  return {heading,opening,locator,status,title};
})();
