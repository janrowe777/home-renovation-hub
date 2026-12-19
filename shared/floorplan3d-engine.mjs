/**
 * Three.js WebGL PBR 建筑级交互式 3D 户型 / 室内全景 / 第一人称漫游 / 天文日照引擎。
 *
 * 严格按套内+阳台实测尺寸比例与原朝向建模（上北下南左西右东，绝不翻转）：
 *   X: 西 (0) -> 东 (11.56m)
 *   Y: 地面 (0) -> 剖切墙顶 (1.96m) / 室内真实净高吊顶 (2.95m)
 *   Z: 北 (0) -> 南 (13.22m)
 */
import * as THREE from 'three';
import { buildGym, display } from './gym-model.mjs';
import { duration, stations, tourFrame, tourSeat } from './home-tour.mjs';
import { buildBath, buildPublicBath } from './bath-model.mjs';
import { BATH_ACTIONS, HOME_ACTIONS, bathObstacle, homeObstacle, laundryDoor, nearBox, ovenPose, sideX } from './trial-layout.mjs';
import { buildKitchen } from './kitchen-model.mjs';
import { ACTIONS, clearanceWarning, KITCHEN_STOPS, kitchenHit, kitchenMotionBlocked, kitchenObstacle } from './kitchen-simulation.mjs';
import { installRoomLights, lightLevels, LIGHT_ROOMS } from './room-lighting.mjs';
import { frameOrbit, roomAt, roomView } from './viewer-framing.mjs';
import { createPbrTextureLibrary } from './pbr-textures.mjs';
import {
  COFFEE_BAR_BOX,
  FLOOR_ZONES,
  GUEST_CHAIRS,
  SOFA_BED_OPEN_BOX,
  WALK_WAYPOINTS,
  collidesWithFurniture,
  computeLightingProfile,
  resolveWalkMovement,
} from './floorplan-geometry.mjs';

export const FLOORPLAN_3D_VIEWS = [
  { id: 'overview', label: '全景鸟瞰', yaw: -0.29, pitch: 0.85, dist: 17.5, tx: 5.78, tz: 6.61 },
  { id: 'sunlight-context', label: '☀️ 周边日照鸟瞰', yaw: -0.46, pitch: 0.54, dist: 132.0, tx: 16.0, tz: 14.0 },
  { id: 'dining-kitchen', label: '餐厨咖啡水吧 + 岛台', yaw: 0.34, pitch: 0.62, dist: 7.4, tx: 4.85, tz: 4.15 },
  { id: 'great-hall', label: '63㎡ 大横厅 + 阳台三段/猫房', yaw: -0.24, pitch: 0.56, dist: 9.4, tx: 3.50, tz: 10.35 },
  { id: 'esports', label: '沙发背电竞区 + 西墙柜', yaw: 0.36, pitch: 0.56, dist: 7.6, tx: 1.95, tz: 9.85 },
  { id: 'study', label: '卧室 B 书房+折叠床', yaw: -0.42, pitch: 0.72, dist: 6.2, tx: 9.95, tz: 3.45 },
  { id: 'gym', label: '卧室 A 力量健身房', yaw: 0.48, pitch: 0.62, dist: 7.2, tx: 2.65, tz: 1.85 },
  { id: 'master', label: '主卧方案 B + 双台盆主卫', yaw: -0.30, pitch: 0.74, dist: 7.4, tx: 8.62, tz: 8.55 },
];

export const INTERIOR_CAMERA_VIEWS = [
  {
    id: 'cam-01',
    code: '01',
    label: '机位 01 · 63㎡ 大横厅与沙发背电竞桌',
    shortLabel: '大横厅电竞桌',
    roomId: 'living',
    renderId: 'render-wide-hall',
    renderFile: '01-wide-hall-behind-sofa.webp',
    renderUrl: '/renders/01-wide-hall-behind-sofa.webp',
    cameraPos: [1.28, 1.54, 12.22],
    targetPos: [4.74, 1.18, 9.50],
    pinPos: [1.25, 0.14, 12.05],
    fov: 74,
    note: '站在南阳台偏西侧黄金退距朝东北广角俯瞰，完整收入 6.68m 宽大横厅与全景落地窗、沙发背 2.5m 深胡桃木电竞桌、高脚悬浮沙发、东墙 85 寸大电视、东端玻璃猫房与远端餐厨纵深。',
  },
  {
    id: 'cam-02',
    code: '02',
    label: '机位 02 · 餐厨方案 A 咖啡水吧与餐岛一体',
    shortLabel: '餐厨水吧岛台',
    roomId: 'kitchen',
    renderId: 'render-dining-kitchen',
    renderFile: '02-dining-coffee-bar-kitchen.webp',
    renderUrl: '/renders/02-dining-coffee-bar-kitchen.webp',
    cameraPos: [6.28, 1.54, 8.22],
    targetPos: [4.58, 1.15, 3.60],
    pinPos: [6.18, 0.14, 7.80],
    fov: 73,
    note: '退至餐厅东南黄金视距朝西北看：前景留足通透地面，完整展现居中 0.85m 岛台+1.45m 纤薄深胡桃木餐桌与意式轻盈餐椅，左侧西墙咖啡水吧目标 2.11m，模型为避让健身房入口试排 1.34m，正前方极窄黑框三联动玻璃移门透见中厨高低台面。',
  },
  {
    id: 'cam-03',
    code: '03',
    label: '机位 03 · 卧室 B 书房与折叠沙发床',
    shortLabel: '卧室 B 书房客卧',
    roomId: 'bedroom-b',
    renderId: 'render-study-bedroom',
    renderFile: '03-study-guest-bedroom.webp',
    renderUrl: '/renders/03-study-guest-bedroom.webp',
    cameraPos: [8.58, 1.52, 4.38],
    targetPos: [10.18, 1.00, 2.92],
    pinPos: [8.84, 0.14, 4.18],
    fov: 75,
    note: '退至卧室 B 西南入户门角黄金退距朝东北看：一眼收入北+东大窗及南墙靠东外露短段外窗（不占主卫共墙，尺寸/台高/分格示意待复尺）、西北角 L 型双电动升降桌与西墙双层展示隔板、东北角窄高书架柜，以及右侧东南角 1.5m 折叠沙发床（支持一键收起/展开 1.5×2.0m 客床，身后南墙西段为通顶换季衣柜）。',
  },
  {
    id: 'cam-04',
    code: '04',
    label: '机位 04 · 卧室 A 无梁平顶力量健身房',
    shortLabel: '卧室 A 健身房',
    roomId: 'bedroom-a',
    renderId: 'render-power-gym',
    renderFile: '04-power-gym-room.webp',
    renderUrl: '/renders/04-power-gym-room.webp',
    cameraPos: [3.94, 1.50, 3.24],
    targetPos: [2.25, 1.14, 1.25],
    pinPos: [3.74, 0.14, 3.04],
    fov: 74,
    note: '退至卧室 A 东南入口角朝西北广角观看，囊括紧凑深蹲架/龙门架、卧推凳、哑铃架、西墙胡桃木洞洞板、高挑北向明窗与 2.95m 舒展无梁平顶。',
  },
  {
    id: 'cam-05',
    code: '05',
    label: '机位 05 · 主卧方案 B 零衣柜与北侧更衣梳妆',
    shortLabel: '主卧方案 B',
    roomId: 'master',
    renderId: 'render-master-suite',
    renderFile: '05-master-suite-dressing-vanity.webp',
    renderUrl: '/renders/05-master-suite-dressing-vanity.webp',
    cameraPos: [9.82, 1.50, 11.42],
    targetPos: [8.48, 1.12, 8.18],
    pinPos: [9.68, 0.14, 11.30],
    fov: 73,
    note: '退至主卧南长窗与东侧短转角窗角朝西北看：左侧西墙深胡桃木隔音半墙与高脚架空床、右侧 1.60m 连续留白东墙直抵飘窗边、南窗台前沿平直（实拍横档护栏保留不擅拆）、中景极窄黑框长虹移门+遮光帘柔性隔断、北段每日衣柜/次净衣位、东墙悬空梳妆台+通顶吊柜与主卫门。',
  },
  {
    id: 'cam-06',
    code: '06',
    label: '机位 06 · 封后南阳台东端极简玻璃猫房',
    shortLabel: '阳台玻璃猫房',
    roomId: 'living',
    renderId: 'render-balcony-catroom',
    renderFile: '06-balcony-glass-cat-room.webp',
    renderUrl: '/renders/06-balcony-glass-cat-room.webp',
    cameraPos: [3.25, 1.48, 11.72],
    targetPos: [6.08, 1.22, 12.24],
    pinPos: [3.65, 0.14, 12.15],
    fov: 72,
    note: '站在南阳台偏西中段朝东广角看：左侧衔接电视墙深胡桃木收口，正前方为东端深胡桃木+极窄黑框玻璃猫房，右侧为南向 2.82m 通高全景落地窗与白纱帘远景。',
  },
];

export const FLOORPLAN_3D_ROOMS = [
  {
    id: 'living', documentRoomId: 'r-living',
    label: '客厅 + 封后南阳台',
    area: '39.2 + 11.6㎡',
    sub: '含卧室 D 共 63.0㎡ 大横厅 · 阳台三段式',
    cx: 4.75,
    cz: 9.45,
    x0: 2.85,
    z0: 3.44,
    x1: 6.68,
    z1: 13.22,
    note: '一体式封闭暖白防晒家政区保留 570 高基站位，复核西端污水管、检修与散热。跑台改正放，后缘至柜体 1290，开机门后约 850。核厂家后撤区、减振与电视原目标视距 3.4m–3.8m。玻璃猫房西扇向南叠，试 630 清洁口，核整盆转弯、换气、防逃和直晒。',
  },
  {
    id: 'bedroom-d', documentRoomId: 'r-bedroom-d',
    label: '卧室 D · 沙发背电竞区',
    area: '12.2㎡',
    sub: '完全敞开 · 西墙 3.68m 通顶收纳柜',
    cx: 1.65,
    cz: 9.55,
    x0: 0,
    z0: 7.58,
    x1: 2.95,
    z1: 11.57,
    note: '电竞桌紧贴沙发靠背平行放置，西墙 3.68m 柜改滑门，椅子退 350 后余约 474。背后不宜同时取物，量屏臂、线槽和沙发软包，20 缝隙不可用来塞插头。',
  },
  {
    id: 'bedroom-b', documentRoomId: 'r-bedroom-b',
    label: '卧室 B · 书房+客卧',
    area: '10.7㎡',
    sub: '北/东/南三面采光（南短窗待复尺） · 主方案 B2（L 型双升降桌 + 折叠沙发床）',
    cx: 10.05,
    cz: 3.38,
    x0: 8.43,
    z0: 1.72,
    x1: 11.56,
    z1: 5.13,
    note: '主方案 B2。保留北窗与东窗，并在南墙靠东（主卫外墙 x=10.43 以东外露短段）还原南向外窗（严禁在与主卫共墙段开窗；净宽/台高/分格/开启方向按示意标注，待现场复尺）。北桌目标 1.65–1.75m，模型 1600。南柜目标 1.10–1.25m，模型 1180（止于 x=9.69，距南窗洞约 870mm 零冲突）。折叠沙发床收起对西桌净 1300，未达原设想 1.7m+；收起与展开南端均距南墙约 460mm，东南落地灯位于窗侧安全区，不擅改设计（若南窗内平开，复尺需核窗扇扫弧与落地灯/沙发床净距）。先取被、双椅暂靠门外南墙再展床，床架距南柜仅 40。椅脚按直径 440 试排，核实际脚盘与过道。复检北窗水迹、帘轨及升降线缆。',
  },
  {
    id: 'bedroom-a', documentRoomId: 'r-bedroom-a',
    label: '卧室 A · 力量健身房',
    area: '10.4㎡',
    sub: '无梁平顶 · 天猫精灵闺蜜机',
    cx: 2.63,
    cz: 1.72,
    x0: 1.13,
    z0: 0,
    x1: 4.13,
    z1: 3.44,
    note: '架心移到 x=2680，1680 杠两端至墙 510 / 550。试排卧推凳停南墙，卧推和铺垫分时使用，天猫精灵闺蜜机停东南，核 30cm 充电位与门弧。复核上片动作、举高至梁底、镜面、楼板与减振。',
  },
  {
    id: 'master',
    label: '主卧套房 + 双台盆主卫',
    area: '19.2 + 7.0㎡',
    sub: '方案 B · 零衣柜东墙直投投影 + 北段更衣梳妆 · 不让猫进',
    cx: 8.35,
    cz: 10.45,
    x0: 6.68,
    z0: 5.13,
    x1: 10.43,
    z1: 12.10,
    note: '按主卧「适我化」方案 B 建模（3.75m×5.12m，南向长窗+东侧窗洞内短转角窗、台前沿直、东墙连续直抵飘窗边、保留实拍横档与黑色护栏，精确分格与可拆性待复尺，平地进深约 4.57m）：北段 1.90–1.95m×3.75m 采用 L 型单排布局（不做南北双排 0.60m 柜）——北墙中偏左设无遮挡内开主卫门（复尺核验周边是否为非承重轻体墙，若可西移 20–30cm 东北每日衣柜可拉长至约 2.0m），东北实墙约 1.75m×0.60m 全封闭哑光暖白每日衣柜通顶做到天花板（最上层 55cm 顶柜放冬被/压缩袋，内嵌 50–60cm 次净衣挂区与下置抽拉脏衣篮，柜前留 1.30–1.35m 净通道），东墙北段设 1.05m×0.48m 面朝东悬空深胡桃木梳妆台（CRI≥95 补光镜不向床反光，椅后净宽 >1.60m，上方 60cm 以上配 40–45cm 深到顶吊柜扩充收纳）与侧装全身镜，早起洗漱换衣梳妆全程不折返睡眠区；南北交界预埋顶轨设轻量柔性隔断（厚遮光帘+极窄黑框长虹/茶玻移门）并分睡眠/更衣/梳妆/起夜四路照明；南段纯睡眠区彻底零衣柜（床尾至东墙留白约 1.60m、100% 可逆），西墙做 5–7cm 真隔音构造+深胡桃木半墙，东西向摆 1.8m×2.0m 无厚床头高脚架空床（扫地机无死角通行、暂不配床尾凳）；新增主卧投影仪——床头西墙上方居中约 2.1–2.2m（避开 3500K 灯带与减震龙骨，预埋五孔插座+六类网口/50 穿线管）设极简深胡桃木壁挂隔板或吊装正投，投距约 3.4–3.5m 直投东侧高平整度细腻哑光暖白留白实墙（轻松投 100–120 寸、不装幕布槽不压层高、东墙下方留空仅靠地留备用电源/网口）；换季大件通过北段顶柜/梳妆台吊柜挖潜及玄关/次卧 B/卧室 D 西墙大柜全屋分流，南向飘窗保持干净留白（极简薄坐垫）；7.0㎡ 主卫保留 1.6m–1.8m 双台盆+独立马桶+淋浴（主卫试排及浴缸未定保持可选）；主卧不让猫进。',
  },
  {
    id: 'kitchen', documentRoomId: 'r-dining',
    label: '中厨 + 餐厨方案 A',
    area: '6.8㎡ + 餐岛水吧',
    sub: '高低台面 93–95/84–85cm · 咖啡水吧 + 居中餐岛一体',
    cx: 5.4,
    cz: 2.08,
    x0: 4.13,
    z0: 0.72,
    x1: 6.68,
    z1: 3.44,
    note: '模型净 2430 × 2440 mm。北槽东灶优先试排，可切西灶。连续高台 740，低台灶两侧留 180 / 320。北窗槽及切配试高 940（目标 93–95cm），灶高 845（84–85cm）。极窄黑框三联动玻璃移门向西叠。先核烟道、燃气表阀、北窗与龙头扫弧、锅柄和烟机净距。咖啡水吧只排 1340 × 480，先留干台，核咖啡机水箱抽取和插座。目标岛 0.85m×0.85m 接 1.45m×0.85m 餐桌，烤箱打开后到门轨仅约 550，暂停传菜。',
  },
  {
    id: 'ensuite', documentRoomId: 'r-master', label: '主卫 · 双盆与独立淋浴', area: '净 3490 × 1730',
    sub: '保留模型门窗洞口 · 西北厕位待复尺',
    cx: 8.48, cz: 6.05, x0: 6.74, z0: 5.19, x1: 10.23, z1: 6.92,
    note: '试排双盆 1600 × 490，盆心距 800。厕宽 380、深 680，中心距西墙 480、距盆柜 510，前余 1040。原洞试西铰内开 820，扫过脚位，坐下前先关门。东侧独淋约 880，滑扇处 862，南墙入口试温，干巾在屏外。东窗试磨砂内倒，核地漏坡向、立管、窗扇与夜间隐私。浴缸未定，同排加 700 宽缸需再让出 700。',
  },
  {
    id: 'bath', documentRoomId: 'r-bath',
    label: '公卫湿区',
    area: '4.7㎡',
    sub: '干湿二分离 · 外置洗手台',
    cx: 7.55,
    cz: 1.55,
    x0: 6.68,
    z0: 0.72,
    x1: 8.43,
    z1: 3.44,
    note: '干湿二分离。外置独立悬空洗手台深 450，站人占 550 后东侧余约 600。厕体 650，玻璃北收，膝前不对屏端。核右侧立管、北窗、淋浴溅水与湿区门。',
  },
  {
    id: 'entry', documentRoomId: 'r-entry',
    label: '独立玄关',
    area: '西侧入户',
    sub: '宽约 1.49m',
    cx: 1.95,
    cz: 6.3,
    x0: 1.13,
    z0: 5.55,
    x1: 2.85,
    z1: 7.04,
    note: '西侧独立入户玄关。按模型西门避开 90° 扫弧，试 440 宽短鞋柜底悬 15–18cm 和错位凳，不占公共消防走廊。另一参考为北门，先测门轴、锁把和双电箱开盖，再定收纳量。',
  },
];

function noopController() {
  return {
    controlTour() {}, setGym() {},
    setTrial: function () { return false; },
    toggleKitchen: function () {},
    stowKitchen: function () {},
    light: function () {},
    setMode: function () {},
    setView: function () {},
    setInteriorCamera: function () {},
    exitInteriorCamera: function () {},
    setShowPins: function () {},
    setShowLabels: function () {},
    setShowFurniture: function () {},
    setTimeOfDay: function () {},
    setWalkInput: function () {},
    teleportWalk: function () {},
    setCleanExportMode: function () {},
    setGlassDoor: function () {},
    setSofaBedOpen: function () {},
    setSunlight: function () {},
    zoomBy: function () {},
    getZoomPercent: function () { return 100; },
    reset: function () {},
    selectRoom: function () {},
    resize: function () {},
    destroy: function () {},
  };
}

/**
 * 挂接 Three.js PBR 交互式 3D 户型控制器（支持 3D 剖面、室内全景、Walk 自由漫游与天文日照模拟）。
 *
 * 全屋实测落位校验要点（与实测尺寸及已拍板方案 100% 同步）：
 * - 高低台厨房（93–95 / 84–85cm） + 极窄黑框三联动玻璃移门 + 西墙咖啡水吧柜 + 居中餐岛一体
 * - 北窗主升降桌（1.65–1.75m） + 西墙副升降桌 + 双层隔板 + 东北窄高书架柜 + 东南 1.5m 折叠沙发床 + 南墙通顶换季衣柜
 * - 梳妆台上方通顶吊柜 + 睡眠区零衣柜 · 东墙留白约 1.60m + 极简深胡桃木壁挂隔板 + 西墙上方正投投影仪
 * - 卧室 A 力量健身房 + 天猫精灵闺蜜机
 */
