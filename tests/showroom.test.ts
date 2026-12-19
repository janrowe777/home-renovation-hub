import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildShowroom } from '../scripts/build-showroom.mjs';
import { ROOMS, ROOM_MAP, UI_COPY } from '../showroom-src/data.js';
import { FLOORPLAN_DATA } from '../showroom-src/floorplan-data.js';
import { makeHub, ROOT, type TestCtx } from './helpers';

describe('720° 全景展厅：静态产物与动态站路由', () => {
  const tmpStatic = fs.mkdtempSync(path.join(os.tmpdir(), 'showroom-static-'));
  let ctx: TestCtx;

  beforeAll(async () => {
    fs.writeFileSync(path.join(tmpStatic, 'index.html'), '<!doctype html><html><body>main-app</body></html>');
    await buildShowroom(path.join(tmpStatic, 'showroom'));
    ctx = await makeHub({ STATIC_DIR: tmpStatic });
  });

  afterAll(async () => {
    await ctx.cleanup();
    fs.rmSync(tmpStatic, { recursive: true, force: true });
  });

  it('数据源包含 7 个空间、右手系一致方位、校正主卧飘窗与完整 21 张分级 WebP 资源', () => {
    expect(ROOMS).toHaveLength(7);
    const ids = new Set(ROOMS.map((r) => r.id));
    for (const room of ROOMS) {
      expect(ROOM_MAP[room.id]).toBe(room);
      expect(room.compassSign, `${room.id} 必须为右手系`).toBe(1);
      expect(room.northOffsetDeg, `${room.id} 统一正东基准`).toBe(90);
      for (const nav of room.navHotspots) {
        expect(ids.has(nav.target), `${room.id} -> ${nav.target}`).toBe(true);
      }
      expect(room.detailPins.length).toBeGreaterThanOrEqual(3);
      for (const file of [`pano-${room.id}.webp`, `pano-${room.id}-hd.webp`, `thumb-${room.id}.webp`]) {
        const asset = path.join(ROOT, 'public', 'showroom', 'assets', file);
        expect(fs.existsSync(asset), asset).toBe(true);
        expect(fs.statSync(asset).size).toBeGreaterThan(10 * 1024);
      }
    }
    expect(FLOORPLAN_DATA.walls.length).toBeGreaterThan(20);
    expect(FLOORPLAN_DATA.floorZones.length).toBeGreaterThan(10);
    // 主卧彩平不含错误东延飘窗台，东侧仅窗洞深度短玻璃
    expect(FLOORPLAN_DATA.furniture.some((f: any) => f.k === 'rect' && f.x0 === 9.9 && f.z0 === 10.25)).toBe(false);
    expect(FLOORPLAN_DATA.windowsV.some((w: number[]) => w[0] === 10.34 && w[1] === 11.55 && w[2] === 12.02)).toBe(true);
    expect(UI_COPY.backDocHref).toBe('../');
    expect(UI_COPY.backDocLabel).toContain('返回协同文档');
  });

  it('/showroom 自动 302 跳转至 /showroom/，且 /showroom/ 与全部静态资源返回 HTTP 200', async () => {
    const redir = await ctx.app.request('/showroom');
    expect(redir.status).toBe(302);
    expect(redir.headers.get('location')).toBe('/showroom/');

    const htmlRes = await ctx.app.request('/showroom/');
    expect(htmlRes.status).toBe(200);
    expect(htmlRes.headers.get('content-type')).toContain('text/html');
    const html = await htmlRes.text();
    expect(html).toContain('./assets/styles.css');
    expect(html).toContain('./assets/app.js');
    expect(html).not.toContain('panos-bundle.js');

    const jsRes = await ctx.app.request('/showroom/assets/app.js');
    expect(jsRes.status).toBe(200);
    expect(jsRes.headers.get('content-type')).toContain('text/javascript');
    const jsText = await jsRes.text();
    expect(jsText).toContain('返回协同文档');

    const cssRes = await ctx.app.request('/showroom/assets/styles.css');
    expect(cssRes.status).toBe(200);
    expect(cssRes.headers.get('content-type')).toContain('text/css');
    expect(await cssRes.text()).toContain('.back-doc-pill');

    for (const room of ROOMS) {
      for (const file of [`pano-${room.id}.webp`, `pano-${room.id}-hd.webp`, `thumb-${room.id}.webp`]) {
        const res = await ctx.app.request(`/showroom/assets/${file}`);
        expect(res.status, file).toBe(200);
        expect(res.headers.get('content-type')).toBe('image/webp');
        const buf = Buffer.from(await res.arrayBuffer());
        expect(buf.subarray(0, 4).toString('ascii')).toBe('RIFF');
        expect(buf.subarray(8, 12).toString('ascii')).toBe('WEBP');
      }
    }
  });

  it('不影响主站 /、/api/health、/finance/ 既有路由', async () => {
    const rootRes = await ctx.app.request('/');
    expect(rootRes.status).toBe(200);
    expect(await rootRes.text()).toContain('main-app');

    const healthRes = await ctx.app.request('/api/health');
    expect(healthRes.status).toBe(200);
    expect((await healthRes.json()).ok).toBe(true);

    const finRes = await ctx.app.request('/finance/');
    expect(finRes.status).toBe(200);
    expect(await finRes.text()).toContain('AES-256-GCM');
  });

  it('主站 React 源码包含 720° 全景展厅相对路径入口', () => {
    const topBar = fs.readFileSync(path.join(ROOT, 'src', 'components', 'TopBar.tsx'), 'utf8');
    const docPage = fs.readFileSync(path.join(ROOT, 'src', 'pages', 'DocumentPage.tsx'), 'utf8');
    expect(topBar).toContain('href="./showroom/"');
    expect(topBar).toContain('720° 全景展厅');
    expect(docPage).toContain('href="./showroom/"');
    expect(docPage).toContain('720° 全景展厅');
  });
});
