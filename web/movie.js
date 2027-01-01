'use strict';
const blendCam=(a,b,t)=>({...mixPt(a,b,t),z:Math.exp(lerp(Math.log(a.z),Math.log(b.z),t))});
const fitCamera=(box,w,h,max=2)=>({x:box.x,y:box.y,z:Math.min(w/box.w,h/box.h,max)});
function overview(b,kind){
  const fixed=FilmFrame.overview(b,kind);
  if(fixed)return fixed;
  const cam=fitCamera(b.box,1090,b.project.hud?515:585,1.45);
  if(b.project.hud)cam.y+=30/cam.z;
  const {x,y,w,h}=b.box;
  if(isCity(b.project)&&x>=w/2&&x<=1600-w/2&&y>=h/2&&y<=900-h/2){
    cam.z=Math.max(.8,cam.z);
    cam.x=clamp(cam.x,640/cam.z,1600-640/cam.z);
    cam.y=clamp(cam.y,360/cam.z,900-360/cam.z);
  }
  return cam;
}
function phaseState(b,scene,t){
  const step=freePhaseState(b,scene,t);
  step.cam=FilmFrame.constrain(b,step.cam);
  return step;
}
function freePhaseState(book,scene,t){
  const p=book.project,{type,g,index}=scene;
  const start=g?.at(0),target={...start,z:p.zoom};
  const mapCam=overview(book,'outro');
  const prev=book.scenes[book.scenes.indexOf(scene)-1];
  const past=prev?.type==='line'?{...prev.g.at(prev.g.length),z:p.zoom}:prev?.type==='change'?changeCam(prev,p):prev?.type==='title'?overview(book,'title'):mapCam;
  if(type==='change')return {cam:blendCam(past,changeCam(scene,p),smooth(t/.28)),s:0,alpha:smooth(t/.1)};
  if(type==='intro'){
    const u=clamp(t/.85);
    const s=lerp(scene.from,scene.to,u);
    const cam=blendCam({...g.at(s),z:p.zoom},overview(book,'title'),smooth((t-.83)/.17));
    return {cam,s,alpha:1-smooth((t-.83)/.16)};
  }
  if(type==='line'){
    const lead=Math.min(1.05/scene.baseSeconds,.19);
    const f=clamp((t-lead)/(1-lead-.07));
    const q=f<.09?f*f/.18:f>.91?.91-(1-f)**2/.18:f-.045;
    const s=g.length*clamp(q/.91);
    const fly=smooth(t/lead);
    const cam=blendCam(past,{...target,...g.at(s)},fly);
    if(prev?.type==='line'){
      const span=dist(past,target)*p.zoom;
      cam.z/=1+Math.sin(Math.PI*fly)**2*clamp((span-580)/820,0,2.25);
    }
    return {cam,s,alpha:smooth(t/lead*2)};
  }
  if(type==='title')return {cam:overview(book,'title'),s:0,alpha:0};
  const u=smooth(t/Math.min(.38,1.5/scene.baseSeconds));
  return {cam:blendCam(past,mapCam,u),s:0,alpha:u};
}
function changeCam(scene,p){
  return fitCamera(scene.focus,850,408,Math.max(1.55,p.zoom));
}
function changeRibbon(c,scene,t,cam){
  const {event:e,subject,markers,error}=scene;
  const tone=error?'#b02e28':e.kind==='resume'?'#007661':['suspend','demolish','retire'].includes(e.kind)?'#914829':'#6740a0';
  const label=Chronicle.types[e.kind],message=error||subject;
  c.save();
  FilmDesign.heading(c,tone,label+'   '+message,e.note);
  const screen=projection(cam,1280,720);
  if(!error&&e.kind==='relocate'&&markers.length){
    const old=scene.before.find(g=>g.line.id===e.target)?.nodes.find(n=>n.link===e.link);
    if(old){
      const a=screen(old),b=screen(markers[0]);
      if(dist(a,b)>30){
        c.save();c.globalAlpha*=1-smooth((t-.68)/.26);
        c.setLineDash([6,6]);c.beginPath();c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);trace(c,2.5,tone);
        c.setLineDash([]);circle(c,a.x,a.y,6,'#fff',tone,2);
        textAt(c,'原址',a.x,a.y-18,15,700,tone,'center',3);
        c.restore();
      }
    }
  }
  if(!error)for(const n of markers){
    const pt=screen(n);
    circle(c,pt.x,pt.y,15+smooth(t%0.5*2)*12,'#ffffff12',tone+'ac',2.5);
  }
  c.restore();
}
function autoWrap(c,text,width,size,weight){
  c.font=`${weight} ${size}px Arial,${fontStack}`;
  const lines=[];
  for(const para of text.split('\n')){
    let line='';
    for(const ch of para){if(line&&c.measureText(line+ch).width>width){lines.push(line);line=''}line+=ch}
    lines.push(line);
  }
  return lines;
}
function drawDocument(c,e,t,alpha){
  const img=assets.images.get(e.image);
  const x=img?829:640,w=img?740:1140;
  c.save();c.globalAlpha*=alpha;
  c.fillStyle='#ffffffcc';c.fillRect(0,0,1280,720);
  if(img&&e.pageMode!=='full'){
    const z=Math.min(375/img.width,578/img.height);
    const a=img.width*z,b=img.height*z;
    shadow(c,()=>c.drawImage(img,237-a/2,360-b/2,a,b));
  }
  if(img&&e.pageMode==='full'){
    const fit=Math.min(1224/img.width,682/img.height);
    const iw=img.width*fit,ih=img.height*fit;
    shadow(c,()=>c.drawImage(img,(1280-iw)/2,(720-ih)/2,iw,ih));
    c.restore();return;
  }
  const title=e.name.startsWith('《')?e.name:'《'+e.name+'》';
  const titleLines=autoWrap(c,title,w,31,800);
  const body=autoWrap(c,e.body,w,24,700);
  const notes=autoWrap(c,e.note,w,18,500);
  const height=titleLines.length*46+body.length*38+notes.length*30+102;
  c.translate(x,360+18*(1-alpha));const shrink=Math.min(1,608/height);c.scale(shrink,shrink);
  let y=-height/2+23;
  for(const line of titleLines){textAt(c,line,0,y,31,800,'#16191e','center',0,w);y+=46}
  textAt(c,[e.date,e.ref].filter(Boolean).join('    '),0,y,21,500,ink,'center',0,w);
  y+=77;
  for(const line of body){
    c.font='700 24px Arial,'+fontStack;
    let a=-c.measureText(line).width/2;
    for(const part of line.split(/(仅为预测|架空规划|预计开通|仅供参考|虚构)/g)){
      textAt(c,part,a,y,24,700,/^(仅为预测|架空规划|预计开通|仅供参考|虚构)$/.test(part)?'#d71120':ink);
      a+=c.measureText(part).width;
    }y+=38;
  }
  y+=12;for(const line of notes){textAt(c,line,0,y,18,500,'#3b4147','center',0,w);y+=30}
  c.restore();
}
function frame(c,b,time){
  const p=b.project,{width,height}=c.canvas;
  c.save();c.setTransform(width/1280,0,0,height/720,0,0);
  const state=timeState(b,time);
  if(!state){c.fillStyle='white';c.fillRect(0,0,1280,720);c.restore();return}
  const {scene,t}=state,{type,g}=scene;
  const {cam,s,alpha}=phaseState(b,scene,t);
  const current=type==='intro'||type==='line';
  const change=type==='change';
  const entries=(change?scene.after:scene.before).map(g=>({g,s:g.length}));
  if(current)entries.push({g,s});
  if(scene.trial)entries.push({g:scene.trial,s:scene.trial.length,trial:true});
  const end=type==='outro',title=type==='title',plan=type==='plan';
  drawBase(c,p,cam,1280,720,end?1-.38*smooth((t-.42)/.45):1);
  c.save();
  if(isCity(p)){
    // Desaturate the road layer alone. This also works with older embedded city rasters.
    c.globalCompositeOperation='color';c.fillStyle='#738f948a';c.fillRect(0,0,1280,720);
    c.globalCompositeOperation='source-over';c.fillStyle='#f5f6ec25';c.fillRect(0,0,1280,720);
  }
  if(title)c.globalAlpha=1-smooth((t-.86)/.14);
  if(type==='intro'&&t>.83){
    const full=b.final.map(g=>({g,s:g.length}));
    c.globalAlpha=1-alpha;
    drawNetwork(c,p,full,cam,1280,720);
    c.globalAlpha=alpha;
  }
  drawNetwork(c,p,entries,cam,1280,720,{active:g?.line.id});
  c.restore();
  if(current||change||end){
    c.save();c.globalAlpha*=end?1-smooth((t-.62)/.29):alpha;
    if(current)FilmDesign.opening(c,g.line,g,scene);
    if(change)changeRibbon(c,scene,t,cam);
    if((current||change)&&p.mini)FilmDesign.locator(c,b,entries,cam);
    const date=change?scene.event.date:end?b.steps.filter(s=>s.event.type!=='plan').at(-1)?.event.date:g?.line.date;
    if(p.hud&&date)FilmDesign.status(c,entries,date,time/b.total);
    c.restore();
  }
  if(title){
    FilmDesign.title(c,b,t);
  }else if(plan)drawDocument(c,scene.event,t,smooth((t-.1)/.2)*(1-smooth((t-.85)/.15)));
  if(!title&&!plan)Measure.scale(c,p,cam,1280,720,false);
  if(!title&&!plan&&p.author){
    c.save();c.globalAlpha*=end?1:alpha;
    textAt(c,p.author,26,580,16,700,'#343b40','left',4,680);c.restore();
  }
  if(end&&p.network){
    textAt(c,'历史资料  Wikipedia contributors 及公开资料  CC BY-SA 4.0    github.com/GPDdev/GuiHui',26,704,12,500,'#344552','left',3,580);
  }
  if(isCity(p)||p.network){
    const info=end?'OpenFreeMap  © OpenMapTiles  © OpenStreetMap contributors    openstreetmap.org/copyright':'OpenFreeMap  © OpenMapTiles  © OpenStreetMap contributors';
    textAt(c,info,1254,704,end?14:12,500,'#344552','right',3,680);
  }
  c.restore();
}
