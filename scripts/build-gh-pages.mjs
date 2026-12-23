#!/usr/bin/env node
/**
 * 构建 GitHub Pages 用的「真加密只读版」。
 *
 * 读取 DATA_DIR 里的 hub-state.json 和 uploads/，只挑装修公开内容（文字 + 图片），
 * 用 PBKDF2-HMAC-SHA256（310,000 次 + 随机 16 字节 salt）派生密钥，
 * 再用 AES-256-GCM（随机 12 字节 IV）整体加密成 payload.enc.json。
 *
 * 产物（默认 dist-pages/）：
 *   index.html         只有口令解锁界面和通用渲染代码，不含任何房屋内容
 *   payload.enc.json   { v, alg, kdf, iter, salt, iv, ct }，ct = 密文 + 16 字节 GCM tag
 *   .nojekyll          让 GitHub Pages 原样发布
 *
 * 浏览器输入口令后用 Web Crypto（crypto.subtle）在本地解密并渲染（意式极简暖白细线风 + 左侧目录一页六章）。
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { CONCEPT_RENDERS, CONCEPT_RENDERS_FOOTNOTE } from '../shared/concept-renders.mjs';
import { FLOORPLAN_3D_ROOMS, FLOORPLAN_3D_VIEWS, INTERIOR_CAMERA_VIEWS } from '../shared/floorplan3d-engine.mjs';
import { createFinancePlanSkeleton } from '../shared/finance-plan.mjs';
import { computeTimelineSchedule, createDefaultTimeline } from '../shared/timeline.mjs';
import { withFitOutChecks } from '../shared/fit-out.mjs';
import { encryptFinanceDoc, extractFinanceEnvelope } from './build-finance-page.mjs';
import {
  BUDGET_SUMMARY as SHOWROOM_BUDGET,
  ROOMS as SHOWROOM_ROOMS,
  STYLE_PALETTE as SHOWROOM_PALETTE,
  UI_COPY as SHOWROOM_UI_COPY,
} from '../showroom-src/data.js';
import { FLOORPLAN_DATA as SHOWROOM_FLOORPLAN } from '../showroom-src/floorplan-data.js';

export const PBKDF2_ITERATIONS = 310_000;
export const SALT_BYTES = 16;
export const IV_BYTES = 12;
export const DEFAULT_OUT = 'dist-pages';
export const DEFAULT_MAX_IMAGE_KB = 1500;
export const PAGE_TITLE = '装修资料查看';
export const STATE_FILENAME = 'hub-state.json';
export const PAYLOAD_FILENAME = 'payload.enc.json';
/** 仓库里公开的开发默认口令，不能用来加密 */
const PUBLIC_DEMO_PASSCODES = new Set(['demo-family-pass']);
/** 无论如何都不打包的分类（合同、付款凭证等） */
const NEVER_CATEGORIES = new Set(['01-合同与费用']);
/** 默认只打包公开分类；预算与报价默认私密 */
const PRIVATE_BY_DEFAULT_CATEGORIES = new Set(['05-预算与报价']);

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, '..');

// ---------------------------------------------------------------- 参数

const HELP = `用法：node scripts/build-gh-pages.mjs --data <数据目录> [--out dist-pages] [--repo owner/name] [--max-image-kb 1500] [--include-private] [--finance-data <私有JSON>]
口令通过 --passcode、PAGES_PASSCODE 或 EDITOR_PASSCODE 提供（推荐环境变量）；如同时提供 FINANCE_PRIVATE_DATA_PATH（或 --finance-data）与 FINANCE_PASSCODE，将实时加密生成 finance/index.html。`;

export function parseArgs(argv, env = process.env) {
  const flags = {};
  const booleans = new Set(['include-private', 'help']);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) throw new Error(`无法识别的参数：${a}`);
    const eq = a.indexOf('=');
    const name = eq > -1 ? a.slice(2, eq) : a.slice(2);
    if (booleans.has(name)) {
      flags[name] = eq > -1 ? a.slice(eq + 1) !== 'false' : true;
      continue;
    }
    if (!['data', 'out', 'passcode', 'repo', 'max-image-kb', 'finance-data'].includes(name)) throw new Error(`未知参数：--${name}`);
    const value = eq > -1 ? a.slice(eq + 1) : argv[++i];
    if (value === undefined || (eq === -1 && value.startsWith('--'))) throw new Error(`--${name} 需要一个值`);
    flags[name] = value;
  }
  const passcodeRaw = flags.passcode ?? (env.PAGES_PASSCODE || env.EDITOR_PASSCODE || '');
  const maxImageKb = flags['max-image-kb'] === undefined ? DEFAULT_MAX_IMAGE_KB : Number(flags['max-image-kb']);
  if (!Number.isFinite(maxImageKb) || maxImageKb < 0) throw new Error('--max-image-kb 必须是非负数字');
  const repo = (flags.repo ?? env.PAGES_REPO ?? '').trim();
  if (repo && !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) throw new Error('--repo 格式应为 owner/name');
  const financeDataPath = (flags['finance-data'] ?? env.FINANCE_PRIVATE_DATA_PATH ?? '').trim();
  const financePasscode = normalizePasscode(env.FINANCE_PASSCODE || '');
  return {
    help: !!flags.help,
    dataDir: flags.data ?? (env.DATA_DIR || ''),
    outDir: flags.out ?? DEFAULT_OUT,
    passcode: normalizePasscode(passcodeRaw),
    repo: repo || null,
    maxImageKb,
    includePrivate: !!flags['include-private'],
    financeDataPath: financeDataPath || null,
    financePasscode: financePasscode || null,
  };
}

/** 浏览器端同样会去掉首尾空白并做 NFC 规范化，保证两边派生出的密钥一致 */
export function normalizePasscode(s) {
  return String(s ?? '').normalize('NFC').trim();
}

// ---------------------------------------------------------------- 载荷

const str = (v) => (typeof v === 'string' ? v : v == null ? '' : String(v));
const arr = (v) => (Array.isArray(v) ? v : []);
const isPublic = (v) => v === 'public';

function resolveUpload(dataDir, key) {
  const root = path.resolve(dataDir, 'uploads');
  const full = path.resolve(root, str(key));
  if (full === root || !full.startsWith(root + path.sep)) return null;
  return full;
}

function copyChipGroup(g) {
  return {
    id: str(g.id),
    label: str(g.label),
    options: arr(g.options).map(str),
    selected: arr(g.selected).map(str),
  };
}

/**
 * 从 hub-state.json 逐字段白名单拷贝出要加密的内容。
 * housePrivate、privateMemo、shares、drive 不在白名单里，永远不会进入载荷。
 */
export function buildPayload(snapshot, dataDir, opts = {}) {
  const state = withFitOutChecks(snapshot);
  const includePrivate = !!opts.includePrivate;
  const maxBytes = Math.round((opts.maxImageKb ?? DEFAULT_MAX_IMAGE_KB) * 1024);
  const keep = (visibility) => includePrivate || isPublic(visibility);

  const house = state.house ?? {};
  const budget = state.budget ?? {};
  const style = state.style ?? {};

  const fileAllowed = (f) => {
    const cat = str(f.category);
    if (NEVER_CATEGORIES.has(cat)) return false;
    if (includePrivate) return true;
    return isPublic(f.visibility) && !PRIVATE_BY_DEFAULT_CATEGORIES.has(cat);
  };

  const stats = { images: 0, imageBytes: 0, skippedLarge: 0, skippedVideo: 0, unavailable: 0, otherFiles: 0, excludedFiles: 0 };
  const files = [];
  for (const f of arr(state.files)) {
    if (!f || !fileAllowed(f)) {
      stats.excludedFiles++;
      continue;
    }
    const mime = str(f.mime).toLowerCase();
    const entry = {
      id: str(f.id),
      category: str(f.category),
      name: str(f.name),
      note: str(f.note),
      mime,
      size: Number(f.size) || 0,
      createdAt: str(f.createdAt),
      kind: mime.startsWith('image/') ? 'image' : mime.startsWith('video/') ? 'video' : 'other',
      dataUrl: null,
      skipped: null,
    };
    if (entry.kind === 'video') {
      entry.skipped = 'video';
      stats.skippedVideo++;
    } else if (entry.kind === 'other') {
      entry.skipped = 'other';
      stats.otherFiles++;
    } else {
      const full = f.storage === 'gdrive' ? null : resolveUpload(dataDir, f.key);
      let st = null;
      try {
        st = full ? fs.statSync(full) : null;
      } catch {
        st = null;
      }
      if (!st || !st.isFile()) {
        entry.skipped = 'unavailable';
        stats.unavailable++;
      } else if (st.size > maxBytes) {
        entry.size = st.size;
        entry.skipped = 'too-large';
        stats.skippedLarge++;
      } else {
        const buf = fs.readFileSync(full);
        entry.size = buf.length;
        entry.dataUrl = `data:${mime};base64,${buf.toString('base64')}`;
        stats.images++;
        stats.imageBytes += buf.length;
      }
    }
    files.push(entry);
  }
  const embeddedIds = new Set(files.filter((f) => f.dataUrl).map((f) => f.id));

  const shareBudget = budget.shareWithDesigner !== false || includePrivate;
  const houseOut = {
    name: str(house.name),
    area: str(house.area),
    layout: str(house.layout),
    floor: str(house.floor),
    handover: str(house.handover),
    household: str(house.household),
    community: str(house.community),
    unit: str(house.unit),
    parking: str(house.parking),
  };
  if (Array.isArray(house.deliveryHighlights)) houseOut.deliveryHighlights = house.deliveryHighlights.map(str);

  const styleOut = {
    summary: str(style.summary),
    palette: arr(style.palette).map((s) => ({ name: str(s.name), hex: str(s.hex) })),
    materials: arr(style.materials).map(str),
    lighting: str(style.lighting),
    housework: arr(style.housework).map(str),
    catFriendly: arr(style.catFriendly).map(str),
  };
  if (Array.isArray(style.chipGroups)) styleOut.chipGroups = style.chipGroups.map(copyChipGroup);
  if (Array.isArray(style.references)) {
    styleOut.references = style.references.map((ref) => ({
      id: str(ref.id),
      title: str(ref.title),
      source: str(ref.source),
      url: str(ref.url),
      note: str(ref.note),
      tags: arr(ref.tags).map(str),
      fileId: ref.fileId && embeddedIds.has(ref.fileId) ? str(ref.fileId) : null,
    }));
  }

  const conceptRenders = [];
  for (const r of CONCEPT_RENDERS) {
    const imgPath = path.join(REPO_ROOT, 'public', 'renders', r.file);
    let dataUrl = null;
    try {
      const buf = fs.readFileSync(imgPath);
      dataUrl = `data:image/webp;base64,${buf.toString('base64')}`;
    } catch {
      dataUrl = null;
    }
    conceptRenders.push({
      id: r.id,
      cameraId: r.cameraId,
      cameraCode: r.cameraCode,
      featured: !!r.featured,
      tag: r.tag,
      title: r.title,
      caption: r.caption,
      dataUrl,
    });
  }

  const payload = {
    format: 'renovation-pages',
    v: 1,
    generatedAt: new Date().toISOString(),
    updatedAt: str(state.updatedAt),
    repo: opts.repo ?? null,
    includePrivate,
    house: houseOut,
    model3d: {
      views: FLOORPLAN_3D_VIEWS,
      rooms: FLOORPLAN_3D_ROOMS,
      cameras: INTERIOR_CAMERA_VIEWS,
    },
    conceptRenders,
    conceptRendersFootnote: CONCEPT_RENDERS_FOOTNOTE,
    people: arr(state.people).map((p) => {
      const out = { id: str(p.id), name: str(p.name), role: str(p.role), note: str(p.note) };
      if (Array.isArray(p.traits)) out.traits = p.traits.map((t) => ({ label: str(t.label), value: str(t.value) }));
      return out;
    }),
    schedule: arr(state.schedule).map((m) => ({ id: str(m.id), label: str(m.label), when: str(m.when), status: str(m.status), note: str(m.note) })),
    budget: shareBudget
      ? {
          target: str(budget.target),
          ceiling: str(budget.ceiling),
          note: str(budget.publicNote),
          ...(includePrivate
            ? {
                privateNote: str(budget.privateNote),
                lines: arr(budget.lines).map((l) => ({ id: str(l.id), label: str(l.label), amount: typeof l.amount === 'number' ? l.amount : null, note: str(l.note) })),
              }
            : {}),
        }
      : null,
    systems: arr(state.systems).map((s) => ({ id: str(s.id), label: str(s.label), included: !!s.included, note: str(s.note) })),
    rooms: arr(state.rooms).map((r) => {
      const out = { id: str(r.id), name: str(r.name), where: str(r.where), summary: str(r.summary), points: arr(r.points).map(str) };
      if (Array.isArray(r.plans)) {
        out.plans = r.plans.map((p) => {
          const item = { id: str(p.id), label: str(p.label), points: arr(p.points).map(str) };
          if (p.tag !== undefined) item.tag = str(p.tag);
          if (p.summary !== undefined) item.summary = str(p.summary);
          return item;
        });
      }
      if (r.area !== undefined) out.area = str(r.area);
      if (Array.isArray(r.avoid)) out.avoid = r.avoid.map(str);
      if (Array.isArray(r.mapBoxes)) {
        out.mapBoxes = r.mapBoxes.map((b) => ({ x: Number(b.x) || 0, y: Number(b.y) || 0, w: Number(b.w) || 0, h: Number(b.h) || 0 }));
      }
      if (r.pending !== undefined) out.pending = !!r.pending;
      if (r.pendingNote !== undefined) out.pendingNote = str(r.pendingNote);
      return out;
    }),
    style: styleOut,
    siteNotes: arr(state.siteNotes).map((n) => ({
      id: str(n.id),
      time: str(n.time),
      title: str(n.title),
      body: str(n.body),
      attention: !!n.attention,
      fileId: n.fileId && embeddedIds.has(n.fileId) ? str(n.fileId) : null,
    })),
    todos: arr(state.todos)
      .filter((t) => t && keep(t.visibility))
      .map((t) => ({ id: str(t.id), title: str(t.title), note: str(t.note), done: !!t.done })),
    records: arr(state.records)
      .filter((r) => r && keep(r.visibility))
      .map((r) => ({ id: str(r.id), date: str(r.date), kind: str(r.kind), title: str(r.title), body: str(r.body) })),
    files,
  };

  if (state.basics && typeof state.basics === 'object') {
    payload.basics = {
      propertyTypes: copyChipGroup(state.basics.propertyTypes ?? {}),
      usageTypes: copyChipGroup(state.basics.usageTypes ?? {}),
      renovationRules: arr(state.basics.renovationRules).map(str),
      budgetPriorities: arr(state.basics.budgetPriorities).map(str),
    };
  }
  if (Array.isArray(state.occupancy)) {
    payload.occupancy = state.occupancy.map((o) => ({ id: str(o.id), period: str(o.period), plan: str(o.plan), beds: str(o.beds) }));
  }
  if (Array.isArray(state.livingHabits)) {
    payload.livingHabits = state.livingHabits.map((h) => ({ id: str(h.id), category: str(h.category), items: arr(h.items).map(str) }));
  }

  const tlSrc = state.timeline && typeof state.timeline === 'object' && Array.isArray(state.timeline.phases) && state.timeline.phases.length > 0
    ? state.timeline
    : createDefaultTimeline();
  payload.timeline = {
    keyHandoverDate: str(tlSrc.keyHandoverDate),
    keyHandoverNote: str(tlSrc.keyHandoverNote),
    constructionStartDate: str(tlSrc.constructionStartDate),
    constructionStartNote: str(tlSrc.constructionStartNote),
    holidayBreak: {
      label: str(tlSrc.holidayBreak?.label),
      startDate: str(tlSrc.holidayBreak?.startDate),
      endDate: str(tlSrc.holidayBreak?.endDate),
      note: str(tlSrc.holidayBreak?.note),
    },
    leadAlerts: arr(tlSrc.leadAlerts).map((a) => ({
      id: str(a.id),
      ...(a.tag !== undefined ? { tag: str(a.tag) } : {}),
      title: str(a.title),
      detail: str(a.detail),
    })),
    phases: arr(tlSrc.phases).map((p) => ({
      id: str(p.id),
      order: Number(p.order) || 1,
      title: str(p.title),
      anchor: str(p.anchor || 'post-start'),
      durationDays: Number(p.durationDays) || 14,
      durationLabel: str(p.durationLabel),
      goal: str(p.goal),
      focus: str(p.focus),
      deliverable: str(p.deliverable),
      status: str(p.status || 'todo'),
      rainSensitive: !!p.rainSensitive,
      checklist: arr(p.checklist).map((item) => ({
        id: str(item.id),
        text: str(item.text),
        done: !!item.done,
      })),
      note: str(p.note),
    })),
  };

  return { payload, stats };
}

