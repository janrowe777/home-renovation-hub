import { FLOORPLAN_3D_ROOMS } from '../../shared/floorplan3d-engine.mjs';
import type { LivingHabit, PublicFileView, Room, RoomMapBox, RoomPlanOption } from '../../shared/types';
import { pickMapPlan } from '../../shared/media';
import { FloorPlanHighlight } from '../components/FloorPlanHighlight';
import { Icon, LinesField, TextField, Toggle } from '../components/ui';
import { uid } from '../lib/format';

// Keep the preview independent of editable family records, even on a later save.
function TrialNote({ id }: { id: string }) {
  const room = FLOORPLAN_3D_ROOMS.find(r => r.documentRoomId === id);
  if (!room) return null;
  function jump(roomId: string) {
    window.dispatchEvent(new CustomEvent('fp3d-focus-room', { detail: { roomId } }));
  }
  return (
    <aside className="mt-3 rounded-lg bg-linen/55 p-3 text-xs leading-relaxed text-ink">
      <strong>{room.id === 'ensuite' ? '主卫试排' : '模型试排'} · 待复尺</strong>
      <p className="my-1">{room.note}</p>
      <button type="button" className="btn-ghost" onClick={() => jump(room.id)}>去 3D 试用 ↗</button>
    </aside>
  );
}

