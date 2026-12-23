import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import type { HubState } from '../shared/types';
import { STATE_FILENAME } from '../shared/constants';
import { applyLatestLayoutDecisions } from './migrations';

/** 原子写入：先写临时文件，再 rename 覆盖 */
export async function writeFileAtomic(file: string, data: string | Buffer): Promise<void> {
  await fsp.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
  const handle = await fsp.open(tmp, 'w');
  try {
    await handle.writeFile(data);
    await handle.sync();
  } finally {
    await handle.close();
  }
  await fsp.rename(tmp, file);
}

/** 保留结构，把字符串清空、列表清空；布尔、数字、null 保持默认 */
function blankLike<T>(value: T): T {
  if (typeof value === 'string') return '' as T;
  if (Array.isArray(value)) return [] as T;
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = blankLike(v);
    return out as T;
  }
  return value;
}

const OPTIONAL_ROOT_KEYS: (keyof HubState)[] = ['basics', 'occupancy', 'livingHabits', 'timeline', 'fitOutChecksAdded'];

export type ChangeHook = (state: HubState) => void | Promise<void>;

export class Store {
  private state!: HubState;
  private queue: Promise<unknown> = Promise.resolve();
  private hooks: ChangeHook[] = [];
  readonly file: string;

  constructor(
    readonly dataDir: string,
    private seed: () => HubState,
  ) {
    this.file = path.join(dataDir, STATE_FILENAME);
  }

  async init(): Promise<{ created: boolean }> {
    await fsp.mkdir(this.dataDir, { recursive: true });
    if (fs.existsSync(this.file)) {
      const raw = await fsp.readFile(this.file, 'utf8');
      const migrated = this.migrate(JSON.parse(raw) as Partial<HubState>);
      const { state, changed } = applyLatestLayoutDecisions(migrated);
      this.state = state;
      if (changed) {
        await writeFileAtomic(this.file, JSON.stringify(this.state, null, 2));
      }
      return { created: false };
    }
    this.state = this.seed();
    await writeFileAtomic(this.file, JSON.stringify(this.state, null, 2));
    return { created: true };
  }

  /**
   * 补齐旧文件里缺的必需字段，不覆盖已有内容，也不向旧文件强行写入可选扩展字段。
   * 缺的字段只补“空”的默认值（空字符串、空列表），不会把示例数据混进已有的真实数据里。
   */
  private migrate(loaded: Partial<HubState>): HubState {
    const base = blankLike(this.seed());
    for (const k of OPTIONAL_ROOT_KEYS) {
      if (!(k in loaded)) delete base[k];
    }
    if (!loaded.house || !('deliveryHighlights' in loaded.house)) delete base.house.deliveryHighlights;
    if (!loaded.style || !('chipGroups' in loaded.style)) delete base.style.chipGroups;
    if (!loaded.style || !('references' in loaded.style)) delete base.style.references;
    const merged = { ...base, ...loaded } as HubState;
    merged.drive = { ...base.drive, ...(loaded.drive ?? {}) };
    merged.budget = { ...base.budget, ...(loaded.budget ?? {}) };
    merged.style = { ...base.style, ...(loaded.style ?? {}) };
    merged.house = { ...base.house, ...(loaded.house ?? {}) };
    merged.housePrivate = { ...base.housePrivate, ...(loaded.housePrivate ?? {}) };
    return merged;
  }

  onChange(hook: ChangeHook): void {
    this.hooks.push(hook);
  }

  get(): HubState {
    return this.state;
  }

  /** 串行执行修改并落盘。mutator 抛错时不写入 */
  update<T>(mutator: (draft: HubState) => T | Promise<T>, opts: { silent?: boolean; touch?: boolean } = {}): Promise<T> {
    const run = async () => {
      const draft = structuredClone(this.state);
      const result = await mutator(draft);
      if (opts.touch !== false) draft.updatedAt = new Date().toISOString();
      await writeFileAtomic(this.file, JSON.stringify(draft, null, 2));
      this.state = draft;
      if (!opts.silent) {
        for (const hook of this.hooks) {
          try {
            await hook(this.state);
          } catch (err) {
            console.error('[store] change hook failed', err);
          }
        }
      }
      return result;
    };
    const next = this.queue.then(run, run);
    this.queue = next.catch(() => undefined);
    return next;
  }
}
