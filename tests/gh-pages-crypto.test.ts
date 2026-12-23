import crypto, { webcrypto } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { decryptFinanceEnvelope, extractFinanceEnvelope } from '../scripts/build-finance-page.mjs';
import { createSeedState, SEED_ASSETS } from '../server/seed';
import type { FileEntry, HubState } from '../shared/types';
import { ROOT } from './helpers';

/**
 * GitHub Pages 加密只读版：用示例数据跑 scripts/build-gh-pages.mjs，
 * 再用 Node 自带的 WebCrypto 模拟浏览器解密，确认产物里没有任何明文、私密内容没被打包。
 */
const SCRIPT = path.join(ROOT, 'scripts', 'build-gh-pages.mjs');
const PASS = 'correct horse battery staple 测试';
const REPO = 'example-owner/example-repo';
const { subtle } = webcrypto;

interface Envelope {
  v: number;
  alg: string;
  kdf: string;
  iter: number;
  salt: string;
  iv: string;
  ct: string;
}

const bytes = (b64: string) => new Uint8Array(Buffer.from(b64, 'base64'));

/** 和 index.html 里的浏览器代码同一套调用 */
async function browserDecrypt(env: Envelope, passcode: string): Promise<string> {
  const base = await subtle.importKey('raw', new TextEncoder().encode(passcode.normalize('NFC').trim()), 'PBKDF2', false, ['deriveKey']);
  const key = await subtle.deriveKey(
    { name: 'PBKDF2', salt: bytes(env.salt), iterations: env.iter, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt'],
  );
  const plain = await subtle.decrypt({ name: 'AES-GCM', iv: bytes(env.iv) }, key, bytes(env.ct));
  return new TextDecoder().decode(plain);
}

function runBuild(args: string[], env: Record<string, string> = {}) {
  return spawnSync(process.execPath, [SCRIPT, ...args], {
    encoding: 'utf8',
    env: { ...process.env, PAGES_PASSCODE: '', FINANCE_PASSCODE: '', FINANCE_PRIVATE_DATA_PATH: '', EDITOR_PASSCODE: '', DATA_DIR: '', PAGES_REPO: '', ...env },
  });
}

const T = '2026-02-02T10:00:00+08:00';
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pages-test-'));
const dataDir = path.join(tmpRoot, 'data');
const outDir = path.join(tmpRoot, 'dist-pages');
const outPrivate = path.join(tmpRoot, 'dist-pages-private');

// 随机字节做“照片”，base64 片段足够独特，可以用来检查有没有明文泄漏
const sitePhoto = crypto.randomBytes(3000);
const privatePhoto = crypto.randomBytes(2000);
const contractScan = crypto.randomBytes(1500);
const quoteSheet = crypto.randomBytes(1500);
const bigPhoto = crypto.randomBytes(40 * 1024);
const video = crypto.randomBytes(4096);
const planSvg = fs.readFileSync(path.join(ROOT, 'seed-assets', 'sample-floor-plan.svg'));

const SECRET = {
  houseName: '测试样板间甲号',
  area: '123.4㎡',
  layout: '三房两厅测试款',
  room: '晨光阅读角测试',
  roomPoint: '窗边要留一组测试插座',
  system: '测试级恒温恒湿',
  budget: '37.5 万测试全包',
  person: '测试成员丙',
  siteNote: '测试梁下净高偏低',
  todo: '公开待办测试值',
  record: '公开记录测试值',
  price: '购房总价测试值-9988',
  contract: '合同编号测试-XQ77',
  propertyFee: '物业费测试值-66',
  privateNotes: '私人备注测试值',
  privateMemo: '私密备忘测试值-ZZ',
  shareToken: 'share-token-test-abcdef123456',
  driveId: 'drive-ctx-test-id-778899',
  privateTodo: '私密待办测试值',
  privateRecord: '私密记录测试值',
  privateFile: '私密照片测试.png',
  contractFile: '合同扫描测试.png',
  quoteFile: '报价单测试.png',
  budgetPrivateNote: '预算私密测试值',
  budgetLine: '预算分项测试值',
};

function fileEntry(partial: Partial<FileEntry> & Pick<FileEntry, 'id' | 'category' | 'name' | 'mime' | 'key'>, data?: Buffer): FileEntry {
  if (data) {
    const dest = path.join(dataDir, 'uploads', partial.key);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, data);
  }
  return {
    note: '',
    size: data?.length ?? 0,
    visibility: 'public',
    storage: 'local',
    source: 'upload',
    createdAt: T,
    updatedAt: T,
    ...partial,
  };
}

