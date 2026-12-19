import { gymPose, BATH, K, PASSING, ovenPose, dishPosition, prepPosition, bathDoor, fridgeLeaves, kitchenBoxes, laundryDoor, homeObstacle, nearBox, sideX, slidingLeaves, washerPose } from './trial-layout.mjs';

/**
 * 同源套内空间模型几何数据 + Walk 第一人称碰撞滑墙 + 全天日夜光照曲线 + 2D 建筑蓝图 SVG 构造器。
 *
 * 坐标系（上北下南、左西右东，绝不翻转，单位：米）：
 *   X: 西 (0) -> 东 (11.56m)
 *   Z: 北 (0) -> 南 (13.22m)
 */

export const PLAN_BOUNDS = {
  minX: 0,
  maxX: 11.56,
  minZ: 0,
  maxZ: 13.22,
  widthM: 11.56,
  depthM: 13.22,
};

/** 室内可行走地板区块（12 块拼出完整真实套内轮廓） */
export const FLOOR_ZONES = [
  { id: 'bedroom-a', x0: 1.13, z0: 0.0, x1: 4.13, z1: 3.44, material: 'gymRubber' },
  { id: 'kitchen', x0: 4.13, z0: 0.72, x1: 6.68, z1: 3.44, material: 'tileBath' },
  { id: 'bath-wet', roomId: 'bath', x0: 6.68, z0: 0.72, x1: 8.43, z1: 2.52, material: 'tileBath' },
  { id: 'bath-dry', roomId: 'bath', x0: 6.68, z0: 2.52, x1: 8.43, z1: 3.44, material: 'tileLight' },
  { id: 'bedroom-b', x0: 8.43, z0: 1.72, x1: 11.56, z1: 5.13, material: 'walnutPlank' },
  { id: 'entry', x0: 1.13, z0: 5.55, x1: 2.85, z1: 7.04, material: 'tileLight' },
  { id: 'living', x0: 2.85, z0: 3.44, x1: 6.68, z1: 11.57, material: 'tileLight' },
  { id: 'hall-ne', roomId: 'living', x0: 6.68, z0: 3.44, x1: 8.43, z1: 5.13, material: 'tileLight' },
  { id: 'bedroom-d', x0: 0.0, z0: 7.58, x1: 2.95, z1: 11.57, material: 'tileLight' },
  { id: 'balcony', roomId: 'living', x0: 0.0, z0: 11.57, x1: 6.68, z1: 13.22, material: 'tileLight' },
  { id: 'master-bath', roomId: 'ensuite', x0: 6.68, z0: 5.13, x1: 10.43, z1: 6.98, material: 'tileBath' },
  { id: 'master', x0: 6.68, z0: 6.98, x1: 10.43, z1: 12.1, material: 'walnutPlank' },
];

/** Walk 漫游模式「直达房间 ▾」10 大瞬移锚点（yaw 为水平视角：0=+Z 南, Math.PI=-Z 北, Math.PI/2=+X 东, -Math.PI/2=-X 西） */
export const WALK_WAYPOINTS = [
  { id: 'living', label: '63㎡ 大横厅', x: 4.92, z: 11.75, yaw: -2.46, pitch: -0.02 },
  { id: 'dining', label: '餐厨水吧岛台', x: 6.05, z: 7.72, yaw: -2.68, pitch: -0.03 },
  { id: 'entry', label: '玄关入户', x: 2.05, z: 6.30, yaw: 1.38, pitch: -0.02 },
  { id: 'balcony', label: '南阳台与猫房', x: 4.20, z: 12.22, yaw: 1.52, pitch: -0.02 },
  { id: 'master-sleep', label: '主卧睡眠区', x: 9.42, z: 11.15, yaw: -2.62, pitch: -0.03 },
  { id: 'master-dress', label: '主卧北侧更衣梳妆', x: 7.55, z: 8.22, yaw: 1.18, pitch: -0.03 },
  { id: 'study', label: '北次卧书房客卧', x: 8.92, z: 4.02, yaw: 2.34, pitch: -0.04 },
  { id: 'gym', label: '卧室 A 力量健身房', x: 3.48, z: 2.82, yaw: -2.42, pitch: -0.03 },
  { id: 'ensuite', label: '主卫双盆与淋浴', x: 8.39, z: 6.57, yaw: 2.35, pitch: -0.31 },
  { id: 'bath-dry', label: '公卫干区', x: 7.68, z: 4.22, yaw: -3.02, pitch: -0.03 },
];

/**
 * 同源室内门洞尺寸与净宽台账（2D 蓝图、3D 建模、Walk 碰撞与自动化可达性体检共用）。
 */
export const DOORWAYS = [
  {
    id: 'door-bedroom-a',
    label: '卧室 A 力量健身房门洞',
    axis: 'x',
    x0: 3.10,
    z0: 3.32,
    x1: 4.00,
    z1: 3.46,
    netWidthM: 0.86,
    approach: { x0: 3.10, z0: 3.46, x1: 4.00, z1: 4.26 },
  },
  {
    id: 'door-kitchen',
    label: '中厨极窄黑框三联动门洞',
    axis: 'x',
    x0: 4.862,
    z0: 3.34,
    x1: 5.95,
    z1: 3.48,
    netWidthM: 1.088,
    approach: { x0: 4.862, z0: 3.48, x1: 5.95, z1: 4.30 },
  },
  {
    id: 'door-bath-wet',
    label: '公卫干湿分离玻璃门洞',
    axis: 'x',
    x0: 7.55,
    z0: 2.46,
    x1: 8.36,
    z1: 2.56,
    netWidthM: 0.81,
    approach: { x0: 7.55, z0: 2.56, x1: 8.36, z1: 3.36 },
  },
  {
    id: 'door-bedroom-b',
    label: '北次卧 B 书房客卧门洞',
    axis: 'z',
    x0: 8.36,
    z0: 3.56,
    x1: 8.50,
    z1: 4.46,
    netWidthM: 0.86,
    approach: { x0: 7.56, z0: 3.56, x1: 8.36, z1: 4.46 },
  },
  {
    id: 'door-master-entry',
    label: '主卧套房西北入口门洞',
    axis: 'z',
    x0: 6.60,
    z0: 7.10,
    x1: 6.75,
    z1: 7.98,
    netWidthM: 0.86,
    approach: { x0: 5.80, z0: 7.10, x1: 6.60, z1: 7.98 },
  },
  {
    id: 'door-master-bath',
    label: '主卫入口门洞',
    axis: 'x',
    x0: 7.26,
    z0: 6.91,
    x1: 8.16,
    z1: 7.05,
    netWidthM: 0.86,
    approach: { x0: 7.26, z0: 7.05, x1: 8.16, z1: 7.85 },
  },
  {
    id: 'door-master-flex',
    label: '主卧更衣区至睡眠区柔性隔断通行口',
    axis: 'x',
    x0: 8.31,
    z0: 8.84,
    x1: 9.77,
    z1: 8.94,
    netWidthM: 1.46,
    approach: { x0: 8.31, z0: 8.94, x1: 9.77, z1: 9.42 },
  },
];

/** 餐厅西墙咖啡水吧餐边柜实测落位（北端退让至 z=4.26，在卧室 A 门洞正前方留足 0.80m×0.90m 净空落脚区，深 0.48m） */
export const COFFEE_BAR_BOX = {
  id: 'furn-coffee-bar',
  x0: 2.97,
  z0: 4.26,
  x1: 3.45,
  z1: 5.60,
};

/**
 * 实心墙体碰撞盒（保留所有门洞净宽，确保漫游模式既不穿墙又能顺畅步入每个房间）。
 * 注：主卧入口门（x=6.68, z=7.10..7.98）、卧室 A 门（x=3.10..4.00, z=3.38）、
 * 卧室 B 门（x=8.43, z=3.56..4.46）、主卫门（x=7.26..8.16, z=6.98）、
 * 中厨三联动口（x=4.20..5.96, z=3.42）、公卫玻璃门（x=7.55..8.36, z=2.50）均留空通行。
 */
