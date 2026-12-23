import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildShowroom } from '../scripts/build-showroom.mjs';
import { COLLISION_WALLS } from '../shared/floorplan-geometry.mjs';
import { WINDOW_PROBES } from '../shared/sunlight-sim.mjs';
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

  it('数据源包含 8 个空间（含独立主卫）、右手系一致方位、北次卧南短窗与完整 24 张分级 WebP 资源，且全屋导航零穿墙', () => {
    expect(ROOMS).toHaveLength(8);
    const ids = new Set(ROOMS.map((r) => r.id));
    expect(ids.has('master-bath')).toBe(true);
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
      if (room.id === 'bedroom-b') {
        expect(room.trialBadge).toContain('图纸试排');
        expect(room.lightingVariants?.map((v) => v.id)).toEqual([
          'day',
          'day-sofa-closed',
          'day-bed-open',
          'day-bed-closed',
          'night',
          'night-sofa-closed',
          'night-bed-open',
          'night-bed-closed',
        ]);
        for (const v of room.lightingVariants || []) {
          for (const file of [`pano-${v.assetKey}.webp`, `pano-${v.assetKey}-hd.webp`]) {
            const asset = path.join(ROOT, 'public', 'showroom', 'assets', file);
            expect(fs.existsSync(asset), asset).toBe(true);
            expect(fs.statSync(asset).size).toBeGreaterThan(10 * 1024);
          }
        }
      } else {
        expect(room.lightingVariants).toBeUndefined();
      }
    }
    // 更衣区 <-> 主卫 双向经真实门洞直通，说明标签独立保留试排可选
    expect(ROOM_MAP['master-dress'].navHotspots.some((n: any) => n.target === 'master-bath')).toBe(true);
    expect(ROOM_MAP['master-bath'].navHotspots.some((n: any) => n.target === 'master-dress')).toBe(true);
    // 校验全屋所有导航热点前向 1.25m 内均不撞任何墙体或主卧长虹玻璃隔断（防止悬在近处白墙/玻璃穿墙导航）
    const barriers = [
      ...COLLISION_WALLS,
      { id: 'furn-master-flex-partition', x0: 6.74, z0: 8.84, x1: 8.31, z1: 8.94 },
    ];
    const rayHitsBarrier = (ox: number, oz: number, dx: number, dz: number, maxDist: number) => {
      for (const b of barriers) {
        let tmin = 0.05;
        let tmax = maxDist;
        let hit = true;
        for (const [o, d, b0, b1] of [[ox, dx, b.x0, b.x1], [oz, dz, b.z0, b.z1]] as const) {
          if (Math.abs(d) < 1e-8) {
            if (o < b0 || o > b1) { hit = false; break; }
          } else {
            let t1 = (b0 - o) / d;
            let t2 = (b1 - o) / d;
            if (t1 > t2) [t1, t2] = [t2, t1];
            tmin = Math.max(tmin, t1);
            tmax = Math.min(tmax, t2);
            if (tmin > tmax) { hit = false; break; }
          }
        }
        if (hit && tmin >= 0.05 && tmin <= maxDist) return `${b.id}@${tmin.toFixed(2)}m`;
      }
      return null;
    };
    for (const room of ROOMS) {
      for (const nav of room.navHotspots) {
        const phi = nav.u * Math.PI * 2;
        const hit = rayHitsBarrier(room.mapPos.x, room.mapPos.z, Math.cos(phi), Math.sin(phi), 1.35);
        expect(hit, `${room.id} -> ${nav.target} (${nav.label}) 不可撞墙/隔断`).toBeNull();
      }
    }
    expect(FLOORPLAN_DATA.walls.length).toBeGreaterThan(20);
    expect(FLOORPLAN_DATA.floorZones.length).toBeGreaterThan(10);
    // 主卫地板块独立归属 master-bath
    expect(FLOORPLAN_DATA.floorZones.some((z: any) => z.id === 'master-bath' && z.roomId === 'master-bath')).toBe(true);
    // 主卧彩平不含错误东延飘窗台，东侧仅窗洞深度短玻璃
    expect(FLOORPLAN_DATA.furniture.some((f: any) => f.k === 'rect' && f.x0 === 9.9 && f.z0 === 10.25)).toBe(false);
    expect(FLOORPLAN_DATA.windowsV.some((w: number[]) => w[0] === 10.34 && w[1] === 11.55 && w[2] === 12.02)).toBe(true);
    // 北次卧 B 南墙靠东外露短段外窗（严格在主卫东墙 x=10.43 以东，不占主卫共墙）
    const southWin = FLOORPLAN_DATA.windowsH.find((w: number[]) => Math.abs(w[2] - 5.04) < 0.05);
    expect(southWin).toBeDefined();
    expect(southWin![0]).toBeGreaterThan(10.43);
    expect(southWin![1]).toBeLessThan(11.38);
    // 日照探针同步含北次卧南短窗面
    const bedBProbe = WINDOW_PROBES.find((p: any) => p.id === 'bedroom-b-ne');
    expect(bedBProbe?.faces.some((f: any) => f.normal[2] === 1 && f.pos[0] > 10.43)).toBe(true);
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
      const files = [`pano-${room.id}.webp`, `pano-${room.id}-hd.webp`, `thumb-${room.id}.webp`];
      if (Array.isArray(room.lightingVariants)) {
        for (const v of room.lightingVariants) {
          if (v.assetKey !== room.id) files.push(`pano-${v.assetKey}.webp`, `pano-${v.assetKey}-hd.webp`);
        }
      }
      for (const file of files) {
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