function makeState(): HubState {
  const s = createSeedState();
  s.house = { ...s.house, name: SECRET.houseName, area: SECRET.area, layout: SECRET.layout };
  s.housePrivate = { price: SECRET.price, contract: SECRET.contract, propertyFee: SECRET.propertyFee, notes: SECRET.privateNotes };
  s.privateMemo = SECRET.privateMemo;
  s.shares = [{ id: 'sh-1', token: SECRET.shareToken, note: '', active: true, createdAt: T, lastUsedAt: null }];
  s.drive = { contextFileId: SECRET.driveId, lastSyncAt: T, lastError: null };
  s.people[0].name = SECRET.person;
  s.rooms[0] = { ...s.rooms[0], name: SECRET.room, points: [SECRET.roomPoint] };
  s.systems.push({ id: 's-test', label: SECRET.system, included: false, note: '' });
  s.budget = {
    ...s.budget,
    target: SECRET.budget,
    shareWithDesigner: true,
    privateNote: SECRET.budgetPrivateNote,
    lines: [{ id: 'b-test', label: SECRET.budgetLine, amount: 12345, note: '' }],
  };
  s.todos.push(
    { id: 't-pub', title: SECRET.todo, note: '', done: true, visibility: 'public', createdAt: T, updatedAt: T },
    { id: 't-priv', title: SECRET.privateTodo, note: '', done: false, visibility: 'private', createdAt: T, updatedAt: T },
  );
  s.records.push(
    { id: 'r-pub', date: '2026-02-02', kind: '验房', title: SECRET.record, body: '', visibility: 'public', createdAt: T, updatedAt: T },
    { id: 'r-priv', date: '2026-02-02', kind: '其他', title: SECRET.privateRecord, body: '', visibility: 'private', createdAt: T, updatedAt: T },
  );
  const plan = SEED_ASSETS.find((a) => a.id === 'sample-floor-plan')!;
  s.files = [
    fileEntry({ ...plan.entry, source: 'seed' }, planSvg),
    fileEntry({ id: 'f-site', category: '03-现场与验房实拍', name: '客厅截帧.png', mime: 'image/png', key: '03-现场与验房实拍/f-site.png' }, sitePhoto),
    fileEntry({ id: 'f-private', category: '03-现场与验房实拍', name: SECRET.privateFile, mime: 'image/png', key: '03-现场与验房实拍/f-private.png', visibility: 'private' }, privatePhoto),
    fileEntry({ id: 'f-contract', category: '01-合同与费用', name: SECRET.contractFile, mime: 'image/png', key: '01-合同与费用/f-contract.png' }, contractScan),
    fileEntry({ id: 'f-quote', category: '05-预算与报价', name: SECRET.quoteFile, mime: 'image/png', key: '05-预算与报价/f-quote.png' }, quoteSheet),
    fileEntry({ id: 'f-big', category: '03-现场与验房实拍', name: '超大截帧.png', mime: 'image/png', key: '03-现场与验房实拍/f-big.png' }, bigPhoto),
    fileEntry({ id: 'f-video', category: '03-现场与验房实拍', name: '实拍视频.mp4', mime: 'video/mp4', key: '03-现场与验房实拍/f-video.mp4' }, video),
    fileEntry({ id: 'f-drive', category: '04-灵感参考图', name: '网盘参考图.png', mime: 'image/png', key: 'drive-file-id', storage: 'gdrive' }),
  ];
  s.siteNotes = [
    { id: 'n-1', time: '00:12', title: SECRET.siteNote, body: '', fileId: 'f-site', attention: true },
    { id: 'n-2', time: '00:30', title: '关联私密图片的记录', body: '', fileId: 'f-private', attention: false },
  ];
  return s;
}

