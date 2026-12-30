'use strict';
const blendCam=(a,b,t)=>({...mixPt(a,b,t),z:Math.exp(lerp(Math.log(a.z),Math.log(b.z),t))});
const fitCamera=(box,w,h,max=2)=>({x:box.x,y:box.y,z:Math.min(w/box.w,h/box.h,max)});
function overview(b,kind){
  const cam=fitCamera(b.box,kind==='title'?1040:1030,kind==='title'?400:577,1.45);
  if(kind==='title')cam.y+=78/cam.z;
  else if(b.project.hud)cam.x-=69/cam.z;
  return cam;
}
function phaseState(book,scene,t){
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
    const lead=Math.min(1.05/scene.seconds,.19);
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
  const u=smooth(t/Math.min(.38,1.5/scene.seconds));
  return {cam:blendCam(past,mapCam,u),s:0,alpha:u};
}
function changeCam(scene,p){
  return fitCamera(scene.focus,850,408,Math.max(1.55,p.zoom));
}
function changeRibbon(c,scene,t,cam){
  const {event:e,subject,markers,error}=scene;
  const tone=error?'#b02e28':e.kind==='resume'?'#007661':['suspend','demolish','retire'].includes(e.kind)?'#914829':'#6740a0';
  const label=Chronicle.types[e.kind],message=error||subject;
  c.save();c.font='700 22px '+fontStack;
  const width=clamp(Math.max(c.measureText(message).width,c.measureText(e.note).width*.78)+168,328,940);
  shadow(c,()=>rect(c,-10,18,width+10,e.note?83:55,11,'#fffffff7'));
  rect(c,16,27,112,37,7,tone);
  textAt(c,label,72,46,20,800,'white','center',0,102);
  textAt(c,message,144,46,22,700,ink,'left',0,width-155);
  if(e.note)textAt(c,e.note,19,81,16,600,'#435159','left',0,width-32);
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
function miniature(c,b,entries){
  const cam=fitCamera(b.box,182,145,.75),screen=projection(cam,214,174);
  c.save();c.translate(1066,0);
  shadow(c,()=>rect(c,0,-10,222,184,13,'#fffffff0'));
  for(const {g,s} of entries){
    linePath(c,g,s,screen);trace(c,2.8,g.line.suspended?'#9ba2a9':g.line.color);
  }
  c.restore();
}
function openingRibbon(c,l,g,scene){
  const first=g.nodes.find(n=>n.s===scene.from)||g.nodes[0];
  const last=g.nodes.find(n=>n.s===scene.to)||g.nodes.at(-1);
  const name=l.name===l.no+'号线'?'':l.name+' ';
  const route=first&&last&&first!==last?first.name+'–'+last.name:first?.name||'区间';
  const description=name+l.phase+'（'+route+'）'+l.action;
  const stock=l.train?'〔'+l.train+'〕':'';
  c.font='700 21px '+fontStack;
  const w=Math.min(780,c.measureText(description).width+9);
  const bw=stock?Math.min(146,c.measureText(stock).width):0;
  shadow(c,()=>rect(c,-12,18,128+w+bw,50,10,'#fffffff2'));
  rect(c,18,24,80,38,7,l.color);
  textAt(c,l.no,39,44,32,900,'white','center',0,38);
  textAt(c,name||l.mode!=='地铁'?l.mode:'号线',77,36,14.5,700,'white','center',0,36);
  textAt(c,'Line '+l.no,77,53,10.5,700,'white','center',0,35);
  textAt(c,description,106,43,21,700,'#141519','left',0,w);
  if(stock)textAt(c,stock,106+w,43,18,700,l.color,'left',0,bw);
}
function wedge(c,y,w,h,cut){
  shadow(c,()=>{
    c.beginPath();c.moveTo(-12,y);c.lineTo(w-12,y);c.quadraticCurveTo(w+4,y,w-4,y+9);
    c.lineTo(w-cut,y+h-5);c.quadraticCurveTo(w-cut-5,y+h,w-cut-15,y+h);
    c.lineTo(-12,y+h);c.closePath();c.fillStyle='#ffffffed';c.fill();
  });
}
function statusPanel(c,entries,date,explain){
  let km=0,roll=1;
  const groups=new Map(),seen=new Set();
  for(const {g,s,trial} of entries){
    if(trial||g.line.suspended)continue;
    const dl=g.km*s/(g.length||1);km+=dl;
    const l=g.line;
    if(!groups.has(l.no))groups.set(l.no,{l,km:0});
    groups.get(l.no).km+=dl;
    for(const n of g.nodes){
      if(n.suspended||n.s>s+.0001||seen.has(n.link))continue;
      seen.add(n.link);
      if(g===entries.at(-1).g&&s<g.length)roll=Math.min(roll,smooth((s-n.s)/Math.min(16,g.length*.055)));
    }
  }
  const num=km.toFixed(1),mw=104+num.length*13;
  wedge(c,234,mw,51,15);
  textAt(c,num,mw-60,262,41,800,ink,'right',0,mw-67);
  textAt(c,'km',mw-54,268,20,700);
  shadow(c,()=>rect(c,40,308,seen.size>99?69:58,54,8,'#fffffff2'));
  c.save();c.beginPath();c.rect(36,309,76,51);c.clip();
  textAt(c,seen.size,70,337+51*(1-roll),34,800,ink,'center');
  if(roll<1)textAt(c,Math.max(0,seen.size-1),70,337-51*roll,34,800,ink,'center');
  c.restore();
  if(explain>0){
    c.save();c.globalAlpha*=explain;
    textAt(c,'← 运营里程',mw+9,261,23,700,ink,'left',4);
    textAt(c,'← 车站数量',119,336,23,700,ink,'left',4);c.restore();
  }
  const parts=String(date).match(/^(\d{4})(?:[-./](.+))?$/);
  const main=parts?parts[1]:date,sub=parts?.[2]||'';
  if(sub)wedge(c,455,188,61,56);
  wedge(c,385,258,85,70);
  textAt(c,main,12,431,79,800,ink,'left',0,parts?180:218);
  if(parts)textAt(c,'年',198,410,26,800);
  if(sub)textAt(c,sub,68,495,37,800,ink,'center',0,119);
  const size=Math.min(35,1160/(groups.size||1));
  shadow(c,()=>rect(c,-10,665,65+groups.size*size,70,9,'#ffffffef'));
  circuitLogo(c,24,693,30,'#bc1d35');
  let k=0;
  for(const {l,km} of groups.values()){
    const x=54+size*k++;
    rect(c,x,674,size-4,39,5,l.color);
    textAt(c,l.no,x+size/2-2,688,24,800,'white','center',0,size-6);
    textAt(c,km.toFixed(1),x+size/2-2,706,11.5,700,'white','center',0,size-6);
  }
}
function circuitLogo(c,x,y,s,col){
  c.save();c.translate(x,y);c.scale(s/30,s/30);
  circle(c,0,0,13,'white',col,2.7);
  rect(c,-7,-9,14,16,3,col);rect(c,-5,-6,10,6,1.3,'white');
  for(const k of [-1,1]){circle(c,k*4,3.5,1.3,'white');c.beginPath();c.moveTo(k*4,6);c.lineTo(k*8,12);trace(c,2,col)}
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
  const {scene,t,sec}=state,{type,g,index}=scene;
  const {cam,s,alpha}=phaseState(b,scene,t);
  const current=type==='intro'||type==='line';
  const change=type==='change';
  const entries=(change?scene.after:scene.before).map(g=>({g,s:g.length}));
  if(current)entries.push({g,s});
  if(scene.trial)entries.push({g:scene.trial,s:scene.trial.length,trial:true});
  const end=type==='outro',title=type==='title',plan=type==='plan';
  drawBase(c,p,cam,1280,720,end?1-smooth((t-.27)/.54):title?.8:1);
  c.save();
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
    if(current){
      openingRibbon(c,g.line,g,scene);
      if(p.mini)miniature(c,b,entries);
    }
    if(change){
      changeRibbon(c,scene,t,cam);
      if(p.mini)miniature(c,b,entries);
    }
    const date=change?scene.event.date:end?b.steps.filter(s=>s.event.type!=='plan').at(-1)?.event.date:g?.line.date;
    if(p.hud&&date)statusPanel(c,entries,date,type==='line'&&index===0?1-smooth((sec-2.6)/.8):0);
    c.restore();
  }
  if(title){
    const a=smooth(t/.23)*(1-smooth((t-.82)/.18));
    c.save();c.globalAlpha*=a;
    const gr=c.createLinearGradient(0,396,0,720);
    gr.addColorStop(0,'#ffffff00');gr.addColorStop(1,'#ffffffee');c.fillStyle=gr;c.fillRect(0,396,1280,324);
    textAt(c,p.title,62-136*(1-a),522,95,900,'#1b1d20','left',4,1150);
    textAt(c,p.subtitle||'城市轨道交通发展史',65-218*(1-smooth((t-.07)/.27)),630,42,700,'#232529','left',4,1144);
    c.restore();
  }else if(plan)drawDocument(c,scene.event,t,smooth((t-.1)/.2)*(1-smooth((t-.85)/.15)));
  if(!title&&!plan)Measure.scale(c,p,cam,1280,720,false);
  if(!title&&!plan&&p.author){
    c.save();c.globalAlpha*=end?1:alpha;
    textAt(c,p.author,1254,p.network?611:isCity(p)?677:694,16,700,'#343b40','right',4,405);c.restore();
  }
  if(end&&p.network){
    textAt(c,'历史资料  Wikipedia contributors 及公开资料  CC BY-SA 4.0    github.com/GPDdev/GuiHui',1260,634,12,500,'#344552','right',3,590);
  }
  if(isCity(p)||p.network){
    const info=end?'OpenFreeMap  © OpenMapTiles  © OpenStreetMap contributors    openstreetmap.org/copyright':'OpenFreeMap  © OpenMapTiles  © OpenStreetMap contributors';
    textAt(c,info,1260,p.network?653:704,end?14:12,500,'#344552','right',3,680);
  }
  c.restore();
}
