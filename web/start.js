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
  if(button){$('startCity').value=button.textContent;actions['start-city'](button.textContent)}
};
Object.assign(actions,{
  home:showStart,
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
