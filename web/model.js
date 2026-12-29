'use strict';
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const lerp=(x,y,t)=>x+(y-x)*t;
const smooth=t=>clamp(t)**2*(3-2*clamp(t));
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const mixPt=(a,b,f)=>({x:lerp(a.x,b.x,f),y:lerp(a.y,b.y,f)});
const uid=()=>crypto.randomUUID().slice(0,13);
const colors=['#be2443','#0985c5','#f18b1c','#0ca371','#8242aa','#0ba9b1','#ce589c','#795443'];
const types=['地铁','轻轨','有轨电车','市域铁路','单轨','磁浮','城际铁路','其他'];
const kinds={station:'车站',bend:'折点',depot:'车辆段',yard:'停车场',label:'注记'};
const onRoute=p=>['station','bend'].includes(p.kind);
const stations=l=>l.points.filter(p=>p.kind==='station');
const lineName=l=>l.name||l.no+'号线';
const numberLines=ls=>new Set(ls.map(l=>l.no)).size;
const durationText=t=>String(Math.floor(t/60)).padStart(2,'0')+':'+String(Math.floor(t%60)).padStart(2,'0');
const newLine=(no=1)=>({type:'line',id:uid(),name:no+'号线',no:String(no),mode:'地铁',color:colors[(no-1)%colors.length],date:new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10),phase:'一期',action:'开通运营',train:'6B编组',km:0,seconds:8,points:[]});
const newPlan=()=>({type:'plan',id:uid(),name:'城市轨道交通建设规划',date:'2027-01-01',ref:'',body:'规划线路及开通时间仅为预测，请以实际开通为准。',note:'',image:'',seconds:5});
const point=(kind,x,y,name='',en='',pos='auto')=>({kind,x,y,name,en,pos,id:uid(),link:uid(),symbol:''});
function emptyProject(title='我的城市轨道交通发展史'){
  return {version:1,title,subtitle:'',author:'',baseType:'art',seed:42,meters:26,opacity:88,image:'',geo:null,events:[],
    introId:'',from:'',to:'',introSec:3.5,titleSec:3,outroSec:4,zoom:2.45,english:true,mini:true,hud:true,badges:true,labels:1};
}
function example(){
  const p=emptyProject('澜江地铁');
  p.subtitle='澜江市轨道交通发展史与未来规划（2008–2035+）';
  p.author='澜江轨道交通  /  架空演示';
  const refs={};
  function add(n,date,km,seconds,rows,extra={}){
    const l={...newLine(n),date,km,seconds,...extra};
    for(const row of rows){
      if(typeof row==='string'){
        l.points.push({...refs[row],id:uid()});continue;
      }
      const [x,y,name,en,pos,symbol]=row;
      const r=point(name?'station':'bend',x,y,name,en,pos);
      if(symbol)r.symbol=symbol;
      if(name)refs[name]=r;
      l.points.push(r);
    }
    p.events.push(l);return l;
  }
  const a=add(1,'2008-09-28',21.6,9,[
    [281,472,'西津','Xijin','bottom'],[374,472,'梧桐路','Wutong Rd.','top'],[416,472],
    [466,425],[510,425,'博物馆','Museum','top'],[552,425],[570,447],[608,447,'西湖公园','West Lake Park','bottom'],
    [660,447],[702,405],[747,405,'人民广场','People’s Square','bottom'],[814,405,'东门','Dongmen','top'],
    [883,403,'澜江站','Lanjiang Railway Station','bottom','铁路'],[913,403],[963,369],[1002,369,'体育中心','Sports Center','top'],
    [1076,369,'东平路','Dongping Rd.','bottom'],[1141,369],[1174,355],[1240,355,'澜江东站','Lanjiang East','top','铁路']
  ],{action:'开通试运营'});
  a.points.push(point('depot',230,411,'西津车辆段','Xijin Depot','top'));
  const b=add(2,'2013-06-16',18.9,8,[
    [639,143,'北城','Beicheng','right'],[639,207,'松林路','Songlin Rd.','right'],[639,234],[698,279],[747,279,'市民中心','Civic Center','top'],
    [747,341,'澜江大桥','Lanjiang Bridge','right'],'人民广场',[747,487,'文庙','Wenmiao','right'],[747,549],[697,600],
    [652,600,'青园路','Qingyuan Rd.','left'],[652,654,'大学城','University Town','right'],[652,726,'南溪','Nanxi','right']
  ],{train:'6A编组'});
  b.points.push(point('yard',583,759,'南溪停车场','Nanxi Yard','left'));
  add(3,'2018-12-26',16.3,7.5,[
    [449,655,'松山','Songshan','top'],[503,600],'青园路',[762,600,'新街口','Xinjiekou','bottom'],
    [843,600],[883,558],[883,503,'老港','Old Port','right'],'澜江站',[883,279,'图书馆','Library','right'],[883,189,'北站','North Station','left','铁路']
  ],{mode:'轻轨',train:'4B编组'});
  add(4,'2022-05-01',12.7,6.5,[
    [385,217,'文创园','Arts Quarter','top'],[485,217,'镜湖','Jinghu','bottom'],[513,217],[563,269],[596,279],
    '市民中心','图书馆',[965,279,'新博路','Xinbo Rd.','top'],[1002,279],'体育中心',[1002,460,'滨江','Riverside','right']
  ],{no:'T1',name:'滨江有轨电车',mode:'有轨电车',train:'5模块',phase:'首通段'});
  p.events.push({...newPlan(),date:'2024-08-15',name:'澜江市城市轨道交通第三期建设规划（2025—2035年）',ref:'澜规交〔2024〕18号',body:'以下为远期规划，线路走向及开通时间仅为预测。',note:'本片为架空城市演示，所列地名与规划文件均属虚构。',seconds:4.6});
  const e=add(5,'2029-10-01',19.8,8,[
    [1116,699,'南湖','South Lake','right'],[1075,657],[1002,657,'会展中心','Exhibition Center','bottom'],[1002,562,'江南新城','Jiangnan New Town','right'],
    '滨江',[1058,460,'云台路','Yuntai Rd.','bottom'],[1151,460],[1240,403],'澜江东站',[1240,269,'空港新城','Airport City','right'],[1240,187],[1340,187,'澜江机场','Lanjiang Airport','top','机场']
  ],{name:'机场快线',no:'S1',mode:'市域铁路',action:'预计开通运营',train:'4D编组'});
  e.points.push(point('depot',1370,261,'空港车辆段','Airport Depot','bottom'));
  const f=add(6,'2035+',16.1,7.5,[
    [424,558,'林场','Linchang','bottom'],[491,558,'西山路','Xishan Rd.','top'],[579,558],[608,506],'西湖公园',
    [608,383,'澜西路','Lanxi Rd.','left'],[608,317],[681,227],[747,227,'文化宫','Cultural Palace','top'],[826,227],[883,189,'北站','North Station','left','铁路'],[1026,189,'科创园','Science Park','top']
  ],{name:'4号线',no:'4',phase:'一期',action:'规划线路走向',train:'6B编组'});
  const north=stations(f).at(-2);north.link=stations(p.events[2]).at(-1).link;
  p.introId=f.id;p.from=stations(f)[1].id;p.to=stations(f).at(-1).id;
  return p;
}

