const TOTAL_FRAMES = 142;
const PLAYBACK_FPS = 34;

const DURATION_MASK_EXIT = 460;
const DURATION_HAND_ENTER = 340;
const DURATION_WEB_SHOOT = 500;
const DURATION_WEB_PULL = 860;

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
      return minC > 232 && maxC - minC < 18;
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
        if (touchesBg && Math.min(data[p], data[p + 1], data[p + 2]) > 170) {
          data[p + 3] = Math.round(data[p + 3] * 0.16);
        }
      }
    }

    // Clear tiny trapped bright paper-white pockets inside curled finger crevices outside the horizontal web band
    const midWebTop = Math.floor(h * 0.44);
    const midWebBot = Math.floor(h * 0.54);
    for (let y = Math.floor(h * 0.25); y < Math.floor(h * 0.75); y++) {
      if (y >= midWebTop && y <= midWebBot) continue;
      for (let x = Math.floor(w * 0.2); x < handLimitX; x++) {
        const idx = y * w + x;
        const p = idx * 4;
        if (data[p + 3] === 0) continue;
        const r = data[p];
        const g = data[p + 1];
        const b = data[p + 2];
        const minC = Math.min(r, g, b);
        const maxC = Math.max(r, g, b);
        if (minC > 218 && maxC - minC < 20) {
          data[p + 3] = 0;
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
    if (hd[p + 3] < 180) return false;
    const r = hd[p];
    const g = hd[p + 1];
    const b = hd[p + 2];
    return r > 58 && r - Math.max(g, b) > 36 && g < 86 && b < 86;
  };

  const isWebOrShadowHalo = (p) => {
    if (hd[p + 3] < 16) return false;
    const r = hd[p];
    const g = hd[p + 1];
    const b = hd[p + 2];
    const minC = Math.min(r, g, b);
    const maxC = Math.max(r, g, b);
    const satDiff = maxC - minC;
    // Match only actual silver/white web strands & neutral bright halo (preserve black suit seams & leather shadows)
    return minC > 78 && satDiff < 46;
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
  const gapStartX = Math.floor(w * 0.43);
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
        const p = (y * w + x) * 4;
        const r = hd[p];
        const g = hd[p + 1];
        const b = hd[p + 2];
        const minC = Math.min(r, g, b);
        const satDiff = Math.max(r, g, b) - minC;
        // Replace only white/silver web pixels & neutral fringe; keep crisp leather & black seam lines untouched
        if (!(minC > 66 && satDiff < 48)) continue;
        const t = Math.min(1, Math.max(0, (y - cleanAboveY) / span));
        const shade =
          x >= creaseStartX
            ? 1 - 0.14 * Math.exp(-Math.pow((t - 0.52) / 0.16, 2))
            : 1;
        hd[p] = Math.round((topRGB[0] * (1 - t) + botRGB[0] * t) * shade);
        hd[p + 1] = Math.round((topRGB[1] * (1 - t) + botRGB[1] * t) * shade);
        hd[p + 2] = Math.round((topRGB[2] * (1 - t) + botRGB[2] * t) * shade);
        hd[p + 3] = 255;
      }
    } else if (!canFillGlove) {
      for (let y = airCleanTop; y <= airCleanBot; y++) {
        const p = (y * w + x) * 4;
        if (hd[p + 3] === 0 || isCleanRedGlove(p)) continue;
        const r = hd[p];
        const g = hd[p + 1];
        const b = hd[p + 2];
        const minC = Math.min(r, g, b);
        const maxC = Math.max(r, g, b);
        const satDiff = maxC - minC;
        // Keep crisp crimson leather fingers; strip open-air silver/grey web strand cleanly past curled fingers
        if (x >= gapStartX ? (satDiff < 45 && minC > 55) : (satDiff < 34 && minC > 105)) {
          hd[p + 3] = 0;
        }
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

    this.isPortraitViewport = window.innerHeight > window.innerWidth;
    this.useMobileFrames = this.isPortraitViewport;
    this.frameIndices = Array.from({ length: TOTAL_FRAMES }, (_, i) => i + 1);
    this.totalSeqFrames = TOTAL_FRAMES;
    this.fps = PLAYBACK_FPS;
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
    this.edgeOverlapPx = 88;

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
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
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
    this.edgeOverlapPx = Math.max(48, Math.round(88 * dpr));
    this.ctx.imageSmoothingEnabled = true;
    this.ctx.imageSmoothingQuality = 'medium';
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
    const isDesktopLandscape = cw >= ch && window.innerWidth > 768;
    const bridgeW = Math.max(130, Math.round(cw * (isDesktopLandscape ? 0.22 : 0.18)));

    const bridge = document.createElement('canvas');
    bridge.width = bridgeW;
    bridge.height = ch;
    const bctx = bridge.getContext('2d');

    let sampledFromMain = false;
    if (isDesktopLandscape) {
      const tc = document.getElementById('transformCanvas');
      if (tc && tc.width > 8 && tc.height > 8) {
        try {
          const tctx = tc.getContext('2d', { alpha: false });
          const probe = tctx.getImageData(2, Math.floor(tc.height * 0.4), 1, 1).data;
          if (probe[0] > 18) {
            // 1) Base .portfolio-wrapper backdrop (including lower radial glow) matching lower-left reveal
            const wrapBg = bctx.createLinearGradient(0, 0, 0, ch);
            wrapBg.addColorStop(0, '#120306');
            wrapBg.addColorStop(0.55, '#190306');
            wrapBg.addColorStop(0.84, '#180306');
            wrapBg.addColorStop(0.94, '#160306');
            wrapBg.addColorStop(1, '#120306');
            bctx.fillStyle = wrapBg;
            bctx.fillRect(0, 0, bridgeW, ch);

            // 2) Clean studio wall & desk column from desktop #transformCanvas (x=4, zero portrait/border AA), bottom-masked like .transform-canvas
            const slice = document.createElement('canvas');
            slice.width = bridgeW;
            slice.height = ch;
            const sctx = slice.getContext('2d');
            sctx.drawImage(tc, 4, 0, 2, tc.height, 0, 0, bridgeW, ch);
            sctx.globalCompositeOperation = 'destination-in';
            const tcMask = sctx.createLinearGradient(0, 0, 0, ch);
            tcMask.addColorStop(0, 'rgba(0, 0, 0, 1)');
            tcMask.addColorStop(0.72, 'rgba(0, 0, 0, 1)');
            tcMask.addColorStop(0.88, 'rgba(0, 0, 0, 0.45)');
            tcMask.addColorStop(0.98, 'rgba(0, 0, 0, 0)');
            tcMask.addColorStop(1, 'rgba(0, 0, 0, 0)');
            sctx.fillStyle = tcMask;
            sctx.fillRect(0, 0, bridgeW, ch);

            bctx.drawImage(slice, 0, 0);

            // 3) Matching .hero-scrim vertical overlay so wall, top, and desk horizon match Main Frame 1:1
            const scrim = bctx.createLinearGradient(0, 0, 0, ch);
            scrim.addColorStop(0, 'rgba(14, 3, 5, 0.28)');
            scrim.addColorStop(0.26, 'rgba(14, 3, 5, 0)');
            scrim.addColorStop(0.64, 'rgba(16, 3, 6, 0)');
            scrim.addColorStop(0.8, 'rgba(16, 3, 6, 0.34)');
            scrim.addColorStop(0.91, 'rgba(16, 3, 6, 0.12)');
            scrim.addColorStop(1, 'rgba(16, 3, 6, 0)');
            bctx.fillStyle = scrim;
            bctx.fillRect(0, 0, bridgeW, ch);

            sampledFromMain = true;
          }
        } catch {
          sampledFromMain = false;
        }
      }
    }

    if (!sampledFromMain) {
      // Portrait-safe crimson curve calibrated directly to mobile #transformCanvas + .portfolio-wrapper glow (never samples left sleeve)
      const vertGrad = bctx.createLinearGradient(0, 0, 0, ch);
      vertGrad.addColorStop(0, '#1d0103');
      vertGrad.addColorStop(0.12, '#210103');
      vertGrad.addColorStop(0.35, '#2c0000');
      vertGrad.addColorStop(0.56, '#230103');
      vertGrad.addColorStop(0.74, '#170204');
      vertGrad.addColorStop(0.9, '#190306');
      vertGrad.addColorStop(1, '#160205');
      bctx.fillStyle = vertGrad;
      bctx.fillRect(0, 0, bridgeW, ch);
    }

    // Smooth horizontal blend strictly in the bridge zone between the two frames
    bctx.globalCompositeOperation = 'destination-in';
    const alphaRamp = bctx.createLinearGradient(0, 0, bridgeW, 0);
    alphaRamp.addColorStop(0, 'rgba(0, 0, 0, 0)');
    alphaRamp.addColorStop(0.28, 'rgba(0, 0, 0, 0.26)');
    alphaRamp.addColorStop(0.62, 'rgba(0, 0, 0, 0.72)');
    alphaRamp.addColorStop(0.88, 'rgba(0, 0, 0, 0.96)');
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
    this.isPortraitViewport = window.innerHeight > window.innerWidth;
    this.useMobileFrames = this.isPortraitViewport;
    this.phase = 'loading';
    this.loadedFrames = 0;
    this.decodedFrames = 0;
    this.decodedReady.fill(0);
    this.preloadStartMs = performance.now();
    let started = false;

    // Solid black canvas immediately at startup (no loading text or bar)
    this.ctx.fillStyle = '#000000';
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    const tryStart = () => {
      if (started || this.phase === 'done' || !this.handLoaded) return;

      const allReady = this.decodedFrames >= this.totalSeqFrames;
      const minInitial = this.useMobileFrames ? 32 : 30;
      let bufferEnough = false;
      if (this.decodedFrames >= minInitial) {
        const elapsedSec = Math.max(0.12, (performance.now() - this.preloadStartMs) / 1000);
        const rate = this.decodedFrames / elapsedSec;
        const estRemainingDl = (this.totalSeqFrames - this.decodedFrames) / Math.max(1, rate);
        const totalPlaySec = this.totalSeqFrames / this.fps;
        bufferEnough = estRemainingDl < totalPlaySec * 0.72 || this.decodedFrames >= 88;
      }

      if (allReady || bufferEnough) {
        started = true;
        this.playFromStart();
      }
    };

    // Short failsafe so intro starts promptly without showing a loading state
    setTimeout(() => {
      if (!started && this.phase !== 'done') {
        started = true;
        this.playFromStart();
      }
    }, 3600);

    // Load Hand PNG FIRST so it is always ready before mask finishes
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
    handImg.src = '/assets/images/spidey-hand.webp';

    // Load all 142 high-quality frames cleanly (9:16 mobile set for portrait screens, 16:9 for desktop)
    const frameBase = this.useMobileFrames ? '/assets/mask_frames_mobile' : '/assets/mask_frames';
    let nextSlot = 0;
    let active = 0;
    const maxConcurrent = 16;

    const markDecoded = (slot) => {
      if (this.phase === 'done') return;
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
          if (typeof img.decode === 'function') {
            img.decode().then(() => markDecoded(slot)).catch(() => markDecoded(slot));
          } else {
            markDecoded(slot);
          }
        };
        img.onerror = () => {
          this.loadedFrames++;
          active--;
          pumpFrames();
          markDecoded(slot);
        };
        img.src = `${frameBase}/frame_${padFrame(frameNum)}.webp`;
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
    document.body.classList.remove('is-web-pulling');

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
    document.body.classList.remove('is-web-pulling');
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

      // Pure black canvas under mask frames so zero box border is visible
      this.ctx.fillStyle = '#000000';
      this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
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
      const cw = this.canvas.width;
      const ch = this.canvas.height;

      // Crossfade black void cleanly into crimson backdrop while un-chopped mask dissolves via screen blend (zero feather overlap onto mask)
      this.ctx.fillStyle = '#000000';
      this.ctx.fillRect(0, 0, cw, ch);
      const bgReveal = easeInOutCubic(Math.max(0, (t - 0.18) / 0.82));
      this.clearWithBackdrop(bgReveal, false);
      this.drawMaskExitFeathered(0, t);

      if (t >= 1) {
        this.phase = 'hand-enter';
        this.phaseStart = now;
      }
      this.rafId = requestAnimationFrame(this.tick);
      return;
    }

    if (this.phase === 'hand-enter') {
      const t = Math.min(1, (now - this.phaseStart) / DURATION_HAND_ENTER);
      const moveEase = easeOutCubic(Math.min(1, t / 0.74));
      const fadeAlpha = Math.min(1, t * 2.6);

      this.clearWithBackdrop(1, false);
      const geom = this.getHandGeometry();
      const slideX = -geom.drawW * 0.84 * (1 - moveEase);
      this.ctx.save();
      this.ctx.globalAlpha = fadeAlpha;
      this.drawHand(geom, slideX);
      this.ctx.restore();

      if (t >= 1) {
        this.phase = 'web-shoot';
        this.phaseStart = now;
        this.ensureMainEdgeBridge();
      }
      this.rafId = requestAnimationFrame(this.tick);
      return;
    }

    if (this.phase === 'web-shoot') {
      const t = Math.min(1, (now - this.phaseStart) / DURATION_WEB_SHOOT);
      const eased = easeOutCubic(t);
      const cw = this.canvas.width;

      this.clearWithBackdrop(1, false);
      const geom = this.getHandGeometry();
      const tipX = geom.nozzleX + (cw - geom.nozzleX) * eased;

      this.drawHand(geom, 0);
      this.drawPhotoWeb(geom, 0, tipX);

      if (t >= 1) {
        this.phase = 'web-pull';
        this.phaseStart = now;
        document.body.classList.add('is-web-pulling');
      }
      this.rafId = requestAnimationFrame(this.tick);
      return;
    }

    if (this.phase === 'web-pull') {
      const t = Math.min(1, (now - this.phaseStart) / DURATION_WEB_PULL);
      const pullEase = easeInOutCubic(t);
      const cw = this.canvas.width;
      const ch = this.canvas.height;
      const viewW = Math.max(1, window.innerWidth);
      const dpr = cw / viewW;

      // Snap Main Frame to integer CSS px to eliminate subpixel GPU edge hairline at border
      const mainShiftPx = Math.round(viewW * (1 - pullEase));
      if (this.portfolioWrapper) {
        this.portfolioWrapper.style.transform = `translate3d(${mainShiftPx}px, 0, 0)`;
      }

      const geom = this.getHandGeometry();
      const mainLeftEdgeX = Math.round(mainShiftPx * dpr);
      const maxAllowedHandX = mainLeftEdgeX - geom.drawW * 0.78;
      const naturalExitX = -geom.drawW * 1.15 * easeInOutCubic(Math.min(1, t * 1.08));
      const handOffset = Math.min(0, Math.min(maxAllowedHandX, naturalExitX));

      this.clearWithBackdrop(1, false);

      // Pure GPU-composited transform slide backed by matched bridge + top-drawn hand & web (zero sluggish CSS mask)
      const overlapCanvasPx = Math.ceil(4 * dpr);
      const bridgeRightX = Math.min(cw, mainLeftEdgeX + overlapCanvasPx);
      const webEndX = Math.min(cw, mainLeftEdgeX + Math.ceil(2 * dpr));
      if (bridgeRightX > 2) {
        const bridge = this.ensureMainEdgeBridge();
        if (bridge) {
          this.ctx.drawImage(bridge, bridgeRightX - bridge.width, 0);
        }

        if (webEndX > 2) {
          this.ctx.save();
          this.ctx.beginPath();
          this.ctx.rect(0, 0, webEndX, ch);
          this.ctx.clip();

          this.drawHand(geom, handOffset);
          this.drawPhotoWeb(geom, handOffset, webEndX);

          this.ctx.restore();
        }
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
    const coverScale = Math.max(cw / iw, ch / ih);
    const isPortraitScreen = cw < ch;
    const isLandscapeAsset = iw > ih;
    // Prevent 3.8x over-zoom if a laptop window is resized live to mobile portrait after preloading 16:9 frames
    const scale = isPortraitScreen && isLandscapeAsset
      ? Math.min(coverScale, (cw / iw) * 1.48)
      : coverScale;
    const dw = iw * scale;
    const dh = ih * scale;
    const dx = (cw - dw) / 2;
    const dy = (ch - dh) / 2;
    return { dx, dy, dw, dh };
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
    const { dx, dy, dw, dh } = this.getMaskDrawRect(cw, ch, iw, ih);

    this.ctx.drawImage(img, dx + offsetX, dy, dw, dh);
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

      this.featheredMaskCache = maskCanvas;
    }

    const alpha = Math.max(0, 1 - easeInOutCubic(Math.min(1, progress / 0.82)));
    if (alpha <= 0.01) return;
    const zoom = 1 + 0.025 * easeInOutCubic(progress);
    const zw = this.canvas.width * zoom;
    const zh = this.canvas.height * zoom;
    this.ctx.save();
    this.ctx.globalCompositeOperation = 'screen';
    this.ctx.globalAlpha = alpha;
    this.ctx.drawImage(
      this.featheredMaskCache,
      (this.canvas.width - zw) / 2 + offsetX,
      (this.canvas.height - zh) / 2,
      zw,
      zh
    );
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
    const maxDrawW = cw < ch ? cw * 0.72 : cw * 0.74;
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