function move<T>(list: T[], i: number, d: number): T[] {
  const j = i + d;
  if (j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

export const DEFAULT_HABITS: LivingHabit[] = [
  {
    id: 'hab-work',
    category: '办公与电竞',
    items: [
      '左下角卧室 D 完全敞开融入 63.0㎡ 大横厅：2.2m–2.6m 超长深胡桃木电竞桌紧贴沙发靠背平行放置，配隐藏理线与双路有线网口，西墙做整面 3.68m 暖白+深胡桃木通顶收纳展示柜',
      '右上角卧室 B 正式采用主方案 B2（100% 灵活可逆，与大横厅沙发背后桌面区双核并存）：西北角摆 L 型双电动升降桌（北窗主桌 1.65–1.75m×0.70–0.75m 配柔光白纱帘防反光 + 西墙副桌 1.40–1.45m×0.65m 距西南门留 25–30cm 缓冲并配双层胡桃木/暖白展示隔板）+ 东北角 0.65m×0.35m 窄高书架柜，专注安静高效的双人/双区书房',
    ],
  },
  {
    id: 'hab-gym',
    category: '健身运动（力量与有氧分区）',
    items: [
      '左上角卧室 A 明确为独立力量健身房，专注紧凑型龙门架/深蹲架、杠铃片、哑铃架、卧推凳、配件洞洞板与整墙镜，铺专业橡胶减振地垫并提前核价排尺；增配天猫精灵闺蜜机（万向轮移动立式触控屏）用于力量/拉伸跟练与投屏，在进门东南角/东墙安全停靠区预留距地 30cm 带开关五孔插座与独立网口/AP，门槛与地垫平顺衔接防卡轮',
      '哑光黑跑步机摆在封后南阳台偏西开阔窗前（紧邻西端家政柜右侧），原设想偏东北 15°，模型先正放，复核东墙电视目标视距 3.4m–3.8m、视角与机后净距，预留专用强电插座与减振静音垫',
    ],
  },
  {
    id: 'hab-media',
    category: '客厅影音、63.0㎡ 大横厅与阳台玻璃猫房',
    items: [
      '封南阳台（11.6㎡）纳入客厅公区，与客厅（39.2㎡）、沙发背后卧室 D 电竞区（12.2㎡）组成 63.0㎡ 完全敞开大横厅；东墙嵌入式哑光黑框大电视 + 悬浮低地台，封窗选高透大玻璃配轻盈白纱帘',
      '南阳台最东端（约 1.20m×1.65m）紧贴电视墙做深胡桃木 + 极窄黑框玻璃猫房：预埋玻璃槽、独立静音换气扇与暖光灯带、墙面 ≥3 个五孔插座 + 独立换气开关、内置自动猫砂盆与上墙猫跳台，不遮挡跑步机视线',
    ],
  },
  {
    id: 'hab-sleep',
    category: '主卧套房、双台盆主卫与公卫二分离',
    items: [
      '主卧（19.2㎡，南长窗+东侧窗洞内短转角窗、台前沿直、保留实拍横档护栏基准）采用「适我化」方案 B：北段 1.90–1.95m 做 L 型单排更衣+梳妆零打扰闭环（东北 1.75m 每日衣柜通顶配 55cm 顶柜、内嵌次净衣挂区与抽拉脏衣篮，复尺核验主卫门西移 20–30cm 可拉长至约 2.0m；东墙北段 1.05m×0.48m 悬空梳妆台配 CRI≥95 补光镜与上方到顶吊柜），交界设轻量柔性隔断与四路照明；南侧纯睡眠区彻底零衣柜，摆 1.8m×2.0m 无厚床头高脚架空床（西墙 5–7cm 真隔音半墙、床尾留白约 1.60m 且 100% 可逆），床头西墙上方吊装或极简深胡桃木壁挂隔板正投投影仪（2.1–2.2m 居中预埋五孔插座+六类网口/50 穿线管）直投东侧高平整度纯暖白留白实墙（投距 3.4–3.5m 投 100–120 寸、不装幕布槽），换季由玄关/次卧 B/卧室 D 西墙大柜全屋二级分流，主卧不让猫进',
      '主卫（7.0㎡）明确配置 1.6m–1.8m 双台盆供两人同时使用；公卫 B（4.7㎡）参考 139 户型做干湿二分离（洗手台外置面向过道）',
      '右上角卧室 B（10.7㎡）采用主方案 B2：南墙西段保留 1.10–1.25m×0.58m 极简无拉手暖白通顶换季衣柜（紧邻主卧承接换季大衣与冬被），东南角/东窗南段摆 1.5m 折叠沙发床（收起深约 0.90m，原期望 1.7m+，模型至西桌仅 1.30m。留宿先取被并移出两椅再展为 1.5m×2.0m 客床），成品独立件远期可 100% 无损切换回传统 1.5m 固定床（原方案 A1）',
    ],
  },
  {
    id: 'hab-clean',
    category: '烹饪与家务自动化',
    items: [
      '中厨 6.8㎡（图面 2.55m×2.65m，模型净 2.43m×2.44m）按 179cm 主厨落位高低台面：洗切高区 93–95cm（大单槽+后置下水+免拆顶盖嵌入 13–16 套洗碗机）、炒菜低区 84–85cm、吊柜底 162–165cm 配超薄近吸/顶侧双吸/7 字型烟机、踢脚线内收 8–10cm，南口装极窄黑框三联动玻璃移门',
      '餐厅方案 A（照顾 159cm 高频冲咖啡）：西墙目标 2.11m，模型先试 1.34m 深胡桃木+暖白咖啡水吧餐边柜（台面高 85–86cm、中空高 55–60cm、独立 4㎡ 专线轨道插座、暗埋 2 分/3 分 PE 净水直饮管），正中配 0.85m 岛台+1.45m 深胡桃木餐桌一体（总长约 2.30m，目标过道 0.95–1.10m+，椅后通行待核）',
      '封后南阳台最西端（约 1.30m×1.65m）落位一体式封闭暖白防晒家政区：叠放洗烘 + 紧邻洗衣台盆 + 台盆下方 18–20cm 只作入口，基站试留 570mm 高，另核检修抽出，开工核实西端立管为污水管并配防返水地漏与止逆阀',
      '全屋嵌入式家电（13–16 套全嵌洗碗机/冰箱）、少缝隙易擦台面',
      '室内玄关通顶鞋柜底部留空 15–18cm 放常穿鞋通风散热并方便扫地机器人进出清扫，下柜门用百叶/格栅或留透气孔，柜内预留五孔插座供除臭杀菌/热风烘干机使用',
    ],
  },
  {
    id: 'hab-smart',
    category: '智能家居与无主灯',
    items: [
      '极简悬浮平顶配 3500K 暖光暗藏回字形灯带、极窄黑边线性风口、主卧四路分控照明、电动窗帘预留电源（含主卧 L 型电动双轨窗帘盒）与稳定全屋有线回程',
      '独立玄关顶面配人来即亮感应筒灯，鞋柜底部悬空区与中部镂空台面加装感应灯带，台面侧面留带开关插座',
    ],
  },
];

/** 9. 高频生活诉求 */
export function LivingHabitsTable({
  habits,
  edit,
  onChange,
}: {
  habits?: LivingHabit[];
  edit?: boolean;
  onChange?: (next: LivingHabit[]) => void;
}) {
  const list = habits && habits.length > 0 ? habits : DEFAULT_HABITS;

  if (edit && onChange) {
    const set = (i: number, patch: Partial<LivingHabit>) =>
      onChange(list.map((h, j) => (j === i ? { ...h, ...patch } : h)));
    return (
      <div className="space-y-3">
        {list.map((h, i) => (
          <div key={h.id} className="card grid gap-3 p-3.5 sm:grid-cols-[160px_1fr_auto] sm:items-start">
            <TextField label="维度" value={h.category} onChange={(category) => set(i, { category })} />
            <LinesField label="具体诉求" rows={2} value={h.items} onChange={(items) => set(i, { items })} />
            <button type="button" className="btn-danger self-start sm:mt-6" onClick={() => onChange(list.filter((_, j) => j !== i))}>
              <Icon name="trash" className="h-3.5 w-3.5" /> 删除
            </button>
          </div>
        ))}
        <button type="button" className="btn" onClick={() => onChange([...list, { id: uid('hab'), category: '', items: [] }])}>
          <Icon name="plus" className="h-3.5 w-3.5" /> 加一维度
        </button>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-sand bg-white">
      <table className="doc-table">
        <thead>
          <tr>
            <th className="w-36 sm:w-44">生活维度</th>
            <th>高频诉求与落地要点</th>
          </tr>
        </thead>
        <tbody>
          {list.map((h) => (
            <tr key={h.id}>
              <td className="bg-linen/35 font-medium text-ink">{h.category}</td>
              <td>
                <ul className="space-y-1">
                  {h.items.map((item, idx) => (
                    <li key={idx} className="flex gap-2">
                      <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-walnut" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** 10. 各空间功能定位简表（直接由 rooms 单一数据源派生） */
export function RoomPositioningSummary({ rooms }: { rooms: Room[] }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-sand bg-white">
      <table className="doc-table">
        <thead>
          <tr>
            <th className="w-40 sm:w-48">空间</th>
            <th className="w-44 sm:w-56">位置与参考面积</th>
            <th>核心定位</th>
          </tr>
        </thead>
        <tbody>
          {rooms.map((r) => (
            <tr key={r.id}>
              <td className="font-semibold text-ink">
                <a href={`#room-${r.id}`} className="hover:text-walnut hover:underline">
                  {r.name}
                </a>
                {r.area && (
                  <span className="ml-1.5 inline-block rounded bg-linen px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-walnut">
                    {r.area}
                  </span>
                )}
              </td>
              <td className="text-[13px] text-ink-mute tabular-nums">{r.where || '—'}</td>
              <td>
                <span>{r.summary || '—'}</span>
                {r.plans && r.plans.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {r.plans.map((p, idx) => (
                      <span
                        key={p.id}
                        className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium ${
                          idx === 0 || (p.tag ?? '').includes('默认') || (p.tag ?? '').includes('主方案')
                            ? 'bg-walnut/10 text-walnut-deep border border-walnut/25'
                            : 'bg-paper text-ink-soft border border-sand'
                        }`}
                      >
                        <span>{p.label}</span>
                        {p.tag && <span className="text-[10px] opacity-80">· {p.tag}</span>}
                      </span>
                    ))}
                  </div>
                )}
                {r.pending && (
                  <span className="ml-2 inline-block rounded border border-dashed border-stone-400/70 bg-paper px-1.5 py-0.5 text-[11px] text-ink-mute">
                    细节待沟通确认
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** 11. 各空间功能与避坑对照表（三栏表格：左红框小户型图｜中希望解决的问题｜右淡陶土红底避坑清单） */
export function RoomList({
  rooms,
  files = [],
  edit,
  onChange,
}: {
  rooms: Room[];
  files?: PublicFileView[];
  edit?: boolean;
  onChange?: (r: Room[]) => void;
}) {
  const mapPlan = pickMapPlan(files);

  if (edit && onChange) {
    const set = (i: number, patch: Partial<Room>) => onChange(rooms.map((r, j) => (j === i ? { ...r, ...patch } : r)));
    const setBox = (ri: number, bi: number, patch: Partial<RoomMapBox>) => {
      const boxes = rooms[ri].mapBoxes ?? [];
      set(ri, { mapBoxes: boxes.map((b, j) => (j === bi ? { ...b, ...patch } : b)) });
    };
    const setPlan = (ri: number, pi: number, patch: Partial<RoomPlanOption>) => {
      const plans = rooms[ri].plans ?? [];
      set(ri, { plans: plans.map((p, j) => (j === pi ? { ...p, ...patch } : p)) });
    };
    const addPlan = (ri: number) => {
      const plans = rooms[ri].plans ?? [];
      set(ri, {
        plans: [
          ...plans,
          { id: uid('plan'), label: `备选方案 ${plans.length + 1}`, tag: '复尺备选', summary: '', points: [] },
        ],
      });
    };
    const removePlan = (ri: number, pi: number) => {
      const next = (rooms[ri].plans ?? []).filter((_, j) => j !== pi);
      set(ri, { plans: next.length > 0 ? next : undefined });
    };

    return (
      <div className="space-y-4">
        {rooms.map((r, i) => (
          <div key={r.id} id={`room-${r.id}`} className="card scroll-mt-20 space-y-3 p-4">
            <div className="grid gap-3 sm:grid-cols-[1.2fr_120px_1.2fr]">
              <TextField label="空间名称" value={r.name} onChange={(name) => set(i, { name })} />
              <TextField label="面积标签" value={r.area ?? ''} placeholder="如 10.7㎡" onChange={(area) => set(i, { area: area || undefined })} />
              <TextField label="位置与尺寸" value={r.where} onChange={(where) => set(i, { where })} />
            </div>
            <TextField label="定位与现状概述" multiline rows={2} value={r.summary} onChange={(summary) => set(i, { summary })} />

            {/* 并列方案对比编辑区（如主方案 B2 vs 远期可逆备选 A1） */}
            {r.plans && r.plans.length > 0 && (
              <div className="space-y-3 rounded-lg border border-sand bg-paper/75 p-3" data-room-plans-editor>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sand/80 pb-2">
                  <span className="text-[12.5px] font-semibold text-walnut-deep">
                    并列方案对比（主方案与可逆备选，共 {r.plans.length} 套）
                  </span>
                  <button type="button" className="btn py-1 text-xs" onClick={() => addPlan(i)}>
                    <Icon name="plus" className="h-3 w-3" /> 添加对比方案
                  </button>
                </div>
                <div className="grid gap-3 lg:grid-cols-2">
                  {r.plans.map((plan, pi) => (
                    <div
                      key={plan.id}
                      className={`space-y-2.5 rounded-lg border p-3 ${
                        pi === 0 || (plan.tag ?? '').includes('默认') || (plan.tag ?? '').includes('主方案')
                          ? 'border-walnut/30 bg-linen/40'
                          : 'border-sand bg-white'
                      }`}
                    >
                      <div className="grid gap-2 sm:grid-cols-[1fr_156px]">
                        <TextField
                          label={`方案 ${pi + 1} 名称`}
                          value={plan.label}
                          onChange={(label) => setPlan(i, pi, { label })}
                        />
                        <TextField
                          label="状态标签"
                          value={plan.tag ?? ''}
                          placeholder="如 当前默认"
                          onChange={(tag) => setPlan(i, pi, { tag: tag || undefined })}
                        />
                      </div>
                      <TextField
                        label="方案定位与可逆性概述"
                        multiline
                        rows={2}
                        value={plan.summary ?? ''}
                        onChange={(summary) => setPlan(i, pi, { summary: summary || undefined })}
                      />
                      <LinesField
                        label="方案落地细则"
                        rows={5}
                        value={plan.points}
                        onChange={(points) => setPlan(i, pi, { points })}
                      />
                      <div className="flex items-center justify-end gap-1 border-t border-sand/60 pt-1.5">
                        <button
                          type="button"
                          className="btn-ghost"
                          onClick={() => set(i, { plans: move(r.plans ?? [], pi, -1) })}
                          disabled={pi === 0}
                        >
                          <Icon name="up" className="h-3 w-3" /> 前移
                        </button>
                        <button
                          type="button"
                          className="btn-ghost"
                          onClick={() => set(i, { plans: move(r.plans ?? [], pi, 1) })}
                          disabled={pi === (r.plans?.length ?? 0) - 1}
                        >
                          <Icon name="down" className="h-3 w-3" /> 后移
                        </button>
                        <button type="button" className="btn-danger" onClick={() => removePlan(i, pi)}>
                          <Icon name="trash" className="h-3 w-3" /> 删除方案
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="grid gap-3 lg:grid-cols-2">
              <LinesField
                label={r.plans && r.plans.length > 0 ? '共用水电、验房与全屋联动要点' : '希望解决的具体问题'}
                rows={r.plans && r.plans.length > 0 ? 5 : 4}
                value={r.points}
                onChange={(points) => set(i, { points })}
              />
              <div className="rounded-lg border border-avoid-border bg-avoid-bg/70 p-3">
                <LinesField
                  label="重点规避（装修避坑项）"
                  rows={r.plans && r.plans.length > 0 ? 5 : 4}
                  value={r.avoid ?? []}
                  onChange={(avoid) => set(i, { avoid })}
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-4 rounded-lg border border-sand/80 bg-paper/70 px-3 py-2.5">
              <Toggle
                checked={!!r.pending}
                onChange={(pending) => set(i, { pending, pendingNote: pending ? r.pendingNote || '细节待与设计师当面沟通 / 现场复尺后确认。' : undefined })}
                label="内部细节留白（标“待确认”）"
              />
              {r.pending && (
                <input
                  className="field flex-1 min-w-[220px]"
                  value={r.pendingNote ?? ''}
                  placeholder="待确认说明"
                  onChange={(e) => set(i, { pendingNote: e.target.value })}
                />
              )}
            </div>

            {/* 户型红框坐标微调 */}
            <details className="rounded-lg border border-sand/70 bg-paper/50 px-3 py-2 text-xs">
              <summary className="cursor-pointer font-medium text-ink-mute">
                户型定位红框坐标（百分比 0–100，当前 {r.mapBoxes?.length ?? 0} 个框）
              </summary>
              <div className="mt-2.5 grid gap-3 sm:grid-cols-[160px_1fr]">
                <FloorPlanHighlight planFile={mapPlan} boxes={r.mapBoxes} roomName={r.name} area={r.area} />
                <div className="space-y-2">
                  {(r.mapBoxes ?? []).map((b, bi) => (
                    <div key={bi} className="grid grid-cols-5 items-center gap-1.5">
                      {(['x', 'y', 'w', 'h'] as const).map((k) => (
                        <label key={k} className="block">
                          <span className="text-[10px] uppercase text-ink-mute">{k}</span>
                          <input
                            type="number"
                            step="0.5"
                            min={0}
                            max={100}
                            className="field py-1 text-xs tabular-nums"
                            value={b[k]}
                            onChange={(e) => setBox(i, bi, { [k]: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })}
                          />
                        </label>
                      ))}
                      <button
                        type="button"
                        className="btn-danger mt-4 justify-self-end"
                        onClick={() => set(i, { mapBoxes: (r.mapBoxes ?? []).filter((_, j) => j !== bi) })}
                      >
                        <Icon name="close" className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    className="btn py-1 text-xs"
                    onClick={() => set(i, { mapBoxes: [...(r.mapBoxes ?? []), { x: 35, y: 35, w: 20, h: 20 }] })}
                  >
                    <Icon name="plus" className="h-3 w-3" /> 添加红框
                  </button>
                </div>
              </div>
            </details>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-sand/60 pt-2">
              <div>
                {(!r.plans || r.plans.length === 0) && (
                  <button type="button" className="btn-ghost" onClick={() => addPlan(i)}>
                    <Icon name="plus" className="h-3.5 w-3.5" /> 添加并列备选方案
                  </button>
                )}
              </div>
              <div className="flex items-center gap-1">
                <button type="button" className="btn-ghost" onClick={() => onChange(move(rooms, i, -1))} disabled={i === 0}>
                  <Icon name="up" className="h-3.5 w-3.5" /> 上移
                </button>
                <button type="button" className="btn-ghost" onClick={() => onChange(move(rooms, i, 1))} disabled={i === rooms.length - 1}>
                  <Icon name="down" className="h-3.5 w-3.5" /> 下移
                </button>
                <button type="button" className="btn-danger" onClick={() => onChange(rooms.filter((_, j) => j !== i))}>
                  <Icon name="trash" className="h-3.5 w-3.5" /> 删除
                </button>
              </div>
            </div>
          </div>
        ))}
        <button
          type="button"
          className="btn"
          onClick={() => onChange([...rooms, { id: uid('r'), name: '新空间', area: '', where: '', summary: '', points: [], avoid: [] }])}
        >
          <Icon name="plus" className="h-3.5 w-3.5" /> 加一个空间
        </button>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-sand bg-white">
      {/* 桌面端三栏表头 */}
      <div className="hidden border-b border-sand bg-linen/70 text-[12.5px] font-semibold text-ink-soft md:grid md:grid-cols-[224px_minmax(0,1.25fr)_minmax(0,0.9fr)]">
        <div className="border-r border-sand px-3.5 py-2.5">空间位置（原朝向定位）</div>
        <div className="border-r border-sand px-4 py-2.5">希望解决的具体问题</div>
        <div className="bg-avoid-bg/85 px-4 py-2.5 text-avoid-ink">重点规避（装修避坑清单）</div>
      </div>

      <div className="divide-y divide-sand">
        {rooms.map((r) => (
          <article
            key={r.id}
            id={`room-${r.id}`}
            className="scroll-mt-20 grid md:grid-cols-[224px_minmax(0,1.25fr)_minmax(0,0.9fr)]"
          >
            {/* 左栏：红框户型缩略图 + 空间名与面积 */}
            <div className="border-b border-sand/80 bg-paper/45 p-3.5 md:border-b-0 md:border-r md:border-sand">
              <div className="mb-2 flex items-baseline justify-between gap-2">
                <h4 className="text-[14.5px] font-semibold text-ink">{r.name}</h4>
                {r.area && (
                  <span className="shrink-0 rounded bg-white border border-sand px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-walnut">
                    {r.area}
                  </span>
                )}
              </div>
              <FloorPlanHighlight planFile={mapPlan} boxes={r.mapBoxes} roomName={r.name} area={r.area} />
              <TrialNote id={r.id} />
              {r.where && <div className="mt-2 text-[11.5px] leading-snug text-ink-mute tabular-nums">{r.where}</div>}
            </div>

            {/* 中栏：希望解决的具体问题（支持并列多方案对比） */}
            <div className="border-b border-sand/80 bg-white p-4 md:border-b-0 md:border-r md:border-sand">
              <div className="mb-1.5 text-[11.5px] font-semibold text-ink-mute md:hidden">希望解决的具体问题</div>
              {r.summary && <p className="text-[13.5px] font-medium leading-relaxed text-ink">{r.summary}</p>}
              {r.plans && r.plans.length > 0 && (
                <div className="mt-3 space-y-2.5" data-room-plans>
                  {r.plans.map((plan, pi) => {
                    const isDefault = pi === 0 || (plan.tag ?? '').includes('默认') || (plan.tag ?? '').includes('主方案');
                    return (
                      <div
                        key={plan.id}
                        className={`rounded-lg border p-3 ${
                          isDefault ? 'border-walnut/30 bg-linen/55' : 'border-sand bg-tint-warm/75'
                        }`}
                      >
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5 border-b border-sand/80 pb-1.5">
                          <span className="text-[13px] font-semibold text-ink">{plan.label}</span>
                          {plan.tag && (
                            <span
                              className={`shrink-0 rounded px-1.5 py-0.5 text-[10.5px] font-medium leading-tight ${
                                isDefault
                                  ? 'bg-walnut text-paper'
                                  : 'border border-walnut/35 bg-white text-walnut'
                              }`}
                            >
                              {plan.tag}
                            </span>
                          )}
                        </div>
                        {plan.summary && (
                          <p className="mb-2 text-[12.5px] leading-relaxed text-ink-soft">{plan.summary}</p>
                        )}
                        {plan.points.length > 0 && (
                          <ul className="space-y-1.5">
                            {plan.points.map((pt, pk) => (
                              <li key={pk} className="flex gap-2 text-[13px] leading-relaxed text-ink-soft">
                                <span
                                  className={`mt-2 h-1.5 w-1.5 shrink-0 rounded-full ${
                                    isDefault ? 'bg-walnut' : 'bg-walnut-light'
                                  }`}
                                />
                                <span>{pt}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
              {r.points.length > 0 && (
                <div className={r.plans && r.plans.length > 0 ? 'mt-3 border-t border-sand/80 pt-2.5' : r.summary ? 'mt-2.5' : ''}>
                  {r.plans && r.plans.length > 0 && (
                    <div className="mb-1.5 text-[12px] font-semibold text-walnut-deep">
                      水电预留、验房前置与全屋联动
                    </div>
                  )}
                  <ul className="space-y-1.5">
                    {r.points.map((p, k) => (
                      <li key={k} className="flex gap-2 text-[13.5px] leading-relaxed text-ink-soft">
                        <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-walnut-light" />
                        <span>{p}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {r.pending && (
                <div className="mt-3 rounded-lg border border-dashed border-stone-400/70 bg-paper px-3 py-2 text-[12.5px] leading-relaxed text-ink-mute">
                  <span className="mr-1.5 inline-block rounded bg-linen px-1.5 py-0.5 text-[11px] font-semibold text-walnut">待确认</span>
                  {r.pendingNote || '内部具体配置与细节待与设计师当面沟通 / 现场复尺后确认。'}
                </div>
              )}
            </div>

            {/* 右栏：极浅陶土红底避坑清单（桌面端与移动端均固定展示语义小标题头与“避坑”徽章，彻底消除歧义） */}
            <div className="bg-avoid-bg/85 p-4" data-room-avoid>
              <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-avoid-border/75 pb-1.5">
                <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-avoid-ink">
                  <span className="h-1.5 w-1.5 rounded-full bg-avoid-ink/80" />
                  重点规避（装修避坑项）
                </span>
                <span className="text-[10.5px] text-avoid-ink/70">切勿踩坑</span>
              </div>
              {r.avoid && r.avoid.length > 0 ? (
                <ul className="space-y-2">
                  {r.avoid.map((a, k) => (
                    <li key={k} className="flex items-start gap-2 text-[13px] leading-relaxed text-avoid-ink">
                      <span className="mt-[2px] shrink-0 rounded border border-avoid-border bg-white/95 px-1.5 py-[1px] text-[10.5px] font-semibold leading-tight text-avoid-ink">
                        避坑
                      </span>
                      <span>{a}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="text-[12.5px] text-avoid-ink/70">
                  {r.pending ? '待与设计师当面沟通 / 现场复尺后补充确认。' : '暂无额外避坑项。'}
                </div>
              )}
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
