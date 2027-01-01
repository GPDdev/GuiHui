'use strict';
// City rasters always cover the same 1600 × 900 world. Their own georeference
// changes on each reframe, so storing another set of bounds would go stale.
window.FilmFrame=(()=>{
  const width=1600,height=900,fit=1280/width;
  function fixed(book){
    const p=book?.project,g=p?.geo;
    return p?.baseType==='image'&&p.image&&g?.projection==='mercator'&&g.filmFrame===true&&
      [g.lng,g.lat,g.dx,g.dy,g.span].every(Number.isFinite)&&Math.abs(g.lng)<=180&&Math.abs(g.lat)<=84&&
      g.dx>0&&g.dy>0&&g.span>=1&&g.span<=500;
  }
  function overview(book,kind){
    // A title and the final overview must show identical geographic extents.
    return fixed(book)?{x:width/2,y:height/2,z:fit}:null;
  }
  function constrain(book,cam){
    if(!fixed(book))return cam;
    const z=Math.max(cam.z,fit),halfW=640/z,halfH=360/z;
    return {...cam,z,x:clamp(cam.x,halfW,width-halfW),y:clamp(cam.y,halfH,height-halfH)};
  }
  return Object.freeze({overview,constrain});
})();
