// 通用 720° 全景展厅引擎（零 innerHTML、零硬编码房屋文案，兼容在线动态站与加密只读站）

import { createMinimap, createFloorplan2D } from './floorplan.js';
import { createPanoViewer } from './viewer3d.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = String(v);
      else if (k === 'style' && typeof v === 'string') el.setAttribute('style', v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, String(v));
    }
  }
  const appendChild = (c) => {
    if (c === null || c === undefined || c === false || c === '') return;
    if (Array.isArray(c)) {
      c.forEach(appendChild);
      return;
    }
    el.append(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
  };
  children.forEach(appendChild);
  return el;
}

function iconSvg(viewBox, w, hPx, shapes, extra = {}) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', viewBox);
  svg.setAttribute('width', String(w));
  svg.setAttribute('height', String(hPx));
  svg.setAttribute('fill', extra.fill ?? 'none');
  if (extra.stroke !== false) svg.setAttribute('stroke', extra.stroke ?? 'currentColor');
  if (extra.strokeWidth) svg.setAttribute('stroke-width', String(extra.strokeWidth));
  if (extra.linecap) svg.setAttribute('stroke-linecap', extra.linecap);
  if (extra.linejoin) svg.setAttribute('stroke-linejoin', extra.linejoin);
  if (extra.ariaHidden !== false) svg.setAttribute('aria-hidden', 'true');
  for (const [tag, attrs] of shapes) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
    svg.appendChild(node);
  }
  return svg;
}

