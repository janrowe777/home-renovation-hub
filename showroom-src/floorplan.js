// 通用 SVG 户型雷达导航小地图与 2D 精装彩平总图渲染引擎（零硬编码房屋文案或坐标）

const NS = 'http://www.w3.org/2000/svg';

function svgEl(tag, attrs = {}, parent = null) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined && v !== null) el.setAttribute(k, String(v));
  }
  if (parent) parent.appendChild(el);
  return el;
}

function svgText(parent, x, y, text, attrs = {}) {
  const t = svgEl('text', {
    x,
    y,
    'text-anchor': 'middle',
    'dominant-baseline': 'central',
    'font-family': '"PingFang SC","SF Pro Display","Hiragino Sans GB","Noto Sans SC",-apple-system,sans-serif',
    ...attrs,
  }, parent);
  t.textContent = text;
  return t;
}

export function createMinimap(container, fpData, rooms, { onSelectRoom }) {
  const { scale: S, ox: OX, oy: OY, vw: VW, vh: VH, initBearing, initHFov } = fpData.minimap;
  const px = (x) => +(OX + x * S).toFixed(2);
  const pz = (z) => +(OY + z * S).toFixed(2);
  const len = (m) => +(m * S).toFixed(2);

  const svg = svgEl('svg', { viewBox: `0 0 ${VW} ${VH}`, class: 'minimap-svg' }, container);

  const defs = svgEl('defs', {}, svg);
  const radarGrad = svgEl('radialGradient', {
    id: 'mm-radar-grad',
    cx: '0%',
    cy: '0%',
    r: '100%',
    gradientUnits: 'userSpaceOnUse',
  }, defs);
  svgEl('stop', { offset: '0%', 'stop-color': '#3DA1FF', 'stop-opacity': '0.92' }, radarGrad);
  svgEl('stop', { offset: '55%', 'stop-color': '#3DA1FF', 'stop-opacity': '0.45' }, radarGrad);
  svgEl('stop', { offset: '100%', 'stop-color': '#3DA1FF', 'stop-opacity': '0.02' }, radarGrad);

  const gFloors = svgEl('g', { class: 'mm-floors' }, svg);
  const floorRectsByRoom = {};
  for (const f of fpData.floorZones) {
    const r = svgEl('rect', {
      x: px(f.x0),
      y: pz(f.z0),
      width: len(f.x1 - f.x0),
      height: len(f.z1 - f.z0),
      fill: 'rgba(255,255,255,0.11)',
      class: 'mm-floor-zone',
      'data-room': f.roomId,
    }, gFloors);
    if (!floorRectsByRoom[f.roomId]) floorRectsByRoom[f.roomId] = [];
    floorRectsByRoom[f.roomId].push(r);
    r.addEventListener('click', () => onSelectRoom(f.roomId));
  }

  const gGuides = svgEl('g', { stroke: 'rgba(255,255,255,0.32)', 'stroke-width': 0.8, 'stroke-dasharray': '2.5,2' }, svg);
  for (const g of fpData.minimapGuides) {
    svgEl('line', { x1: px(g.x1), y1: pz(g.z1), x2: px(g.x2), y2: pz(g.z2) }, gGuides);
  }

  const gWalls = svgEl('g', { fill: 'rgba(255,255,255,0.88)' }, svg);
  for (const w of fpData.walls) {
    svgEl('rect', {
      x: px(w.x0),
      y: pz(w.z0),
      width: Math.max(1.8, len(w.x1 - w.x0)),
      height: Math.max(1.8, len(w.z1 - w.z0)),
      rx: 0.4,
    }, gWalls);
  }

  // Crisp exterior window ticks on minimap radar (synced with 2D/3D including Bedroom B south exposed short segment)
  const gMinimapWins = svgEl('g', { class: 'mm-windows', stroke: '#7CC6FF', 'stroke-width': 1.9, 'stroke-linecap': 'butt' }, svg);
  for (const [x0, x1, zc] of fpData.windowsH || []) {
    svgEl('line', { x1: px(x0), y1: pz(zc), x2: px(x1), y2: pz(zc) }, gMinimapWins);
  }
  for (const [xc, z0, z1] of fpData.windowsV || []) {
    svgEl('line', { x1: px(xc), y1: pz(z0), x2: px(xc), y2: pz(z1) }, gMinimapWins);
  }

  svgText(svg, VW - 13, 13, 'N', {
    'font-size': 8.5,
    'font-weight': 600,
    fill: 'rgba(255,255,255,0.55)',
  });

  const gRadar = svgEl('g', { class: 'mm-radar-group' }, svg);
  const radarPath = svgEl('path', {
    fill: 'url(#mm-radar-grad)',
    stroke: 'rgba(130, 206, 255, 0.55)',
    'stroke-width': 0.7,
  }, gRadar);

  const gPins = svgEl('g', { class: 'mm-pins' }, svg);
  const pinEls = {};
  for (const room of rooms) {
    const cx = px(room.mapPos.x);
    const cz = pz(room.mapPos.z);
    const g = svgEl('g', {
      class: 'mm-pin',
      'data-room': room.id,
      transform: `translate(${cx}, ${cz})`,
    }, gPins);

    svgEl('circle', { cx: 0, cy: -4, r: 10.5, fill: 'transparent' }, g);
    svgEl('path', {
      class: 'mm-pin-drop',
      d: 'M 0 0 C -4.6 -5.4 -6.6 -8.4 -6.6 -11.4 A 6.6 6.6 0 1 1 6.6 -11.4 C 6.6 -8.4 4.6 -5.4 0 0 Z',
    }, g);
    svgEl('circle', { class: 'mm-pin-dot', cx: 0, cy: -11.4, r: 2.3 }, g);
    svgEl('circle', { class: 'mm-active-ring', cx: 0, cy: 0, r: 5.2 }, g);
    svgEl('circle', { class: 'mm-active-core', cx: 0, cy: 0, r: 3.1 }, g);

    const title = svgEl('title', {}, g);
    title.textContent = `${room.name}（${room.area}）`;

    g.addEventListener('click', (e) => {
      e.stopPropagation();
      onSelectRoom(room.id);
    });
    pinEls[room.id] = { g, cx, cz };
  }

  let activeRoomId = rooms[0]?.id || 'living';

  function setActiveRoom(roomId) {
    activeRoomId = roomId;
    for (const [rid, rects] of Object.entries(floorRectsByRoom)) {
      const isAct = rid === roomId;
      for (const r of rects) {
        r.setAttribute('fill', isAct ? 'rgba(68, 166, 255, 0.24)' : 'rgba(255,255,255,0.11)');
      }
    }
    for (const [rid, item] of Object.entries(pinEls)) {
      item.g.classList.toggle('is-active', rid === roomId);
    }
  }

  function updateRadar(bearingDeg, hFovDeg) {
    const pin = pinEls[activeRoomId];
    if (!pin) return;
    const halfSpread = Math.max(22, Math.min(58, (hFovDeg || 78) * 0.48));
    const R = 36;
    const a1 = ((bearingDeg - halfSpread) * Math.PI) / 180;
    const a2 = ((bearingDeg + halfSpread) * Math.PI) / 180;
    const x1 = +(Math.sin(a1) * R).toFixed(2);
    const y1 = +(-Math.cos(a1) * R).toFixed(2);
    const x2 = +(Math.sin(a2) * R).toFixed(2);
    const y2 = +(-Math.cos(a2) * R).toFixed(2);

    gRadar.setAttribute('transform', `translate(${pin.cx}, ${pin.cz})`);
    radarGrad.setAttribute('r', String(R));
    const largeArc = halfSpread * 2 > 180 ? 1 : 0;
    radarPath.setAttribute('d', `M 0 0 L ${x1} ${y1} A ${R} ${R} 0 ${largeArc} 1 ${x2} ${y2} Z`);
  }

  setActiveRoom(activeRoomId);
  updateRadar(initBearing ?? 100, initHFov ?? 96);

  return { setActiveRoom, updateRadar };
}

