const TOTAL_FRAMES = 142;
const DESKTOP_FPS = 54;

const DURATION_MASK_EXIT = 460;
const DURATION_HAND_ENTER = 230;
const DURATION_WEB_SHOOT = 360;
const DURATION_WEB_PULL = 880;

function getSourceSize(src) {
  if (!src) return { w: 0, h: 0 };
  return {
    w: src.naturalWidth || src.width || 0,
    h: src.naturalHeight || src.height || 0
  };
}

function isSourceReady(src) {
  if (!src) return false;
  if (typeof ImageBitmap !== 'undefined' && src instanceof ImageBitmap) {
    return src.width > 0 && src.height > 0;
  }
  return Boolean(src.complete && src.naturalWidth > 0);
}

async function decodeToOptimalSource(img, targetMaxW) {
  if (typeof createImageBitmap === 'function' && targetMaxW > 0 && img.naturalWidth > targetMaxW) {
    try {
      const targetH = Math.max(1, Math.round(img.naturalHeight * (targetMaxW / img.naturalWidth)));
      return await createImageBitmap(img, {
        resizeWidth: targetMaxW,
        resizeHeight: targetH,
        resizeQuality: 'medium'
      });
    } catch {
      // Fallback below
    }
  }
  if (typeof img.decode === 'function') {
    await img.decode().catch(() => {});
  }
  return img;
}

function padFrame(num) {
  return String(num).padStart(4, '0');
}

function easeOutExpo(t) {
  return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t);
}

