'use strict';
const $=id=>document.getElementById(id);
const paths={
 search:'M20 20l-4.5-4.5M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0',
 arrow:'M4 12h16m-6-6 6 6-6 6',right:'m9 5 7 7-7 7',
 guide:'M2 9l10-5 10 5-10 5L2 9zm4 2v5c3.5 3 8.5 3 12 0v-5m4-2v8',
 history:'M3.5 9A9 9 0 1 1 3 15M3 4v5h5m4-2v5l3 2',
 down:'m6 9 6 6 6-6',up:'m6 15 6-6 6 6',left:'m15 5-7 7 7 7',close:'M6 6l12 12M18 6 6 18',
 plus:'M5 12h14M12 5v14',minus:'M5 12h14',
 undo:'M9 4 3 10l6 6M3 10h12a6 6 0 0 1 0 12',redo:'m15 4 6 6-6 6m6-6H9a6 6 0 0 0 0 12',
 map:'m3 5 6-2 6 2 6-2v16l-6 2-6-2-6 2V5M9 3v16m6 2V5',
 save:'M4 3h12l5 5v13H3V3zM8 3v6h8V3M7 21v-8h10v8',
 video:'M3 4h18v16H3zM10 9l5 3-5 3z',
 sliders:'M3 6h5m4 0h9M3 12h11m4 0h3M3 18h2m4 0h12M8 4v4m8 2v4m-9 2v4',
 export:'M12 16V3m-5 5 5-5 5 5M4 14v6h16v-6',
 sort:'M3 5h10M3 11h7M3 17h4M17 4v16m-4-4 4 4 4-4',
 doc:'M5 3h9l5 5v13H5zM14 3v6h5M8 13h8m-8 4h6',
 layers:'m2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
 fit:'M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
 list:'M3 5h.1M8 5h13M3 12h.1M8 12h13M3 19h.1M8 19h13',
 start:'M5 5v14M19 5 9 12l10 7Z',play:'M6 4l13 8-13 8Z',pause:'M8 5v14m8-14v14',next:'M19 5v14M5 5l10 7-10 7Z',
 pen:'M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4',full:'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5',
 help:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M9 9a3 3 0 1 1 5 2.2Q12 12 12 14m0 3h.01',
 select:'m4 3 16 10-7 1-4 7Z',station:'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 9v6m-3-3h6',
 bend:'m3 18 7-7m4-4 7-4M3 16v4h4m2-9 4 2 3-4-4-3z',depot:'M3 21V9l9-6 9 6v12H3M7 21V11h10v10m-10-5h10',
 label:'M5 7V4h14v3M12 4v16m-4 0h8',
 trash:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15m-8 4v7m4-7v7',
 open:'M3 19V5h7l3 3h7v3M3 19l3-8h16l-3 8z',
 reverse:'M4 7h16l-4-4M20 17H4l4 4',
 eye:'M2 12q10-16 20 0-10 16-20 0M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
 music:'M9 17V5l12-2v12M9 17a3 3 0 1 1-6 0 3 3 0 0 1 6 0m12-2a3 3 0 1 1-6 0 3 3 0 0 1 6 0'
};
function icon(k){return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="${k==='play'?'currentColor':'none'}" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="${k==='pause'?4:1.8}"><path d="${paths[k]||''}"/></svg>`}
function esc(v){return String(v??'').replace(/[&<>"']/g,a=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[a]))}
function btn(act,i,label='',title='',cls=''){
  return `<button type="button" data-act="${act}" title="${esc(title||label)}" class="${cls} ${!label&&i?"icon-only":""}">${i?icon(i):''}${esc(label)}</button>`;
}
function field(key,name,value,options={}){
  const binding='data-key="'+key+'"';
  const {choices,kind='text',min=0,max=500,step='any',hint='',limit=100}=options;
  const v=esc(value);
  if(kind==='check')return `<label class="check"><input type="checkbox" ${binding} ${value?'checked':''}>${name}</label>`;
  let item;
  if(choices)item=`<select ${binding}>${choices.map(pair=>{
    const [val,txt]=Array.isArray(pair)?pair:[pair,pair];
    return `<option value="${esc(val)}" ${val===value?'selected':''}>${esc(txt)}</option>`;
  }).join('')}</select>`;
  else if(kind==='area')item=`<textarea maxlength="${limit}" placeholder="${esc(hint)}" ${binding}>${v}</textarea>`;
  else item=`<input type="${kind}" value="${v}" maxlength="${limit}" placeholder="${esc(hint)}" ${binding} ${['number','range'].includes(kind)?`min="${min}" max="${max}" step="${step}"`:''}>`;
  return `<label>${name}${item}</label>`;
}
const num=(key,title,v,min=0,max=600)=>field(key,title,v,{kind:'number',min,max});
const two=(a,b)=>'<div class="two">'+a+b+'</div>';
const three=(a,b,c)=>'<div class="three">'+a+b+c+'</div>';
const row=(...parts)=>'<div class="row tight">'+parts.join('')+'</div>';
const fields=(...parts)=>'<div class="fields">'+parts.join('')+'</div>';
const help=s=>'<p class="help">'+s+'</p>';
const actions={};
let toastTimer;
function note(msg){
  clearTimeout(toastTimer);$('toast').textContent=msg;$('toast').classList.add('on');
  toastTimer=setTimeout(()=>$('toast').classList.remove('on'),3300);
}
const modal=$('modal');
function showDialog(title,body,buttons=''){
  pause();
  modal.innerHTML=`<div class="head"><h2>${esc(title)}</h2>${btn('close','close','','关闭')}</div>${body}<div id="error" class="error" role="alert"></div>${buttons?'<div class="last">'+buttons+'</div>':''}`;
  if(!modal.open)modal.showModal();
  modal.scrollTop=0;
}
function problem(msg){if(modal.open&&$('error')){$('error').textContent=msg;$('error').scrollIntoView({block:'nearest'})}else note(msg)}
function readFields(root){
  const values={};
  for(const x of root.querySelectorAll('[data-key]'))values[x.dataset.key]=readValue(x);
  return values;
}
function readValue(x){
  if(x.type==='checkbox')return x.checked;
  if(x.type==='number'||x.type==='range')return clamp(Number(x.value)||0,Number(x.min),Number(x.max));
  return x.value.trim();
}
function pickFile(accept,callback){
  const file=$('file');file.accept=accept;file.value='';
  file.onchange=async()=>{if(file.files[0])try{await callback(file.files[0])}catch(err){problem(err.message)}};
  file.click();
}
document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-act]');if(!b||b.disabled)return;
  e.preventDefault();
  try{await actions[b.dataset.act]?.(b)}catch(err){console.error(err);problem(err.message)}
});
for(const i of document.querySelectorAll('[data-i]')){if(!i.parentNode.textContent.trim()&&i.parentNode.tagName==='BUTTON'&&!i.parentNode.querySelector('span'))i.parentNode.classList.add('icon-only');i.outerHTML=icon(i.dataset.i)}
