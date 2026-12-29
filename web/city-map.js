'use strict';
// The screen and the film use this same fixed map, including on offline project reloads.
const CityMap=(()=>{
  const px=3.2,world=1600,earth=40075016.68557849;
  const colors={industrial:'#eff6fc',built:'#f8f9fa',campus:'#c0e0fd',care:'#f9c3cd',
    wood:'#89efb1',park:'#60f79e',water:'#73afe3'};
  const roads={river:[3.1,'#73afe3'],canal:[1.5,'#73afe3'],stream:[.85,'#85bce8'],
    lane:[.52,'#f4f5f5'],road:[.95,'#eff0f1'],main:[1.55,'#e9ebed'],bridge:[1.75,'#fff']};
  function style(layer,kind,p){
    const v=p.class;
    if(kind===3){
      if(layer==='water')return 'water';
      if(layer==='park')return 'park';
      if(layer==='landcover'){
        if(v==='wood')return 'wood';
        if(['grass','wetland','scrub'].includes(v))return 'park';
      }
      if(layer==='landuse'){
        if(['university','school','college','kindergarten','stadium','library'].includes(v))return 'campus';
        if(['hospital','clinic','retail','commercial'].includes(v))return 'care';
        if(['park','pitch','track','cemetery','garden','theme_park','recreation_ground'].includes(v))return 'park';
        if(['industrial','railway','aerodrome'].includes(v))return 'industrial';
        if(['residential','garages'].includes(v))return 'built';
      }
    }else if(kind===2){
      if(layer==='waterway')return v==='river'?'river':v==='canal'?'canal':'stream';
      if(layer==='transportation'){
        if(p.brunnel==='tunnel')return;
        if(['motorway','trunk','primary'].includes(v))return p.brunnel==='bridge'?'bridge':'main';
        if(['secondary','tertiary'].includes(v))return p.brunnel==='bridge'?'bridge':'road';
        if(['minor','service','living_street','unclassified'].includes(v))return 'lane';
      }
    }
  }
  function layout(city,km,detail){
    if(!Number.isFinite(city.lng)||!Number.isFinite(city.lat)||Math.abs(city.lat)>84)throw new Error('该位置超出地图覆盖范围。');
    const circumference=earth*Math.cos(city.lat*Math.PI/180);
    const meters=km*1000/world,dx=circumference/(360*meters);
    const geo={lng:city.lng,lat:city.lat,dx,dy:dx,projection:'mercator',city:city.name,span:km,detail,refs:[]};
    // Keep the detail setting one zoom level above the standard view. A fixed
    // request cap used to silently reduce both choices to the same zoom level.
    let z=clamp(Math.floor(Math.log2(6.5*circumference/(km*1000))),7,13)+(detail?1:0);
    let rect;
    do{
      const n=2**z,units=360*dx/n;
      const centerX=(city.lng+180)/360*n;
      const centerY=(1-Math.asinh(Math.tan(city.lat*Math.PI/180))/Math.PI)/2*n;
      const left=centerX-800/units,top=centerY-450/units,tiles=[];
      for(let y=Math.floor(top);y<top+900/units;y++){
        for(let x=Math.floor(left);x<left+1600/units;x++){
          if(y>=0&&y<n)tiles.push({z,x:(x+n)%n,y,ox:(x-left)*units,oy:(y-top)*units,units});
        }
      }
      rect={tiles,geo,meters};z--;
    }while(rect.tiles.length>140&&z>=7);
    return rect;
  }
  function renderTile(canvas,info,bytes,refs){
    const {ox,oy,units}=info;
    if(!bytes.byteLength)return;
    const layers=window.decodeRailTile(bytes).layers;
    const c=canvas.getContext('2d');
    c.save();
    // Clip to whole pixels, keeping the tile buffer for seamless line joins.
    c.beginPath();
    const l=Math.round(ox*px),t=Math.round(oy*px);
    c.rect(l,t,Math.round((ox+units)*px)-l,Math.round((oy+units)*px)-t);c.clip();
    const buckets={};
    for(const id of ['landuse','park','landcover','water','waterway','transportation','poi','place','water_name']){
      const layer=layers[id];if(!layer)continue;
      const k=units/layer.extent;
      for(let i=0;i<layer.length;i++){
        const feature=layer.feature(i),p=feature.properties;
        if(id==='place'||id==='poi'||id==='water_name'){
          const name=p['name:zh-Hans']||p['name:zh']||p.name;
          if(!name||String(name).length>55)continue;
          const stop=id==='poi';
          if(stop&&(p.class!=='railway'||!['station','subway','tram_stop','halt','light_rail'].includes(p.subclass)))continue;
          if(id==='place'&&!['city','town','suburb','quarter'].includes(p.class))continue;
          const path=feature.loadGeometry()[0];if(!path?.length)continue;
          const a=path[Math.floor(path.length/2)],x=ox+a.x*k,y=oy+a.y*k;
          if(x<0||y<0||x>1600||y>900||a.x<0||a.x>=layer.extent||a.y<0||a.y>=layer.extent)continue;
          refs.push({x:+x.toFixed(3),y:+y.toFixed(3),name:String(name),en:String(p['name:en']||'').slice(0,110),
            kind:stop?'stop':id==='water_name'?'water':p.class==='city'?'district':'area'});
          continue;
        }
        const bucket=style(id,feature.type,p);
        if(!bucket)continue;
        (buckets[bucket]??=[]).push({k,paths:feature.loadGeometry()});
      }
    }
    c.scale(px,px);c.translate(ox,oy);c.lineCap='round';c.lineJoin='round';
    function trace(item){
      for(const path of item.paths){
        if(!path.length)continue;
        c.moveTo(path[0].x*item.k,path[0].y*item.k);
        for(let i=1;i<path.length;i++)c.lineTo(path[i].x*item.k,path[i].y*item.k);
      }
    }
    for(const [kind,fill] of Object.entries(colors)){
      c.fillStyle=fill;
      for(const feat of buckets[kind]||[]){c.beginPath();trace(feat);c.fill('evenodd')}
    }
    for(const [kind,[w,col]] of Object.entries(roads)){
      if(!buckets[kind])continue;
      c.beginPath();c.lineWidth=w;c.strokeStyle=col;
      for(const feat of buckets[kind])trace(feat);
      c.stroke();
    }
    c.restore();
  }
  async function build(city,km,detail,signal,progress){
    const {geo,meters,tiles}=layout(city,km,detail);
    const canvas=document.createElement('canvas');
    canvas.width=world*px;canvas.height=900*px;
    const c=canvas.getContext('2d',{alpha:false});
    c.fillStyle='white';c.fillRect(0,0,canvas.width,canvas.height);
    const byTile=tiles.map(()=>[]);
    let index=0,count=0,received=0;
    progress(canvas,0,tiles.length);
    async function worker(){
      while(index<tiles.length){
        signal.throwIfAborted();
        const slot=index++,tile=tiles[slot],{z,x,y}=tile;
        const resp=await fetch('/api/tile',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({z,x,y}),signal});
        if(!resp.ok)throw new Error((await resp.json()).error||'地图加载失败，请重试。');
        const data=new Uint8Array(await resp.arrayBuffer());
        signal.throwIfAborted();
        renderTile(canvas,tile,data,byTile[slot]);received+=data.length;
        progress(canvas,++count,tiles.length);
      }
    }
    await Promise.all(Array.from({length:5},worker));
    if(!received)throw new Error('该范围内没有可用地物，请移动中心或切换范围。');
    // A station can appear on both platforms. Use one point when labels and positions coincide.
    const unique=new Map();
    for(const ref of byTile.flat()){
      const key=[ref.kind,ref.name,Math.round(ref.x/4),Math.round(ref.y/4)].join('|');
      if(!unique.has(key))unique.set(key,ref);
    }
    geo.refs=[...unique.values()].sort((a,b)=>Number(b.kind==='stop')-Number(a.kind==='stop')).slice(0,5000);
    const image=canvas.toDataURL('image/png');
    if(!image.startsWith('data:image/png'))throw new Error('底图生成失败，请关闭其他大文件后重试。');
    return {image,baseType:'image',geo,meters,opacity:96};
  }
  function refs(p){
    return p.baseType==='image'&&p.geo?.projection==='mercator'?p.geo.refs:[];
  }
  function drawRefs(c,p,cam,w,h,preview=false){
    if(p.hideRefs&&!preview)return;
    const pts=refs(p);
    const projectPoint=projection(cam,w,h);
    const used=[],placed=[];
    if(!preview)for(const e of p.events){
      if(e.points)for(const v of stations(e)){
        const {x,y}=projectPoint(v);placed.push({x,y});used.push([x-34,y-22,x+34,y+22]);
      }
    }
    const showStops=!preview&&cam.z>=.55;
    for(const n of pts){
      const stop=n.kind==='stop';
      if(stop&&!showStops||n.kind==='area'&&(preview||cam.z<.96))continue;
      const {x,y}=projectPoint(n);
      if(x<0||x>w||y<0||y>h)continue;
      const col=stop?'#617683':n.kind==='water'?'#2b769e':'#687a81';
      if(stop&&placed.some(v=>Math.abs(x-v.x)<6&&Math.abs(y-v.y)<6))continue;
      if(stop)circle(c,x,y,2.9,'#fff',col,1.2);
      if(stop&&cam.z<1.3)continue;
      const size=preview?16:stop?11:12;
      const span=Math.min(n.name.length*size/2,69),cy=stop?y+12:y;
      if(used.some(([a,b,d,e])=>x+span>a&&x-span<d&&cy+9>b&&cy-9<e))continue;
      textAt(c,n.name,x,cy,size,500,col,'center',3,138);
      used.push([x-span-3,cy-9,x+span+3,cy+9]);
    }
  }
  function snap(p,v,z){
    if(p.hideRefs||z<.55)return null;
    let best=null,d=9/z;
    for(const n of refs(p))if(n.kind==='stop'&&dist(n,v)<d){d=dist(v,n);best=n}
    return best;
  }
  return {layout,build,drawRefs,snap};
})();