function easeOutCubic(t) {
  return t >= 1 ? 1 : 1 - Math.pow(1 - t, 3);
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function easeInExpo(t) {
  return t <= 0 ? 0 : Math.pow(2, 10 * t - 10);
}

/**
 * Prepares BOTH the clean transparent Hand cutout AND extracts the exact
 * photographic braided white web strip directly from spidey-hand.png so
 * the extending web matches the hand's web pixel-for-pixel with zero seam.
 */
function prepareHandAndWebAssets(img) {
  const maxWorkH = 720;
  const srcScale = img.naturalHeight > maxWorkH ? maxWorkH / img.naturalHeight : 1;
  const w = Math.max(1, Math.round(img.naturalWidth * srcScale));
  const h = Math.max(1, Math.round(img.naturalHeight * srcScale));

  const off = document.createElement('canvas');
  off.width = w;
  off.height = h;
  const octx = off.getContext('2d', { willReadFrequently: true });
  octx.imageSmoothingEnabled = true;
  octx.imageSmoothingQuality = 'high';
  octx.drawImage(img, 0, 0, w, h);

  const imageData = octx.getImageData(0, 0, w, h);
  const data = imageData.data;

  const cornerAlpha = data[3];
  const isOpaqueWhiteBg = cornerAlpha > 200 && data[0] > 235 && data[1] > 235 && data[2] > 235;

  if (isOpaqueWhiteBg) {
    const handLimitX = Math.floor(w * 0.69);
    const visited = new Uint8Array(w * h);
    const bgMask = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);
    let head = 0;
    let tail = 0;

    const isStrictPaperWhite = (idx) => {
      const p = idx * 4;
      const r = data[p];
      const g = data[p + 1];
      const b = data[p + 2];
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      return minC > 240 && maxC - minC < 14;
    };

    const enqueue = (x, y) => {
      if (x < 0 || x >= handLimitX || y < 0 || y >= h) return;
      const idx = y * w + x;
      if (visited[idx]) return;
      visited[idx] = 1;
      if (isStrictPaperWhite(idx)) {
        bgMask[idx] = 1;
        queue[tail++] = idx;
      }
    };

    for (let x = 0; x < handLimitX; x++) {
      enqueue(x, 0);
      enqueue(x, h - 1);
    }
    for (let y = 0; y < h; y++) {
      enqueue(0, y);
    }

    while (head < tail) {
      const idx = queue[head++];
      const x = idx % w;
      const y = (idx - x) / w;
      if (x + 1 < handLimitX) enqueue(x + 1, y);
      if (x - 1 >= 0) enqueue(x - 1, y);
      if (y + 1 < h) enqueue(x, y + 1);
      if (y - 1 >= 0) enqueue(x, y - 1);
    }

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < handLimitX; x++) {
        const idx = y * w + x;
        const p = idx * 4;
        if (bgMask[idx] === 1) {
          data[p + 3] = 0;
          continue;
        }
        const touchesBg =
          (x > 0 && bgMask[idx - 1]) ||
          (x + 1 < handLimitX && bgMask[idx + 1]) ||
          (y > 0 && bgMask[idx - w]) ||
          (y + 1 < h && bgMask[idx + w]);
        if (touchesBg && Math.min(data[p], data[p + 1], data[p + 2]) > 185) {
          data[p + 3] = Math.round(data[p + 3] * 0.28);
        }
      }
    }

    // Preserve the entire horizontal braided white web for x >= handLimitX via top-down & bottom-up column scan
    const midY = Math.floor(h * 0.5);
    for (let x = handLimitX; x < w; x++) {
      let topEdge = midY;
      for (let y = 0; y < midY; y++) {
        const idx = y * w + x;
        if (!isStrictPaperWhite(idx)) {
          topEdge = y;
          break;
        }
        data[idx * 4 + 3] = 0;
      }
      if (topEdge < midY) {
        const p = (topEdge * w + x) * 4;
        if (Math.min(data[p], data[p + 1], data[p + 2]) > 195) {
          data[p + 3] = Math.round(data[p + 3] * 0.45);
        }
      }

      let botEdge = midY;
      for (let y = h - 1; y >= midY; y--) {
        const idx = y * w + x;
        if (!isStrictPaperWhite(idx)) {
          botEdge = y;
          break;
        }
        data[idx * 4 + 3] = 0;
      }
      if (botEdge > midY) {
        const p = (botEdge * w + x) * 4;
        if (Math.min(data[p], data[p + 1], data[p + 2]) > 195) {
          data[p + 3] = Math.round(data[p + 3] * 0.45);
        }
      }
    }

    octx.putImageData(imageData, 0, 0);
  }

  // Auto-detect exact vertical bounds of the braided web around x = 76% of the image
  const sampleX = Math.floor(w * 0.76);
  let minY = Math.floor(h * 0.43);
  let maxY = Math.floor(h * 0.57);
  let firstY = -1;
  let lastY = -1;
  for (let y = minY; y <= maxY; y++) {
    const a = data[(y * w + sampleX) * 4 + 3];
    if (a > 30) {
      if (firstY === -1) firstY = y;
      lastY = y;
    }
  }
  const webTop = firstY !== -1 ? Math.max(0, firstY - 6) : Math.floor(h * 0.45);
  const webBot = lastY !== -1 ? Math.min(h - 1, lastY + 6) : Math.floor(h * 0.55);
  const webH = Math.max(12, webBot - webTop + 1);

  // Extract full-contrast seamless photographic braided web tile (x: 70% .. 96%)
  const tileStartX = Math.floor(w * 0.70);
  const tileEndX = Math.floor(w * 0.96);
  const tileW = tileEndX - tileStartX;
  const webTile = document.createElement('canvas');
  webTile.width = tileW;
  webTile.height = webH;
  const wctx = webTile.getContext('2d');
  wctx.drawImage(off, tileStartX, webTop, tileW, webH, 0, 0, tileW, webH);

  // Extract ONLY the white/silver braided rope across the wrist & palm (x: 9.5% .. 71%)
  const nozzleStartX = Math.floor(w * 0.095);
  const palmEndX = Math.floor(w * 0.71);
  const palmW = palmEndX - nozzleStartX;
  const palmRope = document.createElement('canvas');
  palmRope.width = palmW;
  palmRope.height = webH;
  const pctx = palmRope.getContext('2d');
  pctx.drawImage(off, nozzleStartX, webTop, palmW, webH, 0, 0, palmW, webH);

  const palmImgData = pctx.getImageData(0, 0, palmW, webH);
  const pd = palmImgData.data;
  for (let i = 0; i < pd.length; i += 4) {
    const a = pd[i + 3];
    if (a === 0) continue;
    const r = pd[i];
    const g = pd[i + 1];
    const b = pd[i + 2];
    const minC = Math.min(r, g, b);
    const maxC = Math.max(r, g, b);
    const satDiff = maxC - minC;
    // Keep neutral bright silver/white web strands; drop red glove & dark seam lines
    if (satDiff > 48 || minC < 72) {
      pd[i + 3] = 0;
    } else if (minC < 105) {
      pd[i + 3] = Math.round(a * ((minC - 72) / 33));
    }
  }
  pctx.putImageData(palmImgData, 0, 0);

  // Build bare Spider-Man hand cutout cleanly WITHOUT pre-baked white web, smudges, or open-air specks
  const handCutX = Math.floor(w * 0.695);
  const handData = octx.getImageData(0, 0, w, h);
  const hd = handData.data;

  const isCleanRedGlove = (p) => {
    if (hd[p + 3] < 200) return false;
    const r = hd[p];
    const g = hd[p + 1];
    const b = hd[p + 2];
    return r > 88 && r - Math.max(g, b) > 56 && g < 72 && b < 72;
  };

  const isWebOrShadowHalo = (p) => {
    if (hd[p + 3] < 16) return false;
    const r = hd[p];
    const g = hd[p + 1];
    const b = hd[p + 2];
    const minC = Math.min(r, g, b);
    const maxC = Math.max(r, g, b);
    const satDiff = maxC - minC;
    const redLead = r - Math.max(g, b);
    return (minC > 68 && satDiff < 58) || (redLead < 42 && maxC > 45);
  };

  const hasAdjacentRedGlove = (cx, cy) => {
    for (let dx = -1; dx <= 1; dx++) {
      const nx = cx + dx;
      if (nx < 0 || nx >= w) continue;
      for (let dy = -3; dy <= 3; dy++) {
        if (dy === 0) continue;
        const ny = cy + dy;
        if (ny < 0 || ny >= h) continue;
        if (isCleanRedGlove((ny * w + nx) * 4)) return true;
      }
    }
    return false;
  };

  const scanCleanGloveY = (x, startY, step, limitSteps) => {
    for (let s = 0; s < limitSteps; s++) {
      const y = startY + s * step;
      if (y < 0 || y >= h) break;
      if (isCleanRedGlove((y * w + x) * 4)) {
        return y;
      }
    }
    return -1;
  };

  const sampleCleanRedBand = (cx, cy) => {
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    let count = 0;
    for (let dx = -2; dx <= 2; dx++) {
      const nx = cx + dx;
      if (nx < 0 || nx >= w) continue;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = cy + dy;
        if (ny < 0 || ny >= h) continue;
        const p = (ny * w + nx) * 4;
        if (isCleanRedGlove(p)) {
          rSum += hd[p];
          gSum += hd[p + 1];
          bSum += hd[p + 2];
          count++;
        }
      }
    }
    if (count > 0) {
      return [rSum / count, gSum / count, bSum / count];
    }
    const p = (cy * w + cx) * 4;
    return [hd[p], hd[p + 1], hd[p + 2]];
  };

  const repairStartX = Math.floor(w * 0.075);
  const repairTop = Math.max(0, webTop - 4);
  const repairBot = Math.min(h - 1, webBot + 4);
  const airCleanTop = Math.max(0, webTop - 12);
  const airCleanBot = Math.min(h - 1, webBot + 12);
  const gapStartX = Math.floor(w * 0.445);
  const creaseStartX = Math.floor(w * 0.25);

  for (let x = repairStartX; x < w; x++) {
    if (x >= handCutX) {
      for (let y = 0; y < h; y++) {
        hd[(y * w + x) * 4 + 3] = 0;
      }
      continue;
    }

    let localTop = -1;
    let localBot = -1;
    for (let y = repairTop; y <= repairBot; y++) {
      if (isWebOrShadowHalo((y * w + x) * 4)) {
        if (localTop === -1) localTop = y;
        localBot = y;
      }
    }

    const searchTop = localTop !== -1 ? Math.max(0, localTop - 1) : webTop - 1;
    const searchBot = localBot !== -1 ? Math.min(h - 1, localBot + 1) : webBot + 1;
    const cleanAboveY = scanCleanGloveY(x, searchTop - 1, -1, 18);
    const cleanBelowY = scanCleanGloveY(x, searchBot + 1, 1, 18);
    const canFillGlove =
      x < gapStartX &&
      cleanAboveY !== -1 &&
      cleanBelowY !== -1 &&
      cleanBelowY - cleanAboveY <= webH + 22;

    if (canFillGlove && localTop !== -1) {
      const topRGB = sampleCleanRedBand(x, cleanAboveY);
      const botRGB = sampleCleanRedBand(x, cleanBelowY);
      const span = Math.max(1, cleanBelowY - cleanAboveY);

      for (let y = searchTop; y <= searchBot; y++) {
        const t = Math.min(1, Math.max(0, (y - cleanAboveY) / span));
        const shade =
          x >= creaseStartX
            ? 1 - 0.22 * Math.exp(-Math.pow((t - 0.52) / 0.16, 2))
            : 1;
        const p = (y * w + x) * 4;
        hd[p] = Math.round((topRGB[0] * (1 - t) + botRGB[0] * t) * shade);
        hd[p + 1] = Math.round((topRGB[1] * (1 - t) + botRGB[1] * t) * shade);
        hd[p + 2] = Math.round((topRGB[2] * (1 - t) + botRGB[2] * t) * shade);
        hd[p + 3] = 255;
      }
    } else if (!canFillGlove) {
      for (let y = airCleanTop; y <= airCleanBot; y++) {
        const p = (y * w + x) * 4;
        if (hd[p + 3] === 0 || isCleanRedGlove(p)) continue;
        const maxC = Math.max(hd[p], hd[p + 1], hd[p + 2]);
        if (maxC < 48 && hasAdjacentRedGlove(x, y)) continue;
        hd[p + 3] = 0;
      }
    }
  }

  octx.putImageData(handData, 0, 0);

  return {
    handCanvas: off,
    palmRope,
    webTile,
    webTopRatio: webTop / h,
    webHRatio: webH / h,
    nozzleStartRatio: 0.095,
    palmEndRatio: 0.71,
    webStartRatio: 0.70
  };
}