// ---------------------------------------------------------------- 加密

/** 与浏览器 crypto.subtle 完全互通：PBKDF2-SHA256 → AES-256-GCM，ct 末尾拼 16 字节 tag */
export function encryptPayload(plaintext, passcode, opts = {}) {
  const iter = opts.iterations ?? PBKDF2_ITERATIONS;
  const salt = opts.salt ? Buffer.from(opts.salt, 'base64') : crypto.randomBytes(SALT_BYTES);
  let iv = crypto.randomBytes(IV_BYTES);
  if (opts.avoidIv) {
    while (iv.toString('base64') === opts.avoidIv) iv = crypto.randomBytes(IV_BYTES);
  }
  const key = crypto.pbkdf2Sync(Buffer.from(normalizePasscode(passcode), 'utf8'), salt, iter, 32, 'sha256');
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([cipher.update(Buffer.from(plaintext, 'utf8')), cipher.final()]);
  const ct = Buffer.concat([body, cipher.getAuthTag()]);
  key.fill(0);
  return {
    v: 1,
    alg: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256',
    iter,
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    ct: ct.toString('base64'),
  };
}

/** Node 端解密（构建后自检用） */
export function decryptEnvelope(envelope, passcode) {
  const salt = Buffer.from(envelope.salt, 'base64');
  const iv = Buffer.from(envelope.iv, 'base64');
  const ct = Buffer.from(envelope.ct, 'base64');
  const key = crypto.pbkdf2Sync(Buffer.from(normalizePasscode(passcode), 'utf8'), salt, envelope.iter, 32, 'sha256');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(ct.subarray(ct.length - 16));
  const out = Buffer.concat([decipher.update(ct.subarray(0, ct.length - 16)), decipher.final()]);
  key.fill(0);
  return out.toString('utf8');
}

// ---------------------------------------------------------------- 样式（意式极简暖白细线风）

