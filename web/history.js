'use strict';
// Each chapter owns an immutable list of the tracks in service at that point in time.
// Most entries in consecutive snapshots share the same geometry.
const Chronicle=(()=>{
  const types={rename:'车站改名',relocate:'迁站',reroute:'线路改道',trial:'公众试乘',regular:'正式运营',recode:'线路改属',retire:'退出运营',split:'线路拆分',merge:'线路合并',suspend:'停运',resume:'恢复运营',demolish:'拆除'};
  const scopes={rename:['station'],relocate:['station'],reroute:['range'],trial:['segment'],regular:['line','segment'],recode:['segment','line'],split:['range','segment'],merge:['line']};
  const validScope=e=>Object.hasOwn(types,e.kind)&&(scopes[e.kind]||['line','segment','station','range']).includes(e.scope);
  const make=(kind='rename')=>({type:'change',id:uid(),date:newLine().date,seconds:3,kind,scope:scopes[kind]?.[0]||'station',
    target:'',link:'',from:'',to:'',other:'',name:'',en:'',no:'',color:'#007d72',points:[],note:''});
  const find=(gs,id)=>gs.find(g=>g.line.id===id);
  const isChange=e=>e.type==='change';
  const shape=(p,l)=>geometry(l,p.meters,p.geo?.radius,p.smoothRoute);
  const valid=g=>g.nodes.length>=2&&g.length>0||g.line.infill&&g.nodes.length===1||g.line.trackOpening&&g.length>0;
  const order=(a,b)=>Number(a.date==='待核实')-Number(b.date==='待核实')||a.date.localeCompare(b.date,'zh',{numeric:true});
  function check(e,gs){
    if(!validScope(e))return '请选择变更类型和作用范围';
    if(!e.date.trim()||e.date==='待核实')return '请填写生效日期';
    if(!(e.seconds>=1&&e.seconds<=3600))return '时长应为 1 至 3600 秒';
    const g=find(gs,e.target);
    if(!g)return '此时尚无目标线路，或原区间已被移除。请重新选择生效日期和区段。';
    if(e.kind==='trial'&&order(e,g.line)>=0)return '试乘应早于所选区段的开通日期。';
    if(e.scope==='station'&&!g.nodes.some(n=>n.link===e.link))return '目标车站不在该区段，请重新选择车站。';
    if(e.scope==='range'){
      const i=g.nodes.findIndex(n=>n.id===e.from),j=g.nodes.findIndex(n=>n.id===e.to);
      if(i<0||i>=j)return '请按走向选择区间的起点和终点。';
    }
    if(e.kind==='resume'){
      const closed=e.scope==='station'?g.nodes.some(n=>n.link===e.link&&n.suspended):
        e.scope==='line'?gs.some(v=>v.line.no===g.line.no&&v.line.suspended):g.line.suspended;
      if(!closed)return '所选对象在这一天没有停运。请检查停运日期和恢复范围。';
    }
    if(e.kind==='rename'&&!e.name.trim())return '请填写新站名';
    if(e.kind==='relocate'&&e.points.length!==1)return '请在地图上指定新站址';
    if(e.kind==='reroute'&&e.points.some(n=>n.kind==='station'&&!n.name.trim()))return '请为新设的车站填写站名';
    if(e.kind==='split'||e.kind==='recode'){
      if(!e.name.trim()||!e.no.trim()||!/^#[0-9a-f]{6}$/i.test(e.color))return '请填写新线编号、名称和颜色';
      if(e.kind==='split'&&gs.some(s=>s.line.no===e.no))return '新线编号已存在，请换一个编号';
    }
    if(e.kind==='merge'){
      const dest=find(gs,e.other);
      if(!dest||dest.line.no===g.line.no)return '请指定另一条接收区段的线路';
    }
    return '';
  }
  function describe(e,gs){
    const g=find(gs,e.target),l=g?.line;
    if(!l)return {subject:'请重新选择变更对象',focus:bounds([]),markers:[]};
    const station=g.nodes.find(n=>n.link===e.link),a=g.nodes.find(n=>n.id===e.from),b=g.nodes.find(n=>n.id===e.to);
    const seg=l.name+' '+(l.phase||'');
    let pts=l.points,subject=seg,markers=[];
    if(e.scope==='station'&&station){
      pts=[station];subject=station.name;markers=pts;
      if(e.kind==='rename')subject=station.name===e.name&&station.en!==e.en?
        station.name+'  '+station.en+' → '+e.en:station.name+' → '+e.name;
      if(e.kind==='relocate'){pts=[station,...e.points];markers=e.points}
    }else if(e.scope==='range'&&a&&b){
      pts=[...l.points.slice(l.points.findIndex(n=>n.id===e.from),l.points.findIndex(n=>n.id===e.to)+1),...e.points];
      subject=l.name+'  '+a.name+' — '+b.name;markers=[a,b];
    }else if(e.scope==='line'){
      const dest=e.kind==='merge'?find(gs,e.other)?.line:null;
      pts=gs.filter(v=>v.line.no===l.no||v.line.no===dest?.no).flatMap(v=>v.line.points);
      subject=l.name+(dest?' → '+dest.name:'');
    }
    if(e.kind==='split'||e.kind==='recode')subject+=' → '+e.name;
    return {subject,focus:bounds(pts),markers};
  }
  function stats(gs){
    const lines=new Set(),links=new Set();let km=0;
    for(const g of gs){
      if(g.line.suspended)continue;
      km+=g.km;lines.add(g.line.no);
      for(const n of g.nodes)if(!n.suspended)links.add(n.link);
    }
    return {km,count:links.size,lineCount:lines.size};
  }
  const localKey=(line,link)=>JSON.stringify([line.originNo||line.no,link]);
  const modifications=(changes,line,n)=>changes.get(localKey(line,n.link))||changes.get(n.link);
  function apply(p,gs,e,changes){
    const target=find(gs,e.target).line;
    const recalc=l=>shape(p,l);
    if(e.scope==='station'){
      const props=e.kind==='rename'?{name:e.name,en:e.en}:e.kind==='relocate'?{x:e.points[0].x,y:e.points[0].y}:
        (e.kind==='demolish'||e.kind==='retire')?{kind:'bend',name:'',en:'',trackAnchor:true}:{suspended:e.kind==='suspend'};
      const key=e.lineOnly?localKey(target,e.link):e.link;
      const update={...modifications(changes,target,e),...props};
      changes.set(key,update);
      if(!e.lineOnly){
        for(const g of gs){
          const k=localKey(g.line,e.link);
          if(changes.has(k))changes.set(k,{...changes.get(k),...props});
        }
      }
      return gs.flatMap(g=>{
        const l=g.line;
        if(e.lineOnly&&localKey(l,e.link)!==key)return [g];
        if(!l.points.some(n=>n.link===e.link))return [g];
        const points=l.points.map(n=>n.link===e.link?{...n,...props}:n);
        if(l.infill&&!points.some(n=>n.kind==='station'))return [];
        return [recalc({...l,points,km:e.kind==='relocate'?0:l.km})];
      });
    }
    const dest=e.kind==='merge'?find(gs,e.other).line:e;
    const affect=l=>{
      switch(e.kind){
        case 'merge':case 'recode':case 'split':return {...l,originNo:l.originNo||l.no,no:dest.no,name:dest.name,color:dest.color,mode:dest.mode||l.mode};
        case 'suspend':case 'resume':return {...l,suspended:e.kind==='suspend'};
        case 'regular':return {...l,action:'正式运营'};
        case 'demolish':case 'retire':return null;
        default:return l;
      }
    };
    const raw=target.points.filter(onRoute);
    const i=e.scope==='range'?raw.findIndex(n=>n.id===e.from):0;
    const j=e.scope==='range'?raw.findIndex(n=>n.id===e.to):raw.length-1;
    // A platform that opened later is stored separately from its original track.
    const anchors=new Set(raw.slice(i,j+1).filter(n=>n.trackAnchor).map(n=>n.link));
    return gs.flatMap(g=>{
      const l=g.line;
      if(l.id!==target.id){
        if(l.no!==target.no)return [g];
        if(e.scope!=='line'){
          // Shared tracks can carry infill records for two future lines.
          if(e.kind==='recode'&&(l.originNo||l.no)!==(target.originNo||target.no))return [g];
          if(!l.infill||!l.points.some(n=>anchors.has(n.link)))return [g];
          if(e.kind==='reroute')return [];
        }
        const result=affect(l);
        return result?[recalc(result)]:[];
      }
      if(e.kind==='reroute'){
        const replacement=e.points.map(n=>({...n,...modifications(changes,l,n)}));
        const points=[...raw.slice(0,i+1),...replacement,...raw.slice(j),...l.points.filter(n=>!onRoute(n))];
        return [recalc({...l,points,km:0})];
      }
      if(e.scope!=='range'||(i===0&&j===raw.length-1)){
        const result=affect(l);
        return result?[recalc(result)]:[];
      }
      // Preserve the end stations on both sides. Extras follow their anchor exactly once.
      const pieces=[];
      if(i>0)pieces.push({points:raw.slice(0,i+1),id:e.id+'_left'});
      pieces.push({points:raw.slice(i,j+1),id:l.id,selected:true});
      if(j<raw.length-1)pieces.push({points:raw.slice(j),id:e.id+'_right'});
      for(const extra of g.extras){
        const owner=pieces.find(v=>v.points.some(n=>n.id===extra.anchor?.id))||pieces[0];
        owner.points.push(l.points.find(n=>n.id===extra.id));
      }
      const parts=pieces.map(part=>recalc({...l,id:part.id,points:part.points,km:0}));
      const total=parts.reduce((v,u)=>v+u.length,0);
      return parts.flatMap((part,k)=>{
        let line=part.line;
        if(pieces[k].selected)line=affect(line);
        if(!line)return [];
        if(total&&g.km)line={...line,km:g.km*part.length/total};
        return [recalc(line)];
      });
    });
  }

  function walk(p,lines,until=null){
    const steps=[],issues=[],changes=new Map();
    let gs=[];
    const events=until&&!p.events.some(e=>e.id===until.id)?[...p.events,until]:
      until?p.events.map(e=>e.id===until.id?until:e):p.events;
    const ordered=until||events.some(isChange)?[...events].sort(order):events;
    const byId=new Map(lines.map(g=>[g.line.id,g]));
    const anchor=(g,no,link)=>(g.line.originNo||g.line.no)===no&&g.line.points.some(n=>n.trackAnchor&&n.link===link);
    for(const e of ordered){
      if(until&&e.id===until.id)break;
      const before=gs;
      if(e.type==='line'){
        let g=byId.get(e.id);
        if(!g||!valid(g))continue;
        let line=e;
        if(e.infill&&g.nodes.length===1){
          const link=g.nodes[0].link;
          const owner=gs.find(r=>anchor(r,e.originNo||e.no,link))?.line;
          if(owner){
            line={...e,originNo:owner.originNo||owner.no,name:owner.name,no:owner.no,color:owner.color,mode:owner.mode,suspended:owner.suspended};
          }else if(lines.some(r=>anchor(r,e.originNo||e.no,link))){
            issues.push({event:e,error:'增设站点所在的轨道已改道、拆除或尚未开通。请核对开通日期及区间。'});
            continue;
          }
        }
        if(g.nodes.some(n=>modifications(changes,e,n)?.kind==='bend')){
          issues.push({event:e,error:'开通段引用了已拆除的车站。请解除对应站点的换乘关联或调整日期。'});
          continue;
        }
        if(changes.size&&e.points.some(n=>modifications(changes,e,n))){
          const points=e.points.map(n=>modifications(changes,e,n)?{...n,...modifications(changes,e,n)}:n);
          const shifted=e.points.some(n=>modifications(changes,e,n)?.x!=null);
          line={...line,points,km:shifted?0:line.km};
        }
        if(line!==e)g=shape(p,line);
        if(!valid(g)){
          issues.push({event:e,error:'站址变更后该段已无有效长度，请调整站点或日期。'});continue;
        }
        gs=[...gs,g];
        steps.push({event:e,g,before,after:gs});
      }else if(isChange(e)){
        // A short public preview shows future track without adding service or mileage.
        const trial=e.kind==='trial'?byId.get(e.target):null;
        const available=trial?[trial]:gs;
        const error=check(e,available),info=describe(e,available);
        if(error)issues.push({event:e,error});
        else if(!trial)gs=apply(p,gs,e,changes);
        steps.push({event:e,before,after:gs,error,trial:!error&&trial,...info});
      }else steps.push({event:e,before,after:gs});
    }
    return {steps,final:gs,issues};
  }
  function before(p,e){
    const lines=p.events.filter(e=>e.type==='line').map(l=>shape(p,l));
    if(e.kind==='trial')return lines.filter(g=>valid(g)&&!g.line.infill&&order(e,g.line)<0);
    return walk(p,lines,e).final;
  }
  return {types,make,validScope,valid,shape,check,stats,walk,before,order};
})();
