import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  createDefaultFinancePlan,
  createFinancePlanSkeleton,
  DEFAULT_FINANCE_PARAMS,
  hasFinancePlanContent,
} from '../shared/finance-plan.mjs';
import { extractFinanceEnvelope } from '../scripts/build-finance-page.mjs';
import { ROOT } from './helpers';

/**
 * 公开仓库脱敏扫描：仓库里（除 node_modules、dist、data、.git）不能出现任何私人信息、
 * 家庭财务明文、私人照片/视频/PDF 等媒体文件。
 *
 * 注意：测试文件本身也是公开的，不在本文件中写死真实家庭金额数字；
 * 关键词采用片段拼接，结合结构守卫与正则守卫共同防回归。
 */
const k = (...parts: string[]) => parts.join('');

const SENSITIVE: string[] = [
  // 地名与楼盘
  k('朗', '香府'),
  k('朗', '香郡'),
  k('青', '山湖'),
  k('临', '安'),
  k('旭', '辉'),
  k('中', '粮'),
  k('杭', '州'),
  k('星', '颂府'),
  k('耦', '贤里'),
  // 房号与车位
  k('7', '幢'),
  k('7', '栋'),
  k('8', '01'),
  k('6', '44'),
  k('一', '6', '44'),
  k('143', '㎡'),
  k('143', '平'),
  k('138', '.89'),
  k('139', '㎡'),
  // 个人、宠物、口令、账号、路径、服务器
  k('啾', '啾'),
  k('wmy', 'ljn'),
  k('design', '8', '01'),
  k('34.84', '.66.59'),
  k('janrowe', '556'),
  k('425999', '212'),
  k('JianNan', 'Lu'),
  k('jane', 'road'),
  k('/Volumes', '/Road'),
  k('project-', '11e283aa'),
  k('01F1A1', '-3EBEBE'),
  k('dev', '-box'),
  k('langxiang', 'fu'),
  k('lxf', '8', '01'),
  // 家庭财务相关机构/地方政务/银行卡与方案特征词（不含真实金额）
  k('招', '行'),
  k('闪', '电贷'),
  k('杭', '房公委'),
  k('浙', '里办'),
  k('纯公', '积金房贷'),
  k('男方公', '积金'),
  k('配偶公', '积金'),
  k('无需新', '开卡'),
  k('工资卡', '累计实付'),
  k('市公积', '金中心'),
].map((w) => w.toLowerCase());

