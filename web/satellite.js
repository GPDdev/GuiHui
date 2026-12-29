'use strict';
// Render only into the editor canvas. No satellite state, URLs or imagery enter a project.
const Satellite=(()=>{
  const layer='https://titiler.terrascope.be/wms?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0'
    +'&LAYERS=esa-worldcover-s2rgbnir-10m-2021-v2_tcc&STYLES=&CRS=EPSG:3857'
    +'&WIDTH=512&HEIGHT=512&FORMAT=image/jpeg&TIME=2021-01-01&BBOX=';
  const limit=20037508.342789244;
  const toggle=$('satelliteToggle'),status=document.createElement('div'),credit=document.createElement('div');
  status.id='satelliteStatus';status.setAttribute('role','status');
  credit.id='satelliteCredit';
  credit.innerHTML='<a target="_blank" rel="noopener" href="https://esa-worldcover.org/en/data-access">© ESA WorldCover project 2021</a> / '
    +'Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium '
    +'<a target="_blank" rel="noopener" href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>';
  $('work').append(status);$('osmCredit').prepend(credit);
  const memory=new Map(),pending=new Map(),failed=new Set();
  let city=null,visible=[],timer,repaint,started=false;

  function url({x,y,z}){
    const step=limit*2/2**z;
    return layer+[-limit+x*step,limit-(y+1)*step,-limit+(x+1)*step,limit-y*step]
      .map(v=>v.toFixed(3)).join(',');
  }

  // The saved road map uses the same EPSG:3857 grid. Intersect the viewport with
  // the project's fixed frame before choosing tiles, even when zoomed far out.
  function viewport(g,cam,w,h){
    const left=w/2-cam.x*cam.z,top=h/2-cam.y*cam.z;
    const l=Math.max(0,left),r=Math.min(w,left+1600*cam.z);
    const t=Math.max(0,top),b=Math.min(h,top+900*cam.z);
    const span=360*g.dx*cam.z;
    if(l>=r||t>=b||!Number.isFinite(span)||!(span>0)||g.dx!==g.dy)return [];
    const cx=(g.lng+180)/360,cy=(1-Math.asinh(Math.tan(g.lat*Math.PI/180))/Math.PI)/2;
    // Limit high-DPI or ultrawide windows to a modest set of 512px requests.
    for(let z=clamp(Math.round(Math.log2(span/410)),7,13);z>=5;z--){
      const n=2**z,size=span/n;
      const ox=left+800*cam.z-cx*span,oy=top+450*cam.z-cy*span;
      const minX=Math.floor((l-ox)/size),maxX=Math.ceil((r-ox)/size);
      const minY=Math.max(0,Math.floor((t-oy)/size)),maxY=Math.min(n,Math.ceil((b-oy)/size));
      if((maxX-minX)*(maxY-minY)>24||maxX-minX>n)continue;
      const tiles=[];
      for(let j=minY;j<maxY;j++)for(let i=minX;i<maxX;i++){
        const x=(i%n+n)%n,dx=ox+i*size,dy=oy+j*size;
        tiles.push({key:z+'/'+x+'/'+j,x,y:j,z,dx,dy,size,
          distance:Math.hypot(dx+size/2-w/2,dy+size/2-h/2)});
      }
      return tiles.sort((a,b)=>a.distance-b.distance);
    }
    return [];
  }

  function cancel(){
    clearTimeout(timer);cancelAnimationFrame(repaint);started=false;
    for(const controller of pending.values())controller.abort();
    pending.clear();visible=[];failed.clear();
  }
  function clear(){
    cancel();city=null;
    for(const bitmap of memory.values())bitmap.close();
    memory.clear();
  }
  function available(){return city!==null&&!watch&&!atStart()&&!rendering}
  function update(p){
    const real=isCity(p);
    if(city!==null&&(!real||city!==p.geo.city))clear();
    const on=city!==null;
    toggle.hidden=!real;
    toggle.textContent=on?'路网图':'卫星图';
    toggle.title=on?'切回路网图':'显示 2021 年卫星影像，仅用于编辑';
    toggle.setAttribute('aria-pressed',String(on));
    status.hidden=credit.hidden=!on;
    $('work').classList.toggle('satellite-view',on);
  }

  async function load(tile){
    const control=new AbortController(),key=tile.key;
    pending.set(key,control);
    const timeout=setTimeout(()=>control.abort(),12000);
    try{
      const res=await fetch(url(tile),{signal:control.signal,credentials:'omit',referrerPolicy:'no-referrer'});
      if(!res.ok||!res.headers.get('content-type')?.startsWith('image/'))throw new Error('影像不可用');
      const bitmap=await createImageBitmap(await res.blob());
      if(pending.get(key)!==control){bitmap.close();return}
      memory.set(key,bitmap);
      if(memory.size>40){
        const old=[...memory.keys()].find(k=>!visible.includes(k));
        if(old){memory.get(old).close();memory.delete(old)}
      }
    }catch{
      if(pending.get(key)===control)failed.add(key);
    }finally{
      clearTimeout(timeout);
      if(pending.get(key)===control){
        pending.delete(key);
        if(available()){
          cancelAnimationFrame(repaint);
          repaint=requestAnimationFrame(()=>{if(available())drawEditor()});
        }
      }
    }
  }
  function schedule(tiles){
    const keys=tiles.map(tile=>tile.key);
    if(keys.length!==visible.length||keys.some(k=>!visible.includes(k))){
      clearTimeout(timer);started=false;visible=keys;
      for(const [k,c] of pending)if(!keys.includes(k)){pending.delete(k);c.abort()}
      for(const k of failed)if(!keys.includes(k))failed.delete(k);
      if(keys.length)timer=setTimeout(()=>{started=true;if(available())drawEditor()},140);
    }
    if(!started)return;
    for(const tile of tiles){
      if(pending.size>=3)break;
      const k=tile.key;
      if(!pending.has(k)&&!memory.has(k)&&!failed.has(k))load(tile);
    }
  }
  function draw(c,p,cam,w,h){
    if(city===null)return;
    if(!isCity(p)||city!==p.geo.city){update(p);return}
    if(!available()||c.canvas!==mapCanvas)return;
    if(p.geo.lat>83||p.geo.lat< -60){
      cancel();status.textContent='影像未覆盖该纬度，已显示路网图';return;
    }
    const tiles=viewport(p.geo,cam,w,h);
    schedule(tiles);
    let count=0;
    c.save();
    c.beginPath();c.rect(w/2-cam.x*cam.z,h/2-cam.y*cam.z,1600*cam.z,900*cam.z);c.clip();
    // Round adjacent edges to the same device pixel to prevent hairline seams.
    const ratio=c.getTransform().a;
    const snap=x=>Math.round(x*ratio)/ratio;
    for(const tile of tiles){
      const {key,dx,dy,size}=tile;
      const x=snap(dx),y=snap(dy),dw=snap(dx+size)-x,dh=snap(dy+size)-y;
      const bitmap=memory.get(key);
      if(bitmap){c.drawImage(bitmap,x,y,dw,dh);count++;continue}
      if(failed.has(key))continue;
      // While zooming in, reuse an already visible coarser tile until the new one arrives.
      for(let i=1;i<=3;i++){
        const k=2**i;
        const parent=memory.get([tile.z-i,Math.floor(tile.x/k),Math.floor(tile.y/k)].join('/'));
        if(!parent)continue;
        const sw=parent.width/k,sh=parent.height/k;
        c.drawImage(parent,(tile.x%k)*sw,(tile.y%k)*sh,sw,sh,x,y,dw,dh);break;
      }
    }
    c.restore();
    let msg='卫星图 2021　仅供编辑，视频使用路网图';
    if(!tiles.length)msg='请移回地图范围查看卫星图';
    else if(count+failed.size<tiles.length)msg='正在加载卫星图　'+count+' / '+tiles.length;
    else if(failed.size)msg=(count?'部分影像缺失，已用路网图补齐':'影像加载失败，已显示路网图')+'。点击重试';
    if(status.textContent!==msg){
      const retry=failed.size>0&&count+failed.size===tiles.length;
      status.classList.toggle('retry',retry);
      status.setAttribute('role',retry?'button':'status');
      status.tabIndex=retry?0:-1;status.textContent=msg;
    }
  }
  actions.satellite=()=>{
    if(!isCity(project)||watch)return;
    if(city!==null)clear();
    else city=project.geo.city;
    update(project);drawEditor();
  };
  status.onclick=()=>{if(failed.size&&available()){failed.clear();drawEditor()}};
  status.onkeydown=e=>{
    if(failed.size&&(e.key==='Enter'||e.code==='Space')){e.preventDefault();e.stopPropagation();status.click()}
  };
  modal.addEventListener('close',()=>{if(available())drawEditor()});
  // A pending response is never allowed to redraw a hidden or playing editor.
  new MutationObserver(()=>{
    if(atStart()&&city!==null){clear();update(project)}
    if(watch||atStart())cancel();
  }).observe(document.body,{attributes:true,attributeFilter:['class']});
  status.hidden=credit.hidden=true;
  return {draw,update};
})();