function buildStageDom(appEl, ui, firstRoom) {
  appEl.replaceChildren();
  appEl.dataset.mode = 'roam';

  const panoCanvasWrap = h('div', { id: 'pano-canvas-wrap', class: 'pano-canvas-wrap' });
  const hotspotLayer = h('div', { id: 'hotspot-layer', class: 'hotspot-layer', 'aria-label': '空间热点与亮点标注' });
  const panoStage = h('main', { id: 'pano-stage', class: 'pano-stage' }, panoCanvasWrap, hotspotLayer);

  const planCanvasWrap = h('div', { id: 'plan-canvas-wrap', class: 'plan-canvas-wrap' });
  const planHoverCard = h('div', { id: 'plan-hover-card', class: 'plan-hover-card' });
  const planDotRail = h(
    'aside',
    { class: 'plan-dot-rail', 'aria-label': '平面图层控制' },
    h(
      'button',
      { type: 'button', class: 'plan-dot-btn is-active', 'data-plan-opt': 'showDimensions', title: '切换实测尺寸标注' },
      h('span', { class: 'plan-dot-circle' }),
      h('span', { class: 'plan-dot-text', text: '尺寸标注' }),
    ),
    h(
      'button',
      { type: 'button', class: 'plan-dot-btn is-active', 'data-plan-opt': 'showColoredFurniture', title: '切换精装彩平与建筑线稿' },
      h('span', { class: 'plan-dot-circle' }),
      h('span', { class: 'plan-dot-text', text: '彩平家具' }),
    ),
    h(
      'button',
      { type: 'button', class: 'plan-dot-btn', 'data-plan-opt': 'showOverlays', title: ui.overlayButtonTitle },
      h('span', { class: 'plan-dot-circle plan-dot-warm' }),
      h('span', { class: 'plan-dot-text', text: ui.overlayButtonLabel }),
    ),
    h(
      'button',
      { type: 'button', class: 'plan-dot-btn is-active', 'data-plan-opt': 'showPins', title: ui.pinsButtonTitle },
      h('span', { class: 'plan-dot-circle plan-dot-blue' }),
      h('span', { class: 'plan-dot-text', text: '全景机位' }),
    ),
  );
  const planStage = h(
    'section',
    { id: 'plan-stage', class: 'plan-stage', 'aria-label': ui.planAriaLabel },
    h('div', { class: 'plan-stage-inner' }, planDotRail, planCanvasWrap, planHoverCard),
  );

  const minimapRoomTitle = h('span', { id: 'minimap-room-title', text: firstRoom.name });
  const minimapRoomArea = h('span', { id: 'minimap-room-area', class: 'minimap-area-pill', text: firstRoom.area });
  const minimapBody = h('div', { id: 'minimap-body', class: 'minimap-body' });
  const minimapExpandBtn = h(
    'button',
    { type: 'button', id: 'minimap-expand-btn', class: 'minimap-expand-btn', title: '放大 / 还原小地图', 'aria-label': '放大或还原小地图' },
    iconSvg('0 0 16 16', 13, 13, [['path', { d: 'M10 2.5h3.5V6M6 13.5H2.5V10M13.5 2.5L9.2 6.8M2.5 13.5l4.3-4.3' }]], {
      strokeWidth: 1.6,
      linecap: 'round',
      linejoin: 'round',
    }),
  );
  const minimapCard = h(
    'aside',
    { id: 'minimap-card', class: 'minimap-card', 'aria-label': '户型雷达导航小地图' },
    h(
      'div',
      { class: 'minimap-header' },
      h(
        'div',
        { class: 'minimap-loc' },
        iconSvg('0 0 18 18', 14, 14, [['path', { d: 'M9 1.6a5.2 5.2 0 0 0-5.2 5.2c0 3.7 4.4 8.6 4.7 9a.7.7 0 0 0 1 0c.3-.4 4.7-5.3 4.7-9A5.2 5.2 0 0 0 9 1.6zm0 7.1a1.9 1.9 0 1 1 0-3.8 1.9 1.9 0 0 1 0 3.8z' }]], {
          fill: 'currentColor',
          stroke: false,
        }),
        minimapRoomTitle,
      ),
      minimapRoomArea,
    ),
    minimapBody,
    minimapExpandBtn,
  );

  const topModeBar = h(
    'nav',
    { class: 'top-mode-bar', 'aria-label': '视角模式切换' },
    h(
      'button',
      { type: 'button', class: 'mode-tab is-active', 'data-mode': 'roam' },
      iconSvg(
        '0 0 18 18',
        15,
        15,
        [
          ['circle', { cx: '9.4', cy: '3.6', r: '1.5' }],
          ['path', { d: 'M6.4 15.5l1.6-4.2 1.8 1.5v3.2M5.5 9.2l2.6-2.4 2.5 1.2 2.2-1.4' }],
        ],
        { strokeWidth: 1.6, linecap: 'round', linejoin: 'round' },
      ),
      h('span', { text: '漫游' }),
    ),
    h(
      'button',
      { type: 'button', class: 'mode-tab', 'data-mode': 'plan' },
      iconSvg(
        '0 0 18 18',
        15,
        15,
        [
          ['rect', { x: '2.5', y: '2.8', width: '13', height: '12.4', rx: '1.5' }],
          ['path', { d: 'M8.5 2.8v6.2h7M2.5 9.6h4.2v5.6' }],
        ],
        { strokeWidth: 1.5, linecap: 'round', linejoin: 'round' },
      ),
      h('span', { text: '平面户型' }),
    ),
  );

  const isStandaloneFile = typeof window !== 'undefined' && window.location && window.location.protocol === 'file:';
  const backDocLink = isStandaloneFile
    ? null
    : h(
        'a',
        { id: 'btn-back-doc', class: 'back-doc-pill', href: ui.backDocHref || '../', title: '返回协同文档主页面' },
        h('span', { text: ui.backDocLabel || '返回协同文档 ↩' }),
      );

  const topRightControls = h(
    'div',
    { class: 'top-right-controls' },
    backDocLink,
    h(
      'button',
      { type: 'button', id: 'btn-space-badge', class: 'space-count-pill', title: ui.spaceBadgeTitle },
      h('span', { class: 'space-dot' }),
      h('span', { text: ui.spaceBadgeLabel }),
    ),
    h(
      'button',
      { type: 'button', id: 'btn-fullscreen', class: 'float-circle-btn', title: '全屏沉浸模式', 'aria-label': '切换全屏' },
      iconSvg('0 0 18 18', 16, 16, [['path', { d: 'M11.5 2.8h3.7v3.7M6.5 15.2H2.8v-3.7M15.2 2.8l-4.4 4.4M2.8 15.2l4.4-4.4' }]], {
        strokeWidth: 1.6,
        linecap: 'round',
        linejoin: 'round',
      }),
    ),
    h(
      'button',
      { type: 'button', id: 'btn-snapshot', class: 'float-circle-btn', title: '保存当前视角高清快照（PNG）', 'aria-label': '保存当前视角快照' },
      iconSvg(
        '0 0 18 18',
        16,
        16,
        [
          ['path', { d: 'M2.8 6.4a1.6 1.6 0 0 1 1.6-1.6h1.6l1-1.5h4l1 1.5h1.6a1.6 1.6 0 0 1 1.6 1.6v6.8a1.6 1.6 0 0 1-1.6 1.6H4.4a1.6 1.6 0 0 1-1.6-1.6V6.4z' }],
          ['circle', { cx: '9', cy: '9.7', r: '2.4' }],
        ],
        { strokeWidth: 1.6, linecap: 'round', linejoin: 'round' },
      ),
    ),
    h(
      'button',
      { type: 'button', id: 'btn-home', class: 'float-circle-btn', title: ui.homeButtonTitle, 'aria-label': '返回主视角' },
      iconSvg('0 0 18 18', 16, 16, [['path', { d: 'M2.8 8.4L9 3.2l6.2 5.2M4.8 7.6v6.8a.8.8 0 0 0 .8.8h6.8a.8.8 0 0 0 .8-.8V7.6' }]], {
        strokeWidth: 1.6,
        linecap: 'round',
        linejoin: 'round',
      }),
    ),
  );

  const tourBanner = h(
    'div',
    { id: 'tour-banner', class: 'tour-banner', role: 'status' },
    h(
      'div',
      { class: 'tour-banner-row' },
      h('span', { class: 'tour-live-dot' }),
      h('span', { id: 'tour-banner-text', text: '全屋巡航导览中' }),
      h('button', { type: 'button', id: 'tour-stop-btn', class: 'tour-stop-btn', text: '暂停接管' }),
    ),
    h('div', { class: 'tour-progress-track' }, h('div', { id: 'tour-progress-fill', class: 'tour-progress-fill' })),
  );

  const roomDock = h(
    'section',
    { id: 'room-dock', class: 'room-dock', 'aria-label': '房间选择缩略图栏' },
    h(
      'div',
      { class: 'room-dock-head' },
      h('span', { class: 'room-dock-title', text: ui.roomDockTitle }),
      h(
        'button',
        { type: 'button', id: 'room-dock-close', class: 'room-dock-close', 'aria-label': '收起房间选择' },
        iconSvg('0 0 18 18', 15, 15, [['path', { d: 'M4.5 6.8L9 11.2l4.5-4.4' }]], { strokeWidth: 1.8, linecap: 'round' }),
      ),
    ),
    h('div', { id: 'room-dock-list', class: 'room-dock-list' }),
  );

  const materialsDrawer = h(
    'aside',
    { id: 'materials-drawer', class: 'materials-drawer', 'aria-label': '选材清单与预算分配' },
    h(
      'div',
      { class: 'drawer-header' },
      h('div', null, h('div', { class: 'drawer-title', text: ui.drawerTitle }), h('div', { class: 'drawer-sub', text: ui.drawerSub })),
      h(
        'button',
        { type: 'button', id: 'drawer-close-btn', class: 'drawer-close-btn', 'aria-label': '关闭选材清单' },
        iconSvg('0 0 18 18', 16, 16, [['path', { d: 'M4.5 4.5l9 9M13.5 4.5l-9 9' }]], { strokeWidth: 1.8, linecap: 'round' }),
      ),
    ),
    h(
      'div',
      { class: 'drawer-tabs' },
      h('button', { type: 'button', class: 'drawer-tab is-active', 'data-tab': 'room', text: '当前空间选材' }),
      h('button', { type: 'button', class: 'drawer-tab', 'data-tab': 'budget', text: ui.budgetTabLabel }),
    ),
    h('div', { id: 'materials-content', class: 'drawer-body' }),
  );

  const autoPopover = h(
    'div',
    { id: 'auto-popover', class: 'tool-popover auto-popover', role: 'menu' },
    h('div', { class: 'popover-title', text: '环视导览模式' }),
    h(
      'button',
      { type: 'button', class: 'popover-item', 'data-auto-opt': 'room' },
      h('div', null, h('div', { class: 'popover-item-title', text: '单房电影级缓转' }), h('div', { class: 'popover-item-desc', text: '保持当前空间缓慢 360° 巡览' })),
      h('span', { class: 'popover-check' }),
    ),
    h(
      'button',
      { type: 'button', class: 'popover-item', 'data-auto-opt': 'tour' },
      h('div', null, h('div', { class: 'popover-item-title', text: ui.autoTourTitle }), h('div', { class: 'popover-item-desc', text: '每房约 8 秒缓转后丝滑推镜切房' })),
      h('span', { class: 'popover-check' }),
    ),
    h(
      'button',
      { type: 'button', class: 'popover-item is-active', 'data-auto-opt': 'off' },
      h('div', null, h('div', { class: 'popover-item-title', text: '手动自由探索' }), h('div', { class: 'popover-item-desc', text: '拖拽环视 · 滚轮缩放视角' })),
      h('span', { class: 'popover-check' }),
    ),
  );

  const morePopover = h(
    'div',
    { id: 'more-popover', class: 'tool-popover more-popover', role: 'menu' },
    h('div', { class: 'popover-title', text: '观展偏好设置' }),
    h(
      'div',
      { class: 'popover-row' },
      h('span', { class: 'popover-row-label', text: '空间跳转与亮点热点' }),
      h('button', { type: 'button', id: 'toggle-hotspots-btn', class: 'ios-switch is-on', 'aria-label': '切换热点显隐' }, h('span', { class: 'ios-switch-thumb' })),
    ),
    h('div', { class: 'popover-divider' }),
    h('div', { class: 'popover-subhead', text: '光影氛围滤镜' }),
    h(
      'div',
      { class: 'filter-seg' },
      h('button', { type: 'button', class: 'filter-seg-btn is-active', 'data-filter-opt': 'daylight', text: '自然日光' }),
      h('button', { type: 'button', class: 'filter-seg-btn', 'data-filter-opt': 'dusk', text: '微暖暮色' }),
    ),
    h('div', { class: 'popover-divider' }),
    h(
      'button',
      { type: 'button', id: 'btn-reset-view', class: 'popover-action-btn' },
      iconSvg('0 0 18 18', 15, 15, [['path', { d: 'M3.2 9a5.8 5.8 0 1 0 1.7-4.1L2.8 7M2.8 3.6V7h3.4' }]], {
        strokeWidth: 1.6,
        linecap: 'round',
        linejoin: 'round',
      }),
      h('span', { text: '复位当前空间最佳视角' }),
    ),
    h(
      'button',
      { type: 'button', id: 'btn-more-fullscreen', class: 'popover-action-btn' },
      iconSvg('0 0 18 18', 15, 15, [['path', { d: 'M11.5 2.8h3.7v3.7M6.5 15.2H2.8v-3.7M15.2 2.8l-4.4 4.4M2.8 15.2l4.4-4.4' }]], {
        strokeWidth: 1.6,
        linecap: 'round',
        linejoin: 'round',
      }),
      h('span', { text: '切换全屏沉浸看房' }),
    ),
  );

  const pinModalBackdrop = h(
    'div',
    { id: 'pin-modal-backdrop', class: 'pin-modal-backdrop', role: 'dialog', 'aria-modal': 'true', 'aria-label': '空间工艺亮点详情' },
    h('div', { id: 'pin-modal-card', class: 'pin-modal-card' }),
  );

  const bottomToolbar = h(
    'footer',
    { class: 'bottom-toolbar', 'aria-label': '展厅主工具栏' },
    h(
      'div',
      { class: 'toolbar-brand' },
      h('div', { class: 'toolbar-title', text: ui.pageTitle }),
      h('div', { id: 'toolbar-room-sub', class: 'toolbar-sub', text: `${firstRoom.name} · ${firstRoom.area}` }),
    ),
    h(
      'div',
      { class: 'toolbar-actions' },
      h(
        'button',
        { type: 'button', id: 'btn-rooms', class: 'tool-btn' },
        iconSvg(
          '0 0 22 22',
          20,
          20,
          [
            ['path', { d: 'M3.5 9.8L11 3.8l7.5 6M5.5 8.8v8.4a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1V8.8' }],
            ['path', { d: 'M11.5 12.2l4 2.4-2.2.8-.8 2.2-1-5.4z' }],
          ],
          { strokeWidth: 1.6, linecap: 'round', linejoin: 'round' },
        ),
        h('span', { text: '房间选择' }),
      ),
      h(
        'button',
        { type: 'button', id: 'btn-materials', class: 'tool-btn' },
        iconSvg(
          '0 0 22 22',
          20,
          20,
          [
            ['rect', { x: '4.5', y: '3.5', width: '13', height: '15', rx: '2' }],
            ['path', { d: 'M8 8.2h6M8 11.6h6M8 15h4' }],
          ],
          { strokeWidth: 1.6, linecap: 'round', linejoin: 'round' },
        ),
        h('span', { text: '选材清单' }),
      ),
      h(
        'button',
        { type: 'button', id: 'btn-minimap', class: 'tool-btn is-active' },
        iconSvg(
          '0 0 22 22',
          20,
          20,
          [
            ['rect', { x: '3.5', y: '4.5', width: '15', height: '13', rx: '2' }],
            ['path', { d: 'M10.5 4.5v6.5h8M3.5 11.5h5v6' }],
            ['circle', { cx: '14.5', cy: '14.5', r: '1.4', fill: 'currentColor', stroke: 'none' }],
          ],
          { strokeWidth: 1.6, linecap: 'round', linejoin: 'round' },
        ),
        h('span', { text: '户型导航' }),
      ),
      h(
        'button',
        { type: 'button', id: 'btn-auto', class: 'tool-btn' },
        iconSvg(
          '0 0 22 22',
          20,
          20,
          [
            ['path', { d: 'M17.8 11a6.8 6.8 0 1 1-2-4.8' }],
            ['path', { d: 'M16.2 3.8v2.8h-2.8' }],
            ['polygon', { points: '9.6,8.4 14.2,11 9.6,13.6', fill: 'currentColor', stroke: 'none' }],
          ],
          { strokeWidth: 1.6, linecap: 'round', linejoin: 'round' },
        ),
        h('span', { id: 'btn-auto-label', text: '自动环视' }),
      ),
      h(
        'button',
        { type: 'button', id: 'btn-more', class: 'tool-btn' },
        iconSvg(
          '0 0 22 22',
          20,
          20,
          [
            ['circle', { cx: '11', cy: '11', r: '7.5' }],
            ['circle', { cx: '7.8', cy: '11', r: '1', fill: 'currentColor', stroke: 'none' }],
            ['circle', { cx: '11', cy: '11', r: '1', fill: 'currentColor', stroke: 'none' }],
            ['circle', { cx: '14.2', cy: '11', r: '1', fill: 'currentColor', stroke: 'none' }],
          ],
          { strokeWidth: 1.6 },
        ),
        h('span', { text: '更多' }),
      ),
    ),
  );

  const studyLightingToggle = h('div', {
    id: 'study-lighting-toggle',
    class: 'study-lighting-toggle',
    role: 'group',
    'aria-label': '书房同角度昼夜灯光切换',
    hidden: 'hidden',
  });

  const toastEl = h('div', { id: 'toast', class: 'toast', role: 'status', 'aria-live': 'polite' });

  appEl.append(
    panoStage,
    planStage,
    minimapCard,
    topModeBar,
    studyLightingToggle,
    topRightControls,
    tourBanner,
    roomDock,
    materialsDrawer,
    autoPopover,
    morePopover,
    pinModalBackdrop,
    bottomToolbar,
    toastEl,
  );
}