const CSS = `
:root{--paper:#FAF8F5;--linen:#F4F0EA;--sand:#E7E2DA;--ink:#1F1E1C;--soft:#3E3B37;--mute:#706A62;--stone:#A59E95;--walnut:#6E533E;--walnut-deep:#4F3A2A;--walnut-wash:#F2ECE4;--moss:#4D6652;--rust:#A64632;--avoid-bg:#FCF4F2;--avoid-bd:#F0DDD8;--avoid-ink:#8F3F2E;--tint-warm:#F7F4EE;--tint-stone:#F5F3EF;--tint-sage:#F3F5F1;--tint-clay:#F6F2EC;
--sans:"PingFang SC","Hiragino Sans GB","Noto Sans SC",-apple-system,BlinkMacSystemFont,"Microsoft YaHei",system-ui,sans-serif;--shadow:0 1px 2px rgba(31,30,28,.03)}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;scroll-behavior:smooth}
body{margin:0;background:var(--paper);color:var(--ink);font-family:var(--sans);font-size:14px;line-height:1.7;font-feature-settings:"tnum" 1;-webkit-font-smoothing:antialiased}
button{font:inherit;color:inherit;cursor:pointer}
img{max-width:100%;display:block}
.hidden{display:none!important}
.eyebrow{font-size:11px;font-weight:500;letter-spacing:.14em;color:var(--walnut);text-transform:uppercase}
/* 解锁界面 */
.lock{min-height:100vh;min-height:100dvh;display:flex;align-items:center;justify-content:center;padding:24px}
.lock-card{width:100%;max-width:360px;background:#fff;border:1px solid var(--sand);border-radius:16px;padding:28px;box-shadow:var(--shadow)}
.lock-mark{width:28px;height:2px;background:var(--walnut);margin-bottom:14px}
.lock h1{font-size:21px;font-weight:600;margin:4px 0 6px}
.lock p{margin:0 0 22px;color:var(--mute);font-size:13.5px}
.lock form{display:flex;flex-direction:column;gap:12px}
.lock input{width:100%;padding:11px 13px;border:1px solid var(--sand);border-radius:10px;background:#fff;font:inherit;font-size:16px;color:var(--ink);outline:none;letter-spacing:.06em}
.lock input:focus{border-color:var(--walnut)}
.btn-primary{padding:11px 14px;border:0;border-radius:10px;background:var(--ink);color:var(--paper);font-weight:500;letter-spacing:.1em}
.btn-primary[disabled]{opacity:.6;cursor:default}
.lock-msg{min-height:20px;font-size:12.5px;color:var(--rust);margin-top:4px}
/* 顶栏 */
.bar{position:sticky;top:0;z-index:40;height:52px;background:rgba(250,248,245,.95);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);border-bottom:1px solid var(--sand)}
.bar-in{height:100%;padding:0 16px;display:flex;align-items:center;justify-content:space-between;gap:10px}
.bar-l{display:flex;align-items:center;gap:8px;min-width:0}
.bar-title{font-size:14.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bar-r{display:flex;align-items:center;gap:8px;flex-shrink:0}
.icon-btn{width:32px;height:32px;border:1px solid var(--sand);border-radius:8px;background:#fff;display:inline-flex;align-items:center;justify-content:center;color:var(--soft);font-size:15px}
.icon-btn:hover{border-color:var(--stone);color:var(--ink)}
.btn{display:inline-flex;align-items:center;gap:5px;padding:6px 12px;border:1px solid var(--sand);border-radius:8px;background:#fff;font-size:12.5px;font-weight:500;color:var(--soft);text-decoration:none;white-space:nowrap}
.btn:hover{border-color:var(--stone);color:var(--ink)}
.btn-ink{background:var(--ink);border-color:var(--ink);color:var(--paper)}
.btn-ink:hover{background:var(--soft);color:#fff}
.btn-showroom{border-color:rgba(110,83,62,.38);background:var(--walnut-wash);color:var(--walnut-deep)}
.btn-showroom:hover{border-color:var(--walnut);background:var(--walnut);color:var(--paper)}
/* 主布局：左侧目录 + 右侧长卷 */
.shell{display:flex;min-height:calc(100vh - 52px)}
.toc{width:240px;flex-shrink:0;border-right:1px solid var(--sand);background:var(--paper)}
.toc-inner{position:sticky;top:52px;height:calc(100vh - 52px);overflow-y:auto;padding:12px 10px 24px}
.toc-head{padding:2px 8px 10px;border-bottom:1px solid var(--sand);margin-bottom:10px}
.toc-head small{font-size:11px;letter-spacing:.14em;color:var(--mute);display:block}
.toc-head b{font-size:13px;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px}
.toc-chap{display:block;width:100%;text-align:left;border:0;background:transparent;padding:5px 8px;border-radius:7px;font-size:12.5px;font-weight:600;color:var(--soft);margin-top:6px}
.toc-chap:hover,.toc-sub:hover{background:var(--linen);color:var(--ink)}
.toc-sub-list{margin:2px 0 4px 10px;padding-left:8px;border-left:1px solid var(--sand)}
.toc-sub{display:block;width:100%;text-align:left;border:0;background:transparent;padding:4px 8px;border-radius:6px;font-size:12px;color:var(--mute);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.toc-active{background:var(--walnut-wash)!important;color:var(--walnut-deep)!important;font-weight:600}
.toc-mask{position:fixed;inset:0;z-index:48;background:rgba(31,30,28,.35)}
.toc-drawer{position:fixed;top:0;bottom:0;left:0;z-index:49;width:270px;max-width:82vw;background:var(--paper);border-right:1px solid var(--sand);overflow-y:auto;padding:12px}
main{flex:1;min-width:0;max-width:980px;margin:0 auto;padding:24px 28px 64px}
/* 文档头与章节 */
.doc-head{border-bottom:1px solid var(--sand);padding-bottom:18px}
.doc-head h1{font-size:26px;font-weight:600;margin:6px 0 0;line-height:1.3}
.facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:1px;background:var(--sand);border:1px solid var(--sand);border-radius:12px;overflow:hidden;margin:14px 0 0}
.facts div{background:#fff;padding:10px 14px}
.facts dt{font-size:11px;color:var(--mute);margin:0}
.facts dd{margin:2px 0 0;font-size:13.5px;font-weight:500;color:var(--ink)}
.chap{padding-top:36px;scroll-margin-top:68px}
.chap-head{display:flex;align-items:baseline;gap:6px;border-bottom:1px solid var(--sand);padding-bottom:10px;margin-bottom:20px}
.chap-head h2{font-size:20px;font-weight:600;margin:0}
.chap-num{color:var(--walnut)}
.sub{margin-bottom:26px;scroll-margin-top:68px}
.sub-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin-bottom:12px}
.sub-head-l{display:flex;align-items:center;gap:8px}
.sub-num{display:inline-flex;align-items:center;justify-content:center;min-width:20px;height:20px;padding:0 5px;border-radius:5px;background:var(--linen);color:var(--walnut);font-size:11.5px;font-weight:600}
.sub-head h3{font-size:15.5px;font-weight:600;margin:0}
.card{background:#fff;border:1px solid var(--sand);border-radius:12px;padding:16px;box-shadow:var(--shadow)}
.two{display:grid;gap:14px;grid-template-columns:1fr}
@media(min-width:760px){.two{grid-template-columns:1fr 1fr}}
.three-plan{display:grid;gap:12px;grid-template-columns:1fr}
@media(min-width:900px){.three-plan{grid-template-columns:2fr 1fr}}
.plans-grid{display:grid;gap:12px;grid-template-columns:1fr}
@media(min-width:640px){.plans-grid.multi{grid-template-columns:1fr 1fr}}
.plan-card{border:1px solid var(--sand);border-radius:12px;background:#fff;overflow:hidden;display:flex;flex-direction:column}
.plan-card-h{display:flex;justify-content:space-between;padding:7px 12px;background:var(--linen);border-bottom:1px solid var(--sand);font-size:12px;font-weight:500}
.plan-card-b{border:0;background:#fff;padding:10px;flex:1;display:flex;align-items:center;justify-content:center;cursor:zoom-in}
.plan-card-b img{max-height:360px;object-fit:contain;margin:0 auto}
.plan-card-f{padding:8px 12px;border-top:1px solid var(--sand);font-size:12px;color:var(--mute)}
.boundary{border:1px solid var(--sand);border-radius:12px;background:var(--tint-warm);overflow:hidden}
.boundary-b{padding:14px;font-size:13px;color:var(--soft)}
.tint-warm{background:var(--tint-warm)}
.tint-stone{background:var(--tint-stone)}
.tint-sage{background:var(--tint-sage)}
.tint-clay{background:var(--tint-clay)}
.chips{display:flex;flex-wrap:wrap;gap:7px}
.chip{display:inline-flex;align-items:center;gap:5px;padding:4px 10px;border-radius:8px;border:1px solid var(--sand);background:#fff;font-size:12.5px;color:var(--mute)}
.chip.on{border-color:rgba(110,83,62,.45);background:var(--walnut-wash);color:var(--ink);font-weight:500}
.chip i{font-style:normal;display:inline-flex;width:14px;height:14px;align-items:center;justify-content:center;border-radius:3px;border:1px solid var(--sand);font-size:10px;background:#fff;color:transparent}
.chip.on i{border-color:var(--walnut);background:var(--walnut);color:#fff}
.doc-table{width:100%;border-collapse:collapse;font-size:13px;background:#fff}
.doc-table-wrap{border:1px solid var(--sand);border-radius:12px;overflow-x:auto;background:#fff}
.doc-table th{border:1px solid var(--sand);background:var(--linen);padding:9px 12px;text-align:left;font-size:12.5px;font-weight:600;color:var(--soft)}
.doc-table td{border:1px solid var(--sand);padding:10px 12px;vertical-align:top;color:var(--soft)}
ul.pts{margin:0;padding:0;list-style:none}
ul.pts li{position:relative;padding-left:14px;margin:4px 0;font-size:13px;line-height:1.65;color:var(--soft)}
ul.pts li::before{content:"";position:absolute;left:2px;top:.68em;width:4px;height:4px;border-radius:50%;background:var(--walnut)}
/* 三栏空间对照表 */
.room-tbl{border:1px solid var(--sand);border-radius:12px;overflow:hidden;background:#fff}
.room-head{display:none;border-bottom:1px solid var(--sand);background:var(--linen);font-size:12.5px;font-weight:600;color:var(--soft)}
.room-row{border-top:1px solid var(--sand)}
.room-row:first-of-type{border-top:0}
@media(min-width:760px){.room-head,.room-row{display:grid;grid-template-columns:220px 1.25fr .9fr}.room-head>div{padding:9px 14px;border-right:1px solid var(--sand)}.room-head>div:last-child{border-right:0;background:var(--avoid-bg);color:var(--avoid-ink)}}
.room-c1{padding:14px;background:rgba(250,248,245,.5);border-bottom:1px solid var(--sand)}
.room-c2{padding:14px;background:#fff;border-bottom:1px solid var(--sand)}
.room-c3{padding:14px;background:var(--avoid-bg);color:var(--avoid-ink)}
@media(min-width:760px){.room-c1,.room-c2{border-bottom:0;border-right:1px solid var(--sand)}}
.room-map{position:relative;border:1px solid var(--sand);border-radius:8px;overflow:hidden;background:#fff;padding:4px;cursor:zoom-in;width:100%}
.room-map-in{position:relative;width:100%}
.room-map svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.room-tag{display:inline-block;padding:1px 6px;border-radius:5px;border:1px solid var(--sand);background:#fff;font-size:11px;color:var(--walnut);font-weight:500}
.pending-box{margin-top:10px;padding:8px 10px;border:1px dashed var(--stone);border-radius:8px;background:var(--paper);font-size:12px;color:var(--mute)}
.plan-stack{margin-top:10px;display:flex;flex-direction:column;gap:9px}
.plan-card{border:1px solid var(--sand);border-radius:8px;padding:10px 11px;background:var(--tint-warm)}
.plan-card.is-def{border-color:rgba(110,83,62,.32);background:var(--linen)}
.plan-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px;padding-bottom:6px;margin-bottom:6px;border-bottom:1px solid var(--sand)}
.plan-head b{font-size:12.5px;color:var(--ink)}
.plan-badge{display:inline-block;padding:1px 6px;border-radius:4px;font-size:10.5px;font-weight:500;border:1px solid rgba(110,83,62,.35);background:#fff;color:var(--walnut)}
.plan-card.is-def .plan-badge{border-color:var(--walnut);background:var(--walnut);color:var(--paper)}
.plan-sum{margin:0 0 6px;font-size:12.5px;line-height:1.6;color:var(--soft)}
.plan-shared-head{margin-top:10px;padding-top:9px;border-top:1px solid var(--sand);margin-bottom:5px;font-size:12px;font-weight:600;color:var(--walnut-deep)}
.plan-pills{margin-top:5px;display:flex;flex-wrap:wrap;gap:5px}
.plan-pill{display:inline-block;padding:1px 6px;border-radius:4px;border:1px solid var(--sand);background:var(--paper);font-size:11px;color:var(--soft)}
.plan-pill.is-def{border-color:rgba(110,83,62,.28);background:var(--walnut-wash);color:var(--walnut-deep);font-weight:500}
.avoid-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding-bottom:6px;margin-bottom:9px;border-bottom:1px solid var(--avoid-bd);font-size:12px;font-weight:600;color:var(--avoid-ink)}
.avoid-head small{font-size:10.5px;font-weight:400;opacity:.72}
.avoid-list{margin:0;padding:0;list-style:none}
.avoid-list li{display:flex;align-items:flex-start;gap:7px;margin:6px 0;font-size:13px;line-height:1.6;color:var(--avoid-ink)}
.avoid-badge{flex:0 0 auto;margin-top:2px;padding:1px 5px;border-radius:4px;border:1px solid var(--avoid-bd);background:#fff;font-size:10.5px;font-weight:600;line-height:1.25;color:var(--avoid-ink)}
.gallery{display:grid;gap:10px;grid-template-columns:repeat(auto-fill,minmax(160px,1fr))}
.thumb{position:relative;border:1px solid var(--sand);border-radius:10px;overflow:hidden;background:var(--linen);aspect-ratio:4/3;padding:0;cursor:zoom-in}
.thumb img{width:100%;height:100%;object-fit:cover}
.thumb span{position:absolute;left:0;right:0;bottom:0;padding:14px 8px 5px;font-size:11.5px;color:#fff;text-align:left;background:linear-gradient(transparent,rgba(31,30,28,.65));white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.placeholder{display:flex;flex-direction:column;justify-content:center;gap:4px;padding:14px;border:1px dashed var(--stone);border-radius:10px;background:var(--linen);font-size:12.5px;color:var(--mute);aspect-ratio:4/3}
.swatches{display:grid;gap:8px;grid-template-columns:repeat(5,1fr);margin:12px 0}
.swatch{border:1px solid var(--sand);border-radius:8px;padding:6px;background:var(--paper)}
.swatch i{display:block;height:36px;border-radius:5px;border:1px solid rgba(0,0,0,.05)}
.swatch div{margin-top:5px;font-size:11.5px;font-weight:500}
.swatch small{display:block;color:var(--mute);font-size:10.5px}
.note-card{display:flex;gap:10px;padding:11px;border:1px solid var(--sand);border-radius:10px;background:var(--paper)}
.note-card.att{border-color:var(--avoid-bd);background:var(--avoid-bg)}
.note-card .mini{flex:none;width:76px;height:58px;border-radius:7px;overflow:hidden;border:1px solid var(--sand);padding:0;cursor:zoom-in}
.note-card .mini img{width:100%;height:100%;object-fit:cover}
.flag{display:inline-block;padding:1px 6px;border-radius:4px;border:1px solid var(--avoid-bd);background:#fff;color:var(--avoid-ink);font-size:11px;font-weight:500;margin-left:6px}
.step-pills{display:flex;flex-wrap:wrap;align-items:center;gap:5px;margin-bottom:10px}
.step-pill{padding:2px 8px;border-radius:6px;font-size:11.5px;font-weight:500;border:1px solid var(--sand);background:#fff;color:var(--mute)}
.step-pill.doing{background:var(--walnut);border-color:var(--walnut);color:#fff}
.step-pill.done{background:rgba(77,102,82,.14);border-color:transparent;color:var(--moss)}
.todo{display:flex;gap:8px;padding:8px 0;border-top:1px solid var(--sand);font-size:13.5px}
.todo:first-child{border-top:0}
.box{flex:none;width:16px;height:16px;margin-top:3px;border:1px solid var(--stone);border-radius:4px;display:flex;align-items:center;justify-content:center;font-size:10px;color:#fff}
.todo.done .box{background:var(--moss);border-color:var(--moss)}
.todo.done .t{color:var(--mute);text-decoration:line-through}
footer{margin-top:40px;padding-top:18px;border-top:1px solid var(--sand);font-size:12px;color:var(--mute)}
.toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:60;background:var(--ink);color:var(--paper);padding:9px 16px;border-radius:999px;font-size:13px}
.sheet{position:fixed;inset:0;z-index:55;background:rgba(31,30,28,.45);display:flex;align-items:center;justify-content:center;padding:16px}
.sheet-card{width:100%;max-width:640px;background:var(--paper);border-radius:14px;padding:16px}
.sheet-head{display:flex;align-items:center;justify-content:space-between;font-size:12.5px;color:var(--mute);margin-bottom:10px}
.sheet-text{width:100%;height:55vh;border:1px solid var(--sand);border-radius:10px;padding:12px;font:inherit;font-size:13px;background:#fff;color:var(--ink)}
.lb{position:fixed;inset:0;z-index:60;background:rgba(20,19,17,.96);display:flex;flex-direction:column}
.lb-stage{flex:1;min-height:0;display:flex;align-items:center;justify-content:center;padding:52px 12px 12px}
.lb-stage img{max-width:100%;max-height:100%;object-fit:contain}
.lb-cap{color:#E7E2DA;font-size:13px;text-align:center;padding:8px 48px 18px}
.lb-btn{position:absolute;border:0;background:rgba(250,248,245,.12);color:#FAF8F5;width:42px;height:42px;border-radius:50%;font-size:20px}
.lb-close{top:10px;right:12px}
.lb-prev{left:12px;top:50%;margin-top:-21px}
.lb-next{right:12px;top:50%;margin-top:-21px}
.lb-count{position:absolute;top:18px;left:18px;color:#A59E95;font-size:12px}
${fs.readFileSync(path.join(REPO_ROOT, 'shared/viewer.css'), 'utf8')}
.renders-grid{display:grid;gap:14px;grid-template-columns:1fr}
@media(min-width:680px){.renders-grid{grid-template-columns:1fr 1fr}}
@media(min-width:960px){.renders-grid{grid-template-columns:1fr 1fr 1fr}}
.render-card{border:1px solid var(--sand);border-radius:12px;background:#fff;overflow:hidden;display:flex;flex-direction:column;box-shadow:var(--shadow)}
.render-btn{position:relative;border:0;padding:0;background:var(--linen);aspect-ratio:16/9;width:100%;overflow:hidden;cursor:zoom-in}
.render-btn img{width:100%;height:100%;object-fit:cover}
.render-cam{position:absolute;left:8px;top:8px;padding:2px 7px;border-radius:6px;background:rgba(31,30,28,.82);color:var(--paper);font-size:11px;font-weight:600}
.render-tag{position:absolute;right:8px;top:8px;max-width:58%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:2px 7px;border-radius:6px;background:rgba(79,58,42,.82);color:var(--paper);font-size:10.5px;font-weight:500}
.render-cap{padding:12px 14px;display:flex;flex-direction:column;flex:1}
.render-cap h4{margin:0;font-size:14px;font-weight:600;color:var(--ink)}
.render-cap p{margin:6px 0 0;font-size:12px;line-height:1.6;color:var(--soft);flex:1}
.render-foot{margin-top:10px;padding-top:8px;border-top:1px solid var(--sand);display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11px;color:var(--mute)}
.render-jump{border:1px solid rgba(110,83,62,.5);background:var(--walnut-wash);color:var(--walnut-deep);border-radius:6px;padding:3px 8px;font-size:11.5px;font-weight:500}
.render-jump:hover{background:var(--walnut);color:#fff}
/* 装修时间计划表 */
.tl-bar{height:8px;width:100%;border-radius:999px;background:var(--linen);overflow:hidden;margin-top:12px}
.tl-bar i{display:block;height:100%;border-radius:999px;background:var(--walnut)}
.tl-dates{display:grid;gap:1px;background:var(--sand);border:1px solid var(--sand);border-radius:10px;overflow:hidden;margin-top:14px;grid-template-columns:1fr}
@media(min-width:680px){.tl-dates{grid-template-columns:1fr 1fr 1fr}}
.tl-dates>div{background:var(--paper);padding:10px 13px}
.tl-dates .tl-dl{font-size:11.5px;color:var(--mute)}
.tl-dates .tl-dv{margin-top:3px;font-size:15.5px;font-weight:600;color:var(--ink)}
.tl-dates .tl-dn{margin-top:3px;font-size:11.5px;color:var(--mute);line-height:1.45}
.tl-alerts{display:grid;gap:12px;margin-top:14px;grid-template-columns:1fr}
@media(min-width:680px){.tl-alerts{grid-template-columns:1fr 1fr}}
.tl-alert{border:1px solid var(--sand);border-radius:12px;padding:12px 14px;background:var(--tint-warm)}
.tl-alert.rain{border-color:var(--avoid-bd);background:var(--avoid-bg);color:var(--avoid-ink)}
.tl-alert-h{display:flex;align-items:center;justify-content:space-between;gap:8px}
.tl-alert-num{display:inline-flex;align-items:center;justify-content:center;min-width:22px;height:20px;padding:0 5px;border-radius:5px;border:1px solid var(--sand);background:#fff;font-size:11px;font-weight:600;color:var(--walnut)}
.tl-alert.rain .tl-alert-num{border-color:var(--avoid-bd);color:var(--avoid-ink)}
.tl-alert-tag{padding:1px 6px;border-radius:5px;border:1px solid var(--sand);background:#fff;font-size:10.5px;color:var(--walnut);font-weight:500}
.tl-alert.rain .tl-alert-tag{border-color:var(--avoid-bd);color:var(--avoid-ink)}
.tl-list{display:flex;flex-direction:column;gap:14px}
.tl-break{border:1px dashed rgba(110,83,62,.45);border-radius:12px;background:var(--walnut-wash);padding:10px 14px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;font-size:12.5px}
.tl-phase{border:1px solid var(--sand);border-radius:12px;background:#fff;overflow:hidden;box-shadow:var(--shadow)}
.tl-phase.doing{border-color:rgba(110,83,62,.5)}
.tl-phase-h{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;padding:11px 14px;background:var(--linen);border-bottom:1px solid var(--sand)}
.tl-phase.doing .tl-phase-h{background:var(--walnut-wash)}
.tl-phase-b{padding:13px 14px}
.tl-meta{display:grid;gap:10px;border:1px solid var(--sand);border-radius:9px;background:var(--tint-warm);padding:10px 12px;font-size:12.5px;margin-bottom:11px;grid-template-columns:1fr}
@media(min-width:680px){.tl-meta{grid-template-columns:1fr 1fr 1fr}}
.tl-meta small{display:block;font-size:11px;color:var(--mute);margin-bottom:2px}
.tl-rain-badge{display:inline-flex;align-items:center;gap:4px;padding:2px 7px;border-radius:6px;border:1px solid var(--avoid-bd);background:var(--avoid-bg);color:var(--avoid-ink);font-size:11px;font-weight:500}
.tl-st{display:inline-flex;align-items:center;padding:2px 8px;border-radius:6px;border:1px solid var(--sand);background:#fff;color:var(--mute);font-size:11.5px;font-weight:500}
.tl-st.doing{background:var(--walnut);border-color:var(--walnut);color:#fff}
.tl-st.done{background:rgba(77,102,82,.14);border-color:transparent;color:var(--moss)}
.tl-st.verify{background:var(--avoid-bg);border-color:var(--avoid-bd);color:var(--avoid-ink)}
.tl-chk{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}
.tl-chk li{display:flex;align-items:flex-start;gap:8px;font-size:13px;color:var(--soft);line-height:1.55}
.tl-chk li.done{color:var(--mute);text-decoration:line-through}
.tl-note{margin-top:10px;padding:8px 11px;border-left:2px solid var(--walnut);border-radius:6px;background:var(--paper);font-size:12.5px;color:var(--soft)}
@media(max-width:960px){.toc{display:none}main{padding:18px 16px 56px}.btn .lg{display:none}.swatches{grid-template-columns:repeat(3,1fr)}}
@media print{.bar,.toc,.toc-mask,.toc-drawer{display:none!important}body{background:#fff}main{max-width:none;padding:0}}
`;

/**
 * 浏览器端代码。整个函数原样（toString）内联进 index.html，
 * 运行时只从 ./payload.enc.json 取密文，页面本身不含任何房屋内容。
 * 所有内容都用 textContent / 节点构造写入，不拼 innerHTML。
 */
