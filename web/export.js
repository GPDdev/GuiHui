'use strict';
let jobId='',stopExport=false;
async function api(path,data=null,method='POST'){
  if(location.protocol==='file:')throw new Error('请通过轨绘桌面程序打开编辑器。');
  const init={method};
  if(data instanceof Blob)init.body=data;
  else if(data){init.headers={'Content-Type':'application/json'};init.body=JSON.stringify(data)}
  let res;
  try{res=await fetch(path,init)}catch{throw new Error('本地服务连接中断，请重新打开轨绘。')}
  if(!(res.headers.get('content-type')||'').includes('application/json'))throw new Error('请通过轨绘桌面程序打开编辑器。');
  const info=await res.json();if(!res.ok||!info.ok)throw new Error(info.error||'服务请求失败');
  return info;
}
function exportMenu(){
  showDialog('导出视频',fields(
    field('name','文件名',project.title,{limit:80}),
    two(field('size','分辨率','1920',{choices:[['1280','720p  HD'],['1920','1080p  全高清'],['2560','1440p  QHD'],['3840','2160p  4K']]}),
    field('fps','帧率','30',{choices:['24','25','30','50','60']})),
    filmTiming(),
    '<div class="row between"><h3>配乐</h3>'+btn('audio','music','选择本地音频','','outline')+'</div>',
    '<div id="audioStatus"></div>',
    help('MP4 / H.264　'+book.count+' 座车站　'+book.km.toFixed(1)+' km'),
    '<p class="quiet" id="destination">正在检查本地编码器</p>'
  ),btn('close',null,'取消')+btn('render','export','开始合成','','primary'));
  bindFilmTiming();updateAudio();
  const start=modal.querySelector('[data-act=render]');start.disabled=true;
  if(book.issues.length){
    const {event,error}=book.issues[0];
    problem(event.date+' '+ (Chronicle.types[event.kind]||event.name)+'，'+error+' 请先修改或删除标为“需修正”的事件。');
    $('destination').textContent='';return;
  }
  const invalid=book.lines.filter(g=>!book.valid.includes(g));
  if(!book.valid.length||invalid.length){problem((invalid.map(g=>lineName(g.line)).join('、')||'工程')+' 需要至少两座位置不同的车站。请补全或删除未完成的线路。');$('destination').textContent='';return}
  const target=$('destination');
  api('/api/status',null,'GET').then(r=>{
    target.textContent='成片将保存到 '+r.folder;
    if(!r.ffmpeg){
      target.innerHTML='导出需要 FFmpeg。可从 PyPI 下载约 39 MB 的 Windows 编码器，保存到本机用户目录，也可以将 ffmpeg.exe 放到程序旁重启。'+btn('encoder','export','下载并启用 FFmpeg','','outline');
      return;
    }
    start.disabled=false;
  }).catch(err=>{target.textContent=err.message});
}
function updateAudio(){
  $('audioStatus').innerHTML=music?`<div class="row between"><span class="ellipsis">${esc(music.name)}</span>${btn('no-audio','trash','','移除配乐')}</div>${help('超出片长的部分会裁掉，较短的音频会补静音。配乐仅本次打开有效。')}`:help('默认导出无声视频。可添加有权使用的本地音频，最大 256 MB。');
}
function jpeg(canvas){
  return new Promise((ok,fail)=>canvas.toBlob(blob=>blob?ok(blob):fail(new Error('生成画面失败，请尝试降低分辨率')),'image/jpeg',.96));
}
async function render(){
  const opts=readFields(modal),width=Number(opts.size),height=width*9/16,fps=Number(opts.fps);
  if(!opts.name){problem('请填写文件名');return}
  const rate=Number(opts.filmSpeed);
  if(rate!==book.filmSpeed){remember();project.filmSpeed=rate;refresh()}
  const frames=Math.ceil(book.total*fps-1e-7);
  rendering=true;stopExport=false;jobId='';
  showDialog('正在合成视频',fields(
    '<canvas id="renderView" width="832" height="468"></canvas><div class="row between"><b id="progressName">准备编码器</b><span id="percentage">0%</span></div><progress id="progress" max="1" value="0"></progress><p class="quiet" id="eta">请保持当前页面和本地服务开启</p>'
  ),btn('cancel',null,'取消合成','','outline'));
  modal.querySelector('[data-act=close]').hidden=true;
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:true}),thumb=$('renderView').getContext('2d');
  const batch=width>2000?4:10;
  try{
    await document.fonts.ready;
    const start=await api('/api/start',{name:opts.name,width,height,fps,frames});jobId=start.id;
    if(music&&!stopExport){$('progressName').textContent='正在处理配乐';await api('/api/audio/'+jobId,music)}
    const startTime=performance.now();let sent=0;
    while(sent<frames&&!stopExport){
      const parts=[];
      for(let i=0;i<batch&&sent+i<frames&&!stopExport;i++){
        const time=(sent+i)/fps;frame(ctx,book,time);
        if(i===0){
          thumb.drawImage(canvas,0,0,832,468);
          $('progressName').textContent=timeState(book,time).scene.name;
        }
        parts.push(await jpeg(canvas));
      }
      if(stopExport)break;
      await api('/api/frames/'+jobId+'?start='+sent+'&count='+parts.length,new Blob(parts));
      sent+=parts.length;const ratio=sent/frames;
      $('progress').value=ratio;$('percentage').textContent=(ratio*100).toFixed(1)+'%';
      $('eta').textContent=sent+' / '+frames+' 帧　预计还需 '+durationText((performance.now()-startTime)/1000*(1/ratio-1));
    }
    if(stopExport)throw new Error('已取消合成');
    $('progressName').textContent='正在封装 MP4';
    modal.querySelector('[data-act=cancel]').disabled=true;
    const out=await api('/api/finish/'+jobId);jobId='';
    showDialog('视频已导出',fields('<p>'+esc(out.path)+'</p>',help(width+' × '+height+'　'+fps+' fps　'+frames+' 帧　H.264')),
      btn('close',null,'完成')+`<a class="outline" href="${esc(out.url)}" download>另存视频</a>`+btn('folder','open','打开成片目录','','primary'));
  }catch(err){
    if(jobId)await api('/api/cancel/'+jobId).catch(()=>{});
    if(stopExport){modal.close();note('已取消合成')}
    else showDialog('合成未完成',fields(help(esc(err.message))),btn('close',null,'返回编辑')+btn('export',null,'重新设置','','primary'));
  }finally{rendering=false;jobId='';canvas.width=canvas.height=0}
}
Object.assign(actions,{
  encoder:async b=>{
    b.disabled=true;b.textContent='正在下载并校验…';
    try{
      await api('/api/encoder');
      if(!b.isConnected)return;
      $('destination').textContent='FFmpeg 已就绪，视频会保存到程序旁的成片文件夹。';
      $('error').textContent='';
      modal.querySelector('[data-act=render]').disabled=false;
    }finally{b.disabled=false;b.textContent='下载并启用 FFmpeg'}
  },
  export:exportMenu,render,folder:()=>api('/api/open'),
  audio:()=>pickFile('audio/*,.mp3,.flac,.ogg,.m4a,.wav,.aac',f=>{
    if(f.size>256*1024**2)throw new Error('配乐文件超过 256 MB');
    setMusic(f);updateAudio();
  }),
  'no-audio':()=>{setMusic(null);updateAudio()},
  cancel:()=>{stopExport=true;$('progressName').textContent='正在取消';if(jobId)api('/api/cancel/'+jobId).catch(()=>{})}
});