export const COLLISION_WALLS = [
  // 外墙
  { id: 'ext-n-a', x0: 1.13, z0: 0.0, x1: 4.13, z1: 0.18 },
  { id: 'ext-w-a', x0: 1.13, z0: 0.0, x1: 1.31, z1: 3.44 },
  { id: 'ext-n-kb', x0: 4.13, z0: 0.72, x1: 8.43, z1: 0.90 },
  { id: 'ext-e-b1', x0: 8.27, z0: 0.72, x1: 8.45, z1: 1.88 },
  { id: 'ext-n-b', x0: 8.43, z0: 1.72, x1: 11.56, z1: 1.90 },
  { id: 'ext-e-b2', x0: 11.38, z0: 1.72, x1: 11.56, z1: 5.13 },
  { id: 'ext-s-b-over', x0: 10.43, z0: 4.95, x1: 11.56, z1: 5.15 },
  { id: 'ext-e-master', x0: 10.25, z0: 5.13, x1: 10.43, z1: 12.10 },
  { id: 'ext-s-master', x0: 6.68, z0: 11.92, x1: 10.43, z1: 12.10 },
  { id: 'ext-s-a', x0: 1.13, z0: 3.28, x1: 2.96, z1: 3.46 },
  { id: 'ext-w-dining', x0: 2.80, z0: 3.44, x1: 2.98, z1: 5.61 },
  { id: 'ext-n-entry', x0: 1.13, z0: 5.45, x1: 2.96, z1: 5.62 },
  { id: 'ext-w-entry', x0: 1.13, z0: 5.55, x1: 1.31, z1: 7.08 },
  { id: 'ext-s-entry', x0: 1.13, z0: 6.94, x1: 2.85, z1: 7.12 },
  { id: 'ext-w-entry-d', x0: 1.13, z0: 7.08, x1: 1.31, z1: 7.48 },
  { id: 'ext-w-d-corner', x0: 0.0, z0: 7.46, x1: 1.31, z1: 7.64 },
  { id: 'ext-w-d', x0: 0.0, z0: 7.58, x1: 0.18, z1: 13.22 },
  { id: 'ext-s-bal', x0: 0.0, z0: 13.04, x1: 6.68, z1: 13.22 },
  { id: 'ext-e-bal', x0: 6.54, z0: 11.57, x1: 6.72, z1: 13.22 },

  // 内隔墙（门洞处断开）
  { id: 'int-a-s-left', x0: 2.95, z0: 3.32, x1: 3.10, z1: 3.46 },
  { id: 'int-a-s-right', x0: 4.00, z0: 3.32, x1: 4.19, z1: 3.46 },
  { id: 'int-a-k', x0: 4.06, z0: 0.16, x1: 4.20, z1: 3.44 },
  { id: 'int-k-bath', x0: 6.60, z0: 0.84, x1: 6.75, z1: 3.44 },
  { id: 'int-k-s-east', x0: 5.96, z0: 3.34, x1: 6.70, z1: 3.48 },
  { id: 'int-bath-b-n', x0: 8.36, z0: 1.72, x1: 8.50, z1: 3.56 },
  { id: 'int-bath-b-s', x0: 8.36, z0: 4.46, x1: 8.50, z1: 5.13 },
  { id: 'int-bath-split', x0: 6.74, z0: 2.46, x1: 7.55, z1: 2.56 },
  { id: 'int-mbath-n', x0: 6.68, z0: 5.06, x1: 10.43, z1: 5.20 },
  { id: 'int-mbath-s-w', x0: 6.74, z0: 6.91, x1: 7.26, z1: 7.05 },
  { id: 'int-mbath-s-e', x0: 8.16, z0: 6.91, x1: 10.27, z1: 7.05 },
  { id: 'int-master-w-n', x0: 6.60, z0: 5.13, x1: 6.75, z1: 7.10 },
  { id: 'int-master-w-s', x0: 6.60, z0: 7.98, x1: 6.75, z1: 11.96 },
];

export function isPointInsideFloorZones(x, z, margin = 0.08) {
  for (let i = 0; i < FLOOR_ZONES.length; i++) {
    const f = FLOOR_ZONES[i];
    if (x >= f.x0 - margin && x <= f.x1 + margin && z >= f.z0 - margin && z <= f.z1 + margin) {
      return true;
    }
  }
  return false;
}

function collidesWithAnyWall(x, z, radius, walls) {
  for (let i = 0; i < walls.length; i++) {
    const w = walls[i];
    const cx = Math.max(w.x0, Math.min(w.x1, x));
    const cz = Math.max(w.z0, Math.min(w.z1, z));
    const dx = x - cx;
    const dz = z - cz;
    if (dx * dx + dz * dz < radius * radius) {
      return true;
    }
  }
  return false;
}

/** 北次卧 B 折叠沙发床展开成 1.50m×2.00m 客床时的碰撞盒（与西门扇、北桌、西桌、南墙换季柜零穿模） */
export const SOFA_BED_OPEN_BOX = {
  id: 'opt-sofabed-open',
  x0: 9.34,
  z0: 2.92,
  x1: 11.35,
  z1: 4.46,
};

// Temporary chair positions along the hall wall, outside the bedroom door approach.
export const GUEST_CHAIRS = [7.10, 7.82].map(x => ({ x, z: 4.76, radius: 0.22 }));

/**
 * 全屋非厨房实体家具碰撞盒（与 2D 蓝图和 3D 引擎 100% 同源，开启家具展示时防穿模、无空气墙）。
 * 注：厨房及餐岛/咖啡水吧碰撞由 kitchen-simulation.mjs（引用同源 COFFEE_BAR_BOX）联合处理。
 */
export const FURNITURE_OBSTACLES = [
  // 客厅大横厅 + 卧室 D 电竞区
  { id: 'furn-tv-console', x0: 6.14, z0: 8.15, x1: 6.55, z1: 11.05 },
  { id: 'furn-sofa', x0: 3.02, z0: 8.18, x1: 4.04, z1: 10.82 },
  { id: 'furn-coffee-table', x0: 4.64, z0: 9.00, x1: 5.48, z1: 9.84 },
  { id: 'furn-side-table', x0: 4.56, z0: 9.72, x1: 5.04, z1: 10.20 },
  { id: 'furn-esports-desk', x0: 2.20, z0: 8.24, x1: 3.00, z1: 10.76 },
  { id: 'furn-west-storage', x0: 0.2, z0: 7.68, x1: 0.716, z1: 11.36 },
  // 南阳台三段
  { id: 'furn-balcony-utility', x0: 0.20, z0: 11.60, x1: 0.84, z1: 12.92 },
  { id: 'furn-treadmill', x0: 2.13, z0: 11.87, x1: 3.89, z1: 12.75 },
  { id: 'furn-cat-room', x0: 5.92, z0: 11.66, x1: 6.40, z1: 12.14 },
  { id: 'furn-cat-north', x0: 5.36, z0: 11.55, x1: 6.45, z1: 11.59 },
  { id: 'furn-cat-west', x0: 5.36, z0: 12.22, x1: 5.395, z1: 13.00 },
  { id: 'furn-cat-shelves', x0: 6.12, z0: 12.12, x1: 6.52, z1: 12.92 },
  { id: 'furn-cat-bowl', x0: 5.635, z0: 12.625, x1: 5.865, z1: 12.855 },
  // 独立玄关
  { id: 'furn-entry-shoe', x0: 2.36, z0: 5.62, x1: 2.8, z1: 5.94 },
  { id: 'furn-entry-bench', x0: 1.86, z0: 6.64, x1: 2.32, z1: 6.94 },
  // 卧室 A 力量健身房
  { id: 'furn-gym-rack', x0: 2.13, z0: 0.42, x1: 3.23, z1: 1.46 },
  { id: 'furn-gym-bar', x0: 1.84, z0: 1.12, x1: 3.52, z1: 1.53 },
  { id: 'furn-gym-plates', x0: 1.84, z0: 0.42, x1: 3.52, z1: 0.88 },
  { id: 'furn-gym-mirror', x0: 4, z0: 0.58, x1: 4.06, z1: 2.65 },
  { id: 'furn-gym-dumbbells', x0: 1.34, z0: 2.02, x1: 1.78, z1: 3.12 },
  { id: 'furn-gym-screen', x0: 3.69, z0: 2.00, x1: 3.99, z1: 2.30 },
  // 卧室 B 书房客卧
  { id: 'furn-study-desk-n', x0: 9.15, z0: 1.92, x1: 10.75, z1: 2.58 },
  { id: 'furn-study-desk-w', x0: 8.51, z0: 1.92, x1: 9.15, z1: 3.32 },
  { id: 'furn-study-bookshelf', x0: 10.77, z0: 1.92, x1: 11.35, z1: 2.25 },
  { id: 'furn-study-wardrobe', x0: 8.51, z0: 4.50, x1: 9.69, z1: 5.06 },
  { id: 'furn-study-sofabed-folded', x0: 10.45, z0: 2.93, x1: 11.35, z1: 4.47, foldedOnly: true },
  { id: 'furn-study-chair-n', x0: 9.95, z0: 2.64, x1: 10.39, z1: 3.08, foldedOnly: true },
  { id: 'furn-study-chair-w', x0: 9.18, z0: 2.74, x1: 9.62, z1: 3.18, foldedOnly: true },
  // 公卫干湿分离
  { id: 'furn-bath-vanity', x0: 6.76, z0: 2.6, x1: 7.21, z1: 3.36 },
  { id: 'furn-bath-toilet', x0: 6.78, z0: 1.78, x1: 7.43, z1: 2.16 },
  { id: 'furn-bath-shower-rail', x0: 8.13, z0: 1.15, x1: 8.23, z1: 1.57 },
  { id: 'furn-bath-shower-shelf', x0: 7.49, z0: 0.93, x1: 7.75, z1: 1.055 },
  { id: 'furn-bath-shower-glass', x0: 7.44, z0: 0.92, x1: 7.49, z1: 1.64 },
  // 主卫双台盆
  { id: 'furn-mbath-vanity', ...BATH.basin, trialOnly: true },
  { id: 'furn-mbath-toilet', ...BATH.wc, trialOnly: true },
  { id: 'furn-mbath-shower-glass', ...BATH.screen, trialOnly: true },
  // 主卧方案 B（更衣区 + 柔性隔断玻璃段 + 睡眠区）
  { id: 'furn-master-wardrobe', x0: 8.20, z0: 7.05, x1: 10.22, z1: 7.62 },
  { id: 'furn-master-vanity', x0: 9.77, z0: 7.72, x1: 10.22, z1: 8.76 },
  { id: 'furn-master-flex-partition', x0: 6.74, z0: 8.84, x1: 8.31, z1: 8.94 },
  { id: 'furn-master-bed', x0: 6.86, z0: 9.42, x1: 8.80, z1: 11.22 },
  { id: 'furn-master-nightstand-n', x0: 6.86, z0: 9.00, x1: 7.24, z1: 9.38 },
  { id: 'furn-master-nightstand-s', x0: 6.86, z0: 11.26, x1: 7.24, z1: 11.66 },
  { id: 'furn-master-bay-s', x0: 7.46, z0: 11.55, x1: 10.43, z1: 12.10 },
];