export class SpiderIntroController {
  constructor({
    introStage,
    canvas,
    portfolioWrapper,
    onMainReveal
  }) {
    this.introStage = introStage;
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.portfolioWrapper = portfolioWrapper;
    this.onMainReveal = onMainReveal;

    this.isCompactDevice = window.innerWidth <= 1024 || window.matchMedia?.('(pointer: coarse)')?.matches;
    this.frameIndices = [];
    const stride = this.isCompactDevice ? 2 : 1;
    for (let i = 1; i <= TOTAL_FRAMES; i += stride) {
      this.frameIndices.push(i);
    }
    if (this.frameIndices[this.frameIndices.length - 1] !== TOTAL_FRAMES) {
      this.frameIndices.push(TOTAL_FRAMES);
    }
    this.totalSeqFrames = this.frameIndices.length;
    this.fps = this.isCompactDevice ? DESKTOP_FPS / 2 : DESKTOP_FPS;
    this.frameDuration = 1000 / this.fps;

    this.frames = new Array(this.totalSeqFrames).fill(null);
    this.decodedReady = new Uint8Array(this.totalSeqFrames);
    this.handCutout = null;
    this.palmRope = null;
    this.webTile = null;
    this.fullWebStrip = null;
    this.backdropCache = null;
    this.featheredMaskCache = null;
    this.mainEdgeBridgeCache = null;
    this.webMetrics = {
      webTopRatio: 0.45,
      webHRatio: 0.1,
      nozzleStartRatio: 0.095,
      palmEndRatio: 0.71,
      webStartRatio: 0.7
    };

    this.loadedFrames = 0;
    this.decodedFrames = 0;
    this.preloadStartMs = 0;
    this.handLoaded = false;

    this.phase = 'idle';
    this.frameIndex = 0;
    this.lastFrameTick = 0;
    this.phaseStart = 0;
    this.rafId = null;

    this.handleResize = this.handleResize.bind(this);
    this.tick = this.tick.bind(this);
  }