let state: HubState;
let html = '';
let payloadText = '';
let envelope: Envelope;
let decrypted: any;
let showroomHtml = '';
let showroomPayloadText = '';
let showroomEnvelope: Envelope;
let showroomDecrypted: any;

beforeAll(async () => {
  fs.mkdirSync(dataDir, { recursive: true });
  state = makeState();
  fs.writeFileSync(path.join(dataDir, 'hub-state.json'), JSON.stringify(state, null, 2));
  const res = runBuild(['--data', dataDir, '--out', outDir, '--repo', REPO, '--max-image-kb', '20'], { PAGES_PASSCODE: PASS });
  expect(res.status, res.stderr).toBe(0);
  html = fs.readFileSync(path.join(outDir, 'index.html'), 'utf8');
  payloadText = fs.readFileSync(path.join(outDir, 'payload.enc.json'), 'utf8');
  envelope = JSON.parse(payloadText);
  decrypted = JSON.parse(await browserDecrypt(envelope, PASS));
  showroomHtml = fs.readFileSync(path.join(outDir, 'showroom', 'index.html'), 'utf8');
  showroomPayloadText = fs.readFileSync(path.join(outDir, 'showroom', 'payload.enc.json'), 'utf8');
  showroomEnvelope = JSON.parse(showroomPayloadText);
  showroomDecrypted = JSON.parse(await browserDecrypt(showroomEnvelope, PASS));
});