/** 检测玩家圆盘是否与任意非厨房实体家具碰撞（返回命中的家具 id 或 null） */
const originalBath = [
  { id: 'furn-mbath-vanity', x0: 6.84, z0: 5.20, x1: 8.62, z1: 5.74 },
  { id: 'furn-mbath-toilet', x0: 8.76, z0: 6.46, x1: 9.22, z1: 6.88 },
  { id: 'furn-mbath-shower-glass', x0: 9.38, z0: 5.20, x1: 9.43, z1: 6.32 },
];

export function collidesWithFurniture(x, z, radius = 0.22, opts = {}) {
  const sofaBedOpen = !!opts.sofaBedOpen;
  const moving = homeObstacle(x, z, radius, opts.pose || { cat: 0 });
  if (moving) return moving;
  if (sofaBedOpen && GUEST_CHAIRS.some(c => Math.hypot(c.x - x, c.z - z) < c.radius + radius)) return 'guest-chair';
  if (opts.original) {
    const hit = originalBath.find(b => nearBox(x, z, radius, b));
    if (hit) return hit.id;
  }
  for (let i = 0; i < FURNITURE_OBSTACLES.length; i++) {
    const b = FURNITURE_OBSTACLES[i];
    if ((b.foldedOnly && sofaBedOpen) || (b.trialOnly && opts.original)) continue;
    const cx = Math.max(b.x0, Math.min(b.x1, x));
    const cz = Math.max(b.z0, Math.min(b.z1, z));
    const dx = x - cx;
    const dz = z - cz;
    if (dx * dx + dz * dz < radius * radius) {
      return b.id;
    }
  }
  return null;
}

/**
 * 第一人称 Walk 碰撞检测与沿墙顺滑滑行（纯函数，可独立单测）。
 */
export function resolveWalkMovement(pos, dx, dz, opts = {}) {
  const radius = opts.radius !== undefined ? opts.radius : 0.22;
  const glassDoorClosed = !!opts.glassDoorClosed;
  const sofaBedOpen = !!opts.sofaBedOpen;
  let walls = COLLISION_WALLS;
  if (glassDoorClosed || sofaBedOpen) {
    walls = COLLISION_WALLS.slice();
    if (glassDoorClosed) {
      walls.push({ id: 'opt-glass-door', x0: 2.90, z0: 7.60, x1: 3.02, z1: 11.54 });
    }
    if (sofaBedOpen) {
      walls.push(SOFA_BED_OPEN_BOX);
    }
  }

  function free(x, z) {
    return isPointInsideFloorZones(x, z, 0.02) && !collidesWithAnyWall(x, z, radius, walls)
      && !opts.obstacle?.(x, z, radius);
  }
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.12));
  const sx = dx / steps;
  const sz = dz / steps;

  let x = pos.x;
  let z = pos.z;
  let hitX = false;
  let hitZ = false;

  for (let s = 0; s < steps; s++) {
    const tryX = x + sx;
    if (free(tryX, z)) {
      x = tryX;
    } else if (Math.abs(sx) > 1e-6) {
      hitX = true;
    }

    const tryZ = z + sz;
    if (free(x, tryZ)) {
      z = tryZ;
    } else if (Math.abs(sz) > 1e-6) {
      hitZ = true;
    }
  }

  return { x, z, hitX, hitZ, collided: hitX || hitZ };
}

/**
 * 全天候日夜光照与天空参数计算（06:00 – 21:00，驱动 3D / 室内 / 漫游 / 日照 统一光影）。
 */
export function computeLightingProfile(hour, mode = '3d', sunAltDeg = null) {
  const h = Math.max(6, Math.min(21, Number.isFinite(hour) ? hour : 10.5));
  const isInteriorLike = mode === 'interior' || mode === 'walk';

  // Estimate solar altitude if caller did not supply astronomical sunAltDeg
  const alt = sunAltDeg !== null
    ? sunAltDeg
    : Math.max(-18, Math.sin(((h - 6.2) / 12.6) * Math.PI) * 58);

  // Indoor 3500K warm lamp factor: gentle fill in daytime interior, strong rich warm glow 17:00..21:00
  let lampFactor = 0;
  if (h >= 19.2) {
    lampFactor = 1.0;
  } else if (h >= 16.8) {
    const t = (h - 16.8) / (19.2 - 16.8);
    lampFactor = t * t * (3 - 2 * t); // smoothstep 0 -> 1
  } else if (h <= 7.2) {
    const t = Math.max(0, (7.2 - h) / 1.2);
    lampFactor = t * 0.65;
  } else {
    lampFactor = isInteriorLike ? 0.28 : 0.08;
  }

  // Phase classification
  let phase = 'day';
  if (h < 7.5) phase = 'dawn';
  else if (h >= 19.6) phase = 'night';
  else if (h >= 17.2) phase = 'dusk';

  // Sky dome colors (zenith, horizon, ground) + studio backdrop
  let skyZenith = '#8BC0EC';
  let skyHorizon = '#F5F2EC';
  let skyGlow = '#FFF7E8';
  let sunColor = '#FFF9F0';
  let sunIntensity = 2.18;
  let hemiSky = '#FFFFFF';
  let hemiGround = '#E2DBD0';
  let hemiIntensity = 1.24;
  let ambientIntensity = 0.26;
  let fillIntensity = 0.68;
  let exposure = 1.15;

  if (phase === 'dawn') {
    const t = Math.max(0, Math.min(1, (h - 6.0) / 1.5));
    skyZenith = t < 0.5 ? '#6A83AD' : '#7FA3CE';
    skyHorizon = '#F5D6BE';
    skyGlow = '#FFDCBA';
    sunColor = '#FFD4A8';
    sunIntensity = 1.05 + t * 0.95;
    hemiSky = '#F8ECE2';
    hemiGround = '#C6B8A8';
    hemiIntensity = 0.88 + t * 0.24;
    ambientIntensity = 0.24;
    fillIntensity = 0.52;
    exposure = 1.08 + t * 0.05;
  } else if (phase === 'dusk') {
    const t = Math.max(0, Math.min(1, (h - 17.2) / 2.4)); // 0 at 17:12 -> 1 at 19:36
    // Smooth golden hour -> luminous twilight dusk (19:00 = warm welcoming interior with ZERO black corners!)
    skyZenith = t < 0.45 ? '#667EAB' : '#3C4E74';
    skyHorizon = t < 0.45 ? '#F0BA92' : '#D2A298';
    skyGlow = t < 0.55 ? '#F9C492' : '#E8B090';
    sunColor = '#FFB97E';
    sunIntensity = Math.max(0.32, 1.58 * (1 - t * 0.78));
    hemiSky = isInteriorLike ? '#F2DFC8' : (t < 0.5 ? '#CFCBD8' : '#7A86A6');
    hemiGround = isInteriorLike ? '#C4AF98' : '#8A7664';
    hemiIntensity = isInteriorLike ? Math.max(0.76, 1.02 - t * 0.24) : Math.max(0.56, 0.86 - t * 0.28);
    ambientIntensity = isInteriorLike ? 0.34 : 0.24;
    fillIntensity = isInteriorLike ? 0.54 : 0.36;
    exposure = isInteriorLike ? 1.14 - t * 0.02 : 1.08 - t * 0.06;
  } else if (phase === 'night') {
    skyZenith = '#1B253D';
    skyHorizon = '#364668';
    skyGlow = '#485A82';
    sunColor = '#8CA4D4';
    sunIntensity = 0.16;
    hemiSky = isInteriorLike ? '#E6D0B4' : '#4E6086';
    hemiGround = isInteriorLike ? '#A8937E' : '#6A5848';
    hemiIntensity = isInteriorLike ? 0.64 : 0.42;
    ambientIntensity = isInteriorLike ? 0.30 : 0.20;
    fillIntensity = isInteriorLike ? 0.44 : 0.26;
    exposure = isInteriorLike ? 1.08 : 0.98;
  } else {
    // Crisp bright daytime (07:30 - 17:12) — airy, high-luminance daylight matching real-world walkthrough
    const noonProx = Math.max(0, 1 - Math.abs(h - 12.5) / 5.0);
    sunIntensity = 1.92 + noonProx * 0.48;
    hemiIntensity = isInteriorLike ? 1.28 + noonProx * 0.14 : 1.16 + noonProx * 0.14;
    ambientIntensity = isInteriorLike ? 0.30 : 0.24;
    fillIntensity = isInteriorLike ? 0.74 : 0.62;
    exposure = isInteriorLike ? 1.16 : 1.13;
  }

  // Override if real astronomical sun is below horizon in sunlight mode
  if (mode === 'sunlight' && alt <= 0) {
    sunIntensity = 0.10;
    lampFactor = Math.max(lampFactor, 0.85);
  }

  return {
    hour: h,
    phase,
    altitudeDeg: alt,
    lampFactor,
    emissiveBoost: 0.42 + lampFactor * 2.28,
    pointLightIntensity: lampFactor * (isInteriorLike ? 1.85 : 1.08),
    skyZenith,
    skyHorizon,
    skyGlow,
    sunColor,
    sunIntensity,
    hemiSky,
    hemiGround,
    hemiIntensity,
    ambientIntensity,
    fillIntensity,
    exposure,
    useStudioBackdrop: mode === '3d' && phase === 'day',
  };
}