  init() {
    this.handleResize();
    window.addEventListener('resize', this.handleResize);
    this.preloadAssets();
  }

  handleResize() {
    const isMobile = window.innerWidth <= 768;
    const dpr = Math.min(window.devicePixelRatio || 1, isMobile ? 1.15 : 1.35);
    const w = window.innerWidth;
    const h = window.innerHeight;
    const nextW = Math.max(1, Math.floor(w * dpr));
    const nextH = Math.max(1, Math.floor(h * dpr));
    if (
      this.backdropCache &&
      nextW === this.canvas.width &&
      Math.abs(nextH - this.canvas.height) < Math.round(90 * dpr)
    ) {
      return;
    }
    this.canvas.width = nextW;
    this.canvas.height = nextH;
    this.ctx.imageSmoothingEnabled = true;
    this.ctx.imageSmoothingQuality = 'high';
    this.buildBackdropCache();
    this.fullWebStrip = null;
    this.featheredMaskCache = null;
    this.mainEdgeBridgeCache = null;
    if (this.handCutout && this.webTile) {
      this.ensureFullWebStrip(this.getHandGeometry());
    }
  }

  ensureMainEdgeBridge() {
    if (this.mainEdgeBridgeCache) return this.mainEdgeBridgeCache;
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    const bridgeW = Math.max(80, Math.round(cw * 0.24));

    const bridge = document.createElement('canvas');
    bridge.width = bridgeW;
    bridge.height = ch;
    const bctx = bridge.getContext('2d');

    // Sample the real left-edge column of Main Frame's transformCanvas (zero overlap onto Main Frame)
    const tc = document.getElementById('transformCanvas');
    let sampledFromMain = false;
    if (tc && tc.width > 8 && tc.height > 8) {
      try {
        const tctx = tc.getContext('2d', { alpha: false });
        const probe = tctx.getImageData(4, Math.floor(tc.height / 2), 1, 1).data;
        if (probe[0] > 18) {
          bctx.drawImage(tc, 2, 0, 2, tc.height, 0, 0, bridgeW, ch);
          // Match .hero-scrim top & bottom shading on Main Frame's left edge pixel-for-pixel
          const vScrim = bctx.createLinearGradient(0, 0, 0, ch);
          vScrim.addColorStop(0, 'rgba(14, 3, 5, 0.28)');
          vScrim.addColorStop(0.26, 'rgba(14, 3, 5, 0)');
          vScrim.addColorStop(0.66, 'rgba(16, 3, 6, 0)');
          vScrim.addColorStop(1, 'rgba(16, 3, 6, 0.56)');
          bctx.fillStyle = vScrim;
          bctx.fillRect(0, 0, bridgeW, ch);
          sampledFromMain = true;
        }
      } catch {
        sampledFromMain = false;
      }
    }

    if (!sampledFromMain) {
      const fallbackVert = bctx.createLinearGradient(0, 0, 0, ch);
      fallbackVert.addColorStop(0, '#260101');
      fallbackVert.addColorStop(0.28, '#2e0000');
      fallbackVert.addColorStop(0.66, '#2e0000');
      fallbackVert.addColorStop(1, '#1e0103');
      bctx.fillStyle = fallbackVert;
      bctx.fillRect(0, 0, bridgeW, ch);
    }

    // Fade left side of bridge smoothly to 0 into introCanvas, reaching full match right at mainLeftEdgeX
    bctx.globalCompositeOperation = 'destination-in';
    const alphaRamp = bctx.createLinearGradient(0, 0, bridgeW, 0);
    alphaRamp.addColorStop(0, 'rgba(0, 0, 0, 0)');
    alphaRamp.addColorStop(0.45, 'rgba(0, 0, 0, 0.45)');
    alphaRamp.addColorStop(0.82, 'rgba(0, 0, 0, 0.9)');
    alphaRamp.addColorStop(1, 'rgba(0, 0, 0, 1)');
    bctx.fillStyle = alphaRamp;
    bctx.fillRect(0, 0, bridgeW, ch);

    this.mainEdgeBridgeCache = bridge;
    return bridge;
  }

