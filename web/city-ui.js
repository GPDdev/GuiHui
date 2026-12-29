'use strict';
const isCity=p=>p?.baseType==='image'&&p.geo?.projection==='mercator';
function cityControls(){
  const active=isCity(project);
  $('mapSource').hidden=$('osmCredit').hidden=!active;
  $('work').classList.toggle('city-active',active);
  if(!active)return;
  $('cityTitle').textContent=project.geo.city+'  '+project.geo.span+' km';
  $('referenceToggle').textContent=project.hideRefs?'显示参考':'隐藏参考';
}
(()=>{
  let request,selection,ready,candidates=[],searchId=0;
  function clearRequest(){
    request?.abort();request=null;ready=null;
  }
  function dialog(initial=''){
    showDialog('搜索真实城市',`<div class="fields cityFields">
      <form id="lookup" class="citySearch"><input type="search" maxlength="80" id="cityQuery" aria-label="搜索城市" placeholder="城市名或拼音，例如 徐州、Shanghai" value="${esc(initial)}" autocomplete="off" required>
      <button class="primary" type="submit">加载地图</button></form>
      <div id="choices" class="cityChoices"><button data-query="徐州">徐州</button><button data-query="石家庄">石家庄</button><button data-query="上海">上海</button><button data-query="深圳">深圳</button><button data-query="成都">成都</button></div>
      <div id="areaSettings" class="row between"><label>横向范围<select id="cityWidth" aria-label="横向范围">${[12,20,32,40,50,64,80,100,120,160].map(n=>`<option value="${n}" ${n===40?'selected':''}>${n} km</option>`).join('')}</select></label>
        <label class="check"><input type="checkbox" id="cityDetail">精细路网</label>
        <button data-act="city-center" class="outline" disabled>回到市中心</button>
      </div>
      <div id="cityFrame"><canvas width="1024" height="576" id="cityPreview"></canvas><span id="cross" hidden></span>
      <div id="mapLoading" role="status">搜索后可拖动地图，调整拍摄范围</div>
      <progress id="mapProgress" hidden max="1" value="0"></progress></div>
      <div id="placeStatus" class="help">按回车自动加载。需要联网获取地图，工程会保存底图。</div>
      <div class="credit">地图由 <a target="_blank" rel="noopener" href="https://openfreemap.org/">OpenFreeMap</a> 提供，使用 <a target="_blank" rel="noopener" href="https://openmaptiles.org/">© OpenMapTiles</a> 和 <a target="_blank" rel="noopener" href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a> 数据。地名索引来自 <a target="_blank" rel="noopener" href="https://www.geonames.org/">GeoNames</a>（<a target="_blank" rel="noopener" href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>，已筛选和修订）。</div>
    </div>`,btn('close',null,'取消')+btn('city-current',null,isCity(project)?'调整当前取景':'保留线路换底图','','outline')+btn('city-new','plus','新建工程并设站','','primary'));
    modal.querySelector('[data-act=city-current]').hidden=atStart();
    $('lookup').onsubmit=e=>{e.preventDefault();search($('cityQuery').value)};
    $('choices').onclick=e=>{
      const option=e.target.closest('button');
      if(!option)return;
      if(option.dataset.query)search(option.dataset.query);
      if(option.dataset.idx)choose(Number(option.dataset.idx));
    };
    $('cityWidth').onchange=$('cityDetail').onchange=()=>{if(selection)load()};
    $('cityQuery').oninput=()=>{
      searchId++;clearRequest();candidates=[];selection=null;
      $('choices').replaceChildren();toggleApply(false);
      $('placeStatus').textContent='按回车查找城市';$('mapProgress').hidden=true;
      $('mapLoading').hidden=false;$('mapLoading').textContent='输入城市名，按回车加载';
    };
    let pan=null;
    const cv=$('cityPreview');
    cv.onpointerdown=e=>{
      if(!ready)return;
      cv.setPointerCapture(e.pointerId);pan={x:e.clientX,y:e.clientY};
    };
    cv.onpointermove=e=>{
      if(pan)cv.style.transform=`translate(${e.clientX-pan.x}px,${e.clientY-pan.y}px)`;
    };
    cv.onpointerup=e=>{
      if(!pan||!ready)return;
      const dx=e.clientX-pan.x,dy=e.clientY-pan.y;
      pan=null;cv.style.transform='';
      if(Math.hypot(dx,dy)<4)return;
      const [lng,lat]=RailGeo.toCoord(ready.geo,800-dx*1600/cv.clientWidth,450-dy*900/cv.clientHeight);
      selection={...selection,lng,lat};load();
    };
    cv.onpointercancel=()=>{pan=null;cv.style.transform=''};
    $('cityQuery').focus();$('cityQuery').select();
    toggleApply(false);
  }
  function toggleApply(enabled){
    for(const key of ['city-new','city-current'])modal.querySelector('[data-act='+key+']').disabled=!enabled;
    modal.querySelector('[data-act=city-center]').disabled=!selection;
  }
  async function search(query){
    query=query.trim();
    if(!query){$('cityQuery').focus();return}
    const id=++searchId;
    clearRequest();toggleApply(false);
    $('cityQuery').value=query;$('error').textContent='';
    $('mapLoading').hidden=false;$('mapLoading').textContent='正在查找城市…';
    $('choices').replaceChildren();selection=null;
    try{
      const result=await api('/api/cities',{query});
      if(id!==searchId||!$('cityQuery'))return;
      candidates=result.cities;
      if(!candidates.length)throw new Error('未找到匹配城市。试试去掉省份，或改用拼音、英文名称。');
      choose(0);
    }catch(err){
      if(id===searchId&&$('cityQuery')){
        $('mapLoading').textContent='未能加载城市';
        $('placeStatus').textContent=err.message;
      }
    }
  }
  function choose(i){
    selection={...candidates[i],origin:i};
    $('choices').innerHTML=candidates.map((v,k)=>`<button type="button" data-idx="${k}" class="${k===i?'chosen':''}">${esc(v.label)}</button>`).join('');
    $('choices').children[i]?.scrollIntoView({block:'nearest',inline:'nearest'});
    load();
  }
  async function load(){
    clearRequest();
    const job=request=new AbortController(),model=selection;
    const km=Number($('cityWidth').value),detail=$('cityDetail').checked;
    const cv=$('cityPreview'),ctx=cv.getContext('2d'),msg=$('mapLoading'),bar=$('mapProgress');
    toggleApply(false);$('error').textContent='';bar.hidden=false;msg.hidden=false;
    $('cross').hidden=true;cv.style.transform='';
    $('placeStatus').textContent=model.name+'　拖动预览图可移动中心，勾选精细路网会下载更多图块。';
    try{
      const output=await CityMap.build(model,km,detail,job.signal,(canvas,n,count)=>{
        if(job!==request)return;
        ctx.drawImage(canvas,0,0,cv.width,cv.height);
        bar.value=n/count;msg.textContent='正在绘制'+model.name+'  '+n+' / '+count;
      });
      if(job!==request)return;
      CityMap.drawRefs(ctx,output,{x:800,y:450,z:cv.width/1600},cv.width,cv.height,true);
      ready=output;msg.hidden=true;bar.hidden=true;$('cross').hidden=false;
      $('placeStatus').textContent=`${model.name}，宽 ${km} km。拖动调整中心。`+(project||startDraft?'新建会替换自动保存的草稿，可用撤销恢复。':'点击下方按钮，开始绘制第一条线路。');
      toggleApply(true);
    }catch(err){
      if(job!==request)return;
      job.abort();bar.hidden=true;msg.textContent='加载未完成';
      $('placeStatus').textContent=(err.message==='Failed to fetch'?'本机服务连接中断，请检查启动器。':err.message)+' 点击“加载地图”重试。';
    }
  }
  async function apply(fresh){
    if(!ready)return;
    const data=ready;
    toggleApply(false);
    try{
      if(fresh){
        const name=data.geo.city.replace(/市$/,'');
        const p={...emptyProject(name+'地铁'),...data,events:[newLine()]};
        await loadProject(p,true);
      }else{
        const changes=[];
        if(project.geo&&project.baseType==='image'){
          for(const e of project.events)for(const n of e.points||[]){
            const [x,y]=RailGeo.toWorld(data.geo,...RailGeo.toCoord(project.geo,n.x,n.y));
            if(x<0||x>1600||y<0||y>900)throw new Error('所选范围无法覆盖原有点位。请扩大范围或移动中心，换城市可用“新建工程并设站”。');
            changes.push({n,x,y});
          }
        }
        await assets.prepare({...project,...data});
        remember();
        for(const {n,x,y} of changes)Object.assign(n,{x,y});
        Object.assign(project,data);switchMode(false);refresh();fitMap();
      }
      $('quickCity').value='';modal.close();hideSides();mapCanvas.focus({preventScroll:true});
      note('已加载'+data.geo.city+'，可直接点击设站，滚轮放大查看参考站名');
    }catch(err){toggleApply(true);problem(err.message)}
  }
  function open(query='',current=false){
    selection=null;candidates=[];clearRequest();dialog(query);
    if(current&&isCity(project)){
      const g=project.geo;
      $('cityQuery').value=g.city;$('cityWidth').value=String(g.span);$('cityDetail').checked=!!g.detail;
      searchId++;const id=searchId;
      candidates=[{name:g.city,label:g.city,lng:g.lng,lat:g.lat}];
      choose(0);
      api('/api/cities',{query:g.city}).then(r=>{
        if(searchId===id&&r.cities.length)candidates[0]=r.cities.reduce((a,b)=>Math.hypot(b.lng-g.lng,b.lat-g.lat)<Math.hypot(a.lng-g.lng,a.lat-g.lat)?b:a);
      }).catch(()=>{});
    }else if(query)search(query);
  }
  modal.addEventListener('close',()=>{searchId++;clearRequest()});
  $('findCity').onsubmit=e=>{e.preventDefault();open($('quickCity').value.trim())};
  Object.assign(actions,{
    'find-city':()=>open(), 'start-city':query=>open(query),
    'locate-city':()=>open('',true),
    'city-center':()=>{if(selection)choose(selection.origin)},
    'city-new':()=>apply(true),'city-current':()=>apply(false),
    'toggle-refs':()=>{remember();project.hideRefs=!project.hideRefs;refresh({props:false})}
  });
})();
