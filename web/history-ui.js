'use strict';
const HistoryUI=(()=>{
  let compare='',compareId='';
  const step=()=>book.steps.find(s=>s.event.id===eventId);
  const view=()=>compareId===eventId&&compare?compare:activeEvent()?.type==='change'?'after':'';
  const reset=()=>{compare=compareId=''};
  function lines(){
    const phase=view();
    if(phase==='after'&&step()?.trial)return [...step().after,step().trial];
    if(phase)return phase==='final'?book.final:step()?.[phase]||book.lines;
    const current=activeEvent();
    if(current?.type==='line'&&mode!=='select'&&book.steps.some(s=>s.event.type==='change')){
      // Snap new transfer points against the network that exists on this opening day.
      const prior=step()?.before||book.steps.filter(s=>Chronicle.order(s.event,current)<=0).at(-1)?.after||[];
      const drawing=book.lines.find(g=>g.line===current);
      return drawing?[...prior,drawing]:prior;
    }
    return book.lines;
  }
  function compareControls(){
    const mode=view(),el=$('phaseView'),part=step();
    el.hidden=!mode||!part;
    if(el.hidden)return;
    const change=part.event.type==='change';
    el.innerHTML='<strong>'+esc(part.event.date)+'</strong>'+['before','after','final'].map((v,i)=>
      `<button data-act="compare-state" data-view="${v}" class="${mode===v?'on':''}">${(change?['变更前','变更后','最终线网']:['开通前','开通后','最终线网'])[i]}</button>`).join('')+
      (change?btn('edit-change','pen','修改'):btn('compare-close','close','返回编辑'));
  }
  function focus(){
    const s=step();
    if(!s?.focus||!mapCanvas.clientWidth)return;
    const chapter=book.scenes.find(v=>v.event===s.event);
    if(chapter){now=chapter.start;timeUI()}
    if(s.error)return;
    cam=fitCamera(s.focus,Math.max(100,mapCanvas.clientWidth-170),Math.max(100,mapCanvas.clientHeight-220),clamp(project.zoom,.9,4));
  }
  function card(e){
    const s=book.steps.find(v=>v.event===e),name=Chronicle.types[e.kind];
    return `<button class="event historic ${e.id===eventId?'on':''}" data-act="choose" data-id="${esc(e.id)}" title="${esc(name+'  '+e.date+'  '+s.subject)}">
      <span class="badge">${icon('history')}</span><span class="copy"><b>${esc(name)}</b><small>${esc(e.date+'  '+s.subject)}</small></span>
      ${s.error?'<span class="issue">需修正</span>':icon('right')}</button>`;
  }
  function details(e){
    const s=step(),i=project.events.indexOf(e),a=Chronicle.stats(s.before),b=Chronicle.stats(s.after);
    const stats=([title,key])=>`<div><span>${title}</span><b>${key==='km'?a.km.toFixed(1):a[key]} → ${key==='km'?b.km.toFixed(1):b[key]}</b></div>`;
    return propsHead('历史事件',moveButtons(i,project.events.length))+
      '<div class="scroll">'+fields(
        `<div class="changeType">${icon('history')}${esc(Chronicle.types[e.kind])}</div>`,
        '<h3 class="changeSubject">'+esc(s.subject)+'</h3>',
        '<p class="changeDate">'+esc(e.date)+'　'+e.seconds+' 秒</p>',
        e.note?'<p class="changeNote">'+esc(e.note)+'</p>':'',
        s.error?'<div class="issue">'+esc(s.error)+'</div>':'<div class="changeStats">'+[['运营线路','lineCount'],['运营车站','count'],['运营里程 (km)','km']].map(stats).join('')+'</div>',
        btn('edit-change','pen','修改历史事件','','primary'),
        e.kind==='suspend'&&!s.error?btn('change-resume','plus','安排恢复运营','','outline'):'',
        s.error?'':btn('clip','eye','预览本段','','outline'),
        help('地图上方可对照变更前后。选择原开通段可以编辑最初的线路和站名。'),
        typeof e.source==='string'&&e.source.startsWith('https://')?'<a class="changeSource" href="'+esc(e.source)+'" target="_blank" rel="noopener">资料来源</a>':''
      )+'</div>';
  }
  function save(draft){
    const i=project.events.findIndex(e=>e.id===draft.id);
    remember();
    if(i<0)project.events.push(draft);else project.events[i]=draft;
    project.events.sort(Chronicle.order);
    modal.close();hideSides();reset();eventId=draft.id;pointId='';mode='select';hover=null;
    refresh();focus();drawEditor();
    $('events').querySelector('.on')?.scrollIntoView({block:'nearest'});
    note(book.issues.length?'存在需要修正的后续历史事件，请检查左侧列表':i<0?'已按日期加入时间轴':'历史事件已更新');
  }
  function demo(){
    const p=example(),[a,b]=p.events;
    const [west,avenue,museum,,square,,rail]=stations(a);
    const closed=stations(b)[1];
    const add=(date,kind,target,fields)=>p.events.push({...Chronicle.make(kind),date,kind,target:target.id,...fields});
    p.events=[a,b];p.introId=a.id;p.from=west.id;p.to=square.id;
    p.title='澜江地铁变迁';p.subtitle='架空城市线网演变  2008–2026';
    p.smoothRoute=true;
    a.km=b.km=0;a.seconds=6;b.seconds=5.5;
    add('2014-09-01','rename',a,{link:avenue.link,name:'梧桐公园',en:'Wutong Park',note:'公园开放，梧桐路站同步更名'});
    add('2015-05-16','relocate',a,{link:museum.link,points:[point('bend',492,372)],note:'博物馆站迁至新馆南门'});
    add('2017-10-01','reroute',a,{from:square.id,to:rail.id,
      points:[point('station',783,462,'东关','Dongguan'),point('station',849,466,'文昌里','Wenchangli')],
      note:'原东门站撤销，列车改经东关、文昌里'});
    add('2019-07-01','split',a,{from:rail.id,to:stations(a).at(-1).id,no:'3',name:'3号线',color:'#009872',note:'澜江站以东独立运营'});
    add('2020-02-01','suspend',b,{scope:'line',note:'2 号线全线停运检修'});
    add('2020-05-01','resume',b,{scope:'line',note:'2 号线恢复载客'});
    add('2023-08-15','merge',a,{other:p.events.find(e=>e.kind==='split').id+'_left',note:'东段并回 1 号线'});
    add('2026-03-01','demolish',b,{scope:'station',link:closed.link,note:'拆除松林路站，列车通过原站址'});
    return p;
  }
  Object.assign(actions,{
    'show-history-demo':()=>showDialog('载入历史事件示例',fields(help('澜江的两条虚构线路展示八种变更。点紫色事件对照变更前后，也可以修改日期、站址和线路。载入会替换本机草稿，请先另存需要保留的工程。')),btn('close',null,'取消')+btn('save','save','另存当前工程')+btn('history-demo',null,'载入示例','','primary')),
    'history-demo':async()=>{await loadProject(demo());modal.close();selectEvent(project.events[2].id)},
    'new-change':()=>{
      if(!book.valid.length){note('请先建一条有两座车站的线路，或导入已有线网');return}
      ChangeForm.open();
    },
    'change-resume':()=>ChangeForm.open(null,true),
    'edit-change':()=>{if(activeEvent()?.type==='change')ChangeForm.open(activeEvent())},
    'compare-state':b=>{
      compareId=eventId;compare=b.dataset.view||'after';mode='select';hover=null;
      paintPalette();drawEditor();
    },
    'compare-close':()=>{reset();paintPalette();drawEditor()},
    'toggle-smooth':()=>{
      remember();project.smoothRoute=!project.smoothRoute;refresh({props:false});
      note(project.smoothRoute?'已平滑连接各站，线路仍经过站点':'已恢复原有线形');
    }
  });
  return {save,card,view,lines,compareControls,focus,details,reset,demo};
})();
