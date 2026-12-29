// Offline WGS84 GeoJSON basemaps. The saved project needs just a raster and four numbers.
(() => {
  'use strict';
  const width = 1600, height = 900, scale = 4096 / width;
  const wrap = n => ((n + 180) % 360 + 360) % 360 - 180;
  const merc = lat => Math.asinh(Math.tan(Math.PI/180 * lat))*180/Math.PI;
  const unmerc = m => Math.atan(Math.sinh(Math.PI/180 * m))*180/Math.PI;
  const toCoord = (g, x, y) => [
    wrap(g.lng + (x - width/2) / g.dx),
    g.projection==='mercator'?unmerc(merc(g.lat)-(y-height/2)/g.dy):g.lat-(y-height/2)/g.dy
  ];
  const toWorld = (g, lng, lat) => [
    width/2 + wrap(lng-g.lng)*g.dx,
    height/2 - (g.projection==='mercator'?merc(lat)-merc(g.lat):lat-g.lat)*g.dy
  ];

  // At city scale, use the lengths of the local WGS84 parallels and meridians.
  // Linear projection keeps map pixels, point editing and distance estimates consistent.
  function projection(west, south, east, north) {
    const lat = (north + south)/2, lng = wrap((east + west)/2);
    const rad = Math.PI / 180, e2 = 0.00669437999014;
    const d = 1 - e2 * Math.sin(lat * rad) ** 2;
    const parallel = rad * 6378137 * Math.cos(lat * rad) / Math.sqrt(d);
    const meridian = rad * 6378137 * (1 - e2) / d ** 1.5;
    const meters = Math.max((east - west)*parallel / width, (north - south)*meridian / height) / 0.96;
    if (!(meters > 0) || Math.abs(lat) >= 90) throw new Error('地图范围过小，请检查经纬度。');
    if (east - west >= 180) throw new Error('地图范围过大，请裁切到城市范围。');
    return {meters, geo: {lng, lat, dx: parallel / meters, dy: meridian / meters}};
  }

  // Order matters. Keep water in front of land and roads in front of waterways.
  const colors = {
    neutral: '#f6f7f8', campus: '#c6e2fb', hospital: '#f8c5cd',
    park: '#65f79c', water: '#73afe3'
  };
  const strokes = {
    stream: [colors.water, 0.88], canal: [colors.water, 1.7], river: [colors.water, 4.2],
    lane: ['#f6f6f6', 0.62], street: ['#f4f4f4', 0.96],
    road: ['#f2f2f2', 1.6], main: ['#eeeeee', 2.3]
  };

  function classify(properties, area) {
    const props = properties || {};
    const p = props.tags && typeof props.tags === 'object' ? props.tags : props;
    if (p.boundary || p.railway || p.public_transport || p.route || p.type === 'route') return;
    const kind = String(p.fclass || p.class || p.kind || p.type || p.layer || '').toLowerCase();
    if (/rail|subway|metro|tram|boundary|admin|transit/.test(kind)) return;
    if (!area) {
      const water = p.waterway || kind;
      if (water === 'river') return 'river';
      if (water === 'canal') return 'canal';
      if (/^(stream|drain|ditch|waterway|water)$/.test(water)) return 'stream';
      const road = p.highway || kind;
      if (/^(motorway|trunk|primary)(_link)?$/.test(road)) return 'main';
      if (/^(secondary|tertiary)(_link)?$/.test(road)) return 'road';
      if (/^(path|service|footway|cycleway|pedestrian|track|steps|bridleway)$/.test(road)) return 'lane';
      if (p.power || p.barrier || p.man_made || p.aerialway || p.natural || p.aeroway) return;
      return 'street';
    }
    if (p.water || p.waterway || p.natural === 'water' || /^(reservoir|basin)$/.test(p.landuse) ||
        /^(lake|river|water|waterbody|reservoir|pond|riverbank|canal)$/.test(kind)) return 'water';
    const use = p.leisure || p.landuse || p.natural || p.amenity || p.building || kind;
    if (/^(park|garden|forest|wood|green|grass|meadow|grassland|village_green|recreation_ground|nature_reserve|pitch|golf_course|scrub|playground|allotments|orchard|cemetery)$/.test(use)) return 'park';
    if (/^(hospital|clinic|healthcare|doctors|pharmacy|retail|commercial)$/.test(use)) return 'hospital';
    if (/^(school|education|college|university|kindergarten|library|sports_centre|stadium|industrial|civic|government)$/.test(use)) return 'campus';
    // Exclude broad residential/farmland polygons to preserve the white ground.
    if (!p.landuse && !p.natural && !p.highway) return 'neutral';
  }

  function parse(text) {
    if (typeof text !== 'string' || !text.trim()) throw new Error('GeoJSON 文件为空。');
    if (text.length > 48 * 1024 * 1024) throw new Error('GeoJSON 过大，请先裁切至 48 MB 以内。');
    let data;
    try { data = JSON.parse(text.trim()); }
    catch { throw new Error('无法解析 GeoJSON，请选择 UTF-8 编码的 .geojson 文件。'); }
    const crs = data?.crs?.properties;
    if (crs && !/4326|crs:?84|wgs.?84/i.test(String(crs.name || crs.code))) {
      throw new Error('请先将地图坐标转换为 WGS84（EPSG:4326）经纬度。');
    }
    const layers = {};
    for (const key of [...Object.keys(colors), ...Object.keys(strokes)]) layers[key] = [];
    let west = Infinity, north = -Infinity, east = -Infinity, south = Infinity, origin;
    let count = 0;
    function path(points, area) {
      if (!Array.isArray(points) || points.length < (area ? 3 : 2)) throw new Error('GeoJSON 线段或多边形缺少坐标。');
      count += points.length;
      if (count > 1500000) throw new Error('坐标超过 150 万个，请先简化路网或缩小地图范围。');
      for (const point of points) {
        if (!Array.isArray(point) || !Number.isFinite(point[0]) || !Number.isFinite(point[1]) ||
            Math.abs(point[0]) > 180 || Math.abs(point[1]) > 90) {
          throw new Error('无效的 WGS84 坐标。请按经度、纬度的顺序导出数据。');
        }
        origin ??= point[0];
        const x = origin + wrap(point[0] - origin), y = point[1];
        west = Math.min(west, x); east = Math.max(east, x);
        north = Math.max(north, y); south = Math.min(south, y);
      }
    }
    function visit(item, props, depth = 0) {
      if (!item) return;
      if (depth > 12) throw new Error('GeoJSON 嵌套层级过多。');
      const type = item.type;
      if (type === 'Feature') return visit(item.geometry, item.properties, depth + 1);
      if (type === 'FeatureCollection' || type === 'GeometryCollection') {
        const list = type === 'FeatureCollection' ? item.features : item.geometries;
        if (!Array.isArray(list)) throw new Error('GeoJSON 缺少有效的地物集合。');
        for (const child of list) visit(child, props, depth + 1);
        return;
      }
      if (!/^(Multi)?(LineString|Polygon)$/.test(type)) return;
      const area = type.endsWith('Polygon'), key = classify(props, area);
      if (!key) return;
      const coords = item.coordinates;
      if (!Array.isArray(coords)) throw new Error('GeoJSON 缺少 coordinates 坐标数组。');
      if (!coords.length) return;
      for (const feature of type.startsWith('Multi') ? coords : [coords]) {
        if (area) {
          if (!Array.isArray(feature) || !feature.length) throw new Error('多边形缺少边界。');
          for (const ring of feature) path(ring, true);
        } else path(feature, false);
        layers[key].push(feature);
      }
    }
    visit(data);
    if (!count) throw new Error('未找到可绘制的地物，请导入包含道路、河湖或用地的 GeoJSON 线面数据。');
    return {...projection(west, south, east, north), layers};
  }

  function importMap(text) {
    const {meters, geo, layers} = parse(text);
    const canvas = document.createElement('canvas');
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext('2d', {alpha: false});
    if (!ctx) throw new Error('浏览器无法创建地图画布。请关闭其他大文件再试。');
    ctx.scale(scale, scale);
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, width, height);
    ctx.lineJoin = ctx.lineCap = 'round';
    function trace(points) {
      for (let i = 0; i < points.length; i++) {
        const x = width/2 + wrap(points[i][0] - geo.lng) * geo.dx;
        const y = height/2 - (points[i][1] - geo.lat) * geo.dy;
        if (!i) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
    }
    for (const [key, fill] of Object.entries(colors)) {
      ctx.fillStyle = fill;
      for (const polygon of layers[key]) {
        ctx.beginPath();
        for (const ring of polygon) { trace(ring); ctx.closePath(); }
        ctx.fill('evenodd');
      }
    }
    for (const [key, [stroke, lineWidth]] of Object.entries(strokes)) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth;
      let vertices = 0;
      ctx.beginPath();
      for (const points of layers[key]) {
        trace(points);
        vertices += points.length;
        if (vertices >= 4096) { ctx.stroke(); ctx.beginPath(); vertices = 0; }
      }
      if (vertices) ctx.stroke();
    }
    const image = canvas.toDataURL('image/png');
    canvas.width = canvas.height = 0;
    if (!image.startsWith('data:image/png')) throw new Error('无法导出底图，请重试。');
    return {image, meters, geo};
  }
  window.RailGeo = Object.freeze({import: importMap, toCoord, toWorld});
})();
