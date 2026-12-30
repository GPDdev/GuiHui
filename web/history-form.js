'use strict';
// Edits stay on a draft until the timeline accepts the change.
const ChangeForm=(()=>{
  const scopes={station:'单座车站',range:'指定区间',segment:'整个开通段',line:'整条线路'};
  const choices={
    rename:['station'],relocate:['station'],reroute:['range'],trial:['segment'],regular:['line','segment'],recode:['segment','line'],retire:['station','range','segment','line'],split:['range','segment'],merge:['line'],
    suspend:['station','range','segment','line'],resume:['station','range','segment','line'],
    demolish:['station','range','segment','line']
  };
  const hints={
    rename:'默认换乘各线共用站名。改名日前的画面仍显示原名。',
    relocate:'在地图上点选新站址，或输入坐标。默认换乘各线随车站一起移动。',
    reroute:'选择保留的两端，沿新走向依次点选。原区间内的车站和折点将被替换。留空时两端直连。',
    trial:'仅在这一幕展示开通前的公众试乘区间，不累计运营里程。请先填写早于开通的日期。',
    regular:'试乘结束，进入正式运营阶段，线路和站位保持不变。',
    recode:'调整开通段或整条线路的线号、名称和配色。可以使用已有线号。',
    retire:'该站或线路从运营图中退出，实际拆除时间可能不同。',
    split:'选中的区间将使用新的线号、名称和颜色，原有站位不变。',
    merge:'来源线路的各段并入保留线路，沿用后者的线号、名称和颜色。',
    suspend:'选择停运范围。需要复运时，在后续日期添加“恢复运营”。',
    resume:'选择此前停运的车站或区间，恢复运营。',
    demolish:'从生效日起移除所选对象。若只是暂时关闭，请选择“停运”。'
  };
  function uniqueLines(gs){
    const seen=new Map();
    for(const g of gs)if(!seen.has(g.line.no))seen.set(g.line.no,g);
    return [...seen.values()];
  }
  const summary=g=>{
    const l=g.line,ns=g.nodes;
    const range=ns.length>1?ns[0].name+' → '+ns.at(-1).name:ns[0]?.name||'轨道区间';
    return [lineName(l),l.phase,range,l.suspended?'已停运':''].filter(Boolean).join('  ');
  };
  const label=n=>n.name+(n.suspended?'（停运）':'');
  function open(event=null,restore=false){
    const active=activeEvent(),draft=event?structuredClone(event):Chronicle.make();
    if(!event){
      draft.date=active?.date||project.events.at(-1)?.date||draft.date;
      draft.target=active?.type==='line'?active.id:active?.target||'';
      draft.link=activePoint()?.link||active?.link||'';
      if(restore){
        draft.kind='resume';draft.lineOnly=!!active.lineOnly;
        draft.scope=active.scope==='range'?'segment':active.scope;
      }
    }
    const isMap=()=>['relocate','reroute'].includes(draft.kind);
    let gs=[],target,selected=draft.points.length-1,tool='bend',mapView,stale=false;
    showDialog(event?'修改历史事件':'添加历史事件',`
      <div id="changeForm">
        <section class="changeSettings">
          <div class="changeWhen">
            ${field('kind','事件类型',draft.kind,{choices:Object.entries(Chronicle.types)})}
            ${field('date','生效日期',draft.date,{hint:'YYYY-MM-DD',limit:16})}
            ${num('seconds','时长（秒）',draft.seconds,1,3600)}
          </div>
          <p id="changeHint"></p>
          <div id="changeFields"></div>
          ${field('note','事件说明',draft.note,{hint:'可选',limit:120})}
          <div id="changeSource" hidden></div>
        </section>
        <section id="changeRoute" hidden></section>
      </div>`,btn('close',null,'取消','','outline')+
      btn('apply-change','save',event?'保存修改':'加入时间轴','','primary'));
    const form=$('changeForm'),fields=$('changeFields'),route=$('changeRoute');
    const input=k=>form.querySelector('[data-key="'+k+'"]');
    const clearError=()=>{$('error').textContent=''};
    const apply=modal.querySelector('[data-act=apply-change]');
    if(typeof draft.source==='string'&&draft.source.startsWith('https://')){
      $('changeSource').innerHTML=`<a href="${esc(draft.source)}" target="_blank" rel="noopener">查看原始资料 ${icon('right')}</a>`;
      $('changeSource').hidden=false;
    }
    const multi=()=>draft.scope==='line';
    function options(){
      // Keep the precise target ID for an edited event, even in whole-line mode.
      if(!multi())return gs.filter(g=>draft.scope==='range'?g.nodes.length>=2:draft.scope!=='station'||g.nodes.length);
      const direct=gs.find(g=>g.line.id===draft.target);
      return uniqueLines(gs).map(g=>g.line.no===direct?.line.no?direct:g);
    }
    function list(gs){
      return gs.map(g=>[g.line.id,multi()?lineName(g.line)+(g.line.suspended?'（停运）':''):summary(g)]);
    }
    function update(refresh=false){
      clearError();stale=false;
      if(refresh)gs=Chronicle.before(project,draft);
      const {kind,scope}=draft,available=options();
      target=available.find(g=>g.line.id===draft.target);
      if(!target&&(!draft.target||!event&&refresh&&!draft.points.length))target=available.at(-1);
      if(target)draft.target=target.line.id;
      const selectScope=choices[kind].length>1;
      const controls=[];
      if(selectScope)controls.push(field('scope','生效范围',scope,{choices:choices[kind].map(k=>[k,scopes[k]])}));
      if(available.length>6)controls.push(field('filter','筛选线路','',{kind:'search',hint:'输入线路或站名'}));
      let html=controls.length===2?two(...controls):controls.join('');
      const needPick=!target&&available.length;
      const opts=list(available);
      if(needPick)opts.unshift(['','请重新选择日期或目标线路']);
      html+=field('target',kind==='merge'?'来源线路':multi()?'目标线路':'目标开通段',draft.target,{choices:opts});
      if(!available.length)html+=help(kind==='trial'?'请选择线路开通之前的日期。':'这一天还没有符合条件的线路。请调整日期、范围或先完成建线。');
      if(target)html+=details();
      if(stale)html+=help('原来的目标在此时已不存在，请重新选择目标或调整日期。');
      fields.innerHTML=html;
      input('target').disabled=!available.length;
      if(input('filter')){
        const filter=input('filter'),box=input('target');
        const cache=available.map(g=>({g,text:[summary(g),g.line.no,g.line.date,...g.nodes.flatMap(n=>[n.name,n.en])].join(' ').toLowerCase()}));
        filter.oninput=()=>{
          const q=filter.value.trim().toLowerCase();
          const matches=list(cache.filter(v=>v.text.includes(q)).map(v=>v.g));
          const opts=matches.map(([key,value])=>new Option(value,key));
          if(!matches.some(([id])=>id===draft.target))opts.unshift(new Option(matches.length?'选择匹配的线路':'无匹配线路',''));
          box.replaceChildren(...opts);
          box.value=draft.target;
          if(box.selectedIndex===-1)box.selectedIndex=0;
          apply.disabled=stale||!box.value;
        };
        filter.onkeydown=e=>{
          if(e.key==='Enter'&&!e.isComposing){
            e.preventDefault();
            const first=Array.from(box.options).find(o=>o.value);
            if(first){box.value=first.value;box.dispatchEvent(new Event('change',{bubbles:true}))}
          }
        };
      }
      $('changeHint').textContent=hints[kind];
      apply.disabled=stale||!target;
      const showMap=!stale&&!!target&&isMap();
      route.hidden=!showMap;
      form.classList.toggle('withMap',showMap);
      mapView?.dispose();mapView=null;route.replaceChildren();
      if(showMap)mountMap();
    }
    function details(){
      const {kind,scope}=draft,ns=target.nodes;
      let html='';
      if(scope==='station'){
        const seen=new Set();
        const opts=ns.filter(n=>!seen.has(n.link)&&seen.add(n.link)).map(n=>[n.link,label(n)]);
        if(!seen.has(draft.link)){
          if(draft.link&&event){opts.unshift(['','请重新选择车站']);stale=true}
          else draft.link=opts[0][0];
        }
        html+=field('link','选择车站',draft.link,{choices:opts});
      }
      if(scope==='range'){
        const opts=ns.map((n,i)=>[n.id,(i+1)+'  '+label(n)]);
        const start=opts.slice(0,-1);
        if(!start.some(([id])=>id===draft.from)){
          if(draft.from&&event){start.unshift(['','请重选起点']);stale=true}
          else draft.from=start[0][0];
        }
        const end=opts.slice(opts.findIndex(([id])=>id===draft.from)+1);
        if(!end.some(([id])=>id===draft.to)){
          if(draft.to&&event&&!opts.some(([id])=>id===draft.to)){end.unshift(['','请重选终点']);stale=true}
          else draft.to=end.at(-1)[0];
        }
        html+=two(field('from','起点站',draft.from,{choices:start}),field('to','终点站',draft.to,{choices:end}));
      }
      if(scope==='station'){
        html+='<label class="check"><input id="localOnly" type="checkbox" '+(draft.lineOnly?'checked':'')+'>仅影响本线，保留其他换乘线原状</label>';
      }
      if(kind==='rename'){
        const old=ns.find(n=>n.link===draft.link);
        html+=two(field('name','新站名',draft.name,{hint:old?.name||'新站名',limit:65}),field('en','新英文名',draft.en,{hint:old?.en||'可留空',limit:120}));
      }
      if(kind==='split'||kind==='recode'){
        html+=`<div class="changeSplit">${field('no','新线号',draft.no,{hint:'如 8',limit:5})}${field('name','新线路名',draft.name,{hint:'如 8 号线',limit:36})}${field('color','线路色',draft.color,{kind:'color'})}</div>`;
      }
      if(kind==='merge'){
        const others=gs.filter(g=>g.line.no!==target.line.no);
        const current=others.find(g=>g.line.id===draft.other);
        const opts=uniqueLines(others).map(g=>g.line.no===current?.line.no?current:g);
        const items=list(opts);
        if(!current&&event&&draft.other){items.unshift(['','请重选保留线路']);stale=true}
        else draft.other=current?.line.id||opts[0]?.line.id||'';
        html+=field('other','并入并保留',draft.other,{choices:items});
        if(!opts.length)html+=help('请先选择两条线路都已开通的日期。');
      }
      return html;
    }
    function resetPosition(){
      if(draft.kind==='relocate'){draft.points=[];selected=-1}
    }
    form.oninput=e=>{
      const k=e.target.dataset.key;
      if(['seconds','note','name','en','no','color'].includes(k))draft[k]=readValue(e.target);
      clearError();
    };
    form.onchange=e=>{
      if(e.target.id==='localOnly'){draft.lineOnly=e.target.checked;return}
      const k=e.target.dataset.key,val=readValue(e.target);
      if(k==='kind'){
        const prev=draft.kind;
        draft.kind=val;draft.scope=choices[val][0];
        if(prev!==val){
          draft.points=[];selected=-1;draft.name=draft.en=draft.no='';
          draft.from=draft.to=draft.other='';
        }
        update(true);
      }else if(k==='date'){
        draft.date=val;update(true);
      }else if(['scope','target','link','from','to','other'].includes(k)){
        if(k==='link'||k==='target')resetPosition();
        draft[k]=val;
        if(k==='target')draft.from=draft.to=draft.link=draft.other='';
        if(k==='scope'&&!options().some(g=>g.line.id===draft.target))draft.target='';
        update();
      }
    };
    apply.onclick=()=>{
      try{
        clearError();
        if(!draft.date)throw new Error('请填写生效日期。');
        if(draft.kind==='reroute'&&draft.points.some(n=>n.kind==='station'&&!n.name.trim()))throw new Error('请补全新车站的名称。');
        if(draft.kind==='relocate'&&(!draft.points.length||dist(draft.points[0],origin())<.00001))throw new Error('请在地图上选择新的站址。');
        const err=Chronicle.check(draft,gs);
        if(err)throw new Error(err);
        HistoryUI.save(draft);
      }catch(err){problem(err.message)}
    };
    const origin=()=>target.nodes.find(n=>n.link===draft.link);
    modal.addEventListener('close',()=>mapView?.dispose(),{once:true});

    function mountMap(){
      const move=draft.kind==='relocate',pts=draft.points;
      route.classList.toggle('changeReroute',!move);
      const geographic=!!project.geo&&project.baseType==='image';
      const boundsXY=isCity(project)?[0,1600,0,900]:[-600,2200,-400,1300];
      const valid=n=>n.x>=boundsXY[0]&&n.x<=boundsXY[1]&&n.y>=boundsXY[2]&&n.y<=boundsXY[3];
      const endpoints=move?[origin()]:[draft.from,draft.to].map(id=>target.nodes.find(n=>n.id===id));
      const original=endpoints[0];
      route.innerHTML=`<div class="changeMapTools">
        ${move?'<b>选择新站址</b>':row(btn('change-bend','bend','折点'),btn('change-station','station','新站'))}
        ${row(btn('change-out','minus','','缩小'),btn('change-fit','fit','','显示整个区间'),btn('change-in','plus','','放大'))}
      </div>
      <div class="changeCanvasWrap">
        <canvas id="changeMap" aria-label="${move?'点击选择新站址':'点击添加改道中间点'}，拖动平移，滚轮缩放"></canvas>
        <span>${move?'点选新站址，拖动圆点微调':'依次点选，拖动圆点微调'}</span>
        ${isCity(project)?'<small>OpenFreeMap © OpenMapTiles © OpenStreetMap contributors</small>':''}
      </div>
      <div id="changePoints"></div>`;
      const canvas=$('changeMap'),c=canvas.getContext('2d'),panel=$('changePoints');
      let view,drag,w,h,hover;
      const action=(k,fn,disabled=false)=>{
        const b=route.querySelector('[data-act=change-'+k+']');
        b.onclick=fn;b.disabled=disabled;
        return b;
      };
      const projectPt=p=>projection(view,w,h)(p);
      const cursor=e=>{
        const r=canvas.getBoundingClientRect();
        return {x:e.clientX-r.left,y:e.clientY-r.top};
      };
      const toWorld=p=>({x:(p.x-w/2)/view.z+view.x,y:(p.y-h/2)/view.z+view.y});
      const position=()=>pts[selected]||(move?original:null);
      function focus(){
        const span=bounds([...endpoints,...pts]);
        view=fitCamera(span,Math.max(40,w-108),Math.max(40,h-108),move?clamp(project.meters/12,.7,10):4);
        paint();
      }
      function zoomBy(factor,at={x:w/2,y:h/2}){
        const before=toWorld(at);
        view.z=clamp(view.z*factor,.05,60);
        const after=toWorld(at);
        view.x+=before.x-after.x;view.y+=before.y-after.y;paint();
      }
      function paint(){
        const screen=projection(view,w,h);
        drawBase(c,project,view,w,h,.9);
        c.save();c.globalAlpha=.5;
        drawNetwork(c,project,gs.map(g=>({g,s:g.length})),view,w,h,{active:target.line.id});
        c.restore();
        const points=move?target.line.points.map(n=>n.link===draft.link&&pts[0]?{...n,x:pts[0].x,y:pts[0].y}:n):[original,...pts,endpoints[1]];
        const preview=geometry({...target.line,points},project.meters,project.geo?.radius,project.smoothRoute);
        if(preview.samples.length){
          linePath(c,preview,preview.length,screen);trace(c,7,'#ffffffea');trace(c,4,'#007968');
        }
        if(move&&pts.length){
          c.save();
          const a=screen(original),b=screen(pts[0]);
          c.setLineDash([4,5]);c.beginPath();c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);trace(c,2,'#9a6553');c.restore();
        }
        for(const n of endpoints){
          const a=screen(n);
          circle(c,a.x,a.y,5,'white',move?'#9a6553':'#007968',2);
          textAt(c,(move?'原址  ':'')+n.name,a.x,a.y+18,12,700,'#1a2d2a','center',4,145);
        }
        pts.forEach((n,i)=>{
          const a=screen(n);
          if(i===selected)circle(c,a.x,a.y,13,'#26cdb843','#007968',1.5);
          circle(c,a.x,a.y,move?6:8,n.kind==='station'?'#007968':'#ffffff','#007968',2);
          if(!move)textAt(c,i+1,a.x,a.y+.5,10,700,n.kind==='station'?'#fff':'#007968','center',0,14);
          if(move||n.kind==='station')textAt(c,move?'新址':n.name,a.x,a.y-22,12,700,'#007968','center',4,145);
        });
        Measure.scale(c,project,view,w,h,true,true);
        if(hover&&!drag&&!move&&tool==='station'&&valid(hover)){
          const line={color:'#007968',points};
          Measure.preview(c,project,view,w,h,line,hover,points.length-1);
          Measure.distance(c,project,view,w,h,line,hover,points.length-1);
        }
      }
      function pickTool(k){
        tool=k;
        for(const t of ['station','bend'])action(t,()=>pickTool(t)).setAttribute('aria-pressed',String(tool===t));
      }
      function pointLabel(n,i){return (i+1)+'  '+(n.kind==='station'?n.name:'折点')}
      function readCoords(){
        const p=position();
        const a=geographic?RailGeo.toCoord(project.geo,p.x,p.y):[p.x,p.y];
        return a.map(v=>+v.toFixed(geographic?7:3));
      }
      function setPoint(p){
        if(!valid(p)){problem('该位置超出底图，请先在主地图中扩大取景。');return false}
        clearError();
        if(move&&!pts.length){pts.push(point('bend',p.x,p.y));selected=0}
        Object.assign(pts[selected],p);return true;
      }
      function pointEditor(){
        const n=position();
        if(!n){panel.innerHTML=help('尚未添加中间点，新线路将直接连接起点和终点。');return}
        const [a,b]=readCoords();
        const pair=geographic?two(num('changeX','经度',a,-180,180),num('changeY','纬度',b,-85,85)):
          two(num('changeX','水平位置',a,boundsXY[0],boundsXY[1]),num('changeY','垂直位置',b,boundsXY[2],boundsXY[3]));
        panel.innerHTML=(move?'':`<div class="changePointRow">
          ${field('pointIndex','改道中间点',String(selected),{choices:pts.map((p,i)=>[String(i),pointLabel(p,i)])})}
          ${row(btn('change-earlier','up','','向前移动'),btn('change-later','down','','向后移动'),btn('change-delete','trash','','删除此点','danger'))}
          </div>`)+
          (!move&&n.kind==='station'?two(field('stationName','新站名称',n.name,{limit:65}),field('stationEn','英文名称',n.en,{limit:120})): '')+
          pair;
        if(move){
          const km=dist(n,original)*project.meters/1000;
          panel.insertAdjacentHTML('beforeend',`<p class="help">距原站址 <b id="changeOffset">${km.toFixed(3)} km</b></p>`);
        }else{
          input('pointIndex').onchange=e=>{selected=Number(e.target.value);pointEditor();paint()};
          function reorder(step){
            const i=selected+step;
            [pts[selected],pts[i]]=[pts[i],pts[selected]];selected=i;pointEditor();paint();
          }
          action('earlier',()=>reorder(-1),selected===0);
          action('later',()=>reorder(1),selected===pts.length-1);
          action('delete',()=>{
            pts.splice(selected,1);selected=Math.min(selected,pts.length-1);
            pointEditor();paint();
          });
          if(n.kind==='station'){
            input('stationName').oninput=e=>{
              n.name=e.target.value.trim();
              input('pointIndex').options[selected].textContent=pointLabel(n,selected);paint();
            };
            input('stationEn').oninput=e=>{n.en=e.target.value.trim()};
          }
        }
        const changeCoord=()=>{
          const q=[];
          if(!input('changeX').value||!input('changeY').value||!input('changeX').checkValidity()||!input('changeY').checkValidity()){
            problem('请填写有效坐标。');apply.disabled=true;return;
          }
          q[0]=Number(input('changeX').value);q[1]=Number(input('changeY').value);
          const [x,y]=geographic?RailGeo.toWorld(project.geo,...q):q;
          if(!setPoint({x,y})){apply.disabled=true;return}
          apply.disabled=false;
          const dest=projectPt({x,y});
          if(move)$('changeOffset').textContent=(dist(position(),original)*project.meters/1000).toFixed(3)+' km';
          if(dest.x<0||dest.y<0||dest.x>w||dest.y>h)focus();
          else paint();
        };
        input('changeX').onchange=input('changeY').onchange=changeCoord;
      }
      if(!move)pickTool(tool);
      action('fit',focus);
      action('in',()=>zoomBy(1.35));action('out',()=>zoomBy(1/1.35));
      canvas.onwheel=e=>{e.preventDefault();zoomBy(Math.exp(-e.deltaY*.0015),cursor(e))};
      canvas.onpointerdown=e=>{
        if(e.button!==0||drag)return;
        const p=cursor(e);
        let d=13,i=-1;
        pts.forEach((n,k)=>{const len=dist(p,projectPt(n));if(len<d){d=len;i=k}});
        drag={p,i,id:e.pointerId,view:{...view},moved:false};
        canvas.setPointerCapture(e.pointerId);
      };
      canvas.onpointermove=e=>{
        if(!drag){
          if(!move&&tool==='station'){hover=toWorld(cursor(e));paint()}
          return;
        }
        if(e.pointerId!==drag.id)return;
        const p=cursor(e);
        if(!drag.moved&&dist(drag.p,p)<4)return;
        drag.moved=true;
        if(drag.i>=0){
          selected=drag.i;
          const pos=toWorld(p);
          if(valid(pos)){setPoint(pos);apply.disabled=false;pointEditor()}
        }else{
          view.x=drag.view.x-(p.x-drag.p.x)/view.z;
          view.y=drag.view.y-(p.y-drag.p.y)/view.z;
        }
        paint();
      };
      canvas.onpointerup=e=>{
        if(!drag||drag.id!==e.pointerId)return;
        const {i,moved}=drag;drag=null;hover=null;
        if(moved)return;
        const p=toWorld(cursor(e));
        if(i>=0)selected=i;
        else if(!valid(p)){problem('请在底图范围内选点，或先扩大取景。');return}
        else if(move)setPoint(p);
        else{
          pts.push(point(tool,p.x,p.y,tool==='station'?'新站'+(pts.filter(n=>n.kind==='station').length+1):''));
          selected=pts.length-1;
        }
        clearError();apply.disabled=false;pointEditor();paint();
        if(i<0&&!move&&tool==='station'){input('stationName').focus({preventScroll:true});input('stationName').select()}
      };
      canvas.onpointercancel=()=>{drag=null;hover=null;paint()};
      canvas.onpointerleave=()=>{if(hover){hover=null;paint()}};
      const resize=()=>{
        if(!canvas.clientWidth||!canvas.clientHeight)return;
        w=canvas.clientWidth;h=canvas.clientHeight;
        const ratio=clamp(devicePixelRatio,1,2);
        canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);
        c.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);
        if(!view)focus();else paint();
      };
      const observer=new ResizeObserver(resize);
      mapView={dispose:()=>observer.disconnect()};
      pointEditor();resize();observer.observe(canvas);
    }
    update(true);
  }
  return {open};
})();