afterAll(() => {
  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

describe('GitHub Pages 加密只读版：产物', () => {
  it('只输出 index.html、payload.enc.json、.nojekyll、加密 finance/ 以及加密 showroom/（含加密 8K 分片 hd/）', () => {
    expect(fs.readdirSync(outDir).sort()).toEqual(['.nojekyll', 'finance', 'index.html', 'payload.enc.json', 'showroom']);
    expect(fs.readdirSync(path.join(outDir, 'finance')).sort()).toEqual(['index.html']);
    expect(fs.readdirSync(path.join(outDir, 'showroom')).sort()).toEqual(['hd', 'index.html', 'payload.enc.json']);
    expect(fs.readdirSync(path.join(outDir, 'showroom', 'hd')).sort()).toEqual([
      'balcony.enc.json',
      'bedroom-a.enc.json',
      'bedroom-b-day-bed-closed.enc.json',
      'bedroom-b-day-bed-open.enc.json',
      'bedroom-b-day-sofa-closed.enc.json',
      'bedroom-b-night-bed-closed.enc.json',
      'bedroom-b-night-bed-open.enc.json',
      'bedroom-b-night-sofa-closed.enc.json',
      'bedroom-b-night.enc.json',
      'bedroom-b.enc.json',
      'dining.enc.json',
      'living.enc.json',
      'master-bath.enc.json',
      'master-dress.enc.json',
      'master-sleep.enc.json',
    ]);
  });

  it('showroom/index.html 与 showroom/payload.enc.json 严格加密、共享主站 salt 且独立 IV、零明文泄漏', async () => {
    expect(Object.keys(showroomEnvelope).sort()).toEqual(['alg', 'ct', 'iter', 'iv', 'kdf', 'salt', 'v']);
    expect(showroomEnvelope).toMatchObject({ v: 1, alg: 'AES-256-GCM', kdf: 'PBKDF2-SHA256', iter: 310000 });
    expect(showroomEnvelope.salt).toBe(envelope.salt);
    expect(showroomEnvelope.iv).not.toBe(envelope.iv);
    expect(bytes(showroomEnvelope.iv).length).toBe(12);
    expect(bytes(showroomEnvelope.ct).length).toBeGreaterThan(1024 * 1024);

    const script = showroomHtml.match(/<script>([\s\S]*?)<\/script>/)![1];
    const hash = crypto.createHash('sha256').update(script, 'utf8').digest('base64');
    expect(showroomHtml).toContain(`script-src 'sha256-${hash}'`);
    expect(showroomHtml).toContain("default-src 'none'");
    expect(showroomHtml).toContain("connect-src 'self'");
    expect(showroomHtml).toContain("'renovation-pages:key:v1'");
    expect(showroomHtml).toContain("'./payload.enc.json'");
    expect(showroomHtml).toContain('href="../"');
    expect(showroomHtml).not.toMatch(/<script[^>]+src=/i);
    expect(showroomHtml).not.toMatch(/<link[^>]+href=/i);
    expect(showroomHtml).not.toMatch(/(src|href)\s*=\s*["']?(https?:)?\/\//i);
    expect(showroomHtml).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write/);

    const leakNeedles = [
      PASS,
      '63㎡ 大横厅',
      '力量健身房',
      '咖啡水吧',
      '11560mm',
      '40 万软硬装全包',
      '东端极简玻璃猫房',
      'data:image/',
    ];
    for (const n of leakNeedles) {
      expect(showroomHtml, `showroom/index.html 不应包含 ${n}`).not.toContain(n);
      expect(showroomPayloadText, `showroom/payload.enc.json 不应包含 ${n}`).not.toContain(n);
    }

    expect(showroomDecrypted.format).toBe('renovation-showroom');
    expect(showroomDecrypted.data.rooms).toHaveLength(8);
    expect(showroomDecrypted.floorplan.walls.length).toBeGreaterThan(20);
    const hdAssetKeys: string[] = [];
    for (const room of showroomDecrypted.data.rooms) {
      expect(showroomDecrypted.assets[room.id].pano).toMatch(/^data:image\/webp;base64,/);
      expect(showroomDecrypted.assets[room.id].thumb).toMatch(/^data:image\/webp;base64,/);
      expect(showroomDecrypted.hdManifest[room.id]).toBe(`./hd/${room.id}.enc.json`);
      hdAssetKeys.push(room.id);
      if (Array.isArray(room.lightingVariants)) {
        for (const v of room.lightingVariants) {
          if (v.assetKey !== room.id) {
            expect(showroomDecrypted.assets[v.assetKey].pano).toMatch(/^data:image\/webp;base64,/);
            expect(showroomDecrypted.hdManifest[v.assetKey]).toBe(`./hd/${v.assetKey}.enc.json`);
            hdAssetKeys.push(v.assetKey);
          }
        }
      }
    }

    // 验证所有 9 个 8K HD 分片（含北次卧夜间桌搭）均严格 AES-256-GCM 加密、共享主站 salt 且 IV 互不重复、零原图泄漏
    const seenIvs = new Set([envelope.iv, showroomEnvelope.iv]);
    for (const assetKey of hdAssetKeys) {
      const hdText = fs.readFileSync(path.join(outDir, 'showroom', 'hd', `${assetKey}.enc.json`), 'utf8');
      expect(hdText).not.toContain('data:image/');
      expect(hdText).not.toContain('UklGR'); // base64('RIFF') WebP header must never appear in plaintext
      expect(hdText).not.toContain(PASS);
      const hdEnv: Envelope = JSON.parse(hdText);
      expect(Object.keys(hdEnv).sort()).toEqual(['alg', 'ct', 'iter', 'iv', 'kdf', 'salt', 'v']);
      expect(hdEnv.salt).toBe(envelope.salt);
      expect(seenIvs.has(hdEnv.iv)).toBe(false);
      seenIvs.add(hdEnv.iv);
      const hdPlain = JSON.parse(await browserDecrypt(hdEnv, PASS));
      expect(hdPlain.format).toBe('renovation-showroom-hd');
      expect(hdPlain.roomId).toBe(assetKey);
      expect(hdPlain.dataUrl).toMatch(/^data:image\/webp;base64,/);
      const rawWebp = Buffer.from(hdPlain.dataUrl.split(',')[1], 'base64');
      expect(rawWebp.subarray(0, 4).toString('ascii')).toBe('RIFF');
      expect(rawWebp.subarray(8, 12).toString('ascii')).toBe('WEBP');
    }
    const sampleHdEnv: Envelope = JSON.parse(fs.readFileSync(path.join(outDir, 'showroom', 'hd', 'living.enc.json'), 'utf8'));
    await expect(browserDecrypt(sampleHdEnv, 'wrong passcode 0000')).rejects.toThrow();

    await expect(browserDecrypt(showroomEnvelope, 'wrong passcode 0000')).rejects.toThrow();
    const tampered = Buffer.from(showroomEnvelope.ct, 'base64');
    tampered[9] ^= 0x01;
    await expect(browserDecrypt({ ...showroomEnvelope, ct: tampered.toString('base64') }, PASS)).rejects.toThrow();
  });

  it('finance/index.html 为加密单页且与 public-pages/finance/index.html 完全一致、无明文业务数据', () => {
    const finHtml = fs.readFileSync(path.join(outDir, 'finance', 'index.html'), 'utf8');
    const srcHtml = fs.readFileSync(path.join(ROOT, 'public-pages', 'finance', 'index.html'), 'utf8');
    expect(finHtml).toBe(srcHtml);
    const finEnv = extractFinanceEnvelope(finHtml);
    expect(finEnv.alg).toBe('AES-256-GCM');
    expect(finEnv.kdf).toBe('PBKDF2-SHA256');
    expect(finEnv.iter).toBeGreaterThanOrEqual(310_000);
    const script = finHtml.match(/<script>([\s\S]*?)<\/script>/)![1];
    const hash = crypto.createHash('sha256').update(script, 'utf8').digest('base64');
    expect(finHtml).toContain(`script-src 'sha256-${hash}'`);
    expect(finHtml).toContain("default-src 'none'");
    expect(finHtml).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write|DOMParser/);
    expect(finHtml).not.toContain(PASS);
    expect(finHtml).not.toMatch(/"(operations|timeline|policyDocTitle|mortgageNote|postExtractionWays)"\s*:/);
  });

  it('提供 FINANCE_PRIVATE_DATA_PATH 与 FINANCE_PASSCODE 时可实时加密外部私有财务 JSON', () => {
    const privPath = path.join(tmpRoot, 'private-finance-test.json');
    const finPass = 'test-external-finance-pass-999';
    const marker = '外部私有财务测试标记-XYZ';
    fs.writeFileSync(
      privPath,
      JSON.stringify({
        title: '外部注入账本测试',
        lead: marker,
        operations: [{ id: 'op-x', item: '测试项', practice: '测试做法', amountNote: '—', frequency: '每月' }],
        defaultParams: { principal: 180000, annualRatePct: 3.2, termMonths: 36, monthlySubsidy: 500, prepayMonth: 12, prepayAmount: 30000 },
      }),
    );
    const outExt = path.join(tmpRoot, 'dist-pages-ext-finance');
    const res = runBuild(['--data', dataDir, '--out', outExt], {
      PAGES_PASSCODE: PASS,
      FINANCE_PRIVATE_DATA_PATH: privPath,
      FINANCE_PASSCODE: finPass,
    });
    expect(res.status, res.stderr).toBe(0);
    const finHtml = fs.readFileSync(path.join(outExt, 'finance', 'index.html'), 'utf8');
    expect(finHtml).not.toContain(marker);
    expect(finHtml).not.toContain(finPass);
    const env = extractFinanceEnvelope(finHtml);
    const decoded = JSON.parse(decryptFinanceEnvelope(env, finPass));
    expect(decoded.lead).toBe(marker);
    expect(decoded.defaultParams.principal).toBe(180000);
  });

  it('载荷是 WebCrypto 标准格式：PBKDF2-SHA256 310000 次 + AES-256-GCM，16 字节 salt、12 字节 IV', () => {
    expect(Object.keys(envelope).sort()).toEqual(['alg', 'ct', 'iter', 'iv', 'kdf', 'salt', 'v']);
    expect(envelope).toMatchObject({ v: 1, alg: 'AES-256-GCM', kdf: 'PBKDF2-SHA256', iter: 310000 });
    expect(bytes(envelope.salt).length).toBe(16);
    expect(bytes(envelope.iv).length).toBe(12);
    expect(bytes(envelope.ct).length).toBeGreaterThan(16);
  });

  it('index.html 自包含：通用标题、相对路径取密文、没有任何外链脚本或样式', () => {
    expect(html).toContain('<title>装修资料查看</title>');
    expect(html).toContain("'./payload.enc.json'");
    expect(html).toContain("'./showroom/'");
    expect(html).not.toMatch(/<script[^>]+src=/i);
    expect(html).not.toMatch(/<link[^>]+href=/i);
    expect(html).not.toMatch(/@import/i);
    expect(html).not.toMatch(/(src|href)\s*=\s*["']?(https?:)?\/\//i);
    expect(html).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
  });

  it('CSP 只放行这一段内联脚本（sha256 与脚本内容一致）', () => {
    const script = html.match(/<script>([\s\S]*?)<\/script>/)![1];
    const hash = crypto.createHash('sha256').update(script, 'utf8').digest('base64');
    expect(html).toContain(`script-src 'sha256-${hash}'`);
    expect(html).toContain("default-src 'none'");
    expect(html).toContain("connect-src 'self'");
  });

  it('index.html 和 payload.enc.json 里没有任何明文内容、图片片段、口令或仓库名', () => {
    const b64 = (buf: Buffer) => buf.toString('base64');
    const needles = [
      ...Object.values(SECRET),
      PASS,
      REPO,
      '成员 B',
      '示例户型图',
      '客厅截帧',
      b64(sitePhoto).slice(200, 260),
      b64(privatePhoto).slice(200, 260),
      b64(planSvg).slice(100, 160),
      b64(bigPhoto).slice(500, 560),
      'data:image/',
    ];
    const hits: string[] = [];
    for (const [name, text] of [['index.html', html], ['payload.enc.json', payloadText]] as const) {
      for (const n of needles) if (text.includes(n)) hits.push(`${name}: ${n}`);
    }
    expect(hits).toEqual([]);
  });

  it('每次构建都用新的随机 salt 和 IV', () => {
    const again = path.join(tmpRoot, 'again');
    const res = runBuild(['--data', dataDir, '--out', again], { PAGES_PASSCODE: PASS });
    expect(res.status, res.stderr).toBe(0);
    const env2 = JSON.parse(fs.readFileSync(path.join(again, 'payload.enc.json'), 'utf8')) as Envelope;
    expect(env2.salt).not.toBe(envelope.salt);
    expect(env2.iv).not.toBe(envelope.iv);
    expect(env2.ct).not.toBe(envelope.ct);
    const sr2 = JSON.parse(fs.readFileSync(path.join(again, 'showroom', 'payload.enc.json'), 'utf8')) as Envelope;
    expect(sr2.salt).toBe(env2.salt);
    expect(sr2.salt).not.toBe(showroomEnvelope.salt);
    expect(sr2.iv).not.toBe(showroomEnvelope.iv);
    expect(sr2.iv).not.toBe(env2.iv);
    expect(sr2.ct).not.toBe(showroomEnvelope.ct);
  });
});

describe('GitHub Pages 加密只读版：模拟浏览器解密', () => {
  it('正确口令能完整还原房屋参数、房间、系统、风格、进度和仓库', () => {
    expect(decrypted.format).toBe('renovation-pages');
    expect(decrypted.repo).toBe(REPO);
    for (const k of ['name', 'area', 'layout', 'floor', 'handover', 'household'] as const) expect(decrypted.house[k]).toBe(state.house[k]);
    expect(decrypted.rooms).toEqual(state.rooms);
    expect(decrypted.systems).toEqual(state.systems);
    expect(decrypted.style).toEqual(state.style);
    expect(decrypted.schedule).toEqual(state.schedule);
    expect(decrypted.timeline).toEqual(state.timeline);
    expect(decrypted.timeline.phases).toHaveLength(8);
    expect(decrypted.timeline.leadAlerts).toHaveLength(4);
    expect(decrypted.people.map((p: { name: string }) => p.name)).toContain(SECRET.person);
    expect(decrypted.budget).toEqual({ target: SECRET.budget, ceiling: state.budget.ceiling, note: state.budget.publicNote });
    expect(decrypted.todos.map((t: { title: string }) => t.title)).toContain(SECRET.todo);
    expect(decrypted.records.map((r: { title: string }) => r.title)).toContain(SECRET.record);
    expect(decrypted.model3d.views).toHaveLength(8);
    expect(decrypted.model3d.views.some((v: { id: string }) => v.id === 'sunlight-context')).toBe(true);
    expect(html).toContain('window.__createSunlightSim');
    expect(decrypted.model3d.rooms).toHaveLength(9);
    expect(decrypted.model3d.rooms).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'ensuite', documentRoomId: 'r-master' }),
      expect.objectContaining({ id: 'kitchen', documentRoomId: 'r-dining' }),
    ]));
    expect(html).toContain('fp3d-focus-room');
    expect(decrypted.model3d.cameras).toHaveLength(6);
    expect(decrypted.conceptRenders).toHaveLength(6);
    expect(decrypted.conceptRenders.map((r: { cameraId: string }) => r.cameraId)).toEqual([
      'cam-01',
      'cam-02',
      'cam-03',
      'cam-04',
      'cam-05',
      'cam-06',
    ]);
    for (const r of decrypted.conceptRenders) {
      expect(r.dataUrl).toMatch(/^data:image\/webp;base64,/);
    }
  });

  it('户型图和现场截帧以 data URL 完整打包，视频、超大图和网盘文件只列名字', () => {
    const byId = Object.fromEntries(decrypted.files.map((f: { id: string }) => [f.id, f]));
    expect(byId['sample-floor-plan'].dataUrl).toBe(`data:image/svg+xml;base64,${planSvg.toString('base64')}`);
    expect(byId['f-site'].dataUrl).toBe(`data:image/png;base64,${sitePhoto.toString('base64')}`);
    expect(byId['f-video']).toMatchObject({ kind: 'video', skipped: 'video', dataUrl: null });
    expect(byId['f-big']).toMatchObject({ kind: 'image', skipped: 'too-large', dataUrl: null, size: bigPhoto.length });
    expect(byId['f-drive']).toMatchObject({ skipped: 'unavailable', dataUrl: null });
    for (const f of decrypted.files) {
      expect(f).not.toHaveProperty('key');
      expect(f).not.toHaveProperty('storage');
      expect(f).not.toHaveProperty('visibility');
    }
    expect(decrypted.siteNotes.find((n: { id: string }) => n.id === 'n-1').fileId).toBe('f-site');
  });

  it('错误口令必然解密失败（GCM 认证不通过）', async () => {
    await expect(browserDecrypt(envelope, 'wrong passcode 0000')).rejects.toThrow();
    await expect(browserDecrypt(envelope, PASS + 'x')).rejects.toThrow();
  });

  it('密文被改动一个字节也会解密失败', async () => {
    const ct = Buffer.from(envelope.ct, 'base64');
    ct[5] ^= 0x01;
    await expect(browserDecrypt({ ...envelope, ct: ct.toString('base64') }, PASS)).rejects.toThrow();
  });

  it('口令首尾空白不影响解锁（构建端和浏览器端同样规范化）', async () => {
    expect(JSON.parse(await browserDecrypt(envelope, `  ${PASS}  `)).format).toBe('renovation-pages');
  });
});

