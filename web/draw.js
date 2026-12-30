'use strict';
const fontStack='"Microsoft YaHei UI","Microsoft YaHei","PingFang SC",sans-serif';
const ink='#202326';
function textAt(c,s,x,y,size,weight=600,color=ink,align='left',halo=0,max=9999){
  if(!s&&s!==0)return;
  c.font=`${weight} ${size}px "Arial",${fontStack}`;
  c.textAlign=align;c.textBaseline='middle';c.lineJoin='round';
  if(halo){c.strokeStyle='#ffffffee';c.lineWidth=halo;c.strokeText(s,x,y,max)}
  c.fillStyle=color;c.fillText(s,x,y,max);
}
function rect(c,x,y,w,h,r,fill){
  c.fillStyle=fill;c.beginPath();c.roundRect(x,y,w,h,r);c.fill();
}
function shadow(c,draw){
  c.save();c.shadowColor='#16202455';c.shadowOffsetY=2*c.getTransform().a;c.shadowBlur=6*c.getTransform().a;
  draw();c.restore();
}
function projection(cam,w,h){
  return r=>({x:(r.x-cam.x)*cam.z+w/2,y:(r.y-cam.y)*cam.z+h/2});
}
const assets={
  seed:null,base:null,images:new Map(),
  async prepare(p){
    const urls=new Set([p.image,...p.events.filter(e=>e.type==='plan').map(e=>e.image)].filter(Boolean));
    for(const k of this.images.keys())if(!urls.has(k))this.images.delete(k);
    await Promise.all([...urls].map(async url=>{
      if(this.images.has(url))return;
      const img=new Image();img.src=url;await img.decode();this.images.set(url,img);
    }));
    if(p.baseType==='art'&&this.seed!==p.seed){
      const canvas=document.createElement('canvas');
      canvas.width=5600;canvas.height=3400;
      const c=canvas.getContext('2d',{alpha:false});
      c.fillStyle='#fff';c.fillRect(0,0,5600,3400);c.scale(2,2);c.translate(600,400);
      window.paintBase(c,p.seed);this.base=canvas;this.seed=p.seed;
    }
  }
};
function drawBase(c,p,cam,w,h,f=1){
  c.fillStyle='#fff';c.fillRect(0,0,w,h);
  const art=p.baseType==='art',img=art?assets.base:assets.images.get(p.image);
  if(!img||p.baseType==='blank'||f<=0)return;
  const width=art?2800:Math.min(1600,900*img.width/img.height),height=width*img.height/img.width;
  const corner=projection(cam,w,h)({x:800-width/2,y:450-height/2});
  c.save();c.globalAlpha*=p.opacity/100*f;
  c.drawImage(img,corner.x,corner.y,width*cam.z,height*cam.z);c.restore();
}
function linePath(c,g,until,screen){
  if(!g.samples.length)return;
  const p=screen(g.samples[0]);c.beginPath();c.moveTo(p.x,p.y);
  for(let i=1;i<g.samples.length;i++){
    const a=g.samples[i];
    if(a.s>until){const b=screen(g.at(until));c.lineTo(b.x,b.y);break}
    const b=screen(a);c.lineTo(b.x,b.y);
  }
}
function trace(c,width,color){
  c.lineWidth=width;c.strokeStyle=color;c.lineJoin='round';c.lineCap='round';c.stroke();
}
function circle(c,x,y,r,fill,stroke='',width=0){
  c.fillStyle=fill;c.beginPath();c.arc(x,y,r,0,2*Math.PI);c.fill();
  if(stroke)trace(c,width,stroke);
}
function depot(c,r,screen,z,color){
  if(!r.anchor)return;
  const a=screen(r.anchor),b=screen(r),len=dist(a,b),size=clamp(z,0.55,2.6);
  c.save();c.translate(a.x,a.y);c.rotate(Math.atan2(b.y-a.y,b.x-a.x));
  c.beginPath();c.moveTo(0,0);c.bezierCurveTo(len*.36,0,len*.47,-4*size,len,-4*size);
  trace(c,2*size,'white');trace(c,1.15*size,color);
  c.translate(len,-4*size);
  const l=Math.min(17*size,len*.61),h=r.kind==='depot'?3*size:1.9*size;
  c.beginPath();c.moveTo(-l,0);c.lineTo(-l*.7,-h);c.lineTo(0,-h);c.lineTo(0,h);c.lineTo(-l*.7,h);c.closePath();
  c.fillStyle='#fff';c.fill();c.fillStyle=color+'66';c.fill();trace(c,.85*size,color);c.restore();
}
function stationSymbol(c,type,x,y,size){
  if(!type)return;
  c.save();c.translate(x,y);c.scale(size/20,size/20);
  rect(c,-10,-10,20,20,4,'#fff');trace(c,1.4,'#252831');
  if(type==='铁路'){
    rect(c,-6,-7,12,12,3,'#252831');rect(c,-4.5,-5,9,5,1.2,'#fff');
    for(const k of [-1,1]){
      circle(c,3.5*k,2.5,1,'#fff');c.beginPath();c.moveTo(3*k,4);c.lineTo(6*k,8);trace(c,1.5,'#252831');
    }
  }else textAt(c,type==='机场'?'✈':type==='客运'?'B':type.slice(0,1),0,1,15,800,ink,'center');
  c.restore();
}
function drawNetwork(c,p,entries,cam,w,h,opt={}){
  const edit=!!opt.edit,show=opt.active,z=cam.z,screen=projection(cam,w,h);
  const lw=edit?clamp(6.8*z,4.5,11):clamp(4.65*z,1.7,14);
  const fs=(edit?clamp(10.7*z,11,20):clamp(8.1*z,7.8,24))*p.labels;
  const en=p.english&&(!edit||z>1),subsize=fs*.58;
  const spots=new Map(),labels=[];
  for(const {g,s} of entries){
    const l=g.line;
    if(!g.samples.length&&!g.extras.length)continue;
    for(const n of g.extras){
      if(n.s>s+.001)continue;
      if(n.kind!=='label')depot(c,n,screen,z,l.color);
      const b=screen(n);
      labels.push({n,...b,other:true,color:l.color});
    }
    if(g.samples.length){
      linePath(c,g,s,screen);
      trace(c,lw+Math.min(lw*.42,3),'#ffffffdf');
      if(l.suspended){
        c.save();c.setLineDash([lw*1.3,lw*1.65]);trace(c,lw*.8,'#8a939a');c.restore();
      }else trace(c,lw,l.color);
    }
    for(let i=0;i<g.nodes.length;i++){
      const n=g.nodes[i];if(n.s>s+.001)break;
      const pt=screen(n);
      if(pt.x< -240||pt.x>w+240||pt.y< -120||pt.y>h+120)continue;
      // A line can temporarily use a different platform at an interchange.
      const key=n.link+'@'+n.x.toFixed(4)+','+n.y.toFixed(4);
      let spot=spots.get(key);
      if(!spot){
        const a=g.at(n.s-3),b=g.at(n.s+3);
        spot={...pt,n,vertical:Math.abs(a.y-b.y)>Math.abs(a.x-b.x),color:l.color,lines:new Set(),ends:[]};
        spots.set(key,spot);
      }
      if(l.suspended||n.suspended)continue;
      if(!spot.lines.size){spot.color=l.color;spot.n=n}
      if(spot.lines.size&&n.name!==spot.n.name){
        const names=new Set([...spot.n.name.split(' / '),n.name]);
        spot.n={...spot.n,name:[...names].join(' / '),en:''};
      }
      spot.lines.add(l.no);
      if((!i||i===g.nodes.length-1)&&!spot.ends.some(v=>v.no===l.no))spot.ends.push(l);
      if(show===l.id)spot.active=true;
    }
  }
  if(edit){
    const g=entries.find(q=>q.g.line.id===show)?.g;
    if(g)for(const n of g.line.points){
      const a=screen(n);
      if(n.kind==='bend'){
        c.save();c.translate(a.x,a.y);c.rotate(Math.PI/4);rect(c,-3.2,-3.2,6.4,6.4,1,'white');trace(c,1.6,g.line.color);c.restore();
      }
      if(!onRoute(n))circle(c,a.x,a.y,3,g.line.color,'white',1.5);
      if(n.id===opt.selected)circle(c,a.x,a.y,Math.max(10,lw*1.35),'#29b99730','#037969',2.5);
    }
  }
  const dense=p.network&&spots.size>135&&z<1.15;
  const reserved=[];
  for(const spot of spots.values()){
    const {x,y,color,lines}=spot;
    const r=lw*(edit?.91:.73);
    if(!lines.size){
      spot.color='#78818b';
      circle(c,x,y,r,'#fff','#77818c',1.7);
      c.beginPath();c.moveTo(x-r*.65,y+r*.65);c.lineTo(x+r*.65,y-r*.65);trace(c,1.8,'#77818c');
    }else if(lines.size>1){
      circle(c,x,y,r*1.22,'white','#272b30',Math.max(1.5,lw*.24));
      circle(c,x,y,r*.59,color);
    }else circle(c,x,y,r*.81,edit?'white':color,edit?color:'white',Math.max(1.35,lw*.31));
    reserved.push([x-r,y-r,x+r,y+r]);
  }
  const all=[...spots.values(),...labels].sort((a,b)=>Number(!!b.active)-Number(!!a.active)||Number((b.lines?.size||0)>1)-Number((a.lines?.size||0)>1));
  for(const obj of all){
    const {n,x,y,vertical,other,color}=obj;
    if(edit&&z<.28&&!obj.active&&!obj.ends?.length&&!((obj.lines?.size||0)>1))continue;
    if(!n.name&&!n.en)continue;
    const f=other?fs*.8:fs,small=!!(en&&n.en),transfer=obj.lines?.size>1;
    if(dense&&!other&&!obj.active&&!transfer&&!obj.ends?.length&&n.id!==opt.selected)continue;
    c.font=`700 ${f}px "Arial",${fontStack}`;
    const chinese=c.measureText(n.name).width;
    c.font=`600 ${subsize}px Arial,${fontStack}`;
    const wide=clamp(Math.max(chinese,small?c.measureText(n.en).width:0)+3,5,f*11);
    const tall=f*1.1+(small?subsize*1.08:0);
    const gap=Math.max(6,lw*(transfer?1.32:1.04),lw*(edit?.91:.73)+1.5);
    const positions={right:[x+gap,y-tall/2],left:[x-gap-wide,y-tall/2],top:[x-wide/2,y-gap-tall],bottom:[x-wide/2,y+gap],
      tr:[x+gap,y-gap-tall],tl:[x-gap-wide,y-gap-tall],br:[x+gap,y+gap],bl:[x-gap-wide,y+gap]};
    let dirs=vertical?['right','left','tr','bl','br','tl','bottom','top']:['bottom','top','tr','bl','br','tl','right','left'];
    if(n.pos!=='auto'&&positions[n.pos])dirs=[n.pos,...dirs.filter(d=>d!==n.pos)];
    let place;
    for(const dir of dirs){
      const [ax,ay]=positions[dir];
      if((dir===n.pos&&!edit)||!reserved.some(([l,t,r,b])=>ax<r+1&&ax+wide>l-1&&ay<b+1&&ay+tall>t-1)){
        place=[ax,ay,dir];break;
      }
    }
    if(!place){
      if((p.network&&!other&&n.id!==opt.selected&&n.pos==='auto')||(edit&&z<.38)||(!transfer&&!obj.active&&z<1.5))continue;
      place=[...positions[dirs[0]],dirs[0]];
    }
    const [ax,ay,dir]=place,cx=ax+wide/2;
    reserved.push([ax,ay,ax+wide,ay+tall]);
    const halo=clamp(f*.23,2,5);
    textAt(c,n.name,cx,ay+f*.56,f,700,other||!obj.lines?.size?color:ink,'center',halo,wide);
    if(small)textAt(c,n.en,cx,ay+f*1.13+subsize*.47,subsize,600,other?color:'#34383c','center',halo*.69,wide);
    const above=['top','tr','tl'].includes(dir);
    if(n.symbol&&z>1.05)stationSymbol(c,n.symbol,cx,above?ay-f*.76:ay+tall+f*.8,f*1.24);
    if(!other&&obj.ends.length&&p.badges&&(!edit||z>.83)&&(!n.symbol||z<=1.05)){
      const s=f*1.2,yy=above?ay-s*.72:ay+tall+s*.72;
      obj.ends.forEach((l,i)=>{
        const xx=cx+(i-(obj.ends.length-1)/2)*s*1.18;
        if(reserved.some(([a,b,d,e])=>xx+s*.5>a&&xx-s*.5<d&&yy+s*.49>b&&yy-s*.49<e))return;
        reserved.push([xx-s*.55,yy-s*.5,xx+s*.55,yy+s*.5]);
        rect(c,xx-s*.55,yy-s*.5,s*1.1,s,s*.21,l.color);trace(c,1,'white');
        textAt(c,l.no,xx,yy+.3,s*.82,800,'white','center',0,s*.96);
      });
    }
  }
}
