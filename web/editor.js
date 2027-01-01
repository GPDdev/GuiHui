'use strict';
const positions=[['auto','自动'],['top','上方'],['bottom','下方'],['left','左侧'],['right','右侧'],['tl','左上'],['tr','右上'],['bl','左下'],['br','右下']];
const modes={select:'选择',station:'设站',bend:'折点',depot:'车辆段',label:'标注'};
const hints={select:'点击站点编辑，拖动站点移位，滚轮缩放',station:'点击设站，点已有站换乘，点线段插站',bend:'点击线段插入折点，点空白处继续延伸',depot:'点击地图放置车辆段，可在右侧改为停车场',label:'点击地图添加独立文字标注'};
function paintEvents(){
  const ls=project.events.filter(v=>v.type==='line');
  $('events').innerHTML=project.events.map(e=>{
    if(e.type==='change')return HistoryUI.card(e);
    const issue=book.issues.find(i=>i.event===e);
    const plan=e.type==='plan',name=plan?e.name:lineName(e)+(e.imported&&e.phase?' '+e.phase:'');
    return `<button class="event ${e.id===eventId?'on':''}" data-act="choose" data-id="${e.id}" title="${esc(name+'  '+e.date)}">
    <span class="badge" style="background:${plan?'#8b7655':e.color}">${plan?icon('doc'):esc(e.no)}</span>
    <span class="copy"><b>${esc(name)}</b><small>${esc(e.date)}${plan?'':'　'+stations(e).length+' 站'}</small></span>
    <span class="tag">${issue?'<span class="issue">需修正</span>':esc(plan?'规划':e.mode)}</span></button>`;
  }).join('')||fields(help('点击上方“新建线路”，在地图上标出第一座车站。'));
  const revised=book.steps.some(s=>s.event.type==='change');
  $('overview').title=revised?'最终运营线网':'工程统计';
  $('overview').innerHTML=[[revised?book.lineCount:numberLines(ls),'线路'],[revised?book.count:new Set(ls.flatMap(l=>stations(l).map(n=>n.link))).size,'车站'],[book.km.toFixed(1),'公里']].map(([v,t])=>`<div><b>${v}</b><small>${t}</small></div>`).join('');
}
function paintPalette(){
  cityControls();
  HistoryUI.compareControls();
  $('smoothToggle').classList.toggle('on',!!project.smoothRoute);
  $('smoothToggle').setAttribute('aria-pressed',String(!!project.smoothRoute));
  const l=activeEvent(),ok=l?.type==='line'&&!HistoryUI.view();
  $('palette').style.display=ok?'flex':'none';
  $('palette').innerHTML=Object.entries(modes).map(([k,v])=>`<button data-act="tool" data-tool="${k}" class="${mode===k?'on':''}" title="${hints[k]}">${icon(k)}${v}</button>`).join('');
  $('hint').textContent=HistoryUI.view()?'查看历史线网，拖动平移，滚轮缩放':ok?hints[mode]:l?'点击右侧“预览本段”查看规划文件':'先新建一条线路';
  mapCanvas.title='';
  mapCanvas.style.cursor=ok&&mode!=='select'?'crosshair':'grab';
}
function selectEvent(id,pt='',tool='select'){
  HistoryUI.reset();eventId=id;pointId=pt;mode=tool;hover=null;hideSides();
  if(activeEvent()?.type==='change')HistoryUI.focus();
  paintEvents();paintPalette();paintProps();drawEditor();
  $('events').querySelector('.on')?.scrollIntoView({block:'nearest'});
}
function setTool(t){
  if(activeEvent()?.type!=='line')return;
  HistoryUI.reset();mode=t;hover=null;
  if(pointId){pointId='';paintProps()}
  paintPalette();drawEditor();
}
const moveButtons=(i,count)=>row(i>0?btn('move-up','up','','上移一位'):'',i+1<count?btn('move-down','down','','下移一位'):'',btn('delete','trash','','删除','danger'));
function propsHead(s,buttons=''){return `<div class="head"><h2>${s}</h2>${buttons}</div>`}
function paintProps(){
  const e=activeEvent(),n=activePoint(),panel=$('inspector');
  if(!e){panel.innerHTML=propsHead('属性')+fields(help('选择线路或规划文件后，可在此处编辑。'));return}
  if(e.type==='change'){panel.innerHTML=HistoryUI.details(e);return}
  if(n){
    const transfer=project.events.filter(v=>v.points?.some(p=>p.kind==='station'&&p.link===n.link));
    const names=transfer.map(lineName).join('、');
    const geo=project.geo&&project.baseType==='image'?RailGeo.toCoord(project.geo,n.x,n.y):null;
    const i=e.points.indexOf(n);
    const extras=n.kind==='depot'||n.kind==='yard';
    panel.innerHTML=propsHead(row(btn('back','left','','返回线路属性'),kinds[n.kind]+'属性'),moveButtons(i,e.points.length))+
    '<div class="scroll">'+fields(
      `<div class="row"><span class="badge" style="background:${e.color}">${esc(e.no)}</span><b class="ellipsis">${esc(lineName(e))}</b></div>`,
      field('kind','标记类型',n.kind,{choices:Object.entries(kinds)}),
      ...(n.kind==='bend'?[]:[
        field('name',n.kind==='station'?'车站名称':'名称',n.name,{limit:65}),
        field('en','英文名称',n.en,{hint:'可留空',limit:120}),
        field('pos','文字位置',n.pos,{choices:positions}),
        n.kind==='station'?field('symbol','接驳图标',n.symbol,{choices:[['','无'],'铁路','机场','客运']}):'',
        extras?field('anchor','出入段线接入站',n.anchor||'',{choices:[['','自动连接最近车站'],...stations(e).map(p=>[p.id,p.name])]}):'',
        transfer.length>1?help('换乘线路为 '+esc(names)+'，名称和位置会同步。')+btn('unlink',null,'解除换乘','','outline'):''
      ]),
      geo?two(num('lng','经度',+geo[0].toFixed(6),-180,180),num('lat','纬度',+geo[1].toFixed(6),-85,85)):
      two(num('x','水平位置',+n.x.toFixed(2),-600,2200),num('y','垂直位置',+n.y.toFixed(2),-400,1300)),
      two(btn('back','left','返回线路','','outline'),btn('continue','plus','继续设站','','primary')),
      help('拖动地图上的标记可以移位。用右上角箭头调整顺序。')
    )+'</div>';
    return;
  }
  const head=propsHead(e.type==='plan'?'规划文件':'线路属性',moveButtons(project.events.indexOf(e),project.events.length));
  const duration=num('seconds','时长（秒）',e.seconds,1,3600);
  if(e.type==='plan'){
    panel.innerHTML=head+'<div class="scroll">'+fields(
      field('name','文件标题',e.name,{limit:160}),two(field('date','发布日期',e.date,{limit:24}),duration),
      field('ref','文号或发布单位',e.ref),field('body','正文',e.body,{kind:'area',limit:650}),field('note','附注',e.note,{kind:'area',limit:180}),
      e.image?`<img class="thumb" alt="规划文件插页" src="${e.image}">`:'',
      e.image?field('pageMode','插页版式',e.pageMode||'side',{choices:[['side','左图右文'],['full','整页展示，仅显示插图']]}):'',
      btn('plan-image','doc',e.image?'更换插页':'插入 PDF 或图片','','outline'),e.image?btn('clear-page','trash','移除插页','','danger'):'',
      btn('clip','eye','预览本段','','primary'),help('可只填写文字，也可加入一页 PDF、PNG、JPEG 或 WebP。每个章节展示一页，位置由左侧顺序决定。')
    )+'</div>';return;
  }
  const geom=book.lines.find(g=>g.line.id===eventId);
  const issue=book.issues.find(i=>i.event===e);
  const rows=e.points.map(n=>`<button class="point ${onRoute(n)?n.kind:'off'}" data-act="node" data-id="${n.id}">
    <i></i><b>${esc(n.kind==='bend'?'折点':n.name||kinds[n.kind])}</b><small>${esc(n.en||(!onRoute(n)?kinds[n.kind]:''))}</small></button>`);
  panel.innerHTML=head+'<div class="scroll">'+fields(
    ...(issue?['<div class="issue">'+esc(issue.error)+'</div>']:[]),
    two(field('name','线路名称',e.name,{limit:36}),field('no','编号',e.no,{limit:5})),
    two(field('mode','交通制式',e.mode,{choices:types}),field('color','线路颜色',e.color,{kind:'color'})),
    `<div class="palette">${colors.map(col=>`<button class="swatch ${e.color===col?'on':''}" title="线路色 ${col}" style="--col:${col}" data-act="swatch" data-color="${col}"></button>`).join('')}</div>`,
    two(field('date','开通日期',e.date,{limit:16,hint:'2035+'}),field('phase','建设阶段',e.phase,{limit:24})),
    two(field('action','事件描述',e.action,{limit:40}),field('train','列车编组',e.train,{limit:16})),
    two(num('km','本段里程（km）',e.km,0,9999),duration),
    help('里程填 0 按地图估算，当前为 '+ '<span id="kilometers">'+geom.km.toFixed(2)+'</span> km。相同编号的区段合并计算里程。'),
    two(btn('extend','plus','新建延伸段','','outline'),btn('clip','eye','预览本段','','outline')),
    ...(book.steps.some(s=>s.event===e)?[btn('compare-state','history','查看开通时的线网','','outline')]:[])
  )+fields(
    `<div class="row between"><h3>站点与标记　${stations(e).length} 站</h3>${btn('reverse','reverse','','反转线路走向')}</div>`,
    `<div class="route" style="--col:${e.color}">${rows.join('')||help('选中“设站”，在地图上依次点击添加车站。')}</div>`,
    btn('continue','plus','继续设站','','outline')
  )+'</div>';
}
function linked(n){return project.events.flatMap(e=>e.points||[]).filter(p=>p.link===n.link)}
function movePoint(n,p){
  const x=clamp(p.x,-600,2200),y=clamp(p.y,-400,1300);
  for(const r of linked(n)){r.x=x;r.y=y}
}
function modify(key,val){
  const n=activePoint(),e=activeEvent(),target=n||e;
  if(!target)return;
  if(['name','date','no'].includes(key)&&!val){note('该项不能为空');paintProps();return}
  remember();
  if(n&&['lng','lat'].includes(key)){
    const ll=RailGeo.toCoord(project.geo,n.x,n.y);
    ll[key==='lng'?0:1]=val;
    const [x,y]=RailGeo.toWorld(project.geo,...ll);
    movePoint(n,{x,y});
  }else if(n&&['x','y','en','name','pos','symbol'].includes(key)){
    for(const r of linked(n))if(r.kind===n.kind||key==='x'||key==='y')r[key]=val;
  }else{
    if(n&&key==='kind'&&val!==n.kind){
      n.link=uid();if(!n.name||n.name===kinds[n.kind])n.name=kinds[val];delete n.anchor;delete n.trackAnchor;
    }
    if(!n&&key==='no'&&e.name===e.no+'号线')e.name=val+'号线';
    target[key]=val;
  }
  if(key==='date'&&project.events.some(v=>v.type==='change'))project.events.sort(Chronicle.order);
  const reset=['kind','color','lng','lat'].includes(key);
  refresh({props:reset});
  if(key==='no')$('inspector').querySelector('[data-key=name]').value=e.name;
  if(key==='km')$('inspector').querySelector('#kilometers').textContent=book.lines.find(g=>g.line.id===eventId).km.toFixed(2);
}
$('inspector').onchange=e=>{const k=e.target.dataset.key;if(k)modify(k,readValue(e.target))};
$('inspector').addEventListener('focusout',e=>{
  if(e.target.dataset.key==='km'||e.target.dataset.key==='seconds')e.target.value=readValue(e.target);
});
function addEvent(l){
  HistoryUI.reset();remember();project.events.push(l);
  if(project.events.some(v=>v.type==='change'))project.events.sort(Chronicle.order);
  eventId=l.id;pointId='';mode=l.type==='line'?'station':'select';
  refresh();$('events').querySelector('.on')?.scrollIntoView({block:'nearest'});
  if(l.type==='plan')showPanel('inspector');
  else hideSides();
}
function reorder(step){
  const n=activePoint(),list=n?activeEvent().points:project.events;
  const index=list.indexOf(n||activeEvent()),to=index+step;
  if(to<0||to>=list.length)return;
  if(!n&&project.events.some(e=>e.type==='change')&&list[index].date!==list[to].date){
    note('含历史变更的工程按日期播放。调整日期可跨天移动，同日事件可自由排序。');return;
  }
  remember();[list[index],list[to]]=[list[to],list[index]];refresh();
}
function removePoint(){
  const e=activeEvent(),n=activePoint();if(!n)return;
  remember();e.points.splice(e.points.indexOf(n),1);pointId='';refresh();
}
Object.assign(actions,{
  choose:b=>{selectEvent(b.dataset.id);if(matchMedia('(max-width:940px)').matches)showPanel('inspector')},
  node:b=>{selectEvent(eventId,b.dataset.id);const n=activePoint();cam={x:n.x,y:n.y,z:Math.max(cam.z,1.6)};drawEditor();$('inspector').classList.add('show')},
  'new-line':()=>{
    const used=new Set([...project.events,...book.final.map(g=>g.line)].map(l=>l.no));let i=1;while(used.has(String(i)))i++;
    addEvent({...newLine(i),date:project.events.filter(e=>e.date!=='待核实').at(-1)?.date||newLine().date});
  },
  'new-plan':()=>addEvent(newPlan()),
  extend:()=>{
    const l=activeEvent(),last=stations(l).at(-1);
    const segment={...l,id:uid(),phase:'延伸段',km:0,points:last?[{...last,id:uid()}]:[]};
    for(const key of ['sourceIndex','infill','imported','trackOpening'])delete segment[key];
    addEvent(segment);
    note('已从末站延伸，可修改开通日期并继续设站');
  },
  'move-up':()=>reorder(-1),'move-down':()=>reorder(1),back:()=>selectEvent(eventId),
  delete:()=>{
    if(activePoint()){removePoint();return}
    const e=activeEvent();if(!e)return;
    showDialog('删除这段事件？',fields('<p>'+esc(e.type==='change'?Chronicle.types[e.kind]:e.name)+' 将从时间轴移除，可用撤销恢复。</p>'),btn('close',null,'取消')+btn('confirm-delete','trash','删除','','danger outline'));
  },
  'confirm-delete':()=>{
    const i=project.events.indexOf(activeEvent());remember();
    project.events.splice(i,1);eventId=project.events[Math.min(i,project.events.length-1)]?.id||'';
    pointId='';mode='select';modal.close();refresh();
  },
  'drop-point':removePoint,
  reverse:()=>{remember();activeEvent().points.reverse();refresh()},
  sort:()=>{remember();project.events.sort(Metro.dateOrder);refresh();note('已按日期排序')},
  swatch:b=>modify('color',b.dataset.color),
  tool:b=>setTool(b.dataset.tool),continue:()=>{hideSides();setTool('station')},
  unlink:()=>{remember();activePoint().link=uid();refresh();note('已解除换乘，可单独移动此站')},
  'clear-page':()=>{remember();activeEvent().image='';refresh()},
  clip:()=>{const s=book.scenes.find(s=>s.event?.id===eventId);if(s){seek(s.start);play(s.start+s.seconds-.001)}else note('请先设置至少两座不同位置的车站')}
});