describe('GitHub Pages 加密只读版：私密内容剥离', () => {
  it('housePrivate、privateMemo、shares、drive 不在载荷里', () => {
    for (const k of ['housePrivate', 'privateMemo', 'shares', 'drive']) expect(decrypted).not.toHaveProperty(k);
  });

  it('解密后的全文里没有购房费用、私密备忘、分享口令、私密待办 / 记录 / 文件、合同和报价', () => {
    const text = JSON.stringify(decrypted);
    const leaked = [
      SECRET.price,
      SECRET.contract,
      SECRET.propertyFee,
      SECRET.privateNotes,
      SECRET.privateMemo,
      SECRET.shareToken,
      SECRET.driveId,
      SECRET.privateTodo,
      SECRET.privateRecord,
      SECRET.privateFile,
      SECRET.contractFile,
      SECRET.quoteFile,
      SECRET.budgetPrivateNote,
      SECRET.budgetLine,
      privatePhoto.toString('base64').slice(0, 80),
      contractScan.toString('base64').slice(0, 80),
      quoteSheet.toString('base64').slice(0, 80),
    ].filter((s) => text.includes(s));
    expect(leaked).toEqual([]);
    const ids = decrypted.files.map((f: { id: string }) => f.id);
    expect(ids).not.toContain('f-private');
    expect(ids).not.toContain('f-contract');
    expect(ids).not.toContain('f-quote');
    expect(decrypted.siteNotes.find((n: { id: string }) => n.id === 'n-2').fileId).toBeNull();
  });

  it('--include-private 只额外加入私密待办、记录、文件和预算分项，购房费用和合同依旧不打包', async () => {
    const res = runBuild(['--data', dataDir, '--out', outPrivate, '--include-private'], { EDITOR_PASSCODE: PASS });
    expect(res.status, res.stderr).toBe(0);
    const env = JSON.parse(fs.readFileSync(path.join(outPrivate, 'payload.enc.json'), 'utf8')) as Envelope;
    const text = await browserDecrypt(env, PASS);
    const obj = JSON.parse(text);
    expect(obj.includePrivate).toBe(true);
    expect(text).toContain(SECRET.privateTodo);
    expect(text).toContain(SECRET.privateRecord);
    expect(text).toContain(SECRET.privateFile);
    expect(text).toContain(SECRET.quoteFile);
    expect(obj.budget.lines[0]).toMatchObject({ label: SECRET.budgetLine, amount: 12345 });
    for (const s of [SECRET.price, SECRET.contract, SECRET.privateMemo, SECRET.shareToken, SECRET.driveId, SECRET.contractFile]) expect(text).not.toContain(s);
    for (const k of ['housePrivate', 'privateMemo', 'shares', 'drive']) expect(obj).not.toHaveProperty(k);
  });

  it('设计师不可见预算时，默认也不打包预算', async () => {
    const dir = path.join(tmpRoot, 'data-nobudget');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'hub-state.json'), JSON.stringify({ ...state, files: [], budget: { ...state.budget, shareWithDesigner: false } }));
    const out = path.join(tmpRoot, 'out-nobudget');
    const res = runBuild(['--data', dir, '--out', out], { PAGES_PASSCODE: PASS });
    expect(res.status, res.stderr).toBe(0);
    const obj = JSON.parse(await browserDecrypt(JSON.parse(fs.readFileSync(path.join(out, 'payload.enc.json'), 'utf8')), PASS));
    expect(obj.budget).toBeNull();
    expect(JSON.stringify(obj)).not.toContain(SECRET.budget);
  });
});