export function createFloorplan2D(container, fpData, rooms, { onSelectRoom, onHoverRoom }) {
  const { scale: S, ox: OX, oy: OY, vw: VW, vh: VH } = fpData.plan2d;
  const px = (x) => +(OX + x * S).toFixed(2);
  const pz = (z) => +(OY + z * S).toFixed(2);
  const len = (m) => +(m * S).toFixed(2);

  const svg = svgEl('svg', {
    viewBox: `0 0 ${VW} ${VH}`,
    class: 'plan2d-svg',
    preserveAspectRatio: 'xMidYMid meet',
  }, container);

  const defs = svgEl('defs', {}, svg);

  const shadow = svgEl('filter', { id: 'p2d-shadow', x: '-12%', y: '-12%', width: '124%', height: '124%' }, defs);
  svgEl('feDropShadow', { dx: 0, dy: 14, stdDeviation: 18, 'flood-color': '#000000', 'flood-opacity': '0.45' }, shadow);

  const patTile = svgEl('pattern', { id: 'pat-tile-light', width: 26, height: 26, patternUnits: 'userSpaceOnUse' }, defs);
  svgEl('rect', { width: 26, height: 26, fill: '#E4DDD2' }, patTile);
  svgEl('path', { d: 'M 26 0 L 0 0 0 26', fill: 'none', stroke: '#D6CEC2', 'stroke-width': 0.8 }, patTile);

  const patBalc = svgEl('pattern', { id: 'pat-tile-balc', width: 26, height: 26, patternUnits: 'userSpaceOnUse' }, defs);
  svgEl('rect', { width: 26, height: 26, fill: '#EAE4DA' }, patBalc);
  svgEl('path', { d: 'M 26 0 L 0 0 0 26', fill: 'none', stroke: '#DCD5CA', 'stroke-width': 0.8 }, patBalc);

  const patStone = svgEl('pattern', { id: 'pat-tile-stone', width: 20, height: 20, patternUnits: 'userSpaceOnUse' }, defs);
  svgEl('rect', { width: 20, height: 20, fill: '#D7D2C9' }, patStone);
  svgEl('path', { d: 'M 20 0 L 0 0 0 20', fill: 'none', stroke: '#C6C0B6', 'stroke-width': 0.7 }, patStone);

  const patWalnut = svgEl('pattern', { id: 'pat-walnut', width: 32, height: 10, patternUnits: 'userSpaceOnUse' }, defs);
  svgEl('rect', { width: 32, height: 10, fill: '#A8896C' }, patWalnut);
  svgEl('rect', { y: 0, width: 32, height: 4.8, fill: '#B19274', opacity: '0.6' }, patWalnut);
  svgEl('line', { x1: 0, y1: 5, x2: 32, y2: 5, stroke: '#8E7055', 'stroke-width': 0.6 }, patWalnut);
  svgEl('line', { x1: 0, y1: 10, x2: 32, y2: 10, stroke: '#8E7055', 'stroke-width': 0.6 }, patWalnut);
  svgEl('line', { x1: 14, y1: 0, x2: 14, y2: 5, stroke: '#93755A', 'stroke-width': 0.5 }, patWalnut);
  svgEl('line', { x1: 26, y1: 5, x2: 26, y2: 10, stroke: '#93755A', 'stroke-width': 0.5 }, patWalnut);

  const patGym = svgEl('pattern', { id: 'pat-gym', width: 22, height: 22, patternUnits: 'userSpaceOnUse' }, defs);
  svgEl('rect', { width: 22, height: 22, fill: '#4A4D52' }, patGym);
  svgEl('path', { d: 'M 22 0 L 0 0 0 22', fill: 'none', stroke: '#3B3E43', 'stroke-width': 0.9 }, patGym);

  const patRug = svgEl('pattern', { id: 'pat-rug', width: 6, height: 6, patternUnits: 'userSpaceOnUse' }, defs);
  svgEl('rect', { width: 6, height: 6, fill: '#CFC7BA' }, patRug);
  svgEl('line', { x1: 0, y1: 3, x2: 6, y2: 3, stroke: '#C2B9AA', 'stroke-width': 0.7 }, patRug);

  const projGrad = svgEl('linearGradient', { id: 'p2d-proj-grad', x1: '0%', y1: '50%', x2: '100%', y2: '50%' }, defs);
  svgEl('stop', { offset: '0%', 'stop-color': '#F5C469', 'stop-opacity': '0.42' }, projGrad);
  svgEl('stop', { offset: '100%', 'stop-color': '#F5C469', 'stop-opacity': '0.09' }, projGrad);

  const gPlan = svgEl('g', { filter: 'url(#p2d-shadow)' }, svg);
  const gFloors = svgEl('g', { class: 'p2d-floors' }, gPlan);
  const gFurn = svgEl('g', { class: 'p2d-furniture' }, gPlan);
  const gOverlays = svgEl('g', { class: 'p2d-overlays', opacity: '0' }, gPlan);
  const gWalls = svgEl('g', { class: 'p2d-walls' }, gPlan);
  const gOpenings = svgEl('g', { class: 'p2d-openings' }, gPlan);
  const gHover = svgEl('g', { class: 'p2d-hover-layer' }, gPlan);
  const gLabels = svgEl('g', { class: 'p2d-labels' }, svg);
  const gDims = svgEl('g', { class: 'p2d-dims' }, svg);
  const gPins = svgEl('g', { class: 'p2d-pins' }, svg);

  const floorRectMap = {};
  const blueprintFills = {
    gymRubber: '#353941',
    tileStone: '#383D45',
    tileLight: '#3E434B',
    tileBalcony: '#434852',
    walnutPlank: '#413E3B',
  };
  const coloredFills = {
    gymRubber: 'url(#pat-gym)',
    tileStone: 'url(#pat-tile-stone)',
    tileLight: 'url(#pat-tile-light)',
    tileBalcony: 'url(#pat-tile-balc)',
    walnutPlank: 'url(#pat-walnut)',
  };

  for (const f of fpData.floorZones) {
    const r = svgEl('rect', {
      x: px(f.x0),
      y: pz(f.z0),
      width: len(f.x1 - f.x0),
      height: len(f.z1 - f.z0),
      fill: coloredFills[f.mat],
      'data-mat': f.mat,
      'data-room': f.roomId,
    }, gFloors);
    if (!floorRectMap[f.roomId]) floorRectMap[f.roomId] = [];
    floorRectMap[f.roomId].push(r);
  }

  const hoverRectMap = {};
  for (const f of fpData.floorZones) {
    const hr = svgEl('rect', {
      x: px(f.x0),
      y: pz(f.z0),
      width: len(f.x1 - f.x0),
      height: len(f.z1 - f.z0),
      fill: 'rgba(92, 178, 255, 0.0)',
      class: 'p2d-room-hit',
      'data-room': f.roomId,
    }, gHover);
    if (!hoverRectMap[f.roomId]) hoverRectMap[f.roomId] = [];
    hoverRectMap[f.roomId].push(hr);
    hr.addEventListener('mouseenter', () => {
      highlightRoom(f.roomId);
      onHoverRoom && onHoverRoom(f.roomId);
    });
    hr.addEventListener('mouseleave', () => {
      highlightRoom(null);
      onHoverRoom && onHoverRoom(null);
    });
    hr.addEventListener('click', () => onSelectRoom(f.roomId));
  }

  const renderPrimitive = (item, parent) => {
    if (item.k === 'rect') {
      svgEl('rect', {
        x: px(item.x0),
        y: pz(item.z0),
        width: len(item.x1 - item.x0),
        height: len(item.z1 - item.z0),
        stroke: '#3D352E',
        'stroke-width': 0.85,
        ...(item.a || {}),
      }, parent);
    } else if (item.k === 'circle') {
      svgEl('circle', {
        cx: px(item.cx),
        cy: pz(item.cz),
        r: len(item.r),
        stroke: '#3D352E',
        'stroke-width': 0.85,
        ...(item.a || {}),
      }, parent);
    } else if (item.k === 'line') {
      svgEl('line', {
        x1: px(item.x0),
        y1: pz(item.z0),
        x2: px(item.x1),
        y2: pz(item.z1),
        stroke: '#594E44',
        'stroke-width': 0.8,
        ...(item.a || {}),
      }, parent);
    } else if (item.k === 'plant') {
      const g = svgEl('g', {}, parent);
      const r = item.r ?? 0.23;
      svgEl('circle', { cx: px(item.cx), cy: pz(item.cz), r: len(r), fill: '#5B7C58', stroke: '#3B5639', 'stroke-width': 0.9 }, g);
      svgEl('circle', { cx: px(item.cx - 0.05), cy: pz(item.cz - 0.05), r: len(r * 0.55), fill: '#759B6F', stroke: 'none' }, g);
      svgEl('circle', { cx: px(item.cx + 0.06), cy: pz(item.cz + 0.04), r: len(r * 0.4), fill: '#486845', stroke: 'none' }, g);
    } else if (item.k === 'polygon') {
      svgEl('polygon', {
        points: item.pts.map(([x, z]) => `${px(x)},${pz(z)}`).join(' '),
        ...(item.a || {}),
      }, parent);
    } else if (item.k === 'text') {
      svgText(parent, px(item.x), pz(item.z), item.text, item.a || {});
    }
  };

  for (const item of fpData.furniture) renderPrimitive(item, gFurn);

  const gSofaFolded = svgEl('g', { class: 'p2d-sofabed-folded' }, gFurn);
  for (const item of fpData.sofaFolded) renderPrimitive(item, gSofaFolded);

  for (const item of fpData.overlays) renderPrimitive(item, gOverlays);

  for (const w of fpData.walls) {
    svgEl('rect', {
      x: px(w.x0),
      y: pz(w.z0),
      width: Math.max(3, len(w.x1 - w.x0)),
      height: Math.max(3, len(w.z1 - w.z0)),
      fill: '#EAECEF',
      stroke: '#24272C',
      'stroke-width': 0.5,
    }, gWalls);
  }

  for (const [x0, x1, zc] of fpData.windowsH) {
    svgEl('rect', { x: px(x0), y: pz(zc - 0.09), width: len(x1 - x0), height: len(0.18), fill: '#5E7C94', stroke: '#EAECEF', 'stroke-width': 1.1 }, gOpenings);
    svgEl('line', { x1: px(x0), y1: pz(zc), x2: px(x1), y2: pz(zc), stroke: '#D5E9F8', 'stroke-width': 1.2 }, gOpenings);
  }
  for (const [xc, z0, z1] of fpData.windowsV) {
    svgEl('rect', { x: px(xc - 0.09), y: pz(z0), width: len(0.18), height: len(z1 - z0), fill: '#5E7C94', stroke: '#EAECEF', 'stroke-width': 1.1 }, gOpenings);
    svgEl('line', { x1: px(xc), y1: pz(z0), x2: px(xc), y2: pz(z1), stroke: '#D5E9F8', 'stroke-width': 1.2 }, gOpenings);
  }

  if (fpData.slidingDoor) {
    const sd = fpData.slidingDoor;
    svgEl('line', { x1: px(sd.x0), y1: pz(sd.z1), x2: px(sd.x1), y2: pz(sd.z1), stroke: '#1E2023', 'stroke-width': 2.2 }, gOpenings);
    svgEl('line', { x1: px(sd.x0), y1: pz(sd.z2), x2: px(sd.x1), y2: pz(sd.z2), stroke: '#93B4CE', 'stroke-width': 1.0 }, gOpenings);
  }
  if (fpData.entryDoor) {
    const ed = fpData.entryDoor;
    svgEl('rect', { x: px(ed.x0), y: pz(ed.z0), width: len(ed.w), height: len(ed.h), fill: '#8C6B4E' }, gOpenings);
    svgEl('path', {
      d: `M ${px(ed.arrowX0)} ${pz(ed.arrowZ)} L ${px(ed.arrowX1)} ${pz(ed.arrowZ)} M ${px(ed.arrowX1 - 0.16)} ${pz(ed.arrowZ - 0.16)} L ${px(ed.arrowX1)} ${pz(ed.arrowZ)} L ${px(ed.arrowX1 - 0.16)} ${pz(ed.arrowZ + 0.16)}`,
      fill: 'none',
      stroke: '#D8DDE6',
      'stroke-width': 1.4,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    }, gOpenings);
  }

  for (const rl of fpData.roomLabels) {
    const fillMain = rl.lightText ? '#F5F7FA' : '#1E1D1B';
    const fillSub = rl.lightText ? '#CBD2DC' : '#4E473E';
    const halo = rl.lightText ? '#282B30' : 'rgba(255,255,255,0.88)';
    svgText(gLabels, px(rl.x), pz(rl.z), rl.name, {
      'font-size': 11,
      'font-weight': 600,
      fill: fillMain,
      stroke: halo,
      'stroke-width': 3.2,
      'paint-order': 'stroke',
    });
    svgText(gLabels, px(rl.x), pz(rl.z) + 14, rl.area, {
      'font-size': 9.5,
      'font-weight': 500,
      fill: fillSub,
      stroke: halo,
      'stroke-width': 2.8,
      'paint-order': 'stroke',
    });
  }

  const dimStroke = 'rgba(255,255,255,0.34)';
  const dimText = '#D8DDE6';
  const dimBg = '#282B30';

  for (const d of fpData.dimsH) {
    const ySvg = d.ref === 'top' ? OY + d.offset : pz(d.zBase) + d.offset;
    const sx0 = px(d.x0);
    const sx1 = px(d.x1);
    svgEl('line', { x1: sx0, y1: ySvg, x2: sx1, y2: ySvg, stroke: dimStroke, 'stroke-width': 0.9 }, gDims);
    svgEl('line', { x1: sx0 - 3, y1: ySvg + 3, x2: sx0 + 3, y2: ySvg - 3, stroke: 'rgba(255,255,255,0.55)', 'stroke-width': 1.0 }, gDims);
    svgEl('line', { x1: sx1 - 3, y1: ySvg + 3, x2: sx1 + 3, y2: ySvg - 3, stroke: 'rgba(255,255,255,0.55)', 'stroke-width': 1.0 }, gDims);
    const mid = (sx0 + sx1) * 0.5;
    const bw = d.label.length * 6.4 + 10;
    svgEl('rect', { x: mid - bw * 0.5, y: ySvg - 7, width: bw, height: 14, fill: dimBg }, gDims);
    svgText(gDims, mid, ySvg, d.label, { 'font-size': 10, 'font-weight': 500, fill: dimText });
  }

  for (const d of fpData.dimsV) {
    const xSvg = px(d.xBase) + d.offset;
    const sz0 = pz(d.z0);
    const sz1 = pz(d.z1);
    svgEl('line', { x1: xSvg, y1: sz0, x2: xSvg, y2: sz1, stroke: dimStroke, 'stroke-width': 0.9 }, gDims);
    svgEl('line', { x1: xSvg - 3, y1: sz0 + 3, x2: xSvg + 3, y2: sz0 - 3, stroke: 'rgba(255,255,255,0.55)', 'stroke-width': 1.0 }, gDims);
    svgEl('line', { x1: xSvg - 3, y1: sz1 + 3, x2: xSvg + 3, y2: sz1 - 3, stroke: 'rgba(255,255,255,0.55)', 'stroke-width': 1.0 }, gDims);
    const mid = (sz0 + sz1) * 0.5;
    const g = svgEl('g', { transform: `rotate(-90 ${xSvg} ${mid})` }, gDims);
    const bw = d.label.length * 6.4 + 10;
    svgEl('rect', { x: xSvg - bw * 0.5, y: mid - 7, width: bw, height: 14, fill: dimBg }, g);
    svgText(g, xSvg, mid, d.label, { 'font-size': 10, 'font-weight': 500, fill: dimText });
  }

  const naX = VW - 60;
  const naY = 58;
  svgEl('circle', { cx: naX, cy: naY, r: 16, fill: 'rgba(255,255,255,0.06)', stroke: 'rgba(255,255,255,0.28)', 'stroke-width': 1 }, gDims);
  svgEl('polygon', { points: `${naX},${naY - 11} ${naX + 5.5},${naY + 9} ${naX},${naY + 4}`, fill: '#E5E7EB' }, gDims);
  svgEl('polygon', { points: `${naX},${naY - 11} ${naX - 5.5},${naY + 9} ${naX},${naY + 4}`, fill: 'none', stroke: '#E5E7EB', 'stroke-width': 0.9 }, gDims);
  svgText(gDims, naX, naY - 24, 'N', { 'font-size': 10.5, 'font-weight': 600, fill: '#CBD2DC' });

  const planPinEls = {};
  for (const room of rooms) {
    const cx = px(room.mapPos.x);
    const cz = pz(room.mapPos.z);
    const g = svgEl('g', {
      class: 'p2d-pin',
      'data-room': room.id,
      transform: `translate(${cx}, ${cz})`,
    }, gPins);

    svgEl('circle', { class: 'p2d-pin-pulse', cx: 0, cy: 0, r: 14 }, g);
    svgEl('circle', { class: 'p2d-pin-outer', cx: 0, cy: 0, r: 9 }, g);
    svgEl('circle', { class: 'p2d-pin-inner', cx: 0, cy: 0, r: 4 }, g);

    const labelW = room.shortName.length * 10.5 + 16;
    const tag = svgEl('g', { class: 'p2d-pin-tag', transform: 'translate(0, -22)' }, g);
    svgEl('rect', {
      x: -labelW / 2,
      y: -10,
      width: labelW,
      height: 20,
      rx: 10,
      fill: 'rgba(24, 27, 32, 0.88)',
      stroke: 'rgba(255,255,255,0.28)',
      'stroke-width': 0.9,
    }, tag);
    svgText(tag, 0, 0, room.shortName, { 'font-size': 9.8, 'font-weight': 600, fill: '#FFFFFF' });

    g.addEventListener('mouseenter', () => {
      highlightRoom(room.id);
      onHoverRoom && onHoverRoom(room.id);
    });
    g.addEventListener('mouseleave', () => {
      highlightRoom(null);
      onHoverRoom && onHoverRoom(null);
    });
    g.addEventListener('click', (e) => {
      e.stopPropagation();
      onSelectRoom(room.id);
    });
    planPinEls[room.id] = g;
  }

  function highlightRoom(roomId) {
    for (const [rid, rects] of Object.entries(hoverRectMap)) {
      const isHov = rid === roomId;
      for (const r of rects) {
        r.setAttribute('fill', isHov ? 'rgba(66, 165, 255, 0.22)' : 'rgba(66, 165, 255, 0.0)');
      }
    }
    for (const [rid, g] of Object.entries(planPinEls)) {
      g.classList.toggle('is-hovered', rid === roomId);
    }
  }

  function setActiveRoom(roomId) {
    for (const [rid, g] of Object.entries(planPinEls)) {
      g.classList.toggle('is-active', rid === roomId);
    }
  }

  function setOptions({ showDimensions, showColoredFurniture, showOverlays, showPins }) {
    if (showDimensions !== undefined) gDims.setAttribute('opacity', showDimensions ? '1' : '0');
    if (showColoredFurniture !== undefined) {
      gFurn.setAttribute('opacity', showColoredFurniture ? '1' : '0.18');
      for (const rects of Object.values(floorRectMap)) {
        for (const r of rects) {
          const mat = r.getAttribute('data-mat');
          r.setAttribute('fill', showColoredFurniture ? coloredFills[mat] : blueprintFills[mat]);
        }
      }
      gLabels.classList.toggle('is-blueprint', !showColoredFurniture);
    }
    if (showOverlays !== undefined) {
      gOverlays.setAttribute('opacity', showOverlays ? '1' : '0');
      gSofaFolded.setAttribute('opacity', showOverlays ? '0.15' : '1');
    }
    if (showPins !== undefined) {
      gPins.setAttribute('opacity', showPins ? '1' : '0');
      gPins.style.pointerEvents = showPins ? 'auto' : 'none';
    }
  }

  setActiveRoom(rooms[0]?.id || 'living');

  return { setActiveRoom, setOptions, highlightRoom };
}
