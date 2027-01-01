'use strict';
let project,book,eventId='',pointId='',cam={x:800,y:450,z:1},mode='select',watch=false,now=0,playing=false;
let undoStack=[],redoStack=[],db,rendering=false,music=null,musicURL='',song=new Audio();
const mapCanvas=$('map'),film=$('film'),timeline=$('track');
const activeEvent=()=>project.events.find(e=>e.id===eventId);
const activePoint=()=>activeEvent()?.points?.find(n=>n.id===pointId);
function openStore(){
  return new Promise((resolve,reject)=>{
    const r=indexedDB.open('guihui.local',1);
    r.onupgradeneeded=()=>r.result.createObjectStore('working');
    r.onsuccess=()=>{db=r.result;const read=db.transaction('working').objectStore('working').get('current');
      read.onsuccess=()=>resolve(read.result);read.onerror=()=>reject(read.error)};
    r.onerror=()=>reject(r.error);
  });
}
let saveTimer,dirty=false;
function storeProject(){
  clearTimeout(saveTimer);dirty=false;
  if(inTutorial()){$('saveState').textContent='练习工程';return}
  if(!db){$('saveState').textContent='请手动另存';return}
  $('saveState').textContent='正在保存';
  const tx=db.transaction('working','readwrite');
  tx.objectStore('working').put(project,'current');
  tx.oncomplete=()=>{if(!inTutorial())$('saveState').textContent='已存至本机'};
  tx.onabort=()=>{$('saveState').textContent='保存失败';note('本机存储空间不足，请立即另存工程')};
}
// Keep immutable data URLs shared so a PDF or city bitmap is not copied for every edit.
function snapshot(){
  const events=project.events.map(e=>e.type==='plan'?{...e}:{...e,points:e.points.map(pt=>({...pt}))});
  return {project:{...project,events},eventId,pointId};
}
function remember(old=snapshot()){
  undoStack.push(old);if(undoStack.length>50)undoStack.shift();redoStack=[];
}
async function travel(stack,reverse){
  if(!stack.length)return;
  const previousGeo=project.geo;
  pause();reverse.push(snapshot());
  ({project,eventId,pointId}=stack.pop());await assets.prepare(project);
  mode='select';hover=null;HistoryUI.reset();refresh();
  if(!watch&&previousGeo!==project.geo)fitMap();
}
function refresh({props=true,save=true}={}){
  const baseTime=now*(book?.filmSpeed??1);
  book=compile(project);now=clamp(baseTime/book.filmSpeed,0,book.total);
  $('undo').disabled=!undoStack.length;$('redo').disabled=!redoStack.length;
  $('projectName').textContent=project.title;
  paintEvents();paintTrack();paintPalette();
  if(props)paintProps();
  if(watch)drawMovie();else drawEditor();
  if(save){dirty=true;clearTimeout(saveTimer);saveTimer=setTimeout(storeProject,200)}
}
function switchMode(toWatch){
  if(!toWatch)pause();
  watch=toWatch;document.body.classList.toggle('watch',watch);
  document.querySelectorAll('#modes button').forEach(b=>b.classList.toggle('on',(b.dataset.act==='preview')===watch));
  hideSides();
  if(watch)drawMovie();
  else{if(document.fullscreenElement)document.exitFullscreen();sizeMap();drawEditor()}
}
function drawMovie(){frame(film.getContext('2d'),book,now)}
function paintTrack(){
  const total=book.total||1;
  const markers=Math.max(2,Math.floor(timeline.clientWidth/100));
  timeline.classList.toggle('compact',timeline.clientWidth<book.scenes.length*51);
  const tick=[1,2,5,10,15,20,30,60,90,120,300,600,1200,3000].find(t=>total/t<=markers)||Math.ceil(total/markers);
  $('ruler').style.setProperty('--tick',(tick/total*10)+'%');
  let html='';
  for(let s=0;s<total;s+=tick)if(s===0||s/total<.95)html+=`<span style="left:${s/total*100}%">${durationText(s)}</span>`;
  $('ruler').innerHTML=html;
  $('clips').innerHTML=book.scenes.map(s=>{
    const v=s.event,short=s.type==='change'?Chronicle.types[v.kind].replace(/^车站|^线路/,'').replace('恢复运营','复运'):s.type==='plan'?'规划文件':s.type==='intro'?'片头':s.type==='outro'?'全网':s.name;
    const col=s.type==='line'?v.color:({intro:'#14665b',change:'#6947aa',title:'#465d6b',plan:'#887046',outro:'#476570'}[s.type]);
    return `<div class="clip ${s.type==='change'?'historyClip':''}" title="${esc(s.name)}  ${Number(s.seconds.toFixed(2))} 秒" style="--col:${col};width:${s.seconds/total*100}%;min-width:0"><span class="ellipsis">${esc(short)}</span>${v?'<small>'+esc(v.date.slice(0,4))+'</small>':''}</div>`;
  }).join('');
  $('filmRate').textContent='成片 '+book.filmSpeed+'×';
  $('total').textContent=durationText(book.total);timeline.setAttribute('aria-valuemax',book.total);
  timeUI();
}
function timeUI(){
  $('now').textContent=durationText(now);
  $('needle').style.left=(now/(book.total||1)*100)+'%';
  timeline.setAttribute('aria-valuenow',now.toFixed(2));
  const s=timeState(book,now)?.scene;
  $('caption').textContent=watch?s?.name||'':'';
  const i=book.scenes.indexOf(s);
  for(const [k,el] of [...$('clips').children].entries())el.classList.toggle('on',watch&&k===i);
}
function seek(t){
  pause();now=clamp(t,0,book.total);switchMode(true);timeUI();
}
let anim,last,playUntil=Infinity;
function tickTime(t){
  if(!playing)return;
  now=Math.min(playUntil,book.total,now+Math.max(0,t-last)*Number($('speed').value)/1000);last=t;
  drawMovie();timeUI();
  if(now>=playUntil||now>=book.total){pause();playUntil=Infinity}else anim=requestAnimationFrame(tickTime);
}
function pause(){
  cancelAnimationFrame(anim);playing=false;playUntil=Infinity;song.pause();
  document.body.classList.remove('playing');$('play').innerHTML=icon('play');
}
function play(until=Infinity){
  if(playing){pause();return}
  if(!book.valid.length){note('请先在同一线路设置至少两座不同位置的车站');return}
  if(now>=book.total-.001)now=0;
  playUntil=Number.isFinite(until)?until:Infinity;
  switchMode(true);playing=true;last=performance.now();
  document.body.classList.add('playing');$('play').innerHTML=icon('pause');
  if(music&&(!song.duration||now<song.duration)){
    song.currentTime=now;song.playbackRate=Number($('speed').value);
    song.play().catch(()=>note('浏览器无法试听这段音频，请在导出时确认格式'));
  }
  anim=requestAnimationFrame(tickTime);
}
function setMusic(file){
  if(musicURL)URL.revokeObjectURL(musicURL);
  song.pause();music=file;musicURL=file?URL.createObjectURL(file):'';song=new Audio();
  if(file)song.src=musicURL;
}
function seekPointer(e){
  const r=timeline.getBoundingClientRect();
  seek((e.clientX-r.left)/r.width*book.total);
}
timeline.onpointerdown=e=>{timeline.setPointerCapture(e.pointerId);seekPointer(e)};
timeline.onpointermove=e=>{if(timeline.hasPointerCapture(e.pointerId))seekPointer(e)};
for(const rate of [...filmSpeeds,4])$('speed').add(new Option(rate+'×',rate,rate===1,rate===1));
$('speed').onchange=()=>song.playbackRate=Number($('speed').value);
film.onclick=play;
function hideSides(){document.querySelectorAll('.side').forEach(el=>el.classList.remove('show'))}
function showPanel(id){
  const b=$(id),open=b.classList.contains('show');hideSides();
  if(!open)b.classList.add('show');
}
Object.assign(actions,{
  undo:()=>travel(undoStack,redoStack),redo:()=>travel(redoStack,undoStack),
  edit:()=>{switchMode(false);timeUI()},preview:()=>seek(now),play,
  start:()=>seek(0),next:()=>seek(book.scenes.find(s=>s.start>now+.02)?.start??book.total),
  'scene-edit':()=>{const s=timeState(book,now)?.scene;switchMode(false);if(s?.event)selectEvent(s.event.id);else actions.settings()},
  'show-list':()=>showPanel('story'),'show-props':()=>showPanel('inspector'),
  full:async()=>{if(document.fullscreenElement)await document.exitFullscreen();else{switchMode(true);await document.body.requestFullscreen()}},
  close:()=>{if(!rendering)modal.close()}
});
modal.oncancel=e=>{if(rendering)e.preventDefault()};
document.addEventListener('keydown',e=>{
  if(!book||atStart()||modal.open||e.isComposing||inTutorial())return;
  const key=e.key.toLowerCase(),control=e.ctrlKey||e.metaKey;
  if(control&&key==='s'){e.preventDefault();document.activeElement?.blur();actions.save();return}
  if(e.target.matches('input,select,textarea,[contenteditable]')){
    if(key==='enter'&&e.target.tagName==='INPUT'&&!e.target.form)e.target.blur();
    if(key==='escape')e.target.blur();
    return;
  }
  if(control&&['z','y'].includes(key)){e.preventDefault();actions[key==='y'||e.shiftKey?'redo':'undo']();return}
  if(e.code==='Space'&&!e.repeat){e.preventDefault();play();return}
  if(key==='escape'){if(document.fullscreenElement)return;hideSides();if(watch)actions.edit();else selectEvent(eventId);return}
  if(key==='arrowleft'||key==='arrowright'){e.preventDefault();seek(now+(key==='arrowleft'?-1:1)*(e.shiftKey?5:.2));return}
  if(watch||control)return;
  const m={v:'select',s:'station',b:'bend',d:'depot',t:'label'}[key];
  if(m)setTool(m);
  if(key==='delete'&&activePoint())actions['drop-point']();
});
window.addEventListener('beforeunload',e=>{
  if(rendering){e.preventDefault();e.returnValue=true}
  if(project&&dirty)storeProject();
});
async function loadProject(p,isNew=false){
  await assets.prepare(p);
  $('speed').value='1';
  if(project){remember();setMusic(null)}
  else if(startDraft&&startDraft!==p&&!inTutorial()){
    undoStack.push({project:startDraft,eventId:startDraft.events[0]?.id||'',pointId:''});
  }
  if(!inTutorial())startDraft=null;
  document.body.classList.remove('starting');
  HistoryUI.reset();
  project=p;eventId=project.events[0]?.id||'';pointId='';mode=isNew?'station':'select';now=0;
  switchMode(false);refresh({save:false});fitMap();storeProject();
}
async function boot(){
  try{startDraft=await openStore()}catch{note('本机存储不可用，请用 Ctrl+S 另存工程')}
  showStart();
  new ResizeObserver(()=>{if(!book||atStart())return;if(!watch)sizeMap();paintTrack()}).observe($('work'));
}