describe('GitHub Pages 加密只读版：参数校验', () => {
  it('没有口令、口令太短、用仓库公开的示例口令都会拒绝构建', () => {
    const cases: [string[], Record<string, string>][] = [
      [['--data', dataDir, '--out', path.join(tmpRoot, 'x1')], {}],
      [['--data', dataDir, '--out', path.join(tmpRoot, 'x2')], { PAGES_PASSCODE: 'short' }],
      [['--data', dataDir, '--out', path.join(tmpRoot, 'x3')], { PAGES_PASSCODE: 'demo-family-pass' }],
    ];
    for (const [args, env] of cases) {
      const res = runBuild(args, env);
      expect(res.status).not.toBe(0);
      expect(fs.existsSync(args[3])).toBe(false);
    }
  });

  it('缺数据目录、仓库名格式不对、输出目录和数据目录重叠都会拒绝', () => {
    expect(runBuild(['--out', path.join(tmpRoot, 'y1')], { PAGES_PASSCODE: PASS }).status).not.toBe(0);
    expect(runBuild(['--data', dataDir, '--out', path.join(tmpRoot, 'y2'), '--repo', 'not a repo'], { PAGES_PASSCODE: PASS }).status).not.toBe(0);
    expect(runBuild(['--data', dataDir, '--out', path.join(dataDir, 'site')], { PAGES_PASSCODE: PASS }).status).not.toBe(0);
    expect(fs.existsSync(path.join(dataDir, 'site'))).toBe(false);
  });

  it('输出目录 dist-pages 已加入 .gitignore，package.json 有 pages:build', () => {
    const gi = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8').split('\n').map((l) => l.trim());
    expect(gi).toContain('dist-pages/');
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    expect(pkg.scripts['pages:build']).toBe('node scripts/build-gh-pages.mjs');
  });
});
