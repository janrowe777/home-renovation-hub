import type { HubState, Room } from '../shared/types';
import { createDefaultTimeline } from '../shared/timeline.mjs';
import { withFitOutChecks } from '../shared/fit-out.mjs';
import { LATEST_LIVING_HABITS, LATEST_ROOMS, LATEST_STYLE_BRIEF } from './seed';

function roomText(r: Room): string {
  const planParts = (r.plans ?? []).flatMap((p) => [p.id, p.label, p.tag ?? '', p.summary ?? '', ...(p.points ?? [])]);
  return [r.id, r.name, r.area ?? '', r.where, r.summary, ...planParts, ...(r.points ?? []), ...(r.avoid ?? []), r.pendingNote ?? ''].join(' ');
}

function findTemplate(id: string): Room {
  return structuredClone(LATEST_ROOMS.find((r) => r.id === id)!);
}

/** 用最新模板更新指定空间口径，同时保留原房间 id 与已校准的户型图红框坐标 mapBoxes */
function applyRoomTemplate(room: Room, templateId: string): Room {
  const tpl = findTemplate(templateId);
  return {
    ...tpl,
    id: room.id,
    mapBoxes: room.mapBoxes && room.mapBoxes.length > 0 ? room.mapBoxes : tpl.mapBoxes,
  };
}

/**
 * 线上已有 hub-state.json 升级加载时的安全幂等同步：
 * 1. 仅对四房格局（房间数 >= 4 且含客厅与主卧）的老口径数据执行升级，绝不误改精简测试夹具或单房旧文件；
 * 2. 完整保留用户已上传 files、todos、records、siteNotes、shares、drive、house、people、privateMemo、
 *    schedule、已填预算分项金额、已填 catFriendly 及已校准的 mapBoxes；
 * 3. 100% 幂等：重复加载不会再次改写，也不会覆盖已具备最新拍板口径的用户微调。
 */