export function mountShowroomApp(appEl, { data, floorplan, assets = null, loadHdAsset = null }) {
  const ROOMS = data.rooms;
  const ROOM_MAP = Object.fromEntries(ROOMS.map((r) => [r.id, r]));
  const BUDGET_SUMMARY = data.budgetSummary;
  const STYLE_PALETTE = data.stylePalette;
  const UI = data.uiCopy;
  const firstRoom = ROOMS[0];

  if (UI.pageTitle) document.title = UI.pageTitle;
  buildStageDom(appEl, UI, firstRoom);

  const qs = (sel, root = appEl) => root.querySelector(sel);
  const qsa = (sel, root = appEl) => [...root.querySelectorAll(sel)];

  function resolveThumbSrc(roomId) {
    if (assets && assets[roomId] && assets[roomId].thumb) return assets[roomId].thumb;
    if (window.__PANO_ASSETS__ && window.__PANO_ASSETS__[roomId] && window.__PANO_ASSETS__[roomId].thumb) {
      return window.__PANO_ASSETS__[roomId].thumb;
    }
    return `./assets/thumb-${roomId}.webp`;
  }

  function showToast(msg) {
    const el = qs('#toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('is-visible');
    clearTimeout(el._timer);
    el._timer = setTimeout(() => el.classList.remove('is-visible'), 2400);
  }

  const state = {
    mode: 'roam',
    roomId: firstRoom.id,
    minimapVisible: true,
    minimapExpanded: false,
    hotspotsVisible: true,
    roomDockOpen: false,
    materialsOpen: false,
    materialsTab: 'room',
    materialsRoomId: firstRoom.id,
    autoMode: 'off',
    autoMenuOpen: false,
    moreMenuOpen: false,
    lightingFilter: 'daylight',
    activePinId: null,
    planOpts: {
      showDimensions: true,
      showColoredFurniture: true,
      showOverlays: false,
      showPins: true,
    },
  };

  const panoStage = qs('#pano-stage');
  const panoCanvasWrap = qs('#pano-canvas-wrap');
  const hotspotLayer = qs('#hotspot-layer');
  const minimapCard = qs('#minimap-card');
  const minimapRoomTitle = qs('#minimap-room-title');
  const minimapRoomArea = qs('#minimap-room-area');
  const minimapBody = qs('#minimap-body');
  const planStage = qs('#plan-stage');
  const planCanvasWrap = qs('#plan-canvas-wrap');
  const planHoverCard = qs('#plan-hover-card');
  const toolbarRoomSub = qs('#toolbar-room-sub');
  const studyLightingToggle = qs('#study-lighting-toggle');
  const roomDock = qs('#room-dock');
  const roomDockList = qs('#room-dock-list');
  const materialsDrawer = qs('#materials-drawer');
  const materialsContent = qs('#materials-content');
  const pinModalBackdrop = qs('#pin-modal-backdrop');
  const pinModalCard = qs('#pin-modal-card');
  const autoPopover = qs('#auto-popover');
  const morePopover = qs('#more-popover');
  const tourBanner = qs('#tour-banner');
  const tourBannerText = qs('#tour-banner-text');
  const tourProgressBar = qs('#tour-progress-fill');

  const hotspotDomMap = new Map();

  const minimap = createMinimap(minimapBody, floorplan, ROOMS, {
    onSelectRoom: (rid) => {
      stopAuto();
      viewer.goToRoom(rid);
    },
  });

  const plan2d = createFloorplan2D(planCanvasWrap, floorplan, ROOMS, {
    onSelectRoom: (rid) => {
      stopAuto();
      setMode('roam');
      viewer.goToRoom(rid, { force: true });
    },
    onHoverRoom: (rid) => {
      updatePlanHoverCard(rid);
    },
  });

  function syncLightingToggleUI() {
    const room = ROOM_MAP[state.roomId];
    const variants = room && Array.isArray(room.lightingVariants) && room.lightingVariants.length > 1 ? room.lightingVariants : null;
    if (!variants || state.mode !== 'roam') {
      studyLightingToggle.setAttribute('hidden', 'hidden');
      studyLightingToggle.replaceChildren();
      return;
    }
    const activeVar = viewer.getRoomVariant(state.roomId) || variants[0];
    studyLightingToggle.removeAttribute('hidden');

    const isMultiAxis = variants.some((v) => v.light && v.furn && v.door);
    if (isMultiAxis) {
      const curLight = activeVar.light || 'day';
      const curFurn = activeVar.furn || 'sofa';
      const curDoor = activeVar.door || 'open';

      const pickAxis = (patch) => {
        const nextL = patch.light ?? curLight;
        const nextF = patch.furn ?? curFurn;
        const nextD = patch.door ?? curDoor;
        const found = variants.find((v) => v.light === nextL && v.furn === nextF && v.door === nextD);
        if (found) setLightingVariant(found.id);
      };

      const makeSeg = (axisName, items, activeVal) =>
        h(
          'div',
          { class: 'study-axis-seg', 'data-axis': axisName },
          ...items.map((it) =>
            h(
              'button',
              {
                type: 'button',
                class: `study-light-btn${activeVal === it.val ? ' is-active' : ''}`,
                'data-axis-val': `${axisName}:${it.val}`,
                'data-variant': it.variantId || null,
                title: it.title,
                onclick: () => pickAxis({ [axisName]: it.val }),
              },
              it.icon || null,
              h('span', { text: it.label }),
            ),
          ),
        );

      const sunIcon = iconSvg('0 0 18 18', 13, 13, [['circle', { cx: '9', cy: '9', r: '3' }], ['path', { d: 'M9 2.2v1.6M9 14.2v1.6M2.2 9h1.6M14.2 9h1.6M4.2 4.2l1.1 1.1M12.7 12.7l1.1 1.1M13.8 4.2l-1.1 1.1M5.3 12.7l-1.1 1.1' }]], { strokeWidth: 1.5, linecap: 'round' });
      const moonIcon = iconSvg('0 0 18 18', 13, 13, [['path', { d: 'M13.6 10.9A5.4 5.4 0 0 1 7.1 4.4a5.4 5.4 0 1 0 6.5 6.5z' }]], { strokeWidth: 1.6, linecap: 'round', linejoin: 'round' });

      const children = [];
      if (room.trialBadge) {
        children.push(h('div', { class: 'study-trial-badge', text: room.trialBadge }));
      }
      children.push(
        h(
          'div',
          { class: 'study-axis-row' },
          makeSeg(
            'light',
            [
              { val: 'day', label: '日景', title: '同角度切换自然日景', icon: sunIcon, variantId: curFurn === 'sofa' && curDoor === 'open' ? 'day' : null },
              { val: 'night', label: '夜间', title: '同角度切换夜间桌搭灯光', icon: moonIcon, variantId: curFurn === 'sofa' && curDoor === 'open' ? 'night' : null },
            ],
            curLight,
          ),
          makeSeg(
            'furn',
            [
              { val: 'sofa', label: '沙发办公', title: '西墙沙发收起办公态' },
              { val: 'bed', label: '1.5m展床', title: '西墙 1.5m×2.0m 客床展开态' },
            ],
            curFurn,
          ),
          makeSeg(
            'door',
            [
              { val: 'open', label: '北铰开90°', title: '北铰房门开启 90°' },
              { val: 'closed', label: '闭门0°', title: '北铰房门关闭 0°' },
            ],
            curDoor,
          ),
        ),
      );
      studyLightingToggle.classList.add('is-multi-axis');
      studyLightingToggle.replaceChildren(...children);
      const shortTxt = activeVar.shortLabel || activeVar.label;
      toolbarRoomSub.textContent = `${room.name} · ${room.area} · ${shortTxt}`;
      return;
    }

    studyLightingToggle.classList.remove('is-multi-axis');
    studyLightingToggle.replaceChildren(
      ...variants.map((v) => {
        const isNight = v.id === 'night';
        const icon = isNight
          ? iconSvg('0 0 18 18', 14, 14, [['path', { d: 'M13.6 10.9A5.4 5.4 0 0 1 7.1 4.4a5.4 5.4 0 1 0 6.5 6.5z' }]], { strokeWidth: 1.6, linecap: 'round', linejoin: 'round' })
          : iconSvg('0 0 18 18', 14, 14, [['circle', { cx: '9', cy: '9', r: '3' }], ['path', { d: 'M9 2.2v1.6M9 14.2v1.6M2.2 9h1.6M14.2 9h1.6M4.2 4.2l1.1 1.1M12.7 12.7l1.1 1.1M13.8 4.2l-1.1 1.1M5.3 12.7l-1.1 1.1' }]], { strokeWidth: 1.5, linecap: 'round' });
        const btn = h(
          'button',
          {
            type: 'button',
            class: `study-light-btn${activeVar && activeVar.id === v.id ? ' is-active' : ''}`,
            'data-variant': v.id,
            title: `同角度切换书房${v.label}`,
          },
          icon,
          h('span', { text: v.label }),
        );
        btn.addEventListener('click', () => {
          setLightingVariant(v.id);
        });
        return btn;
      }),
    );
    const suffix = activeVar && activeVar.id === 'night' ? ' · 夜间桌搭' : '';
    toolbarRoomSub.textContent = `${room.name} · ${room.area}${suffix}`;
  }

  async function setLightingVariant(variantId) {
    const room = ROOM_MAP[state.roomId];
    if (!room || !Array.isArray(room.lightingVariants) || room.lightingVariants.length < 2) return null;
    const chosen = await viewer.setRoomVariant(variantId);
    if (!chosen) return null;
    syncLightingToggleUI();
    showToast(`已切换书房「${chosen.label}」（保持当前视角）`);
    return chosen;
  }

  const viewer = createPanoViewer(
    panoCanvasWrap,
    { rooms: ROOMS, roomMap: ROOM_MAP, assets, loadHdAsset },
    {
      onCameraChange: ({ bearing, hFov }) => {
        minimap.updateRadar(bearing, hFov);
      },
      onRoomChanged: (rid) => {
        state.roomId = rid;
        state.materialsRoomId = rid;
        const room = ROOM_MAP[rid];
        minimap.setActiveRoom(rid);
        plan2d.setActiveRoom(rid);
        minimapRoomTitle.textContent = room.name;
        minimapRoomArea.textContent = room.area;
        toolbarRoomSub.textContent = `${room.name} · ${room.area}`;
        rebuildHotspotsForRoom(rid);
        updateRoomDockActive();
        syncLightingToggleUI();
        if (state.materialsOpen && state.materialsTab === 'room') {
          renderMaterialsContent();
        }
        if (state.autoMode === 'tour') {
          const idx = ROOMS.findIndex((r) => r.id === rid) + 1;
          tourBannerText.textContent = `全屋巡航导览中（${idx}/${ROOMS.length}）· ${room.name}`;
        }
      },
      onHotspotsProjected: (projected) => {
        if (!state.hotspotsVisible || state.mode !== 'roam') return;
        for (const item of projected) {
          const node = hotspotDomMap.get(item.id);
          if (!node) continue;
          if (item.visible) {
            node.style.opacity = '1';
            node.style.pointerEvents = 'auto';
            node.style.transform = `translate3d(${item.x.toFixed(1)}px, ${item.y.toFixed(1)}px, 0) translate(-50%, -50%)`;
          } else {
            node.style.opacity = '0';
            node.style.pointerEvents = 'none';
          }
        }
      },
      onUserInteract: () => {
        if (state.autoMode !== 'off') {
          state.autoMode = 'off';
          syncAutoUI();
        }
      },
      onTourProgress: (ratio) => {
        if (tourProgressBar) {
          tourProgressBar.style.width = `${(ratio * 100).toFixed(1)}%`;
        }
      },
    },
  );

  function rebuildHotspotsForRoom(roomId) {
    hotspotLayer.replaceChildren();
    hotspotDomMap.clear();
    const room = ROOM_MAP[roomId];
    if (!room) return;

    for (const nav of room.navHotspots) {
      const btn = h(
        'button',
        {
          type: 'button',
          class: 'hs-pill hs-nav',
          'data-id': nav.id,
          'data-target': nav.target,
          'aria-label': `前往${nav.label}`,
          title: `点击进入：${nav.label}`,
          onclick: (e) => {
            e.stopPropagation();
            stopAuto();
            closePinModal();
            viewer.goToRoom(nav.target, nav.landingView || {});
          },
        },
        h('span', { class: 'hs-nav-label', text: nav.label }),
        h(
          'span',
          { class: 'hs-nav-arrow', 'aria-hidden': 'true' },
          iconSvg('0 0 18 18', 15, 15, [['path', { d: 'M4.5 11.2L9 6.7l4.5 4.5' }]], { strokeWidth: 2.3, linecap: 'round', linejoin: 'round' }),
        ),
      );
      hotspotLayer.appendChild(btn);
      hotspotDomMap.set(nav.id, btn);
    }

    for (const pin of room.detailPins) {
      const btn = h(
        'button',
        {
          type: 'button',
          class: 'hs-pill hs-pin',
          'data-id': pin.id,
          onclick: (e) => {
            e.stopPropagation();
            stopAuto();
            openPinModal(room.id, pin.id);
          },
        },
        h(
          'span',
          { class: 'hs-pin-icon', 'aria-hidden': 'true' },
          iconSvg(
            '0 0 18 18',
            14,
            14,
            [
              ['rect', { x: '2.2', y: '3.2', width: '13.6', height: '11.6', rx: '2' }],
              ['circle', { cx: '6.5', cy: '7.2', r: '1.2', fill: 'currentColor', stroke: 'none' }],
              ['path', { d: 'M3.5 13l3.6-3.4 2.5 2.3 2.1-2 2.8 3.1' }],
            ],
            { strokeWidth: 1.6, linecap: 'round', linejoin: 'round' },
          ),
        ),
        h('span', { class: 'hs-pin-label', text: pin.label }),
        h('span', { class: 'hs-pin-dot', 'aria-hidden': 'true' }),
      );
      hotspotLayer.appendChild(btn);
      hotspotDomMap.set(pin.id, btn);
    }
  }

  function openPinModal(roomId, pinId) {
    const room = ROOM_MAP[roomId];
    if (!room) return;
    const pinIdx = room.detailPins.findIndex((p) => p.id === pinId);
    const pin = room.detailPins[pinIdx];
    if (!pin) return;

    state.activePinId = pin.id;
    closePopovers();

    const thumbUrl = resolveThumbSrc(roomId);
    const hero = h(
      'div',
      { class: 'pin-modal-hero' },
      h('div', { class: 'pin-modal-hero-scrim' }),
      h(
        'div',
        { class: 'pin-modal-hero-top' },
        h('span', { class: 'pin-modal-cat', text: `${room.name} · ${pin.category}` }),
        h(
          'button',
          { type: 'button', class: 'pin-modal-close', id: 'pin-modal-close-btn', 'aria-label': '关闭', onclick: closePinModal },
          iconSvg('0 0 20 20', 18, 18, [['path', { d: 'M5 5l10 10M15 5L5 15' }]], { strokeWidth: 1.8, linecap: 'round' }),
        ),
      ),
      h(
        'div',
        { class: 'pin-modal-hero-bottom' },
        h('h3', { text: pin.label }),
        h('div', { class: 'pin-spec-row' }, pin.specs.map((s) => h('span', { class: 'pin-spec-chip', text: s }))),
      ),
    );
    hero.style.backgroundImage = `url("${thumbUrl}")`;

    const body = h(
      'div',
      { class: 'pin-modal-body' },
      h(
        'div',
        { class: 'pin-section' },
        h('h4', { text: '尺寸与落地做法' }),
        h('ul', { class: 'pin-detail-list' }, pin.details.map((d) => h('li', { text: d }))),
      ),
      h(
        'div',
        { class: 'pin-section' },
        h('h4', { text: '施工留意与避坑提醒' }),
        h(
          'div',
          { class: 'pitfall-stack' },
          pin.pitfalls.map((p) => h('div', { class: 'pitfall-note' }, h('span', { class: 'pitfall-badge', text: '施工留意' }), h('p', { text: p }))),
        ),
      ),
    );

    const footer = h(
      'div',
      { class: 'pin-modal-footer' },
      h('span', { class: 'pin-pager-info', text: `本空间亮点 ${pinIdx + 1} / ${room.detailPins.length}` }),
      h(
        'div',
        { class: 'pin-pager-actions' },
        h('button', {
          type: 'button',
          class: 'btn-ghost-sm',
          id: 'pin-prev-btn',
          text: '上一亮点',
          onclick: () => {
            const prev = room.detailPins[(pinIdx - 1 + room.detailPins.length) % room.detailPins.length];
            viewer.lookAtUV(prev.u, prev.v);
            openPinModal(roomId, prev.id);
          },
        }),
        h('button', {
          type: 'button',
          class: 'btn-ghost-sm',
          id: 'pin-next-btn',
          text: '下一亮点',
          onclick: () => {
            const next = room.detailPins[(pinIdx + 1) % room.detailPins.length];
            viewer.lookAtUV(next.u, next.v);
            openPinModal(roomId, next.id);
          },
        }),
      ),
    );

    pinModalCard.replaceChildren(hero, body, footer);
    pinModalBackdrop.classList.add('is-open');
  }

  function closePinModal() {
    state.activePinId = null;
    pinModalBackdrop.classList.remove('is-open');
  }
  pinModalBackdrop.addEventListener('click', (e) => {
    if (e.target === pinModalBackdrop) closePinModal();
  });

  function buildRoomDock() {
    roomDockList.replaceChildren();
    for (const room of ROOMS) {
      const img = h('img', { alt: room.name, loading: 'eager' });
      img.src = resolveThumbSrc(room.id);
      const card = h(
        'button',
        {
          type: 'button',
          class: 'room-thumb-card',
          'data-room': room.id,
          onclick: () => {
            stopAuto();
            if (state.mode !== 'roam') setMode('roam');
            viewer.goToRoom(room.id);
          },
        },
        h('div', { class: 'room-thumb-img-wrap' }, img, h('span', { class: 'room-thumb-area', text: room.area }), h('span', { class: 'room-thumb-badge', text: '720°' })),
        h('div', { class: 'room-thumb-meta' }, h('div', { class: 'room-thumb-name', text: room.name }), h('div', { class: 'room-thumb-tag', text: room.tagline })),
      );
      roomDockList.appendChild(card);
    }
    updateRoomDockActive();
  }

  function updateRoomDockActive() {
    for (const el of qsa('.room-thumb-card', roomDockList)) {
      el.classList.toggle('is-active', el.dataset.room === state.roomId);
    }
  }

  function toggleRoomDock(forceVal) {
    const next = forceVal !== undefined ? forceVal : !state.roomDockOpen;
    state.roomDockOpen = next;
    roomDock.classList.toggle('is-open', next);
    qs('#btn-rooms').classList.toggle('is-active', next);
    if (next) closePopovers();
  }

  function toggleMaterialsDrawer(forceVal) {
    const next = forceVal !== undefined ? forceVal : !state.materialsOpen;
    state.materialsOpen = next;
    if (next) {
      state.materialsRoomId = state.roomId;
      closePopovers();
      renderMaterialsContent();
    }
    materialsDrawer.classList.toggle('is-open', next);
    qs('#btn-materials').classList.toggle('is-active', next);
  }

  function renderMaterialsContent() {
    for (const tabBtn of qsa('.drawer-tab', materialsDrawer)) {
      tabBtn.classList.toggle('is-active', tabBtn.dataset.tab === state.materialsTab);
    }

    if (state.materialsTab === 'budget') {
      const budgetHero = h(
        'div',
        { class: 'budget-hero-card' },
        h('div', { class: 'budget-hero-top' }, h('span', { class: 'budget-pill', text: '全屋预算总控' }), h('span', { class: 'budget-reserve', text: BUDGET_SUMMARY.reserveNote })),
        h('div', { class: 'budget-hero-main', text: BUDGET_SUMMARY.totalLabel }),
        h('div', { class: 'budget-hero-sub', text: BUDGET_SUMMARY.contractCap }),
      );
      const budgetList = h(
        'div',
        { class: 'budget-list' },
        BUDGET_SUMMARY.items.map((b) => {
          const fill = h('div', { class: 'budget-bar-fill' });
          fill.style.width = `${Math.min(100, b.pct * 3.8)}%`;
          return h(
            'div',
            { class: 'budget-row' },
            h('div', { class: 'budget-row-head' }, h('span', { class: 'budget-row-name', text: b.name }), h('span', { class: 'budget-row-range', text: b.range })),
            h('div', { class: 'budget-bar-track' }, fill),
            h('p', { class: 'budget-row-note', text: b.note }),
          );
        }),
      );
      materialsContent.replaceChildren(
        budgetHero,
        h('div', { class: 'drawer-section' }, h('h4', { text: UI.budgetBreakdownTitle }), budgetList),
        h('div', { class: 'drawer-section' }, h('h4', { text: '核价与防增项四原则' }), h('ul', { class: 'drawer-bullet-list' }, BUDGET_SUMMARY.principles.map((p) => h('li', { text: p })))),
      );
      return;
    }

    const room = ROOM_MAP[state.materialsRoomId] || ROOMS[0];
    const strip = h(
      'div',
      { class: 'drawer-room-strip' },
      ROOMS.map((r) =>
        h('button', {
          type: 'button',
          class: `drawer-room-chip ${r.id === room.id ? 'is-active' : ''}`,
          'data-mat-room': r.id,
          text: r.shortName,
          onclick: () => {
            state.materialsRoomId = r.id;
            renderMaterialsContent();
            if (r.id !== state.roomId && state.mode === 'roam') {
              stopAuto();
              viewer.goToRoom(r.id);
            }
          },
        }),
      ),
    );
    const paletteRow = h(
      'div',
      { class: 'palette-row' },
      STYLE_PALETTE.map((sw) => {
        const dot = h('span', { class: 'palette-dot' });
        if (/^#[0-9a-f]{3,8}$/i.test(sw.hex || '')) dot.style.background = sw.hex;
        return h('div', { class: 'palette-chip' }, dot, h('span', { class: 'palette-name', text: sw.name }));
      }),
    );

    materialsContent.replaceChildren(
      strip,
      h(
        'div',
        { class: 'drawer-room-banner' },
        h('div', null, h('div', { class: 'drawer-room-name', text: room.name }), h('div', { class: 'drawer-room-tagline', text: room.tagline })),
        h('span', { class: 'drawer-room-area', text: room.area }),
      ),
      h('div', { class: 'drawer-section' }, h('h4', { text: '全屋统一色板' }), paletteRow),
      h(
        'div',
        { class: 'drawer-section' },
        h('h4', { text: '核心主材与做法' }),
        h(
          'div',
          { class: 'mat-kv-list' },
          room.materials.surfaces.map((s) => h('div', { class: 'mat-kv-row' }, h('div', { class: 'mat-kv-key', text: s.item }), h('div', { class: 'mat-kv-val', text: s.spec }))),
        ),
      ),
      h('div', { class: 'drawer-section' }, h('h4', { text: '实测尺寸与落位' }), h('ul', { class: 'drawer-bullet-list' }, room.materials.dimensions.map((d) => h('li', { text: d })))),
      h('div', { class: 'drawer-section' }, h('h4', { text: '家具与核心电器' }), h('ul', { class: 'drawer-bullet-list' }, room.materials.furniture.map((f) => h('li', { text: f })))),
      h(
        'div',
        { class: 'drawer-section' },
        h('h4', { text: '施工留意与避坑清单' }),
        h(
          'div',
          { class: 'pitfall-stack' },
          room.materials.pitfalls.map((p) => h('div', { class: 'pitfall-note' }, h('span', { class: 'pitfall-badge', text: '重点留意' }), h('p', { text: p }))),
        ),
      ),
    );
  }

  function setMode(nextMode) {
    if (state.mode === nextMode) return;
    state.mode = nextMode;
    appEl.dataset.mode = nextMode;

    for (const btn of qsa('.mode-tab')) {
      btn.classList.toggle('is-active', btn.dataset.mode === nextMode);
    }

    if (nextMode === 'plan') {
      stopAuto();
      closePinModal();
      closePopovers();
      toggleRoomDock(false);
      viewer.setPaused(true);
      planStage.classList.add('is-visible');
      panoStage.classList.add('is-hidden');
      minimapCard.classList.add('is-mode-hidden');
      plan2d.setActiveRoom(state.roomId);
      updatePlanHoverCard(null);
    } else {
      planStage.classList.remove('is-visible');
      panoStage.classList.remove('is-hidden');
      minimapCard.classList.toggle('is-mode-hidden', !state.minimapVisible);
      viewer.setPaused(false);
      viewer.resize();
    }
    syncLightingToggleUI();
  }

  function updatePlanHoverCard(roomId) {
    if (!roomId || !ROOM_MAP[roomId]) {
      const cur = ROOM_MAP[state.roomId];
      planHoverCard.replaceChildren(
        h('div', { class: 'phc-kicker', text: UI.planKicker }),
        h('div', { class: 'phc-title' }, `当前所在：${cur.name}`, h('span', { text: cur.area })),
        h('div', { class: 'phc-desc', text: '悬停任意房间查看看点，点击房间或 720° 定位点直接切入全景漫游。' }),
      );
      return;
    }
    const r = ROOM_MAP[roomId];
    planHoverCard.replaceChildren(
      h('div', { class: 'phc-kicker', text: '点击飞入 720° 沉浸全景' }),
      h('div', { class: 'phc-title' }, r.name, h('span', { text: r.area })),
      h('div', { class: 'phc-desc', text: r.planSummary }),
    );
  }

  function toggleMinimap(forceVal) {
    const next = forceVal !== undefined ? forceVal : !state.minimapVisible;
    state.minimapVisible = next;
    minimapCard.classList.toggle('is-hidden', !next);
    qs('#btn-minimap').classList.toggle('is-active', next);
  }

  qs('#minimap-expand-btn').addEventListener('click', (e) => {
    e.stopPropagation();
    state.minimapExpanded = !state.minimapExpanded;
    minimapCard.classList.toggle('is-expanded', state.minimapExpanded);
  });

  function setAutoMode(mode) {
    state.autoMode = mode;
    if (mode !== 'off' && state.mode !== 'roam') setMode('roam');
    viewer.setAutoMode(mode);
    syncAutoUI();
    closePopovers();
    if (mode === 'room') showToast('已开启单房电影级缓转 · 拖拽任意接管');
    if (mode === 'tour') {
      const room = ROOM_MAP[state.roomId];
      const idx = ROOMS.findIndex((r) => r.id === state.roomId) + 1;
      tourBannerText.textContent = `全屋巡航导览中（${idx}/${ROOMS.length}）· ${room.name}`;
      showToast(UI.autoTourToast);
    }
  }

  function stopAuto() {
    if (state.autoMode !== 'off') {
      state.autoMode = 'off';
      viewer.setAutoMode('off');
      syncAutoUI();
    }
  }

  function syncAutoUI() {
    const btn = qs('#btn-auto');
    const lbl = qs('#btn-auto-label');
    btn.classList.toggle('is-active', state.autoMode !== 'off');
    lbl.textContent = state.autoMode === 'tour' ? '巡航中' : state.autoMode === 'room' ? '环视中' : '自动环视';
    tourBanner.classList.toggle('is-visible', state.autoMode === 'tour');
    for (const opt of qsa('[data-auto-opt]', autoPopover)) {
      opt.classList.toggle('is-active', opt.dataset.autoOpt === state.autoMode);
    }
  }

  function closePopovers() {
    state.autoMenuOpen = false;
    state.moreMenuOpen = false;
    autoPopover.classList.remove('is-open');
    morePopover.classList.remove('is-open');
    qs('#btn-more').classList.remove('is-active');
  }

  function setLightingFilter(mode) {
    state.lightingFilter = mode;
    panoCanvasWrap.classList.toggle('filter-dusk', mode === 'dusk');
    for (const btn of qsa('[data-filter-opt]', morePopover)) {
      btn.classList.toggle('is-active', btn.dataset.filterOpt === mode);
    }
    showToast(mode === 'dusk' ? '已切换至微暖暮色 3500K 氛围' : '已切换至自然日光通透氛围');
  }

  function setHotspotsVisible(visible) {
    state.hotspotsVisible = visible;
    hotspotLayer.classList.toggle('is-hidden', !visible);
    const sw = qs('#toggle-hotspots-btn');
    if (sw) sw.classList.toggle('is-on', visible);
  }

  for (const btn of qsa('.mode-tab')) {
    btn.addEventListener('click', () => setMode(btn.dataset.mode));
  }

  qs('#btn-rooms').addEventListener('click', (e) => {
    e.stopPropagation();
    toggleRoomDock();
  });

  qs('#btn-materials').addEventListener('click', (e) => {
    e.stopPropagation();
    toggleMaterialsDrawer();
  });

  qs('#btn-minimap').addEventListener('click', (e) => {
    e.stopPropagation();
    if (state.mode !== 'roam') setMode('roam');
    toggleMinimap();
  });

  qs('#btn-auto').addEventListener('click', (e) => {
    e.stopPropagation();
    const open = !state.autoMenuOpen;
    closePopovers();
    state.autoMenuOpen = open;
    autoPopover.classList.toggle('is-open', open);
  });

  for (const opt of qsa('[data-auto-opt]', autoPopover)) {
    opt.addEventListener('click', (e) => {
      e.stopPropagation();
      setAutoMode(opt.dataset.autoOpt);
    });
  }

  qs('#tour-stop-btn').addEventListener('click', stopAuto);

  qs('#btn-more').addEventListener('click', (e) => {
    e.stopPropagation();
    const open = !state.moreMenuOpen;
    closePopovers();
    state.moreMenuOpen = open;
    morePopover.classList.toggle('is-open', open);
    qs('#btn-more').classList.toggle('is-active', open);
  });

  qs('#toggle-hotspots-btn').addEventListener('click', (e) => {
    e.stopPropagation();
    setHotspotsVisible(!state.hotspotsVisible);
  });

  for (const btn of qsa('[data-filter-opt]', morePopover)) {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      setLightingFilter(btn.dataset.filterOpt);
    });
  }

  qs('#btn-reset-view').addEventListener('click', (e) => {
    e.stopPropagation();
    if (state.mode !== 'roam') setMode('roam');
    viewer.resetView();
    closePopovers();
    showToast('已复位至本空间最佳主视角');
  });

  qs('#btn-more-fullscreen').addEventListener('click', (e) => {
    e.stopPropagation();
    toggleFullscreen();
    closePopovers();
  });

  qs('#drawer-close-btn').addEventListener('click', () => toggleMaterialsDrawer(false));
  for (const tabBtn of qsa('.drawer-tab', materialsDrawer)) {
    tabBtn.addEventListener('click', () => {
      state.materialsTab = tabBtn.dataset.tab;
      renderMaterialsContent();
    });
  }

  qs('#room-dock-close').addEventListener('click', () => toggleRoomDock(false));

  qs('#btn-space-badge').addEventListener('click', () => {
    if (state.mode !== 'roam') setMode('roam');
    toggleRoomDock();
  });

  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }
  qs('#btn-fullscreen').addEventListener('click', toggleFullscreen);

  qs('#btn-snapshot').addEventListener('click', () => {
    if (state.mode !== 'roam') {
      showToast('请先切回「漫游」模式保存 720° 实景快照');
      return;
    }
    try {
      const dataUrl = viewer.captureSnapshot(state.lightingFilter === 'dusk');
      const a = document.createElement('a');
      const room = ROOM_MAP[state.roomId];
      a.href = dataUrl;
      a.download = `${UI.snapshotPrefix || 'showroom-720'}-${room.id}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      showToast(`已保存当前「${room.shortName}」高清视角快照`);
    } catch {
      showToast('当前环境不支持自动下载快照');
    }
  });

  qs('#btn-home').addEventListener('click', () => {
    stopAuto();
    closePinModal();
    if (state.mode !== 'roam') setMode('roam');
    viewer.goToRoom(firstRoom.id, { force: true });
    showToast(UI.homeToast);
  });

  for (const btn of qsa('.plan-dot-btn')) {
    btn.addEventListener('click', () => {
      const key = btn.dataset.planOpt;
      state.planOpts[key] = !state.planOpts[key];
      btn.classList.toggle('is-active', state.planOpts[key]);
      plan2d.setOptions(state.planOpts);
    });
  }

  const onDocClick = (e) => {
    if (!e.target.closest('#auto-popover') && !e.target.closest('#btn-auto')) {
      if (state.autoMenuOpen) {
        state.autoMenuOpen = false;
        autoPopover.classList.remove('is-open');
      }
    }
    if (!e.target.closest('#more-popover') && !e.target.closest('#btn-more')) {
      if (state.moreMenuOpen) {
        state.moreMenuOpen = false;
        morePopover.classList.remove('is-open');
        qs('#btn-more').classList.remove('is-active');
      }
    }
  };
  document.addEventListener('click', onDocClick);

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      closePinModal();
      closePopovers();
      if (state.materialsOpen) toggleMaterialsDrawer(false);
      if (state.roomDockOpen) toggleRoomDock(false);
    } else if (e.key === 'm' || e.key === 'M') {
      setMode(state.mode === 'roam' ? 'plan' : 'roam');
    }
  };
  document.addEventListener('keydown', onKeyDown);

  const destroy = () => {
    document.removeEventListener('click', onDocClick);
    document.removeEventListener('keydown', onKeyDown);
    viewer.destroy();
    appEl.replaceChildren();
  };

  const api = {
    getState: () => ({ ...state, viewer: viewer.getState() }),
    goToRoom: (id, opts) => viewer.goToRoom(id, opts),
    setLightingVariant,
    setMode,
    toggleRoomDock,
    toggleMaterialsDrawer,
    setMaterialsTab: (t) => {
      state.materialsTab = t;
      renderMaterialsContent();
    },
    openPinModal,
    closePinModal,
    setPlanOpt: (k, v) => {
      state.planOpts[k] = v;
      const btn = qs(`.plan-dot-btn[data-plan-opt="${k}"]`);
      if (btn) btn.classList.toggle('is-active', v);
      plan2d.setOptions(state.planOpts);
    },
    setCameraImmediate: (cfg) => viewer.setCameraImmediate(cfg),
    preloadAll: () => viewer.preloadAll(),
    rooms: ROOMS,
    destroy,
  };
  window.__SHOWROOM__ = api;

  buildRoomDock();
  toggleMinimap(true);
  setHotspotsVisible(true);
  updatePlanHoverCard(null);
  viewer.initRoom(firstRoom.id);

  return api;
}
