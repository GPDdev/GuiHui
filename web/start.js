'use strict';
let startDraft=null;
const atStart=()=>document.body.classList.contains('starting');
const inTutorial=()=>document.body.classList.contains('touring');
function showStart(){
  if(rendering)return;
  pause();if(dirty)storeProject();
  if(modal.open)modal.close();
  if(document.fullscreenElement)document.exitFullscreen();
  document.body.classList.add('starting');
  $('startCity').value='';
  const draft=project||startDraft;
  $('resumeProject').hidden=!draft;
  $('resumeTitle').textContent=draft?.title||'';
  $('welcome').inert=false;
}
$('welcome').inert=true;
$('startSearch').onsubmit=e=>{
  e.preventDefault();
  const q=$('startCity').value.trim();
  if(!q){$('startCity').focus();return}
  actions['start-city'](q);
};
$('quickPicks').onclick=e=>{
  const button=e.target.closest('button');
  if(button&&!button.dataset.act){$('startCity').value=button.textContent;actions['start-city'](button.textContent)}
};
Object.assign(actions,{
  home:showStart,
  'network-cities':async()=>{
    try{
      const {cities}=await api('/api/metro',{list:true});
      if(!atStart()||modal.open)return;
      const cells=cities.sort((a,b)=>a.name.localeCompare(b.name,'zh-CN')).map(c=>
        `<button data-act="choose-network" data-name="${esc(c.name)}"><b>${esc(c.name)}</b><small>${c.lines} 条线</small></button>`);
      showDialog('已收录线网的 '+cities.length+' 座城市',fields(
        help('按拼音排列。选择城市即可查看线路和开通记录。其他城市可在起始页搜索，加载地图后自行建线。'),
        '<div id="catalogGrid">'+cells.join('')+'</div>'));
    }catch(err){note(err.message)}
  },
  'choose-network':b=>{
    $('startCity').value=b.dataset.name;
    actions['start-city'](b.dataset.name);
  },
  resume:async()=>{
    if(!project){
      if(startDraft)await loadProject(startDraft);
      return;
    }
    document.body.classList.remove('starting');
    switchMode(false);refresh({save:false});sizeMap();paintTrack();
  },
  'start-demo':()=>project||startDraft?actions.example():actions.demo()
});