/**
 * 2D 建筑施工风蓝图 SVG DOM 构造器（零 innerHTML，React 与加密静态站 100% 复用）。
 * 严格遵循套内实测几何（上北下南左西右东，绝不翻转）。
 */
export const BLUEPRINT_SPEC = {
  viewBoxW: 1020,
  viewBoxH: 860,
  scale: 55, // 1m = 55 SVG units (fills ~85% of viewport height cleanly)
  originX: 206,
  originY: 68,
};

export function createBlueprintSvgElement(doc, opts = {}) {
  const { west = false, original = false, pose = {} } = opts;
  const showFurniture = opts.showFurniture !== false;
  const showDimensions = opts.showDimensions !== false;
  const glassDoor = !!opts.glassDoor;
  const sofaBedOpen = !!opts.sofaBedOpen;
  const NS = 'http://www.w3.org/2000/svg';

  const S = BLUEPRINT_SPEC.scale;
  const OX = BLUEPRINT_SPEC.originX;
  const OY = BLUEPRINT_SPEC.originY;
  const px = (x) => +(OX + x * S).toFixed(2);
  const pz = (z) => +(OY + z * S).toFixed(2);
  const len = (m) => +(m * S).toFixed(2);

  function el(tag, attrs, parent) {
    const node = doc.createElementNS(NS, tag);
    if (attrs) {
      const keys = Object.keys(attrs);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        if (attrs[k] !== undefined && attrs[k] !== null) {
          node.setAttribute(k, String(attrs[k]));
        }
      }
    }
    if (parent) parent.appendChild(node);
    return node;
  }

  function textNode(parent, x, y, content, attrs = {}) {
    const t = el(
      'text',
      {
        x,
        y,
        'font-family': '"PingFang SC","Hiragino Sans GB","Noto Sans SC",-apple-system,system-ui,sans-serif',
        'text-anchor': 'middle',
        'dominant-baseline': 'central',
        ...attrs,
      },
      parent,
    );
    t.textContent = content;
    return t;
  }

  const svg = el('svg', {
    viewBox: `0 0 ${BLUEPRINT_SPEC.viewBoxW} ${BLUEPRINT_SPEC.viewBoxH}`,
    xmlns: NS,
    width: '100%',
    height: '100%',
    'data-blueprint-svg': 'true',
    style: 'display:block;width:100%;height:100%;background:#FFFFFF;',
  });

  // Subtle architectural paper background
  el('rect', { x: 0, y: 0, width: BLUEPRINT_SPEC.viewBoxW, height: BLUEPRINT_SPEC.viewBoxH, fill: '#FFFFFF' }, svg);

  // Layer groups
  const gFloor = el('g', { id: 'bp-floors' }, svg);
  const gFurn = el('g', { id: 'bp-furniture', opacity: showFurniture ? '1' : '0' }, svg);
  const gWalls = el('g', { id: 'bp-walls' }, svg);
  const gOpenings = el('g', { id: 'bp-openings' }, svg);
  const gLabels = el('g', { id: 'bp-labels' }, svg);
  const gDims = el('g', { id: 'bp-dimensions' }, svg);
  const gChrome = el('g', { id: 'bp-chrome' }, svg);

  // 1) Subtle room floor fills + delicate flooring hatch
  for (let i = 0; i < FLOOR_ZONES.length; i++) {
    const f = FLOOR_ZONES[i];
    const fill =
      f.material === 'gymRubber'
        ? '#F6F6F5'
        : f.material === 'walnutPlank'
          ? '#FDFBF8'
          : f.material === 'tileBath'
            ? '#F8F9FA'
            : '#FFFFFF';
    el(
      'rect',
      {
        x: px(f.x0),
        y: pz(f.z0),
        width: len(f.x1 - f.x0),
        height: len(f.z1 - f.z0),
        fill,
      },
      gFloor,
    );
    // Subtle wood plank lines for Balcony/Master/Bedroom B
    if (f.id === 'balcony') {
      for (let gx = f.x0 + 0.45; gx < f.x1 - 0.1; gx += 0.45) {
        el(
          'line',
          {
            x1: px(gx),
            y1: pz(f.z0),
            x2: px(gx),
            y2: pz(f.z1),
            stroke: '#ECEAE6',
            'stroke-width': 0.7,
          },
          gFloor,
        );
      }
    }
  }

  // 2) Architectural fine-line furniture symbols (matching 100% of our 10 finalized rooms)
  if (showFurniture) {
    const fStroke = '#6E6B66';
    const fThin = '#9B968F';
    const fFill = '#FFFFFF';
    const fSoft = '#F9F8F6';

    const fRect = (x0, z0, x1, z1, opts = {}) =>
      el(
        'rect',
        {
          x: px(x0),
          y: pz(z0),
          width: len(x1 - x0),
          height: len(z1 - z0),
          fill: opts.fill || fFill,
          stroke: opts.stroke || fStroke,
          'stroke-width': opts.sw || 0.9,
          rx: opts.rx || 0,
          'stroke-dasharray': opts.dash || undefined,
          transform: opts.transform || undefined,
        },
        gFurn,
      );

    const fCircle = (cx, cz, r, opts = {}) =>
      el(
        'circle',
        {
          cx: px(cx),
          cy: pz(cz),
          r: len(r),
          fill: opts.fill || fFill,
          stroke: opts.stroke || fStroke,
          'stroke-width': opts.sw || 0.85,
        },
        gFurn,
      );

    const fLine = (x0, z0, x1, z1, opts = {}) =>
      el(
        'line',
        {
          x1: px(x0),
          y1: pz(z0),
          x2: px(x1),
          y2: pz(z1),
          stroke: opts.stroke || fThin,
          'stroke-width': opts.sw || 0.75,
          'stroke-dasharray': opts.dash || undefined,
        },
        gFurn,
      );

    // Plant architectural star symbol
    const drawPlant = (cx, cz, r = 0.24) => {
      const g = el('g', { stroke: fStroke, 'stroke-width': 0.75, fill: '#FFFFFF' }, gFurn);
      const pts = 7;
      for (let k = 0; k < pts; k++) {
        const a = (k / pts) * Math.PI * 2;
        const a1 = a - 0.24;
        const a2 = a + 0.24;
        const x1 = px(cx + Math.cos(a) * r);
        const y1 = pz(cz + Math.sin(a) * r);
        const cx1 = px(cx + Math.cos(a1) * r * 0.55);
        const cy1 = pz(cz + Math.sin(a1) * r * 0.55);
        const cx2 = px(cx + Math.cos(a2) * r * 0.55);
        const cy2 = pz(cz + Math.sin(a2) * r * 0.55);
        el('path', { d: `M ${px(cx)} ${pz(cz)} Q ${cx1} ${cy1} ${x1} ${y1} Q ${cx2} ${cy2} ${px(cx)} ${pz(cz)}` }, g);
      }
      el('circle', { cx: px(cx), cy: pz(cz), r: 2.2, fill: '#FFFFFF', stroke: fStroke, 'stroke-width': 0.7 }, g);
    };

    // Wardrobe architectural hanger hatch
    const drawWardrobe = (x0, z0, x1, z1, horizontal = true) => {
      fRect(x0, z0, x1, z1, { fill: fSoft });
      if (horizontal) {
        const midZ = (z0 + z1) * 0.5;
        fLine(x0 + 0.08, midZ, x1 - 0.08, midZ, { stroke: fThin, sw: 0.7 });
        for (let hx = x0 + 0.16; hx < x1 - 0.1; hx += 0.18) {
          fLine(hx, z0 + 0.1, hx + 0.04, z1 - 0.1, { stroke: '#BDB8B0', sw: 0.65 });
        }
      } else {
        const midX = (x0 + x1) * 0.5;
        fLine(midX, z0 + 0.08, midX, z1 - 0.08, { stroke: fThin, sw: 0.7 });
        for (let hz = z0 + 0.16; hz < z1 - 0.1; hz += 0.18) {
          fLine(x0 + 0.1, hz, x1 - 0.1, hz + 0.04, { stroke: '#BDB8B0', sw: 0.65 });
        }
      }
    };

    // --- 63㎡ 大横厅 + 卧室 D 沙发背电竞区 ---
    // Living rug
    fRect(3.25, 8.0, 5.85, 11.05, { fill: 'none', stroke: '#D5D1CA', sw: 0.8 });
    // Modular sofa (facing east)
    fRect(3.04, 8.18, 4.06, 10.82, { rx: 3 });
    fRect(3.04, 8.18, 3.30, 10.82, { fill: fSoft, rx: 2 }); // backrest
    fLine(3.30, 9.06, 4.06, 9.06);
    fLine(3.30, 9.94, 4.06, 9.94);
    fRect(3.04, 8.18, 4.02, 8.40, { fill: fSoft, rx: 2 }); // north arm
    fRect(3.04, 10.60, 4.02, 10.82, { fill: fSoft, rx: 2 }); // south arm
    // Dual rounded coffee tables
    fCircle(5.05, 9.42, 0.44);
    fCircle(4.82, 9.98, 0.25);
    // East TV console + TV line
    fRect(6.14, 8.15, 6.55, 11.05, { fill: fSoft });
    fLine(6.48, 8.70, 6.48, 10.55, { stroke: '#1F1E1C', sw: 2.2 });
    // Behind-sofa 2.5m esports desk + dual monitors + 2 chairs
    fRect(2.20, 8.24, 3.00, 10.76, { fill: fSoft });
    fLine(2.78, 8.58, 2.78, 9.22, { stroke: '#3E3B37', sw: 1.5 });
    fLine(2.78, 9.72, 2.78, 10.36, { stroke: '#3E3B37', sw: 1.5 });
    for (const z of [8.91, 10.03]) fCircle(pose.chairs ? 1.41 : 1.76, z, 0.22);
    // West 3.68m full-height storage cabinet
    drawWardrobe(0.20, 7.68, 0.716, 11.36, false);
    for (const z of [7.69, 10.21]) {
      const start = z + (pose.storage ? 0.02 : 0.57);
      fLine(0.716, start, 0.716, start + 0.57, { sw: 2, stroke: '#426577' });
    }
    // Living & balcony accent plants
    drawPlant(5.78, 8.06, 0.22);
    drawPlant(0.96, 11.08, 0.22);

    // --- 封后南阳台三段式 ---
    // West utility (washer/dryer + sink)
    fRect(0.18, 11.60, 0.84, 12.28, { fill: fSoft });
    fCircle(0.51, 11.94, 0.22, { stroke: fThin });
    fRect(0.18, 12.28, 0.84, 12.92, { fill: fSoft });
    fRect(0.28, 12.38, 0.74, 12.82, { rx: 2 });
    const laundry = laundryDoor(pose.laundry || 0);
    fLine(0.86, 11.73, laundry.x, laundry.z, { sw: 2, stroke: '#426577' });
    fRect(2.13, 11.87, 3.89, 12.75, { rx: 3, fill: fSoft });
    fRect(3.49, 12.01, 3.77, 12.61, { rx: 2 });
    // East glass cat room (1.20m x 1.65m)
    fRect(5.36, 11.55, 6.52, 13.00, { fill: '#FCFBF9', stroke: '#3E3B37', sw: 1.1 });
    fRect(5.92, 11.66, 6.44, 12.14, { rx: 2 });
    if (pose.cat) fLine(5.36, 11.59, 5.36, 12.22, { stroke: '#fff', sw: 3 });
    const catOffset = pose.cat ? 0.65 : 0;
    fLine(5.34, 11.59 + catOffset, 5.34, 12.22 + catOffset, { sw: 1.6, stroke: '#426577' });
    fCircle(5.75, 12.74, 0.115);
    fRect(6.10, 12.56, 6.46, 12.92);

    // --- 餐厨方案 A（西墙咖啡水吧退让避开卧室 A 门洞 + 居中 2.30m 餐岛一体） ---
    fRect(COFFEE_BAR_BOX.x0, COFFEE_BAR_BOX.z0, COFFEE_BAR_BOX.x1, COFFEE_BAR_BOX.z1, { fill: fSoft }); // coffee bar
    fRect(3.06, 4.34, 3.38, 4.70, { rx: 1.5 }); // espresso machine
    fRect(3.08, 5.10, 3.38, 5.44, { rx: 2 }); // dry tray
    // Island (0.85x0.85) + Dining table (1.45x0.85)
    fRect(4.66, 4.50, 5.55, 5.39, { fill: fSoft });
    if (pose.oven) fRect(4.84, ovenPose(1).z, 5.37, 4.50, { fill: '#dcecf4', stroke: '#426577' });
    fRect(4.68, 5.37, 5.53, 6.82, { rx: 3 });
    for (const czChair of [5.56, 6.22]) {
      fRect(4.24, czChair, 4.64, czChair + 0.42, { rx: 3 });
      fRect(5.57, czChair, 5.97, czChair + 0.42, { rx: 3 });
    }

    // Switch equipment only. No wall, window or sliding track changes sides.
    const sx = x => sideX(x, west);
    const shape = (b, style) => fRect(b.x0, b.z0, b.x1, b.z1, style);
    const moduleRect = (a, z, b, end, style) => fRect(sx(west ? b : a), z, sx(west ? a : b), end, style);
    kitchenBoxes(west).forEach((b, i) => shape(b, { fill: ['#e4f1eb', fSoft, '#eee4d2', '#dceee5', '#f9e5d7'][i] }));
    moduleRect(4.89, 1.03, 5.55, 1.43, { rx: 2 });
    fCircle(sx(K.sink), 1.16, 0.04);
    for (let i = 0; i < 10; i++) fLine(sx(5.58 + i * 0.043), 1.02, sx(5.58 + i * 0.043), 1.44);
    moduleRect(6.09, 1.54, 6.51, 2.02, { rx: 1.5, fill: '#c39970' });
    for (const x of [6.19, 6.41]) fCircle(sx(x), 2.135, 0.092);
    moduleRect(6.08, K.hob, 6.54, K.plate, { fill: '#49443e' });
    for (const z of K.burners) fCircle(sx(6.31), z, 0.15, { fill: pose.hob ? '#e0a058' : '#dad6d0' });
    const open = { fill: '#dcecf4', stroke: '#426577', dash: '2,1' };
    moduleRect(4.21, 1.58, K.front + washerPose(pose.washer || 0).reach, 2.18, open);
    if (pose.cabinet) moduleRect(4.99, 1.52, 5.37, 1.88, open);
    if (pose.drawer) moduleRect(5.59, 1.58, 6.02, 2.20, open);
    if (pose.freezer) moduleRect(4.84, 2.39, 5.32, 3.17, open);
    for (const leaf of fridgeLeaves(pose.fridge || 0)) fLine(sx(4.82), leaf.z, sx(leaf.tipX), leaf.tipZ, { sw: 2, stroke: '#426577' });
    const [dishX, , dishZ] = dishPosition(pose, west);
    fCircle(dishX, dishZ, 0.13);
    const [foodX, , foodZ] = prepPosition(pose.prep);
    fCircle(sx(foodX), foodZ, 0.09, { fill: '#8ea992' });
    if (pose.passing) for (const x of PASSING) fCircle(sx(x), 2.82, 0.275, { fill: '#80c5b4' });
    for (const [x, z, label] of [[6.30, 1.62, '切配'], [4.5, 1.98, '洗碗'], [4.51, 2.86, '冷藏']]) {
      textNode(gFurn, px(sx(x)), pz(z), label, { 'font-size': 7.5, fill: '#40342a' });
    }

    // --- 独立玄关 ---
    drawWardrobe(2.36, 5.62, 2.80, 5.94, true);
    fRect(1.86, 6.64, 2.32, 6.94, { rx: 2 });

    // --- 公卫 B 4.7㎡（干湿二分离） ---
    fRect(6.76, 2.60, 7.21, 3.36, { fill: fSoft }); // exterior vanity
    fRect(6.86, 2.74, 7.16, 3.22, { rx: 2 });
    fRect(6.78, 1.78, 7.43, 2.16, { rx: 4 }); // toilet
    fRect(7.46, 0.90, 8.34, 1.64, { fill: fSoft }); // shower
    fLine(7.46, 0.90, 8.34, 1.64, { stroke: '#CFCAC2', sw: 0.65 });
    fLine(8.34, 0.90, 7.46, 1.64, { stroke: '#CFCAC2', sw: 0.65 });
    fCircle(7.91, 1.32, 0.12);
    fRect(8.13, 1.15, 8.23, 1.57, { fill: fSoft });
    fRect(7.49, 0.93, 7.75, 1.055, { fill: fSoft });

    // --- 卧室 A 力量健身房 ---
    fRect(2.13, 0.42, 3.23, 1.46, { fill: 'none', stroke: '#3E3B37', sw: 1.1 }); // squat rack
    fLine(1.84, 1.32, 3.52, 1.32, { stroke: '#3E3B37', sw: 1.4 }); // barbell
    const gym = gymPose(pose.gym);
    fRect(gym.bounds.x0, gym.bounds.z0, gym.bounds.x1, gym.bounds.z1, { rx: 2, fill: '#b08062' });
    fRect(1.81, 1.93, gym.roll + 0.06, 2.53, { rx: 2, fill: '#79ab9e' });
    fLine(3.84, 2.15, 3.84 + Math.sin(gym.swivel) * 0.32, 2.15 + Math.cos(gym.swivel) * 0.32);
    for (const x of [1.99, 3.37]) {
      fRect(x - 0.08, 0.43, x + 0.08, 0.83, { fill: '#555' });
      fRect(x - 0.04, 1.12, x + 0.04, 1.52, { fill: '#555' });
    }
    fRect(1.34, 2.02, 1.78, 3.12, { fill: fSoft }); // dumbbell rack
    fCircle(3.84, 2.15, 0.15, { fill: fSoft }); // rolling smart screen (east wall clear of door)

    // --- 卧室 B 主方案 B2（L 型双升降桌 + 窄高书架 + 通顶换季柜 + 1.5m 折叠沙发床 收起/展开联动） ---
    fRect(9.15, 1.91, 10.75, 2.58, { fill: fSoft }); // north standing desk
    fRect(8.51, 1.91, 9.15, 3.32, { fill: fSoft }); // west standing desk
    if (sofaBedOpen) {
      for (const c of GUEST_CHAIRS) fCircle(c.x, c.z, c.radius, { fill: '#c5e0d8' });
      textNode(gFurn, px(7.46), pz(4.44), '客椅暂放', { 'font-size': 8, fill: '#276057' });
    } else {
      fCircle(10.17, 2.86, 0.22);
      fCircle(9.40, 2.96, 0.22);
    }
    fRect(10.77, 1.90, 11.35, 2.25, { fill: fSoft }); // NE bookshelf
    drawWardrobe(8.51, 4.50, 9.69, 5.06, true); // south seasonal wardrobe
    if (sofaBedOpen) {
      // Unfolded 1.50m x 2.00m double-pillow guest bed architectural wireframe (x: 9.34..11.35, z: 2.92..4.46)
      fRect(9.34, 2.92, 11.35, 4.46, { fill: '#FCF9F4', stroke: '#3E3B37', sw: 1.1, rx: 3 });
      // Two pillows along east headboard
      fRect(10.88, 3.04, 11.27, 3.64, { fill: '#FFFFFF', stroke: '#6E6B66', sw: 0.85, rx: 3 });
      fRect(10.88, 3.74, 11.27, 4.34, { fill: '#FFFFFF', stroke: '#6E6B66', sw: 0.85, rx: 3 });
      // Folded duvet throw line & foot crease
      fLine(9.96, 2.92, 9.96, 4.46, { stroke: '#6E533E', sw: 0.9 });
      fLine(9.62, 2.92, 9.62, 4.46, { stroke: '#BDB8B0', sw: 0.7, dash: '3,2' });
      // Crisp micro-label on bed
      textNode(gFurn, px(10.35), pz(3.69), '1.5×2.0m 客床展开', {
        'font-size': 8.2,
        'font-weight': 600,
        fill: '#5A412F',
      });
      // Remaining clearance callout lines (west doorway aisle 0.85m & north desk gap 0.34m)
      fLine(8.49, 4.10, 9.34, 4.10, { stroke: '#8C6239', sw: 0.85, dash: '2.5,2' });
      textNode(gFurn, px(8.92), pz(4.26), '净距 0.85m', {
        'font-size': 7.5,
        'font-weight': 600,
        fill: '#8C6239',
        stroke: '#FFFFFF',
        'stroke-width': 2.5,
        'paint-order': 'stroke',
      });
      fLine(10.52, 2.58, 10.52, 2.92, { stroke: '#8C6239', sw: 0.8, dash: '2,1.5' });
      textNode(gFurn, px(10.94), pz(2.76), '净距 0.34m', {
        'font-size': 7.2,
        'font-weight': 500,
        fill: '#8C6239',
        stroke: '#FFFFFF',
        'stroke-width': 2.5,
        'paint-order': 'stroke',
      });
    } else {
      // Folded SE 1.55m x 0.90m folding sofa bed
      fRect(10.45, 2.92, 11.34, 4.46, { rx: 3 });
      fRect(11.12, 2.98, 11.34, 4.40, { fill: fSoft, rx: 2 });
      fLine(10.45, 3.69, 11.12, 3.69);
      // Clear micro-label even when folded so viewers immediately know a 1.5m bed lives here
      textNode(gFurn, px(10.78), pz(4.62), '1.5m 折叠沙发床', {
        'font-size': 7.8,
        'font-weight': 500,
        fill: '#6E533E',
      });
    }
    fCircle(11.06, 4.74, 0.11); // floor lamp

    // --- 主卫 7.0㎡（双台盆 + 独立马桶 + 淋浴） ---
    if (original) {
      for (const b of originalBath) shape(b, { fill: fSoft });
      for (const x of [7, 7.88]) fRect(x, 5.30, x + 0.58, 5.66, { rx: 2 });
    } else {
      shape(BATH.basin, { fill: fSoft });
      shape(BATH.wc, { rx: 6 });
      shape(BATH.feet, pose.seat ? open : { fill: 'none', dash: '2,2' });
      for (const b of BATH.people) {
        fRect(b.x0 + 0.055, 5.335, b.x1 - 0.055, 5.64, { rx: 2 });
        if (pose.pair) shape(b, open);
      }
      fRect(9.35, 5.20, 10.22, 6.90, { fill: '#e6f0f3' });
      fRect(9.47, 5.275, 10.10, 5.33, { fill: '#426577' });
      fCircle(9.79, 6.37, 0.15, { fill: pose.rain ? '#6ebddb' : fFill });
      fCircle(9.98, 6.76, 0.054, { fill: pose.hand ? '#6ebddb' : fFill });
      shape(BATH.screen, { fill: '#426577' });
      const shift = pose.screen ? 0.80 : 0;
      fLine(9.36, 5.30 + shift, 9.36, 6.10 + shift, { sw: 1.6, stroke: '#426577' });
      fLine(8.70, 6.81, 9.16, 6.81, { sw: 3, stroke: '#598578' });
      fLine(9.42, 6.86, 9.66, 6.86, { sw: 2, stroke: '#905432' });
    }

    // --- 主卧套房方案 B（北段更衣梳妆 + 柔性隔断 + 南段零衣柜睡眠区） ---
    drawWardrobe(8.22, 7.05, 10.25, 7.62, true); // NE daily wardrobe
    fRect(9.79, 7.72, 10.26, 8.76, { fill: fSoft }); // east vanity
    fCircle(9.47, 8.23, 0.19); // vanity stool
    // Flexible partition dashed line at z = 8.89
    fLine(6.74, 8.89, 10.27, 8.89, { stroke: '#6E533E', sw: 1.0, dash: '5,4' });
    // Minimalist bed (1.8m x 2.0m, no bulky headboard)
    fRect(6.86, 9.42, 8.80, 11.22, { rx: 3 });
    fRect(6.96, 9.56, 7.36, 10.24, { rx: 3, fill: fSoft }); // pillow 1
    fRect(6.96, 10.40, 7.36, 11.08, { rx: 3, fill: fSoft }); // pillow 2
    fLine(8.16, 9.42, 8.16, 11.22, { stroke: fThin, sw: 0.85 }); // duvet fold
    fRect(6.86, 9.00, 7.26, 9.38, { fill: fSoft }); // nightstand N
    fRect(6.86, 11.26, 7.26, 11.66, { fill: fSoft }); // nightstand S
    // South straight-front bay window seat (east wall runs continuous to z=11.55)
    fRect(7.50, 11.55, 10.30, 11.98, { fill: '#F5F2EC', stroke: '#C8C2B8' });
  }

  // Optional hidden sliding door symbol between Bedroom D and Living Room
  if (glassDoor) {
    el(
      'line',
      {
        x1: px(2.96),
        y1: pz(7.60),
        x2: px(2.96),
        y2: pz(11.54),
        stroke: '#1F1E1C',
        'stroke-width': 2.0,
        'stroke-dasharray': '7,4',
      },
      gOpenings,
    );
  }

  // 3) Crisp solid black architectural walls
  function wallRect(x0, z0, x1, z1) {
    el(
      'rect',
      {
        x: px(x0),
        y: pz(z0),
        width: Math.max(2, len(x1 - x0)),
        height: Math.max(2, len(z1 - z0)),
        fill: '#1A1918',
      },
      gWalls,
    );
  }

  for (let i = 0; i < COLLISION_WALLS.length; i++) {
    const w = COLLISION_WALLS[i];
    wallRect(w.x0, w.z0, w.x1, w.z1);
  }

  // 4) Architectural double-line windows (white cutout + crisp double glass lines)
  function drawWindowH(x0, x1, zCenter, thick = 0.18) {
    el('rect', { x: px(x0), y: pz(zCenter - thick * 0.5), width: len(x1 - x0), height: len(thick), fill: '#FFFFFF', stroke: '#1A1918', 'stroke-width': 0.9 }, gOpenings);
    el('line', { x1: px(x0), y1: pz(zCenter - 0.03), x2: px(x1), y2: pz(zCenter - 0.03), stroke: '#1A1918', 'stroke-width': 0.7 }, gOpenings);
    el('line', { x1: px(x0), y1: pz(zCenter + 0.03), x2: px(x1), y2: pz(zCenter + 0.03), stroke: '#1A1918', 'stroke-width': 0.7 }, gOpenings);
  }
  function drawWindowV(xCenter, z0, z1, thick = 0.18) {
    el('rect', { x: px(xCenter - thick * 0.5), y: pz(z0), width: len(thick), height: len(z1 - z0), fill: '#FFFFFF', stroke: '#1A1918', 'stroke-width': 0.9 }, gOpenings);
    el('line', { x1: px(xCenter - 0.03), y1: pz(z0), x2: px(xCenter - 0.03), y2: pz(z1), stroke: '#1A1918', 'stroke-width': 0.7 }, gOpenings);
    el('line', { x1: px(xCenter + 0.03), y1: pz(z0), x2: px(xCenter + 0.03), y2: pz(z1), stroke: '#1A1918', 'stroke-width': 0.7 }, gOpenings);
  }

  drawWindowH(1.90, 3.38, 0.09); // Bedroom A north window
  drawWindowH(4.58, 6.22, 0.81); // Kitchen north window
  drawWindowH(7.08, 7.98, 0.81); // Public bath north window
  drawWindowH(9.20, 10.76, 1.81); // Bedroom B north window
  drawWindowV(11.47, 2.52, 4.18); // Bedroom B east window
  drawWindowH(10.56, 11.24, 5.04); // Bedroom B south exposed short-segment exterior window (east of master bath, schematic pending re-measurement)
  drawWindowV(10.34, 5.58, 6.60); // Master bath east window
  drawWindowV(10.34, 11.55, 12.02); // Master bay east short corner glass (reveal depth only)
  drawWindowH(7.50, 10.38, 12.01); // Master bay south long window
  drawWindowH(0.18, 6.62, 13.13); // 6.68m South Balcony panoramic window

  for (const leaf of slidingLeaves(pose.slide || 0)) {
    el('line', { x1: px(leaf.x), y1: pz(leaf.z), x2: px(leaf.x + leaf.width), y2: pz(leaf.z), stroke: '#1A1918', 'stroke-width': 1.1 }, gOpenings);
  }

  // Public bath frosted glass partition + door
  el('line', { x1: px(7.56), y1: pz(2.51), x2: px(8.36), y2: pz(2.51), stroke: '#4A4743', 'stroke-width': 1.1, 'stroke-dasharray': '3,2' }, gOpenings);

  // 90° architectural door swing symbols
  function drawDoorSwing(hx, hz, leafX, leafZ, endX, endZ, sweepFlag) {
    const r = len(Math.hypot(leafX - hx, leafZ - hz));
    el('line', { x1: px(hx), y1: pz(hz), x2: px(leafX), y2: pz(leafZ), stroke: '#1A1918', 'stroke-width': 1.25 }, gOpenings);
    el(
      'path',
      {
        d: `M ${px(leafX)} ${pz(leafZ)} A ${r} ${r} 0 0 ${sweepFlag} ${px(endX)} ${pz(endZ)}`,
        fill: 'none',
        stroke: '#8B857D',
        'stroke-width': 0.85,
        'stroke-dasharray': '3,2.5',
      },
      gOpenings,
    );
  }

  // Entry main door (west wall x=1.22, z=5.76..6.82, swings in east)
  el('rect', { x: px(1.12), y: pz(5.76), width: len(0.20), height: len(1.06), fill: '#FFFFFF' }, gOpenings);
  drawDoorSwing(1.28, 5.78, 2.26, 5.78, 1.28, 6.76, 1);
  // Entry arrow from outside
  el('path', { d: `M ${px(0.55)} ${pz(6.29)} L ${px(1.02)} ${pz(6.29)} M ${px(0.86)} ${pz(6.14)} L ${px(1.02)} ${pz(6.29)} L ${px(0.86)} ${pz(6.44)}`, fill: 'none', stroke: '#1A1918', 'stroke-width': 1.3 }, gOpenings);

  // Bedroom A door (x=3.10..4.00, z=3.38, swings north into room)
  drawDoorSwing(3.12, 3.36, 3.12, 2.50, 3.98, 3.36, 1);
  // Bedroom B door (x=8.44, z=3.56..4.46, swings east into room)
  drawDoorSwing(8.46, 4.44, 9.30, 4.44, 8.46, 3.60, 0);
  // Master suite entry door (x=6.68, z=7.10..7.98, swings east into master)
  drawDoorSwing(6.72, 7.12, 7.56, 7.12, 6.72, 7.96, 1);
  // Trial west hinge within the original x=7.26..8.16 opening.
  const leaf = bathDoor(pose.bathDoor || 0);
  if (!original) drawDoorSwing(7.30, 6.95, leaf.x, leaf.z, pose.bathDoor ? 7.30 : 8.12, pose.bathDoor ? 6.13 : 6.95, pose.bathDoor ? 0 : 1);

  // 5) Crisp architectural room labels
  const roomLabels = [
    { name: '卧室 A · 力量健身房', sub: '3.00 × 3.44m · 10.4㎡', x: 2.63, z: 1.88 },
    { name: west ? '西灶' : '东灶', sub: '净 2.43 × 2.44', x: 5.40, z: pose.passing ? 2.20 : 2.42 },
    { name: '公卫', sub: '4.7㎡ 二分离', x: 7.55, z: 2.02 },
    { name: '卧室 B · 书房客卧', sub: '3.13 × 3.41m · 10.7㎡', x: 9.94, z: sofaBedOpen ? 2.16 : 3.42 },
    { name: '玄关', sub: '1.49m', x: 2.24, z: 6.26 },
    { name: '餐厅 · 水吧餐岛', sub: '方案 A', x: 4.95, z: 4.10 },
    { name: '客厅大横厅', sub: '39.2㎡（贯通 63.0㎡）', x: 4.95, z: 8.46 },
    { name: '卧室 D · 电竞区', sub: '12.2㎡', x: 1.56, z: 8.12 },
    { name: '封后南阳台', sub: '6.68 × 1.65m · 11.6㎡', x: 4.38, z: 12.24 },
    { name: '主卫', sub: original ? '原模型' : '双盆试排', x: 8.62, z: 6.32 },
    { name: '主卧更衣梳妆', sub: '北段 1.92m', x: 8.55, z: 8.15 },
    { name: '主卧睡眠区', sub: '3.75 × 5.12m · 19.2㎡', x: 8.65, z: 10.35 },
  ];
  for (let i = 0; i < roomLabels.length; i++) {
    const rl = roomLabels[i];
    textNode(gLabels, px(rl.x), pz(rl.z), rl.name, {
      'font-size': 11.5,
      'font-weight': 600,
      fill: '#1F1E1C',
      stroke: '#FFFFFF',
      'stroke-width': 3,
      'paint-order': 'stroke',
    });
    textNode(gLabels, px(rl.x), pz(rl.z) + 14, rl.sub, {
      'font-size': 9.2,
      'font-weight': 400,
      fill: '#706A62',
      stroke: '#FFFFFF',
      'stroke-width': 2.6,
      'paint-order': 'stroke',
    });
  }

  // 6) Architectural exterior dimension lines (controlled by showDimensions)
  if (showDimensions) {
    const dimColor = '#8B857D';
    const dimText = '#3E3B37';

    function drawDimH(x0, x1, ySvg, label, extStartZ = null) {
      const sx0 = px(x0);
      const sx1 = px(x1);
      el('line', { x1: sx0, y1: ySvg, x2: sx1, y2: ySvg, stroke: dimColor, 'stroke-width': 0.85 }, gDims);
      // Architectural 45-deg tick marks
      el('line', { x1: sx0 - 3.5, y1: ySvg + 3.5, x2: sx0 + 3.5, y2: ySvg - 3.5, stroke: dimColor, 'stroke-width': 1.0 }, gDims);
      el('line', { x1: sx1 - 3.5, y1: ySvg + 3.5, x2: sx1 + 3.5, y2: ySvg - 3.5, stroke: dimColor, 'stroke-width': 1.0 }, gDims);
      if (extStartZ !== null) {
        el('line', { x1: sx0, y1: pz(extStartZ), x2: sx0, y2: ySvg - 6, stroke: '#D4CFC7', 'stroke-width': 0.65 }, gDims);
        el('line', { x1: sx1, y1: pz(extStartZ), x2: sx1, y2: ySvg - 6, stroke: '#D4CFC7', 'stroke-width': 0.65 }, gDims);
      }
      const mid = (sx0 + sx1) * 0.5;
      const boxW = label.length * 6.5 + 10;
      el('rect', { x: mid - boxW * 0.5, y: ySvg - 7, width: boxW, height: 14, fill: '#FFFFFF' }, gDims);
      textNode(gDims, mid, ySvg, label, { 'font-size': 10.5, 'font-weight': 500, fill: dimText });
    }

    function drawDimV(z0, z1, xSvg, label, extStartX = null) {
      const sz0 = pz(z0);
      const sz1 = pz(z1);
      el('line', { x1: xSvg, y1: sz0, x2: xSvg, y2: sz1, stroke: dimColor, 'stroke-width': 0.85 }, gDims);
      el('line', { x1: xSvg - 3.5, y1: sz0 + 3.5, x2: xSvg + 3.5, y2: sz0 - 3.5, stroke: dimColor, 'stroke-width': 1.0 }, gDims);
      el('line', { x1: xSvg - 3.5, y1: sz1 + 3.5, x2: xSvg + 3.5, y2: sz1 - 3.5, stroke: dimColor, 'stroke-width': 1.0 }, gDims);
      if (extStartX !== null) {
        el('line', { x1: px(extStartX), y1: sz0, x2: xSvg + (xSvg > px(extStartX) ? 6 : -6), y2: sz0, stroke: '#D4CFC7', 'stroke-width': 0.65 }, gDims);
        el('line', { x1: px(extStartX), y1: sz1, x2: xSvg + (xSvg > px(extStartX) ? 6 : -6), y2: sz1, stroke: '#D4CFC7', 'stroke-width': 0.65 }, gDims);
      }
      const mid = (sz0 + sz1) * 0.5;
      const g = el('g', { transform: `rotate(-90 ${xSvg} ${mid})` }, gDims);
      const boxW = label.length * 6.5 + 10;
      el('rect', { x: xSvg - boxW * 0.5, y: mid - 7, width: boxW, height: 14, fill: '#FFFFFF' }, g);
      textNode(g, xSvg, mid, label, { 'font-size': 10.5, 'font-weight': 500, fill: dimText });
    }

    // North top overall + room widths
    drawDimH(0.0, 11.56, OY - 48, '11.56 m');
    drawDimH(1.13, 11.56, OY - 24, '10.43 m');
    drawDimH(1.13, 4.13, OY - 10, '3.00 m');
    drawDimH(4.13, 6.68, OY - 10, '2.55 m');
    drawDimH(6.68, 8.43, OY - 10, '1.75 m');
    drawDimH(8.43, 11.56, OY - 10, '3.13 m');

    // South bottom span dimensions (6.68m South Balcony + 3.75m Master = 10.43m)
    const botY1 = pz(13.22) + 22;
    const botY2 = pz(13.22) + 44;
    drawDimH(0.0, 6.68, botY1, '6.68 m');
    drawDimH(6.68, 10.43, botY1, '3.75 m');
    drawDimH(0.0, 10.43, botY2, '10.43 m（南向总面宽）');

    // East right vertical dimensions
    const rightX1 = px(11.56) + 26;
    const rightX2 = px(11.56) + 52;
    drawDimV(1.72, 5.13, rightX1, '3.41 m', 11.56);
    drawDimV(5.13, 6.98, rightX1, '1.85 m', 10.43);
    drawDimV(6.98, 12.10, rightX1, '5.12 m', 10.43);
    drawDimV(1.72, 12.10, rightX2, '10.38 m');

    // West left vertical dimensions
    const leftX1 = px(0) - 26;
    const leftX2 = px(0) - 52;
    drawDimV(0.0, 3.44, leftX1, '3.44 m', 1.13);
    drawDimV(3.44, 5.55, leftX1, '2.11 m', 2.80);
    drawDimV(5.55, 7.04, leftX1, '1.49 m', 1.13);
    drawDimV(7.58, 11.57, leftX1, '3.99 m', 0.0);
    drawDimV(11.57, 13.22, leftX1, '1.65 m', 0.0);
    drawDimV(0.0, 13.22, leftX2, '13.22 m');
  }

  // 7) Bottom-left metric scale bar (0 - 1 - 2 - 3 m) & bottom-right architectural North Arrow
  const sbX = 22;
  const sbY = BLUEPRINT_SPEC.viewBoxH - 38;
  el('rect', { x: sbX, y: sbY, width: S, height: 5, fill: '#1F1E1C' }, gChrome);
  el('rect', { x: sbX + S, y: sbY, width: S, height: 5, fill: '#FFFFFF', stroke: '#1F1E1C', 'stroke-width': 0.9 }, gChrome);
  el('rect', { x: sbX + S * 2, y: sbY, width: S, height: 5, fill: '#1F1E1C' }, gChrome);
  for (let m = 0; m <= 3; m++) {
    const lx = sbX + m * S;
    el('line', { x1: lx, y1: sbY, x2: lx, y2: sbY + 9, stroke: '#1F1E1C', 'stroke-width': 0.9 }, gChrome);
    textNode(gChrome, lx, sbY + 18, m === 3 ? '3 m' : String(m), { 'font-size': 10, fill: '#57534E' });
  }

  // Bottom-right North arrow (Garden House crisp circle + split compass needle)
  const naX = BLUEPRINT_SPEC.viewBoxW - 56;
  const naY = BLUEPRINT_SPEC.viewBoxH - 44;
  el('circle', { cx: naX, cy: naY, r: 19, fill: '#FFFFFF', stroke: '#1F1E1C', 'stroke-width': 1.1 }, gChrome);
  el('polygon', { points: `${naX},${naY - 14} ${naX + 7},${naY + 11} ${naX},${naY + 5}`, fill: '#1F1E1C' }, gChrome);
  el('polygon', { points: `${naX},${naY - 14} ${naX - 7},${naY + 11} ${naX},${naY + 5}`, fill: '#FFFFFF', stroke: '#1F1E1C', 'stroke-width': 1.0 }, gChrome);
  textNode(gChrome, naX, naY - 29, 'N', { 'font-size': 11.5, 'font-weight': 700, fill: '#1F1E1C' });

  return svg;
}
