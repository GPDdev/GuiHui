'use strict';
// Tutorial projects have no IndexedDB writes and no shared history with the user's work.
(()=>{
  const spot=document.createElement('div'),card=document.createElement('aside');
  spot.id='guideSpot';spot.setAttribute('aria-hidden','true');
  card.id='coach';card.setAttribute('aria-label','新手教程');
  const query=s=>document.querySelector(s);
  let original,step=0,history=[],target,layoutFrame,external=false;
  const line=()=>project.events[0];
  const tool=(name,title,text)=>({target:'[data-tool="'+name+'"]',title,text,run:()=>setTool(name)});
  const button=(act,title,text,after)=>({target:'[data-act="'+act+'"]',title,text,run:()=>{actions[act]();after?.()}});
  function tap(x,y,title,text,name,en){
    return {title,text,place:{x,y},run(){
      addAt(screenPoint(x,y));
      const n=activePoint();
      if(name)Object.assign(n,{name,en:en||''});
      refresh();
    }};
  }
  const group=(target,title,text,run)=>({target,title,text,form:true,run});
  const steps=[
    tap(485,445,'点下第一座车站','这里是架空的澜江。已选好「设站」工具，请点击发光圆圈。练习不会覆盖你的草稿。'),
    group('#inspector [data-key=name],#inspector [data-key=en]','给车站起名','把站名改成「西津」，英文填 Xijin。也可以自由命名，留空的英文会用示例补上。',()=>{
      const n=activePoint();
      if(n.name==='车站1')n.name='西津';
      if(!n.en)n.en='Xijin';
      refresh();
    }),
    tap(750,406,'连到人民广场','点击第二处圆圈。两个站会自动连成一段轨道。后面的站名先替你填好。','人民广场','People’s Square'),
    tool('bend','让线路在途中转弯','选择「折点」。折点只控制走向，不计入车站数量。'),
    tap(925,406,'在路口设置折点','点击圆圈放下折点。正式绘制时，在线段上点一下也能插入折点。'),
    tool('station','切回设站','选择「设站」继续画线。平时按 S 设站、B 加折点、V 选择或拖动车站。'),
    tap(1030,301,'沿弯道到体育中心','点击亮点设置第三站，看看折点怎样改变线路走向。','体育中心','Sports Center'),
    tool('depot','给列车找个停放点','选择「车辆段」。放置后可在右侧修改名称、接入站，或改成停车场。'),
    tap(442,310,'放置西津车辆段','点击西津站附近的圆圈。出入段线默认连接最近的站，不增加客运站数。','西津车辆段','Xijin Depot'),
    {target:'#events .event',title:'回到线路属性',text:'点击左侧的 1 号线，编辑整条线路。选中车站时，也能点右侧返回箭头回到这里。',run:()=>selectEvent(line().id)},
    group('#inspector [data-key=mode],#inspector [data-key=color],#inspector .palette,#inspector [data-key=date],#inspector [data-key=phase]',
      '确定制式和开通日期','试着换一种线路颜色，或把地铁改成轻轨。日期和建设阶段会显示在视频里。完成后点下一步。',()=>{}),
    button('extend','分期开通同一条线','点击「新建延伸段」。新段会沿用编号和末站，里程累计到同一条线。',()=>{
      activeEvent().date='2018-06-01';activeEvent().seconds=3;refresh();
    }),
    tap(1190,301,'延伸到东平路','点击亮点延伸一站。这段安排在 2018 年开通，左侧有了两个独立的时间节点。','东平路','Dongping Rd.'),
    button('new-line','新建一条换乘线路','点击「新建线路」创建 2 号线。不同线路各有自己的编号、制式、颜色和开通时间。',()=>{
      activeEvent().date='2021-09-28';activeEvent().seconds=4;refresh();
    }),
    tap(750,406,'共用一个换乘站','点击已有的人民广场站。两条线路会共用这个站名和位置，车站总数不会重复计算。'),
    tap(750,654,'完成第二条线路','在南岸设一座车站。现在有两条线路、五座不同的车站和一个换乘点。','南岸','South Bank'),
    button('new-plan','增加一份规划文件','点击「规划文件」。既可以写自己的架空规划，也可以插入 PDF 中的一页或一张图片。',()=>{
      Object.assign(activeEvent(),{name:'澜江市轨道交通二期建设规划',ref:'澜轨规〔2028〕1 号',date:'2028-04-02',seconds:4,
        body:'拟将 2 号线自南岸延伸至科创园，沿线增设三座车站。',note:'新手教程用虚构规划'});refresh();
    }),
    group('#inspector [data-key=name],#inspector [data-key=date],#inspector [data-key=seconds],#inspector [data-key=ref],#inspector [data-key=body]','写下你的规划','试着改改文件标题或正文。左侧从上到下就是影片顺序，编辑时可用日期排序或上下箭头调整。',()=>{}),
    button('settings','设置线路片头','点击「影片设置」。片头会沿选定的线路区间移动，再拉远展示全网。'),
    { ...group('#modal [data-key=introId],#interval,#modal [data-key=introSec],#modal [data-key=titleSec],#modal [data-key=outroSec]','选一段线路跟拍','已选中 1 号线一期。试试更改起点、终点和跟拍秒数，再点保存设置。',()=>actions['apply-settings']()),
      dialog:'settings',accept:'apply-settings',next:'保存设置'},
    {target:'#play',title:'播放你的第一部影片',text:'点击播放，从第一站出发。平时也可以按空格暂停，拖动底部时间轴查看任意时刻。',run:()=>{seek(0);play()}},
    {target:'header [data-act=export]',title:'预览满意后导出',text:'可以先看完整段动画。点击「导出视频」查看分辨率、帧率和配乐选项，这一步还不会生成文件。',preview:true,run:()=>actions.export()},
    {...group('#modal [data-key=size],#modal [data-key=fps],#modal [data-key=filmSpeed]','选择画质和帧率','试试 720p 和 24 fps。成片倍速调到 0.5×，看看预计片长的变化。预览倍速不会写入影片。下一步可选择是否生成 MP4。',()=>{
      exportPrefs=readFields(modal);modal.close();switchMode(false);timeUI();
    }),dialog:'export',next:'完成练习'}
  ];
  let exportPrefs={};
  function screenPoint(x,y){
    return {x:(x-cam.x)*cam.z+mapCanvas.clientWidth/2,y:(y-cam.y)*cam.z+mapCanvas.clientHeight/2};
  }
  function frameMap(){
    const w=mapCanvas.clientWidth,h=mapCanvas.clientHeight;
    cam={x:810,y:465,z:Math.min((w-92)/820,(h-118)/430,1.12)};
    hover=null;drawEditor();
  }
  async function start(){
    if(inTutorial()||rendering)return;
    if(modal.open)modal.close();
    pause();if(project&&dirty)storeProject();
    original={project,book,eventId,pointId,mode,cam,undoStack,redoStack,now,music,home:atStart(),status:$('saveState').textContent};
    setMusic(null);document.body.classList.add('touring');
    project=null;undoStack=[];redoStack=[];history=[];step=0;exportPrefs={};external=false;
    const p=emptyProject('澜江地铁练习');
    p.events=[{...newLine(),date:'2014-10-01',seconds:5}];
    p.introId=p.events[0].id;p.introSec=3;p.titleSec=2;p.outroSec=2;
    p.subtitle='两条线路的开通与延伸';p.author='澜江轨道交通 / 虚构示例';
    await loadProject(p,true);frameMap();
    present();
  }
  async function exit(){
    if(!inTutorial()||rendering)return;
    pause();spot.remove();card.remove();if(modal.open)modal.close();
    clearTimeout(saveTimer);dirty=false;external=false;
    const saved=original;
    ({project,book,eventId,pointId,mode,cam,undoStack,redoStack,now}=saved);
    original=null;history=[];hover=null;drag=null;
    setMusic(saved.music);document.body.classList.remove('touring','watch');watch=false;
    $('saveState').textContent=saved.status==='正在保存'?'已存至本机':saved.status;
    if(project){await assets.prepare(project);switchMode(false);refresh({save:false});cam=saved.cam;drawEditor()}
    if(saved.home||!project)showStart();
    else timeUI();
  }
  function detach(){spot.remove();card.remove()}
  function present(){
    if(!inTutorial())return;
    const s=steps[step];
    card.dataset.step=step;card.toggleAttribute('data-finished',!s);
    if(!s){
      target=[];spot.className='finished';
      card.innerHTML=`<div class="doneIcon">${icon('guide')}</div><h2>你的第一张线网完成了</h2>
        <p>2 条线路，5 座车站，还有一份规划。练习不会自动保存，想保留作品可以另存工程或导出视频。</p>
        <div class="tourSave">${btn('tour-save','save','另存练习','','outline')}${btn('tour-export','export','导出视频','','primary')}</div>
        <div class="tourNav">${btn('tour-prev','left','上一步')}${btn('tour-exit','arrow',original.home?'回到起始页':'回到原工程')}</div>`;
    }else{
      history[step]={project:structuredClone(project),eventId,pointId,mode};
      const counter=String(step+1).padStart(2,'0')+' / '+steps.length;
      card.innerHTML=`<div class="tourTop"><b>${icon('guide')} 新手教程</b><span>${counter}</span>${btn('tour-exit','close','退出教程')}</div>
        <div class="tourBar"><i style="width:${100*(step+1)/steps.length}%"></i></div>
        <h2>${s.title}</h2><p>${s.text}</p>
        <div class="tourNav">${step?btn('tour-prev','left','上一步'):'<span>可点击高亮区域操作</span>'}
        ${btn('tour-next',s.form?'arrow':'play',s.next||(s.form?'下一步':'帮我操作'),'',s.form?'primary':'demoButton')}</div>`;
      target=s.place?[mapCanvas]:Array.from(document.querySelectorAll(s.target));
      spot.className=s.place?'mapSpot':s.preview?'watchSpot':'';
      const side=target[0]?.closest('.side');
      if(matchMedia('(max-width:940px)').matches){
        hideSides();if(side)side.classList.add('show');
      }
      if(!s.place&&target.length){
        const scroll=target[0].closest('.scroll,dialog');
        if(scroll){
          const first=target[0].getBoundingClientRect(),last=target.at(-1).getBoundingClientRect();
          scroll.scrollTop+=(first.top+last.bottom)/2-(scroll.getBoundingClientRect().top+scroll.clientHeight/2)+(s.dialog?34:0);
        }
      }
    }
    (modal.open?modal:document.body).append(spot,card);
    layout();
    if(s?.form&&!s.dialog){
      const field=target[0];
      if(field.matches('input[type=text]')){field.focus({preventScroll:true});field.select()}
    }else card.querySelector('[data-act=tour-next], [data-act=tour-save]')?.focus({preventScroll:true});
  }
  function layout(){
    if(!card.isConnected||external)return;
    const s=steps[step],w=innerWidth,h=innerHeight;
    if(s?.form)target=Array.from(document.querySelectorAll(s.target));
    const cw=card.offsetWidth,ch=card.offsetHeight;
    const pos=(node,x,y)=>{node.style.left=Math.round(x)+'px';node.style.top=Math.round(y)+'px'};
    if(!s){spot.style.cssText='inset:0;width:100%;height:100%';pos(card,(w-cw)/2,(h-ch)/2);return}
    let box;
    if(s.place){
      const view=mapCanvas.getBoundingClientRect(),p=screenPoint(s.place.x,s.place.y);
      box={left:view.left+p.x-23,top:view.top+p.y-23,width:46,height:46};
    }else{
      const rects=target.filter(t=>t.isConnected).map(t=>(s.form?t.closest('label')||t:t).getBoundingClientRect());
      if(!rects.length)return;
      const l=Math.min(...rects.map(b=>b.left))-5,t=Math.min(...rects.map(b=>b.top))-5;
      box={left:l,top:t,width:Math.max(...rects.map(b=>b.right))+5-l,height:Math.max(...rects.map(b=>b.bottom))+5-t};
    }
    const {left:x,top:y,width:a,height:b}=box;
    spot.style.cssText=`width:${a}px;height:${b}px;`;pos(spot,x,y);
    const above=y-23-ch,below=y+b+23,right=x+a+23,left=x-23-cw;
    let cx=x+(a-cw)/2,cy=y+(b-ch)/2;
    if(s.preview){cx=w-cw-20;cy=80}
    else if(s.place&&(above>=10||below+ch<=h-10)){cy=above>=10?above:below}
    else if(right+cw<w-10&&x+a/2<w/2)cx=right;
    else if(left>=10)cx=left;
    else if(right+cw<w-10)cx=right;
    else if(above>=10||h-below<ch)cy=above;
    else cy=below;
    pos(card,clamp(cx,9,w-cw-9),clamp(cy,9,h-ch-9));
  }
  function requestLayout(){
    if(!inTutorial())return;
    cancelAnimationFrame(layoutFrame);
    layoutFrame=requestAnimationFrame(layout);
  }
  function advance(){
    const s=steps[step];
    if(!s||external||!inTutorial())return;
    document.activeElement?.blur();
    detach();
    s.run();
    if(s.accept&&modal.open){present();return}
    step++;
    present();
  }
  function previous(){
    if(!step||external)return;
    detach();pause();if(modal.open)modal.close();
    const last=history[--step];
    project=structuredClone(last.project);
    ({eventId,pointId,mode}=last);
    now=0;undoStack=[];redoStack=[];hover=null;drag=null;
    switchMode(false);refresh();frameMap();
    const s=steps[step];
    if(s.preview)seek(0);
    if(s.dialog)actions[s.dialog]();
    present();
  }
  function exportPractice(){
    external=true;detach();actions.export();
    for(const [k,v] of Object.entries(exportPrefs)){
      const field=modal.querySelector('[data-key="'+k+'"]');if(field)field.value=v;
    }
    modal.querySelector('[data-key=filmSpeed]')?.dispatchEvent(new Event('input'));
  }
  Object.assign(actions,{tutorial:start,'tour-next':advance,'tour-prev':previous,'tour-exit':exit,
    'tour-save':()=>actions.save(),'tour-export':exportPractice});
  modal.addEventListener('close',()=>{
    if(!modal.open&&external&&inTutorial()){external=false;present()}
  });
  modal.addEventListener('cancel',e=>{
    if(inTutorial()&&!external){e.preventDefault();exit()}
  });
  window.addEventListener('resize',()=>{
    if(inTutorial()){if(!watch)frameMap();requestLayout()}
  });
  window.addEventListener('scroll',requestLayout,true);
  document.addEventListener('click',e=>{
    if(inTutorial()&&e.target.closest('[data-act=swatch]'))requestLayout();
  });
  new ResizeObserver(requestLayout).observe(card);
  // Limit edits to the current exercise. Buttons run the same editor actions as the real controls.
  function restrict(e){
    if(!inTutorial()||external||card.contains(e.target))return;
    const s=steps[step];
    if(s?.form){
      // Changing a line color rebuilds the inspector, including the highlighted inputs.
      if(target.some(t=>!t.isConnected)){target=Array.from(document.querySelectorAll(s.target));requestLayout()}
      if(target.some(t=>(t.closest('label')||t).contains(e.target)))return;
    }
    if(e.type==='wheel'&&!s?.place&&e.target.closest('.scroll, dialog'))return;
    if(s?.preview&&e.target.closest('#play,#film,#track'))return;
    const bounds=spot.getBoundingClientRect();
    const hit=s?.place&&Math.hypot(e.clientX-bounds.left-23,e.clientY-bounds.top-23)<32;
    const control=s&&!s.place&&!s.form&&target.some(t=>t.contains(e.target));
    const accept=s?.accept&&e.target.closest('[data-act="'+s.accept+'"]');
    e.preventDefault();e.stopImmediatePropagation();
    if(e.type==='click'&&(hit||control||accept))advance();
    else if(e.type==='click')card.animate([{transform:'translateX(-3px)'},{transform:'translateX(3px)'},{transform:'none'}],{duration:200});
  }
  for(const name of ['pointerdown','pointermove','pointerup','click','contextmenu','wheel'])
    window.addEventListener(name,restrict,{capture:true,passive:false});
  window.addEventListener('keydown',e=>{
    if(!inTutorial()||external||e.isComposing)return;
    const s=steps[step];
    if(e.key==='Escape'){
      e.preventDefault();e.stopImmediatePropagation();exit();return;
    }
    if(e.key==='Tab'){
      const controls=[...(s?.form?target.flatMap(t=>t.matches('input,textarea,select')?[t]:[...t.querySelectorAll('input,textarea,select')]):[]),...card.querySelectorAll('button')];
      const i=controls.indexOf(document.activeElement);
      controls[(i+(e.shiftKey?-1:1)+controls.length)%controls.length]?.focus();
      e.preventDefault();return;
    }
    if(s?.form&&e.key==='Enter'&&e.target.matches('input')){e.preventDefault();advance();return}
    if(e.target.closest('input,select,textarea')||card.contains(e.target))return;
    if(e.key==='Enter'&&s){e.preventDefault();advance()}
    else if(e.code==='Space'&&s?.preview){e.preventDefault();play()}
  },true);
})();
