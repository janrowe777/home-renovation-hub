// @ts-check
import { createDefaultTimeline } from './timeline.mjs';

const roomChecks = [
  {
    ids: ['r-entry'],
    point: '模拟拎包进门、放下随身物品、换鞋再去洗手。确认感应灯覆盖转角，鞋柜门打开时仍能操作台面开关、插拔烘鞋设备。',
  },
  {
    ids: ['r-bath'],
    point: '公卫外置干区的镜柜按取用频率分层。牙刷、洁面用品放在伸手可取处，备品上移。拿最高的瓶子试层高，关门后台面只留洗手用品。',
    avoid: '镜门下沿碰龙头、侧开撞墙或挡住补光。抽屉拉到底还要避开存水弯，留出角阀检修和过道通行空间。',
  },
  {
    ids: ['r-living', 'r-hall'],
    point: '横厅用黑白咖配色。暖白墙面和柜门连成底色，深胡桃木串起桌面和收纳柜，哑黑只用在细框等小面积细节。杂物入柜，保留展示格和开敞视线。',
    avoid: '电视和桌面屏幕映出灯带。夜间分别试开 3500K 间接光、展示格灯和桌面工作灯，从沙发和桌前检查眩光。',
  },
  {
    ids: ['r-dining', 'r-kitchen'],
    point: '餐岛和水吧沿用横厅的 3500K 分层照明。环境光柔和照顶，重点光落在餐桌，柜下灯照亮冲泡区。坐下看对面人脸，站到台前看手影是否遮住杯口。',
    avoid: '插头挤在咖啡机背后或电线卡住抽拉托盘。按实际机身与插头放样，试一遍加水、磨豆、冲泡和拔插。',
  },
];

/**
 * 只给已有外置公卫和横厅的整套方案补一次。保留后续手改或删除，
 * 让独立打包旧快照的只读站也能取得相同内容，且不改输入文件。
 * @param {import('./types').HubState} state
 * @returns {import('./types').HubState}
 */
export function withFitOutChecks(state) {
  if (state.fitOutChecksAdded || !Array.isArray(state.rooms) || state.rooms.length < 4) return state;
  if (!state.rooms.some(r => r.id === 'r-bath' && /外置/.test(r.name + r.summary)) ||
      !state.rooms.some(r => ['r-living', 'r-hall'].includes(r.id) && /横厅/.test(r.name + r.summary))) return state;

  const rooms = state.rooms.map(room => {
    const check = roomChecks.find(c => c.ids.includes(room.id));
    if (!check) return room;
    const next = { ...room };
    const points = room.points ?? [];
    const avoid = room.avoid ?? [];
    // 保持在房间编辑表单的列表上限内，不挤掉原条目。
    if (points.length < 30 && !points.includes(check.point)) next.points = [...points, check.point];
    if (check.avoid && avoid.length < 30 && !avoid.includes(check.avoid)) next.avoid = [...avoid, check.avoid];
    return next;
  });

  const defaults = createDefaultTimeline();
  const timeline = state.timeline?.phases?.length ? state.timeline : defaults;
  const phases = timeline.phases.map(phase => {
    const source = defaults.phases.find(p => p.id === phase.id);
    if (!source || !Array.isArray(phase.checklist) || phase.status === 'done') return phase;
    const checklist = [...phase.checklist];
    // 沿用原有清单顺序，将前置检查放在对应工序之前。
    source.checklist.forEach((item, i) => {
      if (!item.id.startsWith('fit-') || checklist.length >= 30) return;
      if (checklist.some(old => old.id === item.id || old.text === item.text)) return;
      const next = checklist.findIndex(old => old.id === source.checklist[i + 1]?.id);
      checklist.splice(next < 0 ? checklist.length : next, 0, item);
    });
    return { ...phase, checklist };
  });
  return { ...state, rooms, timeline: { ...timeline, phases }, fitOutChecksAdded: true };
}
