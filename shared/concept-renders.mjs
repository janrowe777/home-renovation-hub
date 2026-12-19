/**
 * 六张经审图脱敏且与 3D 室内人眼机位（cam-01 ~ cam-06）1:1 同源对应的意式极简空间意向效果图
 * （静态资源位于 public/renders/），按 3×2 均衡画廊呈现：
 *   01) 63㎡ 南向大横厅 · 沙发背电竞桌与看电视跑步机
 *   02) 餐厨方案 A · 西墙 2.1m 咖啡水吧 + 居中餐岛一体 + 三联动中厨
 *   03) 北向卧室 B · 主方案 B2 静音 L 型双升降桌书房 + 1.5m 折叠沙发床客卧
 *   04) 西北卧室 A · 无梁平顶力量健身房
 *   05) 主卧方案 B · 北侧更衣梳妆闭环 + 柔性隔断 + 睡眠区零衣柜
 *   06) 封后南阳台东端 · 意式极简深胡桃木黑框玻璃猫房
 */
export const CONCEPT_RENDERS_FOOTNOTE =
  '基于 3D 实测透视机位（📷 机位 01–06）1:1 同源渲染的全屋统一材质意向参考图（AI 生成，非最终施工图）；具体柜体尺寸、预埋玻璃槽、水电点位与排水立管位置以现场激光复尺及设计师深化图为准。';