/* eslint-disable */
function clientApp() {
  'use strict';
  var PAYLOAD_URL = './payload.enc.json';
  var KEY_STORE = 'renovation-pages:key:v1';
  var SVG_NS = 'http://www.w3.org/2000/svg';
  var appEl = document.getElementById('app');
  var lockEl = document.getElementById('lock');
  var form = document.getElementById('lock-form');
  var input = document.getElementById('lock-input');
  var submit = document.getElementById('lock-submit');
  var msg = document.getElementById('lock-msg');
  var envelopePromise = null;
  var data = null;
  var fp3dCtrl = null;

  var HOUSE_FIELDS = [
    ['area', '面积'], ['layout', '格局'], ['floor', '楼层'], ['handover', '交付现状'], ['household', '常住成员'],
    ['community', '小区'], ['unit', '楼栋房号'], ['parking', '车位'],
  ];
  var CORE = { area: 1, layout: 1, floor: 1, handover: 1, household: 1 };
  var PLAN_CATEGORY = '02-户型与复尺';
  var SITE_CATEGORY = '03-现场与验房实拍';

  var TOC = [
    { id: 'sec-house', label: '一、房屋介绍', children: [{ id: 'sec-plans', label: '1. 户型平面图与尺寸' }, { id: 'sec-site', label: '2. 毛坯实拍与验房要点' }] },
    { id: 'sec-basics', label: '二、装修基本情况', children: [{ id: 'sec-property', label: '3. 房屋属性与用途' }, { id: 'sec-schedule', label: '4. 时间节点与当前阶段' }, { id: 'sec-budget', label: '5. 总预算与机电硬口径' }, { id: 'sec-rules', label: '6. 改造底线与预算优先级' }] },
    { id: 'sec-people', label: '三、居住人口与生活画像', children: [{ id: 'sec-members', label: '7. 常驻成员' }, { id: 'sec-occupancy', label: '8. 未来用房动态考虑' }] },
    { id: 'sec-layout', label: '四、全屋功能布局', children: [{ id: 'sec-model-3d', label: '9. 3D 看房' }, { id: 'sec-habits', label: '10. 高频生活诉求' }, { id: 'sec-zones', label: '11. 各空间功能定位' }, { id: 'sec-rooms', label: '12. 各空间功能与避坑对照表' }] },
    { id: 'sec-style', label: '五、风格、材质与软装诉求', children: [{ id: 'sec-preferences', label: '13. 偏好勾选卡' }, { id: 'sec-renders', label: '14. 空间意向效果图' }, { id: 'sec-references', label: '15. 落地实景参考' }] },
    { id: 'sec-timeline', label: '六、装修时间计划表', children: [{ id: 'sec-timeline-overview', label: '16. 进度总览与前置卡点' }, { id: 'sec-timeline-phases', label: '17. 八阶段执行时间轴' }] },
    { id: 'sec-appendix', label: '七、附录：进展与资料', children: [{ id: 'sec-todos', label: '18. 验房与筹备待办清单' }, { id: 'sec-files', label: '19. 图纸与资料柜' }] },
  ];

  function b64ToBytes(s) {
    var bin = atob(s);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function bytesToB64(bytes) {
    var bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }
  function store(op, value) {
    try {
      if (op === 'get') return sessionStorage.getItem(KEY_STORE);
      if (op === 'set') sessionStorage.setItem(KEY_STORE, value);
      if (op === 'del') sessionStorage.removeItem(KEY_STORE);
    } catch (e) {}
    return null;
  }

  function loadEnvelope() {
    if (!envelopePromise) {
      envelopePromise = fetch(PAYLOAD_URL, { cache: 'no-cache', credentials: 'same-origin' })
        .then(function (r) { if (!r.ok) throw new Error('fetch'); return r.json(); })
        .then(function (env) {
          if (!env || env.v !== 1 || env.alg !== 'AES-256-GCM' || env.kdf !== 'PBKDF2-SHA256' || typeof env.iter !== 'number' || env.iter < 100000 || env.iter > 10000000) throw new Error('format');
          return env;
        });
      envelopePromise.catch(function () { envelopePromise = null; });
    }
    return envelopePromise;
  }

  async function deriveKey(passcode, env) {
    var base = await crypto.subtle.importKey('raw', new TextEncoder().encode(passcode), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: b64ToBytes(env.salt), iterations: env.iter, hash: 'SHA-256' },
      base,
      { name: 'AES-GCM', length: 256 },
      true,
      ['decrypt'],
    );
  }

  async function decryptWith(key, env) {
    var plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64ToBytes(env.iv) }, key, b64ToBytes(env.ct));
    var obj = JSON.parse(new TextDecoder().decode(plain));
    if (!obj || obj.format !== 'renovation-pages') throw new Error('format');
    return obj;
  }

  function setBusy(busy, text) {
    submit.disabled = busy;
    input.disabled = busy;
    submit.textContent = busy ? '正在解锁…' : '查看';
    msg.textContent = text || '';
  }

  async function unlock(passcode) {
    if (!window.crypto || !crypto.subtle) {
      msg.textContent = '当前浏览器不支持本地解密，请使用 https 链接或系统浏览器打开。';
      return;
    }
    setBusy(true);
    var env;
    try { env = await loadEnvelope(); } catch (e) { setBusy(false, '资料加载失败，请稍后重试。'); return; }
    try {
      var key = await deriveKey(passcode, env);
      var obj = await decryptWith(key, env);
      var raw = new Uint8Array(await crypto.subtle.exportKey('raw', key));
      store('set', JSON.stringify({ salt: env.salt, key: bytesToB64(raw) }));
      setBusy(false);
      input.value = '';
      show(obj);
    } catch (e) {
      setBusy(false, '口令不对，请再试一次。');
      input.select();
    }
  }

  async function tryResume() {
    var saved = store('get');
    if (!saved || !window.crypto || !crypto.subtle) return false;
    try {
      var s = JSON.parse(saved);
      var env = await loadEnvelope();
      if (s.salt !== env.salt) throw new Error('stale');
      var key = await crypto.subtle.importKey('raw', b64ToBytes(s.key), { name: 'AES-GCM' }, false, ['decrypt']);
      show(await decryptWith(key, env));
      return true;
    } catch (e) {
      store('del');
      return false;
    }
  }

  function lock() {
    store('del');
    data = null;
    if (fp3dCtrl) { fp3dCtrl.destroy(); fp3dCtrl = null; }
    closeLightbox();
    document.querySelectorAll('.sheet,.toast,.toc-mask,.toc-drawer').forEach(function (el) { el.remove(); });
    appEl.replaceChildren();
    appEl.classList.add('hidden');
    lockEl.classList.remove('hidden');
    window.scrollTo(0, 0);
    input.focus();
  }

  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) {
      for (var k in attrs) {
        var v = attrs[k];
        if (v === null || v === undefined || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = v;
        else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
        else el.setAttribute(k, v);
      }
    }
    for (var i = 2; i < arguments.length; i++) append(el, arguments[i]);
    return el;
  }
  function append(el, c) {
    if (c === null || c === undefined || c === false || c === '') return;
    if (Array.isArray(c)) { c.forEach(function (x) { append(el, x); }); return; }
    el.append(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
  }
  function safeImg(dataUrl, alt) {
    var img = document.createElement('img');
    if (typeof dataUrl === 'string' && /^data:image\/[a-z0-9.+-]+;base64,/i.test(dataUrl)) img.src = dataUrl;
    img.alt = alt || '';
    img.loading = 'lazy';
    img.decoding = 'async';
    return img;
  }
  function filled(s) { return typeof s === 'string' && s.trim().length > 0; }
  function stripExt(name) { return String(name || '').replace(/\.[a-z0-9]{2,5}$/i, ''); }
  function caption(f) { return [stripExt(f.name), f.note].filter(filled).join(' · '); }
  function pts(items) {
    var list = (items || []).filter(filled);
    if (!list.length) return null;
    return h('ul', { class: 'pts' }, list.map(function (t) { return h('li', { text: t }); }));
  }
  function chips(group) {
    var sel = group.selected || [];
    return h('div', { class: 'chips' }, (group.options || []).map(function (opt) {
      var on = sel.indexOf(opt) > -1;
      return h('span', { class: 'chip' + (on ? ' on' : '') }, h('i', { text: '✓' }), opt);
    }));
  }
  function chapter(id, num, title, body) {
    return h('section', { id: id, class: 'chap' },
      h('div', { class: 'chap-head' }, h('h2', null, h('span', { class: 'chap-num', text: num }), title)),
      body);
  }
  function sub(id, num, title, body, aside) {
    return h('div', { id: id, class: 'sub' },
      h('div', { class: 'sub-head' },
        h('div', { class: 'sub-head-l' }, h('span', { class: 'sub-num', text: num }), h('h3', { text: title })),
        aside || null),
      body);
  }
  function skippedText(f) {
    if (f.skipped === 'video') return '实拍视频体积较大，请在主站播放';
    if (f.skipped === 'too-large') return '图片较大，未打包进本页，请在主站查看';
    if (f.skipped === 'unavailable') return '文件不在本地目录，请在主站查看';
    return '请在主站查看';
  }
  function placeholder(f) {
    return h('div', { class: 'placeholder' }, h('strong', { text: stripExt(f.name) }), h('span', { text: skippedText(f) }));
  }

  var lb = null;
  function openLightbox(items, index) {
    if (!items.length) return;
    closeLightbox();
    var i = index || 0;
    var stage = h('div', { class: 'lb-stage' });
    var cap = h('div', { class: 'lb-cap' });
    var count = h('div', { class: 'lb-count' });
    function render() {
      var it = items[i];
      stage.replaceChildren(safeImg(it.dataUrl, caption(it)));
      cap.textContent = caption(it);
      count.textContent = items.length > 1 ? (i + 1) + ' / ' + items.length : '';
    }
    function go(d) { i = (i + d + items.length) % items.length; render(); }
    var root = h('div', { class: 'lb', role: 'dialog', 'aria-modal': 'true' },
      count, stage, cap,
      h('button', { class: 'lb-btn lb-close', type: 'button', 'aria-label': '关闭', text: '×', onclick: closeLightbox }),
      items.length > 1 ? h('button', { class: 'lb-btn lb-prev', type: 'button', 'aria-label': '上一张', text: '‹', onclick: function (e) { e.stopPropagation(); go(-1); } }) : null,
      items.length > 1 ? h('button', { class: 'lb-btn lb-next', type: 'button', 'aria-label': '下一张', text: '›', onclick: function (e) { e.stopPropagation(); go(1); } }) : null,
    );
    stage.addEventListener('click', function (e) { if (e.target === stage) closeLightbox(); });
    function onKey(e) {
      if (e.key === 'Escape') closeLightbox();
      else if (e.key === 'ArrowLeft') go(-1);
      else if (e.key === 'ArrowRight') go(1);
    }
    window.addEventListener('keydown', onKey);
    var prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.body.appendChild(root);
    lb = { root: root, onKey: onKey, prevOverflow: prevOverflow };
    render();
  }
  function closeLightbox() {
    if (!lb) return;
    window.removeEventListener('keydown', lb.onKey);
    document.body.style.overflow = lb.prevOverflow;
    lb.root.remove();
    lb = null;
  }
  function thumb(f, list, index) {
    return h('button', { class: 'thumb', type: 'button', onclick: function () { openLightbox(list, index); } }, safeImg(f.dataUrl, stripExt(f.name)), h('span', { text: stripExt(f.name) }));
  }
  function gallery(files) {
    var imgs = files.filter(function (f) { return f.dataUrl; });
    return h('div', { class: 'gallery' }, files.map(function (f) { return f.dataUrl ? thumb(f, imgs, imgs.indexOf(f)) : placeholder(f); }));
  }

  function mapThumb(planFile, boxes, roomName) {
    if (!planFile || !planFile.dataUrl) return null;
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 100 100');
    svg.setAttribute('preserveAspectRatio', 'none');
    (boxes || []).forEach(function (b) {
      var rect = document.createElementNS(SVG_NS, 'rect');
      rect.setAttribute('x', String(b.x));
      rect.setAttribute('y', String(b.y));
      rect.setAttribute('width', String(b.w));
      rect.setAttribute('height', String(b.h));
      rect.setAttribute('rx', '0.8');
      rect.setAttribute('fill', 'rgba(200, 75, 49, 0.14)');
      rect.setAttribute('stroke', '#C84B31');
      rect.setAttribute('stroke-width', '1.15');
      rect.setAttribute('vector-effect', 'non-scaling-stroke');
      svg.appendChild(rect);
    });
    return h('button', {
      class: 'room-map',
      type: 'button',
      'aria-label': '查看 ' + roomName + ' 户型定位',
      onclick: function () { openLightbox([planFile], 0); },
    }, h('div', { class: 'room-map-in' }, safeImg(planFile.dataUrl, roomName), svg));
  }

  function toast(text) {
    var t = h('div', { class: 'toast', role: 'status', text: text });
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 2500);
  }
  async function copyText(text) {
    try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; } } catch (e) {}
    var ta = h('textarea', { readonly: '' });
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    ta.remove();
    return ok;
  }
  function showCopySheet(text) {
    var ta = h('textarea', { class: 'sheet-text', readonly: '' });
    ta.value = text;
    var root = h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true' },
      h('div', { class: 'sheet-card' },
        h('div', { class: 'sheet-head' }, h('span', { text: '请长按全选下方文本复制' }), h('button', { class: 'btn', type: 'button', text: '关闭', onclick: function () { root.remove(); } })),
        ta));
    root.addEventListener('click', function (e) { if (e.target === root) root.remove(); });
    document.body.appendChild(root);
    ta.focus(); ta.select();
  }
  function line(s) { return String(s || '').replace(/\s*\n+\s*/g, ' ').trim(); }
  function briefText(d) {
    var hs = d.house, out = [];
    out.push('【' + [hs.name, hs.area].filter(filled).join('（') + (filled(hs.area) && filled(hs.name) ? '）' : '') + '装修需求】');
    out.push('');
    var basics = [hs.community, hs.unit, hs.floor, hs.layout, hs.handover, hs.parking].map(line).filter(Boolean);
    if (basics.length) out.push(basics.join('，') + '。');
    if (d.people.length) out.push('住的人：' + d.people.map(function (p) { return p.name + (filled(p.role) ? '（' + p.role + '）' : ''); }).join('、') + '。');
    if (d.budget) { out.push(''); out.push('预算：' + [d.budget.target, d.budget.ceiling].filter(filled).join('，') + '。' + line(d.budget.note)); }
    var sys = d.systems.filter(function (s) { return s.included; });
    if (sys.length) {
      out.push(''); out.push('要做的系统：');
      sys.forEach(function (s, i) { out.push((i + 1) + '. ' + s.label + (filled(s.note) ? '：' + line(s.note) : '')); });
    }
    if (d.rooms.length) {
      out.push(''); out.push('各个房间：');
      d.rooms.forEach(function (r) {
        out.push('· ' + r.name + (filled(r.area) ? '（' + r.area + '）' : '') + (filled(r.summary) ? '：' + line(r.summary) : ''));
        (r.plans || []).forEach(function (pl) {
          out.push('  * ' + line(pl.label) + (filled(pl.tag) ? '（' + line(pl.tag) + '）' : '') + (filled(pl.summary) ? '：' + line(pl.summary) : ''));
          (pl.points || []).filter(filled).forEach(function (p) { out.push('    - ' + line(p)); });
        });
        (r.points || []).filter(filled).forEach(function (p) { out.push('  - ' + line(p)); });
        if (r.avoid && r.avoid.length) out.push('  - 避坑：' + r.avoid.map(line).join('；'));
      });
    }
    var st = d.style;
    out.push('');
    if (filled(st.summary)) out.push('风格：' + line(st.summary));
    if (filled(st.lighting)) out.push('灯光：' + line(st.lighting));
    if (st.housework.length) out.push('家务：' + st.housework.map(line).join('；'));
    if (st.catFriendly.length) out.push('宠物：' + st.catFriendly.map(line).join('；'));
    return out.join('\n');
  }

  function show(d) {
    data = d;
    d.people = d.people || []; d.schedule = d.schedule || []; d.systems = d.systems || []; d.rooms = d.rooms || [];
    d.siteNotes = d.siteNotes || []; d.todos = d.todos || []; d.records = d.records || []; d.files = d.files || [];
    d.style = d.style || {}; ['palette', 'materials', 'housework', 'catFriendly'].forEach(function (k) { d.style[k] = d.style[k] || []; });
    d.house = d.house || {};

    var hs = d.house;
    var files = d.files;
    var plans = files.filter(function (f) { return f.category === PLAN_CATEGORY && f.kind === 'image'; });
    var official = plans.find(function (f) { return /官方|原图|开发商/i.test(f.name + f.note); }) || plans[0];
    var measured = plans.length > 1 ? (plans.find(function (f) { return f !== official && /尺寸|实测|面积|链家/i.test(f.name + f.note); }) || plans.find(function (f) { return f !== official; })) : null;
    var orderedPlans = official && measured ? [official, measured].concat(plans.filter(function (f) { return f !== official && f !== measured; })) : plans;
    var mapPlan = measured || official;
    var siteImgs = files.filter(function (f) { return f.category === SITE_CATEGORY && f.kind === 'image'; });
    var videos = files.filter(function (f) { return f.kind === 'video'; });
    var byId = {};
    files.forEach(function (f) { byId[f.id] = f; });
    var siteList = siteImgs.filter(function (f) { return f.dataUrl; });

    var tocVisible = true;
    var tocAside = null;
    var tocButtons = {};

    function jumpTo(id) {
      var el = document.getElementById(id);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    function buildTocBody(onPick) {
      var wrap = h('div', null,
        h('div', { class: 'toc-head' }, h('small', { text: '目录大纲' }), h('b', { text: hs.name || '装修资料' })));
      TOC.forEach(function (c) {
        var cb = h('button', { class: 'toc-chap', type: 'button', text: c.label, onclick: function () { jumpTo(c.id); if (onPick) onPick(); } });
        if (!onPick) tocButtons[c.id] = cb;
        wrap.appendChild(cb);
        var list = h('div', { class: 'toc-sub-list' });
        c.children.forEach(function (s) {
          var sb = h('button', { class: 'toc-sub', type: 'button', text: s.label, onclick: function () { jumpTo(s.id); if (onPick) onPick(); } });
          if (!onPick) tocButtons[s.id] = sb;
          list.appendChild(sb);
        });
        wrap.appendChild(list);
      });
      return wrap;
    }

    function openMobileToc() {
      var mask = h('div', { class: 'toc-mask', onclick: closeDrawer });
      var drawer = h('div', { class: 'toc-drawer' }, buildTocBody(closeDrawer));
      function closeDrawer() { mask.remove(); drawer.remove(); }
      document.body.appendChild(mask);
      document.body.appendChild(drawer);
    }

    var actions = [
      h('a', { class: 'btn btn-showroom', href: './showroom/', title: '进入 720° 全景展厅' }, '720°', h('span', { class: 'lg', text: ' 全景展厅' }), ' ↗'),
      h('button', { class: 'btn btn-ink', type: 'button', onclick: async function () {
        var text = briefText(data);
        if (await copyText(text)) toast('纯文本需求书已复制');
        else showCopySheet(text);
      } }, '复制', h('span', { class: 'lg', text: '需求书' })),
      h('button', { class: 'btn', type: 'button', onclick: function () { window.print(); } }, '打印'),
    ];
    if (typeof d.repo === 'string' && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(d.repo)) {
      actions.push(h('a', { class: 'btn', href: 'https://github.com/' + d.repo + '/issues/new/choose', target: '_blank', rel: 'noopener noreferrer' }, '提意见'));
    }
    actions.push(h('button', { class: 'btn', type: 'button', onclick: lock }, '锁定'));

    var bar = h('header', { class: 'bar' },
      h('div', { class: 'bar-in' },
        h('div', { class: 'bar-l' },
          h('button', {
            class: 'icon-btn',
            type: 'button',
            'aria-label': '切换目录',
            text: '☰',
            onclick: function () {
              if (window.innerWidth > 960) {
                tocVisible = !tocVisible;
                if (tocAside) tocAside.classList.toggle('hidden', !tocVisible);
              } else openMobileToc();
            },
          }),
          h('div', { class: 'bar-title', text: hs.name || '装修资料' })),
        h('div', { class: 'bar-r' }, actions)));

    // 文档头
    var facts = HOUSE_FIELDS.filter(function (f) { return CORE[f[0]] ? true : filled(hs[f[0]]); })
      .map(function (f) { return h('div', null, h('dt', { text: f[1] }), h('dd', { text: filled(hs[f[0]]) ? hs[f[0]] : '—' })); });
    var docHead = h('div', { class: 'doc-head' },
      h('div', { class: 'eyebrow', text: '装修需求与资料总控 · 只读' }),
      h('h1', { text: hs.name || '家庭装修协同站' }),
      h('dl', { class: 'facts' }, facts));

    var parts = [docHead];

    // 一、房屋介绍
    var planImgs = orderedPlans.filter(function (f) { return f.dataUrl; });
    var plansCol = h('div', { class: 'plans-grid' + (orderedPlans.length > 1 ? ' multi' : '') },
      orderedPlans.map(function (f) {
        var tag = f === official ? '官方户型图' : f === measured ? '带尺寸实测图' : '户型图纸';
        return h('div', { class: 'plan-card' },
          h('div', { class: 'plan-card-h' }, h('span', { text: tag }), h('span', { text: '点击放大', class: 'mute' })),
          f.dataUrl
            ? h('button', { class: 'plan-card-b', type: 'button', onclick: function () { openLightbox(planImgs, planImgs.indexOf(f)); } }, safeImg(f.dataUrl, stripExt(f.name)))
            : placeholder(f),
          h('div', { class: 'plan-card-f', text: caption(f) }));
      }));
    var highlights = Array.isArray(hs.deliveryHighlights) && hs.deliveryHighlights.length
      ? hs.deliveryHighlights
      : [hs.floor + ' · ' + hs.layout + ' · ' + hs.handover, '施工与定制前须以原竣工图及现场激光复尺为准'];
    var boundaryCol = h('div', { class: 'boundary' },
      h('div', { class: 'plan-card-h' }, h('span', { text: '交付现状与复尺说明' })),
      h('div', { class: 'boundary-b' }, pts(highlights)));

    var siteBody = [];
    if (siteImgs.length || videos.length) siteBody.push(gallery(videos.concat(siteImgs)));
    if (d.siteNotes.length) {
      siteBody.push(h('div', { class: 'two', style: 'margin-top:12px' }, d.siteNotes.map(function (n) {
        var f = n.fileId ? byId[n.fileId] : null;
        var mini = f && f.dataUrl ? h('button', { class: 'mini', type: 'button', onclick: function () {
          var list = siteList.indexOf(f) > -1 ? siteList : [f];
          openLightbox(list, list.indexOf(f));
        } }, safeImg(f.dataUrl, stripExt(f.name))) : null;
        return h('div', { class: 'note-card' + (n.attention ? ' att' : '') },
          h('div', { style: 'flex:1;min-width:0' },
            h('div', { style: 'font-size:11.5px;color:var(--walnut)' }, n.time || '', n.attention ? h('span', { class: 'flag', text: '重点复检' }) : null),
            h('div', { style: 'font-weight:600;margin-top:2px', text: n.title }),
            filled(n.body) ? h('div', { style: 'font-size:12.5px;color:var(--soft);margin-top:3px', text: n.body }) : null),
          mini);
      })));
    }
    parts.push(chapter('sec-house', '一、', '房屋介绍', [
      sub('sec-plans', '1', '户型平面图与尺寸', h('div', { class: 'three-plan' }, plansCol, boundaryCol)),
      siteBody.length ? sub('sec-site', '2', '毛坯实拍与验房要点', siteBody) : null,
    ]));

    // 二、装修基本情况（2×2 浅底卡片网格）
    var bas = d.basics || {
      propertyTypes: { label: '房屋属性', options: ['毛坯新房', '精装新房', '二手房'], selected: ['毛坯新房'] },
      usageTypes: { label: '装修用途', options: ['长期自住', '短期过渡', '家人居住'], selected: ['长期自住'] },
      renovationRules: ['保持公区通透采光，不依据营销图判断承重墙'],
      budgetPriorities: ['环保与隐蔽工程', '机电舒适系统', '空间布局与动线', '高频储物与家务自动化', '材质与灯光质感', '品牌溢价'],
    };
    var card3 = h('article', { id: 'sec-property', class: 'card tint-warm' },
      h('div', { class: 'sub-head' }, h('span', { class: 'sub-num', text: '3' }), h('h3', { text: '房屋属性与用途' })),
      h('div', { style: 'font-size:12px;color:var(--mute);margin-bottom:6px', text: bas.propertyTypes.label }),
      chips(bas.propertyTypes),
      h('div', { style: 'font-size:12px;color:var(--mute);margin:12px 0 6px', text: bas.usageTypes.label }),
      chips(bas.usageTypes));

    var actIdx = d.schedule.findIndex(function (m) { return m.status === 'doing'; });
    if (actIdx < 0) actIdx = d.schedule.findIndex(function (m) { return m.status === 'todo'; });
    var card4 = h('article', { id: 'sec-schedule', class: 'card tint-stone' },
      h('div', { class: 'sub-head' }, h('span', { class: 'sub-num', text: '4' }), h('h3', { text: '时间节点与当前阶段' })),
      h('div', { class: 'step-pills' }, d.schedule.map(function (m, i) {
        return h('span', { class: 'step-pill ' + (i === actIdx ? 'doing' : m.status === 'done' ? 'done' : ''), text: (m.status === 'done' ? '✓ ' : '') + m.label });
      })),
      h('ul', { class: 'pts' }, d.schedule.map(function (m) {
        return h('li', null, h('b', { text: m.label }), filled(m.when) ? '（' + m.when + '）' : '', filled(m.note) ? '：' + m.note : '');
      })));

    var card5Body = [];
    if (d.budget) {
      card5Body.push(h('div', { style: 'font-size:18px;font-weight:600', text: d.budget.target || '待定' }));
      if (filled(d.budget.ceiling)) card5Body.push(h('div', { style: 'font-size:12.5px;color:var(--walnut);margin-top:2px', text: d.budget.ceiling }));
      if (filled(d.budget.note)) card5Body.push(h('p', { style: 'font-size:13px;color:var(--soft);margin:6px 0 10px', text: d.budget.note }));
    }
    if (d.systems.length) {
      card5Body.push(h('ul', { class: 'pts' }, d.systems.map(function (s) {
        return h('li', null, h('b', { text: (s.included ? '✓ ' : '— ') + s.label }), filled(s.note) ? '：' + s.note : '');
      })));
    }
    var card5 = h('article', { id: 'sec-budget', class: 'card tint-sage' },
      h('div', { class: 'sub-head' }, h('span', { class: 'sub-num', text: '5' }), h('h3', { text: '总预算与机电硬口径' })),
      card5Body,
      h('div', { style: 'margin-top:12px' }, h('a', { class: 'btn', href: './finance/', text: '装修资金与还款安排 →' })));

    var card6 = h('article', { id: 'sec-rules', class: 'card tint-clay' },
      h('div', { class: 'sub-head' }, h('span', { class: 'sub-num', text: '6' }), h('h3', { text: '改造底线与预算优先级' })),
      h('div', { style: 'font-size:12px;color:var(--mute);margin-bottom:4px', text: '改造底线' }),
      pts(bas.renovationRules),
      h('div', { style: 'font-size:12px;color:var(--mute);margin:10px 0 4px', text: '投入优先级' }),
      h('ol', { style: 'margin:0;padding-left:18px;font-size:13px;color:var(--soft)' }, (bas.budgetPriorities || []).map(function (p) { return h('li', { text: p }); })));

    var budgetLinesTable = d.budget && Array.isArray(d.budget.lines) && d.budget.lines.length
      ? h('div', { class: 'doc-table-wrap', style: 'margin-top:14px' },
        h('table', { class: 'doc-table' },
          h('thead', null, h('tr', null, h('th', { text: '分项' }), h('th', { text: '金额（万元）', style: 'text-align:right;width:120px' }), h('th', { text: '备注' }))),
          h('tbody', null, d.budget.lines.map(function (l) {
            return h('tr', null, h('td', { text: l.label }), h('td', { style: 'text-align:right', text: typeof l.amount === 'number' ? String(l.amount) : '待定' }), h('td', { text: l.note || '—' }));
          }))))
      : null;

    parts.push(chapter('sec-basics', '二、', '装修基本情况', [h('div', { class: 'two' }, card3, card4, card5, card6), budgetLinesTable]));

    // 三、居住人口与生活画像
    var peopleGrid = h('div', { class: 'two' }, d.people.map(function (p, idx) {
      return h('div', { class: 'card' + (idx % 2 === 0 ? ' tint-warm' : '') },
        h('div', null, h('b', { style: 'font-size:15px', text: p.name }), filled(p.role) ? h('span', { class: 'room-tag', style: 'margin-left:8px', text: p.role }) : null),
        filled(p.note) ? h('p', { style: 'margin:8px 0 0;font-size:13.5px;color:var(--soft)', text: p.note }) : null,
        Array.isArray(p.traits) && p.traits.length ? h('ul', { class: 'pts', style: 'margin-top:8px' }, p.traits.map(function (t) { return h('li', { text: t.label + '：' + t.value }); })) : null);
    }));
    var occ = Array.isArray(d.occupancy) && d.occupancy.length ? d.occupancy : null;
    var occTable = occ ? h('div', { class: 'doc-table-wrap' },
      h('table', { class: 'doc-table' },
        h('thead', null, h('tr', null, h('th', { text: '时间阶段' }), occ.map(function (o) { return h('th', { text: o.period }); }))),
        h('tbody', null,
          h('tr', null, h('td', { text: '用房考虑', style: 'font-weight:600' }), occ.map(function (o) { return h('td', { text: o.plan }); })),
          h('tr', null, h('td', { text: '用床 / 留宿', style: 'font-weight:600' }), occ.map(function (o) { return h('td', { text: o.beds }); }))))) : null;
    parts.push(chapter('sec-people', '三、', '居住人口与生活画像', [
      sub('sec-members', '7', '常驻成员', peopleGrid),
      occTable ? sub('sec-occupancy', '8', '未来用房动态考虑', occTable) : null,
    ]));

    // 四、全屋功能布局
    if (fp3dCtrl) { fp3dCtrl.destroy(); fp3dCtrl = null; }
    var model3dBlock = null;
    var mountModel3d = null;
    var focusCameraFn = null;
    var rendersAll = Array.isArray(d.conceptRenders) ? d.conceptRenders.filter(function (r) { return r && r.dataUrl; }) : [];
    var rendersLb = rendersAll.map(function (r) { return { dataUrl: r.dataUrl, name: (r.cameraCode ? '📷 机位 ' + r.cameraCode + ' · ' : '') + r.title, note: r.caption }; });
    if (d.model3d && Array.isArray(d.model3d.views) && Array.isArray(d.model3d.rooms) && typeof window.__mountViewer === 'function') {
      model3dBlock = h('div', { role: 'region', 'aria-label': '交互式 3D 户型示意模型' });
      focusCameraFn = function (camId) {
        jumpTo('sec-model-3d');
        window.dispatchEvent(new CustomEvent('fp3d-focus-camera', { detail: { cameraId: camId } }));
      };
      mountModel3d = function () {
        if (!model3dBlock.isConnected) return;
        var images = rendersAll.map(function (r) {
          return { cameraId: r.cameraId, title: r.title, url: safeImg(r.dataUrl, r.title).getAttribute('src') || '' };
        });
        fp3dCtrl = window.__mountViewer(model3dBlock, images, function (index) {
          openLightbox(rendersLb, index);
        }, d.model3d);
      };
    }

    var hab = Array.isArray(d.livingHabits) && d.livingHabits.length ? d.livingHabits : null;
    var habTable = hab ? h('div', { class: 'doc-table-wrap' },
      h('table', { class: 'doc-table' },
        h('thead', null, h('tr', null, h('th', { text: '生活维度', style: 'width:150px' }), h('th', { text: '高频诉求与落地要点' }))),
        h('tbody', null, hab.map(function (it) { return h('tr', null, h('td', { text: it.category, style: 'font-weight:600' }), h('td', null, pts(it.items))); })))) : null;

    var zonesTable = h('div', { class: 'doc-table-wrap' },
      h('table', { class: 'doc-table' },
        h('thead', null, h('tr', null, h('th', { text: '空间', style: 'width:180px' }), h('th', { text: '位置与面积', style: 'width:200px' }), h('th', { text: '核心定位' }))),
        h('tbody', null, d.rooms.map(function (r) {
          var hasPlans = Array.isArray(r.plans) && r.plans.length > 0;
          return h('tr', null,
            h('td', null, h('b', { text: r.name }), filled(r.area) ? h('span', { class: 'room-tag', style: 'margin-left:6px', text: r.area }) : null),
            h('td', { text: r.where || '—' }),
            h('td', null,
              h('div', { text: r.summary || '—' }),
              hasPlans ? h('div', { class: 'plan-pills' }, r.plans.map(function (pl, pi) {
                var isDef = pi === 0 || (pl.tag || '').indexOf('默认') !== -1 || (pl.tag || '').indexOf('主方案') !== -1;
                return h('span', { class: 'plan-pill' + (isDef ? ' is-def' : ''), text: pl.label + (filled(pl.tag) ? ' · ' + pl.tag : '') });
              })) : null));
        }))));

    var roomsTbl = h('div', { class: 'room-tbl' },
      h('div', { class: 'room-head' }, h('div', { text: '空间位置（原朝向定位）' }), h('div', { text: '希望解决的具体问题' }), h('div', { text: '重点规避（装修避坑清单）' })),
      d.rooms.map(function (r) {
        var hasPlans = Array.isArray(r.plans) && r.plans.length > 0;
        var trial = model3dBlock && d.model3d.rooms.find(function (room) { return room.documentRoomId === r.id; });
        var trialNote = trial ? h('aside', { class: 'plan-card', style: 'margin:10px 0;font-size:12px' },
          h('b', { text: (trial.id === 'ensuite' ? '主卫试排' : '模型试排') + ' · 待复尺' }),
          h('p', { text: trial.note }),
          h('button', { class: 'btn', type: 'button', onclick: function () {
            window.dispatchEvent(new CustomEvent('fp3d-focus-room', { detail: { roomId: trial.id } }));
          } }, '去 3D 试用 ↗')) : null;
        return h('article', { class: 'room-row', id: 'room-' + r.id },
          h('div', { class: 'room-c1' },
            h('div', { style: 'display:flex;justify-content:space-between;align-items:baseline;gap:6px;margin-bottom:8px' },
              h('b', { style: 'font-size:14px', text: r.name }),
              filled(r.area) ? h('span', { class: 'room-tag', text: r.area }) : null),
            mapThumb(mapPlan, r.mapBoxes, r.name), trialNote,
            filled(r.where) ? h('div', { style: 'margin-top:6px;font-size:11.5px;color:var(--mute)', text: r.where }) : null),
          h('div', { class: 'room-c2' },
            filled(r.summary) ? h('div', { style: 'font-weight:500;margin-bottom:6px;color:var(--ink)', text: r.summary }) : null,
            hasPlans ? h('div', { class: 'plan-stack' }, r.plans.map(function (pl, pi) {
              var isDef = pi === 0 || (pl.tag || '').indexOf('默认') !== -1 || (pl.tag || '').indexOf('主方案') !== -1;
              return h('div', { class: 'plan-card' + (isDef ? ' is-def' : '') },
                h('div', { class: 'plan-head' },
                  h('b', { text: pl.label }),
                  filled(pl.tag) ? h('span', { class: 'plan-badge', text: pl.tag }) : null),
                filled(pl.summary) ? h('p', { class: 'plan-sum', text: pl.summary }) : null,
                pts(pl.points));
            })) : null,
            hasPlans && Array.isArray(r.points) && r.points.length ? h('div', { class: 'plan-shared-head', text: '水电预留、验房前置与全屋联动' }) : null,
            pts(r.points),
            r.pending ? h('div', { class: 'pending-box', text: '待确认：' + (r.pendingNote || '待与设计师当面沟通 / 现场复尺后确认。') }) : null),
          h('div', { class: 'room-c3' },
            h('div', { class: 'avoid-head' }, h('span', { text: '重点规避（装修避坑项）' }), h('small', { text: '切勿踩坑' })),
            Array.isArray(r.avoid) && r.avoid.length
              ? h('ul', { class: 'avoid-list' }, r.avoid.map(function (a) { return h('li', null, h('span', { class: 'avoid-badge', text: '避坑' }), h('span', { text: a })); }))
              : h('div', { style: 'font-size:12.5px;opacity:.75', text: r.pending ? '待与设计师当面沟通 / 现场复尺后补充确认。' : '暂无额外避坑项。' })));
      }));

    parts.push(chapter('sec-layout', '四、', '全屋功能布局', [
      model3dBlock
        ? sub(
          'sec-model-3d',
          '9',
          '3D 看房',
          model3dBlock,
          h('a', { class: 'btn btn-showroom', href: './showroom/', text: '720° 全景展厅 ↗' }),
        )
        : null,
      habTable ? sub('sec-habits', '10', '高频生活诉求', habTable) : null,
      sub('sec-zones', '11', '各空间功能定位', zonesTable),
      sub('sec-rooms', '12', '各空间功能与避坑对照表', roomsTbl),
    ]));

    // 五、风格、材质与软装诉求
    var st = d.style;
    var styleParts = [];
    if (Array.isArray(st.chipGroups) && st.chipGroups.length) {
      styleParts.push(h('div', { class: 'card', style: 'padding:0;overflow:hidden;margin-bottom:14px' }, st.chipGroups.map(function (g, gi) {
        return h('div', { style: 'padding:11px 16px;' + (gi ? 'border-top:1px solid var(--sand)' : '') },
          h('div', { style: 'font-size:12px;font-weight:600;color:var(--mute);margin-bottom:6px', text: g.label }),
          chips(g));
      })));
    }
    var swatches = st.palette.length ? h('div', { class: 'swatches' }, st.palette.map(function (s) {
      var chip = h('i');
      if (/^#[0-9a-f]{3,8}$/i.test(s.hex || '')) chip.style.backgroundColor = s.hex;
      return h('div', { class: 'swatch' }, chip, h('div', null, s.name, h('small', { text: s.hex })));
    })) : null;
    styleParts.push(h('div', { class: 'two' },
      h('div', { class: 'card' },
        filled(st.summary) ? h('p', { style: 'margin:0;color:var(--ink)', text: st.summary }) : null,
        swatches,
        filled(st.lighting) ? h('p', { style: 'font-size:13px;color:var(--soft);margin:8px 0 0' }, h('b', { text: '灯光：' }), st.lighting) : null),
      h('div', { class: 'card' },
        st.materials.length ? h('div', null, h('div', { style: 'font-size:12px;font-weight:600;color:var(--mute);margin-bottom:4px', text: '材质落地要点' }), pts(st.materials)) : null,
        st.housework.length ? h('div', { style: 'margin-top:10px' }, h('div', { style: 'font-size:12px;font-weight:600;color:var(--mute);margin-bottom:4px', text: '家务自动化' }), pts(st.housework)) : null,
        st.catFriendly.length ? h('div', { style: 'margin-top:10px' }, h('div', { style: 'font-size:12px;font-weight:600;color:var(--mute);margin-bottom:4px', text: '宠物友好' }), pts(st.catFriendly)) : null)));

    var rendersBlock = rendersAll.length
      ? h('div', null,
        h('div', { class: 'renders-grid' }, rendersAll.map(function (r, idx) {
          return h('figure', { class: 'render-card', style: 'margin:0' },
            h('button', {
              class: 'render-btn',
              type: 'button',
              'aria-label': '放大查看：' + r.title,
              onclick: function () { openLightbox(rendersLb, idx); },
            },
              safeImg(r.dataUrl, r.title),
              filled(r.cameraCode) ? h('span', { class: 'render-cam', text: '📷 机位 ' + r.cameraCode }) : null,
              filled(r.tag) ? h('span', { class: 'render-tag', text: r.tag }) : null),
            h('figcaption', { class: 'render-cap' },
              h('h4', { text: r.title }),
              filled(r.caption) ? h('p', { text: r.caption }) : null,
              filled(r.cameraId) && focusCameraFn
                ? h('div', { class: 'render-foot' },
                  h('span', { text: '同源 3D 机位 · ' + r.cameraId }),
                  h('button', {
                    type: 'button',
                    class: 'render-jump',
                    text: '在 3D 中定位机位 ↗',
                    onclick: function () { focusCameraFn(r.cameraId); },
                  }))
                : null));
        })),
        filled(d.conceptRendersFootnote) ? h('p', { style: 'margin:10px 0 0;font-size:12px;color:var(--mute)', text: d.conceptRendersFootnote }) : null)
      : null;

    var refList = Array.isArray(st.references) && st.references.length
      ? h('div', { class: 'two' }, st.references.map(function (ref) {
        return h('article', { class: 'card' },
          h('div', { style: 'font-size:11.5px;color:var(--mute)', text: ref.source || '实景参考' }),
          h('div', { style: 'font-weight:600;margin-top:3px', text: ref.title }),
          filled(ref.note) ? h('p', { style: 'font-size:12.5px;color:var(--soft);margin:6px 0 0', text: ref.note }) : null);
      }))
      : null;

    parts.push(chapter('sec-style', '五、', '风格、材质与软装诉求', [
      sub('sec-preferences', '13', '偏好勾选卡', styleParts),
      rendersBlock ? sub('sec-renders', '14', '空间意向效果图', rendersBlock) : null,
      refList ? sub('sec-references', '15', '落地实景参考', refList) : null,
    ]));

    // 六、装修时间计划表
    var TL_STATUS = { todo: '未开始', doing: '进行中', done: '已完成', verify: '待核实' };
    if (d.timeline && Array.isArray(d.timeline.phases) && d.timeline.phases.length && typeof window.__computeTimelineSchedule === 'function') {
      var tl = d.timeline;
      var tlComp = window.__computeTimelineSchedule(tl);
      var tlOverview = h('div', null,
        h('div', { class: 'card' },
          h('div', { style: 'display:flex;flex-wrap:wrap;justify-content:space-between;gap:10px;align-items:flex-start' },
            h('div', null,
              h('div', { class: 'eyebrow', text: '当前推进阶段' }),
              h('div', { style: 'margin-top:4px;display:flex;flex-wrap:wrap;align-items:center;gap:8px' },
                h('b', { style: 'font-size:16px', text: tlComp.currentPhaseTitle }),
                h('span', { class: 'tl-st ' + tlComp.currentPhaseStatus, text: TL_STATUS[tlComp.currentPhaseStatus] || '未开始' }))),
            h('div', { style: 'text-align:right' },
              h('div', { style: 'font-size:13px;font-weight:600;color:var(--walnut-deep)', text: '已完成 ' + tlComp.doneItems + ' / ' + tlComp.totalItems + ' 项' }),
              h('div', { style: 'font-size:12px;color:var(--mute)', text: '总进度 ' + tlComp.progressPercent + '% · 完结阶段 ' + tlComp.completedPhases + ' / ' + tlComp.totalPhases }))),
          h('div', { class: 'tl-bar' }, h('i', { style: 'width:' + Math.max(tlComp.progressPercent, tlComp.doneItems > 0 ? 3 : 0) + '%' })),
          h('div', { class: 'tl-dates' },
            h('div', null,
              h('div', { class: 'tl-dl', text: '预计拿钥匙日期' }),
              h('div', { class: 'tl-dv', text: tlComp.keyHandoverLabel }),
              filled(tl.keyHandoverNote) ? h('div', { class: 'tl-dn', text: tl.keyHandoverNote }) : null),
            h('div', null,
              h('div', { class: 'tl-dl', text: '计划正式开工日期' }),
              h('div', { class: 'tl-dv', style: 'color:var(--walnut-deep)', text: tlComp.constructionStartLabel }),
              filled(tl.constructionStartNote) ? h('div', { class: 'tl-dn', text: tl.constructionStartNote }) : null),
            h('div', { style: 'background:var(--tint-warm)' },
              h('div', { class: 'tl-dl', text: '预计入住目标' }),
              h('div', { class: 'tl-dv', text: tlComp.estimatedMoveInLabel }),
              h('div', { class: 'tl-dn', text: '顺推收官约 ' + tlComp.estimatedMoveInDate.replace(/-/g, '.') })))),
        Array.isArray(tl.leadAlerts) && tl.leadAlerts.length
          ? h('div', { class: 'tl-alerts' }, tl.leadAlerts.map(function (al, ai) {
            var isRain = ai === 3 || al.id === 'alert-rain';
            return h('article', { class: 'tl-alert' + (isRain ? ' rain' : '') },
              h('div', { class: 'tl-alert-h' },
                h('div', { style: 'display:flex;align-items:center;gap:7px' },
                  h('span', { class: 'tl-alert-num', text: '0' + (ai + 1) }),
                  h('b', { style: 'font-size:13.5px', text: al.title })),
                filled(al.tag) ? h('span', { class: 'tl-alert-tag', text: al.tag }) : null),
              h('p', { style: 'margin:7px 0 0;font-size:12.5px;line-height:1.6', text: al.detail }));
          }))
          : null);

      var tlPhaseNodes = [];
      tlComp.phases.forEach(function (ph, pi) {
        if (ph.anchor === 'post-start' && (pi === 0 || tlComp.phases[pi - 1].anchor !== 'post-start') && tl.holidayBreak) {
          tlPhaseNodes.push(h('div', { class: 'tl-break' },
            h('div', { style: 'display:flex;align-items:center;gap:8px;flex-wrap:wrap' },
              h('b', { style: 'color:var(--walnut-deep)', text: tl.holidayBreak.label || '春节停工窗' }),
              h('span', { style: 'font-weight:600;color:var(--walnut-deep)', text: tlComp.holidayBreakRangeLabel })),
            h('span', { style: 'color:var(--soft)', text: tl.holidayBreak.note || '' })));
        }
        tlPhaseNodes.push(h('article', { class: 'tl-phase' + (ph.status === 'doing' ? ' doing' : '') },
          h('div', { class: 'tl-phase-h' },
            h('div', null,
              h('div', null,
                h('span', { style: 'font-size:11.5px;font-weight:600;color:var(--walnut);margin-right:6px', text: '阶段 ' + ph.order }),
                h('b', { style: 'font-size:14.5px', text: ph.title })),
              h('div', { style: 'font-size:12px;color:var(--mute);margin-top:2px' },
                h('span', { style: 'font-weight:600;color:var(--walnut-deep)', text: ph.dateRangeLabel }),
                filled(ph.durationLabel) ? ' · ' + ph.durationLabel : '')),
            h('div', { style: 'display:flex;flex-wrap:wrap;align-items:center;gap:6px' },
              ph.overlapsPlumRain ? h('span', { class: 'tl-rain-badge', text: '江南梅雨高湿控湿提醒（' + ph.plumRainWindow + '）' }) : null,
              h('span', { class: 'tl-st', text: '清单 ' + ph.checklistDone + ' / ' + ph.checklistTotal }),
              h('span', { class: 'tl-st ' + ph.status, text: TL_STATUS[ph.status] || '未开始' }))),
          h('div', { class: 'tl-phase-b' },
            h('div', { class: 'tl-meta' },
              h('div', null, h('small', { text: '核心目标' }), h('span', { text: ph.goal })),
              h('div', null, h('small', { text: '关注重点' }), h('span', { text: ph.focus })),
              h('div', null, h('small', { text: '交付节点' }), h('span', { style: 'color:var(--walnut-deep);font-weight:500', text: ph.deliverable }))),
            h('ul', { class: 'tl-chk' }, (ph.checklist || []).map(function (it) {
              return h('li', { class: it.done ? 'done' : '' },
                h('span', { class: 'box', style: it.done ? 'background:var(--moss);border-color:var(--moss)' : '', text: it.done ? '✓' : '' }),
                h('span', { text: it.text }));
            })),
            filled(ph.note) ? h('div', { class: 'tl-note' }, h('b', { style: 'color:var(--walnut-deep)', text: '阶段备注：' }), ph.note) : null)));
      });

      parts.push(chapter('sec-timeline', '六、', '装修时间计划表', [
        sub('sec-timeline-overview', '16', '进度总览与前置卡点', tlOverview),
        sub('sec-timeline-phases', '17', '八阶段执行时间轴', h('div', { class: 'tl-list' }, tlPhaseNodes)),
      ]));
    }

    // 七、附录：进展待办与资料归档
    var todoCard = h('div', { class: 'card' },
      h('div', { style: 'font-weight:600;margin-bottom:6px', text: '筹备待办' }),
      d.todos.length ? d.todos.map(function (t) {
        return h('div', { class: 'todo' + (t.done ? ' done' : '') },
          h('span', { class: 'box', text: t.done ? '✓' : '' }),
          h('div', null, h('div', { class: 't', text: t.title }), filled(t.note) ? h('div', { style: 'font-size:12px;color:var(--mute)', text: t.note }) : null));
      }) : h('div', { style: 'font-size:13px;color:var(--mute)', text: '暂无待办。' }));

    var recCard = h('div', { class: 'card' },
      h('div', { style: 'font-weight:600;margin-bottom:6px', text: '验房与沟通记录' }),
      d.records.length ? d.records.map(function (r) {
        return h('div', { style: 'padding:8px 0;border-top:1px solid var(--sand)' },
          h('div', { style: 'font-size:11.5px;color:var(--walnut)', text: [r.date, r.kind].filter(filled).join(' · ') }),
          h('div', { style: 'font-weight:500', text: r.title }),
          filled(r.body) ? h('div', { style: 'font-size:12.5px;color:var(--soft);margin-top:2px', text: r.body }) : null);
      }) : h('div', { style: 'font-size:13px;color:var(--mute)', text: '暂无记录。' }));

    parts.push(chapter('sec-appendix', '七、', '附录：进展待办与资料归档', [
      sub('sec-todos', '18', '验房与筹备待办清单', h('div', { class: 'two' }, todoCard, recCard)),
      files.length ? sub('sec-files', '19', '图纸与资料柜', gallery(files)) : null,
    ]));

    parts.push(h('footer', null,
      '本页内容仅在浏览器本地解密，静态托管端仅保存密文。离开前可点击「锁定」。',
      filled(d.generatedAt) ? h('div', { text: '生成于 ' + d.generatedAt.slice(0, 16).replace('T', ' ') + ' UTC' }) : null));

    tocAside = h('aside', { class: 'toc' }, h('div', { class: 'toc-inner' }, buildTocBody(null)));
    var shell = h('div', { class: 'shell' }, tocAside, h('main', null, parts));

    appEl.replaceChildren(bar, shell);
    lockEl.classList.add('hidden');
    appEl.classList.remove('hidden');
    window.scrollTo(0, 0);
    if (mountModel3d) requestAnimationFrame(mountModel3d);

    // ScrollSpy
    var ids = Object.keys(tocButtons);
    function updateSpy() {
      var cur = ids[0];
      for (var k = 0; k < ids.length; k++) {
        var el = document.getElementById(ids[k]);
        if (el && el.getBoundingClientRect().top <= 100) cur = ids[k];
      }
      ids.forEach(function (id) { tocButtons[id].classList.toggle('toc-active', id === cur); });
    }
    window.addEventListener('scroll', updateSpy, { passive: true });
    updateSpy();
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var pass = String(input.value || '').normalize('NFC').trim();
    if (!pass) { msg.textContent = '请输入口令'; return; }
    unlock(pass);
  });

  tryResume().then(function (ok) {
    if (!ok) { lockEl.classList.remove('hidden'); input.focus(); }
  });
  loadEnvelope().catch(function () {});
}
/* eslint-enable */

