import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import type { FamilyStateResponse, HubState } from '../shared/types';
import { STATE_FILENAME } from '../shared/constants';
import { computeTimelineSchedule, createDefaultTimeline } from '../shared/timeline.mjs';
import { applyLatestLayoutDecisions } from '../server/migrations';
import { createSeedState } from '../server/seed';
import { TimelineSection } from '../src/sections/Timeline';
import { DESIGNER_CODE, FAMILY_CODE, jsonReq, login, makeHub, type TestCtx } from './helpers';

const dirs: string[] = [];
let ctx: TestCtx | null = null;

afterEach(async () => {
  await ctx?.hub.idle();
  ctx = null;
  for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });
  dirs.length = 0;
});

describe('装修时间计划表：基准日期联动与江南梅雨季预警计算', () => {
  it('默认基准日（拿钥匙 2026-12-20、开工 2027-02-22）准确推算 8 阶段区间、春节停工窗与预计入住月', () => {
    const plan = createDefaultTimeline();
    const res = computeTimelineSchedule(plan);

    expect(res.keyHandoverDate).toBe('2026-12-20');
    expect(res.constructionStartDate).toBe('2027-02-22');
    expect(res.holidayBreakRangeLabel).toBe('2027.02.06 – 02.21');
    expect(res.phases).toHaveLength(8);
    expect(plan.leadAlerts).toHaveLength(4);

    expect(res.phases.map((p) => p.dateRangeLabel)).toEqual([
      '2026.12.06 – 12.25',
      '2026.12.26 – 2027.02.05',
      '2027.02.22 – 03.20',
      '2027.03.21 – 04.25',
      '2027.04.26 – 06.05',
      '2027.06.06 – 07.12',
      '2027.07.13 – 08.20',
      '2027.08.21 – 10.15',
    ]);

    expect(res.estimatedMoveInDate).toBe('2027-10-15');
    expect(res.estimatedMoveInLabel).toBe('2027 年 10 月中下旬');
    expect(res.currentPhaseId).toBe('p-1-inspect');
    expect(res.currentPhaseStatus).toBe('doing');
    expect(res.doneItems).toBe(0);
    expect(res.totalItems).toBe(37);
    expect(res.progressPercent).toBe(0);

    // 默认排期下：阶段 5 在 06-05 结束（入梅前）、阶段 7 在 07-13 开始（出梅后），仅阶段 6 跨梅雨期
    expect(res.rainAlertPhaseIds).toEqual(['p-6-paint']);
    const p6 = res.phases.find((p) => p.id === 'p-6-paint')!;
    expect(p6.overlapsPlumRain).toBe(true);
    expect(p6.plumRainDays).toBe(31);
    expect(p6.plumRainWindow).toBe('2027.06.08 – 07.08');
  });

  it('推迟计划开工日期后，第 3–8 阶段区间、预计入住时间与梅雨季预警自动联动更新', () => {
    const plan = createDefaultTimeline();

    // 1. 推迟 2 周至 2027-03-08：阶段 5 与阶段 6 均落入梅雨窗口
    const twoWeeksLater = computeTimelineSchedule({ ...plan, constructionStartDate: '2027-03-08' });
    expect(twoWeeksLater.phases[2].startDate).toBe('2027-03-08');
    expect(twoWeeksLater.phases[4].dateRangeLabel).toBe('2027.05.10 – 06.19');
    expect(twoWeeksLater.rainAlertPhaseIds).toEqual(['p-5-tile-wood', 'p-6-paint']);
    expect(twoWeeksLater.estimatedMoveInDate).toBe('2027-10-29');
    expect(twoWeeksLater.estimatedMoveInLabel).toBe('2027 年 10 月下旬');

    // 2. 大幅推迟 2 个月至 2027-04-22：阶段 5 跨梅雨，阶段 6 移至 8 月不再触发梅雨预警，入住顺推至 12 月
    const twoMonthsLater = computeTimelineSchedule({ ...plan, constructionStartDate: '2027-04-22' });
    expect(twoMonthsLater.phases[4].overlapsPlumRain).toBe(true);
    expect(twoMonthsLater.phases[5].overlapsPlumRain).toBe(false);
    expect(twoMonthsLater.phases[6].overlapsPlumRain).toBe(false);
    expect(twoMonthsLater.rainAlertPhaseIds).toEqual(['p-5-tile-wood']);
    expect(twoMonthsLater.estimatedMoveInDate).toBe('2027-12-13');
    expect(twoMonthsLater.estimatedMoveInLabel).toBe('2027 年 12 月中下旬');

    // 3. 跨年至 2028-02-22 开工：仍能准确检测 2028 年梅雨窗口（2028 为闰年，2 月 29 天）
    const nextYear = computeTimelineSchedule({ ...plan, constructionStartDate: '2028-02-22' });
    expect(nextYear.rainAlertPhaseIds).toEqual(['p-6-paint']);
    expect(nextYear.phases[5].plumRainWindow).toBe('2028.06.08 – 07.08');
  });

  it('修改预计拿钥匙日期会联动更新阶段 1–2，同时保持阶段 3–8 按开工日顺推', () => {
    const plan = createDefaultTimeline();
    const res = computeTimelineSchedule({ ...plan, keyHandoverDate: '2026-12-10' });
    expect(res.phases[0].dateRangeLabel).toBe('2026.11.26 – 12.15');
    expect(res.phases[1].dateRangeLabel).toBe('2026.12.16 – 2027.02.05');
    expect(res.phases[2].dateRangeLabel).toBe('2027.02.22 – 03.20');
  });
});