/** 禁止在业务源码目录（src/、server/、shared/、scripts/、showroom-src/）中硬编码非空家庭财务方案结构 */
const CODE_DIRS = ['src', 'server', 'shared', 'scripts', 'showroom-src'];
const FORBIDDEN_FINANCE_CODE_PATTERNS: Array<{ label: string; re: RegExp }> = [
  { label: '硬编码非空财务 operations 数组', re: /\boperations\s*:\s*\[\s*\{/ },
  { label: '硬编码非空财务 timeline 数组', re: /\btimeline\s*:\s*\[\s*\{/ },
  { label: '硬编码非空财务 rules 数组', re: /\brules\s*:\s*\[\s*\{/ },
  { label: '硬编码非空财务 postExtractionWays 数组', re: /\bpostExtractionWays\s*:\s*\[\s*\{/ },
  { label: '硬编码非空 policyDocTitle', re: /\bpolicyDocTitle\s*:\s*['"][^'"]+['"]/ },
  { label: '硬编码非空 mortgageNote.detail', re: /\bmortgageNote\s*:\s*\{[^}]*detail\s*:\s*['"][^'"]+['"]/s },
];

const FORBIDDEN_MEDIA = ['.jpg', '.jpeg', '.png', '.webp', '.mp4', '.mov', '.pdf', '.heic', '.gif'];
/** 经审图脱敏且构图已核验的意式极简 AI 意向效果图（不含任何真实窗外小区或隐私信息） */
const ALLOWED_CONCEPT_RENDERS = new Set([
  'public/renders/01-wide-hall-behind-sofa.webp',
  'public/renders/02-dining-coffee-bar-kitchen.webp',
  'public/renders/03-study-guest-bedroom.webp',
  'public/renders/04-power-gym-room.webp',
  'public/renders/05-master-suite-dressing-vanity.webp',
  'public/renders/06-balcony-glass-cat-room.webp',
]);
/** 经审图脱敏的 720° 全景展厅 Blender Cycles 离线渲染全景（4K 标准 + 8K 高清分级，含北次卧 B-N5 试排 8 态）与正透视缩略图 */
const ALLOWED_SHOWROOM_ASSETS = new Set([
  'public/showroom/assets/pano-living.webp',
  'public/showroom/assets/pano-dining.webp',
  'public/showroom/assets/pano-balcony.webp',
  'public/showroom/assets/pano-master-sleep.webp',
  'public/showroom/assets/pano-master-dress.webp',
  'public/showroom/assets/pano-master-bath.webp',
  'public/showroom/assets/pano-bedroom-b.webp',
  'public/showroom/assets/pano-bedroom-b-day-sofa-closed.webp',
  'public/showroom/assets/pano-bedroom-b-day-bed-open.webp',
  'public/showroom/assets/pano-bedroom-b-day-bed-closed.webp',
  'public/showroom/assets/pano-bedroom-b-night.webp',
  'public/showroom/assets/pano-bedroom-b-night-sofa-closed.webp',
  'public/showroom/assets/pano-bedroom-b-night-bed-open.webp',
  'public/showroom/assets/pano-bedroom-b-night-bed-closed.webp',
  'public/showroom/assets/pano-bedroom-a.webp',
  'public/showroom/assets/pano-living-hd.webp',
  'public/showroom/assets/pano-dining-hd.webp',
  'public/showroom/assets/pano-balcony-hd.webp',
  'public/showroom/assets/pano-master-sleep-hd.webp',
  'public/showroom/assets/pano-master-dress-hd.webp',
  'public/showroom/assets/pano-master-bath-hd.webp',
  'public/showroom/assets/pano-bedroom-b-hd.webp',
  'public/showroom/assets/pano-bedroom-b-day-sofa-closed-hd.webp',
  'public/showroom/assets/pano-bedroom-b-day-bed-open-hd.webp',
  'public/showroom/assets/pano-bedroom-b-day-bed-closed-hd.webp',
  'public/showroom/assets/pano-bedroom-b-night-hd.webp',
  'public/showroom/assets/pano-bedroom-b-night-sofa-closed-hd.webp',
  'public/showroom/assets/pano-bedroom-b-night-bed-open-hd.webp',
  'public/showroom/assets/pano-bedroom-b-night-bed-closed-hd.webp',
  'public/showroom/assets/pano-bedroom-a-hd.webp',
  'public/showroom/assets/thumb-living.webp',
  'public/showroom/assets/thumb-dining.webp',
  'public/showroom/assets/thumb-balcony.webp',
  'public/showroom/assets/thumb-master-sleep.webp',
  'public/showroom/assets/thumb-master-dress.webp',
  'public/showroom/assets/thumb-master-bath.webp',
  'public/showroom/assets/thumb-bedroom-b.webp',
  'public/showroom/assets/thumb-bedroom-a.webp',
]);
const SKIP_DIRS = new Set(['node_modules', 'dist', 'dist-pages', 'data', '.git']);

function listFiles(dir: string, skipDirs = SKIP_DIRS): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skipDirs.has(e.name)) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      out.push(...listFiles(full, skipDirs));
    } else if (e.isFile() || e.isSymbolicLink()) {
      out.push(full);
    }
  }
  return out;
}

const files = listFiles(ROOT);
const rel = (f: string) => path.relative(ROOT, f).split(path.sep).join('/');

describe('公开仓库脱敏', () => {
  it('扫描到了仓库里的源码、测试、文档、配置和脚本', () => {
    const names = files.map(rel);
    for (const must of ['README.md', 'package.json', 'Dockerfile', 'server/seed.ts', 'src/App.tsx', 'shared/finance-plan.mjs', 'tests/public-sanitization.test.ts', '.env.example']) {
      expect(names, must).toContain(must);
    }
    expect(files.length).toBeGreaterThan(50);
  });

  it('关键词片段拼接后确实是完整关键词（防止扫描规则本身失效）', () => {
    expect(SENSITIVE.length).toBe(42);
    expect(SENSITIVE.every((w) => w.length >= 2)).toBe(true);
  });

  it('任何文件内容和路径里都没有私人或家庭财务敏感关键词', () => {
    const hits: string[] = [];
    for (const f of files) {
      const name = rel(f);
      const lowerName = name.toLowerCase();
      for (const w of SENSITIVE) if (lowerName.includes(w)) hits.push(`${name}（路径）: ${w}`);
      // 已白名单放行的二进制 WebP 图片不按 UTF-8 文本扫描，避免随机压缩字节偶发命中 3 位数字串
      if (lowerName.endsWith('.webp')) continue;
      const text = fs.readFileSync(f).toString('utf8').toLowerCase();
      for (const w of SENSITIVE) {
        const i = text.indexOf(w);
        if (i > -1) {
          const line = text.slice(0, i).split('\n').length;
          hits.push(`${name}:${line}: ${w}`);
        }
      }
    }
    expect(hits).toEqual([]);
  });

  it('业务源码目录中不包含硬编码的私有财务明细结构，且默认财务骨架为空', () => {
    expect(hasFinancePlanContent(createDefaultFinancePlan())).toBe(false);
    expect(hasFinancePlanContent(createFinancePlanSkeleton())).toBe(false);
    expect(DEFAULT_FINANCE_PARAMS.monthlySubsidy).toBe(0);
    expect(DEFAULT_FINANCE_PARAMS.prepayMonth).toBe(0);
    expect(DEFAULT_FINANCE_PARAMS.prepayAmount).toBe(0);

    const hits: string[] = [];
    for (const dir of CODE_DIRS) {
      for (const f of listFiles(path.join(ROOT, dir))) {
        if (!/\.(ts|tsx|js|mjs|cjs|mts|json)$/.test(f)) continue;
        const text = fs.readFileSync(f, 'utf8');
        for (const p of FORBIDDEN_FINANCE_CODE_PATTERNS) {
          if (p.re.test(text)) hits.push(`${rel(f)}: ${p.label}`);
        }
      }
    }
    expect(hits).toEqual([]);
  });

  it('public-pages/finance/index.html 仅包含合规密文信封与脱敏静态壳，无未加密财务载荷', () => {
    const finPath = path.join(ROOT, 'public-pages', 'finance', 'index.html');
    const html = fs.readFileSync(finPath, 'utf8');
    const env = extractFinanceEnvelope(html);
    expect(env.alg).toBe('AES-256-GCM');
    expect(env.kdf).toBe('PBKDF2-SHA256');
    expect(env.iter).toBeGreaterThanOrEqual(310_000);
    expect(html).not.toMatch(/"(operations|timeline|policyDocTitle|mortgageNote|postExtractionWays)"\s*:/);
  });

  it('构建产物 dist/（如已存在）同样满足零敏感关键词与零未加密财务载荷', () => {
    const distDir = path.join(ROOT, 'dist');
    if (!fs.existsSync(distDir)) return;
    // 打包后的第三方库（React/Three.js/Hono）里可能偶然包含 3 位纯数字常量，因此对 bundle 排除 3 位纯数字，保留所有其余敏感词与全部财务词
    const distSensitive = SENSITIVE.filter((w) => !/^\d{3}$/.test(w));
    const distFiles = listFiles(distDir, new Set(['node_modules', '.git']));
    const hits: string[] = [];
    for (const f of distFiles) {
      if (!/\.(html|js|mjs|cjs|css|json|svg)$/i.test(f)) continue;
      const raw = fs.readFileSync(f, 'utf8');
      const lower = raw.toLowerCase();
      const words = rel(f).endsWith('finance/index.html') ? SENSITIVE : distSensitive;
      for (const w of words) {
        if (lower.includes(w)) hits.push(`${rel(f)}: ${w}`);
      }
      if (/"(operations|timeline|policyDocTitle|mortgageNote|postExtractionWays)"\s*:/.test(raw)) {
        hits.push(`${rel(f)}: 未加密财务载荷结构`);
      }
    }
    expect(hits).toEqual([]);
  });

  it('没有任何私人照片、视频或 PDF 文件，示例图只允许 SVG（仅放行 6 张 AI 意向图与 24 张脱敏 720° 展厅分级图）', () => {
    const allowedMedia = new Set([...ALLOWED_CONCEPT_RENDERS, ...ALLOWED_SHOWROOM_ASSETS]);
    const media = files
      .map(rel)
      .filter((n) => FORBIDDEN_MEDIA.some((ext) => n.toLowerCase().endsWith(ext)))
      .filter((n) => !allowedMedia.has(n));
    expect(media).toEqual([]);
    for (const renderRel of allowedMedia) {
      const full = path.join(ROOT, renderRel);
      expect(fs.existsSync(full), renderRel).toBe(true);
      const maxBytes = renderRel.endsWith('-hd.webp')
        ? 1200 * 1024
        : renderRel.includes('/pano-')
          ? 450 * 1024
          : 200 * 1024;
      expect(fs.statSync(full).size, `${renderRel} 应合理压缩`).toBeLessThan(maxBytes);
    }
    expect(files.map(rel).some((n) => n.endsWith('panos-bundle.js'))).toBe(false);
    const seedAssets = fs.readdirSync(path.join(ROOT, 'seed-assets'));
    expect(seedAssets.length).toBeGreaterThan(0);
    expect(seedAssets.every((n) => n.endsWith('.svg'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'public', 'plans'))).toBe(false);
  });

  it('.gitignore 排除了数据目录、环境变量、私有财务文件与媒体文件', () => {
    const gi = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8').split('\n').map((l) => l.trim());
    for (const must of [
      'node_modules/',
      'dist/',
      'data/',
      '.env',
      'finance-private*.json',
      'finance-plan*.json',
      '*.local.json',
      '*.jpg',
      '*.png',
      '*.mp4',
      '*.pdf',
    ]) {
      expect(gi, must).toContain(must);
    }
  });

  it('开发默认家人口令是通用示例口令', async () => {
    const { DEV_EDITOR_PASSCODE } = await import('../server/config');
    expect(DEV_EDITOR_PASSCODE).toBe('demo-family-pass');
  });
});
