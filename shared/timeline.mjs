// @ts-check
/**
 * 装修时间计划表：共享默认数据与纯日期/梅雨季/进度计算引擎。
 * 同时被前端 React、Node 服务端（seed/migration/markdown）与 GitHub Pages 静态构建脚本复用。
 * 注意：computeTimelineSchedule 会原样内联到加密只读站 index.html，函数体内严禁包含任何具体房屋/私密信息。
 */

export const DEFAULT_KEY_HANDOVER_DATE = '2026-12-20';
export const DEFAULT_CONSTRUCTION_START_DATE = '2027-02-22';

export const PLUM_RAIN_START_MD = '06-08';
export const PLUM_RAIN_END_MD = '07-08';

export const TIMELINE_STATUS_LABELS = {
  todo: '未开始',
  doing: '进行中',
  done: '已完成',
  verify: '待核实',
};

/**
 * 纯函数：根据基准日期与阶段定义，计算 8 阶段动态起止日期、预计入住日期、
 * 每年 06-08 至 07-08 江南梅雨高湿重叠预警以及清单完成进度。
 * 该函数自包含（不依赖外部闭包），可直接通过 toString() 内联到加密只读页。
 *
 * @param {import('./types').TimelinePlan} plan
 */
export function computeTimelineSchedule(plan) {
  function parseIso(str) {
    if (typeof str !== 'string') return null;
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str.trim());
    if (!m) return null;
    var y = Number(m[1]);
    var mo = Number(m[2]);
    var d = Number(m[3]);
    var dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
    return dt;
  }

  function toIso(dt) {
    var y = dt.getUTCFullYear();
    var m = String(dt.getUTCMonth() + 1).padStart(2, '0');
    var d = String(dt.getUTCDate()).padStart(2, '0');
    return y + '-' + m + '-' + d;
  }

  function addDays(dt, days) {
    return new Date(dt.getTime() + days * 86400000);
  }

  function diffDays(a, b) {
    return Math.round((b.getTime() - a.getTime()) / 86400000);
  }

  function fmtRange(startIso, endIso) {
    var s = startIso.replace(/-/g, '.');
    var e = endIso.replace(/-/g, '.');
    if (startIso.slice(0, 4) === endIso.slice(0, 4)) {
      return s + ' – ' + e.slice(5);
    }
    return s + ' – ' + e;
  }

  function fmtMonthTen(iso) {
    var dt = parseIso(iso);
    if (!dt) return '待定';
    var y = dt.getUTCFullYear();
    var m = dt.getUTCMonth() + 1;
    var d = dt.getUTCDate();
    var ten = d <= 10 ? '上旬' : d <= 20 ? '中下旬' : '下旬';
    return y + ' 年 ' + m + ' 月' + ten;
  }

  function checkPlumRainOverlap(startDt, endDt) {
    var sy = startDt.getUTCFullYear();
    var ey = endDt.getUTCFullYear();
    for (var y = sy; y <= ey; y++) {
      var rStart = new Date(Date.UTC(y, 5, 8)); // 06-08
      var rEnd = new Date(Date.UTC(y, 6, 8));   // 07-08
      if (startDt.getTime() <= rEnd.getTime() && endDt.getTime() >= rStart.getTime()) {
        var oStart = startDt.getTime() > rStart.getTime() ? startDt : rStart;
        var oEnd = endDt.getTime() < rEnd.getTime() ? endDt : rEnd;
        var overlapDays = diffDays(oStart, oEnd) + 1;
        return {
          overlaps: true,
          overlapDays: overlapDays,
          windowLabel: y + '.06.08 – 07.08',
        };
      }
    }
    return { overlaps: false, overlapDays: 0, windowLabel: null };
  }

  var keyDt = parseIso(plan && plan.keyHandoverDate) || new Date(Date.UTC(2026, 11, 20));
  var startDt = parseIso(plan && plan.constructionStartDate) || new Date(Date.UTC(2027, 1, 22));
  var hStartDt = parseIso(plan && plan.holidayBreak && plan.holidayBreak.startDate) || new Date(Date.UTC(2027, 1, 6));
  var hEndDt = parseIso(plan && plan.holidayBreak && plan.holidayBreak.endDate) || new Date(Date.UTC(2027, 1, 21));
  var preHolidayEndDt = addDays(hStartDt, -1);

  var phasesInput = Array.isArray(plan && plan.phases) ? plan.phases : [];
  var sorted = phasesInput.slice().sort(function (a, b) {
    return (Number(a.order) || 0) - (Number(b.order) || 0);
  });

  var prevPreEnd = null;
  var postCursor = startDt;
  var computedPhases = [];
  var totalItems = 0;
  var doneItems = 0;

  for (var i = 0; i < sorted.length; i++) {
    var p = sorted[i];
    var durDays = Math.max(1, Number(p.durationDays) || 14);
    var pStart;
    var pEnd;

    if (p.anchor === 'pre-key') {
      pStart = addDays(keyDt, -14);
      pEnd = addDays(keyDt, 5);
      prevPreEnd = pEnd;
    } else if (p.anchor === 'pre-holiday') {
      pStart = prevPreEnd ? addDays(prevPreEnd, 1) : addDays(keyDt, 6);
      if (pStart.getTime() <= preHolidayEndDt.getTime() && diffDays(pStart, preHolidayEndDt) >= 13) {
        pEnd = preHolidayEndDt;
      } else {
        pEnd = addDays(pStart, durDays - 1);
      }
      prevPreEnd = pEnd;
    } else {
      pStart = postCursor;
      pEnd = addDays(pStart, durDays - 1);
      postCursor = addDays(pEnd, 1);
    }

    var pStartIso = toIso(pStart);
    var pEndIso = toIso(pEnd);
    var rain = p.rainSensitive ? checkPlumRainOverlap(pStart, pEnd) : { overlaps: false, overlapDays: 0, windowLabel: null };
    var checklist = Array.isArray(p.checklist) ? p.checklist : [];
    var pDone = 0;
    for (var j = 0; j < checklist.length; j++) {
      if (checklist[j] && checklist[j].done) pDone++;
    }
    totalItems += checklist.length;
    doneItems += pDone;

    computedPhases.push({
      id: p.id,
      order: p.order,
      title: p.title,
      anchor: p.anchor,
      durationDays: durDays,
      durationLabel: p.durationLabel || '',
      goal: p.goal || '',
      focus: p.focus || '',
      deliverable: p.deliverable || '',
      status: p.status || 'todo',
      rainSensitive: !!p.rainSensitive,
      checklist: checklist,
      note: p.note || '',
      startDate: pStartIso,
      endDate: pEndIso,
      dateRangeLabel: fmtRange(pStartIso, pEndIso),
      overlapsPlumRain: rain.overlaps,
      plumRainDays: rain.overlapDays,
      plumRainWindow: rain.windowLabel,
      checklistTotal: checklist.length,
      checklistDone: pDone,
    });
  }

  var lastPhase = computedPhases.length ? computedPhases[computedPhases.length - 1] : null;
  var estimatedMoveInDate = lastPhase ? lastPhase.endDate : toIso(addDays(startDt, 235));
  var estimatedMoveInLabel = fmtMonthTen(estimatedMoveInDate);

  var currentPhase =
    computedPhases.find(function (x) {
      return x.status === 'doing';
    }) ||
    computedPhases.find(function (x) {
      return x.status === 'verify';
    }) ||
    computedPhases.find(function (x) {
      return x.status === 'todo';
    }) ||
    lastPhase;

  var completedPhases = computedPhases.filter(function (x) {
    return x.status === 'done';
  }).length;

  var progressPercent = totalItems > 0 ? Math.round((doneItems / totalItems) * 100) : 0;

  return {
    keyHandoverDate: toIso(keyDt),
    keyHandoverLabel: toIso(keyDt).replace(/-/g, '.'),
    constructionStartDate: toIso(startDt),
    constructionStartLabel: toIso(startDt).replace(/-/g, '.'),
    holidayBreakRangeLabel: fmtRange(toIso(hStartDt), toIso(hEndDt)),
    estimatedMoveInDate: estimatedMoveInDate,
    estimatedMoveInLabel: estimatedMoveInLabel,
    currentPhaseId: currentPhase ? currentPhase.id : null,
    currentPhaseTitle: currentPhase
      ? '阶段 ' + currentPhase.order + ' · ' + currentPhase.title
      : '尚未排期',
    currentPhaseStatus: currentPhase ? currentPhase.status : 'todo',
    completedPhases: completedPhases,
    totalPhases: computedPhases.length,
    doneItems: doneItems,
    totalItems: totalItems,
    progressPercent: progressPercent,
    rainAlertPhaseIds: computedPhases
      .filter(function (x) {
        return x.overlapsPlumRain;
      })
      .map(function (x) {
        return x.id;
      }),
    phases: computedPhases,
  };
}