let cachedFpBundle = null;
function getFloorplanClientBundle() {
  if (cachedFpBundle !== null) return cachedFpBundle;
  const res = esbuild.buildSync({
    stdin: {
      contents: `
        import { mountViewer } from './shared/viewer.ts';
        import { createSunlightSim } from './shared/sunlight-sim.mjs';
        window.__createSunlightSim = createSunlightSim;
        window.__mountViewer = mountViewer;
      `,
      resolveDir: REPO_ROOT,
      loader: 'js',
    },
    bundle: true,
    minify: true,
    format: 'iife',
    target: ['es2020'],
    write: false,
  });
  cachedFpBundle = res.outputFiles[0].text.replace(/<\/script>/gi, '<\\/script>');
  return cachedFpBundle;
}

export function renderIndexHtml() {
  const fpBundle = getFloorplanClientBundle();
  const script = `\n${fpBundle}\nwindow.__computeTimelineSchedule = ${computeTimelineSchedule.toString()};\n(${clientApp.toString()})();\n`;
  const hash = crypto.createHash('sha256').update(script, 'utf8').digest('base64');
  const csp = [
    "default-src 'none'",
    `script-src 'sha256-${hash}'`,
    "style-src 'unsafe-inline'",
    'img-src data:',
    "connect-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="referrer" content="no-referrer">
<meta name="robots" content="noindex, nofollow, noarchive">
<meta name="theme-color" content="#FAF8F5">
<title>${PAGE_TITLE}</title>
<style>${CSS}</style>
</head>
<body>
<div id="lock" class="lock hidden">
  <div class="lock-card">
    <div class="lock-mark"></div>
    <div class="eyebrow">装修资料 · 只读</div>
    <h1>${PAGE_TITLE}</h1>
    <p>请输入口令在浏览器本地解密查看</p>
    <form id="lock-form" autocomplete="on">
      <input id="lock-input" type="password" name="password" autocomplete="current-password" placeholder="输入访问口令" aria-label="口令" required>
      <button id="lock-submit" class="btn-primary" type="submit">查看</button>
    </form>
    <div id="lock-msg" class="lock-msg" role="alert"></div>
  </div>
</div>
<div id="app" class="hidden"></div>
<noscript><p style="text-align:center;padding:40px;color:#706A62">需要开启 JavaScript 才能查看。</p></noscript>
<script>${script}</script>
</body>
</html>
`;
}

let cachedShowroomBundle = null;
function getShowroomEngineBundle() {
  if (cachedShowroomBundle !== null) return cachedShowroomBundle;
  const res = esbuild.buildSync({
    stdin: {
      contents: `
        import { mountShowroomApp } from './showroom-src/engine.js';
        window.__mountShowroomApp = mountShowroomApp;
      `,
      resolveDir: REPO_ROOT,
      loader: 'js',
    },
    bundle: true,
    minify: true,
    format: 'iife',
    target: ['es2020'],
    legalComments: 'none',
    write: false,
  });
  cachedShowroomBundle = res.outputFiles[0].text.replace(/<\/script>/gi, '<\\/script>');
  return cachedShowroomBundle;
}

export function buildShowroomPayload() {
  const assetsDir = path.join(REPO_ROOT, 'public', 'showroom', 'assets');
  const assets = {};
  const hdManifest = {};
  for (const room of SHOWROOM_ROOMS) {
    const panoFile = path.join(assetsDir, `pano-${room.id}.webp`);
    const panoHdFile = path.join(assetsDir, `pano-${room.id}-hd.webp`);
    const thumbFile = path.join(assetsDir, `thumb-${room.id}.webp`);
    if (!fs.existsSync(panoFile)) throw new Error(`缺少全景图资源：${panoFile}`);
    if (!fs.existsSync(thumbFile)) throw new Error(`缺少缩略图资源：${thumbFile}`);
    assets[room.id] = {
      pano: `data:image/webp;base64,${fs.readFileSync(panoFile).toString('base64')}`,
      thumb: `data:image/webp;base64,${fs.readFileSync(thumbFile).toString('base64')}`,
    };
    if (fs.existsSync(panoHdFile)) {
      hdManifest[room.id] = `./hd/${room.id}.enc.json`;
    }
    if (Array.isArray(room.lightingVariants)) {
      for (const variant of room.lightingVariants) {
        const key = variant && variant.assetKey;
        if (!key || key === room.id) continue;
        const varPanoFile = path.join(assetsDir, `pano-${key}.webp`);
        const varHdFile = path.join(assetsDir, `pano-${key}-hd.webp`);
        if (!fs.existsSync(varPanoFile)) throw new Error(`缺少灯光切换全景图资源：${varPanoFile}`);
        assets[key] = {
          pano: `data:image/webp;base64,${fs.readFileSync(varPanoFile).toString('base64')}`,
        };
        if (fs.existsSync(varHdFile)) {
          hdManifest[key] = `./hd/${key}.enc.json`;
        }
      }
    }
  }
  return {
    format: 'renovation-showroom',
    v: 1,
    generatedAt: new Date().toISOString(),
    data: {
      rooms: SHOWROOM_ROOMS,
      budgetSummary: SHOWROOM_BUDGET,
      stylePalette: SHOWROOM_PALETTE,
      uiCopy: SHOWROOM_UI_COPY,
    },
    floorplan: SHOWROOM_FLOORPLAN,
    assets,
    hdManifest,
  };
}

/** 为支持高分辨率的设备生成按房间独立加密的 8K HD 密文分片（与主展厅共享 salt，各自独立随机 IV，零明文暴露） */
export function buildShowroomHdEnvelopes(passcode, opts = {}) {
  const assetsDir = path.join(REPO_ROOT, 'public', 'showroom', 'assets');
  const usedIvs = new Set(opts.avoidIvs || []);
  const out = {};
  const assetKeys = [];
  for (const room of SHOWROOM_ROOMS) {
    assetKeys.push(room.id);
    if (Array.isArray(room.lightingVariants)) {
      for (const variant of room.lightingVariants) {
        if (variant && variant.assetKey && variant.assetKey !== room.id) {
          assetKeys.push(variant.assetKey);
        }
      }
    }
  }
  for (const assetKey of assetKeys) {
    const panoHdFile = path.join(assetsDir, `pano-${assetKey}-hd.webp`);
    if (!fs.existsSync(panoHdFile)) continue;
    const plainObj = {
      format: 'renovation-showroom-hd',
      v: 1,
      roomId: assetKey,
      mime: 'image/webp',
      dataUrl: `data:image/webp;base64,${fs.readFileSync(panoHdFile).toString('base64')}`,
    };
    const plain = JSON.stringify(plainObj);
    let env = encryptPayload(plain, passcode, { iterations: opts.iterations, salt: opts.salt });
    while (usedIvs.has(env.iv)) {
      env = encryptPayload(plain, passcode, { iterations: opts.iterations, salt: opts.salt });
    }
    usedIvs.add(env.iv);
    if (decryptEnvelope(env, passcode) !== plain) throw new Error(`展厅 8K 分片加密自检失败：${assetKey}`);
    out[assetKey] = env;
  }
  return out;
}

/* eslint-disable */
function showroomClientApp() {
  'use strict';
  var PAYLOAD_URL = './payload.enc.json';
  var KEY_STORE = 'renovation-pages:key:v1';
  var appEl = document.getElementById('app');
  var lockEl = document.getElementById('lock');
  var form = document.getElementById('lock-form');
  var input = document.getElementById('lock-input');
  var submit = document.getElementById('lock-submit');
  var msg = document.getElementById('lock-msg');
  var envelopePromise = null;

  function b64ToBytes(s) {
    var bin = atob(s);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function bytesToB64(bytes) {
    var bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }
  function store(op, value) {
    try {
      if (op === 'get') return sessionStorage.getItem(KEY_STORE);
      if (op === 'set') sessionStorage.setItem(KEY_STORE, value);
      if (op === 'del') sessionStorage.removeItem(KEY_STORE);
    } catch (e) {}
    return null;
  }

  function loadEnvelope() {
    if (!envelopePromise) {
      envelopePromise = fetch(PAYLOAD_URL, { cache: 'no-cache', credentials: 'same-origin' })
        .then(function (r) { if (!r.ok) throw new Error('fetch'); return r.json(); })
        .then(function (env) {
          if (!env || env.v !== 1 || env.alg !== 'AES-256-GCM' || env.kdf !== 'PBKDF2-SHA256' || typeof env.iter !== 'number' || env.iter < 100000 || env.iter > 10000000) throw new Error('format');
          return env;
        });
      envelopePromise.catch(function () { envelopePromise = null; });
    }
    return envelopePromise;
  }

  async function deriveKey(passcode, env) {
    var base = await crypto.subtle.importKey('raw', new TextEncoder().encode(passcode), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: b64ToBytes(env.salt), iterations: env.iter, hash: 'SHA-256' },
      base,
      { name: 'AES-GCM', length: 256 },
      true,
      ['decrypt'],
    );
  }

  async function decryptWith(key, env) {
    var plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64ToBytes(env.iv) }, key, b64ToBytes(env.ct));
    var obj = JSON.parse(new TextDecoder().decode(plain));
    if (!obj || obj.format !== 'renovation-showroom') throw new Error('format');
    return obj;
  }

  function setBusy(busy, text) {
    submit.disabled = busy;
    input.disabled = busy;
    submit.textContent = busy ? '正在解锁…' : '进入展厅';
    msg.textContent = text || '';
  }

  function makeHdLoader(key, expectedSalt, hdManifest) {
    if (!hdManifest || typeof hdManifest !== 'object') return null;
    return async function (roomId) {
      var rel = hdManifest[roomId];
      if (!rel || typeof rel !== 'string' || rel.indexOf('./hd/') !== 0) return null;
      var resp = await fetch(rel, { cache: 'force-cache', credentials: 'same-origin' });
      if (!resp.ok) return null;
      var env = await resp.json();
      if (!env || env.v !== 1 || env.alg !== 'AES-256-GCM' || env.salt !== expectedSalt) return null;
      var plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64ToBytes(env.iv) }, key, b64ToBytes(env.ct));
      var item = JSON.parse(new TextDecoder().decode(plain));
      if (!item || item.format !== 'renovation-showroom-hd' || item.roomId !== roomId || typeof item.dataUrl !== 'string') return null;
      var comma = item.dataUrl.indexOf(',');
      if (comma < 0) return null;
      var binBytes = b64ToBytes(item.dataUrl.slice(comma + 1));
      var blobUrl = URL.createObjectURL(new Blob([binBytes], { type: item.mime || 'image/webp' }));
      return {
        url: blobUrl,
        revoke: function () { URL.revokeObjectURL(blobUrl); },
      };
    };
  }

  function show(payload, key, expectedSalt) {
    lockEl.classList.add('hidden');
    appEl.classList.remove('hidden');
    payload.loadHdAsset = makeHdLoader(key, expectedSalt, payload.hdManifest);
    window.__mountShowroomApp(appEl, payload);
  }

  async function unlock(passcode) {
    if (!window.crypto || !crypto.subtle) {
      msg.textContent = '当前浏览器不支持本地解密，请使用 https 链接或系统浏览器打开。';
      return;
    }
    setBusy(true);
    var env;
    try { env = await loadEnvelope(); } catch (e) { setBusy(false, '展厅资料加载失败，请稍后重试。'); return; }
    try {
      var key = await deriveKey(passcode, env);
      var obj = await decryptWith(key, env);
      var raw = new Uint8Array(await crypto.subtle.exportKey('raw', key));
      store('set', JSON.stringify({ salt: env.salt, key: bytesToB64(raw) }));
      setBusy(false);
      input.value = '';
      show(obj, key, env.salt);
    } catch (e) {
      setBusy(false, '口令不对，请再试一次。');
      input.select();
    }
  }

  async function tryResume() {
    var saved = store('get');
    if (!saved || !window.crypto || !crypto.subtle) return false;
    try {
      var s = JSON.parse(saved);
      var env = await loadEnvelope();
      if (s.salt !== env.salt) throw new Error('stale');
      var key = await crypto.subtle.importKey('raw', b64ToBytes(s.key), { name: 'AES-GCM' }, false, ['decrypt']);
      show(await decryptWith(key, env), key, env.salt);
      return true;
    } catch (e) {
      store('del');
      return false;
    }
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var pass = String(input.value || '').normalize('NFC').trim();
    if (!pass) { msg.textContent = '请输入口令'; return; }
    unlock(pass);
  });

  tryResume().then(function (ok) {
    if (!ok) { lockEl.classList.remove('hidden'); input.focus(); }
  });
  loadEnvelope().catch(function () {});
}
/* eslint-enable */

const SHOWROOM_LOCK_CSS = `
.hidden{display:none!important}
.sr-lock{position:fixed;inset:0;z-index:200;display:flex;align-items:center;justify-content:center;padding:24px;background:#FAF8F5;color:#1F1E1C;overflow:auto;user-select:auto;-webkit-user-select:auto}
.sr-lock-card{width:100%;max-width:360px;background:#fff;border:1px solid #E7E2DA;border-radius:16px;padding:28px;box-shadow:0 1px 2px rgba(31,30,28,.04)}
.sr-lock-mark{width:28px;height:2px;background:#6E533E;margin-bottom:14px}
.sr-lock-eyebrow{font-size:11px;font-weight:500;letter-spacing:.14em;color:#6E533E;text-transform:uppercase}
.sr-lock h1{font-size:21px;font-weight:600;margin:4px 0 6px;color:#1F1E1C}
.sr-lock p{margin:0 0 22px;color:#706A62;font-size:13.5px;line-height:1.6}
.sr-lock form{display:flex;flex-direction:column;gap:12px}
.sr-lock input{width:100%;padding:11px 13px;border:1px solid #E7E2DA;border-radius:10px;background:#fff;font:inherit;font-size:16px;color:#1F1E1C;outline:none;letter-spacing:.06em}
.sr-lock input:focus{border-color:#6E533E}
.sr-lock-btn{padding:11px 14px;border:0;border-radius:10px;background:#1F1E1C;color:#FAF8F5;font-weight:500;letter-spacing:.08em}
.sr-lock-btn[disabled]{opacity:.6;cursor:default}
.sr-lock-msg{min-height:20px;font-size:12.5px;color:#A64632;margin-top:4px}
.sr-lock-foot{margin-top:14px;padding-top:12px;border-top:1px solid #E7E2DA;display:flex;justify-content:space-between;align-items:center;font-size:12px;color:#706A62}
.sr-lock-foot a{color:#6E533E;text-decoration:none;font-weight:500}
.sr-lock-foot a:hover{text-decoration:underline}
`;

export function renderShowroomHtml() {
  const showroomCss = fs.readFileSync(path.join(REPO_ROOT, 'showroom-src', 'styles.css'), 'utf8');
  const engineBundle = getShowroomEngineBundle();
  const script = `\n${engineBundle}\n(${showroomClientApp.toString()})();\n`;
  const hash = crypto.createHash('sha256').update(script, 'utf8').digest('base64');
  const csp = [
    "default-src 'none'",
    `script-src 'sha256-${hash}'`,
    "style-src 'unsafe-inline'",
    'img-src data: blob:',
    "connect-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="referrer" content="no-referrer">
<meta name="robots" content="noindex, nofollow, noarchive">
<meta name="theme-color" content="#1a1c20">
<title>720° 全景展厅</title>
<style>${showroomCss}\n${SHOWROOM_LOCK_CSS}</style>
</head>
<body>
<div id="lock" class="sr-lock hidden">
  <div class="sr-lock-card">
    <div class="sr-lock-mark"></div>
    <div class="sr-lock-eyebrow">全景展厅 · 只读</div>
    <h1>720° 全景展厅</h1>
    <p>请输入主站访问口令在浏览器本地解密查看（若已从主站解锁将自动进入）</p>
    <form id="lock-form" autocomplete="on">
      <input id="lock-input" type="password" name="password" autocomplete="current-password" placeholder="输入访问口令" aria-label="口令" required>
      <button id="lock-submit" class="sr-lock-btn" type="submit">进入展厅</button>
    </form>
    <div id="lock-msg" class="sr-lock-msg" role="alert"></div>
    <div class="sr-lock-foot">
      <span>本地 AES-256-GCM 解密</span>
      <a href="../">返回协同文档 ↩</a>
    </div>
  </div>
</div>
<div id="app" class="hidden" data-mode="roam"></div>
<noscript><p style="text-align:center;padding:40px;color:#706A62">需要开启 JavaScript 才能查看。</p></noscript>
<script>${script}</script>
</body>
</html>
`;
}

// ---------------------------------------------------------------- 主流程

function formatBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

export function build(opts, log = console.log) {
  if (!opts.dataDir) throw new Error('缺少数据目录：用 --data <dir> 或环境变量 DATA_DIR 指定');
  const dataDir = path.resolve(opts.dataDir);
  const stateFile = path.join(dataDir, STATE_FILENAME);
  if (!fs.existsSync(stateFile)) throw new Error(`数据目录里没有 ${STATE_FILENAME}：${dataDir}`);
  if (!opts.passcode) throw new Error('缺少口令：用 PAGES_PASSCODE（推荐）、EDITOR_PASSCODE 或 --passcode 指定');
  if (opts.passcode.length < 8) throw new Error('口令至少 8 个字符');
  if (PUBLIC_DEMO_PASSCODES.has(opts.passcode)) throw new Error('不能用仓库里公开的示例口令加密，请换一个');

  const outDir = path.resolve(opts.outDir || DEFAULT_OUT);
  const inside = (child, parent) => child === parent || child.startsWith(parent + path.sep);
  if (outDir === REPO_ROOT || inside(outDir, path.join(REPO_ROOT, 'src')) || inside(outDir, path.join(REPO_ROOT, 'public'))) {
    throw new Error('输出目录不能是仓库根目录、src/ 或 public/，请用默认的 dist-pages');
  }
  if (inside(outDir, dataDir) || inside(dataDir, outDir)) throw new Error('输出目录不能和数据目录重叠');

  const state = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  const { payload, stats } = buildPayload(state, dataDir, opts);
  const plaintext = JSON.stringify(payload);
  const envelope = encryptPayload(plaintext, opts.passcode, { iterations: opts.iterations });

  if (decryptEnvelope(envelope, opts.passcode) !== plaintext) throw new Error('加密自检失败');

  fs.mkdirSync(outDir, { recursive: true });
  const envelopeText = JSON.stringify(envelope);
  fs.writeFileSync(path.join(outDir, PAYLOAD_FILENAME), envelopeText);
  fs.writeFileSync(path.join(outDir, 'index.html'), renderIndexHtml());
  fs.writeFileSync(path.join(outDir, '.nojekyll'), '');
  const financeDir = path.join(outDir, 'finance');
  const financeOut = path.join(financeDir, 'index.html');
  if (opts.financeDataPath && opts.financePasscode) {
    const resolvedFinance = path.resolve(opts.financeDataPath);
    if (!fs.existsSync(resolvedFinance)) throw new Error(`找不到私有财务数据文件：${resolvedFinance}`);
    const overrides = JSON.parse(fs.readFileSync(resolvedFinance, 'utf8'));
    const baseDoc = createFinancePlanSkeleton();
    const merged = {
      ...baseDoc,
      ...overrides,
      mortgageNote: { ...baseDoc.mortgageNote, ...(overrides.mortgageNote || {}) },
      defaultParams: { ...baseDoc.defaultParams, ...(overrides.defaultParams || {}) },
    };
    const { html: finHtml } = encryptFinanceDoc(merged, opts.financePasscode, { iterations: opts.iterations });
    fs.mkdirSync(financeDir, { recursive: true });
    fs.writeFileSync(financeOut, finHtml, 'utf8');
  } else {
    const financeSrc = path.join(REPO_ROOT, 'public-pages', 'finance', 'index.html');
    if (fs.existsSync(financeSrc)) {
      const finHtml = fs.readFileSync(financeSrc, 'utf8');
      extractFinanceEnvelope(finHtml);
      fs.mkdirSync(financeDir, { recursive: true });
      fs.writeFileSync(financeOut, finHtml, 'utf8');
    }
  }

  const showroomPayload = buildShowroomPayload();
  const showroomPlaintext = JSON.stringify(showroomPayload);
  const showroomEnvelope = encryptPayload(showroomPlaintext, opts.passcode, {
    iterations: opts.iterations,
    salt: envelope.salt,
    avoidIv: envelope.iv,
  });
  if (decryptEnvelope(showroomEnvelope, opts.passcode) !== showroomPlaintext) throw new Error('展厅加密自检失败');
  const showroomDir = path.join(outDir, 'showroom');
  const showroomEnvelopeText = JSON.stringify(showroomEnvelope);
  fs.mkdirSync(showroomDir, { recursive: true });
  fs.writeFileSync(path.join(showroomDir, PAYLOAD_FILENAME), showroomEnvelopeText);
  fs.writeFileSync(path.join(showroomDir, 'index.html'), renderShowroomHtml());

  const showroomHdEnvelopes = buildShowroomHdEnvelopes(opts.passcode, {
    iterations: opts.iterations,
    salt: envelope.salt,
    avoidIvs: [envelope.iv, showroomEnvelope.iv],
  });
  const showroomHdIds = Object.keys(showroomHdEnvelopes);
  let showroomHdTotalBytes = 0;
  if (showroomHdIds.length > 0) {
    const hdDir = path.join(showroomDir, 'hd');
    fs.mkdirSync(hdDir, { recursive: true });
    for (const rid of showroomHdIds) {
      const txt = JSON.stringify(showroomHdEnvelopes[rid]);
      showroomHdTotalBytes += txt.length;
      fs.writeFileSync(path.join(hdDir, `${rid}.enc.json`), txt);
    }
  }

  log(`已生成 ${path.relative(process.cwd(), outDir) || '.'}/：index.html、${PAYLOAD_FILENAME}（${formatBytes(envelopeText.length)}）、showroom/index.html、showroom/${PAYLOAD_FILENAME}（${formatBytes(showroomEnvelopeText.length)}，另含 ${showroomHdIds.length} 个加密 8K 分片共 ${formatBytes(showroomHdTotalBytes)}）、finance/index.html、.nojekyll`);
  log(`  图片打包 ${stats.images} 张（${formatBytes(stats.imageBytes)}）；超过 ${opts.maxImageKb ?? DEFAULT_MAX_IMAGE_KB} KB 跳过 ${stats.skippedLarge} 张；视频 ${stats.skippedVideo} 个只列名字；找不到 ${stats.unavailable} 个；未打包的私密/合同文件 ${stats.excludedFiles} 个`);
  log(`  房间 ${payload.rooms.length} 个、系统 ${payload.systems.length} 项、待办 ${payload.todos.length} 条、记录 ${payload.records.length} 条${opts.includePrivate ? '（含私密内容）' : '（仅公开内容）'}`);
  if (envelopeText.length > 25 * 1024 * 1024) log('  提示：载荷超过 25 MB，手机打开会比较慢，可以调小 --max-image-kb。');
  return { outDir, payload, envelope, showroomEnvelope, stats };
}

function isMain() {
  if (!process.argv[1]) return false;
  try {
    return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMain()) {
  try {
    const opts = parseArgs(process.argv.slice(2));
    if (opts.help) {
      console.log(HELP);
    } else {
      if (process.argv.slice(2).some((a) => a === '--passcode' || a.startsWith('--passcode='))) {
        console.warn('提示：命令行里的口令会留在 shell 历史里，下次可以改用 PAGES_PASSCODE 环境变量。');
      }
      build(opts);
    }
  } catch (err) {
    console.error(`构建失败：${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}