describe('装修时间计划表：阅读模式与编辑模式渲染', () => {
  it('阅读模式展示总览、4 条前置卡点、春节停工窗、8 阶段卡片与梅雨徽章，不出现冗余表单控件', () => {
    const plan = createDefaultTimeline();
    plan.phases[0].checklist[0].done = true;
    plan.phases[0].note = '已预约验房师周六上午进场';
    const out = renderToStaticMarkup(createElement(TimelineSection, { timeline: plan, edit: false }));

    for (const must of [
      '已完成 1 / 37 项',
      '2026.12.20',
      '2027.02.22',
      '2027 年 10 月中下旬',
      '年前锁图不砸墙',
      '封窗前置 25–35 天',
      '全屋定制前置 35–45 天',
      '江南梅雨（6.8–7.8）宁慢勿抢',
      '春节停工窗',
      '2027.02.06 – 02.21',
      '验房复尺与选设计师',
      '软装通风与环保入住',
      '江南梅雨高湿控湿提醒（2027.06.08 – 07.08）',
      '已预约验房师周六上午进场',
    ]) {
      expect(out, must).toContain(must);
    }
    expect(out).not.toContain('<input type="date"');
    expect(out).not.toContain('<textarea');
  });

  it('编辑模式展示基准日期输入、四态切换器、可勾选清单按钮与阶段备注编辑框', () => {
    const plan = createDefaultTimeline();
    const out = renderToStaticMarkup(createElement(TimelineSection, { timeline: plan, edit: true, onChange: () => undefined }));
    expect(out).toContain('aria-label="预计拿钥匙日期"');
    expect(out).toContain('aria-label="计划正式开工日期"');
    expect(out).toContain('待核实');
    expect(out).toContain('role="checkbox"');
    expect(out).toContain('<textarea');
  });
});

