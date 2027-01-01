'use strict';
const isCity=p=>p?.baseType==='image'&&p.geo?.projection==='mercator';
function cityControls(){
  const active=isCity(project);
  Satellite.update(project);Metro.summary();
  $('mapSource').hidden=$('osmCredit').hidden=!active;
  $('work').classList.toggle('city-active',active);
  if(!active)return;
  $('cityTitle').textContent=project.geo.city+'  调整取景  '+project.geo.span+' km'+(project.geo.detail?' 精细':'');
  $('cityTitle').title=project.geo.city+'，调整成片取景或切换精细路网';
  $('referenceToggle').textContent=project.hideRefs?'显示参考':'隐藏参考';
}
(()=>{
  let request,selection,ready,candidates=[],searchId=0,reframe=false,network,baseline,networkPoints,oldPoints;
  function clearRequest(){request?.abort();request=null;ready=null}
  function importing(){return !!network&&$('importMetro')?.checked&&!reframe}
  function dialog(initial=''){
    const title=reframe?project.geo.city+'地图取景':'选择城市与线网';
    showDialog(title,`<div class="fields cityFields">
      ${reframe?'':`<form id="lookup" class="citySearch"><input type="search" maxlength="80" id="cityQuery" aria-label="搜索城市" placeholder="城市名或拼音，例如 徐州、Shanghai" value="${esc(initial)}" autocomplete="off" required>
      <button class="primary" type="submit">加载地图</button></form>
      <div id="choices" class="cityChoices"><button data-query="徐州">徐州</button><button data-query="石家庄">石家庄</button><button data-query="上海">上海</button><button data-query="深圳">深圳</button><button data-query="成都">成都</button></div>`}
      <div id="areaSettings" class="row between" style="flex-wrap:wrap"><label>横向范围<select id="cityWidth" aria-label="横向范围">${Metro.widths.map(n=>`<option value="${n}" ${n===40?'selected':''}>${n} km</option>`).join('')}</select></label>
        <label class="check"><input type="checkbox" id="cityDetail">精细路网</label>
        <label class="check" title="取消后，成片总览将按线路范围自动取景"><input type="checkbox" id="cityFilmFrame">成片沿用取景</label>
        <button data-act="city-center" class="outline" disabled>${reframe?'恢复原取景':'回到市中心'}</button>
      </div>
      <div id="metroBar" hidden>
        <label class="check" id="importLabel"><input type="checkbox" id="importMetro" checked>导入已有线网</label>
        <div id="lineStats"></div><button data-act="city-fit" class="outline">适配全网</button>
      </div>
      <div id="cityFrame"><canvas width="1024" height="576" id="cityPreview"></canvas><span id="cross" hidden></span>
      <div id="mapLoading" role="status">搜索后可拖动地图，调整拍摄范围</div>
      <progress id="mapProgress" hidden max="1" value="0"></progress></div>
      <div id="placeStatus" class="help">按回车自动加载。工程会保存路网底图。</div>
      <div class="credit">地图由 <a target="_blank" rel="noopener" href="https://openfreemap.org/">OpenFreeMap</a> 提供，使用 <a target="_blank" rel="noopener" href="https://openmaptiles.org/">© OpenMapTiles</a> 和 <a target="_blank" rel="noopener" href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a> 数据。地名索引来自 <a target="_blank" rel="noopener" href="https://www.geonames.org/">GeoNames</a>（<a target="_blank" rel="noopener" href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>，已筛选和修订）。<span id="dateCredit" hidden> 历史记录据维基百科贡献者及公开资料整理（CC BY-SA 4.0）。</span></div>
    </div>`,btn('close',null,'取消')+btn('city-current',null,reframe?'应用到当前工程':'保留线路换底图','',reframe?'primary':'outline')+btn('city-new','plus','新建工程并设站','','outline')+btn('city-export','export','直接生成视频','','primary'));
    action('city-current').hidden=atStart();
    action('city-new').hidden=reframe;
    $('importLabel').hidden=reframe;
    if(!reframe){
      $('lookup').onsubmit=e=>{e.preventDefault();search($('cityQuery').value)};
      $('choices').onclick=e=>{
        const option=e.target.closest('button');
        if(!option)return;
        if(option.dataset.query)search(option.dataset.query);
        if(option.dataset.idx!==undefined)choose(Number(option.dataset.idx));
      };
      $('cityQuery').oninput=()=>{
        searchId++;clearRequest();candidates=[];selection=network=null;
        $('choices').replaceChildren();toggleApply(false);
        $('metroBar').hidden=$('dateCredit').hidden=true;
        $('placeStatus').textContent='按回车查找城市';$('mapProgress').hidden=true;
        $('mapLoading').hidden=false;$('mapLoading').textContent='输入城市名，按回车加载';
      };
      $('cityQuery').focus();$('cityQuery').select();
    }
    $('importMetro').onchange=()=>{
      if(importing()&&ready&&!Metro.inside(networkPoints,ready.geo)){fit();return}
      if(ready)preview();
    };
    $('cityWidth').onchange=()=>{if(selection){$('cityFilmFrame').checked=true;load()}};
    $('cityDetail').onchange=()=>{if(selection)load()};
    $('cityFilmFrame').onchange=()=>{if(ready)preview()};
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
      $('cityFilmFrame').checked=true;selection={...selection,lng,lat};load();
    };
    cv.onpointercancel=()=>{pan=null;cv.style.transform=''};
    toggleApply(false);
  }
  const action=k=>modal.querySelector('[data-act='+k+']');
  function toggleApply(enabled){
    action('city-new').className=importing()?'outline':'primary';
    action('city-export').hidden=!importing();
    action('city-export').disabled=action('city-new').disabled=action('city-current').disabled=!enabled;
    action('city-center').disabled=!selection;
    action('city-fit').disabled=!selection;
    action('city-new').textContent=importing()?'导入线网并编辑':'新建工程并设站';
  }
  async function search(query){
    query=query.trim();
    if(!query){$('cityQuery').focus();return}
    const id=++searchId;
    clearRequest();selection=network=null;toggleApply(false);
    $('cityQuery').value=query;$('error').textContent='';
    $('mapLoading').hidden=false;$('mapLoading').textContent='正在查找城市…';
    $('choices').replaceChildren();$('metroBar').hidden=true;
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
  async function choose(i){
    const id=++searchId;
    clearRequest();selection=network=null;toggleApply(false);
    $('cityFilmFrame').checked=false;
    $('metroBar').hidden=$('dateCredit').hidden=true;
    $('choices').innerHTML=candidates.map((v,k)=>`<button type="button" data-idx="${k}" class="${k===i?'chosen':''}">${esc(v.label)}</button>`).join('');
    $('choices').children[i]?.scrollIntoView({block:'nearest',inline:'nearest'});
    $('cross').hidden=true;$('mapLoading').hidden=false;$('mapLoading').textContent='正在匹配地铁线网…';
    const city=candidates[i];
    let result;
    try{result=await api('/api/metro',{name:city.name,lng:city.lng,lat:city.lat})}
    catch{result={network:null,failed:true}}
    if(id!==searchId||!modal.open||!$('cityQuery'))return;
    selection={...city,origin:i};network=result.network;
    $('metroBar').hidden=false;
    if(network?.segments?.length){
      networkPoints=network.segments.flatMap(s=>s.points).concat(network.past?.footprint||[]);
      $('importLabel').hidden=false;$('importMetro').checked=true;
      action('city-fit').hidden=false;
      $('dateCredit').hidden=false;
      $('lineStats').textContent=`${network.lines} 条线 / ${network.stations} 站 / ${network.past?.count??network.segments.length} 段`+(network.past?.changes.length?' / '+network.past.changes.length+' 项变更':'')+(network.pending?'，'+network.pending+' 段日期待核实':'');
      fit();
    }else{
      network=null;networkPoints=[];
      $('lineStats').textContent=result.failed?'线网资料读取失败，仍可在地图上手动建线。':'暂未收录该城市线网，可在真实地图上手动建线。';
      $('importLabel').hidden=action('city-fit').hidden=true;
      load();
    }
  }
  function fit(){
    const pts=reframe?oldPoints:networkPoints;
    if(!selection||!pts?.length)return;
    const {center,km}=Metro.frame(pts,selection,reframe?12:40);
    selection=center;$('cityWidth').value=String(km);load();
  }
  function preview(){
    const cv=$('cityPreview'),ctx=cv.getContext('2d');
    ctx.drawImage(baseline,0,0,cv.width,cv.height);
    const view={x:800,y:450,z:cv.width/1600};
    CityMap.drawRefs(ctx,ready,view,cv.width,cv.height,true);
    if(importing())Metro.preview(ctx,network,ready.geo);
    if(reframe){
      const sx=ready.geo.dx/project.geo.dx;
      const [x,y]=RailGeo.toWorld(project.geo,ready.geo.lng,ready.geo.lat);
      const coords=projection({x,y,z:view.z*sx},cv.width,cv.height);
      for(const g of book.final){
        linePath(ctx,g,g.length,coords);trace(ctx,3.7,'white');trace(ctx,2.1,g.line.color);
        if(book.count<140)for(const n of g.nodes){
          const p=coords(n);circle(ctx,p.x,p.y,2,'white',g.line.color,1);
        }
      }
    }
    toggleApply(true);
    const missing=(reframe||importing())&&!Metro.inside(reframe?oldPoints:networkPoints,ready.geo);
    const msg=$('placeStatus');
    const former=importing()&&Object.values(network.past?.patches||{}).some(s=>s.historic);
    msg.classList.toggle('warning',missing);
    if(missing){
      msg.textContent='有站点或标记在画面外，请扩大范围、拖动地图或点「适配全网」。';
      action('city-export').disabled=true;
      action(reframe?'city-current':'city-new').disabled=true;
    }else if($('cityFilmFrame').checked){
      msg.textContent='成片总览采用上图的 '+ready.geo.span+' km 范围，跟拍镜头不越界。拖动地图可调整中心。';
    }else if(reframe){
      msg.textContent='成片总览自动适配线网。勾选「成片沿用取景」可使用上图范围。';
    }else{
      msg.textContent=ready.geo.city+'，宽 '+ready.geo.span+' km。拖动预览图可调整中心。'+(project||startDraft?'新建会替换当前草稿，可撤销恢复。':importing()?former?'紫色虚线为已退出运营的旧线。':'开通和历史事件按日期播放，均可编辑。':'');
    }
  }
  async function load(){
    clearRequest();
    const job=request=new AbortController(),model=selection;
    const km=Number($('cityWidth').value),detail=$('cityDetail').checked;
    const cv=$('cityPreview'),ctx=cv.getContext('2d'),msg=$('mapLoading'),bar=$('mapProgress');
    toggleApply(false);$('error').textContent='';bar.hidden=false;msg.hidden=false;
    $('cross').hidden=true;cv.style.transform='';ctx.clearRect(0,0,cv.width,cv.height);
    $('placeStatus').textContent=model.name+'，精细路网需要加载更多道路和地块。';
    try{
      // Restoring the saved view or just changing the framing option needs no tiles.
      const g=reframe&&project.geo;
      if(g&&km===g.span&&model.lng===g.lng&&model.lat===g.lat&&detail===!!g.detail&&assets.images.has(project.image)){
        baseline=assets.images.get(project.image);
        ready={image:project.image,baseType:'image',geo:g,meters:project.meters,opacity:project.opacity};
        msg.hidden=true;bar.hidden=true;preview();$('cross').hidden=false;return;
      }
      let raster;
      const output=await CityMap.build(model,km,detail,job.signal,(canvas,n,count)=>{
        if(job!==request)return;
        raster=canvas;ctx.drawImage(canvas,0,0,cv.width,cv.height);
        bar.value=n/count;msg.textContent='正在绘制'+model.name+'  '+n+' / '+count;
      });
      if(job!==request)return;
      baseline=raster;ready=output;msg.hidden=true;bar.hidden=true;
      preview();$('cross').hidden=false;
    }catch(err){
      if(job!==request)return;
      job.abort();bar.hidden=true;msg.textContent='加载未完成';
      $('placeStatus').textContent=(err.message==='Failed to fetch'?'本机服务连接中断，请重新打开轨绘。':err.message)+(reframe?' 调整范围重试。':' 点击“加载地图”重试。');
    }
  }
  async function apply(fresh,exportNow=false){
    if(!ready)return;
    const data={...ready,geo:{...ready.geo}},useNetwork=fresh&&importing();
    if($('cityFilmFrame').checked)data.geo.filmFrame=true;
    else delete data.geo.filmFrame;
    toggleApply(false);
    try{
      if(fresh){
        const name=data.geo.city.replace(/市$/,'');
        const p={...emptyProject(name+'地铁'),...data,filmSpeed:.75,events:[newLine()]};
        if(useNetwork)Metro.populate(p,network);
        await loadProject(p,!useNetwork);
        if(useNetwork&&network.past?.changes.length){
          if(activeEvent()?.type!=='line')selectEvent(p.events.find(e=>e.type==='line').id);
          actions['compare-state']({dataset:{view:'final'}});
        }
      }else{
        const changes=[];
        const sameGrid=reframe&&['lng','lat','dx','dy'].every(k=>data.geo[k]===project.geo[k]);
        if(project.geo&&project.baseType==='image'&&!sameGrid){
          for(const e of project.events)for(const n of e.points||[]){
            const [x,y]=RailGeo.toWorld(data.geo,...RailGeo.toCoord(project.geo,n.x,n.y));
            if(x<-.001||x>1600.001||y<-.001||y>900.001)throw new Error('所选范围无法覆盖原有点位。请扩大范围或移动中心。');
            changes.push({n,x,y});
          }
        }
        await assets.prepare({...project,...data});
        remember();
        for(const {n,x,y} of changes)Object.assign(n,{x,y});
        const ratio=project.geo?.dx/data.geo.dx;
        if(reframe){
          // Preserve physical geometry when a wider frame changes units per degree.
          data.opacity=project.opacity;
          data.geo.radius=(project.geo.radius??26)/ratio;
          data.meters=project.meters*ratio;
          // Keep the user's tracking magnification relative to the new frame.
          if(!data.geo.filmFrame)project.zoom=clamp(project.zoom*ratio,.3,8);
        }
        Object.assign(project,data);switchMode(false);refresh();fitMap();
      }
      $('quickCity').value='';modal.close();hideSides();mapCanvas.focus({preventScroll:true});
      note(useNetwork?'已导入'+network.lines+' 条线路，可编辑或新建架空线路':reframe?'取景已更新，原有点位与线路已保留':'已加载'+data.geo.city+'，可直接点击设站');
      if(exportNow&&useNetwork)actions.export();
    }catch(err){toggleApply(true);problem(err.message)}
  }
  function restoreView(){
    const g=project.geo;
    selection={name:g.city,lng:g.lng,lat:g.lat};
    $('cityWidth').value=String(g.span);$('cityDetail').checked=!!g.detail;
    $('cityFilmFrame').checked=g.filmFrame===true;
  }
  function open(query='',current=false){
    searchId++;selection=network=null;candidates=[];clearRequest();
    reframe=current&&isCity(project);
    dialog(query);
    if(reframe){
      const g=project.geo;
      if(!Metro.widths.includes(g.span))$('cityWidth').add(new Option(g.span+' km',g.span));
      restoreView();
      oldPoints=Metro.coordinates(project);
      $('metroBar').hidden=false;action('city-fit').hidden=!oldPoints.length;
      $('lineStats').textContent='原取景 '+g.span+' km'+(g.detail?' 精细路网':' 标准路网')+'，共 '+book.count+' 站';
      load();
    }else if(query)search(query);
  }
  modal.addEventListener('close',()=>{if(!modal.open){searchId++;clearRequest();network=baseline=networkPoints=oldPoints=null}});
  $('findCity').onsubmit=e=>{e.preventDefault();open($('quickCity').value.trim())};
  Object.assign(actions,{
    'find-city':()=>open(), 'start-city':query=>open(query),
    'locate-city':()=>open('',true),
    'city-center':()=>{
      if(!selection)return;
      if(reframe)restoreView();
      else{
        selection={...candidates[selection.origin],origin:selection.origin};
        $('cityFilmFrame').checked=true;
      }
      load();
    },
    'city-fit':()=>{$('cityFilmFrame').checked=true;fit()},
    'city-export':()=>apply(true,true),'city-new':()=>apply(true),'city-current':()=>apply(false),
    'toggle-refs':()=>{remember();project.hideRefs=!project.hideRefs;refresh({props:false})}
  });
})();