  buildBackdropCache() {
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    const cache = document.createElement('canvas');
    cache.width = cw;
    cache.height = ch;
    const bctx = cache.getContext('2d');
    const grad = bctx.createRadialGradient(cw * 0.14, ch * 0.5, 10, cw * 0.34, ch * 0.5, cw * 0.75);
    grad.addColorStop(0, '#380205');
    grad.addColorStop(0.5, '#1b0206');
    grad.addColorStop(1, '#160205');
    bctx.fillStyle = grad;
    bctx.fillRect(0, 0, cw, ch);
    this.backdropCache = cache;
  }

  ensureFullWebStrip(geom) {
    if (!this.webTile || !geom.webH) return null;
    const targetW = Math.max(400, Math.ceil(this.canvas.width + geom.drawW * 0.3));
    const targetH = Math.max(12, Math.ceil(geom.webH));
    if (this.fullWebStrip && this.fullWebStrip.width === targetW && this.fullWebStrip.height === targetH) {
      return this.fullWebStrip;
    }

    const strip = document.createElement('canvas');
    strip.width = targetW;
    strip.height = targetH;
    const sctx = strip.getContext('2d');
    sctx.imageSmoothingEnabled = true;
    sctx.imageSmoothingQuality = 'high';

    if (this.palmRope) {
      sctx.drawImage(this.palmRope, 0, 0, geom.palmW, targetH);
    }

    const tileOffsetX = Math.max(0, geom.anchorX - geom.nozzleX);
    const tileDrawW = (this.webTile.width / this.webTile.height) * targetH;
    const stepX = Math.max(10, tileDrawW - 4);
    for (let x = tileOffsetX - 6; x < targetW; x += stepX) {
      sctx.drawImage(this.webTile, x, 0, tileDrawW, targetH);
    }

    this.fullWebStrip = strip;
    return strip;
  }

  preloadAssets() {
    this.releasedMemory = false;
    this.phase = 'loading';
    this.loadedFrames = 0;
    this.decodedFrames = 0;
    this.decodedReady.fill(0);
    this.preloadStartMs = performance.now();
    let started = false;
    let loadRaf = null;

    const drawLoadingProgress = () => {
      if (started || this.phase !== 'loading') return;
      this.clearWithBackdrop(1);
      const cw = this.canvas.width;
      const ch = this.canvas.height;
      const pct = Math.min(1, this.decodedFrames / this.totalSeqFrames);
      const barW = Math.min(cw * 0.56, 340);
      const barH = Math.max(3, Math.round(ch * 0.004));
      const bx = (cw - barW) * 0.5;
      const by = ch * 0.5;

      this.ctx.save();
      this.ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
      this.ctx.fillRect(bx, by, barW, barH);
      this.ctx.fillStyle = '#ff1e38';
      this.ctx.shadowColor = 'rgba(255, 30, 56, 0.8)';
      this.ctx.shadowBlur = 12;
      this.ctx.fillRect(bx, by, barW * pct, barH);

      const fontSize = Math.max(11, Math.round(Math.min(cw, ch) * 0.018));
      this.ctx.shadowBlur = 0;
      this.ctx.font = `500 ${fontSize}px "JetBrains Mono", monospace`;
      this.ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
      this.ctx.textAlign = 'center';
      this.ctx.fillText(`LOADING SEQUENCE ${Math.round(pct * 100)}%`, cw * 0.5, by - fontSize * 1.1);
      this.ctx.restore();
    };

    const scheduleLoadingPaint = () => {
      if (started || this.phase !== 'loading' || loadRaf) return;
      loadRaf = requestAnimationFrame(() => {
        loadRaf = null;
        drawLoadingProgress();
      });
    };

    drawLoadingProgress();

    const tryStart = () => {
      if (started || this.phase === 'done' || !this.handLoaded) return;

      const allReady = this.decodedFrames >= this.totalSeqFrames;
      let bufferEnough = false;
      const minFrames = Math.min(this.totalSeqFrames, Math.round(this.totalSeqFrames * 0.38));
      const highWater = Math.min(this.totalSeqFrames, Math.round(this.totalSeqFrames * 0.75));
      if (this.decodedFrames >= minFrames) {
        const elapsedSec = Math.max(0.15, (performance.now() - this.preloadStartMs) / 1000);
        const rate = this.decodedFrames / elapsedSec;
        const estRemainingDl = (this.totalSeqFrames - this.decodedFrames) / Math.max(1, rate);
        const totalPlaySec = this.totalSeqFrames / this.fps;
        bufferEnough = estRemainingDl < totalPlaySec * 0.7 || this.decodedFrames >= highWater;
      }

      if (allReady || bufferEnough) {
        started = true;
        if (loadRaf) cancelAnimationFrame(loadRaf);
        this.playFromStart();
      } else {
        scheduleLoadingPaint();
      }
    };

    // Failsafe so intro never stalls indefinitely on very slow connections
    setTimeout(() => {
      if (!started && this.phase !== 'done') {
        started = true;
        if (loadRaf) cancelAnimationFrame(loadRaf);
        this.playFromStart();
      }
    }, 9000);

    // Load Hand PNG FIRST so it never waits behind 142 mask frames
    const handImg = new Image();
    handImg.decoding = 'async';
    handImg.onload = () => {
      if (this.phase === 'done') return;
      try {
        const assets = prepareHandAndWebAssets(handImg);
        this.handCutout = assets.handCanvas;
        this.palmRope = assets.palmRope;
        this.webTile = assets.webTile;
        this.webMetrics = {
          webTopRatio: assets.webTopRatio,
          webHRatio: assets.webHRatio,
          nozzleStartRatio: assets.nozzleStartRatio,
          palmEndRatio: assets.palmEndRatio,
          webStartRatio: assets.webStartRatio
        };
        if (this.handCutout && this.webTile) {
          this.ensureFullWebStrip(this.getHandGeometry());
        }
      } catch {
        // Fallback if canvas tainted/unavailable
      }
      this.handLoaded = true;
      tryStart();
    };
    handImg.onerror = () => {
      this.handLoaded = true;
      tryStart();
    };
    handImg.src = '/assets/images/spidey-hand.png';

    // Load and off-thread decode mask frames (stride 2 on mobile/tablets)
    const targetMaxW = this.isCompactDevice
      ? Math.min(1280, Math.max(680, Math.round(this.canvas.width * 1.45)))
      : 0;
    let nextSlot = 0;
    let active = 0;
    const maxConcurrent = this.isCompactDevice ? 8 : 14;

    const markDecoded = (slot, src) => {
      if (this.phase === 'done') {
        src?.close?.();
        return;
      }
      if (src) {
        this.frames[slot] = src;
      }
      if (!this.decodedReady[slot]) {
        this.decodedReady[slot] = 1;
        this.decodedFrames++;
      }
      tryStart();
    };

    const pumpFrames = () => {
      if (this.phase === 'done') return;
      while (active < maxConcurrent && nextSlot < this.totalSeqFrames) {
        const slot = nextSlot++;
        const frameNum = this.frameIndices[slot];
        active++;
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => {
          this.loadedFrames++;
          active--;
          pumpFrames();
          decodeToOptimalSource(img, targetMaxW)
            .then((src) => markDecoded(slot, src))
            .catch(() => markDecoded(slot, img));
        };
        img.onerror = () => {
          this.loadedFrames++;
          active--;
          pumpFrames();
          markDecoded(slot, null);
        };
        img.src = `/assets/mask_frames/frame_${padFrame(frameNum)}.jpg`;
        this.frames[slot] = img;
      }
    };

    pumpFrames();
  }