// A bend is a geometric control, never a counted station. Stations lie exactly on the sampled path.
function geometry(l,meters,radius=26){
  const route=l.points.filter(onRoute), samples=[],nodes=[],extras=[];
  let length=0;
  function emit(q){
    if(samples.length)length+=dist(samples.at(-1),q);
    samples.push({x:q.x,y:q.y,s:length});
  }
  for(let i=0;i<route.length;i++){
    const a=route[i-1],r=route[i],b=route[i+1];
    if(a&&b&&r.kind==='bend'&&!r.trackAnchor){
      const u=mixPt(r,a,Math.min(.49,radius/(dist(a,r)||1)));
      const v=mixPt(r,b,Math.min(.49,radius/(dist(b,r)||1)));
      emit(u);
      for(let j=1;j<=20;j++){
        const t=j/20;
        emit(mixPt(mixPt(u,r,t),mixPt(r,v,t),t));
      }
    }else emit(r);
    if(r.kind==='station')nodes.push({...r,s:length});
  }
  for(const r of l.points.filter(q=>!onRoute(q))){
    const anchor=nodes.find(n=>n.id===r.anchor)||nodes.reduce((a,n)=>!a||dist(n,r)<dist(a,r)?n:a,null);
    extras.push({...r,anchor,s:anchor?.s||0});
  }
  const km=l.km>0?l.km:length*meters/1000;
  function at(s){
    if(!samples.length)return {x:800,y:450};
    let lo=0,hi=samples.length-1;
    while(lo<hi){const mid=(hi+lo)>>1;if(samples[mid].s<s)lo=mid+1;else hi=mid}
    if(lo===0)return samples[0];
    const a=samples[lo-1],b=samples[lo];
    return mixPt(a,b,clamp((s-a.s)/(b.s-a.s||1)));
  }
  return {line:l,samples,length,km,nodes,extras,at};
}
function bounds(points){
  let x=Infinity,y=Infinity,u=-Infinity,v=-Infinity;
  for(const p of points){x=Math.min(x,p.x);y=Math.min(y,p.y);u=Math.max(u,p.x);v=Math.max(v,p.y)}
  if(!points.length)return {x:800,y:450,w:1500,h:820};
  return {x:(x+u)/2,y:(y+v)/2,w:Math.max(10,u-x),h:Math.max(10,v-y)};
}
function compile(p){
  const lines=p.events.filter(e=>e.type==='line').map(l=>geometry(l,p.meters,p.geo?.radius));
  const valid=lines.filter(g=>g.nodes.length>=2&&g.length>0||
    g.line.infill&&g.nodes.length===1||g.line.trackOpening&&g.length>0);
  const routes=valid.filter(g=>g.nodes.length>=2&&g.length>0);
  const chosen=routes.find(g=>g.line.id===p.introId)||routes.at(-1);
  const scenes=[];
  let total=0;
  function add(type,seconds,name,data={}){
    if(seconds<=0)return;
    scenes.push({type,seconds,name,start:total,...data});total+=seconds;
  }
  if(chosen){
    const start=chosen.nodes.find(n=>n.id===p.from)||chosen.nodes[0];
    let end=chosen.nodes.find(n=>n.id===p.to)||chosen.nodes.at(-1);
    if(end.s<=start.s)end=chosen.nodes.at(-1);
    add('intro',p.introSec,'线路片头',{g:chosen,index:valid.indexOf(chosen),from:start.s<end.s?start.s:0,to:end.s});
  }
  add('title',p.titleSec,'片名');
  let index=0;
  for(const e of p.events){
    if(e.type==='plan')add('plan',e.seconds,e.name,{event:e,index});
    else if(valid[index]?.line.id===e.id){
      add('line',e.seconds,lineName(e)+' '+e.phase,{event:e,g:valid[index],index});index++;
    }
  }
  add('outro',p.outroSec,'全网总览',{index});
  return {project:p,lines,valid,routes,scenes,total,box:bounds(valid.flatMap(g=>g.line.points)),count:new Set(valid.flatMap(g=>g.nodes.map(n=>n.link))).size,km:valid.reduce((sum,g)=>sum+g.km,0)};
}
function timeState(book,time){
  const scene=book.scenes.find(s=>time<s.start+s.seconds)||book.scenes.at(-1);
  if(!scene)return null;
  const t=clamp((time-scene.start)/scene.seconds);
  return {scene,t,sec:t*scene.seconds};
}