export function mountFloorPlan3D(canvas, options) {
  var views = options.views || FLOORPLAN_3D_VIEWS;
  var rooms = options.rooms || FLOORPLAN_3D_ROOMS;
  var cameras = Array.isArray(options.cameras) ? options.cameras : INTERIOR_CAMERA_VIEWS;
  var sunlightSim = options.sunlightSim || (typeof window !== 'undefined' && window.__sunlightSim ? window.__sunlightSim : null);
  var onSelectRoom = options.onSelectRoom || function () {};
  var onViewChange = options.onViewChange || function () {};
  var onSelectCamera = options.onSelectCamera || function () {};
  var onZoomChange = options.onZoomChange || function () {};
  var onWalkExit = options.onWalkExit || function () {};

  if (!canvas || typeof window === 'undefined') {
    return noopController();
  }

  var renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas: canvas,
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
  } catch (err) {
    return noopController();
  }

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;

  // Transparent 2D overlay canvas for optional crisp labels, camera pins, compass & sunlight labels
  var overlayCanvas = null;
  var overlayCtx = null;
  if (canvas.parentElement && typeof document !== 'undefined') {
    overlayCanvas = document.createElement('canvas');
    overlayCanvas.setAttribute('aria-hidden', 'true');
    overlayCanvas.style.position = 'absolute';
    overlayCanvas.style.inset = '0';
    overlayCanvas.style.width = '100%';
    overlayCanvas.style.height = '100%';
    overlayCanvas.style.pointerEvents = 'none';
    overlayCanvas.style.zIndex = '5';
    canvas.parentElement.appendChild(overlayCanvas);
    overlayCtx = overlayCanvas.getContext('2d');
  }

  var pbrLib = createPbrTextureLibrary({
    maxAnisotropy: 1, // Keep texture sampling affordable on mobile and software WebGL.
    size: 512,
  });

  var scene = new THREE.Scene();
  scene.background = new THREE.Color('#FAF9F7');

  var camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.10, 600);

  // =========================================================================
  // Procedural Scenic Sky Dome (Airy Blue-White Day / Sunset Glow + Misty Hills + Distant Skyline)
  // =========================================================================
  var skyUniforms = {
    uZenith: { value: new THREE.Color('#8BC0EC') },
    uHorizon: { value: new THREE.Color('#F5F2EC') },
    uGlow: { value: new THREE.Color('#FFF7E8') },
    uSunDir: { value: new THREE.Vector3(-0.6, 0.25, 0.7).normalize() },
    uGlowStrength: { value: 0.45 },
    uHorizonAccent: { value: new THREE.Color('#CDD7E1') },
    uCityTint: { value: new THREE.Color('#BCC5CE') },
  };
  var skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: skyUniforms,
    vertexShader: [
      'varying vec3 vWorldPos;',
      'void main() {',
      '  vec4 wp = modelMatrix * vec4(position, 1.0);',
      '  vWorldPos = wp.xyz;',
      '  gl_Position = projectionMatrix * viewMatrix * wp;',
      '}',
    ].join('\n'),
    fragmentShader: [
      'uniform vec3 uZenith;',
      'uniform vec3 uHorizon;',
      'uniform vec3 uGlow;',
      'uniform vec3 uSunDir;',
      'uniform float uGlowStrength;',
      'uniform vec3 uHorizonAccent;',
      'uniform vec3 uCityTint;',
      'varying vec3 vWorldPos;',
      'float hash1(float n) { return fract(sin(n * 127.1) * 43758.5453); }',
      'void main() {',
      '  vec3 dir = normalize(vWorldPos);',
      '  float h = clamp(dir.y * 1.48, 0.0, 1.0);',
      '  vec3 col = mix(uHorizon, uZenith, pow(h, 0.52));',
      '  float sunAmt = max(dot(dir, normalize(uSunDir)), 0.0);',
      '  col += uGlow * pow(sunAmt, 5.5) * uGlowStrength;',
      '  float az = atan(dir.x, dir.z);',
      '  // Soft layered distant mountains above horizon',
      '  float mtnFar = 0.048 + 0.026 * sin(az * 3.0 + 0.8) + 0.014 * sin(az * 7.0 - 1.2) + 0.008 * cos(az * 11.0);',
      '  float mtnNear = 0.024 + 0.016 * sin(az * 4.0 - 0.6) + 0.009 * cos(az * 9.0 + 2.1);',
      '  if (dir.y >= -0.02 && dir.y < mtnFar) {',
      '    float fade = smoothstep(mtnFar, mtnFar - 0.014, dir.y);',
      '    col = mix(col, mix(uHorizon, uHorizonAccent, 0.42), fade * 0.65);',
      '  }',
      '  // Subtle low-saturation distant architectural skyline silhouette',
      '  float sector = floor((az + 3.14159265) * 14.0);',
      '  float bH = 0.012 + hash1(sector) * 0.036 * step(0.32, hash1(sector + 19.3));',
      '  if (dir.y >= -0.015 && dir.y < bH) {',
      '    float bMask = smoothstep(bH, bH - 0.004, dir.y);',
      '    col = mix(col, mix(uHorizon, uCityTint, 0.45), bMask * 0.58);',
      '  }',
      '  if (dir.y >= -0.02 && dir.y < mtnNear) {',
      '    float nFade = smoothstep(mtnNear, mtnNear - 0.01, dir.y);',
      '    col = mix(col, mix(uHorizon, uHorizonAccent, 0.28), nFade * 0.48);',
      '  }',
      '  if (dir.y < 0.0) {',
      '    col = mix(uHorizon * 0.90, uHorizonAccent * 0.72, clamp(-dir.y * 2.4, 0.0, 1.0));',
      '  }',
      '  gl_FragColor = vec4(col, 1.0);',
      '}',
    ].join('\n'),
  });
  var skyDome = new THREE.Mesh(new THREE.SphereGeometry(260, 48, 24), skyMat);
  skyDome.position.set(5.8, 0, 6.6);
  skyDome.visible = false;
  scene.add(skyDome);

  // =========================================================================
  // Lighting Rig (Sun + Hemisphere + Ambient Bounce + Dual Soft Fill + room-specific indoor fixtures)
  // =========================================================================
  var ambientLight = new THREE.AmbientLight('#FFFDF9', 0.28);
  scene.add(ambientLight);

  var hemiLight = new THREE.HemisphereLight('#FFFFFF', '#E2DBD0', 1.24);
  hemiLight.position.set(5.8, 25, 6.6);
  scene.add(hemiLight);

  var sunLight = new THREE.DirectionalLight('#FFF9F0', 2.15);
  sunLight.position.set(16, 26, 20);
  sunLight.target.position.set(5.8, 0.5, 6.6);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.width = 2048;
  sunLight.shadow.mapSize.height = 2048;
  sunLight.shadow.camera.near = 1;
  sunLight.shadow.camera.far = 160;
  sunLight.shadow.camera.left = -14;
  sunLight.shadow.camera.right = 14;
  sunLight.shadow.camera.top = 14;
  sunLight.shadow.camera.bottom = -14;
  sunLight.shadow.radius = 3;
  sunLight.shadow.bias = -0.00025;
  sunLight.shadow.normalBias = 0.014;
  scene.add(sunLight);
  scene.add(sunLight.target);

  var fillLight = new THREE.DirectionalLight('#EBF2FA', 0.68);
  fillLight.position.set(-14, 18, -12);
  scene.add(fillLight);

  var bounceLight = new THREE.DirectionalLight('#FFF3E2', 0.36);
  bounceLight.position.set(8, -10, 14);
  scene.add(bounceLight);

  // =========================================================================
  // Shared PBR Materials Library
  // =========================================================================
  var emissiveMaterials = [];
  function makeEmissiveMat(hexColor, emissiveHex, roughness) {
    var m = new THREE.MeshStandardMaterial({
      color: hexColor,
      emissive: new THREE.Color(emissiveHex),
      emissiveIntensity: 0.65,
      roughness: roughness !== undefined ? roughness : 0.35,
      metalness: 0.0,
    });
    emissiveMaterials.push(m);
    return m;
  }

  var mats = {
    wall: new THREE.MeshStandardMaterial({
      color: '#FAF8F4', vertexColors: true,
      map: pbrLib.textures.plasterWall.map,
      bumpMap: pbrLib.textures.plasterWall.bumpMap,
      bumpScale: 0.005,
      roughness: 0.84,
      metalness: 0.0,
    }),
    ceiling: new THREE.MeshStandardMaterial({
      color: '#FCFBF8',
      map: pbrLib.textures.plasterWall.map,
      roughness: 0.88,
      metalness: 0.0,
    }),
    podium: new THREE.MeshStandardMaterial({ color: '#ECE7DF', roughness: 0.86 }),
    walnut: new THREE.MeshStandardMaterial({
      color: '#C79F7D',
      map: pbrLib.textures.walnutPlank.map,
      bumpMap: pbrLib.textures.walnutPlank.bumpMap,
      bumpScale: 0.012,
      roughness: 0.48,
      metalness: 0.04,
    }),
    walnutDark: new THREE.MeshStandardMaterial({ color: '#6E503B', roughness: 0.54, metalness: 0.05 }),
    walnutFluted: new THREE.MeshStandardMaterial({
      color: '#D2A682',
      map: pbrLib.textures.walnutFluted.map,
      bumpMap: pbrLib.textures.walnutFluted.bumpMap,
      bumpScale: 0.038,
      roughness: 0.50,
      metalness: 0.04,
    }),
    creamCab: new THREE.MeshStandardMaterial({ color: '#FAF8F4', roughness: 0.38, metalness: 0.02 }),
    marbleTop: new THREE.MeshStandardMaterial({
      color: '#FCFAF7',
      map: pbrLib.textures.tileBath.map,
      bumpMap: pbrLib.textures.tileBath.bumpMap,
      bumpScale: 0.004,
      roughness: 0.24,
      metalness: 0.03,
    }),
    frameBlack: new THREE.MeshStandardMaterial({ color: '#393a3c', roughness: 0.40, metalness: 0.26 }),
    darkMetal: new THREE.MeshStandardMaterial({ color: '#515253', roughness: 0.45, metalness: 0.34 }),
    chrome: new THREE.MeshStandardMaterial({ color: '#C0BDB7', roughness: 0.20, metalness: 0.82 }),
    brass: new THREE.MeshStandardMaterial({ color: '#A37B50', roughness: 0.30, metalness: 0.68 }),
    glass: new THREE.MeshPhysicalMaterial({
      color: '#DDF0FA',
      transparent: true,
      opacity: 0.18,
      roughness: 0.06,
      metalness: 0.04,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
    frostedGlass: new THREE.MeshPhysicalMaterial({
      color: '#E6EDF0',
      transparent: true,
      opacity: 0.38,
      roughness: 0.42,
      metalness: 0.02,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
    mirror: new THREE.MeshStandardMaterial({ color: '#DDE7ED', roughness: 0.06, metalness: 0.82 }),
    sheer: new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      transparent: true,
      opacity: 0.34,
      roughness: 0.90,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
    curtainDark: new THREE.MeshStandardMaterial({ color: '#B4ACA2', roughness: 0.88 }),
    sofaMain: new THREE.MeshStandardMaterial({
      color: '#EFEBE4',
      map: pbrLib.textures.linenFabric.map,
      bumpMap: pbrLib.textures.linenFabric.bumpMap,
      bumpScale: 0.010,
      roughness: 0.90,
    }),
    sofaBack: new THREE.MeshStandardMaterial({
      color: '#E4DED4',
      map: pbrLib.textures.linenFabric.map,
      roughness: 0.90,
    }),
    rug: new THREE.MeshStandardMaterial({
      color: '#EAE4DA',
      map: pbrLib.textures.linenFabric.map,
      bumpMap: pbrLib.textures.linenFabric.bumpMap,
      bumpScale: 0.016,
      roughness: 0.94,
    }),
    pillowTerra: new THREE.MeshStandardMaterial({ color: '#B86E50', roughness: 0.86 }),
    pillowSage: new THREE.MeshStandardMaterial({ color: '#7D8E79', roughness: 0.86 }),
    pillowCream: new THREE.MeshStandardMaterial({ color: '#FAF7F2', roughness: 0.88 }),
    duvet: new THREE.MeshStandardMaterial({
      color: '#FAF7F2',
      map: pbrLib.textures.linenFabric.map,
      roughness: 0.88,
    }),
    throwBlanket: new THREE.MeshStandardMaterial({ color: '#B29B84', roughness: 0.90 }),
    throwCamel: new THREE.MeshStandardMaterial({
      color: '#CEB598',
      map: pbrLib.textures.linenFabric.map,
      roughness: 0.88,
    }),
    stoneTable: new THREE.MeshStandardMaterial({ color: '#F0ECE5', roughness: 0.34, metalness: 0.04 }),
    ceramic: new THREE.MeshStandardMaterial({ color: '#FCFBF8', roughness: 0.22, metalness: 0.05 }),
    leafDark: new THREE.MeshStandardMaterial({ color: '#476846', roughness: 0.62, side: THREE.DoubleSide }),
    leafLight: new THREE.MeshStandardMaterial({ color: '#61855C', roughness: 0.60, side: THREE.DoubleSide }),
    planter: new THREE.MeshStandardMaterial({ color: '#F2EFE8', roughness: 0.70 }),
    soil: new THREE.MeshStandardMaterial({ color: '#54463B', roughness: 0.95 }),
    ledWarm: makeEmissiveMat('#FFF6E3', '#FFD28A', 0.18),
    bulbWarm: makeEmissiveMat('#FFFAF0', '#FFDC9C', 0.12),
    lampShade: makeEmissiveMat('#FCF7EE', '#FFD594', 0.75),
  };

  // Floor materials per zone material type (high-reflectance airy tones!)
  function makeFloorMat(type, w, d) {
    if (type === 'walnutPlank') {
      var p = pbrLib.cloneRepeat(pbrLib.textures.walnutPlank, Math.max(1, w / 2.2), Math.max(1, d / 2.2));
      return new THREE.MeshStandardMaterial({
        color: '#F2E4D4',
        map: p.map,
        bumpMap: p.bumpMap,
        bumpScale: 0.012,
        roughness: 0.44,
        metalness: 0.04,
      });
    }
    if (type === 'gymRubber') {
      var g = pbrLib.cloneRepeat(pbrLib.textures.gymRubber, Math.max(1, w / 1.4), Math.max(1, d / 1.4));
      return new THREE.MeshStandardMaterial({
        color: '#e1dcd6',
        map: g.map,
        bumpMap: g.bumpMap,
        bumpScale: 0.016,
        roughness: 0.84,
        metalness: 0.02,
      });
    }
    if (type === 'tileBath') {
      var b = pbrLib.cloneRepeat(pbrLib.textures.tileBath, Math.max(1, w / 1.6), Math.max(1, d / 1.6));
      return new THREE.MeshStandardMaterial({
        color: '#F4F2ED',
        map: b.map,
        bumpMap: b.bumpMap,
        bumpScale: 0.006,
        roughness: 0.36,
        metalness: 0.03,
      });
    }
    var t = pbrLib.cloneRepeat(pbrLib.textures.tileLight, Math.max(1, w / 2.4), Math.max(1, d / 2.4));
    return new THREE.MeshStandardMaterial({
      color: '#F8F6F2',
      map: t.map,
      bumpMap: t.bumpMap,
      bumpScale: 0.006,
      roughness: 0.38,
      metalness: 0.04,
    });
  }

  // =========================================================================
  // Scene Hierarchy Groups
  // =========================================================================
  var baseSlabGroup = new THREE.Group();
  var floorGroup = new THREE.Group();
  var wallsGroup = new THREE.Group();
  var ceilingGroup = new THREE.Group();
  var furnitureGroup = new THREE.Group();
  var glassDoorGroup = new THREE.Group();
  var sunlightContextGroup = new THREE.Group();

  scene.add(baseSlabGroup);
  scene.add(floorGroup);
  scene.add(wallsGroup);
  scene.add(ceilingGroup);
  scene.add(furnitureGroup);
  scene.add(glassDoorGroup);
  scene.add(sunlightContextGroup);

  var WALL_FULL_H = 2.95;
  var WALL_CUT_H = 1.96;
  var WIN_TOP = 2.74;
  var BAL_WIN_TOP = 2.82;
  var DOOR_H = 2.26;
  var EXT_T = 0.20;

  // Dynamic cutaway registry (walls + tall full-height cabinetry sliced cleanly in 3D cutaway!)
  var cutawayItems = [];
  var upperOnlyMeshes = [];
  var floorMeshes = [];

  function addCutawayBox(parent, x0, y0, z0, x1, y1, z1, mat, side, opts) {
    var o = opts || {};
    var w = Math.max(0.004, Math.abs(x1 - x0));
    var h = Math.max(0.004, Math.abs(y1 - y0));
    var d = Math.max(0.004, Math.abs(z1 - z0));
    var geo = new THREE.BoxGeometry(w, h, d);
    geo.translate(0, h * 0.5, 0);
    var mesh = new THREE.Mesh(geo, mat);
    mesh.position.set((x0 + x1) * 0.5, y0, (z0 + z1) * 0.5);
    mesh.castShadow = o.castShadow !== undefined ? o.castShadow : !mat.transparent;
    mesh.receiveShadow = o.receiveShadow !== undefined ? o.receiveShadow : true;
    parent.add(mesh);
    cutawayItems.push({ mesh: mesh, side: side || 'cabinet', baseY: y0, fullH: h, isGlass: !!mat.transparent });
    return mesh;
  }

  function addBox(parent, x0, y0, z0, x1, y1, z1, mat, opts) {
    var o = opts || {};
    var w = Math.max(0.004, Math.abs(x1 - x0));
    var h = Math.max(0.004, Math.abs(y1 - y0));
    var d = Math.max(0.004, Math.abs(z1 - z0));
    var geo = new THREE.BoxGeometry(w, h, d);
    var mesh = new THREE.Mesh(geo, mat);
    var cx = (x0 + x1) * 0.5;
    var cy = (y0 + y1) * 0.5;
    var cz = (z0 + z1) * 0.5;
    if (o.rotY) {
      var pivX = o.pivX !== undefined ? o.pivX : cx;
      var pivZ = o.pivZ !== undefined ? o.pivZ : cz;
      var g = new THREE.Group();
      g.position.set(pivX, 0, pivZ);
      g.rotation.y = -o.rotY;
      mesh.position.set(cx - pivX, cy, cz - pivZ);
      g.add(mesh);
      parent.add(g);
    } else {
      mesh.position.set(cx, cy, cz);
      parent.add(mesh);
    }
    mesh.castShadow = o.castShadow !== undefined ? o.castShadow : !mat.transparent;
    mesh.receiveShadow = o.receiveShadow !== undefined ? o.receiveShadow : true;
    return mesh;
  }

  function addCyl(parent, x, y, z, rTop, rBot, h, mat, segs, cast) {
    var mesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, segs || 18), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = cast !== undefined ? cast : true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  // Helper: softly beveled architectural furniture box (catches realistic edge highlights, zero sharp CG corners)
  function addBeveledBox(parent, x0, y0, z0, x1, y1, z1, mat, bevel, opts) {
    var o = opts || {};
    var w = Math.max(0.008, Math.abs(x1 - x0));
    var h = Math.max(0.008, Math.abs(y1 - y0));
    var d = Math.max(0.008, Math.abs(z1 - z0));
    var r = Math.min(bevel || 0.008, w * 0.28, h * 0.35, d * 0.28);
    var geo = new THREE.BoxGeometry(w, h, d, 6, 4, 6);
    var pos = geo.attributes.position;
    var hw = w * 0.5 - r;
    var hh = h * 0.5 - r;
    var hd = d * 0.5 - r;
    for (var i = 0; i < pos.count; i++) {
      var px = pos.getX(i);
      var py = pos.getY(i);
      var pz = pos.getZ(i);
      var cx = Math.max(-hw, Math.min(hw, px));
      var cy = Math.max(-hh, Math.min(hh, py));
      var cz = Math.max(-hd, Math.min(hd, pz));
      var dx = px - cx;
      var dy = py - cy;
      var dz = pz - cz;
      var len = Math.hypot(dx, dy, dz);
      if (len > 1e-6) {
        pos.setXYZ(i, cx + (dx / len) * r, cy + (dy / len) * r, cz + (dz / len) * r);
      }
    }
    geo.computeVertexNormals();
    var mesh = new THREE.Mesh(geo, mat);
    mesh.position.set((x0 + x1) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5);
    mesh.castShadow = o.castShadow !== undefined ? o.castShadow : !mat.transparent;
    mesh.receiveShadow = o.receiveShadow !== undefined ? o.receiveShadow : true;
    parent.add(mesh);
    return mesh;
  }

  // Helper: organic sculpted soft-body cushion / pillow / duvet with smooth loft, rounded seams & gentle fabric folds
  function addSoftCushion(parent, x0, y0, z0, x1, y1, z1, mat, opts) {
    var o = opts || {};
    var w = Math.max(0.02, Math.abs(x1 - x0));
    var h = Math.max(0.02, Math.abs(y1 - y0));
    var d = Math.max(0.02, Math.abs(z1 - z0));
    var segX = o.segX || Math.min(18, Math.max(8, Math.round(w * 12)));
    var segY = o.segY || Math.min(10, Math.max(5, Math.round(h * 24)));
    var segZ = o.segZ || Math.min(18, Math.max(8, Math.round(d * 12)));
    var geo = new THREE.BoxGeometry(w, h, d, segX, segY, segZ);
    var pos = geo.attributes.position;
    var hw = w * 0.5;
    var hh = h * 0.5;
    var hd = d * 0.5;
    var roundness = o.roundness !== undefined ? o.roundness : 0.42;
    var loft = o.loft !== undefined ? o.loft : 0.20;
    var pinch = o.pinch !== undefined ? o.pinch : 0.0;
    var foldAmp = o.foldAmp !== undefined ? o.foldAmp : 0.0;
    var foldFreq = o.foldFreq !== undefined ? o.foldFreq : 3.2;
    var power = o.power !== undefined ? o.power : 2.6;
    var flatBottom = o.flatBottom !== undefined ? o.flatBottom : true;

    for (var i = 0; i < pos.count; i++) {
      var nx = pos.getX(i) / hw;
      var ny = pos.getY(i) / hh;
      var nz = pos.getZ(i) / hd;

      // Smooth superellipsoid rounding toward soft cushion contour
      var rNorm = Math.pow(
        Math.pow(Math.abs(nx), power) + Math.pow(Math.abs(ny), power) + Math.pow(Math.abs(nz), power),
        1 / power,
      );
      var blend = roundness * (1 - 1 / Math.max(1, rNorm));
      var sx = nx * (1 - blend);
      var sy = ny * (1 - blend * (flatBottom && ny < 0 ? 0.32 : 0.92));
      var sz = nz * (1 - blend);

      // Center pillow puff / loft on top & upright face
      var radial2 = Math.min(1, sx * sx + sz * sz);
      var dome = Math.max(0, 1 - radial2);
      if (sy > -0.15) {
        sy += dome * loft * (0.45 + 0.55 * Math.max(0, sy));
      }

      // Pinched edge seam for throw pillows & sleeping pillows
      if (pinch > 0) {
        var edgeFactor = Math.max(0, 1 - Math.abs(sy) * 2.2);
        var cornerFactor = Math.pow(Math.abs(sx * sz), 0.7);
        sy *= 1 - pinch * 0.35 * cornerFactor;
        sx *= 1 + pinch * 0.06 * edgeFactor * cornerFactor;
        sz *= 1 + pinch * 0.06 * edgeFactor * cornerFactor;
      }

      // Subtle organic cloth folds (duvets, blankets, bay cushions)
      if (foldAmp > 0 && sy > -0.25) {
        var w1 = Math.sin(sx * foldFreq * Math.PI + sz * 1.4) * Math.cos(sz * (foldFreq * 0.7) * Math.PI - sx * 0.9);
        var w2 = Math.sin((sx + sz) * foldFreq * 1.8) * 0.45;
        var edgeFade = Math.max(0, 1 - Math.pow(Math.max(Math.abs(sx), Math.abs(sz)), 4));
        sy += (w1 + w2) * foldAmp * edgeFade;
      }

      // Keep bottom grounded cleanly so cushions never hover
      if (flatBottom && sy < -1.0) sy = -1.0;

      pos.setXYZ(i, sx * hw, sy * hh, sz * hd);
    }
    geo.computeVertexNormals();
    var mesh = new THREE.Mesh(geo, mat);
    var cx = (x0 + x1) * 0.5;
    var cy = (y0 + y1) * 0.5;
    var cz = (z0 + z1) * 0.5;
    if (o.rotY) {
      var pivX = o.pivX !== undefined ? o.pivX : cx;
      var pivZ = o.pivZ !== undefined ? o.pivZ : cz;
      var g = new THREE.Group();
      g.position.set(pivX, 0, pivZ);
      g.rotation.y = -o.rotY;
      mesh.position.set(cx - pivX, cy, cz - pivZ);
      g.add(mesh);
      parent.add(g);
    } else {
      mesh.position.set(cx, cy, cz);
      parent.add(mesh);
    }
    mesh.castShadow = o.castShadow !== undefined ? o.castShadow : true;
    mesh.receiveShadow = o.receiveShadow !== undefined ? o.receiveShadow : true;
    return mesh;
  }

  // Helper: lathed stoneware ceramic dinner plate with real rim thickness, concave well & foot ring
  function addCeramicPlate(parent, x, y, z, radius, mat) {
    var r = radius || 0.115;
    var pts = [
      new THREE.Vector2(0.0, 0.002),
      new THREE.Vector2(r * 0.56, 0.002),
      new THREE.Vector2(r * 0.60, 0.000),
      new THREE.Vector2(r * 0.65, 0.000),
      new THREE.Vector2(r * 0.72, 0.005),
      new THREE.Vector2(r * 0.94, 0.015),
      new THREE.Vector2(r * 1.00, 0.022),
      new THREE.Vector2(r * 0.98, 0.024),
      new THREE.Vector2(r * 0.90, 0.022),
      new THREE.Vector2(r * 0.72, 0.012),
      new THREE.Vector2(r * 0.56, 0.007),
      new THREE.Vector2(0.0, 0.006),
    ];
    var geo = new THREE.LatheGeometry(pts, 28);
    geo.computeVertexNormals();
    var mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  // Helper: add a smart-cutaway wall segment (scales smoothly from y=0 upwards)
  function addWall(x0, z0, x1, z1, side, y0, y1, mat) {
    var bottom = y0 !== undefined ? y0 : 0;
    var top = y1 !== undefined ? y1 : WALL_FULL_H;
    var h = Math.max(0.01, top - bottom);
    var w = Math.max(0.01, Math.abs(x1 - x0));
    var d = Math.max(0.01, Math.abs(z1 - z0));
    var geo = new THREE.BoxGeometry(w, h, d);
    // Anchor pivot at bottom so scale.y lowers wall cleanly to floor
    geo.translate(0, h * 0.5, 0);
    if (!mat) {
      // Tint the cut face, retaining one draw call per segment.
      const normal = geo.getAttribute('normal');
      const cap = new THREE.Color('#b8ac9c');
      const colors = new THREE.BufferAttribute(new Float32Array(normal.count * 3).fill(1), 3);
      for (let i = 0; i < normal.count; i++) {
        if (normal.getY(i) > 0.9) colors.setXYZ(i, cap.r, cap.g, cap.b);
      }
      geo.setAttribute('color', colors);
    }
    var mesh = new THREE.Mesh(geo, mat || mats.wall);
    mesh.position.set((x0 + x1) * 0.5, bottom, (z0 + z1) * 0.5);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    wallsGroup.add(mesh);
    if (bottom > 1.8) {
      upperOnlyMeshes.push(mesh);
    } else {
      cutawayItems.push({ mesh: mesh, side: side, baseY: bottom, fullH: h, isGlass: false });
    }
    return mesh;
  }

  function addWindowPane(x0, y0, z0, x1, y1, z1, side, isFrame) {
    var h = Math.max(0.01, y1 - y0);
    var w = Math.max(0.01, Math.abs(x1 - x0));
    var d = Math.max(0.01, Math.abs(z1 - z0));
    var geo = new THREE.BoxGeometry(w, h, d);
    geo.translate(0, h * 0.5, 0);
    var mesh = new THREE.Mesh(geo, isFrame ? mats.frameBlack : mats.glass);
    mesh.position.set((x0 + x1) * 0.5, y0, (z0 + z1) * 0.5);
    mesh.castShadow = !!isFrame;
    mesh.receiveShadow = false;
    wallsGroup.add(mesh);
    cutawayItems.push({ mesh: mesh, side: side, baseY: y0, fullH: h, isGlass: true });
    return mesh;
  }

  // Sculptural botanical potted plant (rimmed stoneware planter + branching stems + arched cupped fiddle-leaf blades)
  function addPottedPlant(parent, x, z, scale) {
    var s = scale || 1.0;
    var g = new THREE.Group();
    g.position.set(x, 0.01, z);
    // Rimmed lathed stoneware ceramic planter (real wall thickness & subtle organic taper)
    var potPts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.128 * s, 0.0),
      new THREE.Vector2(0.148 * s, 0.07 * s),
      new THREE.Vector2(0.168 * s, 0.24 * s),
      new THREE.Vector2(0.172 * s, 0.315 * s),
      new THREE.Vector2(0.164 * s, 0.326 * s),
      new THREE.Vector2(0.148 * s, 0.324 * s),
      new THREE.Vector2(0.144 * s, 0.285 * s),
      new THREE.Vector2(0.0, 0.285 * s),
    ];
    var potMesh = new THREE.Mesh(new THREE.LatheGeometry(potPts, 24), mats.planter);
    potMesh.castShadow = true;
    potMesh.receiveShadow = true;
    g.add(potMesh);
    // Mound of dark organic soil
    addCyl(g, 0, 0.295 * s, 0, 0.146 * s, 0.148 * s, 0.022 * s, mats.soil, 16, false);
    // Multi-stem branching woody trunks
    var stems = [
      { bx: 0.0, bz: 0.0, tx: 0.02 * s, tz: -0.01 * s, h: 0.68 * s, rTop: 0.011 * s, rBot: 0.020 * s },
      { bx: -0.02 * s, bz: 0.015 * s, tx: -0.10 * s, tz: 0.08 * s, h: 0.56 * s, rTop: 0.008 * s, rBot: 0.015 * s },
      { bx: 0.018 * s, bz: -0.015 * s, tx: 0.11 * s, tz: -0.07 * s, h: 0.60 * s, rTop: 0.008 * s, rBot: 0.015 * s },
    ];
    for (var sti = 0; sti < stems.length; sti++) {
      var st = stems[sti];
      var curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(st.bx, 0.29 * s, st.bz),
        new THREE.Vector3((st.bx + st.tx) * 0.48, (0.29 + st.h * 0.45) * s, (st.bz + st.tz) * 0.48),
        new THREE.Vector3(st.tx, (0.29 + st.h) * s, st.tz),
      ]);
      var stemMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 10, st.rBot * 0.72, 7, false), mats.walnutDark);
      stemMesh.castShadow = true;
      stemMesh.receiveShadow = true;
      g.add(stemMesh);
    }
    // Arched, slightly cupped organic fiddle-leaf blade geometry (NOT flat triangles or squashed balls!)
    function buildCurvedLeafGeo(len, wid) {
      var lg = new THREE.PlaneGeometry(len, wid, 8, 5);
      lg.rotateX(-Math.PI * 0.5);
      lg.translate(len * 0.5, 0, 0);
      var lp = lg.attributes.position;
      for (var i = 0; i < lp.count; i++) {
        var u = Math.max(0, Math.min(1, lp.getX(i) / len)); // 0 at petiole base -> 1 at leaf tip
        var v = Math.max(-1, Math.min(1, lp.getZ(i) / (wid * 0.5))); // -1..1 across blade width
        // Fiddle-leaf silhouette: slender petiole pinch -> lush rounded mid/upper lobe -> soft point
        var outline = Math.sin(Math.pow(Math.max(0.001, u), 0.72) * Math.PI);
        var waist = 1.0 - 0.14 * Math.exp(-Math.pow((u - 0.34) / 0.16, 2));
        var zOut = v * (wid * 0.5) * outline * waist;
        // Graceful longitudinal arch (rises from stem, droops gently toward tip)
        var arch = Math.sin(u * Math.PI * 0.85) * (len * 0.16) - Math.pow(u, 2.2) * (len * 0.14);
        // Subtle transverse cupping + midrib valley + natural organic margin wave
        var cup = Math.abs(v) * Math.abs(v) * (wid * 0.12) * outline;
        var ruffle = Math.sin(u * Math.PI * 4.0) * (Math.abs(v) * 0.007 * s);
        lp.setXYZ(i, u * len, arch + cup + ruffle, zOut);
      }
      lg.computeVertexNormals();
      return lg;
    }
    var leafGeoLg = buildCurvedLeafGeo(0.27 * s, 0.175 * s);
    var leafGeoSm = buildCurvedLeafGeo(0.20 * s, 0.135 * s);
    var layers = [
      { y: 0.44, r: 0.05, n: 5, pitch: -0.22, big: true },
      { y: 0.60, r: 0.06, n: 6, pitch: -0.06, big: true },
      { y: 0.76, r: 0.05, n: 6, pitch: 0.14, big: true },
      { y: 0.90, r: 0.04, n: 5, pitch: 0.34, big: false },
      { y: 1.00, r: 0.02, n: 4, pitch: 0.56, big: false },
    ];
    for (var li = 0; li < layers.length; li++) {
      var ly = layers[li];
      for (var k = 0; k < ly.n; k++) {
        var ang = (k / ly.n) * Math.PI * 2 + li * 0.92;
        var leaf = new THREE.Mesh(ly.big ? leafGeoLg : leafGeoSm, (k + li) % 2 === 0 ? mats.leafDark : mats.leafLight);
        leaf.position.set(Math.cos(ang) * ly.r * s, ly.y * s, Math.sin(ang) * ly.r * s);
        leaf.rotation.order = 'YXZ';
        leaf.rotation.y = -ang;
        leaf.rotation.z = ly.pitch + ((k % 3) - 1) * 0.08;
        leaf.rotation.x = ((k % 2 === 0 ? 1 : -1) * 0.14);
        leaf.castShadow = true;
        leaf.receiveShadow = true;
        g.add(leaf);
      }
    }
    parent.add(g);
    return g;
  }

  // =========================================================================
  // 1) Architectural Base Podium Slab + 12 Textured PBR Floor Zones (zero coplanar overlaps)
  // =========================================================================
  var slabSpecs = [
    [0.96, -0.220, -0.18, 4.28, -0.000, 3.60],
    [4.05, -0.221, 0.54, 8.60, -0.001, 5.25],
    [8.35, -0.222, 1.54, 11.74, -0.002, 5.30],
    [2.70, -0.223, 3.30, 6.84, -0.003, 7.75],
    [0.96, -0.224, 5.38, 3.00, -0.004, 7.22],
    [-0.18, -0.225, 7.42, 6.84, -0.005, 13.40],
    [6.54, -0.226, 4.98, 10.60, -0.006, 12.28],
  ];
  for (var sbi = 0; sbi < slabSpecs.length; sbi++) {
    var sp = slabSpecs[sbi];
    addBox(baseSlabGroup, sp[0], sp[1], sp[2], sp[3], sp[4], sp[5], mats.podium, { castShadow: false, receiveShadow: true });
  }

  for (var fi = 0; fi < FLOOR_ZONES.length; fi++) {
    var fz = FLOOR_ZONES[fi];
    // Trim Bedroom D floor mesh at x=2.85 where Living starts so tiles meet flush with zero UV Z-fighting
    var fx0 = fz.x0;
    var fx1 = fz.id === 'bedroom-d' ? 2.85 : fz.x1;
    var fw = fx1 - fx0;
    var fd = fz.z1 - fz.z0;
    var fMat = makeFloorMat(fz.material, fw, fd);
    var fMesh = new THREE.Mesh(new THREE.PlaneGeometry(fw, fd), fMat);
    fMesh.rotation.x = -Math.PI * 0.5;
    fMesh.position.set((fx0 + fx1) * 0.5, 0.005, (fz.z0 + fz.z1) * 0.5);
    fMesh.receiveShadow = true;
    fMesh.userData.roomId = fz.roomId || fz.id;
    floorGroup.add(fMesh);
    floorMeshes.push(fMesh);
  }
  // Close interior alcove floor between Entry south wall (z=7.04) and Bedroom D north edge (z=7.58)
  var alcoveFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(2.85 - 1.33, 7.58 - 7.04),
    makeFloorMat('tileLight', 2.85 - 1.33, 7.58 - 7.04),
  );
  alcoveFloor.rotation.x = -Math.PI * 0.5;
  alcoveFloor.position.set((1.33 + 2.85) * 0.5, 0.005, (7.04 + 7.58) * 0.5);
  alcoveFloor.receiveShadow = true;
  alcoveFloor.userData.roomId = 'living';
  floorGroup.add(alcoveFloor);
  floorMeshes.push(alcoveFloor);

  // =========================================================================
  // 2) Architectural Walls, Windows & Doors (with Smart Cutaway Side Tags, zero corner Z-fighting)
  // =========================================================================
  // 2.1 Bedroom A north & west exterior walls (maximized slim-frame tall window)
  addWall(1.13, 0, 1.85, EXT_T, 'north');
  addWall(1.85, 0, 3.44, EXT_T, 'north', 0, 0.38);
  addWindowPane(1.85, 0.38, 0.06, 3.44, WIN_TOP, 0.12, 'north', false);
  addWindowPane(2.63, 0.41, 0.05, 2.658, WIN_TOP, 0.13, 'north', true);
  addWindowPane(1.85, 0.38, 0.05, 3.44, 0.41, 0.13, 'north', true);
  addWall(1.85, 0, 3.44, EXT_T, 'north', WIN_TOP, WALL_FULL_H);
  addWall(3.44, 0, 4.13, EXT_T, 'north');
  addWall(1.13, EXT_T, 1.13 + EXT_T, 3.24, 'west');
  addWall(4.01, EXT_T, 4.13, 0.72, 'north');

  // 2.2 Kitchen & Public Bath north exterior wall
  addWall(4.13, 0.72, 4.58, 0.72 + EXT_T, 'north');
  addWall(4.58, 0.72, 6.22, 0.72 + EXT_T, 'north', 0, 0.94);
  addWindowPane(4.58, 0.94, 0.78, 6.22, WIN_TOP, 0.84, 'north', false);
  addWindowPane(5.38, 0.94, 0.77, 5.408, WIN_TOP, 0.85, 'north', true);
  addWall(4.58, 0.72, 6.22, 0.72 + EXT_T, 'north', WIN_TOP, WALL_FULL_H);
  addWall(6.22, 0.72, 7.06, 0.72 + EXT_T, 'north');
  addWall(7.06, 0.72, 8.02, 0.72 + EXT_T, 'north', 0, 0.58);
  addWindowPane(7.06, 0.58, 0.78, 8.02, WIN_TOP, 0.84, 'north', false);
  addWall(7.06, 0.72, 8.02, 0.72 + EXT_T, 'north', WIN_TOP, WALL_FULL_H);
  addWall(8.02, 0.72, 8.43, 0.72 + EXT_T, 'north');
  addWall(8.23, 0.72 + EXT_T, 8.43, 1.72, 'north');

  // 2.3 Bedroom B north + east exterior walls (dual-aspect maximized slim-frame windows)
  addWall(8.43, 1.72, 9.14, 1.72 + EXT_T, 'north');
  addWall(9.14, 1.72, 10.82, 1.72 + EXT_T, 'north', 0, 0.38);
  addWindowPane(9.14, 0.38, 1.78, 10.82, WIN_TOP, 1.84, 'north', false);
  addWindowPane(9.96, 0.408, 1.77, 9.988, WIN_TOP, 1.85, 'north', true);
  addWindowPane(9.14, 0.38, 1.77, 10.82, 0.408, 1.85, 'north', true);
  addWall(9.14, 1.72, 10.82, 1.72 + EXT_T, 'north', WIN_TOP, WALL_FULL_H);
  addWall(10.82, 1.72, 11.56, 1.72 + EXT_T, 'north');
  addWall(11.36, 1.72 + EXT_T, 11.56, 2.46, 'east');
  addWall(11.36, 2.46, 11.56, 4.30, 'east', 0, 0.38);
  addWindowPane(11.42, 0.38, 2.46, 11.48, WIN_TOP, 4.30, 'east', false);
  addWindowPane(11.41, 0.408, 3.36, 11.49, WIN_TOP, 3.388, 'east', true);
  addWindowPane(11.41, 0.38, 2.46, 11.49, 0.408, 4.30, 'east', true);
  addWall(11.36, 2.46, 11.56, 4.30, 'east', WIN_TOP, WALL_FULL_H);
  addWall(11.36, 4.30, 11.56, 5.13, 'east');
  // Bedroom B south exposed exterior short segment (strictly east of master-bath shared wall x=10.43; schematic sill/mullion pending on-site re-measurement)
  addWall(10.23, 4.93, 10.56, 5.13, 'south');
  addWall(10.56, 4.93, 11.24, 5.13, 'south', 0, 0.86);
  addWindowPane(10.56, 0.86, 5.00, 11.24, WIN_TOP, 5.06, 'south', false);
  addWindowPane(10.56, 0.86, 4.99, 10.60, WIN_TOP, 5.07, 'south', true);
  addWindowPane(11.20, 0.86, 4.99, 11.24, WIN_TOP, 5.07, 'south', true);
  addWindowPane(10.56, 0.86, 4.99, 11.24, 0.90, 5.07, 'south', true);
  addWindowPane(10.56, WIN_TOP - 0.04, 4.99, 11.24, WIN_TOP, 5.07, 'south', true);
  addWindowPane(10.59, 1.48, 4.975, 10.62, 1.60, 4.995, 'south', true); // schematic window handle
  addWall(10.56, 4.93, 11.24, 5.13, 'south', WIN_TOP, WALL_FULL_H);
  addWall(11.24, 4.93, 11.36, 5.13, 'south');
  // Delicate sheer white curtains framing Bedroom B's north & east windows (interior/walk)
  var bedBSheerN1 = addBox(wallsGroup, 9.14, 0.04, 1.93, 9.36, WIN_TOP - 0.02, 1.98, mats.sheer, { castShadow: false });
  var bedBSheerN2 = addBox(wallsGroup, 10.60, 0.04, 1.93, 10.80, WIN_TOP - 0.02, 1.98, mats.sheer, { castShadow: false });
  var bedBSheerE1 = addBox(wallsGroup, 11.30, 0.04, 2.46, 11.35, WIN_TOP - 0.02, 2.68, mats.sheer, { castShadow: false });
  var bedBSheerE2 = addBox(wallsGroup, 11.30, 0.04, 4.08, 11.35, WIN_TOP - 0.02, 4.30, mats.sheer, { castShadow: false });
  upperOnlyMeshes.push(bedBSheerN1, bedBSheerN2, bedBSheerE1, bedBSheerE2);

  // 2.4 Master Bath + Master Suite continuous east projection wall & south bay window with east short corner glass
  addWall(10.23, 5.13, 10.43, 5.58, 'east');
  addWall(10.23, 5.58, 10.43, 6.60, 'east', 0, 0.52);
  const bathPane = addWindowPane(10.29, 0.52, 5.58, 10.35, WIN_TOP, 6.60, 'east', false);
  addWall(10.23, 5.58, 10.43, 6.60, 'east', WIN_TOP, WALL_FULL_H);
  // Continuous solid east projection wall all the way to bay sill edge (z=11.55)
  addWall(10.23, 6.60, 10.43, 11.55, 'east');
  // Straight-front south bay seat (z=11.55..12.10, preserving existing sill depth; no east bay extension)
  addBox(wallsGroup, 7.46, 0, 11.55, 10.43, 0.44, 12.10, mats.marbleTop);
  // East short corner glass strictly within window reveal (z=11.55..11.98) + corner post + south long window
  addWindowPane(10.32, 0.44, 11.55, 10.38, WIN_TOP, 11.98, 'east', false);
  addWindowPane(10.305, 0.44, 11.55, 10.39, WIN_TOP, 11.585, 'east', true);
  addWindowPane(10.305, 0.44, 11.55, 10.39, 0.475, 11.98, 'east', true);
  addWindowPane(10.305, WIN_TOP - 0.035, 11.55, 10.39, WIN_TOP, 11.98, 'east', true);
  addWindowPane(7.46, 0.44, 11.98, 10.32, WIN_TOP, 12.04, 'south', false);
  addWindowPane(7.46, 0.44, 11.96, 7.50, WIN_TOP, 12.05, 'south', true);
  addWindowPane(7.46, 0.44, 11.96, 10.38, 0.475, 12.05, 'south', true);
  addWindowPane(7.46, WIN_TOP - 0.035, 11.96, 10.38, WIN_TOP, 12.05, 'south', true);
  addWindowPane(10.305, 0.44, 11.96, 10.39, WIN_TOP, 12.05, 'south', true);
  // Schematic vertical mullions + preserved site horizontal transom & black safety guardrail (pending site re-measurement)
  addWindowPane(8.41, 0.475, 11.965, 8.44, WIN_TOP - 0.035, 12.045, 'south', true);
  addWindowPane(9.36, 0.475, 11.965, 9.39, WIN_TOP - 0.035, 12.045, 'south', true);
  addWindowPane(7.46, 1.98, 11.96, 10.38, 2.02, 12.05, 'south', true);
  addWindowPane(10.305, 1.98, 11.55, 10.39, 2.02, 11.98, 'east', true);
  // Matte-black interior safety guardrail along south window & east short return (retained per site photo)
  addWindowPane(7.48, 1.12, 11.895, 10.285, 1.155, 11.93, 'south', true);
  addWindowPane(7.48, 0.78, 11.90, 10.285, 0.805, 11.925, 'south', true);
  addWindowPane(10.255, 1.12, 11.56, 10.285, 1.155, 11.93, 'east', true);
  addWindowPane(10.255, 0.78, 11.56, 10.285, 0.805, 11.925, 'east', true);
  for (const gx of [7.50, 8.42, 9.37, 10.265]) {
    addWindowPane(gx - 0.012, 0.44, 11.90, gx + 0.012, 1.14, 11.925, 'south', true);
  }
  addWindowPane(10.255, 0.44, 11.56, 10.285, 1.14, 11.585, 'east', true);
  addWall(10.23, 11.55, 10.43, 11.90, 'east', WIN_TOP, WALL_FULL_H);
  addWall(7.46, 11.90, 10.43, 12.10, 'south', WIN_TOP, WALL_FULL_H);
  addWall(6.68, 11.90, 7.46, 12.10, 'south');

  // 2.5 West exterior wall (Dining 2.11m coffee bar wall + Entry + Bedroom D 3.68m wall, zero overlaps)
  addWall(1.13, 3.24, 2.95, 3.44, 'west');
  addWall(2.76, 3.44, 2.96, 5.45, 'west');
  addWall(1.13, 5.45, 2.96, 5.61, 'west');
  addWall(1.13, 5.61, 1.33, 5.76, 'west');
  addWall(1.15, 5.76, 1.29, 6.82, 'west', 0, DOOR_H, mats.walnut); // Entry main door
  addWall(1.13, 5.76, 1.33, 6.82, 'west', DOOR_H, WALL_FULL_H);
  addWall(1.13, 6.82, 1.33, 6.94, 'west');
  addWall(1.13, 6.94, 2.85, 7.10, 'west');
  addWall(1.13, 7.10, 1.33, 7.42, 'west');
  addWall(0, 7.42, 1.33, 7.62, 'west');
  addWall(0, 7.62, EXT_T, 13.22, 'west');

  // 2.6 6.68m South Balcony panoramic glass wall (ultra-slim matte-black frames, tall 2.82m opening!)
  addWall(0.20, 13.02, 6.52, 13.22, 'south', 0, 0.26);
  var winSpan = [0.20, 1.82, 3.44, 5.06, 6.52];
  for (var wi = 0; wi < winSpan.length - 1; wi++) {
    addWindowPane(winSpan[wi] + 0.026, 0.26, 13.09, winSpan[wi + 1] - 0.002, BAL_WIN_TOP - 0.018, 13.15, 'south', false);
    addWindowPane(winSpan[wi], 0.26, 13.07, winSpan[wi] + 0.026, BAL_WIN_TOP - 0.018, 13.17, 'south', true);
  }
  addWindowPane(6.494, 0.26, 13.07, 6.52, BAL_WIN_TOP - 0.018, 13.17, 'south', true);
  addWindowPane(0.20, BAL_WIN_TOP - 0.018, 13.07, 6.52, BAL_WIN_TOP + 0.014, 13.17, 'south', true);
  addWall(0.20, 13.02, 6.52, 13.22, 'south', BAL_WIN_TOP + 0.014, WALL_FULL_H);
  addWall(6.52, 11.57, 6.72, 13.22, 'south');
  // Airy sheer curtains tucked neatly to sides so view is maximally open
  addWindowPane(0.92, 0.04, 12.94, 1.32, BAL_WIN_TOP - 0.02, 13.00, 'south', false).material = mats.sheer;
  addWindowPane(4.92, 0.04, 12.94, 5.26, BAL_WIN_TOP - 0.02, 13.00, 'south', false).material = mats.sheer;

  // 2.7 Interior Partitions (exact 0.12m architectural partition thickness + widened open doorways, zero jamb Z-fighting)
  // Bedroom A doorway: wall opening x=3.10..4.00 (0.90m), net inside jambs x=3.13..3.97 (0.84m–0.86m), east stub 4.00..4.07
  addWall(2.95, 3.32, 3.10, 3.44, 'interior');
  addWall(4.00, 3.32, 4.07, 3.44, 'interior');
  addWall(3.10, 3.32, 4.00, 3.44, 'interior', DOOR_H, WALL_FULL_H);
  addBox(wallsGroup, 3.10, 0, 3.314, 3.13, DOOR_H, 3.446, mats.walnut);
  addBox(wallsGroup, 3.97, 0, 3.314, 4.00, DOOR_H, 3.446, mats.walnut);
  addWall(4.07, 0.20, 4.19, 3.44, 'interior'); // Bedroom A / Kitchen
  addWall(6.62, 0.92, 6.74, 3.36, 'interior'); // Kitchen / Public Bath
  addWall(5.98, 3.36, 6.74, 3.48, 'interior'); // Kitchen south stub
  // Kitchen 极窄黑框三联动玻璃移门 (tall 2.58m slim-frame panels, cleanly sliced in 3D cutaway)
  var kDoorTop = 2.58;
  addWall(4.19, 3.36, 5.98, 3.48, 'interior', kDoorTop, WALL_FULL_H);
  var kTopTrack = addBox(wallsGroup, 4.19, kDoorTop - 0.03, 3.36, 5.98, kDoorTop, 3.48, mats.frameBlack);
  upperOnlyMeshes.push(kTopTrack);
  addCutawayBox(wallsGroup, 4.19, 0.01, 3.37, 4.22, kDoorTop - 0.03, 3.47, mats.frameBlack, 'interior');
  addCutawayBox(wallsGroup, 5.95, 0.01, 3.37, 5.98, kDoorTop - 0.03, 3.47, mats.frameBlack, 'interior');
  // Public Bath / Bedroom B partition + SW doorway (z=3.56..4.46 open, 0.90m wall opening / 0.84m+ inside jambs!)
  addWall(8.37, 0.92, 8.49, 3.56, 'interior');
  addWall(8.37, 4.46, 8.49, 5.07, 'interior');
  addWall(8.37, 3.56, 8.49, 4.46, 'interior', DOOR_H, WALL_FULL_H);
  addBox(wallsGroup, 8.364, 0, 3.56, 8.496, DOOR_H, 3.59, mats.walnut);
  addBox(wallsGroup, 8.364, 0, 4.43, 8.496, DOOR_H, 4.46, mats.walnut);
  // Public bath dry-wet frosted glass screen (glass ends at 7.52, black frame 7.52..7.55 -> 0.81m clear door!)
  addBox(wallsGroup, 6.74, 0.02, 2.48, 7.52, 2.52, 2.53, mats.frostedGlass, { castShadow: false });
  addBox(wallsGroup, 7.52, 0.02, 2.47, 7.55, 2.52, 2.54, mats.frameBlack);

  // Master Bath north wall + Master Bath / Master Suite wall with open door (x=7.26..8.16, 0.90m!)
  addWall(6.68, 5.07, 10.23, 5.19, 'interior');
  addWall(6.74, 6.92, 7.26, 7.04, 'interior');
  addWall(8.16, 6.92, 10.23, 7.04, 'interior');
  addWall(7.26, 6.92, 8.16, 7.04, 'interior', DOOR_H, WALL_FULL_H);
  addBox(wallsGroup, 7.26, 0, 6.914, 7.29, DOOR_H, 7.046, mats.walnut);
  addBox(wallsGroup, 8.13, 0, 6.914, 8.16, DOOR_H, 7.046, mats.walnut);

  // Master Suite west wall (living TV backing wall) with open doorway (z=7.10..7.98, 0.88m!) for Walk traversal
  addWall(6.62, 5.19, 6.74, 7.10, 'interior');
  addWall(6.62, 7.98, 6.74, 11.90, 'interior');
  addWall(6.62, 7.10, 6.74, 7.98, 'interior', DOOR_H, WALL_FULL_H);
  addBox(wallsGroup, 6.614, 0, 7.10, 6.746, DOOR_H, 7.13, mats.walnut);
  addBox(wallsGroup, 6.614, 0, 7.95, 6.746, DOOR_H, 7.98, mats.walnut);

  // =========================================================================
  // 3) Complete 2.95m Clear Ceiling + Slim 18cm Edge Drop Cove + Sculptural Island Pendants
  // =========================================================================
  for (var cfi = 0; cfi < FLOOR_ZONES.length; cfi++) {
    var cf = FLOOR_ZONES[cfi];
    var cx0 = cf.x0;
    var cx1 = cf.id === 'bedroom-d' ? 2.85 : cf.x1;
    var cw = cx1 - cx0;
    var cd = cf.z1 - cf.z0;
    var cMesh = new THREE.Mesh(new THREE.PlaneGeometry(cw, cd), mats.ceiling);
    cMesh.rotation.x = Math.PI * 0.5;
    cMesh.position.set((cx0 + cx1) * 0.5, WALL_FULL_H, (cf.z0 + cf.z1) * 0.5);
    cMesh.receiveShadow = true;
    ceilingGroup.add(cMesh);
  }
  // Close ceiling leak over Entry-south / Bedroom-D-north interior alcove (x=1.33..2.85, z=7.04..7.58)
  var alcoveCeil = new THREE.Mesh(new THREE.PlaneGeometry(2.85 - 1.33, 7.58 - 7.04), mats.ceiling);
  alcoveCeil.rotation.x = Math.PI * 0.5;
  alcoveCeil.position.set((1.33 + 2.85) * 0.5, WALL_FULL_H, (7.04 + 7.58) * 0.5);
  alcoveCeil.receiveShadow = true;
  ceilingGroup.add(alcoveCeil);

  // Ultra-slim 18cm perimeter tray drop + 3500K 回字形隐藏灯带 around 63㎡ Great Hall (central height stays full 2.95m!)
  var trayDrop = 0.18;
  addBox(ceilingGroup, 0.22, WALL_FULL_H - trayDrop, 7.64, 6.56, WALL_FULL_H - 0.002, 7.86, mats.ceiling, { castShadow: false });
  addBox(ceilingGroup, 0.22, WALL_FULL_H - trayDrop, 11.38, 6.56, WALL_FULL_H - 0.002, 11.60, mats.ceiling, { castShadow: false });
  addBox(ceilingGroup, 6.34, WALL_FULL_H - trayDrop, 7.86, 6.56, WALL_FULL_H - 0.002, 11.38, mats.ceiling, { castShadow: false });
  addBox(ceilingGroup, 0.22, WALL_FULL_H - trayDrop, 7.86, 0.44, WALL_FULL_H - 0.002, 11.38, mats.ceiling, { castShadow: false });
  // Glowing 3500K recessed cove strips (strictly inside tray perimeter, zero corner overlap)
  addBox(ceilingGroup, 0.486, WALL_FULL_H - trayDrop + 0.03, 7.865, 6.294, WALL_FULL_H - trayDrop + 0.06, 7.905, mats.ledWarm, { castShadow: false });
  addBox(ceilingGroup, 0.486, WALL_FULL_H - trayDrop + 0.03, 11.335, 6.294, WALL_FULL_H - trayDrop + 0.06, 11.375, mats.ledWarm, { castShadow: false });
  addBox(ceilingGroup, 6.296, WALL_FULL_H - trayDrop + 0.03, 7.865, 6.336, WALL_FULL_H - trayDrop + 0.06, 11.375, mats.ledWarm, { castShadow: false });
  addBox(ceilingGroup, 0.444, WALL_FULL_H - trayDrop + 0.03, 7.865, 0.484, WALL_FULL_H - trayDrop + 0.06, 11.375, mats.ledWarm, { castShadow: false });
  // Slim linear black AC vent along east tray edge
  addBox(ceilingGroup, 6.40, WALL_FULL_H - trayDrop - 0.006, 8.60, 6.47, WALL_FULL_H - trayDrop - 0.001, 10.60, mats.frameBlack, { castShadow: false });

  // Two sculptural slender matte-black & warm-brass conical pendant lamps over the Dining Island
  function addIslandPendant(px, pz) {
    var g = new THREE.Group();
    g.position.set(px, 0, pz);
    var rodTop = WALL_FULL_H - 0.02;
    var shadeY = 1.96;
    var rodLen = rodTop - shadeY;
    addCyl(g, 0, WALL_FULL_H - 0.015, 0, 0.048, 0.048, 0.025, mats.frameBlack, 14, false);
    addCyl(g, 0, shadeY + rodLen * 0.5, 0, 0.006, 0.006, rodLen, mats.frameBlack, 8, false);
    addCyl(g, 0, shadeY + 0.02, 0, 0.030, 0.042, 0.05, mats.brass, 16, false);
    addCyl(g, 0, shadeY - 0.06, 0, 0.040, 0.155, 0.14, mats.brass, 22, false);
    addCyl(g, 0, shadeY - 0.13, 0, 0.138, 0.138, 0.010, mats.bulbWarm, 20, false);
    var bulb = new THREE.Mesh(new THREE.SphereGeometry(0.032, 12, 10), mats.bulbWarm);
    bulb.position.set(0, shadeY - 0.11, 0);
    g.add(bulb);
    ceilingGroup.add(g);
  }
  addIslandPendant(5.10, 4.95);
  addIslandPendant(5.10, 5.95);

  // Anti-glare recessed ceiling downlights (minimal matte-black bezel + warm glowing core)
  var downlightCoords = [
    [4.95, 1.85], [5.85, 1.85], [5.35, 2.85], // Kitchen
    [3.95, 4.50], [6.05, 5.20], // Dining perimeter
    [2.05, 6.28], // Entry
    [7.55, 2.95], [7.55, 4.25], // Public bath dry + NE hall
    [9.40, 2.85], [10.45, 3.85], // Bedroom B
    [2.65, 1.65], [2.65, 2.75], // Bedroom A
    [8.20, 6.05], // Master bath
    [8.60, 7.95], [9.65, 8.20], // Master dressing/vanity
    [8.30, 10.30], // Master sleep
  ];
  for (var dli = 0; dli < downlightCoords.length; dli++) {
    var dl = downlightCoords[dli];
    addCyl(ceilingGroup, dl[0], WALL_FULL_H - 0.009, dl[1], 0.058, 0.058, 0.014, mats.frameBlack, 14, false);
    addCyl(ceilingGroup, dl[0], WALL_FULL_H - 0.016, dl[1], 0.040, 0.040, 0.008, mats.bulbWarm, 14, false);
  }

  // =========================================================================
  // 4) Optional Hidden-Track Glass Sliding Door (Bedroom D <-> Living Room)
  // =========================================================================
  var slideDoorPanels = [];
  addBox(glassDoorGroup, 2.94, 2.74, 7.58, 3.01, 2.78, 11.55, mats.frameBlack);
  for (var sdi = 0; sdi < 3; sdi++) {
    var pGroup = new THREE.Group();
    var pW = 1.32;
    addBox(pGroup, 0, 0.03, 0, 0.022, 2.72, pW, mats.glass, { castShadow: false });
    addBox(pGroup, -0.003, 0.02, 0, 0.025, 2.73, 0.026, mats.frameBlack);
    addBox(pGroup, -0.003, 0.02, pW - 0.026, 0.025, 2.73, pW, mats.frameBlack);
    addBox(pGroup, -0.003, 2.70, 0, 0.025, 2.73, pW, mats.frameBlack);
    addBox(pGroup, -0.003, 0.01, 0, 0.025, 0.035, pW, mats.frameBlack);
    pGroup.position.set(2.91 + sdi * 0.030, 0, 7.62 + sdi * 1.29);
    glassDoorGroup.add(pGroup);
    slideDoorPanels.push({ group: pGroup, openZ: 7.62 + sdi * 0.03, closedZ: 7.62 + sdi * 1.29 });
  }
  glassDoorGroup.visible = false;

  // =========================================================================
  // 5) High-Craft Slender Floating Italian Minimalist Furniture Across All 10 Spaces
  // =========================================================================

  // --- 5.1 63㎡ 南向大横厅（东墙大电视 + 悬浮高脚意式模块沙发 + 沙发背 2.5m 悬浮深胡桃木电竞桌 + 西墙 3.68m 通顶柜） ---
  // East TV wall feature (clean full-height 2.77m matte cream + fluted walnut, strictly non-overlapping!)
  addCutawayBox(furnitureGroup, 6.555, 0.02, 8.05, 6.615, 2.77, 11.15, mats.creamCab, 'interior');
  addCutawayBox(furnitureGroup, 6.495, 0.02, 8.08, 6.550, 2.77, 8.85, mats.walnutFluted, 'interior');
  addCutawayBox(furnitureGroup, 6.495, 0.02, 10.45, 6.550, 2.77, 11.12, mats.walnutFluted, 'interior');
  addBeveledBox(furnitureGroup, 6.14, 0.20, 8.15, 6.54, 0.36, 11.05, mats.darkMetal, 0.008);
  addBox(furnitureGroup, 6.18, 0.172, 8.20, 6.51, 0.196, 11.00, mats.ledWarm, { castShadow: false });
  addBeveledBox(furnitureGroup, 6.45, 0.68, 8.68, 6.52, 1.70, 10.56, mats.frameBlack, 0.006);
  addBox(furnitureGroup, 6.438, 0.71, 8.71, 6.446, 1.67, 10.53, display('landscape'), { castShadow: false });

  // Woven living area rug
  addBox(furnitureGroup, 3.25, 0.009, 8.00, 5.85, 0.024, 11.05, mats.rug, { castShadow: false });

  // Italian minimalist floating-leg modular sofa (14cm clear slim metal legs revealing continuous floor!)
  var sofaLegs = [
    [3.12, 8.26], [3.98, 8.26],
    [3.12, 9.50], [3.98, 9.50],
    [3.12, 10.74], [3.98, 10.74],
  ];
  for (var sli = 0; sli < sofaLegs.length; sli++) {
    addCyl(furnitureGroup, sofaLegs[sli][0], 0.075, sofaLegs[sli][1], 0.016, 0.012, 0.14, mats.frameBlack, 10, true);
  }
  addBeveledBox(furnitureGroup, 3.04, 0.14, 8.18, 4.04, 0.20, 10.82, mats.walnutDark, 0.008); // sleek thin floating platform
  addSoftCushion(furnitureGroup, 3.264, 0.204, 8.364, 4.04, 0.40, 9.11, mats.sofaMain, { roundness: 0.36, loft: 0.12, foldAmp: 0.018 });
  addSoftCushion(furnitureGroup, 3.264, 0.204, 9.13, 4.04, 0.40, 9.87, mats.sofaMain, { roundness: 0.36, loft: 0.12, foldAmp: 0.018 });
  addSoftCushion(furnitureGroup, 3.264, 0.204, 9.89, 4.04, 0.40, 10.636, mats.sofaMain, { roundness: 0.36, loft: 0.12, foldAmp: 0.018 });
  addSoftCushion(furnitureGroup, 3.02, 0.204, 8.18, 3.26, 0.74, 10.82, mats.sofaBack, { roundness: 0.28, loft: 0.06 }); // sleek low backrest
  addSoftCushion(furnitureGroup, 3.264, 0.204, 8.18, 4.00, 0.56, 8.36, mats.sofaBack, { roundness: 0.28, loft: 0.06 }); // slim north arm
  addSoftCushion(furnitureGroup, 3.264, 0.204, 10.64, 4.00, 0.56, 10.82, mats.sofaBack, { roundness: 0.28, loft: 0.06 }); // slim south arm
  // Sculpted puffed back cushions + terracotta & sage accent throw pillows
  addSoftCushion(furnitureGroup, 3.268, 0.404, 8.44, 3.45, 0.71, 9.10, mats.pillowCream, { roundness: 0.50, loft: 0.16, pinch: 0.35, foldAmp: 0.025, flatBottom: false });
  addSoftCushion(furnitureGroup, 3.268, 0.404, 9.16, 3.45, 0.71, 9.84, mats.pillowCream, { roundness: 0.50, loft: 0.16, pinch: 0.35, foldAmp: 0.025, flatBottom: false });
  addSoftCushion(furnitureGroup, 3.268, 0.404, 9.90, 3.45, 0.71, 10.56, mats.pillowCream, { roundness: 0.50, loft: 0.16, pinch: 0.35, foldAmp: 0.025, flatBottom: false });
  addSoftCushion(furnitureGroup, 3.44, 0.404, 8.48, 3.60, 0.67, 8.86, mats.pillowTerra, { rotY: 0.28, pivX: 3.52, pivZ: 8.67, roundness: 0.58, loft: 0.18, pinch: 0.55, foldAmp: 0.03, flatBottom: false });
  addSoftCushion(furnitureGroup, 3.44, 0.404, 10.14, 3.60, 0.67, 10.52, mats.pillowSage, { rotY: -0.25, pivX: 3.52, pivZ: 10.33, roundness: 0.58, loft: 0.18, pinch: 0.55, foldAmp: 0.03, flatBottom: false });

  // Sleek slender-pedestal dual round travertine & walnut coffee tables + ceramic vase & art books
  addCyl(furnitureGroup, 5.06, 0.24, 9.42, 0.42, 0.42, 0.032, mats.stoneTable, 32, true);
  addCyl(furnitureGroup, 5.06, 0.12, 9.42, 0.11, 0.14, 0.22, mats.walnutDark, 24, true);
  addCyl(furnitureGroup, 4.80, 0.30, 9.96, 0.24, 0.24, 0.026, mats.walnut, 28, true);
  addCyl(furnitureGroup, 4.80, 0.15, 9.96, 0.045, 0.06, 0.28, mats.frameBlack, 16, true);
  // Vase + art book on coffee table
  addCyl(furnitureGroup, 5.14, 0.34, 9.34, 0.038, 0.062, 0.17, mats.ceramic, 20, true);
  addBeveledBox(furnitureGroup, 4.84, 0.258, 9.38, 5.05, 0.282, 9.56, mats.pillowTerra, 0.004);
  addBeveledBox(furnitureGroup, 4.86, 0.284, 9.40, 5.03, 0.302, 9.54, mats.creamCab, 0.004);

  // Behind-sofa 2.5m Slender Floating Walnut Dual-Monitor Gaming Desk (thin 4cm slab + open slim metal legs!)
  addBeveledBox(furnitureGroup, 2.20, 0.71, 8.24, 3.00, 0.75, 10.76, mats.walnut, 0.008);
  // Open slim architectural U-frame metal legs (strictly non-overlapping bottom bars)
  addBox(furnitureGroup, 2.28, 0.02, 8.32, 2.315, 0.708, 8.355, mats.frameBlack);
  addBox(furnitureGroup, 2.90, 0.02, 8.32, 2.935, 0.708, 8.355, mats.frameBlack);
  addBox(furnitureGroup, 2.317, 0.02, 8.32, 2.898, 0.05, 8.355, mats.frameBlack);
  addBox(furnitureGroup, 2.28, 0.02, 10.64, 2.315, 0.708, 10.675, mats.frameBlack);
  addBox(furnitureGroup, 2.90, 0.02, 10.64, 2.935, 0.708, 10.675, mats.frameBlack);
  addBox(furnitureGroup, 2.317, 0.02, 10.64, 2.898, 0.05, 10.675, mats.frameBlack);
  addBox(furnitureGroup, 2.86, 0.62, 8.42, 2.94, 0.708, 10.58, mats.darkMetal); // slim under-desk cable tray
  // Dual monitors + slim stands + keyboards + desk lamp (screens proud by 0.008m!)
  addBox(furnitureGroup, 2.80, 0.87, 8.58, 2.84, 1.24, 9.24, mats.frameBlack);
  addBox(furnitureGroup, 2.790, 0.89, 8.61, 2.797, 1.22, 9.21, display('01   /   PLAY'), { castShadow: false });
  addBox(furnitureGroup, 2.80, 0.87, 9.72, 2.84, 1.24, 10.38, mats.frameBlack);
  addBox(furnitureGroup, 2.790, 0.89, 9.75, 2.797, 1.22, 10.35, display('02   /   MIX'), { castShadow: false });
  addBox(furnitureGroup, 2.78, 0.752, 8.89, 2.84, 0.868, 8.93, mats.frameBlack);
  addBox(furnitureGroup, 2.78, 0.752, 10.03, 2.84, 0.868, 10.07, mats.frameBlack);
  addBox(furnitureGroup, 2.42, 0.754, 8.70, 2.55, 0.770, 9.10, mats.darkMetal);
  addBox(furnitureGroup, 2.42, 0.754, 9.84, 2.55, 0.770, 10.24, mats.darkMetal);
  // Warm minimalist desk lamp between monitors
  addCyl(furnitureGroup, 2.68, 0.766, 9.48, 0.06, 0.07, 0.025, mats.frameBlack, 14, false);
  addCyl(furnitureGroup, 2.68, 0.95, 9.48, 0.010, 0.010, 0.35, mats.brass, 10, false);
  addCyl(furnitureGroup, 2.68, 1.12, 9.48, 0.10, 0.12, 0.09, mats.lampShade, 16, false);
  // 2 Slim Ergonomic chairs (softly rounded seat & curved ergonomic backrest!)
  function addErgoChair(cx, cz, facingAngle, lightTone) {
    var cg = new THREE.Group();
    cg.position.set(cx, 0.01, cz);
    cg.rotation.y = facingAngle;
    addCyl(cg, 0, 0.04, 0, 0.22, 0.22, 0.025, lightTone ? mats.chrome : mats.darkMetal, 16, true);
    addCyl(cg, 0, 0.23, 0, 0.022, 0.026, 0.36, mats.chrome, 12, true);
    addSoftCushion(cg, -0.20, 0.42, -0.19, 0.20, 0.468, 0.19, mats.sofaMain, { roundness: 0.45, loft: 0.12 });
    addSoftCushion(cg, -0.18, 0.49, -0.22, 0.18, 0.90, -0.172, lightTone ? mats.sofaBack : mats.frameBlack, { roundness: 0.42, loft: 0.10, flatBottom: false });
    furnitureGroup.add(cg);
    return cg;
  }
  const gamingChairs = [8.91, 10.03].map(z => addErgoChair(1.76, z, Math.PI * 0.5, false));
  // Sliding fronts avoid swinging into either occupied chair.
  const storageDoors = [];
  for (const z of [7.69, 10.21]) {
    addCutawayBox(furnitureGroup, 0.681, 0.09, z, 0.697, 2.76, z + 0.60, mats.walnut, 'cabinet');
    const front = addCutawayBox(furnitureGroup, 0.701, 0.09, z + 0.57, 0.716, 2.76, z + 1.14, mats.creamCab, 'cabinet');
    front.userData.kitchen = 'storage';
    storageDoors.push({ front, closed: front.position.z });
    for (const y of [0.46, 0.98, 1.51]) addBox(furnitureGroup, 0.26, y, z + 0.59, 0.68, y + 0.027, z + 1.14, mats.walnut);
  }

  // West wall 3.68m full-height flush storage + warm-lit walnut display niche (offset 0.004m off west wall!)
  addBox(furnitureGroup, 0.204, 0.02, 7.68, 0.68, 0.078, 11.36, mats.walnutDark);
  addCutawayBox(furnitureGroup, 0.204, 0.08, 7.68, 0.26, 2.77, 8.86, mats.creamCab, 'cabinet');
  addBox(furnitureGroup, 0.204, 0.08, 8.864, 0.68, 0.76, 10.196, mats.walnut);
  addCutawayBox(furnitureGroup, 0.204, 0.764, 8.864, 0.28, 2.076, 10.196, mats.walnutFluted, 'cabinet');
  addBox(furnitureGroup, 0.284, 1.18, 8.864, 0.66, 1.21, 10.196, mats.walnut);
  addBox(furnitureGroup, 0.284, 1.62, 8.864, 0.66, 1.65, 10.196, mats.walnut);
  var wNicheLed1 = addBox(furnitureGroup, 0.284, 2.04, 8.90, 0.64, 2.072, 10.16, mats.ledWarm, { castShadow: false });
  addBox(furnitureGroup, 0.284, 1.148, 8.90, 0.64, 1.176, 10.16, mats.ledWarm, { castShadow: false });
  var wNicheTop = addBox(furnitureGroup, 0.204, 2.08, 8.864, 0.68, 2.77, 10.196, mats.creamCab);
  upperOnlyMeshes.push(wNicheLed1, wNicheTop);
  addCutawayBox(furnitureGroup, 0.204, 0.08, 10.20, 0.26, 2.77, 11.36, mats.creamCab, 'cabinet');

  // Lush architectural potted plants (placed clear of Master Suite entry door!)
  var diningPlant = addPottedPlant(furnitureGroup, 5.78, 8.06, 1.05);
  addPottedPlant(furnitureGroup, 0.96, 11.08, 1.00);
  addPottedPlant(furnitureGroup, 3.85, 7.72, 0.82);

  // --- 5.2 餐厨方案 A（西墙咖啡水吧柜退让避让卧室 A 门洞 + 居中餐岛一体：轻薄吊柜抬高 ≥1.54m + 4cm 纤薄胡桃木餐桌 + 意式镂空轻盈餐椅） ---
  // West wall Coffee Water Bar (synced with COFFEE_BAR_BOX: x=2.97..3.45, z=4.26..5.60 -> 0.80m clear landing in front of Bedroom A door!)
  var cbZ0 = COFFEE_BAR_BOX.z0;
  var cbZ1 = COFFEE_BAR_BOX.z1;
  addBox(furnitureGroup, 2.966, 0.02, cbZ0, 3.40, 0.088, cbZ1, mats.walnutDark);
  addBox(furnitureGroup, 2.966, 0.09, cbZ0, 3.426, 0.818, cbZ1, mats.walnutFluted);
  addBox(furnitureGroup, 2.966, 0.82, cbZ0, 3.45, 0.855, cbZ1, mats.marbleTop);
  addBox(furnitureGroup, 2.966, 0.857, cbZ0, 3.026, 1.538, cbZ1, mats.walnutFluted);
  addBox(furnitureGroup, 3.030, 0.98, cbZ0 + 0.10, 3.058, 1.03, cbZ1 - 0.14, mats.frameBlack); // 4㎡ track socket
  addBox(furnitureGroup, 3.030, 1.512, cbZ0 + 0.04, 3.296, 1.536, cbZ1 - 0.04, mats.ledWarm, { castShadow: false }); // 3500K bar strip
  // Espresso machine + grinder + dry tray (all non-coplanar)
  addBox(furnitureGroup, 3.06, 0.858, 4.34, 3.38, 1.22, 4.70, mats.frameBlack);
  addBox(furnitureGroup, 3.384, 0.93, 4.43, 3.426, 1.10, 4.61, mats.chrome);
  addBox(furnitureGroup, 3.384, 0.860, 4.37, 3.434, 0.916, 4.67, mats.chrome);
  addCyl(furnitureGroup, 3.408, 0.96, 4.52, 0.034, 0.030, 0.078, mats.ceramic);
  addBox(furnitureGroup, 3.384, 1.14, 4.37, 3.392, 1.16, 4.67, mats.brass);
  addBox(furnitureGroup, 3.10, 0.858, 4.78, 3.32, 1.16, 4.98, mats.darkMetal);
  // Grinder hopper, drip tray and two cups on the dry side of the bar.
  addCyl(furnitureGroup, 3.21, 1.215, 4.88, 0.066, 0.052, 0.11, mats.glass);
  addCyl(furnitureGroup, 3.21, 1.25, 4.88, 0.059, 0.048, 0.066, mats.walnutDark);
  addBox(furnitureGroup, 3.32, 0.87, 4.81, 3.40, 0.88, 4.95, mats.chrome);
  addBox(furnitureGroup, 3.32, 1.03, 4.84, 3.38, 1.06, 4.92, mats.chrome);
  for (const z of [5.19, 5.34]) {
    addCyl(furnitureGroup, 3.24, 0.92, z, 0.045, 0.037, 0.09, mats.ceramic);
    addCyl(furnitureGroup, 3.24, 0.966, z, 0.039, 0.039, 0.003, mats.walnutDark);
  }
  // Dry landing until a drain route and fall are confirmed.
  addBox(furnitureGroup, 3.08, 0.858, 5.10, 3.38, 0.874, 5.44, mats.walnut);
  // Slim raised upper cabinet (bottom at 1.54m >= 1.50m, slim 34cm depth x: 2.966..3.306, clean flush to 2.94m ceiling!)
  var barUpper = addBox(furnitureGroup, 2.966, 1.54, cbZ0, 3.306, 2.928, cbZ1, mats.creamCab);
  var barUpperTrim = addBox(furnitureGroup, 2.966, 2.93, cbZ0, 3.306, 2.948, cbZ1, mats.walnut);
  upperOnlyMeshes.push(barUpper, barUpperTrim);
  for (const z of [4.705, 5.155]) {
    upperOnlyMeshes.push(addBox(furnitureGroup, 3.310, 1.542, z, 3.316, 2.926, z + 0.007, mats.walnutDark));
    addBox(furnitureGroup, 3.430, 0.092, z, 3.436, 0.816, z + 0.008, mats.walnutDark);
  }

  // Center Island (0.85m x 0.85m, fluted dark walnut + slim veined marble waterfall top, strictly non-overlapping!)
  addBox(furnitureGroup, 4.72, 0.02, 4.56, 5.49, 0.088, 5.35, mats.walnutDark);
  addBox(furnitureGroup, 4.704, 0.09, 4.52, 5.53, 0.828, 5.37, mats.walnutFluted);
  // Slim waterfall marble top & side edge (beveled architectural edges without overlap)
  addBeveledBox(furnitureGroup, 4.66, 0.832, 4.50, 5.55, 0.87, 5.39, mats.marbleTop, 0.006);
  addBeveledBox(furnitureGroup, 4.66, 0.04, 4.50, 4.70, 0.828, 5.39, mats.marbleTop, 0.005);
  const ovenDoor = new THREE.Group();
  ovenDoor.position.set(4.84, 0.24, 4.50);
  ovenDoor.userData.kitchen = 'oven';
  furnitureGroup.add(ovenDoor);
  addBox(furnitureGroup, 4.84, 0.24, 4.516, 5.37, 0.72, 4.52, mats.darkMetal);
  addBox(ovenDoor, 0, 0, -0.015, 0.53, 0.48, 0.015, mats.frameBlack);
  // Wooden serving tray + 2 ceramic coffee mugs + fruit bowl on island
  addBox(furnitureGroup, 4.82, 0.872, 4.96, 5.26, 0.892, 5.28, mats.walnut);
  addCyl(furnitureGroup, 4.96, 0.93, 5.12, 0.034, 0.030, 0.075, mats.ceramic, 14, true);
  addCyl(furnitureGroup, 5.12, 0.93, 5.10, 0.034, 0.030, 0.075, mats.ceramic, 14, true);
  addCyl(furnitureGroup, 4.86, 0.905, 4.72, 0.135, 0.075, 0.065, mats.walnutDark, 18, true);
  var fruitColors = ['#D98B32', '#C94B38', '#98AD46', '#E5B83E', '#D06238'];
  var fruitOffsets = [[0, 0], [0.052, 0.028], [-0.052, 0.02], [0.02, -0.05], [-0.03, -0.038]];
  for (var fri = 0; fri < fruitColors.length; fri++) {
    var fSphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.034, 12, 10),
      new THREE.MeshStandardMaterial({ color: fruitColors[fri], roughness: 0.45 }),
    );
    fSphere.position.set(4.86 + fruitOffsets[fri][0], 0.948, 4.72 + fruitOffsets[fri][1]);
    fSphere.castShadow = true;
    furnitureGroup.add(fSphere);
  }

  // 1.45m Slender Solid Walnut Dining Table (4cm ultra-slim beveled tabletop + light open dual-blade legs!) + 4 Airy Italian Dining Chairs
  addBeveledBox(furnitureGroup, 4.68, 0.715, 5.37, 5.53, 0.755, 6.82, mats.walnut, 0.008);
  // Open slender double-leg architecture (reveals light tiled floor underneath)
  addBox(furnitureGroup, 4.84, 0.02, 6.62, 4.90, 0.715, 6.70, mats.walnutDark);
  addBox(furnitureGroup, 5.31, 0.02, 6.62, 5.37, 0.715, 6.70, mats.walnutDark);
  addBox(furnitureGroup, 4.86, 0.16, 6.64, 5.35, 0.20, 6.68, mats.frameBlack);
  var dChairsZ = [5.56, 6.22];
  for (var dci = 0; dci < dChairsZ.length; dci++) {
    var czC = dChairsZ[dci];
    // West chair (slender tapered legs + softly rounded cushion + beveled walnut backrest)
    addSoftCushion(furnitureGroup, 4.26, 0.43, czC + 0.02, 4.63, 0.472, czC + 0.40, mats.sofaMain, { roundness: 0.42, loft: 0.12 });
    addBeveledBox(furnitureGroup, 4.24, 0.64, czC + 0.03, 4.28, 0.80, czC + 0.39, mats.walnut, 0.009);
    addCyl(furnitureGroup, 4.27, 0.39, czC + 0.05, 0.013, 0.014, 0.74, mats.walnutDark, 10, true);
    addCyl(furnitureGroup, 4.27, 0.39, czC + 0.37, 0.013, 0.014, 0.74, mats.walnutDark, 10, true);
    addCyl(furnitureGroup, 4.60, 0.22, czC + 0.05, 0.013, 0.012, 0.42, mats.walnutDark, 10, true);
    addCyl(furnitureGroup, 4.60, 0.22, czC + 0.37, 0.013, 0.012, 0.42, mats.walnutDark, 10, true);
    // East chair
    addSoftCushion(furnitureGroup, 5.58, 0.43, czC + 0.02, 5.95, 0.472, czC + 0.40, mats.sofaMain, { roundness: 0.42, loft: 0.12 });
    addBeveledBox(furnitureGroup, 5.93, 0.64, czC + 0.03, 5.97, 0.80, czC + 0.39, mats.walnut, 0.009);
    addCyl(furnitureGroup, 5.94, 0.39, czC + 0.05, 0.013, 0.014, 0.74, mats.walnutDark, 10, true);
    addCyl(furnitureGroup, 5.94, 0.39, czC + 0.37, 0.013, 0.014, 0.74, mats.walnutDark, 10, true);
    addCyl(furnitureGroup, 5.61, 0.22, czC + 0.05, 0.013, 0.012, 0.42, mats.walnutDark, 10, true);
    addCyl(furnitureGroup, 5.61, 0.22, czC + 0.37, 0.013, 0.012, 0.42, mats.walnutDark, 10, true);
    // Sculpted lathed stoneware dinner plates (real rim thickness, recessed well & foot ring)
    addCeramicPlate(furnitureGroup, 4.90, 0.755, czC + 0.21, 0.112, mats.ceramic);
    addCeramicPlate(furnitureGroup, 5.31, 0.755, czC + 0.21, 0.112, mats.ceramic);
  }

  // --- 5.3 中厨 6.8㎡：高低台厨房（93–95 / 84–85cm）+ 大单槽抽拉龙头 + 双灶 + 7 字型烟机 + 冰箱 ---
  const kitchen = buildKitchen({
    walls: wallsGroup, furniture: furnitureGroup, box: addBox, cut: addCutawayBox, cyl: addCyl, mats, upper: upperOnlyMeshes,
  });
  // --- 5.4 封后南阳台三段式（西端家政区 + 中偏西跑步机 + 东端极简玻璃猫房） ---
  // West utility (stacked washer/dryer + sink + floating base with robot vacuum dock)
  addBox(furnitureGroup, 0.204, 0.02, 11.60, 0.84, 2.36, 12.278, mats.creamCab);
  const washerDoor = new THREE.Group();
  washerDoor.position.set(0.86, 0.42, 11.73);
  washerDoor.userData.kitchen = 'laundry';
  furnitureGroup.add(washerDoor);
  addCyl(washerDoor, 0, 0, 0.21, 0.21, 0.21, 0.036, mats.frameBlack, 28, false).rotation.z = Math.PI / 2;
  addCyl(furnitureGroup, 0.841, 0.42, 11.94, 0.17, 0.17, 0.006, mats.darkMetal, 24, false).rotation.z = Math.PI / 2;
  addCyl(furnitureGroup, 0.854, 1.28, 11.94, 0.18, 0.18, 0.026, mats.frameBlack, 20, false).rotation.z = Math.PI * 0.5;
  addBox(furnitureGroup, 0.204, 0.57, 12.282, 0.82, 0.798, 12.92, mats.creamCab);
  addBox(furnitureGroup, 0.204, 0.802, 12.282, 0.84, 0.850, 12.92, mats.marbleTop);
  addBox(furnitureGroup, 0.28, 0.854, 12.38, 0.74, 0.878, 12.82, mats.chrome);
  addBox(furnitureGroup, 0.28, 0.02, 12.42, 0.61, 0.53, 12.80, mats.darkMetal); // robot dock
  addCyl(furnitureGroup, 0.78, 0.06, 12.61, 0.16, 0.16, 0.09, mats.frameBlack, 18, true); // robot vacuum

  // Keep the long edge parallel to the window and clear the laundry door.
  const treadmill = new THREE.Group();
  treadmill.position.set(0.31, 0, -0.05);
  furnitureGroup.add(treadmill);
  addBox(treadmill, 1.82, 0.01, 11.92, 3.58, 0.03, 12.80, mats.darkMetal);
  addBox(treadmill, 1.94, 0.032, 12.04, 3.46, 0.19, 12.68, mats.frameBlack);
  addBox(treadmill, 3.25, 0.192, 12.07, 3.32, 1.038, 12.14, mats.frameBlack);
  addBox(treadmill, 3.25, 0.192, 12.58, 3.32, 1.038, 12.65, mats.frameBlack);
  for (const z of [12.10, 12.62]) {
    addBox(treadmill, 2.85, 0.88, z - 0.022, 3.29, 0.92, z + 0.022, mats.darkMetal);
    addBox(treadmill, 1.97, 0.192, z - 0.023, 3.21, 0.20, z + 0.023, mats.chrome);
  }
  addBox(treadmill, 3.17, 1.07, 12.21, 3.18, 1.18, 12.51, display('RUN'));
  addBox(treadmill, 3.18, 1.04, 12.06, 3.46, 1.20, 12.66, mats.darkMetal);

  // East glass cat room, sliding access on its west face.
  var catH = 2.94;
  addCutawayBox(furnitureGroup, 6.45, 0.02, 11.56, 6.516, catH, 13.00, mats.walnutFluted, 'cabinet');
  var catTopLed = addBox(furnitureGroup, 6.35, catH - 0.06, 11.60, 6.446, catH - 0.025, 12.96, mats.ledWarm, { castShadow: false });
  addBox(furnitureGroup, 5.92, 0.02, 11.66, 6.40, 0.56, 12.14, mats.ceramic);
  addBox(furnitureGroup, 6.12, 0.48, 12.54, 6.446, 0.52, 12.90, mats.walnut);
  addBox(furnitureGroup, 6.12, 0.96, 12.12, 6.446, 1.00, 12.54, mats.walnut);
  addBox(furnitureGroup, 6.10, 1.50, 11.68, 6.446, 1.88, 12.08, mats.walnut);
  addBox(furnitureGroup, 5.397, 0.02, 11.55, 6.448, 0.045, 11.59, mats.frameBlack);
  var catTopBar = addBox(furnitureGroup, 5.397, catH - 0.035, 11.55, 6.448, catH, 11.59, mats.frameBlack);
  upperOnlyMeshes.push(catTopLed, catTopBar);
  addCutawayBox(furnitureGroup, 5.397, 0.046, 11.56, 6.448, catH - 0.036, 11.585, mats.glass, 'cabinet', { castShadow: false });
  addCutawayBox(furnitureGroup, 5.36, 0.02, 11.55, 5.395, catH, 11.59, mats.frameBlack, 'cabinet');
  addCutawayBox(furnitureGroup, 5.36, 0.02, 12.22, 5.395, catH, 12.255, mats.frameBlack, 'cabinet');
  const catDoor = addCutawayBox(furnitureGroup, 5.33, 0.045, 11.59, 5.35, catH - 0.035, 12.22, mats.glass, 'cabinet', { castShadow: false });
  catDoor.userData.kitchen = 'cat';
  addCyl(furnitureGroup, 5.75, 0.072, 12.74, 0.115, 0.08, 0.1, mats.ceramic);
  addCutawayBox(furnitureGroup, 5.37, 0.045, 12.257, 5.39, catH - 0.035, 13.00, mats.glass, 'cabinet', { castShadow: false });

  // Keep the model's west swing free. Confirm hinge and electrical panels before fabrication.
  addCutawayBox(furnitureGroup, 2.36, 0.172, 5.624, 2.80, 2.93, 5.94, mats.creamCab, 'cabinet');
  addBox(furnitureGroup, 2.37, 0.145, 5.66, 2.79, 0.168, 5.93, mats.ledWarm);
  addBox(furnitureGroup, 1.86, 0.02, 6.64, 2.32, 0.44, 6.935, mats.walnut);

  // --- 5.6 卧室 B 主方案 B2（北窗主升降桌 1.65–1.75m + 西墙副升降桌 + 双层隔板 + 东北窄高书架柜 + 南墙通顶换季衣柜 + 东南 1.5m 折叠沙发床） ---
  // 北窗主升降桌（1.65–1.75m）— 纤薄 3cm 桌面 + 极简金属 T 型升降腿（腿柱起于底脚之上，零共面）
  addBox(furnitureGroup, 9.26, 0.046, 2.22, 9.31, 0.718, 2.27, mats.darkMetal);
  addBox(furnitureGroup, 9.26, 0.02, 2.02, 9.31, 0.045, 2.48, mats.darkMetal);
  addBox(furnitureGroup, 10.58, 0.046, 2.22, 10.63, 0.718, 2.27, mats.darkMetal);
  addBox(furnitureGroup, 10.58, 0.02, 2.02, 10.63, 0.045, 2.48, mats.darkMetal);
  addBeveledBox(furnitureGroup, 9.15, 0.72, 1.924, 10.75, 0.752, 2.58, mats.creamCab, 0.007); // 北窗主升降桌（1.65–1.75m）
  addBox(furnitureGroup, 9.52, 0.756, 2.22, 10.36, 0.766, 2.50, mats.walnut);
  addBox(furnitureGroup, 9.50, 0.87, 2.02, 10.38, 1.24, 2.06, mats.frameBlack);
  addBox(furnitureGroup, 9.53, 0.89, 2.064, 10.35, 1.22, 2.072, display('STUDIO'), { castShadow: false });
  addBox(furnitureGroup, 9.24, 0.754, 1.98, 9.38, 0.96, 2.11, mats.walnutDark);
  addBox(furnitureGroup, 10.50, 0.754, 1.98, 10.64, 0.96, 2.11, mats.walnutDark);
  var bedBChair1 = addErgoChair(10.17, 2.86, Math.PI, true);

  // 西墙副升降桌 + 双层隔板
  addBox(furnitureGroup, 8.80, 0.046, 2.06, 8.85, 0.718, 2.11, mats.darkMetal);
  addBox(furnitureGroup, 8.62, 0.02, 2.06, 9.04, 0.045, 2.11, mats.darkMetal);
  addBox(furnitureGroup, 8.80, 0.046, 3.14, 8.85, 0.718, 3.19, mats.darkMetal);
  addBox(furnitureGroup, 8.62, 0.02, 3.14, 9.04, 0.045, 3.19, mats.darkMetal);
  addBeveledBox(furnitureGroup, 8.51, 0.72, 1.924, 9.148, 0.752, 3.32, mats.creamCab, 0.007);
  addBox(furnitureGroup, 8.56, 0.754, 1.97, 8.78, 1.14, 2.34, mats.frameBlack);
  addBox(furnitureGroup, 8.56, 0.87, 2.58, 8.60, 1.22, 3.12, mats.frameBlack);
  addBox(furnitureGroup, 8.604, 0.89, 2.61, 8.612, 1.20, 3.09, display('READ'), { castShadow: false });
  var bedBChair2 = addErgoChair(9.40, 2.96, -Math.PI * 0.5, true);
  addBox(furnitureGroup, 8.496, 1.54, 2.02, 8.73, 1.575, 3.24, mats.walnut);
  addBox(furnitureGroup, 8.496, 1.96, 2.02, 8.73, 1.995, 3.24, mats.creamCab);

  // 东北窄高书架柜（背板/侧板/顶板/层板严格非共面拼接，零闪烁）
  addBox(furnitureGroup, 10.77, 0.02, 1.924, 11.35, 0.66, 2.25, mats.creamCab);
  addBox(furnitureGroup, 10.802, 0.662, 1.924, 11.318, 2.078, 1.96, mats.walnut);
  addBox(furnitureGroup, 10.77, 0.662, 1.924, 10.80, 2.078, 2.25, mats.creamCab);
  addBox(furnitureGroup, 11.32, 0.662, 1.924, 11.35, 2.078, 2.25, mats.creamCab);
  addBox(furnitureGroup, 10.77, 2.08, 1.924, 11.35, 2.12, 2.25, mats.creamCab);
  addBox(furnitureGroup, 10.802, 1.04, 1.964, 11.318, 1.07, 2.24, mats.creamCab);
  addBox(furnitureGroup, 10.802, 1.40, 1.964, 11.318, 1.43, 2.24, mats.creamCab);
  addBox(furnitureGroup, 10.802, 1.76, 1.964, 11.318, 1.79, 2.24, mats.creamCab);
  addBox(furnitureGroup, 10.82, 1.73, 1.98, 11.30, 1.756, 2.02, mats.ledWarm, { castShadow: false });

  // 南墙通顶换季衣柜（1.18m 极简无拉手通顶至 2.94m，3D 剖面态自动平齐剖切！）
  addBox(furnitureGroup, 8.51, 0.02, 4.50, 9.69, 0.068, 5.055, mats.walnutDark);
  addCutawayBox(furnitureGroup, 8.51, 0.07, 4.50, 9.69, 2.94, 5.055, mats.creamCab, 'cabinet');

  // 东南 1.5m 折叠沙发床（支持一键切换：收起态 1.55m×0.90m 沙发 / 展开态 1.50m×2.00m 舒睡客床）+ 落地灯
  var sofaBedFoldedGroup = new THREE.Group();
  var sofaBedOpenGroup = new THREE.Group();
  furnitureGroup.add(sofaBedFoldedGroup);
  furnitureGroup.add(sofaBedOpenGroup);

  // 1) 收起态：东南角 1.55m × 0.90m 悬浮高脚深胡桃木框 + 浅米白布艺双人沙发
  var sfLegs = [
    [10.50, 2.98], [11.28, 2.98],
    [10.50, 4.42], [11.28, 4.42],
  ];
  for (var sfi = 0; sfi < sfLegs.length; sfi++) {
    addCyl(sofaBedFoldedGroup, sfLegs[sfi][0], 0.075, sfLegs[sfi][1], 0.018, 0.014, 0.14, mats.walnutDark, 10, true);
  }
  addBeveledBox(sofaBedFoldedGroup, 10.45, 0.14, 2.93, 11.35, 0.208, 4.47, mats.walnut, 0.008);
  addBeveledBox(sofaBedFoldedGroup, 10.46, 0.21, 2.93, 11.35, 0.58, 2.998, mats.walnut, 0.008); // north walnut arm
  addBeveledBox(sofaBedFoldedGroup, 10.46, 0.21, 4.402, 11.35, 0.58, 4.47, mats.walnut, 0.008); // south walnut arm
  addSoftCushion(sofaBedFoldedGroup, 10.45, 0.21, 3.00, 11.116, 0.42, 4.40, mats.sofaMain, { roundness: 0.40, loft: 0.14, foldAmp: 0.022 }); // sculpted linen seat
  addSoftCushion(sofaBedFoldedGroup, 11.10, 0.21, 3.00, 11.34, 0.80, 4.40, mats.sofaBack, { roundness: 0.44, loft: 0.12, foldAmp: 0.020 }); // sculpted backrest
  addSoftCushion(sofaBedFoldedGroup, 10.92, 0.422, 3.08, 11.11, 0.70, 3.44, mats.pillowSage, { rotY: -0.18, pivX: 11.01, pivZ: 3.26, roundness: 0.60, loft: 0.20, pinch: 0.58, foldAmp: 0.032, flatBottom: false });
  addSoftCushion(sofaBedFoldedGroup, 10.92, 0.422, 3.96, 11.11, 0.70, 4.32, mats.pillowTerra, { rotY: 0.20, pivX: 11.01, pivZ: 4.14, roundness: 0.60, loft: 0.20, pinch: 0.58, foldAmp: 0.032, flatBottom: false });

  // 2) 展开态：1.50m × 2.00m 完整舒睡客床（x: 9.35..11.35, z: 2.94..4.44，非共面叠层）
  var obLegs = [
    [9.40, 2.97], [10.35, 2.97], [11.28, 2.97],
    [9.40, 4.41], [10.35, 4.41], [11.28, 4.41],
  ];
  for (var obi = 0; obi < obLegs.length; obi++) {
    addCyl(sofaBedOpenGroup, obLegs[obi][0], 0.075, obLegs[obi][1], 0.018, 0.014, 0.14, mats.walnutDark, 10, true);
  }
  // 深胡桃木床框 + 东侧极简床头靠板
  addBeveledBox(sofaBedOpenGroup, 9.34, 0.14, 2.92, 11.35, 0.218, 4.46, mats.walnutDark, 0.008);
  addBeveledBox(sofaBedOpenGroup, 11.28, 0.22, 2.92, 11.35, 0.78, 4.46, mats.walnut, 0.008);
  addBox(sofaBedOpenGroup, 10.46, 0.22, 2.92, 11.276, 0.46, 2.96, mats.walnut); // sleek folded side trim N
  addBox(sofaBedOpenGroup, 10.46, 0.22, 4.42, 11.276, 0.46, 4.46, mats.walnut); // sleek folded side trim S
  // 舒睡床垫 + 浅暖白亚麻被褥 + 浅驼色床尾盖毯 + 两只蓬松枕头
  addSoftCushion(sofaBedOpenGroup, 9.37, 0.222, 2.964, 11.274, 0.360, 4.416, mats.pillowCream, { roundness: 0.32, loft: 0.08 });
  addSoftCushion(sofaBedOpenGroup, 9.36, 0.364, 2.95, 10.85, 0.458, 4.43, mats.duvet, { roundness: 0.50, loft: 0.18, foldAmp: 0.045, foldFreq: 3.4 }); // 浅暖白被褥
  addSoftCushion(sofaBedOpenGroup, 9.35, 0.456, 2.94, 9.98, 0.506, 4.44, mats.throwCamel, { roundness: 0.48, loft: 0.12, foldAmp: 0.035, foldFreq: 4.0 }); // 浅驼色床尾搭毯
  addSoftCushion(sofaBedOpenGroup, 10.86, 0.364, 3.04, 11.24, 0.520, 3.64, mats.pillowCream, { roundness: 0.62, loft: 0.26, pinch: 0.52, foldAmp: 0.03, flatBottom: false }); // 北侧枕头
  addSoftCushion(sofaBedOpenGroup, 10.86, 0.364, 3.74, 11.24, 0.520, 4.34, mats.pillowCream, { roundness: 0.62, loft: 0.26, pinch: 0.52, foldAmp: 0.03, flatBottom: false }); // 南侧枕头
  addSoftCushion(sofaBedOpenGroup, 10.74, 0.458, 3.46, 10.86, 0.58, 3.92, mats.pillowSage, { roundness: 0.58, loft: 0.18, pinch: 0.55, foldAmp: 0.03, flatBottom: false }); // 点缀靠枕
  sofaBedOpenGroup.visible = false;

  // 东南角极简落地灯（与收起/展开态均零碰撞）
  addCyl(furnitureGroup, 11.06, 0.035, 4.74, 0.12, 0.13, 0.035, mats.darkMetal, 16, true);
  addCyl(furnitureGroup, 11.06, 0.78, 4.74, 0.012, 0.012, 1.46, mats.brass, 10, true);
  addCyl(furnitureGroup, 11.06, 1.56, 4.74, 0.13, 0.17, 0.25, mats.lampShade, 18, false);

  // 天猫精灵闺蜜机随拉伸垫转向，保持门前通道。
  const gym = buildGym(furnitureGroup, mats, addBox, addCyl);

  // --- 5.8 主卧方案 B（北段更衣梳妆 + 梳妆台上方通顶吊柜 + 柔性隔断 + 睡眠区零衣柜 · 东墙留白约 1.60m + 极简深胡桃木壁挂隔板 + 西墙上方正投投影仪） ---
  addBox(furnitureGroup, 8.22, 0.02, 7.046, 10.22, 0.068, 7.62, mats.walnutDark);
  addCutawayBox(furnitureGroup, 8.22, 0.07, 7.046, 9.418, 2.94, 7.62, mats.creamCab, 'cabinet');
  addCutawayBox(furnitureGroup, 9.42, 0.07, 7.046, 9.978, 2.178, 7.12, mats.walnutDark, 'cabinet'); // open secondary-clothes niche
  var masterNicheLed = addBox(furnitureGroup, 9.46, 2.04, 7.124, 9.94, 2.078, 7.56, mats.ledWarm, { castShadow: false });
  addCutawayBox(furnitureGroup, 9.54, 0.62, 7.20, 9.70, 1.92, 7.46, mats.creamCab, 'cabinet');
  addCutawayBox(furnitureGroup, 9.74, 0.58, 7.22, 9.90, 1.92, 7.46, mats.sofaBack, 'cabinet');
  addBox(furnitureGroup, 9.47, 0.074, 7.14, 9.93, 0.44, 7.62, mats.walnut); // hamper
  var masterNicheTop = addBox(furnitureGroup, 9.42, 2.18, 7.046, 9.978, 2.94, 7.62, mats.creamCab);
  upperOnlyMeshes.push(masterNicheLed, masterNicheTop);
  addCutawayBox(furnitureGroup, 9.98, 0.07, 7.046, 10.22, 2.94, 7.62, mats.creamCab, 'cabinet');
  // Side full-length mirror (proud 0.006m off wardrobe west face)
  addCutawayBox(furnitureGroup, 8.184, 0.10, 7.08, 8.214, 2.18, 7.58, mats.mirror, 'cabinet');
  // East floating walnut vanity + CRI≥95 backlit mirror + 梳妆台上方通顶吊柜 (slim 38cm depth, raised >=1.56m!)
  addBeveledBox(furnitureGroup, 9.77, 0.68, 7.72, 10.224, 0.74, 8.76, mats.walnut, 0.007);
  addBox(furnitureGroup, 10.17, 0.84, 7.90, 10.214, 1.46, 8.58, mats.mirror);
  addBox(furnitureGroup, 10.18, 1.464, 7.92, 10.214, 1.494, 8.56, mats.ledWarm, { castShadow: false });
  var vanUpper = addBox(furnitureGroup, 9.84, 1.56, 7.72, 10.224, 2.94, 8.76, mats.creamCab);
  upperOnlyMeshes.push(vanUpper);
  addCyl(furnitureGroup, 9.46, 0.21, 8.23, 0.165, 0.145, 0.39, mats.sofaBack, 24, true);
  addSoftCushion(furnitureGroup, 9.29, 0.40, 8.06, 9.63, 0.46, 8.40, mats.sofaMain, { roundness: 0.72, loft: 0.24, power: 2.2 });

  // Flexible partition (curtain + slim black reeded glass sliding door up to 2.90m ceiling track, east opening 1.46m!)
  var flexTrack = addBox(furnitureGroup, 6.74, 2.902, 8.87, 10.226, 2.94, 8.91, mats.frameBlack);
  upperOnlyMeshes.push(flexTrack);
  addCutawayBox(furnitureGroup, 6.76, 0.03, 8.84, 7.22, 2.898, 8.94, mats.curtainDark, 'interior');
  addCutawayBox(furnitureGroup, 7.24, 0.03, 8.87, 7.27, 2.898, 8.91, mats.frameBlack, 'interior');
  addCutawayBox(furnitureGroup, 8.28, 0.03, 8.87, 8.31, 2.898, 8.91, mats.frameBlack, 'interior');
  addCutawayBox(furnitureGroup, 7.272, 0.06, 8.88, 8.278, 2.86, 8.90, mats.frostedGlass, 'interior', { castShadow: false });

  // South zero-wardrobe sleep zone: fluted walnut headboard half-wall + 3500K strip + projector shelf + elevated bed
  addBox(furnitureGroup, 6.746, 0.02, 8.96, 6.846, 1.15, 11.86, mats.walnutFluted);
  addBox(furnitureGroup, 6.76, 1.154, 9.00, 6.842, 1.188, 11.82, mats.ledWarm, { castShadow: false });
  // 极简深胡桃木壁挂隔板 + 西墙上方正投投影仪 (2.16m clear height, dark anodized chassis + lens bezel for clear readability)
  addBeveledBox(furnitureGroup, 6.82, 2.156, 10.04, 7.12, 2.192, 10.60, mats.walnut, 0.007);
  addBeveledBox(furnitureGroup, 6.84, 2.194, 10.16, 7.07, 2.312, 10.48, mats.darkMetal, 0.010);
  addBox(furnitureGroup, 7.068, 2.208, 10.18, 7.084, 2.298, 10.46, mats.frameBlack);
  addCyl(furnitureGroup, 7.088, 2.253, 10.32, 0.032, 0.036, 0.024, mats.chrome, 20, true).rotation.z = Math.PI * 0.5;
  addCyl(furnitureGroup, 7.098, 2.253, 10.32, 0.024, 0.024, 0.012, mats.frameBlack, 20, false).rotation.z = Math.PI * 0.5;
  // Minimalist elevated bed (1.8m x 2.0m) on slender 18cm legs + sculpted mattress, folded duvet, draped camel throw, puffed dual pillows + floating nightstands
  addCyl(furnitureGroup, 6.94, 0.095, 9.50, 0.020, 0.015, 0.18, mats.frameBlack, 10, true);
  addCyl(furnitureGroup, 8.72, 0.095, 9.50, 0.020, 0.015, 0.18, mats.frameBlack, 10, true);
  addCyl(furnitureGroup, 6.94, 0.095, 11.14, 0.020, 0.015, 0.18, mats.frameBlack, 10, true);
  addCyl(furnitureGroup, 8.72, 0.095, 11.14, 0.020, 0.015, 0.18, mats.frameBlack, 10, true);
  addBeveledBox(furnitureGroup, 6.86, 0.18, 9.42, 8.80, 0.25, 11.22, mats.walnutDark, 0.009);
  // Crisp fitted sheet mattress base + organically puffed & softly folded duvet + snug draped camel throw
  addSoftCushion(furnitureGroup, 6.89, 0.252, 9.46, 8.76, 0.362, 11.18, mats.pillowCream, { roundness: 0.26, loft: 0.05 });
  addSoftCushion(furnitureGroup, 7.22, 0.348, 9.42, 8.78, 0.464, 11.22, mats.duvet, { roundness: 0.48, loft: 0.20, foldAmp: 0.060, foldFreq: 3.1, segX: 18, segZ: 18 });
  addSoftCushion(furnitureGroup, 8.10, 0.428, 9.42, 8.77, 0.494, 11.22, mats.throwCamel, { roundness: 0.46, loft: 0.14, foldAmp: 0.042, foldFreq: 3.8, segX: 12, segZ: 16 });
  // Dual organically sculpted sleeping pillows with puffed center & pinched edges
  addSoftCushion(furnitureGroup, 6.96, 0.362, 9.54, 7.42, 0.562, 10.26, mats.pillowCream, { roundness: 0.68, loft: 0.32, pinch: 0.58, foldAmp: 0.042, flatBottom: false, segX: 14, segZ: 16 });
  addSoftCushion(furnitureGroup, 6.96, 0.362, 10.38, 7.42, 0.562, 11.10, mats.pillowCream, { roundness: 0.68, loft: 0.32, pinch: 0.58, foldAmp: 0.042, flatBottom: false, segX: 14, segZ: 16 });
  addBeveledBox(furnitureGroup, 6.86, 0.34, 9.00, 7.24, 0.44, 9.38, mats.walnut, 0.008);
  addBeveledBox(furnitureGroup, 6.86, 0.34, 11.26, 7.24, 0.44, 11.66, mats.walnut, 0.008);
  // Subtle softly rounded straight bay window cushion (0.004m above straight south marble seat, clear of east wall & guardrail)
  addSoftCushion(furnitureGroup, 7.50, 0.444, 11.58, 10.22, 0.498, 11.87, mats.sofaMain, { roundness: 0.42, loft: 0.14, foldAmp: 0.025, foldFreq: 4.5 });

  // --- 5.9 主卫 7.0㎡（双台盆 + 镜柜 + 马桶 + 独立淋浴） & 公卫 4.7㎡（干湿二分离）（柜体与台面严格分层防共面闪烁） ---
  const bath = buildBath({ furniture: furnitureGroup, box: addBox, cyl: addCyl, mats, pane: bathPane });
  const oldBath = new THREE.Group();
  furnitureGroup.add(oldBath);
  addBox(oldBath, 6.84, 0.42, 5.20, 8.62, 0.778, 5.74, mats.walnut);
  addBox(oldBath, 6.84, 0.782, 5.20, 8.62, 0.820, 5.74, mats.marbleTop);
  addBox(oldBath, 7.00, 0.824, 5.30, 7.58, 0.860, 5.66, mats.ceramic);
  addBox(oldBath, 7.88, 0.824, 5.30, 8.46, 0.860, 5.66, mats.ceramic);
  addBox(oldBath, 6.84, 0.98, 5.196, 8.62, 1.82, 5.28, mats.mirror);
  addBox(oldBath, 6.86, 1.824, 5.21, 8.60, 1.854, 5.27, mats.ledWarm, { castShadow: false });
  addBox(oldBath, 8.76, 0.02, 6.46, 9.22, 0.438, 6.88, mats.ceramic);
  addBox(oldBath, 8.76, 0.442, 6.72, 9.22, 0.76, 6.88, mats.ceramic);
  addBox(oldBath, 9.38, 0.04, 5.20, 9.43, 2.15, 6.32, mats.glass, { castShadow: false });

  const vanityMirror = buildPublicBath({ furniture: furnitureGroup, box: addBox, cyl: addCyl, mats });

  // =========================================================================
  // 6) Surrounding Buildings & Solar Trajectory (Sunlight Mode)
  // =========================================================================
  var sunOrbMesh = null;
  var sunArcLine = null;
  var sunRayLine = null;
  var builtSunTerm = null;

  function buildSurroundingContext() {
    if (!sunlightSim) return;
    var gY = sunlightSim.GROUND_Y;
    // Site ground plane
    var siteGround = new THREE.Mesh(
      new THREE.PlaneGeometry(260, 220),
      new THREE.MeshStandardMaterial({ color: '#E6E1D8', roughness: 0.94 }),
    );
    siteGround.rotation.x = -Math.PI * 0.5;
    siteGround.position.set(-10, gY, 8);
    siteGround.receiveShadow = true;
    sunlightContextGroup.add(siteGround);

    // West open road belt
    var road = new THREE.Mesh(
      new THREE.PlaneGeometry(54, 160),
      new THREE.MeshStandardMaterial({ color: '#D6D8DC', roughness: 0.90 }),
    );
    road.rotation.x = -Math.PI * 0.5;
    road.position.set(-45, gY + 0.06, 8);
    road.receiveShadow = true;
    sunlightContextGroup.add(road);

    // Desensitized surrounding buildings (real cast shadows!)
    var blds = sunlightSim.SURROUNDING_BUILDINGS;
    for (var i = 0; i < blds.length; i++) {
      var b = blds[i];
      var bMat = new THREE.MeshStandardMaterial({
        color: b.color,
        roughness: 0.85,
        transparent: b.kind === 'far-highrise',
        opacity: b.kind === 'far-highrise' ? 0.65 : 1.0,
      });
      var mesh = addBox(sunlightContextGroup, b.x0, b.y0, b.z0, b.x1, b.y1, b.z1, bMat, {
        castShadow: true,
        receiveShadow: true,
      });
      // Crisp wireframe outline for architectural massing clarity
      var edges = new THREE.EdgesGeometry(mesh.geometry);
      var edgeLines = new THREE.LineSegments(
        edges,
        new THREE.LineBasicMaterial({ color: b.kind === 'self-base' ? '#8E7B68' : '#7B8492', transparent: true, opacity: 0.35 }),
      );
      mesh.add(edgeLines);
    }

    // Glowing 3D sun sphere
    sunOrbMesh = new THREE.Mesh(
      new THREE.SphereGeometry(2.6, 20, 16),
      new THREE.MeshBasicMaterial({ color: '#FFE082' }),
    );
    sunlightContextGroup.add(sunOrbMesh);

    // Sun ray line
    var rayGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    sunRayLine = new THREE.Line(
      rayGeo,
      new THREE.LineDashedMaterial({ color: '#E29724', dashSize: 2.0, gapSize: 1.5, transparent: true, opacity: 0.65 }),
    );
    sunlightContextGroup.add(sunRayLine);
  }
  buildSurroundingContext();
  sunlightContextGroup.visible = false;

  function rebuildSunArc(termId) {
    if (!sunlightSim || builtSunTerm === termId) return;
    builtSunTerm = termId;
    if (sunArcLine) {
      sunlightContextGroup.remove(sunArcLine);
      sunArcLine.geometry.dispose();
      sunArcLine.material.dispose();
    }
    var pathPts = sunlightSim.computeSunPath(termId);
    var arcR = 54;
    var pts = [];
    for (var i = 0; i < pathPts.length; i++) {
      var sp = pathPts[i];
      pts.push(new THREE.Vector3(5.78 + sp.dirX * arcR, 6.0 + sp.dirY * arcR, 6.61 + sp.dirZ * arcR));
    }
    if (pts.length >= 2) {
      var geo = new THREE.BufferGeometry().setFromPoints(pts);
      sunArcLine = new THREE.Line(
        geo,
        new THREE.LineDashedMaterial({ color: '#DA922A', dashSize: 2.2, gapSize: 1.4 }),
      );
      sunArcLine.computeLineDistances();
      sunlightContextGroup.add(sunArcLine);
    }
  }

  // =========================================================================
  // Engine State
  // =========================================================================
  var initView = views[0];
  var state = {
    mode: options.initialMode || '3d', // '3d' | 'interior' | 'walk' | 'sunlight'
    yaw: initView.yaw,
    pitch: initView.pitch,
    dist: initView.dist,
    tx: initView.tx,
    tz: initView.tz,
    targetYaw: initView.yaw,
    targetPitch: initView.pitch,
    targetDist: initView.dist,
    lens: 0.4, targetLens: 0.4,
    shiftX: 0, targetShiftX: 0, shiftY: 0, targetShiftY: 0,
    magnification: 1, targetMagnification: 1,
    lookY: 0.65, targetLookY: 0.65,
    targetTx: initView.tx,
    targetTz: initView.tz,
    activeView: initView.id,
    activeCamera: null,
    selectedRoom: null,
    hoveredRoom: null,
    hoveredPin: null,
    // Interior / Walk camera (architectural wide-angle 72-75 deg)
    fpPos: new THREE.Vector3(4.88, 1.52, 12.25),
    fpYaw: -2.52,
    fpPitch: -0.02,
    fpFov: 73,
    targetFpFov: 73,
    // Smooth walk velocity + inputs
    walkVelX: 0,
    walkVelZ: 0,
    joyX: 0,
    joyZ: 0,
    keys: { w: false, a: false, s: false, d: false, up: false, down: false, left: false, right: false },
    // Toggles
    glassDoor: !!options.initialGlassDoor,
    doorProgress: options.initialGlassDoor ? 1 : 0,
    sofaBedOpen: !!options.initialSofaBedOpen,
    showPins: options.initialShowPins === true,
    showLabels: options.initialShowLabels === true,
    showFurniture: options.initialShowFurniture !== false,
    cleanExport: !!options.cleanExport,
    // Time & Sunlight
    timeHour: typeof options.initialTimeOfDay === 'number'
      ? options.initialTimeOfDay
      : (options.initialSunlight && typeof options.initialSunlight.hour === 'number' ? options.initialSunlight.hour : 10.5),
    sunlightEnabled: !!(options.initialSunlight && options.initialSunlight.enabled),
    sunTermId: (options.initialSunlight && options.initialSunlight.termId) || 'winter-solstice',
    showSurroundings: options.initialSunlight && options.initialSunlight.showSurroundings !== undefined
      ? !!options.initialSunlight.showSurroundings
      : true,
  };

  furnitureGroup.visible = state.showFurniture;

  const workSeats = [bedBChair1, bedBChair2].map(c => ({ x: c.position.x, z: c.position.z, yaw: c.rotation.y }));
  function applySofaBedState() {
    var open = !!state.sofaBedOpen;
    sofaBedFoldedGroup.visible = !open;
    sofaBedOpenGroup.visible = open;
    // Park against the hall wall, clear of the dry basin and the bedroom entrance.
    for (const [i, chair] of [bedBChair1, bedBChair2].entries()) {
      const { x, z } = open ? GUEST_CHAIRS[i] : workSeats[i];
      chair.position.set(x, 0.01, z);
      chair.rotation.y = open ? Math.PI : workSeats[i].yaw;
    }
    if (state.mode !== 'walk') return;
    const { x, z } = state.fpPos;
    const hit = collidesWithFurniture(x, z, 0.22, { sofaBedOpen: open });
    if (open ? hit === 'guest-chair' || nearBox(x, z, 0.24, SOFA_BED_OPEN_BOX) : hit?.startsWith('furn-study-chair')) {
      state.fpPos.set(8.92, 1.52, 4.02);
    }
  }
  applySofaBedState();

  // =========================================================================
  // Lighting & Smart Cutaway Updaters
  // =========================================================================
  const roomLights = installRoomLights(scene, emissiveMaterials);
  const actions = { ...ACTIONS, ...BATH_ACTIONS, ...HOME_ACTIONS };
  const layout = { west: false, original: false };
  const progress = Object.fromEntries(Object.keys(actions).map(id => [id, 0]));
  const target = { ...progress };
  function applyLayout() {
    gym.apply(progress.gym);
    kitchen.apply(progress, layout.west);
    roomLights.setWest(layout.west);
    oldBath.visible = layout.original;
    bath.apply(progress, layout.original);
    for (const { front, closed } of storageDoors) front.position.z = closed - 0.55 * progress.storage;
    ovenDoor.rotation.x = -ovenPose(progress.oven).angle;
    washerDoor.rotation.y = laundryDoor(progress.laundry).angle;
    catDoor.position.z = 11.905 + 0.65 * progress.cat;
    for (const chair of gamingChairs) chair.position.x = 1.76 - 0.35 * progress.chairs;
  }
  applyLayout();
  let overrides = {}, levels = {}, warning = '';
  let lightingDirty = true;
  function publishControls() {
    if (tour) return;
    options.onControlsChange?.(target, levels, overrides);
  }

  function light(id) {
    if (id === 'auto') overrides = {};
    else if (id === 'off' || id === 'only') {
      for (const room of Object.keys(LIGHT_ROOMS)) {
        overrides[room] = Number(id === 'only' && (room === 'dining' || room === 'kitchen'));
      }
    } else if (Object.hasOwn(LIGHT_ROOMS, id)) overrides[id] = levels[id] > 0 ? 0 : 1;
    refreshLighting();
  }

  function setTrial(key, value) {
    if (!Object.hasOwn(layout, key) || state.mode === 'walk') return false;
    layout[key] = value;
    for (const id of Object.keys(key === 'west' ? ACTIONS : BATH_ACTIONS)) progress[id] = target[id] = 0;
    warning = '';
    applyLayout();
    publishControls();
    refreshLighting();
    return true;
  }

  function obstacle(x, z, r) {
    if (tour?.frame?.seats && [bedBChair1, bedBChair2].some(c =>
      Math.hypot(c.position.x - x, c.position.z - z) < r + 0.22)) return 'guest-chair';
    return kitchenObstacle(x, z, r, progress, state.showFurniture, layout.west)
      || (state.showFurniture && !layout.original && bathObstacle(x, z, r, progress))
      || (state.showFurniture ? collidesWithFurniture(x, z, r, { sofaBedOpen: state.sofaBedOpen, original: layout.original, pose: progress }) : null);
  }

  function moveKitchen(key, goal) {
    const conflict = clearanceWarning(key, goal, progress, target);
    if (conflict) { warning = conflict; return; }
    if (state.mode === 'walk' && (key in BATH_ACTIONS || key in HOME_ACTIONS)) {
      const pose = { ...progress };
      for (let i = 1; i <= 32; i++) {
        pose[key] = progress[key] + (goal - progress[key]) * i / 32;
        if ((key in HOME_ACTIONS ? homeObstacle : bathObstacle)(state.fpPos.x, state.fpPos.z, 0.22, pose) === key) {
          warning = '请先让开' + actions[key] + '的范围';
          return;
        }
      }
    } else if (state.mode === 'walk' && kitchenMotionBlocked(key, state.fpPos, progress, goal, state.showFurniture, layout.west)) {
      warning = '请先让开' + actions[key] + '的开合范围';
      return;
    }
    target[key] = goal;
    // Plan mode hides WebGL and pauses its animation loop.
    if (!canvas.clientWidth) {
      progress[key] = goal;
      applyLayout();
    }
  }

  function toggleKitchen(key) {
    if (!Object.hasOwn(target, key) || (key in BATH_ACTIONS && layout.original) || (!state.showFurniture && key !== 'slide')) return;
    warning = '';
    moveKitchen(key, 1 - target[key]);
    const open = ['slide', 'bathDoor', 'screen'].includes(key) ? !target[key] : !!target[key];
    options.onFeedback?.(warning || actions[key] + (open ? '已打开' : '已关闭'));
    publishControls();
    invalidate();
  }

  function stowKitchen() {
    warning = '';
    // Reset the place setting directly. Only physical doors and drawers sweep the aisle.
    for (const key of ['serve', 'clear', 'prep']) progress[key] = target[key] = 0;
    applyLayout();
    for (const key of Object.keys(ACTIONS)) moveKitchen(key, 0);
    options.onFeedback?.(warning || '厨具已收起，通道已打开');
    publishControls();
    invalidate();
  }

  function stepKitchen(dt) {
    let moving = false;
    for (const key of Object.keys(target)) {
      const delta = target[key] - progress[key];
      if (!delta) continue;
      const before = progress[key];
      progress[key] += Math.sign(delta) * Math.min(Math.abs(delta), dt * (key === 'gym' ? 0.36 : key === 'slide' ? 1.4 : 2.3));
      if (state.mode === 'walk' && obstacle(state.fpPos.x, state.fpPos.z, 0.22) === key) {
        progress[key] = before;
        target[key] = key === 'gym' ? before : 1 - target[key];
        warning = '已避让，请退后再试';
        publishControls();
      }
      moving = true;
    }
    if (moving) applyLayout();
    return moving;
  }

  function updateLighting() {
    lightingDirty = false;
    var effectiveMode = state.mode === 'sunlight' || state.sunlightEnabled ? 'sunlight' : state.mode;
    var sunPos = sunlightSim ? sunlightSim.computeSunPosition(state.sunTermId, state.timeHour) : null;
    var profile = computeLightingProfile(
      state.timeHour,
      effectiveMode,
      sunPos ? sunPos.altitudeDeg : null,
    );

    // Sun direction vector
    var sx = sunPos ? sunPos.dirX : -0.38;
    var sy = sunPos ? Math.max(0.12, sunPos.dirY) : 0.82;
    var sz = sunPos ? sunPos.dirZ : 0.42;
    if (sunPos && !sunPos.isDaylight) {
      sx = -0.5;
      sy = 0.25;
      sz = 0.6;
    }

    var isContext = effectiveMode === 'sunlight' && state.showSurroundings;
    var sunDist = isContext ? 95 : 28;
    sunLight.position.set(5.78 + sx * sunDist, 1.0 + sy * sunDist, 6.61 + sz * sunDist);
    sunLight.color.set(profile.sunColor);
    sunLight.intensity = profile.sunIntensity;

    // Adapt shadow camera frustum tightly to apartment or full site context
    var sc = sunLight.shadow.camera;
    var extent = isContext ? 85 : 13;
    if (sc.right !== extent) {
      sc.left = -extent;
      sc.right = extent;
      sc.top = extent;
      sc.bottom = -extent;
      sc.far = isContext ? 240 : 80;
      sc.updateProjectionMatrix();
    }

    ambientLight.intensity = profile.ambientIntensity !== undefined ? profile.ambientIntensity : 0.26;
    ambientLight.color.set(profile.phase === 'dusk' || profile.phase === 'night' ? '#FFEBD2' : '#FFFDF9');
    hemiLight.color.set(profile.hemiSky);
    hemiLight.groundColor.set(profile.hemiGround);
    hemiLight.intensity = profile.hemiIntensity;
    fillLight.intensity = profile.fillIntensity !== undefined ? profile.fillIntensity : (profile.phase === 'night' ? 0.30 : (profile.phase === 'dusk' ? 0.48 : 0.68));
    fillLight.color.set(profile.phase === 'dusk' || profile.phase === 'night' ? '#FFE5C4' : '#EEF4FC');
    bounceLight.intensity = profile.phase === 'night' ? 0.26 : (profile.phase === 'dusk' ? 0.34 : 0.42);

    levels = lightLevels(profile.altitudeDeg, effectiveMode === 'sunlight' ? {} : overrides);
    roomLights.update(levels);
    publishControls();
    // Keep a cool diffuse sky fill at dusk, independent of which lamps are on.
    const dark = THREE.MathUtils.smoothstep(8 - profile.altitudeDeg, 0, 10);
    if (effectiveMode !== 'sunlight') {
      ambientLight.color.lerp(new THREE.Color('#c5d6ff'), dark);
      ambientLight.intensity *= 1 - 0.53 * dark;
      hemiLight.color.lerp(new THREE.Color('#b4c6ed'), dark);
      hemiLight.intensity = THREE.MathUtils.lerp(hemiLight.intensity, 0.38, dark);
      fillLight.intensity *= 1 - 0.65 * dark;
      bounceLight.intensity *= 1 - 0.59 * dark;
      sunLight.intensity *= 1 - 0.95 * dark;
    }
    if (effectiveMode === '3d') {
      hemiLight.intensity *= 0.88;
      fillLight.intensity *= 0.80;
    }
    renderer.toneMappingExposure = profile.exposure;

    // Sky dome vs clean studio backdrop
    if (profile.useStudioBackdrop || effectiveMode === '3d') {
      skyDome.visible = false;
      scene.background = state.cleanExport ? new THREE.Color('#FAF9F7') : null;
    } else {
      skyDome.visible = true;
      skyUniforms.uZenith.value.set(profile.skyZenith);
      skyUniforms.uHorizon.value.set(profile.skyHorizon);
      skyUniforms.uGlow.value.set(profile.skyGlow);
      skyUniforms.uHorizonAccent.value.set(profile.phase === 'dusk' ? '#A48C94' : (profile.phase === 'night' ? '#2A3856' : '#CBD6E2'));
      skyUniforms.uCityTint.value.set(profile.phase === 'dusk' ? '#8A7682' : (profile.phase === 'night' ? '#222F4A' : '#B9C4CE'));
      skyUniforms.uSunDir.value.set(sx, Math.max(-0.08, sunPos ? sunPos.dirY : sy), sz).normalize();
      skyUniforms.uGlowStrength.value = profile.phase === 'dusk' ? 0.85 : (profile.phase === 'dawn' ? 0.65 : 0.32);
    }

    // Sunlight context visibility & 3D sun orb
    sunlightContextGroup.visible = isContext;
    if (isContext && sunlightSim) {
      rebuildSunArc(state.sunTermId);
      if (sunOrbMesh && sunPos) {
        var arcR = 54;
        var ox = 5.78 + sunPos.dirX * arcR;
        var oy = 6.0 + sunPos.dirY * arcR;
        var oz = 6.61 + sunPos.dirZ * arcR;
        sunOrbMesh.visible = sunPos.isDaylight;
        sunOrbMesh.position.set(ox, oy, oz);
        if (sunRayLine) {
          sunRayLine.visible = sunPos.isDaylight;
          var posAttr = sunRayLine.geometry.attributes.position;
          posAttr.setXYZ(0, ox, oy, oz);
          posAttr.setXYZ(1, 5.78, 1.0, 6.61);
          posAttr.needsUpdate = true;
          sunRayLine.computeLineDistances();
        }
      }
    }
  }

  function updateCutawayAndCeiling() {
    let changing = false;
    function scaleTo(mesh, target) {
      if (Math.abs(target - mesh.scale.y) < 0.002) mesh.scale.y = target;
      else {
        mesh.scale.y += (target - mesh.scale.y) * 0.35;
        changing = true;
      }
    }
    var isFull = state.mode === 'interior' || state.mode === 'walk';
    gym.mirror.visible = isFull || Math.sin(state.yaw) < 0;
    gym.reflection.visible = isFull && state.fpPos.x < 4.01 && state.fpPos.z < 4.26;
    vanityMirror.visible = isFull && state.fpPos.x > 6.81 && state.fpPos.x < 8.51 &&
      state.fpPos.z > 2.48 && state.fpPos.z < 4.9;
    ceilingGroup.visible = isFull;
    // Avoid clipping through foreground leaves when the lens sits within the canopy.
    diningPlant.visible = !isFull || Math.hypot(state.fpPos.x - 5.78, state.fpPos.z - 8.06) > 0.72;
    baseSlabGroup.visible = !isFull;

    for (var u = 0; u < upperOnlyMeshes.length; u++) {
      upperOnlyMeshes[u].visible = isFull;
    }

    // Compute camera look direction on XZ plane to determine which exterior walls block view in 3D cutaway
    var camDirX = Math.sin(state.yaw); // +X = camera is east of model
    var camDirZ = Math.cos(state.yaw); // +Z = camera is south of model
    var cutSouth = !isFull && state.mode === '3d' && camDirZ > 0.25;
    var cutNorth = !isFull && state.mode === '3d' && camDirZ < -0.25;
    var cutEast = !isFull && state.mode === '3d' && camDirX > 0.35;
    var cutWest = !isFull && state.mode === '3d' && camDirX < -0.35;

    for (var i = 0; i < cutawayItems.length; i++) {
      var item = cutawayItems[i];
      var mesh = item.mesh;
      if (isFull) {
        mesh.visible = true;
        scaleTo(mesh, 1);
        continue;
      }

      var isNearCut =
        (item.side === 'south' && cutSouth) ||
        (item.side === 'north' && cutNorth) ||
        (item.side === 'east' && cutEast) ||
        (item.side === 'west' && cutWest);

      if (item.isGlass) {
        if (isNearCut) {
          mesh.visible = false;
        } else {
          mesh.visible = true;
          var maxGlassTop = state.mode === 'sunlight' ? 1.55 : WALL_CUT_H - 0.04;
          var targetH = Math.max(0.05, Math.min(item.fullH, maxGlassTop - item.baseY));
          var targetScale = targetH / item.fullH;
          scaleTo(mesh, targetScale);
        }
      } else {
        mesh.visible = true;
        var wallTargetTop;
        if (isNearCut) {
          wallTargetTop = 0.22;
        } else if (state.mode === 'sunlight') {
          wallTargetTop = 1.50;
        } else if (item.side === 'interior' && mesh.parent === wallsGroup) {
          const foreground = (mesh.position.x - state.tx) * camDirX + (mesh.position.z - state.tz) * camDirZ;
          wallTargetTop = state.selectedRoom && foreground > 0.4 ? 0.36 : 1.10;
        } else if (item.side === 'interior' || item.side === 'cabinet') {
          const frontCabinet = item.side === 'cabinet' && roomAt(mesh.position.x, mesh.position.z) === 'bedroom-b';
          wallTargetTop = state.selectedRoom === 'bedroom-b' && frontCabinet ? 0.72 : 1.52;
        } else {
          wallTargetTop = WALL_CUT_H;
        }
        var tScale = Math.min(1, Math.max(0.05, (wallTargetTop - item.baseY) / item.fullH));
        scaleTo(mesh, tScale);
      }
    }
    return changing;
  }

  // =========================================================================
  // 2D Crisp Retina Overlay Drawing (Room Labels, Camera Pins, Compass, Sunlight Labels)
  // =========================================================================
  var labelHitBoxes = [];
  var pinHitBoxes = [];
  var tmpVec = new THREE.Vector3();

  function projectToOverlay(x, y, z, w, h) {
    tmpVec.set(x, y, z);
    tmpVec.project(camera);
    if (tmpVec.z > 1 || tmpVec.z < -1) return null;
    return {
      x: (tmpVec.x * 0.5 + 0.5) * w,
      y: (-tmpVec.y * 0.5 + 0.5) * h,
    };
  }

  function rrect(c, x, y, w, h, r) {
    if (typeof c.roundRect === 'function') {
      c.roundRect(x, y, w, h, r);
      return;
    }
    var rr = Math.min(r, w * 0.5, h * 0.5);
    c.moveTo(x + rr, y);
    c.arcTo(x + w, y, x + w, y + h, rr);
    c.arcTo(x + w, y + h, x, y + h, rr);
    c.arcTo(x, y + h, x, y, rr);
    c.arcTo(x, y, x + w, y, rr);
    c.closePath();
  }

  function drawOverlay() {
    labelHitBoxes = [];
    pinHitBoxes = [];
    if (!overlayCanvas || !overlayCtx) return;

    var rect = canvas.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var pw = Math.round(rect.width * dpr);
    var ph = Math.round(rect.height * dpr);
    if (overlayCanvas.width !== pw || overlayCanvas.height !== ph) {
      overlayCanvas.width = pw;
      overlayCanvas.height = ph;
    }
    var ctx = overlayCtx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var w = rect.width;
    var h = rect.height;
    ctx.clearRect(0, 0, w, h);

    if (state.cleanExport) return;
    var isFull = state.mode === 'interior' || state.mode === 'walk';

    // Sunlight mode: crisp desaturated building labels + solar arc hour markers
    if (state.mode === 'sunlight' && state.showSurroundings && sunlightSim) {
      ctx.textBaseline = 'middle';
      var ctxLabels = [
        { text: '本户 · 8层顶层（基准 0m）', x: 5.8, y: 3.5, z: 6.6, accent: true },
        { text: '正南前排同高洋房（8层 · 距约24m）', x: 5.0, y: 5.5, z: 44.0, accent: false },
        { text: '东侧近邻高层（约26层 · +56m）', x: 51.6, y: 42.0, z: 3.0, accent: true },
        { text: '东南偏东高层（约26层 · +56m）', x: 53.6, y: 42.0, z: 43.0, accent: true },
        { text: '正北后排同高洋房（8层 · 距约24m）', x: 5.0, y: 5.5, z: -30.5, accent: false },
        { text: '西侧开阔道路带（西距约75m+）', x: -42.0, y: -12.0, z: 12.0, accent: false },
      ];
      var placedCtx = [];
      for (var cli = 0; cli < ctxLabels.length; cli++) {
        var cl = ctxLabels[cli];
        if (w < 540 && cli > 2) continue;
        if (w < 540) cl = { ...cl, text: ['本户', '南侧洋房', '东侧高层'][cli] };
        var cp = projectToOverlay(cl.x, cl.y, cl.z, w, h);
        if (!cp || cp.x < 12 || cp.x > w - 12 || cp.y < 18 || cp.y > h - 18) continue;
        ctx.font = cl.accent ? '600 11px "PingFang SC",system-ui,sans-serif' : '500 10.5px "PingFang SC",system-ui,sans-serif';
        var cw = ctx.measureText(cl.text).width + 16;
        var ch = 22;
        var bx0 = Math.max(12, Math.min(w - 64 - cw, cp.x - cw * 0.5));
        var by0 = Math.max(16, Math.min(h - 16 - ch, cp.y - ch * 0.5));
        for (var pi = 0; pi < placedCtx.length; pi++) {
          var po = placedCtx[pi];
          if (Math.min(bx0 + cw, po.x1) - Math.max(bx0, po.x0) > -4 && Math.min(by0 + ch, po.y1) - Math.max(by0, po.y0) > -4) {
            by0 = Math.max(16, po.y0 - ch - 6);
          }
        }
        placedCtx.push({ x0: bx0, y0: by0, x1: bx0 + cw, y1: by0 + ch });
        ctx.save();
        ctx.fillStyle = cl.accent ? 'rgba(28,27,25,0.88)' : 'rgba(255,255,255,0.92)';
        ctx.strokeStyle = cl.accent ? 'rgba(238,214,170,0.8)' : 'rgba(130,124,114,0.42)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        rrect(ctx, bx0, by0, cw, ch, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = cl.accent ? '#FAF8F5' : '#3E3B37';
        ctx.textAlign = 'center';
        ctx.fillText(cl.text, bx0 + cw * 0.5, by0 + ch * 0.5 + 0.5);
        ctx.restore();
      }
    }

    // 3D Mode: Optional Room Labels (default OFF for pure model art aesthetic!)
    if (state.mode === '3d' && state.showLabels) {
      ctx.textBaseline = 'middle';
      var placed = [];
      for (var ri = 0; ri < rooms.length; ri++) {
        var rm = rooms[ri];
        if (w < 600) rm = { ...rm, label: options.roomNames?.[rm.id] || rm.label, area: '' };
        var rp = projectToOverlay(rm.cx, 1.5, rm.cz, w, h);
        if (!rp || rp.x < 12 || rp.x > w - 12 || rp.y < 16 || rp.y > h - 16) continue;
        ctx.font = '600 11px "PingFang SC",system-ui,sans-serif';
        var tw = ctx.measureText(rm.label).width;
        ctx.font = '500 9.5px "PingFang SC",system-ui,sans-serif';
        var aw = ctx.measureText(rm.area).width;
        var pillW = tw + aw + 20;
        var pillH = 22;
        var rx0 = Math.max(10, Math.min(w - 64 - pillW, rp.x - pillW * 0.5));
        var ry0 = Math.max(14, Math.min(h - 14 - pillH, rp.y - pillH * 0.5));
        for (var j = 0; j < placed.length; j++) {
          var o = placed[j];
          if (Math.min(rx0 + pillW, o.x1) - Math.max(rx0, o.x0) > -4 && Math.min(ry0 + pillH, o.y1) - Math.max(ry0, o.y0) > -4) {
            ry0 = Math.max(14, o.y0 - pillH - 6);
          }
        }
        placed.push({ x0: rx0, y0: ry0, x1: rx0 + pillW, y1: ry0 + pillH });
        labelHitBoxes.push({ roomId: rm.id, x0: rx0, y0: ry0, x1: rx0 + pillW, y1: ry0 + pillH });
        var active = state.selectedRoom === rm.id || state.hoveredRoom === rm.id;
        ctx.save();
        ctx.fillStyle = active ? '#1F1E1C' : 'rgba(255,255,255,0.94)';
        ctx.strokeStyle = active ? '#1F1E1C' : 'rgba(206,198,187,0.95)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        rrect(ctx, rx0, ry0, pillW, pillH, 6);
        ctx.fill();
        ctx.stroke();
        ctx.textAlign = 'left';
        ctx.font = '600 11px "PingFang SC",system-ui,sans-serif';
        ctx.fillStyle = active ? '#FAF8F5' : '#1F1E1C';
        ctx.fillText(rm.label, rx0 + 7, ry0 + pillH * 0.5 + 0.5);
        ctx.font = '500 9.5px "PingFang SC",system-ui,sans-serif';
        ctx.fillStyle = active ? '#EED6AA' : '#6E533E';
        ctx.fillText(rm.area, rx0 + 12 + tw, ry0 + pillH * 0.5 + 0.5);
        ctx.restore();
      }
    }

    // 3D Mode: Optional 📷 01–06 Camera Pins
    if (state.mode === '3d' && state.showPins && cameras.length > 0) {
      for (var kci = 0; kci < cameras.length; kci++) {
        var camPin = cameras[kci];
        var pp = projectToOverlay(camPin.pinPos[0], camPin.pinPos[1] + 0.72, camPin.pinPos[2], w, h);
        var pf = projectToOverlay(camPin.pinPos[0], 0.04, camPin.pinPos[2], w, h);
        if (!pp || pp.x < 12 || pp.x > w - 12 || pp.y < 16 || pp.y > h - 16) continue;
        var isPinHot = state.hoveredPin === camPin.id || state.activeCamera === camPin.id;
        var pinText = '📷 ' + camPin.code;
        ctx.font = '600 10.5px "PingFang SC",system-ui,sans-serif';
        var pinW = ctx.measureText(pinText).width + 14;
        var pinH = 22;
        var px0 = pp.x - pinW * 0.5;
        var py0 = pp.y - pinH * 0.5;
        pinHitBoxes.push({ camId: camPin.id, x0: px0 - 3, y0: py0 - 3, x1: px0 + pinW + 3, y1: py0 + pinH + 3 });

        ctx.save();
        if (pf) {
          ctx.strokeStyle = isPinHot ? 'rgba(31,30,28,0.75)' : 'rgba(110,83,62,0.55)';
          ctx.lineWidth = 1.1;
          ctx.setLineDash([3, 2]);
          ctx.beginPath();
          ctx.moveTo(pf.x, pf.y);
          ctx.lineTo(pp.x, py0 + pinH);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        ctx.fillStyle = isPinHot ? '#1F1E1C' : 'rgba(110,83,62,0.94)';
        ctx.strokeStyle = isPinHot ? '#EED6AA' : '#FAF8F5';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        rrect(ctx, px0, py0, pinW, pinH, 11);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#FAF8F5';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(pinText, pp.x, pp.y + 0.5);
        ctx.restore();
      }
    }

    // Subtle Architectural North Compass (3D & Sunlight modes)
    if (!isFull) {
      var compX = w - 30;
      var compY = 30;
      ctx.save();
      ctx.translate(compX, compY);
      ctx.beginPath();
      ctx.arc(0, 0, 15, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      ctx.strokeStyle = 'rgba(206,198,187,0.9)';
      ctx.lineWidth = 1;
      ctx.fill();
      ctx.stroke();
      ctx.rotate(-state.yaw);
      ctx.beginPath();
      ctx.moveTo(0, -9); ctx.lineTo(3.5, 2); ctx.lineTo(0, -0.5); ctx.lineTo(-3.5, 2);
      ctx.closePath();
      ctx.fillStyle = '#1F1E1C';
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, 9); ctx.lineTo(3, 2); ctx.lineTo(-3, 2);
      ctx.closePath();
      ctx.fillStyle = '#CFC9BF';
      ctx.fill();
      ctx.rotate(state.yaw);
      ctx.font = '600 9px system-ui,sans-serif';
      ctx.fillStyle = state.timeHour >= 17.25 || state.timeHour < 7.5 ? '#eee7df' : '#4F3A2A';
      ctx.textAlign = 'center';
      ctx.fillText('N', 0, 23);
      ctx.restore();
    }
  }

  // =========================================================================
  // Render & Animation Loop
  // =========================================================================
  var destroyed = false;
  var rafId = 0;
  var lastFrameTime = performance.now();
  let lastWarning = '';

  function invalidate() {
    if (!rafId && !destroyed) rafId = requestAnimationFrame(animate);
  }

  function refreshLighting() {
    lightingDirty = true;
    invalidate();
  }

  function resizeRenderer() {
    invalidate();
    var rect = canvas.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return false;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(rect.width, rect.height, false);
    camera.aspect = rect.width / rect.height;
    if (tour && tour.status !== 'manual') state.fpFov = state.targetFpFov = tourFov();
    // The room action card can resize the canvas during a flight. Refitting
    // must not snap the interpolated camera to its final position.
    fitOrbit(!flying);
    camera.updateProjectionMatrix();
    return true;
  }

  let flying = false;
  let orbit = initView;
  let focus = null;
  const orbitFields = ['yaw', 'pitch', 'dist', 'tx', 'tz', 'lens', 'shiftX', 'shiftY', 'lookY', 'magnification'];
  function fitOrbit(instant) {
    const site = state.mode === 'sunlight' && state.showSurroundings;
    const view = { ...orbit, yaw: state.targetYaw, pitch: state.targetPitch };
    const frame = site ? {
      distance: view.dist, halfHeight: 0.43 * Math.max(1, 1.25 / camera.aspect), offsetX: 0, offsetY: 0,
    } : frameOrbit(view, camera.aspect, focus);
    state.targetDist = frame.distance;
    state.targetLens = frame.halfHeight;
    state.targetShiftX = frame.offsetX;
    state.targetShiftY = frame.offsetY;
    state.targetLookY = site ? 9 : 0.65;
    if (instant) {
      for (const key of orbitFields) state[key] = state['target' + key[0].toUpperCase() + key.slice(1)];
    }
  }

  function startOrbit(view, room, instant) {
    orbit = view;
    focus = room;
    state.selectedRoom = room?.id ?? null;
    state.activeCamera = null;
    state.hoveredPin = null;
    state.activeView = view.id;
    const angle = view.yaw - state.yaw;
    state.targetYaw = state.yaw + Math.atan2(Math.sin(angle), Math.cos(angle));
    state.targetPitch = view.pitch;
    state.targetTx = view.tx;
    state.targetTz = view.tz;
    state.targetMagnification = 1;
    lastFrameTime = performance.now();
    flying = !instant && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    fitOrbit(!flying);
    onSelectCamera(null);
    onViewChange(view.id);
    onSelectRoom(state.selectedRoom);
    emitZoomPercent();
    invalidate();
  }

  function updateCameraTransform() {
    if (state.mode === 'interior' || state.mode === 'walk') {
      state.fpFov += (state.targetFpFov - state.fpFov) * 0.18;
      var projDirty = false;
      if (Math.abs(camera.fov - state.fpFov) > 0.05) {
        camera.fov = state.fpFov;
        projDirty = true;
      }
      if (camera.far !== 360) {
        camera.far = 360;
        projDirty = true;
      }
      if (projDirty) camera.updateProjectionMatrix();
      camera.position.copy(state.fpPos);
      var cosP = Math.cos(state.fpPitch);
      camera.lookAt(
        state.fpPos.x + Math.sin(state.fpYaw) * cosP * 4.0,
        state.fpPos.y + Math.sin(state.fpPitch) * 4.0,
        state.fpPos.z + Math.cos(state.fpYaw) * cosP * 4.0,
      );
    } else {
      camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(state.lens / state.magnification));
      camera.far = 600;
      camera.updateProjectionMatrix();
      camera.projectionMatrix.elements[8] = state.shiftX * state.magnification;
      camera.projectionMatrix.elements[9] = state.shiftY * state.magnification;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      var cosP2 = Math.cos(state.pitch);
      var sinP2 = Math.sin(state.pitch);
      var sinY2 = Math.sin(state.yaw);
      var cosY2 = Math.cos(state.yaw);
      var lookY = state.lookY;
      camera.position.set(
        state.tx + state.dist * cosP2 * sinY2,
        lookY + state.dist * sinP2,
        state.tz + state.dist * cosP2 * cosY2,
      );
      camera.lookAt(state.tx, lookY, state.tz);
    }
  }

  function updateGlassDoorAnimation() {
    var targetDoor = state.glassDoor ? 1 : 0;
    state.doorProgress += (targetDoor - state.doorProgress) * 0.18;
    glassDoorGroup.visible = state.doorProgress > 0.02;
    if (glassDoorGroup.visible) {
      for (var i = 0; i < slideDoorPanels.length; i++) {
        var sp = slideDoorPanels[i];
        sp.group.position.z = sp.openZ + (sp.closedZ - sp.openZ) * state.doorProgress;
      }
    }
  }

  function stepWalk(dt) {
    if (state.mode !== 'walk') return;
    var forwardInput = (state.keys.w || state.keys.up ? 1 : 0) - (state.keys.s || state.keys.down ? 1 : 0) - state.joyZ;
    var strafeInput = (state.keys.d || state.keys.right ? 1 : 0) - (state.keys.a || state.keys.left ? 1 : 0) + state.joyX;

    var mag = Math.hypot(forwardInput, strafeInput);
    if (mag > 1) {
      forwardInput /= mag;
      strafeInput /= mag;
    }

    var speed = state.fpPos.z < 5.5 && state.fpPos.x < 6.68 ? 1.25 : 2.65; // m/s brisk natural architectural walk
    var fwdX = Math.sin(state.fpYaw);
    var fwdZ = Math.cos(state.fpYaw);
    var rightX = -fwdZ;
    var rightZ = fwdX;

    var desiredVx = (fwdX * forwardInput + rightX * strafeInput) * speed;
    var desiredVz = (fwdZ * forwardInput + rightZ * strafeInput) * speed;
    var damp = Math.min(1, dt * 11);
    state.walkVelX += (desiredVx - state.walkVelX) * damp;
    state.walkVelZ += (desiredVz - state.walkVelZ) * damp;

    if (Math.hypot(state.walkVelX, state.walkVelZ) > 0.004) {
      var res = resolveWalkMovement(
        { x: state.fpPos.x, z: state.fpPos.z },
        state.walkVelX * dt,
        state.walkVelZ * dt,
        { glassDoorClosed: state.glassDoor, sofaBedOpen: state.sofaBedOpen, obstacle },
      );
      const contact = res.collided && obstacle(
        state.fpPos.x + state.walkVelX * dt, state.fpPos.z + state.walkVelZ * dt, 0.22,
      );
      // When pushing directly against a door, stop instead of drifting along its face.
      // Strafe and reverse remain available for backing out of tight spaces.
      if (contact && actions[contact] && Math.abs(strafeInput) < 0.12) {
        warning = actions[contact] + '挡路 · 请先收起或绕行';
        return;
      }
      if (res.collided && (contact === 'fixture' || (state.fpPos.x > 4.13 && state.fpPos.z < 5.6 && state.fpPos.x < 6.68))) {
        warning = '前方受阻 · 可收起厨具或绕行';
      } else if (!res.collided) warning = '';
      state.fpPos.x = res.x;
      state.fpPos.z = res.z;
    }
  }

  function inFrame(x, y, z) {
    camera.updateMatrixWorld();
    tmpVec.set(x, y, z).project(camera);
    return Math.abs(tmpVec.x) < 1.1 && Math.abs(tmpVec.y) < 1.1 && Math.abs(tmpVec.z) < 1;
  }

  // Share the render clock with walking. An explicit seek rebuilds every
  // channel, including furniture halfway through a demonstration.
  let tour = null;
  function tourFov() {
    return Math.min(102, Math.max(70, 92 - 22 * (camera.aspect - 0.8)) + tour.frame.widen);
  }
  function applyTour(t, walking = false) {
    const f = tourFrame(t);
    const prev = tour.frame;
    if (walking) {
      // Reuse the manual sweep even on dropped frames. Never slide the
      // camera past a changed obstacle or consume the remaining route.
      const move = resolveWalkMovement(prev, f.x - prev.x, f.z - prev.z, {
        sofaBedOpen: state.sofaBedOpen, obstacle,
      });
      if (move.collided) {
        takeOver();
        options.onFeedback?.('前方受阻，已暂停导览');
        return;
      }
    }
    tour.frame = f;
    tour.time = t;
    state.fpPos.set(f.x, 1.52, f.z);
    state.fpYaw = f.yaw;
    state.fpPitch = f.pitch;
    state.fpFov = state.targetFpFov = tourFov();
    if (!prev || prev.hour !== f.hour || Object.keys(f.lamps).some(id => f.lamps[id] !== prev.lamps[id])) {
      state.timeHour = f.hour;
      overrides = Object.fromEntries(Object.keys(LIGHT_ROOMS).map(id => [id, f.lamps[id] ?? 0]));
      lightingDirty = true;
    }
    if (!prev || Object.keys(f.pose).some(id => f.pose[id] !== prev.pose[id])) {
      Object.assign(progress, f.pose);
      applyLayout();
      renderer.shadowMap.needsUpdate = true;
    }
    if (!prev || f.seats !== prev.seats || f.bed !== prev.bed) {
      for (const [i, chair] of [bedBChair1, bedBChair2].entries()) {
        const { x, z, yaw } = tourSeat(i, f.seats);
        chair.position.set(x, 0.01, z);
        chair.rotation.y = yaw;
      }
      state.sofaBedOpen = f.bed > 0;
      sofaBedFoldedGroup.visible = !state.sofaBedOpen;
      sofaBedOpenGroup.visible = state.sofaBedOpen;
      sofaBedOpenGroup.scale.x = 0.45 + 0.55 * f.bed;
      sofaBedOpenGroup.position.x = (1 - sofaBedOpenGroup.scale.x) * 11.35;
      renderer.shadowMap.needsUpdate = true;
    }
    if (t === duration) tour.status = 'ended';
    reportTour();
  }

  function reportTour() {
    const { status, time, frame: { index, room, caption } } = tour;
    options.onTour?.({ status, time, duration, index, count: stations.length, room, caption });
  }

  function takeOver() {
    if (!tour || tour.status === 'manual') return;
    tour.status = 'manual';
    reportTour();
  }

  function stopTour() {
    if (!tour) return;
    const saved = tour.saved;
    tour = null;
    stopWalking();
    Object.assign(state, saved.state);
    Object.assign(layout, saved.layout);
    delete progress.fetch;
    delete progress.pan;
    Object.assign(progress, saved.progress);
    overrides = saved.overrides;
    furnitureGroup.visible = state.showFurniture;
    sofaBedOpenGroup.scale.x = 1;
    sofaBedOpenGroup.position.x = 0;
    applySofaBedState();
    applyLayout();
    refreshLighting();
    publishControls();
  }

  function controlTour(action) {
    if (action === 'stop') return stopTour();
    if (!tour) {
      if (action !== 'start') return;
      stopWalking();
      const saved = {
        state: { ...state, keys: {}, fpPos: state.fpPos.clone() },
        layout: { ...layout }, progress: { ...progress }, overrides,
      };
      tour = { saved, time: 0, status: 'playing' };
      Object.assign(state, { mode: 'walk', sunlightEnabled: false, glassDoor: false, doorProgress: 0,
        activeCamera: null, showFurniture: true, cleanExport: true });
      furnitureGroup.visible = true;
      layout.west = layout.original = false;
      for (const key of Object.keys(progress)) progress[key] = 0;
    }
    stopWalking();
    lastFrameTime = performance.now();
    invalidate();
    if (action === 'toggle' && tour.status === 'playing') {
      tour.status = 'paused';
      return reportTour();
    }
    let time = tour.time;
    if (action === 'previous' || action === 'next') {
      const index = tour.frame.index + (action === 'previous' ? -1 : 1);
      time = stations[Math.max(0, Math.min(stations.length - 1, index))][0];
    } else if (action === 'start' || time === duration) time = 0;
    tour.status = 'playing';
    applyTour(time);
  }

  function visibilityChanged() {
    lastFrameTime = performance.now();
    if (document.hidden) stopWalking();
    else invalidate();
  }

  function animate(now) {
    rafId = 0;
    if (destroyed || document.hidden || !inView || !canvas.clientWidth || !canvas.clientHeight) return;
    const dt = Math.min(0.1, Math.max(0.001, (now - lastFrameTime) / 1000));
    lastFrameTime = now;
    let moving = false;
    if (state.mode === '3d' || state.mode === 'sunlight') {
      for (const field of orbitFields) {
        const delta = state['target' + field[0].toUpperCase() + field.slice(1)] - state[field];
        if (Math.abs(delta) >= 0.001) moving = true;
        state[field] += Math.abs(delta) < 0.001 ? delta : delta * (1 - Math.exp(-12 * Math.min(dt, 0.05)));
      }
      flying = moving;
    } else {
      if (tour?.status === 'playing') applyTour(Math.min(duration, tour.time + dt), true);
      else stepWalk(dt);
      moving = Math.abs(state.targetFpFov - state.fpFov) > 0.04 ||
        (state.mode === 'walk' && Math.hypot(state.walkVelX, state.walkVelZ) > 0.004);
    }
    if (state.mode === 'walk' && !tour) {
      const room = roomAt(state.fpPos.x, state.fpPos.z);
      if (state.selectedRoom !== room) {
        state.selectedRoom = room;
        onSelectRoom(room);
      }
    }
    const motion = !tour && stepKitchen(dt);
    roomLights.fridgeLamp.intensity = state.showFurniture ? progress.fridge * 0.36 : 0;
    const glassMoving = Math.abs(Number(state.glassDoor) - state.doorProgress) > 0.002;
    updateGlassDoorAnimation();
    const cutting = updateCutawayAndCeiling();
    if (lightingDirty || motion || glassMoving || cutting) renderer.shadowMap.needsUpdate = true;
    if (lightingDirty) updateLighting();
    updateCameraTransform();
    const near = state.mode === 'walk' && state.fpPos.x > 3.1 && state.fpPos.x < 6.62 &&
      state.fpPos.z > 1.48 && state.fpPos.z < 5.36;
    const flow = state.showFurniture && (near || state.mode === '3d' || state.activeCamera === 'cam-02') &&
      ((progress.tap && inFrame(sideX(5.22, layout.west), 1.04, 1.21)) || (progress.hob && inFrame(sideX(6.31, layout.west), 0.91, 2.74)));
    if (flow) kitchen.flow(tour ? tour.time * 1000 : now);
    if (warning && warning !== lastWarning) options.onFeedback?.(warning);
    lastWarning = warning;
    renderer.render(scene, camera);
    drawOverlay();
    if (moving || motion || glassMoving || cutting || (tour ? tour.status === 'playing' : flow)) invalidate();
  }

  // =========================================================================
  // Pointer, Touch, Wheel & Keyboard Interaction
  // =========================================================================
  var dragging = false;
  var pointerMoved = false;
  var lastX = 0;
  var lastY = 0;
  var pinchDist = 0;
  var raycaster = new THREE.Raycaster();
  var pointerNdc = new THREE.Vector2();

  function emitZoomPercent() {
    onZoomChange(controller.getZoomPercent());
  }

  function hitTestPin(clientX, clientY) {
    var r = canvas.getBoundingClientRect();
    var x = clientX - r.left;
    var y = clientY - r.top;
    for (var i = pinHitBoxes.length - 1; i >= 0; i--) {
      var b = pinHitBoxes[i];
      if (x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1) return b.camId;
    }
    return null;
  }

  function hitTestRoom(clientX, clientY) {
    var r = canvas.getBoundingClientRect();
    var x = clientX - r.left;
    var y = clientY - r.top;
    for (var i = labelHitBoxes.length - 1; i >= 0; i--) {
      var b = labelHitBoxes[i];
      if (x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1) return b.roomId;
    }
    pointerNdc.set((x / r.width) * 2 - 1, -(y / r.height) * 2 + 1);
    raycaster.setFromCamera(pointerNdc, camera);
    var hits = raycaster.intersectObjects(floorMeshes, false);
    if (hits.length > 0 && hits[0].object.userData.roomId) {
      const { x, z } = hits[0].point;
      return roomAt(x, z);
    }
    return null;
  }

  function hitAction(x, y) {
    const rect = canvas.getBoundingClientRect();
    pointerNdc.set((x - rect.left) / rect.width * 2 - 1, 1 - (y - rect.top) / rect.height * 2);
    raycaster.setFromCamera(pointerNdc, camera);
    raycaster.far = state.mode === 'walk' ? 3.6 : Infinity;
    const hits = raycaster.intersectObjects([wallsGroup, glassDoorGroup, furnitureGroup, floorGroup, ceilingGroup]);
    raycaster.far = Infinity;
    const action = kitchenHit(hits);
    if (action) return action;
    for (const hit of hits) {
      let node = hit.object;
      while (node && node.visible && !node.userData.passThrough) {
        if (node === sofaBedFoldedGroup || node === sofaBedOpenGroup) return state.showFurniture ? 'bed' : null;
        if (node === glassDoorGroup) return 'glass';
        node = node.parent;
      }
      if (!node) break;
    }
    return null;
  }

  let pointerId, startX, startY;
  function onPointerCancel() {
    dragging = false;
    canvas.style.cursor = 'grab';
  }

  function onPointerDown(e) {
    if (dragging) return onPointerCancel();
    pointerId = e.pointerId;
    startX = e.clientX;
    startY = e.clientY;
    if (e.button !== undefined && e.button !== 0) return;
    canvas.focus({ preventScroll: true });
    dragging = true;
    pointerMoved = false;
    lastX = e.clientX;
    lastY = e.clientY;
    canvas.style.cursor = 'grabbing';
    if (canvas.setPointerCapture && e.pointerId !== undefined) {
      try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    }
  }

  function onPointerMove(e) {
    if (dragging) {
      if (pointerId !== e.pointerId) return;
      if (!pointerMoved && Math.hypot(e.clientX - startX, e.clientY - startY) < 6) return;
      takeOver();
      pointerMoved = true;
      invalidate();
      var dx = e.clientX - lastX;
      var dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;

      if (state.mode === 'interior' || state.mode === 'walk') {
        state.fpYaw -= dx * 0.0052;
        state.fpPitch = Math.max(-1.26, Math.min(0.48, state.fpPitch + dy * 0.0042));
        return;
      }

      state.targetYaw -= dx * 0.0075;
      state.targetPitch = Math.max(0.24, Math.min(1.42, state.targetPitch + dy * 0.0062));
      state.yaw = state.targetYaw;
      state.pitch = state.targetPitch;
      fitOrbit(true);
      if (state.activeView !== null && state.mode === '3d') {
        state.activeView = null;
        onViewChange(null);
      }
      return;
    }

    if (e.target === canvas && e.pointerType === 'mouse' && state.mode !== 'sunlight') {
      const pin = state.mode === '3d' && hitTestPin(e.clientX, e.clientY);
      if (pin !== state.hoveredPin) invalidate();
      state.hoveredPin = pin;
      const room = state.mode === '3d' && hitTestRoom(e.clientX, e.clientY);
      canvas.style.cursor = pin || room || hitAction(e.clientX, e.clientY) ? 'pointer' : 'grab';
    }
  }

  function onPointerUp(e) {
    if (!dragging || pointerId !== e.pointerId) return;
    dragging = false;
    canvas.style.cursor = state.hoveredPin ? 'pointer' : 'grab';
    if (tour || pointerMoved || Math.hypot(e.clientX - startX, e.clientY - startY) >= 6 || state.mode === 'sunlight') return;
    if (state.mode === '3d') {
      var pinHit = hitTestPin(e.clientX, e.clientY);
      if (pinHit) {
        controller.setInteriorCamera(pinHit);
        return;
      }
    }
    const key = hitAction(e.clientX, e.clientY);
    const actionRoom = ['chairs', 'storage'].includes(key) ? 'bedroom-d' : key in BATH_ACTIONS ? 'ensuite' : key in HOME_ACTIONS ? 'living' : 'kitchen';
    if (state.mode === '3d') {
      const room = key === 'bed' ? 'bedroom-b' : key === 'glass' ? 'living'
        : key ? actionRoom : hitTestRoom(e.clientX, e.clientY);
      if (room !== state.selectedRoom) return controller.selectRoom(room);
    }
    if (key && state.mode !== '3d' && key !== 'bed' && key !== 'glass' &&
      state.selectedRoom !== actionRoom && !(key === 'bathDoor' && state.selectedRoom === 'master')) return;
    if (key === 'bed' || key === 'glass') options.onObjectToggle?.(key);
    else if (key) toggleKitchen(key);
  }

  function onWheel(e) {
    e.preventDefault();
    var factor = e.deltaY > 0 ? 1.08 : 0.92;
    controller.zoomBy(factor);
  }

  function onTouchStart(e) {
    if (e.touches.length === 2) {
      dragging = false;
      pinchDist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY,
      );
    }
  }

  function onTouchMove(e) {
    if (e.touches.length === 2 && pinchDist > 0) {
      e.preventDefault();
      var next = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY,
      );
      if (next > 0) {
        controller.zoomBy(pinchDist / next);
        pinchDist = next;
      }
    }
  }
  function onTouchEnd() { pinchDist = 0; }

  function setKeyFlag(code, down) {
    if (code === 'KeyW') state.keys.w = down;
    else if (code === 'KeyA') state.keys.a = down;
    else if (code === 'KeyS') state.keys.s = down;
    else if (code === 'KeyD') state.keys.d = down;
    else if (code === 'ArrowUp') state.keys.up = down;
    else if (code === 'ArrowDown') state.keys.down = down;
    else if (code === 'ArrowLeft') state.keys.left = down;
    else if (code === 'ArrowRight') state.keys.right = down;
  }

  function onKeyDown(e) {
    if (state.mode !== 'walk' || !inView || !canvas.clientWidth || e.defaultPrevented) return;
    if (options.keyboardHost && (!options.keyboardHost.contains(e.target) ||
      e.target.closest?.('[data-viewer-panel]'))) return;
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.isContentEditable)) return;
    if (e.key === 'Escape') {
      onWalkExit();
      return;
    }
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].indexOf(e.code) !== -1) {
      e.preventDefault();
      takeOver();
      setKeyFlag(e.code, true);
      invalidate();
    }
  }

  function onKeyUp(e) {
    setKeyFlag(e.code, false);
  }

  function stopWalking() {
    state.keys = {};
    state.walkVelX = state.walkVelZ = state.joyX = state.joyZ = 0;
    warning = '';
    onPointerCancel();
  }

  function onResize() { resizeRenderer(); }

  let inView = true;
  const visibility = typeof IntersectionObserver === 'function' ? new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    if (inView) visibilityChanged();
    else stopWalking();
  }) : null;
  visibility?.observe(canvas);
  document.addEventListener('visibilitychange', visibilityChanged);

  var ro = null;
  if (typeof ResizeObserver === 'function') {
    ro = new ResizeObserver(function () { if (!destroyed) resizeRenderer(); });
    ro.observe(canvas);
  }

  canvas.style.cursor = 'grab';
  canvas.style.touchAction = 'none';
  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerCancel);
  window.addEventListener('blur', stopWalking);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('touchstart', onTouchStart, { passive: true });
  canvas.addEventListener('touchmove', onTouchMove, { passive: false });
  canvas.addEventListener('touchend', onTouchEnd);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('resize', onResize);

  // =========================================================================
  // Public Controller API
  // =========================================================================
  var controller = {
    light, toggleKitchen, stowKitchen, setTrial, controlTour,
    setGym(goal) {
      warning = '';
      moveKitchen('gym', goal);
      publishControls();
      invalidate();
    },
    setMode: function (mode, opts) {
      stopTour();
      warning = '';
      stopWalking();
      refreshLighting();
      var o = opts || {};
      if (mode === 'interior') {
        var camId = o.cameraId || state.activeCamera || (cameras[0] ? cameras[0].id : null);
        if (camId) controller.setInteriorCamera(camId, o.instant);
        return;
      }
      if (mode === 'walk') {
        state.mode = 'walk';
        state.sunlightEnabled = false;
        state.activeCamera = null;
        state.targetFpFov = 73;
        state.fpFov = 73;
        var wpId = o.waypointId || 'living';
        controller.teleportWalk(wpId);
        onSelectCamera(null);
        return;
      }
      state.mode = mode;
      state.sunlightEnabled = mode === 'sunlight';
      const site = state.sunlightEnabled && state.showSurroundings;
      const view = site ? views.find(v => v.id === 'sunlight-context') : views[0];
      startOrbit(view || views[0], null, o.instant);
    },

    setView: function (viewId, instant) {
      stopWalking();
      refreshLighting();
      const view = views.find(v => v.id === viewId) || views[0];
      state.sunlightEnabled = view.id === 'sunlight-context';
      state.mode = state.sunlightEnabled ? 'sunlight' : '3d';
      startOrbit(view, null, instant);
    },

    setInteriorCamera: function (camId, instant) {
      stopTour();
      stopWalking();
      refreshLighting();
      warning = '';
      var camDef = cameras.find(function (c) { return c.id === camId; }) || cameras[0];
      if (!camDef) return;
      state.mode = 'interior';
      state.sunlightEnabled = false;
      state.activeCamera = camDef.id;
      state.activeView = null;
      state.hoveredPin = null;
      state.fpPos.set(camDef.cameraPos[0], camDef.cameraPos[1], camDef.cameraPos[2]);
      var ldx = camDef.targetPos[0] - camDef.cameraPos[0];
      var ldy = camDef.targetPos[1] - camDef.cameraPos[1];
      var ldz = camDef.targetPos[2] - camDef.cameraPos[2];
      state.fpYaw = Math.atan2(ldx, ldz);
      state.fpPitch = Math.atan2(ldy, Math.hypot(ldx, ldz) || 1);
      state.targetFpFov = camDef.fov || 56;
      if (instant) state.fpFov = state.targetFpFov;
      if (camDef.roomId) {
        state.selectedRoom = camDef.roomId;
        onSelectRoom(camDef.roomId);
      }
      onViewChange(null);
      onSelectCamera(camDef.id);
    },

    exitInteriorCamera: function (instant) {
      invalidate();
      controller.setMode('3d', { instant: instant });
    },

    setShowPins: function (show) {
      invalidate();
      state.showPins = !!show;
    },

    setShowLabels: function (show) {
      invalidate();
      state.showLabels = !!show;
    },

    setShowFurniture: function (show) {
      refreshLighting();
      state.showFurniture = !!show;
      furnitureGroup.visible = state.showFurniture;

      if (state.showFurniture && state.mode === 'walk' && obstacle(state.fpPos.x, state.fpPos.z, 0.22)) {
        controller.teleportWalk('bar');
      }
    },

    setTimeOfDay: function (hour) {
      refreshLighting();
      if (typeof hour === 'number' && Number.isFinite(hour)) {
        state.timeHour = Math.max(6, Math.min(21, hour));
      }
    },

    setWalkInput: function (vx, vz) {
      invalidate();
      if (vx || vz) takeOver();
      state.joyX = Math.max(-1, Math.min(1, vx || 0));
      state.joyZ = Math.max(-1, Math.min(1, vz || 0));
    },

    teleportWalk: function (waypointId) {
      stopWalking();
      invalidate();
      warning = '';
      var wp = KITCHEN_STOPS.find(stop => stop.id === waypointId) || WALK_WAYPOINTS.find(function (w) { return w.id === waypointId; }) || WALK_WAYPOINTS[0];
      if (layout.west && ['prep', 'cold'].includes(wp.id)) wp = { ...wp, x: sideX(wp.x, true) };
      if (obstacle(wp.x, wp.z, 0.22)) {
        wp = KITCHEN_STOPS[0];
        warning = '落脚点受阻 · 请先收起厨具';
      }
      state.fpPos.set(wp.x, 1.52, wp.z);
      state.selectedRoom = roomAt(wp.x, wp.z);
      onSelectRoom(state.selectedRoom);
      state.fpYaw = layout.west && ['prep', 'cold'].includes(wp.id) ? -wp.yaw : wp.yaw;
      state.fpPitch = wp.pitch;
      state.walkVelX = 0;
      state.walkVelZ = 0;
    },

    setCleanExportMode: function (clean) {
      refreshLighting();
      state.cleanExport = !!clean;
    },

    setGlassDoor: function (closed, instant) {
      refreshLighting();
      state.glassDoor = !!closed;
      if (instant) {
        state.doorProgress = state.glassDoor ? 1 : 0;
        updateGlassDoorAnimation();
      }
    },

    setSofaBedOpen: function (open) {
      refreshLighting();
      state.sofaBedOpen = !!open;
      applySofaBedState();
    },

    setSunlight: function (patch) {
      refreshLighting();
      if (!patch) return;
      if (patch.enabled !== undefined) {
        state.sunlightEnabled = !!patch.enabled;
        if (state.sunlightEnabled && state.mode === '3d') {
          state.mode = 'sunlight';
        }
      }
      if (patch.termId !== undefined) state.sunTermId = patch.termId;
      if (typeof patch.hour === 'number') state.timeHour = Math.max(6, Math.min(21, patch.hour));
      if (patch.showSurroundings !== undefined && state.showSurroundings !== !!patch.showSurroundings) {
        state.showSurroundings = !!patch.showSurroundings;
        if (state.mode === 'sunlight') controller.setMode('sunlight');
      }
    },

    zoomBy: function (factor) {
      takeOver();
      invalidate();
      if (state.mode === 'interior' || state.mode === 'walk') {
        state.targetFpFov = Math.max(48, Math.min(82, state.targetFpFov * factor));
        return;
      }
      const max = state.mode === 'sunlight' ? 12 : 3.5;
      state.targetMagnification = THREE.MathUtils.clamp(state.targetMagnification / factor, 0.6, max);
      emitZoomPercent();
    },

    getZoomPercent: function () {
      return Math.round(state.targetMagnification * 100);
    },

    reset: function () {
      if (state.mode !== 'sunlight') {
        overrides = {};
        if (state.mode === 'walk') controller.teleportWalk('bar');
        stowKitchen();
        refreshLighting();
      }
      if (state.mode === 'sunlight') {
        controller.setMode('sunlight');
      } else if (state.mode === 'walk') {
        controller.teleportWalk('dining');
      } else if (state.mode === 'interior') {
        controller.setInteriorCamera(state.activeCamera || (cameras[0] ? cameras[0].id : 'cam-01'));
      } else {
        controller.setMode('3d');
      }
    },

    selectRoom: function (roomId) {
      const room = rooms.find(r => r.id === roomId) || null;
      if (state.mode === '3d') startOrbit(roomView(room, views), room);
    },

    resize: function () {
      resizeRenderer();
    },

    destroy: function () {
      stopTour();
      destroyed = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (ro) ro.disconnect();
      visibility?.disconnect();
      document.removeEventListener('visibilitychange', visibilityChanged);
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
      window.removeEventListener('blur', stopWalking);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('touchstart', onTouchStart);
      canvas.removeEventListener('touchmove', onTouchMove);
      canvas.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);
      if (overlayCanvas && overlayCanvas.parentElement) {
        overlayCanvas.parentElement.removeChild(overlayCanvas);
      }
      kitchen.dispose();
      gym.reflection.getRenderTarget().dispose();
      vanityMirror.getRenderTarget().dispose();
      const materials = new Set(emissiveMaterials);
      const geometries = new Set();
      scene.traverse(node => {
        if (node.isInstancedMesh) node.dispose();
        if (node.geometry) geometries.add(node.geometry);
        if (node.material) materials.add(node.material);
      });
      geometries.forEach(g => g.dispose());
      materials.forEach(m => {
        if (m.map?.isCanvasTexture && m.isMeshBasicMaterial) m.map.dispose();
        m.dispose();
      });
      sunLight.shadow.dispose();
      pbrLib.dispose();
      renderer.dispose();
    },
  };

  resizeRenderer();

  if (typeof options.onSceneReady === 'function') {
    options.onSceneReady({
      scene: scene,
      renderer: renderer,
      camera: camera,
      mats: mats,
      groups: {
        baseSlabGroup: baseSlabGroup,
        floorGroup: floorGroup,
        wallsGroup: wallsGroup,
        ceilingGroup: ceilingGroup,
        furnitureGroup: furnitureGroup,
        glassDoorGroup: glassDoorGroup,
        sunlightContextGroup: sunlightContextGroup,
      },
      lights: {
        ambientLight: ambientLight,
        hemiLight: hemiLight,
        sunLight: sunLight,
        fillLight: fillLight,
        bounceLight: bounceLight,
      },
      gym: gym,
      vanityMirror: vanityMirror,
      stopLoop: function () {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      },
    });
  }

  return controller;
}