describe('装修时间计划表：后端持久化与线上无损幂等迁移', () => {
  it('家人可通过 PATCH /api/state 保存基准日期、阶段状态、清单勾选与备注，设计师无权修改', async () => {
    ctx = await makeHub();
    const familyCookie = await login(ctx.app, FAMILY_CODE);
    const designerCookie = await login(ctx.app, DESIGNER_CODE);

    const initRes = (await (await ctx.app.request('/api/state', { headers: { cookie: familyCookie } })).json()) as FamilyStateResponse;
    expect(initRes.state.timeline?.phases).toHaveLength(8);

    const edited = structuredClone(initRes.state.timeline!);
    edited.keyHandoverDate = '2026-12-24';
    edited.constructionStartDate = '2027-03-01';
    edited.phases[0].status = 'verify';
    edited.phases[0].checklist[0].done = true;
    edited.phases[0].checklist[2].done = true;
    edited.phases[0].note = '北次卧北窗水渍已拍照通知物业整改';

    // 设计师不可写
    const forbidden = await ctx.app.request('/api/state', jsonReq('PATCH', { timeline: edited }, designerCookie));
    expect(forbidden.status).toBe(403);

    // 非法日期被 Zod 拦截且不落盘
    const bad = await ctx.app.request(
      '/api/state',
      jsonReq('PATCH', { timeline: { ...edited, constructionStartDate: '2027/03/01' } }, familyCookie),
    );
    expect(bad.status).toBe(400);

    // 家人正常保存
    const ok = await ctx.app.request('/api/state', jsonReq('PATCH', { timeline: edited }, familyCookie));
    expect(ok.status).toBe(200);

    // 重启后仍完整保留
    const again = await makeHub({}, {}, ctx.dataDir);
    const persisted = again.hub.store.get().timeline!;
    expect(persisted.keyHandoverDate).toBe('2026-12-24');
    expect(persisted.constructionStartDate).toBe('2027-03-01');
    expect(persisted.phases[0].status).toBe('verify');
    expect(persisted.phases[0].checklist.filter((x) => x.done)).toHaveLength(2);
    expect(persisted.phases[0].note).toBe('北次卧北窗水渍已拍照通知物业整改');

    const md = again.hub.renderContext();
    expect(md).toContain('## 装修时间计划表');
    expect(md).toContain('2027.03.01');
    expect(md).toContain('北次卧北窗水渍已拍照通知物业整改');
    await again.hub.idle();
  });

  it('既有线上态缺少 timeline 时自动初始化默认 8 阶段（零破坏 9 条附件与私有字段），已编辑的 timeline 绝不覆盖且二次迁移幂等', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-tl-mig-'));
    dirs.push(dir);

    const online = createSeedState();
    delete online.timeline;
    online.house.community = '示例线上小区';
    online.housePrivate = { price: '300 万', contract: 'HT-009', propertyFee: '3.0', notes: '保留私有备注' };
    online.privateMemo = '线上私密备忘';
    online.files = Array.from({ length: 9 }, (_, i) => ({
      id: `up-keep-${i + 1}`,
      category: i < 2 ? '02-户型与复尺' : '03-现场与验房实拍',
      name: `现场资料-${i + 1}.svg`,
      note: `保留 ${i + 1}`,
      mime: 'image/svg+xml',
      size: 512 + i,
      visibility: 'public' as const,
      storage: 'local' as const,
      key: `uploads/keep-${i + 1}.svg`,
      source: 'upload' as const,
      createdAt: online.updatedAt,
      updatedAt: online.updatedAt,
    }));

    fs.writeFileSync(path.join(dir, STATE_FILENAME), JSON.stringify(online, null, 2));

    // 首次加载：自动补齐 timeline，保留 9 条附件和私有字段
    ctx = await makeHub({}, {}, dir);
    const loaded = ctx.hub.store.get();
    expect(loaded.timeline).toBeDefined();
    expect(loaded.timeline!.phases).toHaveLength(8);
    expect(loaded.timeline!.keyHandoverDate).toBe('2026-12-20');
    expect(loaded.timeline!.constructionStartDate).toBe('2027-02-22');
    expect(loaded.files).toHaveLength(9);
    expect(loaded.house.community).toBe('示例线上小区');
    expect(loaded.housePrivate).toEqual(online.housePrivate);
    expect(loaded.privateMemo).toBe('线上私密备忘');

    // 二次迁移完全幂等
    expect(applyLatestLayoutDecisions(loaded).changed).toBe(false);

    // 模拟家人编辑 timeline 后再次加载：严格保留用户改动，绝不覆盖
    const customState: HubState = structuredClone(loaded);
    customState.timeline!.constructionStartDate = '2027-04-10';
    customState.timeline!.phases[0].status = 'done';
    customState.timeline!.phases[0].checklist[0].done = true;
    customState.timeline!.phases[1].note = '已锁定主案设计师与预算表';
    fs.writeFileSync(path.join(dir, STATE_FILENAME), JSON.stringify(customState, null, 2));

    const reloaded = await makeHub({}, {}, dir);
    const kept = reloaded.hub.store.get().timeline!;
    expect(kept.constructionStartDate).toBe('2027-04-10');
    expect(kept.phases[0].status).toBe('done');
    expect(kept.phases[0].checklist[0].done).toBe(true);
    expect(kept.phases[1].note).toBe('已锁定主案设计师与预算表');
    expect(applyLatestLayoutDecisions(reloaded.hub.store.get()).changed).toBe(false);
    await reloaded.hub.idle();
  });
});