export function applyLatestLayoutDecisions(input: HubState): { state: HubState; changed: boolean } {
  const rooms = input.rooms ?? [];
  if (rooms.length < 4) return { state: input, changed: false };

  const hasLiving = rooms.some((r) => /客厅|横厅|客餐厅/.test(r.name + r.where));
  const hasMaster = rooms.some((r) => /主卧/.test(r.name));
  const looksLikeFourBed =
    rooms.some((r) => /卧室\s*[ABD]|书房|健身|电竞|阳台|次卧/.test(r.name + r.where + r.summary)) ||
    /40\s*万/.test(input.budget?.target ?? '');

  if (!hasLiving || !hasMaster || !looksLikeFourBed) {
    return { state: input, changed: false };
  }

  let changed = false;
  const draft = structuredClone(input);

  // ---------- 1. 主卧套房：方案 B（北段 L 型更衣+东墙悬空梳妆及吊柜挖潜闭环 + 轻量柔性隔断 + 南侧纯睡眠区彻底零衣柜留白约 1.60m 与西墙 5–7cm 真隔音高脚架空床 + 西墙上方正投投影仪直投东墙 + 全屋换季二级分流 + 保留干净飘窗 + 7.0㎡ 双台盆主卫，不让猫进） ----------
  const masterIdx = draft.rooms.findIndex((r) => /主卧/.test(r.name));
  if (masterIdx >= 0) {
    const t = roomText(draft.rooms[masterIdx]);
    if (
      !t.includes('方案 B') ||
      !t.includes('次净衣') ||
      !t.includes('轻量柔性隔断') ||
      !t.includes('真隔音构造') ||
      !t.includes('高脚架空床') ||
      !t.includes('双台盆') ||
      !t.includes('不让猫进') ||
      !t.includes('彻底零衣柜') ||
      !t.includes('全屋换季二级分流') ||
      (!t.includes('西移 20–30cm') && !t.includes('向西微移 20–30cm')) ||
      t.includes('飘窗延伸') ||
      t.includes('东墙南段') ||
      t.includes('3.25m+') ||
      t.includes('封闭换季/被褥通顶柜')
    ) {
      draft.rooms[masterIdx] = applyRoomTemplate(draft.rooms[masterIdx], 'r-master');
      changed = true;
    } else if (!t.includes('壁挂隔板正投') || !t.includes('50 穿线管') || !t.includes('东侧留白直投实墙')) {
      // 线上已是主卧方案 B 基准时，无损补入已拍板的东墙直投 + 西墙上方正投投影仪要点与避坑，保留用户自定义编辑
      const masterRoom = draft.rooms[masterIdx];
      const masterTpl = findTemplate('r-master');
      if (!masterRoom.summary.includes('投影')) {
        masterRoom.summary = masterRoom.summary.replace(
          '100% 可逆）',
          '100% 可逆），床头西墙上方吊装或极简深胡桃木壁挂隔板正投投影仪直投东侧纯暖白留白实墙（100–120 寸、不装幕布槽）',
        );
        if (!masterRoom.summary.includes('投影')) {
          masterRoom.summary = `${masterRoom.summary} 新增床头西墙上方吊装/极简深胡桃木壁挂隔板正投投影仪直投东侧约 1.60m 纯暖白留白实墙（100–120 寸、不装幕布槽）。`;
        }
      }
      const projPoint = masterTpl.points.find((p) => p.includes('壁挂隔板正投'));
      if (projPoint && !masterRoom.points.some((p) => p.includes('壁挂隔板正投'))) {
        const sleepIdx = masterRoom.points.findIndex((p) => p.includes('南侧纯睡眠区彻底零衣柜'));
        if (sleepIdx >= 0) masterRoom.points.splice(sleepIdx + 1, 0, projPoint);
        else masterRoom.points.push(projPoint);
      }
      const projAvoids = (masterTpl.avoid ?? []).filter((a) => a.includes('50 穿线管') || a.includes('东侧留白直投实墙'));
      masterRoom.avoid = masterRoom.avoid ?? [];
      for (const av of projAvoids) {
        if (!masterRoom.avoid.some((x) => x.includes(av.slice(0, 12)))) {
          masterRoom.avoid.push(av);
        }
      }
      if (masterRoom.pendingNote && !masterRoom.pendingNote.includes('50 穿线管')) {
        masterRoom.pendingNote = `${masterRoom.pendingNote.replace(/。$/, '')}；投影仪西墙吊装/壁挂具体点位与 50 穿线管预埋同步在复尺与水电交底阶段核定。`;
      }
      changed = true;
    }
  }

  // 若旧数据里有独立“主卫”行，同步升级为 7.0㎡ 双台盆配置
  const masterBathIdx = draft.rooms.findIndex((r, idx) => idx !== masterIdx && (r.id === 'r-master-bath' || /^主卫/.test(r.name)));
  if (masterBathIdx >= 0) {
    const mb = draft.rooms[masterBathIdx];
    const t = roomText(mb);
    if (!t.includes('双台盆') || !t.includes('双抽拉龙头')) {
      draft.rooms[masterBathIdx] = {
        ...mb,
        name: '主卫（7.0㎡ 大明卫 · 双台盆）',
        area: '7.0㎡',
        where: mb.where && mb.where.includes('3.75') ? mb.where : '东南套房内 · 3.75m × 1.85m（东向明窗，含排水立管）',
        summary: '充分利用 3.75m 宽大明卫优势，明确配置 1.6m–1.8m 双台盆供两人同时洗漱，同步规划独立马桶区与独立淋浴区。',
        points: [
          '1.6m–1.8m 双台盆长台面 + 双抽拉龙头 + 通长除雾正面补光镜柜，镜柜内藏电动牙刷/剃须刀/吹风机充电位，早晚两人同时洗漱互不打扰。',
          '独立马桶区配感应起夜灯与侧柜收纳；独立淋浴区配大水量恒温花洒与防毛发大流量防臭地漏。',
          '具体洁具与台盆落位结合现场实拍两根排水立管位置激光复尺核定。',
        ],
        avoid: [
          '7.0㎡ 大主卫只做单台盆导致早晚两人洗漱冲突、台面杂乱',
          '镜柜内未预留充电插座导致牙刷/吹风机明线外挂',
          '排水立管未按实测核位或防臭地漏排量不足导致返臭积水',
        ],
        pending: true,
        pendingNote: '1.6m–1.8m 双台盆 + 独立马桶 + 淋浴方案已定型，具体落位以实测排水立管复尺为准。',
      };
      changed = true;
    }
  }

  // 公卫 B：参考 139 户型做干湿二分离（洗手台外置面向过道，中间磨砂/长虹玻璃隔断门，北端独立马桶+淋浴）
  const publicBathIdx = draft.rooms.findIndex(
    (r, idx) => idx !== masterIdx && idx !== masterBathIdx && (r.id === 'r-bath' || /公卫/.test(r.name)),
  );
  if (publicBathIdx >= 0) {
    const t = roomText(draft.rooms[publicBathIdx]);
    if (!t.includes('干湿二分离') || !t.includes('外置独立悬空洗手台')) {
      draft.rooms[publicBathIdx] = applyRoomTemplate(draft.rooms[publicBathIdx], 'r-bath');
      changed = true;
    }
  }

  // 独立入户玄关：正对实体墙隐私缓冲/感应照明/窄框全身镜/90°转弯核查 + 室内透气通顶鞋柜（留空15–18cm/百叶透气/柜内除臭电源/35–45cm台面）
  const entryIdx = draft.rooms.findIndex((r) => r.id === 'r-entry' || /玄关/.test(r.name));
  if (entryIdx >= 0) {
    const t = roomText(draft.rooms[entryIdx]);
    if (
      draft.rooms[entryIdx].where.includes('北侧入户区') ||
      !t.includes('15–18cm') ||
      !t.includes('90°') ||
      !t.includes('公共消防走廊') ||
      !t.includes('35–45cm') ||
      !t.includes('除臭杀菌')
    ) {
      draft.rooms[entryIdx] = applyRoomTemplate(draft.rooms[entryIdx], 'r-entry');
      changed = true;
    }
  }

  // 厨房与餐厅区：179cm 高低台面（93–95 / 84–85cm + 162–165cm 吊柜 + 三联动玻璃移门）+ 方案 A（西墙 2.11m 咖啡水吧 + 居中餐岛一体）
  const diningIdx = draft.rooms.findIndex(
    (r, idx) =>
      idx !== masterIdx &&
      idx !== masterBathIdx &&
      idx !== publicBathIdx &&
      idx !== entryIdx &&
      (r.id === 'r-dining' || /厨房/.test(r.name)),
  );
  if (diningIdx >= 0) {
    const t = roomText(draft.rooms[diningIdx]);
    if (
      !t.includes('方案 A') ||
      !t.includes('93–95cm') ||
      !t.includes('84–85cm') ||
      !t.includes('162–165cm') ||
      !t.includes('三联动玻璃移门') ||
      !t.includes('咖啡水吧') ||
      !t.includes('餐岛一体') ||
      !t.includes('PE 净水直饮管') ||
      !t.includes('4㎡ 专线')
    ) {
      draft.rooms[diningIdx] = applyRoomTemplate(draft.rooms[diningIdx], 'r-dining');
      changed = true;
    }
  }

  // ---------- 2. 客厅 + 封后南阳台（63.0㎡ 大横厅 + 阳台三段式：西端一体家政区 / 中偏西看电视跑步机 / 东端极简玻璃猫房） ----------
  const livingIdx = draft.rooms.findIndex((r) => /客厅|横厅|客餐厅/.test(r.name));
  const origLivingMapBoxes = livingIdx >= 0 ? draft.rooms[livingIdx].mapBoxes : undefined;
  const origLivingMergedEsports =
    livingIdx >= 0 && /电竞|南次卧|51\.4/.test(roomText(draft.rooms[livingIdx]));
  if (livingIdx >= 0) {
    const t = roomText(draft.rooms[livingIdx]);
    if (
      !t.includes('63.0㎡') ||
      !t.includes('一体式封闭暖白防晒家政区') ||
      !t.includes('3.4m–3.8m') ||
      !t.includes('玻璃猫房') ||
      !t.includes('预埋玻璃槽') ||
      !t.includes('轻盈白纱帘') ||
      !t.includes('餐岛一体')
    ) {
      draft.rooms[livingIdx] = applyRoomTemplate(draft.rooms[livingIdx], 'r-living');
      if (origLivingMergedEsports && origLivingMapBoxes && origLivingMapBoxes.length >= 2) {
        draft.rooms[livingIdx].mapBoxes = [origLivingMapBoxes[0]];
      }
      changed = true;
    }
  }

  // 若旧数据里单独建了“南阳台 / 阳台”行，同步升级为完整三段式（西端一体家政区 + 中偏西看电视跑步机 + 东端极简玻璃猫房）
  const balconyIdx = draft.rooms.findIndex((r, idx) => idx !== livingIdx && /南阳台|阳台/.test(r.name));
  if (balconyIdx >= 0) {
    const b = draft.rooms[balconyIdx];
    const t = roomText(b);
    if (
      !t.includes('63.0㎡') ||
      !t.includes('一体式封闭暖白防晒家政区') ||
      !t.includes('3.4m–3.8m') ||
      !t.includes('玻璃猫房') ||
      !t.includes('预埋玻璃槽')
    ) {
      draft.rooms[balconyIdx] = {
        ...b,
        name: '封后南阳台（三段式 · 纳入 63.0㎡ 大横厅）',
        area: '11.6㎡',
        where: b.where && b.where.includes('6.68') ? b.where : '南向双开间 · 6.68m × 1.65m（西端家政 / 中偏西跑步机 / 东端玻璃猫房）',
        summary:
          '确认封南阳台（11.6㎡）纳入 63.0㎡ 大横厅，按三段式落位：最西端一体式封闭暖白防晒家政区（洗烘+洗衣台盆+底部嵌入式扫地机）、中偏西正面看电视跑步机、最东端深胡桃木+极窄黑框玻璃猫房。',
        points: [
          '最西端（约 1.30m × 1.65m）→ 一体式封闭暖白防晒家政区：叠放洗烘套装（宽 65–70cm，可开合防晒透气门、独立插座与散热间隙）+ 紧邻洗衣台盆（宽 55–60cm，下藏角阀与大管径防返水地漏）+ 扫地机器人上下水基站（内嵌于台盆下方悬空 18–20cm 处，共用上下水加三通与防返臭止逆阀）；开工前置核验西端立管为污水管而非纯雨水管。',
          '中偏西开阔段（x ≈ 1.75m–3.65m）→ 跑步机区：采用系统断桥铝高透全景大玻璃 + 轻盈白纱帘（纳入 40 万全包预算），哑光黑跑步机微调至家政柜右侧，正面朝东（微偏东北约 15°）直对东墙 85 寸大电视，视距约 3.4m–3.8m 爬坡零遮挡、不扭脖子，预留专用插座与减振静音垫。',
          '最东端（约 1.20m × 1.65m，紧贴电视墙南端实体墙角）→ 意式极简「深胡桃木 + 极窄黑框玻璃猫房」：深胡桃木背板/侧板 + 极窄黑框高透/微茶玻通顶隔断（圆孔透气 + 底部猫洞 + 全高平开门），吊顶与瓷砖面提前预埋玻璃槽；顶面预留独立静音换气扇（或接新风排风支管）+ 暖光灯带/射灯，墙面预留 ≥3 个五孔插座 + 独立换气开关（自动猫砂盆/饮水机/喂食器或摄像头），内置上墙实木猫跳台/吊床/太空舱与自动猫砂盆，地砖通铺易擦洗，配白纱/遮阳帘防夏季过热，且核实不挡跑步机看电视视线。',
        ],
        avoid: [
          '洗衣污水误接纯雨水管（开工前未核实南阳台西端立管性质），或家政区缺大管径防返水地漏与防返臭止逆阀',
          '玻璃猫房未提前在吊顶与瓷砖面预埋玻璃槽而靠后期打胶收口，发霉显糙',
          '玻璃猫房墙面只留 2 个插座不够用导致排插乱拉，或漏留顶面独立换气扇与开关导致闷热异味',
          '把跑步机塞在东侧墙角导致看电视角度过偏扭脖子，或缺少专用插座与减振静音垫',
          '封窗贴强反光镜面膜或黑灰沉重膜，或缺少白纱/遮阳帘导致夏季洗烘柜与玻璃猫房暴晒过热',
        ],
      };
      changed = true;
    }
  }

  // ---------- 3. 三个核心功能区最终拍板落位：卧室 D（沙发背长电竞桌）、卧室 B（次卧+办公桌）、卧室 A（力量健身房） ----------
  const findRoomIdx = (predicates: ((r: Room) => boolean)[], exclude: Set<number>): number => {
    for (const fn of predicates) {
      const idx = draft.rooms.findIndex((r, i) => !exclude.has(i) && fn(r));
      if (idx >= 0) return idx;
    }
    return -1;
  };

  const used = new Set<number>(
    [masterIdx, masterBathIdx, publicBathIdx, entryIdx, diningIdx, livingIdx, balconyIdx].filter((i) => i >= 0),
  );

  const idxD = findRoomIdx(
    [
      (r) => r.id === 'r-bedroom-d',
      (r) => /卧室\s*D|左下|西南|12\.2|3\.99|南次卧/i.test(roomText(r)),
      (r) => /电竞/.test(r.name),
    ],
    used,
  );
  if (idxD >= 0) used.add(idxD);

  const idxB = findRoomIdx(
    [
      (r) => r.id === 'r-bedroom-b',
      (r) => /卧室\s*B|右上|东北|10\.7|3\.13|3\.41|双面采光|东次卧/i.test(roomText(r)),
      (r) => /次卧/.test(r.name) && /办公|书房/.test(roomText(r)),
    ],
    used,
  );
  if (idxB >= 0) used.add(idxB);

  const idxA = findRoomIdx(
    [
      (r) => r.id === 'r-bedroom-a',
      (r) => /卧室\s*A|左上|西北|10\.4|3\.00|3\.44|无跨中大梁|北向单面窗/i.test(roomText(r)),
      (r) => /健身/.test(r.name),
    ],
    used,
  );
  if (idxA >= 0) used.add(idxA);

  if (idxD >= 0) {
    const t = roomText(draft.rooms[idxD]);
    if (!t.includes('紧贴沙发靠背平行放置') || !t.includes('最左侧西墙') || !t.includes('3.68m') || t.includes('靠左实墙布置 2m+ 长电竞桌')) {
      draft.rooms[idxD] = applyRoomTemplate(draft.rooms[idxD], 'r-bedroom-d');
      changed = true;
    }
  }
  if (idxB >= 0) {
    const roomB = draft.rooms[idxB];
    const t = roomText(roomB);
    const hasB2Primary =
      Array.isArray(roomB.plans) &&
      roomB.plans.length >= 2 &&
      roomB.plans[0].id === 'plan-b2' &&
      roomB.plans[1].id === 'plan-a1';
    const hasDeprecatedMedia =
      t.includes('迷你冰吧') || t.includes('投影') || t.includes('重度多屏') || t.includes('电竞影音');
    if (
      !hasB2Primary ||
      hasDeprecatedMedia ||
      !t.includes('方案 B2') ||
      !t.includes('方案 A1') ||
      !t.includes('1.65–1.75m') ||
      !t.includes('1.40–1.45m') ||
      !t.includes('0.65m × 0.35m') ||
      !t.includes('1.10–1.25m') ||
      !t.includes('折叠沙发床') ||
      !t.includes('1.7m+') ||
      !t.includes('备用常电五孔') ||
      !t.includes('水渍渗漏')
    ) {
      draft.rooms[idxB] = applyRoomTemplate(roomB, 'r-bedroom-b');
      changed = true;
    }
  }
  if (idxA >= 0) {
    const roomA = draft.rooms[idxA];
    const t = roomText(roomA);
    const hasMisplacedTreadmill = t.includes('跑步机') && !t.includes('不再包含跑步机') && !t.includes('有氧器械放客厅');
    if (!t.includes('力量健身房') || !t.includes('龙门架') || hasMisplacedTreadmill) {
      draft.rooms[idxA] = applyRoomTemplate(roomA, 'r-bedroom-a');
      changed = true;
    } else if (!t.includes('天猫精灵闺蜜机') || !t.includes('30cm') || !t.includes('卡轮') || !t.includes('4K 直播跟练')) {
      // 线上卧室 A 已是力量健身房基准时，无损补入天猫精灵闺蜜机落位与避坑项，保留用户已有编辑
      const tplA = findTemplate('r-bedroom-a');
      if (!roomA.summary.includes('天猫精灵闺蜜机')) {
        roomA.summary = roomA.summary.replace(
          '与整墙镜',
          '、整墙镜，并增配天猫精灵闺蜜机（万向轮移动立式触控屏）辅助力量/拉伸跟练与投屏',
        );
        if (!roomA.summary.includes('天猫精灵闺蜜机')) {
          roomA.summary = `${roomA.summary} 增配天猫精灵闺蜜机（万向轮移动立式触控屏）用于力量/拉伸跟练与投屏。`;
        }
      }
      const gmPoint = tplA.points.find((p) => p.includes('天猫精灵闺蜜机'));
      if (gmPoint && !roomA.points.some((p) => p.includes('天猫精灵闺蜜机'))) {
        const revIdx = roomA.points.findIndex((p) => p.includes('不可逆'));
        if (revIdx >= 0) roomA.points.splice(revIdx, 0, gmPoint);
        else roomA.points.push(gmPoint);
      }
      const gmAvoids = (tplA.avoid ?? []).filter((a) => a.includes('天猫精灵闺蜜机') || a.includes('4K 直播跟练'));
      roomA.avoid = roomA.avoid ?? [];
      for (const av of gmAvoids) {
        if (!roomA.avoid.some((x) => x.includes(av.slice(0, 10)))) {
          roomA.avoid.push(av);
        }
      }
      changed = true;
    }
  }

  // 旧版 6 房示例数据（仅有 r-study，尚未拆分卧室 D/B/A）时平滑补齐三间功能房；
  // 或旧版将客厅与电竞区合并在 r-hall 一行（缺独立卧室 D 行）时，在客厅后补入独立卧室 D 行
  if (idxD < 0 && idxB < 0 && idxA < 0) {
    const studyIdx = draft.rooms.findIndex((r, i) => !used.has(i) && (r.id === 'r-study' || r.name === '书房'));
    if (studyIdx >= 0) {
      draft.rooms.splice(
        studyIdx,
        1,
        findTemplate('r-bedroom-d'),
        findTemplate('r-bedroom-b'),
        findTemplate('r-bedroom-a'),
      );
      changed = true;
    }
  } else if (idxD < 0 && livingIdx >= 0 && origLivingMergedEsports) {
    const bedD = findTemplate('r-bedroom-d');
    if (origLivingMapBoxes && origLivingMapBoxes.length >= 2) {
      bedD.mapBoxes = [origLivingMapBoxes[1]];
    }
    draft.rooms.splice(livingIdx + 1, 0, bedD);
    changed = true;
  }

  // ---------- 4. 舒适系统与封窗：确认封南阳台高透大玻璃+白纱帘、纳入 63.0㎡ 公区与 40 万全包预算 ----------
  const sysAc = draft.systems.find((s) => s.id === 's-ac' || /中央空调/.test(s.label));
  if (sysAc && !sysAc.note.includes('63.0㎡')) {
    sysAc.included = true;
    sysAc.note = '极窄黑边线性风口沿梁排布，冷量按封南阳台纳入后的 63.0㎡ 大横厅统筹核算，复尺后定内机位置。';
    changed = true;
  }
  const sysFloor = draft.systems.find((s) => s.id === 's-floor' || /地暖/.test(s.label));
  if (sysFloor && !sysFloor.note.includes('63.0㎡')) {
    sysFloor.included = true;
    sysFloor.note = '水地暖盘管按合并后 63.0㎡ 南向大横厅统筹铺设，配浅暖灰柔光大砖提升导热效率，热源与找平层高一起算。';
    changed = true;
  }
  const sysWater = draft.systems.find((s) => s.id === 's-water' || /净水|软水/.test(s.label));
  if (sysWater && (!sysWater.note.includes('PE 净水直饮管') || !sysWater.note.includes('咖啡水吧'))) {
    sysWater.included = true;
    sysWater.note =
      '进户装前置过滤，中厨 93–95cm 高区水槽下留净水机位与插座，并暗埋 2 分/3 分 PE 净水直饮管直连餐厅西墙 2.11m 咖啡水吧（预留独立 4㎡ 专线）。';
    changed = true;
  }
  const sysWin = draft.systems.find((s) => s.id === 's-window' || /封窗|阳台/.test(s.label));
  if (sysWin) {
    if (
      !sysWin.included ||
      !sysWin.note.includes('63.0㎡') ||
      !sysWin.note.includes('40 万') ||
      !sysWin.note.includes('玻璃猫房') ||
      !sysWin.note.includes('扫地机器人')
    ) {
      sysWin.included = true;
      sysWin.note =
        '确认封南阳台（11.6㎡，6.68m × 1.65m）纳入客厅组成 63.0㎡ 大横厅；选系统断桥铝高透大玻璃 + 轻盈白纱/遮阳帘（拒强反光镜面膜/黑灰重膜）并纳入 40 万全包预算；阳台西端做一体封闭暖白防晒家政区（洗烘+洗衣台盆+底部嵌入式扫地机器人上下水基站），东端做预埋槽深胡桃木黑框玻璃猫房（独立静音换气扇+≥3 个插座）。';
      changed = true;
    }
  } else {
    draft.systems.push({
      id: 's-window',
      label: '阳台封窗',
      included: true,
      note: '确认封南阳台（11.6㎡，6.68m × 1.65m）纳入客厅组成 63.0㎡ 大横厅；选系统断桥铝高透大玻璃 + 轻盈白纱/遮阳帘（拒强反光镜面膜/黑灰重膜）并纳入 40 万全包预算；阳台西端做一体封闭暖白防晒家政区（洗烘+洗衣台盆+底部嵌入式扫地机器人上下水基站），东端做预埋槽深胡桃木黑框玻璃猫房（独立静音换气扇+≥3 个插座）。',
    });
    changed = true;
  }

  // ---------- 5. 40 万全包预算：明确纳入双开间高透封窗 + 报价四原则 + 严守 ≤ 35 万 + 5 万机动金 ----------
  if (/40\s*万/.test(draft.budget?.target ?? '')) {
    if (!draft.budget.ceiling.includes('35 万') || !draft.budget.ceiling.includes('5 万')) {
      draft.budget.ceiling = '签约/下单 ≤ 35 万 + 5 万不可提前动用机动金';
      changed = true;
    }
    if (!draft.budget.publicNote.includes('封窗') || !draft.budget.publicNote.includes('合并综合单价')) {
      draft.budget.publicNote =
        '40 万全包口径统筹地暖、中央空调、新风、双开间南阳台高透断桥铝封窗、硬装与软装；报价按「合并综合单价、按实核量、明列不含项、书面锁定增项上浮上限」四原则核查，严守签约 ≤ 35 万 + 5 万不可提前动用机动金红线。';
      changed = true;
    }
    const winLine = draft.budget.lines.find((l) => l.id === 'b-window' || /封窗/.test(l.label));
    if (winLine) {
      if (!winLine.label.includes('双开间南阳台封窗') || !winLine.note.includes('轻盈白纱帘')) {
        winLine.label = '双开间南阳台封窗（系统断桥铝高透玻璃）';
        winLine.note = '隔热抗风压高透窗 + 轻盈白纱帘，明确纳入 40 万全包预算';
        changed = true;
      }
    } else {
      const insertAt = Math.min(1, draft.budget.lines.length);
      draft.budget.lines.splice(insertAt, 0, {
        id: 'b-window',
        label: '双开间南阳台封窗（系统断桥铝高透玻璃）',
        amount: null,
        note: '隔热抗风压高透窗 + 轻盈白纱帘，明确纳入 40 万全包预算',
      });
      changed = true;
    }
  }

  // ---------- 6. 高频生活诉求与风格材质共识（保留原有 references 和 catFriendly） ----------
  if (Array.isArray(draft.livingHabits) && draft.livingHabits.length > 0) {
    const habitsText = JSON.stringify(draft.livingHabits);
    if (
      !habitsText.includes('紧贴沙发靠背平行放置') ||
      !habitsText.includes('3.4m–3.8m') ||
      !habitsText.includes('玻璃猫房') ||
      !habitsText.includes('方案 B') ||
      !habitsText.includes('次净衣') ||
      !habitsText.includes('轻量柔性隔断') ||
      !habitsText.includes('高脚架空床') ||
      !habitsText.includes('彻底零衣柜') ||
      !habitsText.includes('全屋二级分流') ||
      !habitsText.includes('西移 20–30cm') ||
      habitsText.includes('东墙南段') ||
      !habitsText.includes('方案 A1') ||
      !habitsText.includes('双台盆') ||
      !habitsText.includes('干湿二分离') ||
      !habitsText.includes('一体式封闭暖白防晒家政区') ||
      !habitsText.includes('15–18cm') ||
      !habitsText.includes('感应筒灯') ||
      !habitsText.includes('93–95cm') ||
      !habitsText.includes('咖啡水吧') ||
      !habitsText.includes('餐岛一体')
    ) {
      draft.livingHabits = structuredClone(LATEST_LIVING_HABITS);
      changed = true;
    } else {
      // 其余生活诉求已同步时，精准升级卧室 B 相关条目至主方案 B2（去除已否决的投影/冰吧表述），保留用户对其他维度的自定义编辑
      const latestWork = LATEST_LIVING_HABITS.find((h) => h.id === 'hab-work')?.items[1];
      const latestSleep = LATEST_LIVING_HABITS.find((h) => h.id === 'hab-sleep')?.items[2];
      const workHabit = draft.livingHabits.find((h) => h.id === 'hab-work' || /办公|电竞/.test(h.category));
      if (
        workHabit &&
        latestWork &&
        !workHabit.items.some((x) => /卧室\s*B/.test(x) && x.includes('主方案 B2') && x.includes('1.65–1.75m') && !x.includes('重度多屏'))
      ) {
        const bIdx = workHabit.items.findIndex((x) => /卧室\s*B/.test(x));
        if (bIdx >= 0) workHabit.items[bIdx] = latestWork;
        else workHabit.items.push(latestWork);
        changed = true;
      }
      const sleepHabit = draft.livingHabits.find((h) => h.id === 'hab-sleep' || /主卧|睡眠/.test(h.category));
      if (
        sleepHabit &&
        latestSleep &&
        !sleepHabit.items.some(
          (x) =>
            /卧室\s*B/.test(x) &&
            !x.startsWith('主卧') &&
            x.includes('主方案 B2') &&
            x.includes('1.10–1.25m') &&
            !x.includes('迷你冰吧') &&
            !x.includes('投影'),
        )
      ) {
        const bIdx = sleepHabit.items.findIndex((x) => /卧室\s*B/.test(x) && !x.startsWith('主卧'));
        if (bIdx >= 0) sleepHabit.items[bIdx] = latestSleep;
        else sleepHabit.items.push(latestSleep);
        changed = true;
      }
    }
    // 精准同步卧室 A 天猫精灵闺蜜机 & 主卧东墙直投投影仪生活诉求条目，不覆盖其他维度自定义编辑
    const latestGym = LATEST_LIVING_HABITS.find((h) => h.id === 'hab-gym')?.items[0];
    const gymHabit = draft.livingHabits.find((h) => h.id === 'hab-gym' || /健身/.test(h.category));
    if (gymHabit && latestGym && !gymHabit.items.some((x) => x.includes('天猫精灵闺蜜机'))) {
      const aIdx = gymHabit.items.findIndex((x) => /卧室\s*A|力量健身/.test(x));
      if (aIdx >= 0) gymHabit.items[aIdx] = latestGym;
      else gymHabit.items.unshift(latestGym);
      changed = true;
    }
    const latestMasterHabit = LATEST_LIVING_HABITS.find((h) => h.id === 'hab-sleep')?.items[0];
    const masterHabit = draft.livingHabits.find((h) => h.id === 'hab-sleep' || /主卧|睡眠/.test(h.category));
    if (masterHabit && latestMasterHabit && !masterHabit.items.some((x) => x.includes('壁挂隔板正投'))) {
      const mIdx = masterHabit.items.findIndex((x) => /主卧/.test(x));
      if (mIdx >= 0) masterHabit.items[mIdx] = latestMasterHabit;
      else masterHabit.items.unshift(latestMasterHabit);
      changed = true;
    }
  }

  // 若成员属性仍残留旧版“东墙南段封闭换季柜”字样，做精准单句替换，其余成员信息原样保留
  if (Array.isArray(draft.people)) {
    for (const person of draft.people) {
      if (!Array.isArray(person.traits)) continue;
      for (const trait of person.traits) {
        if (typeof trait.value === 'string' && trait.value.includes('东墙南段封闭换季柜')) {
          trait.value = trait.value.replace(
            /(?:\+\s*)?东墙南段封闭换季柜/g,
            '+ 南段睡眠区零衣柜，换季全屋分流',
          );
          changed = true;
        }
      }
    }
  }

  const styleText = [
    draft.style?.summary ?? '',
    draft.style?.lighting ?? '',
    ...(draft.style?.materials ?? []),
    ...(draft.style?.housework ?? []),
  ].join(' ');
  if (draft.style && (!styleText.includes('3500K') || !styleText.includes('滚涂不兑水') || !styleText.includes('玻璃猫房'))) {
    draft.style = {
      ...structuredClone(LATEST_STYLE_BRIEF),
      catFriendly: draft.style.catFriendly ?? [],
      references:
        draft.style.references && draft.style.references.length > 0
          ? draft.style.references
          : structuredClone(LATEST_STYLE_BRIEF.references),
    };
    changed = true;
  } else if (draft.style && Array.isArray(draft.style.materials)) {
    const floorIdx = draft.style.materials.findIndex((m) => m.includes('卧室铺温润木色地板'));
    if (floorIdx >= 0) {
      draft.style.materials[floorIdx] =
        '公区浅暖灰/米柔光大砖通铺（贴合水地暖导热且易打理），主卧地面在木地板与全屋通铺浅暖灰柔光大砖间选材阶段定稿，力量房铺深灰橡胶减振地垫';
      changed = true;
    }
  }

  // ---------- 7. 装修时间计划表：缺失时初始化默认 8 阶段基准数据；已有则严格保留用户改动 ----------
  if (!draft.timeline || !Array.isArray(draft.timeline.phases) || draft.timeline.phases.length === 0) {
    draft.timeline = createDefaultTimeline();
    changed = true;
  }

  const state = withFitOutChecks(changed ? draft : input);
  return { state, changed: state !== input };
}
