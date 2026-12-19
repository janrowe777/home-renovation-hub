// @ts-check
/**
 * 3D 户型天文日照轨迹与周边楼体遮挡计算引擎（纯函数、零外部依赖）。
 *
 * 坐标系严格对齐 shared/floorplan3d-engine.mjs（上北下南左西右东，单位：米）：
 *   X: 西 (0) -> 东 (11.56m)，+X 为正东
 *   Y: 本户室内地坪 (0) -> 天顶，+Y 为竖直向上
 *   Z: 北 (0) -> 南 (13.22m)，-Z 为正北，+Z 为正南
 *
 * 注意：createSunlightSim 为完全自包含工厂函数，不依赖外部闭包，
 * 可直接通过 .toString() 内联进加密静态 GitHub Pages（遵守 strict CSP）。
 */

export function createSunlightSim() {
  var DEG = Math.PI / 180;
  var RAD = 180 / Math.PI;

  var DEFAULT_LOCATION = {
    lat: 30.26,
    lon: 119.98,
    tzMeridian: 120.0,
    label: '北纬 30.26°（江南低密洋房标准参数 · 东八区）',
  };

  var SOLAR_TERMS = [
    { id: 'spring-equinox', label: '春分', dateLabel: '3/21', shortLabel: '春分 3/21', declinationDeg: 0.0, note: '昼夜平分，正午太阳高度角约 59.7°' },
    { id: 'summer-solstice', label: '夏至', dateLabel: '6/21', shortLabel: '夏至 6/21', declinationDeg: 23.44, note: '全年太阳最高，正午高度角约 83.2°，需关注午后西晒控热' },
    { id: 'autumn-equinox', label: '秋分', dateLabel: '9/23', shortLabel: '秋分 9/23', declinationDeg: 0.0, note: '昼夜平分，正午太阳高度角约 59.7°' },
    { id: 'winter-solstice', label: '冬至', dateLabel: '12/21', shortLabel: '冬至 12/21', declinationDeg: -23.44, note: '全年太阳最低，正午高度角约 36.3°，最能检验底层与周边遮挡' },
  ];

  var QUICK_HOURS = [
    { hour: 8.5, label: '08:30 早晨' },
    { hour: 12.0, label: '12:00 正午' },
    { hour: 15.5, label: '15:30 午后' },
  ];

  var GROUND_Y = -21.0; // 8 层顶层地坪距室外地面约 21m
  var EFFECTIVE_MIN_ALT_DEG = 7.0; // 建筑采光有效直射下限仰角（剔除地平线薄雾与超低掠射）

  /**
   * 脱敏周边楼体示意体块（单位：米，Y = 0 为本户室内地坪）：
   * 绝不使用任何小区名或真实楼号，统一采用客观方位称呼。
   */
  var SURROUNDING_BUILDINGS = [
    {
      id: 'self-podium',
      label: '本户楼体基座（8层洋房）',
      shortLabel: '本户（8层顶层）',
      kind: 'self-base',
      occludes: false,
      x0: -12.5,
      y0: GROUND_Y,
      z0: -0.2,
      x1: 11.75,
      y1: -0.22,
      z1: 13.4,
      color: '#DFD8CE',
      topColor: '#ECE6DC',
      alpha: 0.88,
    },
    {
      id: 'south-lowrise',
      label: '正南前排同高洋房（8层 · 距约24m）',
      shortLabel: '正南同高洋房（8层）',
      kind: 'lowrise',
      occludes: true,
      occludeLabel: '正南洋房低角遮挡',
      x0: -10.0,
      y0: GROUND_Y,
      z0: 37.2,
      x1: 20.0,
      y1: 3.2,
      z1: 50.8,
      color: '#D7D0C6',
      topColor: '#EAE4DB',
      alpha: 0.62,
    },
    {
      id: 'east-highrise',
      label: '东侧近邻高层（约26层 · 东距约24m）',
      shortLabel: '东侧近邻高层（约26层）',
      kind: 'highrise',
      occludes: true,
      occludeLabel: '东侧高层短暂遮挡',
      x0: 35.6,
      y0: GROUND_Y,
      z0: -5.0,
      x1: 67.6,
      y1: 56.0,
      z1: 11.0,
      color: '#C7CFD9',
      topColor: '#DCE2EA',
      alpha: 0.52,
    },
    {
      id: 'se-highrise',
      label: '东南偏东高层（约26层 · 斜距约50m）',
      shortLabel: '东南偏东高层（约26层）',
      kind: 'highrise',
      occludes: true,
      occludeLabel: '东侧高层短暂遮挡',
      x0: 37.6,
      y0: GROUND_Y,
      z0: 35.0,
      x1: 69.6,
      y1: 56.0,
      z1: 51.0,
      color: '#C7CFD9',
      topColor: '#DCE2EA',
      alpha: 0.52,
    },
    {
      id: 'north-lowrise',
      label: '正北后排同高洋房（8层 · 北距约24m）',
      shortLabel: '正北同高洋房（8层）',
      kind: 'lowrise',
      occludes: true,
      occludeLabel: '北侧楼体低角遮挡',
      x0: -10.0,
      y0: GROUND_Y,
      z0: -37.5,
      x1: 20.0,
      y1: 3.2,
      z1: -24.0,
      color: '#D9D3CA',
      topColor: '#ECE7DF',
      alpha: 0.52,
    },
    {
      id: 'west-far-highrise',
      label: '西侧远景高层（开阔道路带外 · 西距约75m+）',
      shortLabel: '西侧远景高层（75m+）',
      kind: 'far-highrise',
      occludes: true,
      occludeLabel: '西侧远景低角遮挡',
      x0: -105.0,
      y0: GROUND_Y,
      z0: -8.0,
      x1: -75.0,
      y1: 56.0,
      z1: 18.0,
      color: '#CFD5DC',
      topColor: '#E1E5EB',
      alpha: 0.36,
    },
  ];

  /**
   * 4 个核心采光窗探针（用于实时采光判定与全天直射统计）
   */
  var WINDOW_PROBES = [
    {
      id: 'south-hall',
      label: '南阳台与大横厅',
      shortLabel: '大横厅/南阳台',
      faces: [
        { pos: [3.4, 1.2, 13.15], normal: [0, 0, 1] },
      ],
    },
    {
      id: 'master-bay',
      label: '主卧南长窗·东侧短转角飘窗',
      shortLabel: '主卧南向飘窗',
      faces: [
        { pos: [9.0, 1.2, 12.02], normal: [0, 0, 1] },
        { pos: [10.35, 1.2, 11.76], normal: [1, 0, 0] },
      ],
    },
    {
      id: 'bedroom-b-ne',
      label: '北次卧北/东/南三面窗（南窗示意待复尺）',
      shortLabel: '北次卧三面窗',
      faces: [
        { pos: [11.48, 1.2, 3.35], normal: [1, 0, 0] },
        { pos: [9.98, 1.2, 1.78], normal: [0, 0, -1] },
        { pos: [10.90, 1.4, 5.05], normal: [0, 0, 1] },
      ],
    },
    {
      id: 'gym-north',
      label: '健身房北窗',
      shortLabel: '健身房北窗',
      faces: [
        { pos: [2.64, 1.2, 0.08], normal: [0, 0, -1] },
      ],
    },
  ];

  function getTerm(termId) {
    for (var i = 0; i < SOLAR_TERMS.length; i++) {
      if (SOLAR_TERMS[i].id === termId) return SOLAR_TERMS[i];
    }
    return SOLAR_TERMS[3]; // 默认冬至（最严苛日照检验）
  }

  function formatHour(hour) {
    var totalMin = Math.round(hour * 60);
    var hh = Math.floor(totalMin / 60);
    var mm = totalMin % 60;
    return (hh < 10 ? '0' : '') + hh + ':' + (mm < 10 ? '0' : '') + mm;
  }

  /**
   * 计算给定节气与北京时间（小时，如 8.5 表示 08:30）的太阳高度角、方位角与 3D 单位方向向量。
   * 方位角约定：正北 0°，顺时针递增（正东 90°、正南 180°、正西 270°）。
   * 3D 向量约定：+X 东，+Y 上，+Z 南（与 floorplan3d-engine.mjs 严格一致）。
   */
  function computeSunPosition(termId, hour, location) {
    var loc = location || DEFAULT_LOCATION;
    var term = getTerm(termId);
    var phi = loc.lat * DEG;
    var delta = term.declinationDeg * DEG;

    // 当地真太阳时（东八区标准经度 120°E 经度修正）
    var solarHour = hour + (loc.lon - loc.tzMeridian) / 15.0;
    var hourAngleDeg = (solarHour - 12.0) * 15.0;
    var H = hourAngleDeg * DEG;

    // 局部地平坐标系 (East, North, Up) 精确无奇点公式
    var E = -Math.cos(delta) * Math.sin(H);
    var N = Math.cos(phi) * Math.sin(delta) - Math.sin(phi) * Math.cos(delta) * Math.cos(H);
    var U = Math.sin(phi) * Math.sin(delta) + Math.cos(phi) * Math.cos(delta) * Math.cos(H);

    var sinAlt = Math.max(-1, Math.min(1, U));
    var altRad = Math.asin(sinAlt);
    var altDeg = altRad * RAD;

    var azRad = Math.atan2(E, N);
    var azDeg = ((azRad * RAD) % 360 + 360) % 360;

    // 映射到 3D 引擎坐标系：+X = East, +Y = Up, +Z = South (-North)
    var len = Math.hypot(E, U, -N) || 1;
    var dirX = E / len;
    var dirY = U / len;
    var dirZ = -N / len;

    return {
      termId: term.id,
      termLabel: term.label,
      hour: hour,
      timeLabel: formatHour(hour),
      altitudeDeg: altDeg,
      azimuthDeg: azDeg,
      isDaylight: altDeg > 0.5,
      dirX: dirX,
      dirY: dirY,
      dirZ: dirZ,
      compassLabel: azimuthToCompass(azDeg),
    };
  }

  function azimuthToCompass(azDeg) {
    var dirs = ['正北', '东北偏北', '东北', '东偏北', '正东', '东偏南', '东南', '南偏东', '正南', '南偏西', '西南', '西偏南', '正西', '西偏北', '西北', '北偏西'];
    var idx = Math.round((((azDeg % 360) + 360) % 360) / 22.5) % 16;
    return dirs[idx];
  }

  /**
   * 射线-包围盒（Ray-AABB）相交检测（Slab Method）。
   * 返回命中距离 t (> 0.05) 或 null。
   */
  function rayIntersectsAABB(origin, dir, box) {
    var tMin = 0.05;
    var tMax = 400.0;
    var axes = [
      [origin[0], dir[0], box.x0, box.x1],
      [origin[1], dir[1], box.y0, box.y1],
      [origin[2], dir[2], box.z0, box.z1],
    ];
    for (var i = 0; i < 3; i++) {
      var o = axes[i][0];
      var d = axes[i][1];
      var b0 = axes[i][2];
      var b1 = axes[i][3];
      if (Math.abs(d) < 1e-7) {
        if (o < b0 || o > b1) return null;
      } else {
        var inv = 1 / d;
        var t1 = (b0 - o) * inv;
        var t2 = (b1 - o) * inv;
        if (t1 > t2) {
          var tmp = t1;
          t1 = t2;
          t2 = tmp;
        }
        if (t1 > tMin) tMin = t1;
        if (t2 < tMax) tMax = t2;
        if (tMin > tMax) return null;
      }
    }
    return tMin > 0.05 ? tMin : null;
  }

  function findOccludingBuilding(origin, sunDir, buildings) {
    var list = buildings || SURROUNDING_BUILDINGS;
    var closest = null;
    var closestT = Infinity;
    for (var i = 0; i < list.length; i++) {
      var b = list[i];
      if (!b.occludes) continue;
      var t = rayIntersectsAABB(origin, sunDir, b);
      if (t !== null && t < closestT) {
        closestT = t;
        closest = b;
      }
    }
    return closest;
  }

  function evaluateWindowProbe(probe, sunPos, buildings) {
    if (!sunPos.isDaylight) {
      return {
        id: probe.id,
        label: probe.label,
        shortLabel: probe.shortLabel,
        status: 'night',
        statusLabel: '未日出 / 已日落',
        blockerId: null,
        blockerLabel: null,
      };
    }

    var sunDir = [sunPos.dirX, sunPos.dirY, sunPos.dirZ];
    var anyFacing = false;
    var firstBlocker = null;

    for (var i = 0; i < probe.faces.length; i++) {
      var face = probe.faces[i];
      var ndot = face.normal[0] * sunDir[0] + face.normal[1] * sunDir[1] + face.normal[2] * sunDir[2];
      if (ndot <= 0.08) continue;
      anyFacing = true;
      var blocker = findOccludingBuilding(face.pos, sunDir, buildings);
      if (!blocker) {
        return {
          id: probe.id,
          label: probe.label,
          shortLabel: probe.shortLabel,
          status: 'direct',
          statusLabel: '阳光直射',
          blockerId: null,
          blockerLabel: null,
        };
      }
      if (!firstBlocker) firstBlocker = blocker;
    }

    if (anyFacing && firstBlocker) {
      return {
        id: probe.id,
        label: probe.label,
        shortLabel: probe.shortLabel,
        status: 'occluded',
        statusLabel: firstBlocker.occludeLabel || '周边楼体遮挡',
        blockerId: firstBlocker.id,
        blockerLabel: firstBlocker.shortLabel || firstBlocker.label,
      };
    }

    return {
      id: probe.id,
      label: probe.label,
      shortLabel: probe.shortLabel,
      status: 'diffuse',
      statusLabel: '太阳背向（漫射采光）',
      blockerId: null,
      blockerLabel: null,
    };
  }

  function evaluateSunlight(termId, hour, location) {
    var sun = computeSunPosition(termId, hour, location);
    var windows = [];
    for (var i = 0; i < WINDOW_PROBES.length; i++) {
      windows.push(evaluateWindowProbe(WINDOW_PROBES[i], sun, SURROUNDING_BUILDINGS));
    }
    var westSunAlert =
      termId === 'summer-solstice' &&
      sun.isDaylight &&
      sun.hour >= 14.5 &&
      sun.hour <= 18.5;

    return {
      sun: sun,
      windows: windows,
      westSunAlert: westSunAlert,
      disclaimer: '按北纬 30.26° 与顶层边套周边楼体示意模拟，实际日照以交房实地观测为准',
    };
  }

  /**
   * 计算给定节气的全天太阳轨迹采样点（每隔 15 分钟，仅含地平线以上时刻）
   */
  function computeSunPath(termId, location) {
    var pts = [];
    for (var m = 5 * 60; m <= 19 * 60 + 30; m += 15) {
      var hr = m / 60;
      var sp = computeSunPosition(termId, hr, location);
      if (sp.altitudeDeg >= 0) {
        pts.push(sp);
      }
    }
    return pts;
  }

  /**
   * 统计指定节气下各核心窗面的全天有效直射时段（15 分钟步进，alt >= 7° 且无楼体遮挡）
   */
  function computeDaySummary(termId, location) {
    var term = getTerm(termId);
    var windowStats = {};
    for (var wi = 0; wi < WINDOW_PROBES.length; wi++) {
      windowStats[WINDOW_PROBES[wi].id] = {
        id: WINDOW_PROBES[wi].id,
        label: WINDOW_PROBES[wi].label,
        shortLabel: WINDOW_PROBES[wi].shortLabel,
        directHours: [],
      };
    }

    var sunriseHour = null;
    var sunsetHour = null;
    for (var m = 4 * 60 + 45; m <= 19 * 60 + 30; m += 15) {
      var hr = m / 60;
      var sp = computeSunPosition(termId, hr, location);
      if (sp.isDaylight) {
        if (sunriseHour === null) sunriseHour = hr;
        sunsetHour = hr;
      }
      if (sp.altitudeDeg < EFFECTIVE_MIN_ALT_DEG) continue;
      for (var pi = 0; pi < WINDOW_PROBES.length; pi++) {
        var pr = WINDOW_PROBES[pi];
        var res = evaluateWindowProbe(pr, sp, SURROUNDING_BUILDINGS);
        if (res.status === 'direct') {
          windowStats[pr.id].directHours.push(hr);
        }
      }
    }

    function buildIntervals(hours) {
      if (!hours.length) return [];
      var out = [];
      var start = hours[0];
      var prev = hours[0];
      for (var i = 1; i < hours.length; i++) {
        if (hours[i] - prev <= 0.26) {
          prev = hours[i];
        } else {
          out.push({ start: start, end: prev, label: formatHour(start) + '–' + formatHour(prev) });
          start = hours[i];
          prev = hours[i];
        }
      }
      out.push({ start: start, end: prev, label: formatHour(start) + '–' + formatHour(prev) });
      return out;
    }

    var summaries = [];
    for (var si = 0; si < WINDOW_PROBES.length; si++) {
      var st = windowStats[WINDOW_PROBES[si].id];
      var intervals = buildIntervals(st.directHours);
      var totalHours = st.directHours.length > 0 ? Math.max(0.25, (st.directHours.length - 1) * 0.25) : 0;
      // 合并段长度累加更准确
      var sumH = 0;
      for (var ii = 0; ii < intervals.length; ii++) {
        sumH += Math.max(0.25, intervals[ii].end - intervals[ii].start);
      }
      if (intervals.length > 0) totalHours = sumH;
      summaries.push({
        id: st.id,
        label: st.label,
        shortLabel: st.shortLabel,
        intervals: intervals,
        rangeText: intervals.length ? intervals.map(function (iv) { return iv.label; }).join('、') : '漫射采光为主',
        totalHours: Number(totalHours.toFixed(2)),
      });
    }

    var noon = computeSunPosition(termId, 12.0, location);
    return {
      termId: term.id,
      termLabel: term.label,
      dateLabel: term.dateLabel,
      noonAltitudeDeg: Number(noon.altitudeDeg.toFixed(1)),
      sunriseLabel: sunriseHour !== null ? formatHour(sunriseHour) : '--:--',
      sunsetLabel: sunsetHour !== null ? formatHour(sunsetHour) : '--:--',
      windows: summaries,
    };
  }

  return {
    DEFAULT_LOCATION: DEFAULT_LOCATION,
    SOLAR_TERMS: SOLAR_TERMS,
    QUICK_HOURS: QUICK_HOURS,
    GROUND_Y: GROUND_Y,
    SURROUNDING_BUILDINGS: SURROUNDING_BUILDINGS,
    WINDOW_PROBES: WINDOW_PROBES,
    getTerm: getTerm,
    formatHour: formatHour,
    computeSunPosition: computeSunPosition,
    computeSunPath: computeSunPath,
    rayIntersectsAABB: rayIntersectsAABB,
    findOccludingBuilding: findOccludingBuilding,
    evaluateSunlight: evaluateSunlight,
    computeDaySummary: computeDaySummary,
  };
}

const _defaultSim = createSunlightSim();
export const DEFAULT_LOCATION = _defaultSim.DEFAULT_LOCATION;
export const SOLAR_TERMS = _defaultSim.SOLAR_TERMS;
export const QUICK_HOURS = _defaultSim.QUICK_HOURS;
export const GROUND_Y = _defaultSim.GROUND_Y;
export const SURROUNDING_BUILDINGS = _defaultSim.SURROUNDING_BUILDINGS;
export const WINDOW_PROBES = _defaultSim.WINDOW_PROBES;
export const getTerm = _defaultSim.getTerm;
export const formatHour = _defaultSim.formatHour;
export const computeSunPosition = _defaultSim.computeSunPosition;
export const computeSunPath = _defaultSim.computeSunPath;
export const rayIntersectsAABB = _defaultSim.rayIntersectsAABB;
export const findOccludingBuilding = _defaultSim.findOccludingBuilding;
export const evaluateSunlight = _defaultSim.evaluateSunlight;
export const computeDaySummary = _defaultSim.computeDaySummary;
