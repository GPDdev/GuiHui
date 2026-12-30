'use strict';
// Geographic coordinates only enter the editable timeline once, when a user confirms a city.
const Metro=(()=>{
  const widths=[12,20,32,40,50,64,80,100,120,160,200,250,320,400,500];
  const pending=e=>e.date==='待核实';
  const dateOrder=(a,b)=>Number(pending(a))-Number(pending(b))||a.date.localeCompare(b.date,'zh',{numeric:true});
  const paint=(s,i)=>/^#[a-f\d]{6}$/i.test(s.color)?s.color:colors[i%colors.length];
  function frame(points,city,lo){
    if(!points.length)return {center:city,km:lo};
    const grid=CityMap.layout(city,100,false).geo;
    const box=bounds(points.map(v=>{
      const [x,y]=RailGeo.toWorld(grid,v.lng,v.lat);return {x,y};
    }));
    const [lng,lat]=RailGeo.toCoord(grid,box.x,box.y);
    const center={...city,lng,lat};
    const extent=Math.max(box.w/1600,box.h/900)*100*1.11;
    return {center,km:widths.find(k=>k>=Math.max(extent,lo))||500};
  }
  function inside(points,geo){
    return points.every(v=>{
      const [x,y]=RailGeo.toWorld(geo,v.lng,v.lat);
      return x>=-.001&&y>=-.001&&x<=1600.001&&y<=900.001;
    });
  }
  function coordinates(p){
    return p.events.flatMap(e=>e.points||[]).map(n=>{
      const [lng,lat]=RailGeo.toCoord(p.geo,n.x,n.y);return {lng,lat};
    });
  }
  function preview(ctx,network,geo){
    const ratio=ctx.canvas.width/1600;
    const colorsByLine=new Map();
    ctx.save();ctx.scale(ratio,ratio);
    // The current network is solid. Retired corridors are included in framing.
    ctx.save();ctx.setLineDash([6,4]);
    for(const s of Object.values(network.past?.patches||{})){
      if(!s.historic)continue;
      ctx.beginPath();
      s.points.forEach((n,i)=>{
        const [x,y]=RailGeo.toWorld(geo,n.lng,n.lat);
        if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);
      });
      trace(ctx,5.4,'#ffffffca');trace(ctx,2.9,'#684c83');
    }
    ctx.restore();
    for(const s of network.segments){
      if(!colorsByLine.has(s.no))colorsByLine.set(s.no,paint(s,colorsByLine.size));
      const path=s.points.map(n=>RailGeo.toWorld(geo,n.lng,n.lat));
      ctx.beginPath();
      path.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
      trace(ctx,6,'#ffffffc7');trace(ctx,3.8,colorsByLine.get(s.no));
      if(network.stations<=180)path.forEach(([x,y],i)=>{
        if(s.points[i].key!=null)circle(ctx,x,y,3.1,'white',colorsByLine.get(s.no),1.5);
      });
    }
    ctx.restore();
  }
  function populate(p,net){
    const links=new Map(),palette=new Map();
    p.geo.radius=160/p.meters;
    const past=net.past||{};
    function convert(raw){
      const [x,y]=RailGeo.toWorld(p.geo,raw.lng,raw.lat);
      const n=raw.key==null?point('bend',x,y):point('station',x,y,raw.name,raw.en||'');
      const key=raw.key??raw.anchorKey;
      if(key==null)return n;
      if(raw.anchorKey!=null)n.trackAnchor=true;
      if(!links.has(key))links.set(key,n.link);
      n.link=links.get(key);
      return n;
    }
    const segments=net.segments.slice();
    for(const [i,s] of Object.entries(past.patches||{}))segments[i]=s;
    p.events=segments.map(s=>{
      const points=s.points.map(convert),count=points.filter(n=>n.kind==='station').length;
      // Keep redundant words out of the opening ribbon, e.g. "一期通车…开通".
      let phase=s.phase.startsWith(s.name)?s.phase.slice(s.name.length):s.phase;
      phase=phase.replace(/(?:啟用|启用|开通|通车|通車|运营|運營)$/,'');
      if(s.single&&count===1&&phase===points[0].name+'站')phase='增设车站';
      if(s.single&&s.originNo==null){
        const owner=segments.find(v=>v.originNo===s.no&&v.date<=s.date&&
          v.points.some(n=>n.anchorKey===s.points[0].key));
        if(owner&&!past.changes.some(c=>c.kind==='recode'&&c.target===segments.indexOf(owner)&&c.date<=s.date)){
          s={...s,no:owner.no,name:owner.name,color:owner.color,originNo:s.no};
        }
      }
      if(!palette.has(s.no))palette.set(s.no,paint(s,palette.size));
      const line={...newLine(),no:s.no,name:s.name,mode:s.mode,color:palette.get(s.no),points,
        date:s.date,phase,train:'',action:s.action||(s.single?'开站':pending(s)?'':'开通'),
        seconds:s.single?2:Math.round(clamp(2.5+.4*count,3,12)*10)/10,imported:true};
      if(s.originNo)line.originNo=s.originNo;
      if(s.single)line.infill=true;
      if(!s.single&&count<2)line.trackOpening=true;
      if(typeof s.source==='number')line.sourceIndex=s.source;
      return line;
    });
    for(const row of past.changes||[]){
      const {target,key,start,end,points,...props}=row,line=p.events[target];
      const event={...Chronicle.make(row.kind),...props,target:line.id,seconds:2.8};
      if(key!=null)event.link=links.get(key);
      if(points)event.points=points.map(convert);
      if(start!=null){event.from=line.points[start].id;event.to=line.points[end].id}
      if(row.kind==='recode')event.color=paint(row,palette.size);
      p.events.push(event);
    }
    p.events.sort(Chronicle.order);
    const opening=e=>e.type==='line'&&stations(e).length>=2;
    const intro=p.events.find(e=>opening(e)&&stations(e).length>=3)||p.events.find(opening);
    p.introId=intro?.id||'';
    if(intro){p.from=stations(intro)[0].id;p.to=stations(intro).at(-1).id}
    p.network={city:net.city,source:net.source,asOf:net.asOf,sources:net.sources,summary:past.summary||''};
    p.subtitle='轨道交通发展史';
    p.zoom=clamp(Math.round(p.geo.span/18*10)/10,1.9,7.5);
    p.hideRefs=true;
    return p;
  }
  function summary(){
    const b=$('networkReport');
    b.hidden=!project.network;
    if(b.hidden)return;
    const phases=project.events.filter(e=>e.imported||e.type==='change');
    const n=phases.filter(pending).length;
    b.classList.toggle('review',n>0);
    b.innerHTML=icon('list')+'<span>线网资料</span><small>'+ (n?n+' 段日期待核实':phases.length+' 项记录')+'</small>'+icon('right');
  }
  function report(){
    const data=project.network,parts=project.events.filter(e=>e.imported||e.type==='change');
    const n=parts.filter(pending).length;
    const links=(Array.isArray(data.sources)?data.sources:[]).map((s,i)=>{
      try{
        const u=new URL(s);if(u.protocol!=='https:')return '';
        return `<a target="_blank" rel="noopener" href="${esc(u.href)}">[${i+1}] ${esc(u.hostname)}</a>`;
      }catch{return ''}
    }).join('');
    const html=parts.map(e=>{
      if(e.type==='change'){
        const s=book.steps.find(v=>v.event===e),ref=data.sources?.indexOf(e.source)??-1;
        return `<button class="sectionRow" data-act="network-select" data-id="${esc(e.id)}"><span class="badge" style="background:#6947aa">${icon('history')}</span><span class="copy"><b>${esc(Chronicle.types[e.kind]+(ref>=0?'  ['+(ref+1)+']':''))}</b><small>${esc(s.subject)}</small></span><span>${esc(e.date)}</span>${icon('right')}</button>`;
      }
      const list=book.steps.find(s=>s.event===e)?.g?.nodes||stations(e);
      const range=list.length>1?list[0].name+' → '+list.at(-1).name:list[0]?.name||'区间开通';
      const cite=Number.isInteger(e.sourceIndex)?'  ['+(e.sourceIndex+1)+']':'';
      return `<button class="sectionRow" data-act="network-select" data-id="${esc(e.id)}"><span class="badge" style="background:${e.color}">${esc(e.no)}</span><span class="copy"><b>${esc(e.name+' '+e.phase+cite)}</b><small>${esc(range)}</small></span><span class="${pending(e)?'unconfirmed':''}">${esc(e.date)}</span>${icon('right')}</button>`;
    }).join('');
    showDialog(data.city+'线网资料',fields(
      `<p>${parts.length} 项线路与历史事件，${n?'其中 '+n+' 段开通日期待核实。':'日期可逐段修改。'}点击任一行编辑，修改后可在左侧按日期排序。</p>`,
      data.summary?help(esc(data.summary)):'',
      '<input id="findSection" type="search" placeholder="搜索线路、车站、阶段或日期" aria-label="搜索开通记录">',
      '<div class="networkList">'+html+'<p id="noSections" hidden>没有匹配的记录</p></div>',
      help('线路与站位据 OpenStreetMap 整理，里程按路径估算。旧线按可考的站序或走向示意，未记载的区间沿用现状。'),
      help('开通日与历史事件来自维基百科贡献者及各地公开资料（整理数据 CC BY-SA 4.0）或地图记录。没有可靠日期时标记为待核实。'),
      '<div class="netLinks">'+links+'</div>'
    ),btn('close',null,'关闭','','outline')+btn('network-sort','sort','按日期排序','','primary'));
    const search=$('findSection'),rows=modal.querySelectorAll('.sectionRow');
    const index=parts.map(e=>[e.no,e.name,e.phase,e.note,e.date,Chronicle.types[e.kind],book.steps.find(s=>s.event===e)?.subject,...stations(e).flatMap(n=>[n.name,n.en]),...(book.steps.find(s=>s.event===e)?.g?.nodes||[]).flatMap(n=>[n.name,n.en])].join(' ').toLowerCase());
    search.oninput=()=>{
      const q=search.value.trim().toLowerCase();
      rows.forEach((row,i)=>row.hidden=!index[i].includes(q));
      $('noSections').hidden=Array.from(rows).some(row=>!row.hidden);
    };
    search.onkeydown=ev=>{if(ev.key==='Enter'){ev.preventDefault();Array.from(rows).find(row=>!row.hidden)?.click()}};
  }
  Object.assign(actions,{
    'network-report':report,
    'network-select':b=>{
      modal.close();switchMode(false);selectEvent(b.dataset.id);
      const e=activeEvent();if(!e)return;
      if(e.type==='change'){if(matchMedia('(max-width:940px)').matches)showPanel('inspector');return}
      const box=bounds(e.points);cam=fitCamera(box,Math.max(150,mapCanvas.clientWidth-132),Math.max(140,mapCanvas.clientHeight-180),3);
      drawEditor();
      if(matchMedia('(max-width:940px)').matches)showPanel('inspector');
      $('inspector').querySelector('[data-key=date]')?.select();
    },
    'network-sort':()=>{modal.close();actions.sort()}
  });
  return {widths,frame,inside,coordinates,preview,populate,summary,dateOrder};
})();