/**
 * 默认 8 阶段全周期时间计划表（贴合四房大横厅实际配置，完全脱敏）。
 * @returns {import('./types').TimelinePlan}
 */
export function createDefaultTimeline() {
  return {
    keyHandoverDate: DEFAULT_KEY_HANDOVER_DATE,
    keyHandoverNote: '预计 2026 年 12 月中下旬，拿到钥匙后可改实际日期',
    constructionStartDate: DEFAULT_CONSTRUCTION_START_DATE,
    constructionStartNote: '计划最快 2027 年春节/元宵后开工，修改后自动顺推第 3–8 阶段起止日期与预计入住时间',
    holidayBreak: {
      label: '春节停工窗',
      startDate: '2027-02-06',
      endDate: '2027-02-21',
      note: '休息过年、线上看家具样板、备齐物业报建材料',
    },
    leadAlerts: [
      {
        id: 'alert-pre-holiday',
        tag: '年前截点',
        title: '年前锁图不砸墙',
        detail: '2 月 5 日前完成复尺、施工图与预算锁档，避免春节停工 3 周白交管理费。',
      },
      {
        id: 'alert-window',
        tag: '前置 25–35 天',
        title: '封窗前置 25–35 天',
        detail: '开工第 1 周立刻复尺下单（6.68m 双开间封窗），避免卡死吊顶与贴砖。',
      },
      {
        id: 'alert-custom',
        tag: '前置 35–45 天',
        title: '全屋定制前置 35–45 天',
        detail: '瓦木刚结束立刻精准复尺下单，生产期正好跨过梅雨季，出梅即装。',
      },
      {
        id: 'alert-rain',
        tag: '06.08 – 07.08',
        title: '江南梅雨（6.8–7.8）宁慢勿抢',
        detail: '批腻子与乳胶漆配工业除湿机干透再刷，地板与定制放 7 月中旬出梅后进场。',
      },
    ],
    phases: [
      {
        id: 'p-1-inspect',
        order: 1,
        title: '验房复尺与选设计师',
        anchor: 'pre-key',
        durationDays: 20,
        durationLabel: '3 周',
        goal: '摸清原房结构与交付瑕疵，完成激光复尺并确定主案设计师',
        focus: '核查北次卧北窗水渍渗漏、顶楼防水隔热、飘窗可拆性与阳台西端立管性质',
        deliverable: '竣工图归档 · 激光复尺图 · 签约主案设计师',
        status: 'doing',
        rainSensitive: false,
        checklist: [
          { id: 'p1-1', text: '归档交房合同与产权资料，确定准确交房日', done: false },
          { id: 'p1-2', text: '向物业调取建筑/结构/给排水/暖通竣工图（核飘窗可否拆、阳台西端是否污水管）', done: false },
          { id: 'p1-3', text: '进场毛坯验房+激光复尺（重点核查北次卧北窗水渍渗漏与顶楼防水隔热）', done: false },
          { id: 'p1-4', text: '携需求书与 3D 方案面谈 3–4 位设计师并签约主案', done: false },
        ],
        note: '',
      },
      {
        id: 'p-2-design',
        order: 2,
        title: '方案定稿与预算锁档',
        anchor: 'pre-holiday',
        durationDays: 42,
        durationLabel: '过年前 6 周',
        goal: '全套施工图与效果图定稿，比价锁死 40 万全包总预算',
        focus: '核对主卧方案 B、63㎡ 横厅与猫房尺寸链，严守可签约额 ≤35 万 + 5 万机动金',
        deliverable: '最终平面与施工图 · 暖通/封窗/施工队定标 · 40 万锁档预算表',
        status: 'todo',
        rainSensitive: false,
        checklist: [
          { id: 'p2-1', text: '按复尺定最终平面图（核对主卧方案 B 尺寸链、63㎡ 横厅+阳台三段+玻璃猫房、二分离公卫与次卧 A1）', done: false },
          { id: 'p2-2', text: '全套施工图（拆改/水电/吊顶/隔音/木作立面）与效果图定稿', done: false },
          { id: 'fit-light-plan', text: '用暖白、深胡桃木和哑黑小样在日光与 3500K 灯下比色。灯控图标出环境光、餐桌重点光和水吧操作光的分控关系。', done: false },
          { id: 'p2-3', text: '拿统一配置单比价 2–3 家暖通（地暖+中央空调+新风）、封窗与施工队', done: false },
          { id: 'p2-4', text: '锁死 40 万全包总表（可签约额 ≤35 万 + 5 万不可动用机动金）', done: false },
        ],
        note: '',
      },
      {
        id: 'p-3-start',
        order: 3,
        title: '报建开工、拆改与封窗下单',
        anchor: 'post-start',
        durationDays: 27,
        durationLabel: '4 周',
        goal: '办妥物业备案开工，完成拆改与声学隔音基层，第一时间下单封窗',
        focus: '开工第 1 周立刻复尺下单 6.68m 封窗，并由定制初尺签字锁定水电点位',
        deliverable: '物业报建与保护到位 · 隔音基层验收 · 封窗排产单 · 水电点位签字图',
        status: 'todo',
        rainSensitive: false,
        checklist: [
          { id: 'p3-1', text: '办理物业装修备案、电梯保护与装修意外险', done: false },
          { id: 'p3-2', text: '拆改砌筑与主卧西墙/客厅电视墙背面 5–7cm 声学隔音基层施工', done: false },
          { id: 'p3-3', text: '【长周期前置】南阳台 6.68m 封窗进场精准复尺并下单排产（25–35 天）', done: false },
          { id: 'p3-4', text: '橱柜与全屋定制首次上门初尺并签字确认全屋水电点位图', done: false },
        ],
        note: '',
      },
      {
        id: 'p-4-concealed',
        order: 4,
        title: '隐蔽工程与封窗安装',
        anchor: 'post-start',
        durationDays: 36,
        durationLabel: '5 周',
        goal: '水电、暖通、封窗、地暖找平与防水闭水全项达标封口',
        focus: '核实猫房 ≥3 插座与独立排风、主卧四路灯控；封窗淋水与 48 小时闭水须签字留底',
        deliverable: '水电/暖通打压记录 · 封窗淋水验收 · 地暖找平 · 48 小时闭水签字',
        status: 'todo',
        rainSensitive: false,
        checklist: [
          { id: 'fit-switches', text: '开槽前按回家换鞋、洗手、冲咖啡、观影和清扫逐段复核开关插座。点位图逐项标明设备、常电或开关控制、完成面高度及柜门遮挡，现场贴标试用。', done: false },
          { id: 'p4-1', text: '强弱电开槽布管与全屋网线（电竞桌/书房/猫房 ≥3 插座独立排风/主卧四路灯控与智能床插座）并验收试压', done: false },
          { id: 'p4-2', text: '中央空调内机与新风主机管道吊装打压', done: false },
          { id: 'p4-3', text: '南阳台 6.68m 封窗安装并做淋水试漏', done: false },
          { id: 'p4-4', text: '地暖盘管铺设与豆石混凝土回填找平', done: false },
          { id: 'p4-5', text: '厨卫防水涂刷与 48 小时闭水试验签字，同步选定瓷砖排送', done: false },
        ],
        note: '',
      },
      {
        id: 'p-5-tile-wood',
        order: 5,
        title: '瓦木施工与定制下单',
        anchor: 'post-start',
        durationDays: 41,
        durationLabel: '6 周 · 抢在入梅前',
        goal: '赶在入梅前完成贴砖与木作吊顶，完工即刻下单全屋定制',
        focus: '预埋玻璃猫房槽与主卧柔性隔断顶轨；瓦木刚结束马上锁定 35–45 天定制排产',
        deliverable: '瓷砖美缝与吊顶验收 · 全屋定制/木门/玻璃猫房门精准复尺下单',
        status: 'todo',
        rainSensitive: true,
        checklist: [
          { id: 'p5-1', text: '瓦工贴砖与美缝（含阳台玻璃猫房地砖无缝收口与预埋玻璃槽）', done: false },
          { id: 'p5-2', text: '木工吊顶（空调/新风风口、3500K 灯带槽、主卧柔性隔断顶埋轨、L 型电动双轨窗帘盒、电视墙与主卧护墙板基层）', done: false },
          { id: 'fit-mirror', text: '公卫下单前按贴砖完成面复尺。立面叠画镜柜固定点、暗管、补光出线和龙头，模拟镜门全开、抽屉全拉及排水检修，确认过道净宽。', done: false },
          { id: 'p5-3', text: '【长周期前置】瓦木完工立刻安排全屋定制（玄关除味鞋柜/主卧更衣区/电竞桌/家政柜）、木门与极窄黑框玻璃猫房门精准复尺下单（35–45 天）', done: false },
        ],
        note: '',
      },
      {
        id: 'p-6-paint',
        order: 6,
        title: '油工控湿与主材采购',
        anchor: 'post-start',
        durationDays: 37,
        durationLabel: '5 周 · 跨江南梅雨季',
        goal: '高湿季节慢工控湿完成腻子乳胶漆，并行备齐灯具、洁具与大件主材',
        focus: '配工业除湿机干透再刷下遍，强光斜照验墙面；实地试躺床垫定主卧电动床方案',
        deliverable: '墙顶暖白乳胶漆验收 · 灯具/开关/洁具/家电/器械采购清单落位',
        status: 'todo',
        rainSensitive: true,
        checklist: [
          { id: 'p6-1', text: '配工业除湿机批腻子打磨并刷墙顶一色暖白乳胶漆（干透再刷下遍，强光斜照验收）', done: false },
          { id: 'p6-2', text: '采购到位灯具（3500K 防眩射灯/灯带、主卧 CRI≥95 梳妆镜灯）与开关面板', done: false },
          { id: 'p6-3', text: '采购双台盆洁具、厨电、洗烘套装、扫地机、跑步机与力量器械', done: false },
          { id: 'p6-4', text: '实地试躺床垫并最终决定主卧是否选配智能电动床', done: false },
        ],
        note: '',
      },
      {
        id: 'p-7-install',
        order: 7,
        title: '出梅集中安装季',
        anchor: 'post-start',
        durationDays: 39,
        durationLabel: '5–6 周',
        goal: '出梅后按标准安装顺序密集落地木作、定制、卫浴、灯具与窗帘',
        focus: '主卧若选木地板先铺地板再装衣柜与室内门；全部安装完毕再统一补漆开荒',
        deliverable: '全屋安装与通电调试完成 · 补漆收口 · 深度开荒保洁',
        status: 'todo',
        rainSensitive: true,
        checklist: [
          { id: 'p7-1', text: '厨卫吊顶、灯具、开关面板、空调/新风风口安装与通电调试', done: false },
          { id: 'fit-night', text: '夜间逐组试灯。坐在沙发和餐椅上检查屏幕反光与裸露光源，站在水吧检查手影，记录需调整的灯位或角度。', done: false },
          { id: 'p7-2', text: '若主卧选木地板则先铺地板再装衣柜与室内门', done: false },
          { id: 'p7-3', text: '全屋定制柜、极窄黑框玻璃猫房门、室内静音门与踢脚线安装', done: false },
          { id: 'p7-4', text: '主卫双台盆、公卫外置干区台盆、洁具与窗帘（白纱+主卧柔性隔断遮光帘/移门）安装', done: false },
          { id: 'p7-5', text: '统一补漆收口与深度开荒保洁', done: false },
        ],
        note: '',
      },
      {
        id: 'p-8-movein',
        order: 8,
        title: '软装通风与环保入住',
        anchor: 'post-start',
        durationDays: 56,
        durationLabel: '6–8 周',
        goal: '软装家电与健身器械进场，密集闷放通风并经 CMA 达标入住',
        focus: '现场实测高脚极简床底扫地机穿行高度，夏末高温配合新风与风扇通风 4–6 周',
        deliverable: '软装器械就位 · 第三方 CMA 复测达标 · 拎包入住',
        status: 'todo',
        rainSensitive: false,
        checklist: [
          { id: 'p8-1', text: '沙发、高脚极简床（现场实测扫地机穿行床底）、85 寸电视、跑步机、力量架与猫房配件进场', done: false },
          { id: 'p8-2', text: '利用夏末余温 + 新风与风扇密集闷放通风 4–6 周', done: false },
          { id: 'p8-3', text: '委托第三方 CMA 复测甲醛与 TVOC 指标', done: false },
          { id: 'p8-4', text: '检测达标后人宠安心拎包入住', done: false },
        ],
        note: '',
      },
    ],
  };
}