  playFromStart() {
    cancelAnimationFrame(this.rafId);

    if (this.releasedMemory) {
      this.loadedFrames = 0;
      this.handLoaded = false;
      this.preloadAssets();
      return;
    }

    this.phase = 'mask';
    this.frameIndex = 0;
    this.lastFrameTick = performance.now();
    this.phaseStart = performance.now();

    document.body.classList.add('is-intro-locked');
    document.body.classList.remove('is-main-ready');

    if (this.introStage) {
      this.introStage.classList.remove('is-finished');
    }
    if (this.portfolioWrapper) {
      this.portfolioWrapper.style.transform = 'translate3d(100vw, 0, 0)';
    }

    window.scrollTo({ top: 0, behavior: 'instant' });
    this.rafId = requestAnimationFrame(this.tick);
  }

  skipToMainFrame() {
    cancelAnimationFrame(this.rafId);
    this.finishSequence();
  }

  finishSequence() {
    this.phase = 'done';
    document.body.classList.remove('is-intro-locked');
    document.body.classList.add('is-main-ready');

    if (this.portfolioWrapper) {
      this.portfolioWrapper.style.transform = '';
    }
    if (this.introStage) {
      this.introStage.classList.add('is-finished');
    }

    // Reclaim intro canvas, ImageBitmap & image caches cleanly
    this.releasedMemory = true;
    for (const src of this.frames) {
      if (typeof ImageBitmap !== 'undefined' && src instanceof ImageBitmap) {
        src.close();
      }
    }
    this.frames.fill(null);
    this.handCutout = null;
    this.palmRope = null;
    this.webTile = null;
    this.fullWebStrip = null;
    this.backdropCache = null;
    this.featheredMaskCache = null;
    this.mainEdgeBridgeCache = null;

    if (typeof this.onMainReveal === 'function') {
      this.onMainReveal();
    }
  }

