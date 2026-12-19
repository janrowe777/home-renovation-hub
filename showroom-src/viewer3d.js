import * as THREE from 'three';

const PITCH_MIN = -48;
const PITCH_MAX = 48;
const FOV_MIN = 46;
const FOV_MAX = 84;

/**
 * 统一球面坐标映射：
 * u ∈ [0, 1] 对应 2:1 全景图从左到右（yawDeg / 360）
 * v ∈ [0, 1] 对应 2:1 全景图从上到下（0.5 - pitchDeg / 180）
 */
export function uvToWorld(u, v, radius = 480) {
  const phi = u * Math.PI * 2;
  const theta = v * Math.PI;
  const sinT = Math.sin(theta);
  return new THREE.Vector3(
    radius * Math.cos(phi) * sinT,
    radius * Math.cos(theta),
    radius * Math.sin(phi) * sinT,
  );
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function normalizeDeg(deg) {
  return ((deg % 360) + 360) % 360;
}

function shortestDeltaDeg(from, to) {
  return ((to - from + 540) % 360) - 180;
}

export function createPanoViewer(
  canvasContainer,
  { rooms, roomMap, assets = null, loadHdAsset = null },
  { onCameraChange, onRoomChanged, onHotspotsProjected, onUserInteract, onTourProgress },
) {
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.domElement.className = 'pano-canvas';
  canvasContainer.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(72, 1, 0.1, 1200);
  camera.position.set(0, 0, 0);

  const outerGeo = new THREE.SphereGeometry(500, 96, 64);
  outerGeo.scale(-1, 1, 1);
  const outerMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const outerMesh = new THREE.Mesh(outerGeo, outerMat);
  outerMesh.renderOrder = 0;
  scene.add(outerMesh);

  const innerGeo = new THREE.SphereGeometry(490, 96, 64);
  innerGeo.scale(-1, 1, 1);
  const innerMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const innerMesh = new THREE.Mesh(innerGeo, innerMat);
  innerMesh.renderOrder = 1;
  innerMesh.visible = false;
  scene.add(innerMesh);

  const textureCache = new Map();
  const hdCache = new Map();
  const hdInflight = new Map();
  const maxTextureSize = renderer.capabilities.maxTextureSize || 4096;
  const maxAniso = Math.min(16, renderer.capabilities.getMaxAnisotropy());

  function isSaveData() {
    const conn = typeof navigator !== 'undefined' ? navigator.connection : null;
    return !!(conn && (conn.saveData || conn.effectiveType === '2g' || conn.effectiveType === 'slow-2g'));
  }

  function hasStaticFiles() {
    if (assets && Object.keys(assets).length > 0) return false;
    if (window.__PANO_ASSETS__ && Object.keys(window.__PANO_ASSETS__).length > 0) return false;
    return true;
  }

  const activeVariantByRoom = new Map();

  function getRoomVariants(roomId) {
    const room = roomMap[roomId];
    return room && Array.isArray(room.lightingVariants) && room.lightingVariants.length > 0 ? room.lightingVariants : null;
  }

  function getRoomVariant(roomId = currentRoomId) {
    const variants = getRoomVariants(roomId);
    if (!variants) return null;
    const saved = activeVariantByRoom.get(roomId);
    return variants.find((v) => v.id === saved) || variants[0];
  }

  function resolveAssetKey(roomId, variantId) {
    const variants = getRoomVariants(roomId);
    if (!variants) return roomId;
    const chosen = variantId ? variants.find((v) => v.id === variantId) : getRoomVariant(roomId);
    return (chosen || variants[0]).assetKey || roomId;
  }

  function resolvePanoSrc(assetKey, tier = 'std') {
    if (assets && assets[assetKey]) {
      if (tier === 'hd' && assets[assetKey].panoHd) return assets[assetKey].panoHd;
      if (assets[assetKey].pano) return assets[assetKey].pano;
    }
    if (window.__PANO_ASSETS__ && window.__PANO_ASSETS__[assetKey]) {
      if (tier === 'hd' && window.__PANO_ASSETS__[assetKey].panoHd) return window.__PANO_ASSETS__[assetKey].panoHd;
      if (window.__PANO_ASSETS__[assetKey].pano) return window.__PANO_ASSETS__[assetKey].pano;
    }
    return tier === 'hd' ? `./assets/pano-${assetKey}-hd.webp` : `./assets/pano-${assetKey}.webp`;
  }

  function shouldUseHdTier(forceZoom = false, assetKey = resolveAssetKey(currentRoomId)) {
    if (maxTextureSize < 8192 || isSaveData()) return false;
    if (typeof loadHdAsset !== 'function' && !hasStaticFiles()) {
      const sample = (assets || window.__PANO_ASSETS__ || {})[assetKey];
      if (!sample || !sample.panoHd) return false;
    }
    if (forceZoom) return true;
    const vw = canvasContainer.clientWidth || window.innerWidth || 0;
    const vh = canvasContainer.clientHeight || window.innerHeight || 0;
    const dpr = window.devicePixelRatio || 1;
    // Desktop / tablet or high-DPI wide displays automatically upgrade to 8K HD; narrow phones keep fast 4K until zoom-in
    return Math.max(vw, vh) >= 900 || (vw * dpr >= 1400);
  }

  function buildPanoTexture(img, tier) {
    const tex = new THREE.Texture(img);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = maxAniso;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.userData = {
      width: img.naturalWidth || img.width || 0,
      height: img.naturalHeight || img.height || 0,
      tier,
    };
    tex.needsUpdate = true;
    return tex;
  }

  function loadImageTexture(src, tier) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        const done = () => resolve(buildPanoTexture(img, tier));
        if (typeof img.decode === 'function') {
          img.decode().then(done, done);
        } else {
          done();
        }
      };
      img.onerror = (err) => reject(err);
      img.src = src;
    });
  }

  function loadRoomTexture(roomId) {
    if (hdCache.has(roomId)) {
      return Promise.resolve(hdCache.get(roomId));
    }
    if (textureCache.has(roomId)) {
      return Promise.resolve(textureCache.get(roomId));
    }
    const src = resolvePanoSrc(roomId, 'std');
    return loadImageTexture(src, '4k').then((tex) => {
      if (destroyed) {
        tex.dispose();
        return tex;
      }
      textureCache.set(roomId, tex);
      return tex;
    });
  }

  function maybeUpgradeRoomToHd(assetKey, forceZoom = false) {
    if (destroyed || hdCache.has(assetKey) || hdInflight.has(assetKey)) return;
    if (!shouldUseHdTier(forceZoom, assetKey)) return;

    let loaderPromise;
    if (typeof loadHdAsset === 'function') {
      loaderPromise = Promise.resolve(loadHdAsset(assetKey)).then((resolved) => {
        if (!resolved || destroyed) return null;
        const url = typeof resolved === 'string' ? resolved : resolved.url;
        const revoke = typeof resolved === 'object' && typeof resolved.revoke === 'function' ? resolved.revoke : null;
        if (!url) return null;
        return loadImageTexture(url, '8k-hd').finally(() => {
          if (revoke) revoke();
        });
      });
    } else {
      const src = resolvePanoSrc(assetKey, 'hd');
      if (src === resolvePanoSrc(assetKey, 'std')) return;
      loaderPromise = loadImageTexture(src, '8k-hd');
    }

    const p = loaderPromise
      .then((hdTex) => {
        hdInflight.delete(assetKey);
        if (!hdTex) return;
        if (destroyed) {
          hdTex.dispose();
          return;
        }
        hdCache.set(assetKey, hdTex);
        if (transition && transition.toAssetKey === assetKey) {
          transition.toTex = hdTex;
          innerMat.map = hdTex;
          innerMat.needsUpdate = true;
        }
        const activeKey = resolveAssetKey(currentRoomId);
        if (activeKey === assetKey && (!transition || transition.toAssetKey === assetKey)) {
          outerMat.map = hdTex;
          outerMat.needsUpdate = true;
        }
        // Keep std cache entry disposed only if not currently transitioning from it
        const oldStd = textureCache.get(assetKey);
        if (oldStd && oldStd !== outerMat.map && oldStd !== innerMat.map) {
          oldStd.dispose();
          textureCache.delete(assetKey);
        }
      })
      .catch(() => {
        hdInflight.delete(assetKey);
      });
    hdInflight.set(assetKey, p);
  }

  function preloadAll() {
    for (const r of rooms) {
      loadRoomTexture(r.id).catch(() => {});
      if (Array.isArray(r.lightingVariants)) {
        for (const v of r.lightingVariants) {
          if (v.assetKey && v.assetKey !== r.id) loadRoomTexture(v.assetKey).catch(() => {});
        }
      }
    }
  }

  const firstRoom = rooms[0];
  let currentRoomId = firstRoom.id;
  let yaw = firstRoom.initialView.yaw;
  let pitch = firstRoom.initialView.pitch;
  let fov = firstRoom.initialView.fov;
  let targetFov = fov;
  let velYaw = 0;
  let velPitch = 0;
  let glide = null;
  let transition = null;
  let autoMode = 'off';
  let tourElapsed = 0;
  const TOUR_ROOM_SECONDS = 8.2;

  let isDragging = false;
  let lastX = 0;
  let lastY = 0;
  const activePointers = new Map();
  let lastPinchDist = null;
  let pausedRendering = false;
  let destroyed = false;
  let rafId = 0;

  function resize() {
    const w = canvasContainer.clientWidth || window.innerWidth;
    const h = canvasContainer.clientHeight || window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }
  resize();
  window.addEventListener('resize', resize);

  function stopAutoOnInteract() {
    if (autoMode !== 'off') {
      autoMode = 'off';
      onUserInteract && onUserInteract();
    }
    glide = null;
  }

  const dom = renderer.domElement;
  dom.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    dom.setPointerCapture(e.pointerId);
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    stopAutoOnInteract();
    if (activePointers.size === 1) {
      isDragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      velYaw = 0;
      velPitch = 0;
      dom.classList.add('is-dragging');
    } else if (activePointers.size === 2) {
      isDragging = false;
      const pts = [...activePointers.values()];
      lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    }
  });

  dom.addEventListener('pointermove', (e) => {
    if (!activePointers.has(e.pointerId)) return;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointers.size === 2) {
      const pts = [...activePointers.values()];
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      if (lastPinchDist !== null) {
        const delta = lastPinchDist - dist;
        targetFov = clamp(targetFov + delta * 0.14, FOV_MIN, FOV_MAX);
      }
      lastPinchDist = dist;
      return;
    }

    if (!isDragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;

    const sens = (fov / 72) * 0.165;
    const dYaw = -dx * sens;
    const dPitch = dy * sens;
    yaw = normalizeDeg(yaw + dYaw);
    pitch = clamp(pitch + dPitch, PITCH_MIN, PITCH_MAX);
    velYaw = dYaw * 0.85;
    velPitch = dPitch * 0.85;
  });

  function endPointer(e) {
    activePointers.delete(e.pointerId);
    if (activePointers.size < 2) lastPinchDist = null;
    if (activePointers.size === 0) {
      isDragging = false;
      dom.classList.remove('is-dragging');
    }
  }
  dom.addEventListener('pointerup', endPointer);
  dom.addEventListener('pointercancel', endPointer);

  dom.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      stopAutoOnInteract();
      targetFov = clamp(targetFov + e.deltaY * 0.045, FOV_MIN, FOV_MAX);
    },
    { passive: false },
  );

  function getCompassBearingDeg(roomId, yawDeg) {
    const room = roomMap[roomId];
    if (!room) return 0;
    const sign = room.compassSign === -1 ? -1 : 1;
    return normalizeDeg(room.northOffsetDeg + sign * yawDeg);
  }

  function getHorizontalFovDeg() {
    const vRad = (camera.fov * Math.PI) / 180;
    const hRad = 2 * Math.atan(Math.tan(vRad / 2) * camera.aspect);
    return (hRad * 180) / Math.PI;
  }

  async function initRoom(roomId) {
    const room = roomMap[roomId] || rooms[0];
    currentRoomId = room.id;
    const assetKey = resolveAssetKey(room.id);
    yaw = room.initialView.yaw;
    pitch = room.initialView.pitch;
    fov = room.initialView.fov;
    targetFov = fov;
    const tex = await loadRoomTexture(assetKey);
    if (destroyed) return;
    outerMat.map = tex;
    outerMat.needsUpdate = true;
    onRoomChanged && onRoomChanged(room.id);
    maybeUpgradeRoomToHd(assetKey);
    setTimeout(preloadAll, 120);
  }

  async function setRoomVariant(variantId, opts = {}) {
    const variants = getRoomVariants(currentRoomId);
    if (!variants) return null;
    const chosen = variants.find((v) => v.id === variantId);
    if (!chosen) return null;
    const prevKey = resolveAssetKey(currentRoomId);
    const nextKey = chosen.assetKey || currentRoomId;
    activeVariantByRoom.set(currentRoomId, chosen.id);
    if (prevKey === nextKey && !opts.force) return chosen;

    const targetRoomId = currentRoomId;
    const tex = await loadRoomTexture(nextKey);
    if (destroyed || currentRoomId !== targetRoomId || resolveAssetKey(currentRoomId) !== nextKey) return chosen;
    // Preserve exact camera yaw, pitch, and fov seamlessly in place!
    transition = null;
    innerMesh.visible = false;
    innerMat.opacity = 0;
    outerMat.map = hdCache.get(nextKey) || tex;
    outerMat.needsUpdate = true;
    renderFrame();
    maybeUpgradeRoomToHd(nextKey);
    return chosen;
  }

  async function goToRoom(roomId, opts = {}) {
    const room = roomMap[roomId];
    if (!room) return;
    if (room.id === currentRoomId && !opts.force) {
      resetView();
      return;
    }

    const assetKey = resolveAssetKey(room.id);
    const tex = await loadRoomTexture(assetKey);
    if (destroyed) return;
    if (opts.instant) {
      currentRoomId = room.id;
      outerMat.map = hdCache.get(assetKey) || tex;
      outerMat.needsUpdate = true;
      innerMesh.visible = false;
      innerMat.opacity = 0;
      yaw = opts.yaw !== undefined ? normalizeDeg(opts.yaw) : room.initialView.yaw;
      pitch = opts.pitch !== undefined ? clamp(opts.pitch, PITCH_MIN, PITCH_MAX) : room.initialView.pitch;
      fov = opts.fov !== undefined ? clamp(opts.fov, FOV_MIN, FOV_MAX) : room.initialView.fov;
      targetFov = fov;
      velYaw = 0;
      velPitch = 0;
      transition = null;
      tourElapsed = 0;
      onRoomChanged && onRoomChanged(room.id);
      maybeUpgradeRoomToHd(assetKey);
      return;
    }

    innerMat.map = hdCache.get(assetKey) || tex;
    innerMat.opacity = 0;
    innerMat.needsUpdate = true;
    innerMesh.visible = true;

    const toView = {
      yaw: opts.yaw !== undefined ? normalizeDeg(opts.yaw) : room.initialView.yaw,
      pitch: opts.pitch !== undefined ? clamp(opts.pitch, PITCH_MIN, PITCH_MAX) : room.initialView.pitch,
      fov: opts.fov !== undefined ? clamp(opts.fov, FOV_MIN, FOV_MAX) : room.initialView.fov,
    };

    transition = {
      toRoomId: room.id,
      toAssetKey: assetKey,
      toTex: tex,
      startTime: performance.now(),
      pushDuration: 260,
      fadeDuration: 520,
      startFov: fov,
      toView,
      switched: false,
    };
    velYaw = 0;
    velPitch = 0;
    tourElapsed = 0;
    maybeUpgradeRoomToHd(assetKey);
  }

  function resetView() {
    const room = roomMap[currentRoomId];
    if (!room) return;
    glide = {
      startTime: performance.now(),
      duration: 620,
      fromYaw: yaw,
      toYaw: room.initialView.yaw,
      fromPitch: pitch,
      toPitch: room.initialView.pitch,
      fromFov: fov,
      toFov: room.initialView.fov,
    };
    velYaw = 0;
    velPitch = 0;
  }

  function lookAtUV(u, v, targetZoomFov = null) {
    const destYaw = normalizeDeg(u * 360);
    const destPitch = clamp((0.5 - v) * 180, PITCH_MIN, PITCH_MAX);
    glide = {
      startTime: performance.now(),
      duration: 540,
      fromYaw: yaw,
      toYaw: destYaw,
      fromPitch: pitch,
      toPitch: destPitch,
      fromFov: fov,
      toFov: targetZoomFov || fov,
    };
  }

  function setAutoMode(mode) {
    autoMode = mode;
    tourElapsed = 0;
    if (mode !== 'off') {
      velYaw = 0;
      velPitch = 0;
      glide = null;
    }
  }

  function setPaused(flag) {
    pausedRendering = !!flag;
  }

  function projectHotspots() {
    if (!onHotspotsProjected) return;
    const room = roomMap[currentRoomId];
    if (!room) return;
    const w = canvasContainer.clientWidth || window.innerWidth;
    const h = canvasContainer.clientHeight || window.innerHeight;
    const camDir = new THREE.Vector3();
    camera.getWorldDirection(camDir);

    const out = [];
    const list = [
      ...room.navHotspots.map((item) => ({ ...item, kind: 'nav' })),
      ...room.detailPins.map((item) => ({ ...item, kind: 'pin' })),
    ];

    for (const hs of list) {
      const worldPos = uvToWorld(hs.u, hs.v, 460);
      const dir = worldPos.clone().normalize();
      const dot = dir.dot(camDir);
      const visible = dot > 0.16;
      let sx = -9999;
      let sy = -9999;
      if (visible) {
        const ndc = worldPos.clone().project(camera);
        sx = (ndc.x * 0.5 + 0.5) * w;
        sy = (-ndc.y * 0.5 + 0.5) * h;
      }
      const marginX = w < 520 ? 84 : 64;
      const inBounds = visible && sx > marginX && sx < w - marginX && sy > 64 && sy < h - 86;
      out.push({ id: hs.id, kind: hs.kind, x: sx, y: sy, visible: inBounds });
    }
    onHotspotsProjected(out);
  }

  function renderFrame() {
    const target = uvToWorld(yaw / 360, 0.5 - pitch / 180, 100);
    camera.fov = fov;
    camera.updateProjectionMatrix();
    camera.lookAt(target);
    renderer.render(scene, camera);

    const bearing = getCompassBearingDeg(currentRoomId, yaw);
    onCameraChange &&
      onCameraChange({
        roomId: currentRoomId,
        yaw,
        pitch,
        fov,
        hFov: getHorizontalFovDeg(),
        bearing,
      });
    projectHotspots();
  }

  let lastTs = performance.now();
  function animate(now) {
    if (destroyed) return;
    rafId = requestAnimationFrame(animate);
    const dt = Math.min(0.05, (now - lastTs) / 1000);
    lastTs = now;

    if (pausedRendering) return;

    if (transition) {
      const elapsed = now - transition.startTime;
      if (elapsed < transition.pushDuration) {
        const t = elapsed / transition.pushDuration;
        const ease = t * t * (3 - 2 * t);
        fov = transition.startFov - ease * 11;
      } else {
        if (!transition.switched) {
          transition.switched = true;
          currentRoomId = transition.toRoomId;
          yaw = transition.toView.yaw;
          pitch = transition.toView.pitch;
          targetFov = transition.toView.fov;
          onRoomChanged && onRoomChanged(currentRoomId);
        }
        const ft = Math.min(1, (elapsed - transition.pushDuration) / transition.fadeDuration);
        const fease = 1 - Math.pow(1 - ft, 3);
        innerMat.opacity = fease;
        fov = transition.toView.fov + 9 - fease * 9;

        if (ft >= 1) {
          const finalKey = transition.toAssetKey || transition.toRoomId;
          outerMat.map = hdCache.get(finalKey) || transition.toTex;
          outerMat.needsUpdate = true;
          innerMesh.visible = false;
          innerMat.opacity = 0;
          fov = transition.toView.fov;
          targetFov = fov;
          transition = null;
        }
      }
    } else if (glide) {
      const t = Math.min(1, (now - glide.startTime) / glide.duration);
      const ease = 1 - Math.pow(1 - t, 3);
      yaw = normalizeDeg(glide.fromYaw + shortestDeltaDeg(glide.fromYaw, glide.toYaw) * ease);
      pitch = glide.fromPitch + (glide.toPitch - glide.fromPitch) * ease;
      fov = glide.fromFov + (glide.toFov - glide.fromFov) * ease;
      targetFov = fov;
      if (t >= 1) glide = null;
    } else {
      if (!isDragging && (Math.abs(velYaw) > 0.002 || Math.abs(velPitch) > 0.002)) {
        yaw = normalizeDeg(yaw + velYaw);
        pitch = clamp(pitch + velPitch, PITCH_MIN, PITCH_MAX);
        const damp = Math.pow(0.88, dt * 60);
        velYaw *= damp;
        velPitch *= damp;
      }

      if (autoMode === 'room' || autoMode === 'tour') {
        const speedDegPerSec = autoMode === 'tour' ? 11.5 : 8.5;
        yaw = normalizeDeg(yaw + speedDegPerSec * dt);
        pitch += (roomMap[currentRoomId].initialView.pitch - pitch) * Math.min(1, dt * 2.2);

        if (autoMode === 'tour') {
          tourElapsed += dt;
          onTourProgress && onTourProgress(Math.min(1, tourElapsed / TOUR_ROOM_SECONDS), currentRoomId);
          if (tourElapsed >= TOUR_ROOM_SECONDS) {
            const idx = rooms.findIndex((r) => r.id === currentRoomId);
            const nextRoom = rooms[(idx + 1) % rooms.length];
            goToRoom(nextRoom.id);
          }
        }
      }

      fov += (targetFov - fov) * Math.min(1, dt * 11);
      if (fov < 64) {
        maybeUpgradeRoomToHd(resolveAssetKey(currentRoomId), true);
      }
    }

    renderFrame();
  }

  rafId = requestAnimationFrame(animate);

  function captureSnapshot(warmFilter = false) {
    renderFrame();
    const srcCanvas = renderer.domElement;
    if (!warmFilter) {
      return srcCanvas.toDataURL('image/png');
    }
    const out = document.createElement('canvas');
    out.width = srcCanvas.width;
    out.height = srcCanvas.height;
    const ctx = out.getContext('2d');
    ctx.filter = 'sepia(0.14) saturate(1.08) brightness(0.95) contrast(1.03)';
    ctx.drawImage(srcCanvas, 0, 0);
    return out.toDataURL('image/png');
  }

  function getState() {
    const activeTex = outerMat.map;
    const meta = (activeTex && activeTex.userData) || {};
    const hFov = getHorizontalFovDeg();
    const texW = meta.width || 0;
    const texH = meta.height || 0;
    const activeVar = getRoomVariant(currentRoomId);
    const activeKey = resolveAssetKey(currentRoomId);
    return {
      roomId: currentRoomId,
      variant: activeVar ? activeVar.id : 'day',
      assetKey: activeKey,
      yaw,
      pitch,
      fov,
      hFov,
      bearing: getCompassBearingDeg(currentRoomId, yaw),
      autoMode,
      loadedTextures: [...new Set([...textureCache.keys(), ...hdCache.keys()])],
      hdLoadedTextures: [...hdCache.keys()],
      textureWidth: texW,
      textureHeight: texH,
      tier: meta.tier || '4k',
      maxTextureSize,
      canvasWidth: renderer.domElement.width,
      canvasHeight: renderer.domElement.height,
      effectiveSourcePxW: texW ? Math.round((hFov / 360) * texW) : 0,
    };
  }

  function setCameraImmediate({ yaw: y, pitch: p, fov: f }) {
    glide = null;
    velYaw = 0;
    velPitch = 0;
    if (y !== undefined) yaw = normalizeDeg(y);
    if (p !== undefined) pitch = clamp(p, PITCH_MIN, PITCH_MAX);
    if (f !== undefined) {
      fov = clamp(f, FOV_MIN, FOV_MAX);
      targetFov = fov;
      if (fov < 64) maybeUpgradeRoomToHd(resolveAssetKey(currentRoomId), true);
    }
    renderFrame();
  }

  function destroy() {
    destroyed = true;
    cancelAnimationFrame(rafId);
    window.removeEventListener('resize', resize);
    for (const tex of textureCache.values()) tex.dispose();
    textureCache.clear();
    for (const tex of hdCache.values()) tex.dispose();
    hdCache.clear();
    outerGeo.dispose();
    outerMat.dispose();
    innerGeo.dispose();
    innerMat.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  }

  return {
    initRoom,
    goToRoom,
    setRoomVariant,
    getRoomVariant,
    resetView,
    lookAtUV,
    setAutoMode,
    setPaused,
    captureSnapshot,
    getState,
    setCameraImmediate,
    preloadAll,
    resize,
    destroy,
  };
}