export const CONCEPT_RENDERS = [
  {
    id: 'render-wide-hall',
    cameraId: 'cam-01',
    cameraCode: '01',
    file: '01-wide-hall-behind-sofa.webp',
    url: '/renders/01-wide-hall-behind-sofa.webp',
    featured: false,
    tag: '63.0㎡ 南向大横厅',
    title: '63㎡ 南向大横厅 · 沙发背电竞桌与看电视跑步机',
    caption:
      '东墙暖白/深胡桃木背景墙配嵌入式哑光黑框大电视与悬浮低地台；大沙发朝东，紧贴沙发靠背平行摆 2.4m 深胡桃木双屏电竞桌与两把黑色人体工学椅；最左西墙做 3.68m 暖白+深胡桃木暖光通顶收纳柜；哑光黑跑步机摆在南阳台偏西开阔窗前正面朝东直对大电视（视距约 3.4m–3.8m 爬坡不扭脖子），墙顶一色 3500K 回字形灯带。',
  },
  {
    id: 'render-dining-kitchen',
    cameraId: 'cam-02',
    cameraCode: '02',
    file: '02-dining-coffee-bar-kitchen.webp',
    url: '/renders/02-dining-coffee-bar-kitchen.webp',
    featured: false,
    tag: '餐厨方案 A · 179/159cm 人体工学',
    title: '餐厨方案 A · 西墙 2.1m 咖啡水吧 + 居中餐岛一体 + 三联动中厨',
    caption:
      '前景餐厅正中落位 0.85m 紧凑岛台（高 86–88cm，嵌轨道插座与蒸烤箱收纳）顺接 1.45m 深胡桃木餐桌（高 75cm，总长约 2.30m，四周洄游过道 0.95–1.10m+）；左侧西墙 2.11m 实墙做 85–86cm 深胡桃木+暖白咖啡水吧餐边柜（中空 55–60cm 配独立 4㎡ 专线轨道插座、3500K 灯带与暗埋 PE 净水直饮管）；正前方极窄黑框三联动玻璃移门透见 6.8㎡ 中厨高低台面（洗切高区 93–95cm 嵌 13–16 套洗碗机、炒菜低区 84–85cm、吊柜底 162–165cm 配 7 字型烟机）。',
  },
  {
    id: 'render-study-bedroom',
    cameraId: 'cam-03',
    cameraCode: '03',
    file: '03-study-guest-bedroom.webp',
    url: '/renders/03-study-guest-bedroom.webp',
    featured: false,
    tag: '东北双面采光 · 10.7㎡（主方案 B2）',
    title: '北向卧室 B · B2 静音 L 型双升降桌书房 + 1.5m 折叠沙发床客卧',
    caption:
      '主方案 B2（100% 灵活可逆）：西北角落位 L 型双电动升降桌——北窗主桌 1.65–1.75m×0.70–0.75m 正对大北窗配柔光白纱帘防反光、西墙副桌 1.40–1.45m×0.65m 距西南门留 25–30cm 缓冲并配双层展示隔板，东北角窗边立 0.65m×0.35m 窄高书架展示柜；南墙西段保留 1.10–1.25m×0.58m 极简无拉手暖白通顶换季衣柜；东南角/东窗南段摆 1.5m 折叠沙发床（浅暖米白布艺+深胡桃木框，收起深约 0.90m 释放 1.7m+ 中央活动区，留宿 30 秒展平变 1.5m×2.0m 客床）。',
  },
  {
    id: 'render-power-gym',
    cameraId: 'cam-04',
    cameraCode: '04',
    file: '04-power-gym-room.webp',
    url: '/renders/04-power-gym-room.webp',
    featured: false,
    tag: '西北无梁平顶 · 10.4㎡',
    title: '西北卧室 A · 无梁平顶力量健身房',
    caption:
      '无梁平顶 + 全屋深灰橡胶减振地垫，紧凑型龙门架/深蹲架、卧推凳、哑铃架配胡桃木洞洞板、灯带整墙镜与北向明窗通风（有氧跑步机放南阳台正对大电视）。',
  },
  {
    id: 'render-master-suite',
    cameraId: 'cam-05',
    cameraCode: '05',
    file: '05-master-suite-dressing-vanity.webp',
    url: '/renders/05-master-suite-dressing-vanity.webp',
    featured: false,
    tag: '主卧套房 · 19.2㎡（方案 B）',
    title: '主卧方案 B · 北侧更衣梳妆闭环 + 柔性隔断 + 睡眠区零衣柜',
    caption:
      '南侧纯睡眠区彻底零衣柜（床尾至东墙留白约 1.60m、100% 可逆），东西向摆 1.8m×2.0m 无厚床头高脚架空床（扫地机无死角通行、不配床尾凳），西墙做 5–7cm 真隔音构造外饰深胡桃木半墙与 3500K 隐藏灯带，南向保留长窗+东侧窗洞内短转角飘窗（台前沿平直、东投影实墙连续直抵窗边、保留实拍横档护栏）；交界处预埋顶轨设厚遮光帘+极窄黑框长虹/茶玻移门轻量柔性隔断；北侧 1.90–1.95m 区域做 L 型单排更衣与面朝东悬空梳妆台（上方配到顶吊柜挖潜），全封闭暖白每日衣柜通顶至天花板并内嵌次净衣挂区与抽拉脏衣篮、配侧装全身镜及无遮挡内开主卫门，换季大件由玄关/次卧 B/卧室 D 西墙大柜全屋分流，实现早起零打扰闭环（主卧不让猫进）。',
  },
  {
    id: 'render-balcony-catroom',
    cameraId: 'cam-06',
    cameraCode: '06',
    file: '06-balcony-glass-cat-room.webp',
    url: '/renders/06-balcony-glass-cat-room.webp',
    featured: false,
    tag: '南阳台东端 · 1.20m × 1.65m',
    title: '封后南阳台东端 · 意式极简深胡桃木黑框玻璃猫房',
    caption:
      '紧贴电视墙南端实体墙角打造，深胡桃木背板侧板与极窄黑框高透玻璃隔断（预埋吊顶/地砖玻璃槽、带圆孔透气、底部猫洞与全高平开门）浑然一体；内置自动猫砂盆、饮水机与上墙实木猫跳台/吊床，顶面预留独立静音换气扇与暖光灯带，墙面预留 ≥3 个五孔插座 + 独立换气开关，配高透隔热封窗与白纱遮阳且不挡跑步机看电视视线。',
  },
];