  tick(now) {
    if (this.phase === 'mask') {
      const elapsed = now - this.lastFrameTick;
      if (elapsed >= this.frameDuration) {
        const step = Math.max(1, Math.floor(elapsed / this.frameDuration));
        this.lastFrameTick = now - (elapsed % this.frameDuration);
        const nextIdx = Math.min(this.totalSeqFrames - 1, this.frameIndex + step);
        if (isSourceReady(this.frames[nextIdx])) {
          this.frameIndex = nextIdx;
        }
      }

      this.clearWithBackdrop(1);
      this.drawMaskFrame(this.frameIndex, 0);

      if (this.frameIndex >= this.totalSeqFrames - 1) {
        this.phase = 'mask-exit';
        this.phaseStart = now;
      }
      this.rafId = requestAnimationFrame(this.tick);
      return;
    }

    if (this.phase === 'mask-exit') {
      const t = Math.min(1, (now - this.phaseStart) / DURATION_MASK_EXIT);
      const eased = easeInOutCubic(t);
      const cw = this.canvas.width;

      this.clearWithBackdrop(1);
      this.drawMaskExitFeathered(-cw * 1.05 * eased, eased);

      if (t >= 1) {
        this.phase = 'hand-enter';
        this.phaseStart = now;
      }
      this.rafId = requestAnimationFrame(this.tick);
      return;
    }

    if (this.phase === 'hand-enter') {
      const t = Math.min(1, (now - this.phaseStart) / DURATION_HAND_ENTER);
      const eased = easeOutCubic(t);

      this.clearWithBackdrop(1);
      const geom = this.getHandGeometry();
      const slideX = -geom.drawW * 0.92 * (1 - eased);
      this.drawHand(geom, slideX);

      if (t >= 1) {
        this.phase = 'web-shoot';
        this.phaseStart = now - 16;
      }
      this.rafId = requestAnimationFrame(this.tick);
      return;
    }

    if (this.phase === 'web-shoot') {
      const t = Math.min(1, (now - this.phaseStart) / DURATION_WEB_SHOOT);
      const eased = easeOutExpo(t);
      const cw = this.canvas.width;

      this.clearWithBackdrop(1);
      const geom = this.getHandGeometry();
      const tipX = geom.nozzleX + (cw - geom.nozzleX) * eased;

      this.drawHand(geom, 0);
      this.drawPhotoWeb(geom, 0, tipX);

      if (t >= 1) {
        this.phase = 'web-pull';
        this.phaseStart = now;
      }
      this.rafId = requestAnimationFrame(this.tick);
      return;
    }

    if (this.phase === 'web-pull') {
      const t = Math.min(1, (now - this.phaseStart) / DURATION_WEB_PULL);
      const pullEase = easeInOutCubic(t);
      const cw = this.canvas.width;
      const ch = this.canvas.height;

      const mainShiftVw = 100 * (1 - pullEase);
      if (this.portfolioWrapper) {
        this.portfolioWrapper.style.transform = `translate3d(${mainShiftVw}vw, 0, 0)`;
      }

      const geom = this.getHandGeometry();
      const mainLeftEdgeX = cw * (1 - pullEase);
      const maxAllowedHandX = mainLeftEdgeX - geom.drawW * 0.78;
      const naturalExitX = -geom.drawW * 1.15 * easeInOutCubic(Math.min(1, t * 1.08));
      const handOffset = Math.min(0, Math.min(maxAllowedHandX, naturalExitX));

      this.ctx.clearRect(0, 0, cw, ch);
      this.clearWithBackdrop(1, false);

      if (mainLeftEdgeX > 2) {
        this.ctx.save();
        this.ctx.beginPath();
        this.ctx.rect(0, 0, mainLeftEdgeX, ch);
        this.ctx.clip();

        // Blend introCanvas edge pixel-identically into Main Frame's left column without overlapping Main Frame
        const bridge = this.ensureMainEdgeBridge();
        if (bridge) {
          this.ctx.drawImage(bridge, mainLeftEdgeX - bridge.width, 0);
        }

        this.drawHand(geom, handOffset);
        this.drawPhotoWeb(geom, handOffset, mainLeftEdgeX);

        this.ctx.restore();
      }

      if (t >= 1) {
        this.finishSequence();
        return;
      }
      this.rafId = requestAnimationFrame(this.tick);
    }
  }

  clearWithBackdrop(alpha = 1, fullClear = true) {
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    if (fullClear) {
      this.ctx.clearRect(0, 0, cw, ch);
    }

    if (!this.backdropCache) {
      this.buildBackdropCache();
    }
    this.ctx.save();
    this.ctx.globalAlpha = alpha;
    this.ctx.drawImage(this.backdropCache, 0, 0, cw, ch);
    this.ctx.restore();
  }

  getMaskDrawRect(cw, ch, iw, ih) {
    const isPortrait = cw < ch;
    const coverScale = Math.max(cw / iw, ch / ih);
    const scale = isPortrait ? Math.min(coverScale, (cw / iw) * 1.38) : coverScale;
    const dw = iw * scale;
    const dh = ih * scale;
    const dx = (cw - dw) / 2;
    const dy = isPortrait ? (ch - dh) * 0.48 : (ch - dh) / 2;
    return { dx, dy, dw, dh, isPortrait };
  }

