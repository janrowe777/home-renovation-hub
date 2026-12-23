import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { applyLatestLayoutDecisions } from '../server/migrations';
import { createSeedState } from '../server/seed';
import { sectionSchemas } from '../server/schemas';
import { toBriefView } from '../server/views';
import { RoomList } from '../src/sections/Rooms';
import { TimelineSection } from '../src/sections/Timeline';

function previousPlan() {
  const state = createSeedState();
  delete state.fitOutChecksAdded;
  for (const room of state.rooms) {
    if (['r-bath', 'r-living', 'r-dining', 'r-entry'].includes(room.id)) room.points.pop();
    if (['r-bath', 'r-living', 'r-dining'].includes(room.id)) room.avoid!.pop();
    if (room.id === 'r-living') room.id = 'r-hall';
    if (room.id === 'r-dining') room.id = 'r-kitchen';
  }
  for (const phase of state.timeline!.phases) {
    phase.checklist = phase.checklist.filter(item => !item.id.startsWith('fit-'));
  }
  return state;
}

describe('公区施工核对', () => {
  it('旧房间编号只补一次，保留原文、进度、备注和后续删改', () => {
    const before = previousPlan();
    const bath = before.rooms.find(r => r.id === 'r-bath')!;
    bath.points.push('保留原有毛巾架');
    const wiring = before.timeline!.phases[3];
    wiring.note = '等复尺';
    wiring.checklist[0].done = true;
    const snapshot = structuredClone(before);
    const { state, changed } = applyLatestLayoutDecisions(before);
    expect(before).toEqual(snapshot);
    expect(changed).toBe(true);
    expect(state.rooms.find(r => r.id === bath.id)!.points.slice(0, -1)).toEqual(bath.points);
    for (const r of before.rooms.filter(r => !['r-entry', 'r-hall', 'r-kitchen', 'r-bath'].includes(r.id))) {
      expect(state.rooms.find(room => room.id === r.id)).toEqual(r);
    }
    const phase = state.timeline!.phases[3];
    expect(phase.note).toBe(wiring.note);
    expect(phase.checklist.slice(1)).toEqual(wiring.checklist);
    expect(phase.checklist[0]).toMatchObject({ id: 'fit-switches', done: false });
    state.rooms.find(r => r.id === bath.id)!.points.pop();
    phase.checklist[0].done = true;
    const reloaded = applyLatestLayoutDecisions(state);
    expect(reloaded.changed).toBe(false);
    expect(reloaded.state).toBe(state);
  });

  it('保留已验收阶段和满额列表', () => {
    const state = previousPlan();
    state.timeline!.phases[3].status = 'done';
    const bath = state.rooms.find(r => r.id === 'r-bath')!;
    while (bath.points.length < 30) bath.points.push('已复核');
    const after = applyLatestLayoutDecisions(state).state;
    expect(after.timeline!.phases[3]).toEqual(state.timeline!.phases[3]);
    expect(after.rooms.find(r => r.id === bath.id)!.points).toEqual(bath.points);
  });

  it('阅读、编辑和设计师视图展示相同的房间要点与分阶段清单', () => {
    for (const state of [createSeedState(), applyLatestLayoutDecisions(previousPlan()).state]) {
      sectionSchemas.rooms.parse(state.rooms);
      sectionSchemas.timeline.parse(state.timeline);
      for (const edit of [false, true]) {
        const { rooms, timeline } = edit ? state : toBriefView(state, () => true);
        const onChange = () => undefined;
        const space = renderToStaticMarkup(createElement(RoomList, { rooms, edit, onChange }));
        const schedule = renderToStaticMarkup(createElement(TimelineSection, { timeline, edit, onChange }));
        for (const term of ['感应灯覆盖转角', '镜柜按取用频率分层', '避开存水弯', '黑白咖', '3500K 分层照明']) {
          expect(space).toContain(term);
        }
        for (const term of ['灯下比色', '复核开关插座', '模拟镜门全开', '夜间逐组试灯']) {
          expect(schedule).toContain(term);
        }
      }
    }
  });
});