let hover=null,drag=null;
function sizeMap(){
  if(!book||watch)return;
  const ratio=Math.min(2,Math.max(1.35,window.devicePixelRatio));
  mapCanvas.width=Math.round(mapCanvas.clientWidth*ratio);mapCanvas.height=Math.round(mapCanvas.clientHeight*ratio);drawEditor();
}
function fitMap(useFilmFrame=true){
  const w=mapCanvas.clientWidth,h=mapCanvas.clientHeight;
  if(useFilmFrame&&FilmFrame.overview(book)){
    cam={x:800,y:450,z:Math.min(w/1600,h/900)};
    drawEditor();return;
  }
  const points=project.events.flatMap(l=>l.points||[]);
  if(isCity(project)&&points.length<2){
    cam={x:800,y:450,z:Math.max(w/1600,h/900,.52)};
    drawEditor();return;
  }
  const box=bounds(points);
  cam=fitCamera(box,Math.max(150,w-112),Math.max(144,h-192),1.6);
  cam.z=clamp(cam.z,.12,6);
  drawEditor();
}
function xy(e){
  const r=mapCanvas.getBoundingClientRect();
  return {x:e.clientX-r.left,y:e.clientY-r.top};
}
function world(pt){
  return {x:cam.x+(pt.x-mapCanvas.clientWidth/2)/cam.z,y:cam.y+(pt.y-mapCanvas.clientHeight/2)/cam.z};
}
function zoom(factor,focus){
  const old=focus&&world(focus);
  cam.z=clamp(cam.z*factor,.1,10);
  if(focus){const next=world(focus);cam.x+=old.x-next.x;cam.y+=old.y-next.y}
  drawEditor();
}
function hit(pt,stationsOnly=false){
  const v=world(pt);let min=11/cam.z,best=null;
  for(const g of stationsOnly?HistoryUI.lines():book.lines){
    for(const n of g.line.points){
      if(stationsOnly&&n.kind!=='station')continue;
      const d=dist(v,n)+(n.kind==='bend'?3/cam.z:0);
      if(d<min||d===min&&g.line.id===eventId){min=d;best={n,l:g.line}}
    }
  }
  return best;
}
function nearestSegment(v,e){
  if(project.smoothRoute)return Measure.nearest(v,e,cam.z,book.lines.find(g=>g.line===e),project);
  const route=e.points.filter(onRoute);
  let near=10/cam.z,index=-1,point=v;
  for(let i=1;i<route.length;i++){
    const a=route[i-1],b=route[i];
    const k=((v.x-a.x)*(b.x-a.x)+(v.y-a.y)*(b.y-a.y))/(dist(a,b)**2||1);
    const foot=mixPt(a,b,clamp(k)),d=dist(v,foot);
    if(k>.01&&k<.99&&d<near){near=d;index=e.points.indexOf(b);point=foot}
  }
  return {index,point};
}
function drawEditor(){
  if(!book||watch||!mapCanvas.clientWidth)return;
  const c=mapCanvas.getContext('2d'),w=mapCanvas.clientWidth,h=mapCanvas.clientHeight;
  c.setTransform(mapCanvas.width/w,0,0,mapCanvas.height/h,0,0);
  drawBase(c,project,cam,w,h,isCity(project)?.95:.81);
  if(isCity(project))Satellite.draw(c,project,cam,w,h);
  if(isCity(project))CityMap.drawRefs(c,project,cam,w,h);
  const viewing=HistoryUI.view();
  const entries=HistoryUI.lines().map(g=>({g,s:g.length}));
  drawNetwork(c,project,entries,cam,w,h,{edit:true,active:viewing?'':eventId,selected:viewing?'':pointId});
  Measure.scale(c,project,cam,w,h,true);
  if(viewing)return;
  const e=activeEvent();
  if(hover&&!drag&&mode!=='select'&&e?.points){
    const screen=projection(cam,w,h),v=world(hover),snap=mode==='station'?hit(hover,true):null;
    const on=mode==='station'||mode==='bend';
    const segment=on?nearestSegment(v,e):{index:-1,point:v};
    const reference=!snap&&mode==='station'?CityMap.snap(project,v,cam.z):null;
    const end=snap?screen(snap.n):screen(reference||segment.point);
    const prev=segment.index>=0?null:e.points.filter(onRoute).at(-1);
    const next=snap?.n||reference||segment.point;
    if(project.smoothRoute&&mode==='station')Measure.preview(c,project,cam,w,h,e,next,segment.index);
    else if(prev&&on){
      c.save();c.beginPath();const a=screen(prev);c.moveTo(a.x,a.y);c.lineTo(end.x,end.y);
      c.setLineDash([6,6]);trace(c,2.5,e.color);c.restore();
    }
    circle(c,end.x,end.y,snap||reference?10:6,'#ffffffaa',e.color,2.5);
    if(mode==='station')Measure.distance(c,project,cam,w,h,e,next,segment.index);
    if(reference)textAt(c,reference.name,end.x,end.y-22,14,700,ink,'center',4);
  }
}
function addAt(pt){
  const e=activeEvent(),v=world(pt);
  if(!e?.points)return;
  if(isCity(project)&&(v.x<0||v.x>1600||v.y<0||v.y>900)){note('超出城市地图，点击左下方城市名调整取景');return}
  if(v.x< -600||v.x>2200||v.y< -400||v.y>1300){note('已超出底图范围，请回到地图内设点');return}
  const near=mode==='station'?hit(pt,true):null;
  if(near&&near.l===e&&near.n!==stations(e)[0]){
    selectEvent(e.id,near.n.id,mode);return;
  }
  if(near&&near.n===e.points.filter(onRoute).at(-1)){note('该站已经是当前线路的末站');return}
  const n=near?{...near.n,id:uid()}:point(mode,v.x,v.y,mode==='station'?'车站'+(stations(e).length+1):mode==='bend'?'':kinds[mode]);
  const segment=onRoute(n)?nearestSegment(v,e):{index:-1};
  const ref=!near&&mode==='station'?CityMap.snap(project,v,cam.z):null;
  if(ref)Object.assign(n,{x:ref.x,y:ref.y,name:ref.name,en:ref.en});
  else if(segment.index>=0&&!near)Object.assign(n,segment.point);
  remember();
  if(segment.index>=0)e.points.splice(segment.index,0,n);else e.points.push(n);
  pointId=n.id;refresh();
  if(ref)note('已吸附至参考站 '+ref.name+'，名称与位置可调整');
  else if(near)note(near.l===e?'已闭合成环线':'已建立换乘，共用站名和位置');
  else if(n.kind!=='bend'){
    const f=$('inspector').querySelector('[data-key=name]');
    if(f&&f.clientWidth){f.focus({preventScroll:true});f.select()}
  }
}
mapCanvas.addEventListener('wheel',e=>{e.preventDefault();zoom(Math.exp(-e.deltaY*.0013),xy(e))},{passive:false});
mapCanvas.oncontextmenu=e=>{e.preventDefault();setTool('select')};
mapCanvas.onpointerdown=e=>{
  if(e.button===2||drag)return;
  if(document.querySelector('.side.show')&&matchMedia('(max-width:940px)').matches){hideSides();return}
  const pt=xy(e),node=mode==='select'&&!HistoryUI.view()&&e.button===0?hit(pt):null;
  drag={id:e.pointerId,pt,cam:{...cam},node,moved:false,button:e.button,old:node?snapshot():null};
  mapCanvas.setPointerCapture(e.pointerId);
};
mapCanvas.onpointermove=e=>{
  const pt=xy(e);hover=pt;
  if(!drag){
    if(mode==='select'){
      const target=HistoryUI.view()?null:hit(pt);
      mapCanvas.style.cursor=target?'pointer':'grab';
      mapCanvas.title=target?[target.n.name,target.n.en,target.l.name,target.l.phase,target.l.date].filter(Boolean).join('  '):'';
    }
    else drawEditor();
    return;
  }
  if(e.pointerId!==drag.id)return;
  if(!drag.moved&&dist(pt,drag.pt)<4)return;
  drag.moved=true;
  if(drag.node){
    const {n,l}=drag.node;
    eventId=l.id;pointId=n.id;movePoint(n,world(pt));book=compile(project);
  }else{
    cam.x=drag.cam.x-(pt.x-drag.pt.x)/cam.z;cam.y=drag.cam.y-(pt.y-drag.pt.y)/cam.z;
    mapCanvas.style.cursor='grabbing';
  }
  drawEditor();
};
mapCanvas.onpointerup=e=>{
  if(!drag||drag.id!==e.pointerId)return;
  const {moved,node,old,button}=drag;drag=null;
  if(moved){
    if(node){remember(old);refresh()}
    paintPalette();return;
  }
  if(button!==0||HistoryUI.view())return;
  if(mode==='select'){
    if(node){selectEvent(node.l.id,node.n.id);$('inspector').classList.add('show')}
    else{
      const v=world(xy(e)),line=book.lines.find(g=>nearestSegment(v,g.line).index>=0);
      selectEvent(line?.line.id||eventId);
    }
  }else addAt(xy(e));
};
mapCanvas.onpointercancel=()=>{if(drag?.node&&drag.moved){remember(drag.old);refresh()}drag=null};
mapCanvas.onpointerleave=()=>{hover=null;if(!drag)drawEditor()};
Object.assign(actions,{in:()=>zoom(1.3),out:()=>zoom(1/1.3),fit:()=>fitMap(false)});