  drawMaskFrame(index, offsetX = 0) {
    let img = this.frames[index];
    if (!isSourceReady(img)) {
      for (let i = index - 1; i >= 0; i--) {
        if (isSourceReady(this.frames[i])) {
          img = this.frames[i];
          break;
        }
      }
      if (!isSourceReady(img)) return;
    }

    const cw = this.canvas.width;
    const ch = this.canvas.height;
    const { w: iw, h: ih } = getSourceSize(img);
    const { dx, dy, dw, dh, isPortrait } = this.getMaskDrawRect(cw, ch, iw, ih);

    this.ctx.drawImage(img, dx + offsetX, dy, dw, dh);

    if (isPortrait) {
      const feather = Math.max(24, dh * 0.14);
      const topGrad = this.ctx.createLinearGradient(0, dy, 0, dy + feather);
      topGrad.addColorStop(0, '#160205');
      topGrad.addColorStop(1, 'rgba(22, 2, 5, 0)');
      this.ctx.fillStyle = topGrad;
      this.ctx.fillRect(0, dy - 2, cw, feather + 2);

      const botGrad = this.ctx.createLinearGradient(0, dy + dh - feather, 0, dy + dh);
      botGrad.addColorStop(0, 'rgba(22, 2, 5, 0)');
      botGrad.addColorStop(1, '#160205');
      this.ctx.fillStyle = botGrad;
      this.ctx.fillRect(0, dy + dh - feather, cw, feather + 2);
    }
  }

  drawMaskExitFeathered(offsetX, progress) {
    if (!this.featheredMaskCache) {
      let img = this.frames[this.totalSeqFrames - 1];
      if (!isSourceReady(img)) {
        for (let i = this.totalSeqFrames - 2; i >= 0; i--) {
          if (isSourceReady(this.frames[i])) {
            img = this.frames[i];
            break;
          }
        }
      }
      if (!isSourceReady(img)) return;

      const cw = this.canvas.width;
      const ch = this.canvas.height;
      const { w: iw, h: ih } = getSourceSize(img);
      const { dx, dy, dw, dh } = this.getMaskDrawRect(cw, ch, iw, ih);

      const maskCanvas = document.createElement('canvas');
      maskCanvas.width = cw;
      maskCanvas.height = ch;
      const mctx = maskCanvas.getContext('2d');
      mctx.imageSmoothingEnabled = true;
      mctx.imageSmoothingQuality = 'high';
      mctx.drawImage(img, dx, dy, dw, dh);

      mctx.globalCompositeOperation = 'destination-in';
      const alphaGrad = mctx.createLinearGradient(cw * 0.46, 0, cw * 0.96, 0);
      alphaGrad.addColorStop(0, 'rgba(0, 0, 0, 1)');
      alphaGrad.addColorStop(0.35, 'rgba(0, 0, 0, 0.82)');
      alphaGrad.addColorStop(0.7, 'rgba(0, 0, 0, 0.28)');
      alphaGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      mctx.fillStyle = alphaGrad;
      mctx.fillRect(0, 0, cw, ch);

      this.featheredMaskCache = maskCanvas;
    }

    const alpha = Math.max(0, 1 - Math.pow(progress, 2.2) * 0.85);
    if (alpha <= 0.01) return;
    this.ctx.save();
    this.ctx.globalAlpha = alpha;
    this.ctx.drawImage(this.featheredMaskCache, offsetX, 0);
    this.ctx.restore();
  }

  getHandGeometry() {
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    const srcW = this.handCutout ? this.handCutout.width : 800;
    const srcH = this.handCutout ? this.handCutout.height : 1066;
    const aspect = srcW / srcH;

    let drawH = ch * 0.78;
    let drawW = aspect * drawH;
    const maxDrawW = cw * 0.74;
    if (drawW > maxDrawW) {
      drawW = maxDrawW;
      drawH = drawW / aspect;
    }
    const drawX = 0;
    const drawY = (ch - drawH) * 0.52;

    const webY = drawY + drawH * this.webMetrics.webTopRatio;
    const webH = drawH * this.webMetrics.webHRatio;
    const nozzleX = drawX + drawW * this.webMetrics.nozzleStartRatio;
    const palmW = drawW * (this.webMetrics.palmEndRatio - this.webMetrics.nozzleStartRatio);
    const anchorX = drawX + drawW * this.webMetrics.webStartRatio;

    return { drawX, drawY, drawW, drawH, nozzleX, palmW, anchorX, webY, webH };
  }

  drawHand(geom, offsetX = 0) {
    if (!this.handCutout) return;
    this.ctx.drawImage(
      this.handCutout,
      geom.drawX + offsetX,
      geom.drawY,
      geom.drawW,
      geom.drawH
    );
  }

  /**
   * Draws the pre-composited continuous braided web strip in a single GPU blit
   * shooting smoothly from the wrist nozzle cleanly up to endX.
   */
  drawPhotoWeb(geom, handOffsetX, endX) {
    const startX = geom.nozzleX + handOffsetX;
    const spanW = endX - startX;
    if (spanW <= 2) return;

    const strip = this.ensureFullWebStrip(geom);
    if (!strip) return;

    const blitW = Math.min(spanW, strip.width);
    this.ctx.drawImage(
      strip,
      0,
      0,
      blitW,
      strip.height,
      startX,
      geom.webY,
      blitW,
      geom.webH
    );
  }
}
