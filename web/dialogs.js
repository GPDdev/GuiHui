'use strict';
const applyButtons=(id,label='应用')=>btn('close',null,'取消')+btn(id,null,label,'','primary');
function validateProject(p){
  const fail=()=>{throw new Error('工程格式不正确，请选择由轨绘保存的 JSON 文件')};
  if(!p||p.version!==1||!Array.isArray(p.events)||p.events.length>2000)fail();
  function check(o,sample){
    if(!o||typeof o!=='object')fail();
    for(const [k,v] of Object.entries(sample)){
      const item=o[k];
      if(Array.isArray(v)){if(!Array.isArray(item))fail();continue}
      if(k==='geo')continue;
      if(typeof item!==typeof v)fail();
      if(typeof item==='number'&&!Number.isFinite(item))fail();
      if(typeof item==='string'){
        if(k==='image'){if(item&&!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(item))fail()}
        else if(item.length>4096)fail();
      }
    }
    if(o.id&&!/^[\w-]+$/.test(o.id))fail();
  }
  check({filmSpeed:1,...p},emptyProject());
  if(p.filmSpeed!==undefined&&!filmSpeeds.includes(p.filmSpeed))fail();
  if(p.smoothRoute!==undefined&&typeof p.smoothRoute!=='boolean')fail();
  const limits={introSec:[1,60],titleSec:[0,60],outroSec:[0,60],opacity:[0,100],zoom:[.3,8],labels:[.5,2],meters:[.000001,50000]};
  for(const [k,[min,max]] of Object.entries(limits))if(p[k]<min||p[k]>max)fail();
  if(!['art','image','blank'].includes(p.baseType)||p.baseType==='image'&&!p.image)fail();
  if(p.geo&&(!['lng','lat','dx','dy'].every(k=>Number.isFinite(p.geo[k]))||p.geo.dx<=0||p.geo.dy<=0))fail();
  if(p.geo?.projection==='mercator'){
    const g=p.geo;
    if(g.filmFrame!==undefined&&typeof g.filmFrame!=='boolean')fail();
    if(g.radius!==undefined&&(!Number.isFinite(g.radius)||g.radius<=0||g.radius>100000))fail();
    if(typeof g.city!=='string'||g.city.length>150||!Number.isFinite(g.span)||g.span<1||g.span>500||
       Math.abs(g.lat)>84||Math.abs(g.lng)>180||!Array.isArray(g.refs)||g.refs.length>5000)fail();
    for(const n of g.refs)if(!n||typeof n.name!=='string'||typeof n.en!=='string'||!Number.isFinite(n.x)||!Number.isFinite(n.y))fail();
  }
  const ids=new Set();
  const unique=id=>{if(!id||ids.has(id))fail();ids.add(id)};
  for(const e of p.events){
    if(!e||!['line','plan','change'].includes(e.type))fail();
    check(e,e.type==='change'?Chronicle.make():e.type==='line'?newLine():newPlan());unique(e.id);
    if(e.seconds<1||e.seconds>3600)fail();
    if(e.type==='plan'){if(e.points||(e.pageMode!==undefined&&!['full','side'].includes(e.pageMode)))fail();continue}
    if(!/^#[a-f0-9]{6}$/i.test(e.color)||e.points.length>20000)fail();
    if(e.type==='change'){
      if(!Chronicle.validScope(e)||e.points.some(n=>!n||!['station','bend'].includes(n.kind)))fail();
    }else if(!e.no||e.km<0||e.km>9999)fail();
    for(const n of e.points){
      check(n,point('station',0,0));unique(n.id);
      if(!Object.hasOwn(kinds,n.kind)||!positions.some(v=>v[0]===n.pos)||!n.link||Math.abs(n.x)>2500||Math.abs(n.y)>2000)fail();
    }
  }
  return p;
}
async function fileImage(f,max=5400){
  if(!['image/png','image/jpeg','image/webp'].includes(f.type)||f.size>40*1024**2)throw new Error('请选择不超过 40 MB 的 PNG、JPEG 或 WebP 图片');
  const img=await createImageBitmap(f);
  const z=Math.min(1,max/Math.max(img.width,img.height));
  const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(z*img.width));canvas.height=Math.max(1,Math.round(z*img.height));
  const c=canvas.getContext('2d');c.fillStyle='#fff';c.fillRect(0,0,canvas.width,canvas.height);
  c.drawImage(img,0,0,canvas.width,canvas.height);img.close();
  return canvas.toDataURL(f.type==='image/png'?'image/png':'image/jpeg',.96);
}
function saveAs(){
  const source=project||startDraft;if(!source)return;
  const a=document.createElement('a');
  const url=URL.createObjectURL(new Blob([JSON.stringify(source)],{type:'application/json'}));
  a.href=url;a.download=source.title.replace(/[\\/:*?"<>|]/g,'-')+'.rail.json';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),60000);modal.close();note('请在保存窗口选择位置，配乐需在导出前另选');
}
let layerData=null,pdfFile=null;
function layerUI(){
  const p=layerData;
  showDialog('地图底图',fields(
    isCity(project)?btn('locate-city','fit','调整取景范围与精细路网','','primary'):'',
    btn('find-city','map','搜索城市，加载真实地图','',isCity(project)?'outline':'primary'),
    field('baseType','底图来源',p.baseType,{choices:[['art','澜江水系与城市路网'],['blank','空白地图'],...(p.image?[['image',p.geo?.projection==='mercator'?p.geo.city+'（真实地图）':p.geo?'已导入的地理数据':'已导入的图片']]:[])]}),
    two(btn('map-image','map','导入图片','','outline'),btn('map-geo','layers','导入 GeoJSON','','outline')),
    p.image&&p.baseType==='image'?`<img class="thumb" alt="底图缩略图" src="${p.image}">`:'',
    two(num('opacity','底图浓度（%）',p.opacity,0,100),num('meters','每单位米数',p.meters,.000001,50000)),
    p.geo&&p.baseType==='image'?help('点位可输入经纬度。使用局部平面投影，线路长度为估算值。'):
    help('图片等比居中，基准画幅为 1600 × 900 单位。按底图实际宽度校准每单位米数，或给每段线路直接填写公里数。'),
    help('支持 PNG、JPEG、WebP 和含道路、水域或用地的 WGS84 GeoJSON。更换底图会保留线路坐标。')
  ),applyButtons('apply-map'));
}
function filmTiming(){
  const choices=filmSpeeds.map(rate=>[rate,rate+'×'+(rate===1?'  原速':'')]);
  return '<div class="filmTiming">'+two(
    field('filmSpeed','成片倍速',book.filmSpeed,{choices}),
    '<label>预计片长<output id="filmDuration"></output></label>'
  )+help('按各段原始秒数统一变速，配乐保持原速。')+'</div>';
}
function bindFilmTiming(){
  const speed=modal.querySelector('[data-key=filmSpeed]');
  const inputs=['introSec','titleSec','outroSec'].map(key=>modal.querySelector('[data-key='+key+']')).filter(Boolean);
  function update(){
    let seconds=book.baseTotal;
    for(const input of inputs){
      const key=input.dataset.key;
      if(key!=='introSec'||book.routes.length)seconds+=readValue(input)-project[key];
    }
    const tenths=Math.round(10*seconds/Number(speed.value));
    $('filmDuration').value=durationText(tenths/10)+'.'+tenths%10;
  }
  for(const input of [speed,...inputs])input.oninput=update;
  update();
}
function settingsUI(){
  const p=project;
  const opts=book.routes.map(g=>[g.line.id,lineName(g.line)+'  '+g.line.phase+'  '+g.line.date]);
  const intro=book.routes.find(g=>g.line.id===p.introId)||book.routes.at(-1);
  showDialog('影片设置',fields(
    field('title','片名与工程名',p.title,{limit:48}),field('subtitle','副标题',p.subtitle,{hint:'城市轨道交通发展史'}),
    field('author','画面署名',p.author,{hint:'留空则不显示'}),
    filmTiming(),
    '<h3>片头跟拍</h3>',
    field('introId','先展示一段线路，再拉远到全网',intro?.line.id||'',{choices:opts.length?opts:[['','完成一段线路后自动选取']]}),
    '<div id="interval"></div>',
    three(num('introSec','跟拍秒数',p.introSec,1,60),num('titleSec','片名秒数',p.titleSec,0,60),num('outroSec','结尾秒数',p.outroSec,0,60)),
    two(num('zoom','跟拍放大倍数',p.zoom,.3,8),num('labels','站名字号倍率',p.labels,.5,2)),
    field('smoothRoute','自动平滑连接车站，保留手工折点',p.smoothRoute,{kind:'check'}),
    two(field('english','英文站名',p.english,{kind:'check'}),field('mini','右上角线网图',p.mini,{kind:'check'})),
    two(field('hud','日期与运营数据',p.hud,{kind:'check'}),field('badges','端点线路编号',p.badges,{kind:'check'}))
  ),applyButtons('apply-settings','保存设置'));
  bindFilmTiming();
  const select=modal.querySelector('[data-key=introId]');
  function options(){
    const g=book.valid.find(v=>v.line.id===select.value);
    if(!g)return;
    const choices=g.nodes.map((n,i)=>[n.id,(i+1)+'  '+n.name]);
    const from=choices.find(c=>c[0]===p.from)||choices[0];
    $('interval').innerHTML=two(field('from','从哪站开始',from[0],{choices:choices.slice(0,-1)}),field('to','到哪站结束',p.to||choices.at(-1)[0],{choices:choices.slice(1)}));
    const first=$('interval').querySelector('[data-key=from]'),last=$('interval').querySelector('[data-key=to]');
    function ensureEnd(){
      const i=first.selectedIndex;
      for(const opt of last.options)opt.disabled=opt.index<i;
      if(last.selectedIndex<i||!choices.some(c=>c[0]===p.to))last.selectedIndex=last.options.length-1;
    }
    ensureEnd();first.onchange=ensureEnd;
  }
  options();select.onchange=options;
}
async function planImage(image){
  remember();activeEvent().image=image;await assets.prepare(project);refresh();modal.close();pdfFile=null;
}
Object.assign(actions,{
  project:()=>showDialog('工程',`<div class="fields menus">${btn('new','plus','新建空白工程','','menu')}${btn('load','open','打开本地工程','','menu')}${btn('save','save','另存为工程文件','','menu')}<hr>${btn('settings','sliders','片名与影片设置','','menu')}${btn('example','map','载入澜江示例','','menu')}${btn('show-history-demo','history','历史事件示例','','menu')}${btn('tutorial','guide','新手教程','','menu')}${btn('help','help','操作指南','','menu')}${btn('home','map','返回起始页','','menu')}</div>`),
  new:()=>showDialog('新建工程',fields(btn('find-city','map','按城市名新建真实地图工程','','outline'),field('title','城市或片名','',{hint:'例如 江州地铁',limit:48}),help(project||startDraft?'新工程会替换本机自动保存的草稿。若要保留当前作品，请先另存工程。':'使用内置的澜江水系与城市路网，开始绘制架空线路。')),(project||startDraft?btn('save','save','另存当前工程'):'')+btn('create','plus','新建','','primary')),
  create:async()=>{
    const p=emptyProject(readFields(modal).title||'我的城市轨道交通发展史');p.events.push(newLine());
    await loadProject(p,true);modal.close();note('在地图上依次点击设站，可在右侧填写站名');
  },
  example:()=>showDialog('载入澜江示例',fields(help('载入示例会替换当前草稿，请先保存需要保留的工程。')),(project||startDraft?btn('save','save','另存当前工程'):'')+btn('demo',null,'载入示例','','primary')),
  demo:async()=>{await loadProject(example());modal.close()},
  save:saveAs,
  load:()=>pickFile('.json',async f=>{
    if(f.size>200*1024**2)throw new Error('工程文件超过 200 MB');
    const p=validateProject(JSON.parse(await f.text()));
    await loadProject(p);modal.close();note('已载入工程，可撤销返回原草稿');
  }),
  settings:settingsUI,
  'film-speed':()=>{settingsUI();modal.querySelector('[data-key=filmSpeed]').focus()},
  'apply-settings':()=>{
    const next=readFields(modal);if(!next.title){problem('请填写片名');return}
    next.filmSpeed=Number(next.filmSpeed);
    if(next.filmSpeed===book.filmSpeed)now=0;
    remember();Object.assign(project,next);modal.close();refresh();
  },
  layers:()=>{layerData={...project};layerUI()},
  'map-image':()=>pickFile('image/png,image/jpeg,image/webp',async f=>{
    Object.assign(layerData,readFields(modal),{image:await fileImage(f),geo:null,baseType:'image',opacity:100});layerUI();
  }),
  'map-geo':()=>pickFile('.geojson,.json',async f=>{
    if(f.size>48*1024**2)throw new Error('GeoJSON 不能超过 48 MB，请先裁剪到城区范围');
    Object.assign(layerData,RailGeo.import(await f.text()),{baseType:'image',opacity:95});layerUI();
  }),
  'apply-map':async()=>{
    const opts=readFields(modal);remember();Object.assign(project,opts,{image:layerData.image,geo:layerData.geo});
    await assets.prepare(project);layerData=null;modal.close();refresh();fitMap();
  },
  'plan-image':()=>pickFile('.pdf,image/png,image/jpeg,image/webp',async f=>{
    if(!f.name.toLowerCase().endsWith('.pdf')){await planImage(await fileImage(f,2400));return}
    if(f.size>32*1024**2)throw new Error('PDF 不能超过 32 MB');
    pdfFile=f;showDialog('选择规划文件页',fields(help(esc(f.name)),num('page','页码，从 1 开始',1,1,100000),'<div id="pdf-preview"></div>'),btn('pdf-preview','eye','预览该页','','outline')+btn('pdf-apply',null,'插入该页','','primary'));
    await actions['pdf-preview']();
  }),
  'pdf-preview':async()=>{
    const page=Math.floor(readFields(modal).page),r=await api('/api/pdf?page='+page,pdfFile);
    if($('pdf-preview')){$('error').textContent='';$('pdf-preview').innerHTML=`<img class="thumb" alt="PDF 第 ${page} 页" src="${r.image}">${help('第 '+page+' 页，共 '+r.pages+' 页')}`}
  },
  'pdf-apply':async()=>{const page=Math.floor(readFields(modal).page);await planImage((await api('/api/pdf?page='+page,pdfFile)).image)},
  help:()=>showDialog('轨绘使用指南',fields(
    '<h3>从真实城市开始</h3><p>输入城市并回车。有线网的城市会预选导入，在预览中确认线路和开通记录后点“导入线网并编辑”。也可取消勾选，从空白路网开始。地图上的空心参考点可吸附站名和坐标，不会出现在成片中。</p>',
    '<h3>改造已有线网</h3><p>点左侧“线网资料”跳转至指定区段，检查标为“待核实”的日期。可拖动车站、改名、调色，或新增一条架空线路。修改后按日期排序再预览。开通资料据维基百科贡献者及各地公开资料整理，详见各城市来源。</p>',
    '<h3>扩大画面或查看卫星图</h3><p>点地图下方“调整取景”，拖动地图或增大横向范围，按需勾选“精细路网”。改范围或移动中心后会勾选“成片沿用取景”。应用后全网镜头显示所选范围，线路跟拍留在框内。旧工程可直接勾选，取消后恢复自动适配。卫星影像仅供编辑参考，预览和视频都使用路网图。</p>',
    '<h3>从空白地图开始</h3><p>点击左上工程名新建，或在示例中新增线路。左下“底图”可换成自己的城市图。左侧排列顺序就是播放顺序，日期可填 2028-05-01 或 2035+。</p>',
    '<h3>在地图上画线</h3><p>按 S 后依次点击设站，输入站名后按回车。点击别的线路上的车站建立换乘，点首站可闭环。按 B 加折点，在已有线段上点击可插站或插折点。按 V 拖动标记，滚轮缩放，拖动空白处平移。按 D 设置车辆段，按 T 加注记。</p>',
    '<h3>重现历史变更</h3><p>选中原开通段或车站，点左侧“添加历史事件”，填写生效日期与对象。迁站可以直接点选新位置，改道可在两端之间重画车站与折点。拆分把区间独立成新线，合并沿用接收线路的编号和颜色。暂时关闭请选择停运，之后可以添加恢复运营。拆除会移除选定对象。</p>',
    '<p>点紫色事件对照变更前后。修改日期会重排时间轴，同一天按列表顺序生效。若删除了后续事件依赖的线路，请按“需修正”提示重选目标。工程菜单中的“历史事件示例”演示全部八类操作。</p>',
    '<h3>读图与绘制曲线</h3><p>比例尺随镜头缩放。左下“自动平滑”让线路穿过每座车站，可随时关闭。设站时鼠标旁显示沿线距上一站的公里数，包含折点和曲线，按地图比例估算。</p>',
    '<h3>安排线路和规划</h3><p>分期建设请用“新建延伸段”，编号相同会累计里程。规划文件可以填文字或插入 PDF 单页。点右上角“影片设置”指定片头区间。线路至少需要两座位置不同的车站。</p>',
    '<h3>放慢或加快影片</h3><p>点时间轴旁的“成片”调整整部影片的倍速，0.5× 会把片长加倍。原始秒数和配乐速度保持不变。导出时也可调整，开始合成后会记入工程。右下角的“预览”只影响本次试看。</p>',
    '<h3>预览并导出</h3><p>空格播放或暂停，点击时间轴跳转，方向键逐步查看，Esc 返回编辑。本机自动保存一份草稿，Ctrl+S 可另存独立工程，配乐需另选。Ctrl+Z 撤销，Ctrl+Y 重做。</p>'
  ),btn('tutorial','guide','进入新手教程','','outline')+btn('close',null,'知道了','','primary'))
});
