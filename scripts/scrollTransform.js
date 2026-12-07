const DESKTOP_FRAMES = 121;
const MOBILE_FRAMES = 121;

function padFrame(num) {
  return String(num).padStart(4, '0');
}

function buildProgressiveOrder(count) {
  const order = [];
  const seen = new Uint8Array(count);

  const push = (idx) => {
    if (idx >= 0 && idx < count && !seen[idx]) {
      seen[idx] = 1;
      order.push(idx);
    }
  };

  push(0);
  push(count - 1);

  let step = Math.max(1, Math.floor(count / 2));
  while (step >= 1) {
    for (let i = 0; i < count; i += step) {
      push(i);
    }
    if (step === 1) break;
    step = Math.max(1, Math.floor(step / 2));
  }
  return order;
}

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

export class ScrollTransformController {
  constructor({ section, canvas }) {
    this.section = section;
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.useMobileFrames = window.innerWidth <= 768 || window.innerHeight > window.innerWidth;
    this.totalFrames = this.useMobileFrames ? MOBILE_FRAMES : DESKTOP_FRAMES;
    this.frameBase = this.useMobileFrames ? '/assets/video_frames_mobile' : '/assets/video_frames';

    this.frames = new Array(this.totalFrames).fill(null);
    this.loaded = new Uint8Array(this.totalFrames);
    this.decodedSet = new Set();
    this.restStarted = false;

    this.sectionTop = 0;
    this.scrollable = 1;
    this.portraitBackdrop = null;
    this.portraitFeatherCache = null;

    this.targetProgress = 0;
    this.smoothProgress = 0;
    this.lastDesiredIdx = 0;
    this.lastDrawnSource = null;
    this.lastTickMs = performance.now();

    this.handleResize = this.handleResize.bind(this);
    this.handleScroll = this.handleScroll.bind(this);
    this.tick = this.tick.bind(this);
  }

  init() {
    this.handleResize();
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('scroll', this.handleScroll, { passive: true });

    // Load frame 1 cleanly for immediate sharp render; defer 121-frame sequence until intro finishes
    this.loadSingleFrame(0, true);
    setTimeout(() => this.startRestSequence(), 14000);

    this.handleScroll();
    this.renderAtProgress(0, true);
    this.lastTickMs = performance.now();
    requestAnimationFrame(this.tick);
  }

  loadSingleFrame(idx, isInitial = false, onDone = null) {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      const finalize = () => {
        this.frames[idx] = img;
        this.loaded[idx] = 1;
        this.decodedSet.add(idx);
        if (isInitial || Math.abs(idx - this.lastDesiredIdx) <= 4) {
          this.renderAtProgress(this.smoothProgress, true);
        }
        if (onDone) onDone();
      };
      if (typeof img.decode === 'function') {
        img.decode().then(finalize).catch(finalize);
      } else {
        finalize();
      }
    };
    img.onerror = () => {
      if (onDone) onDone();
    };
    img.src = `${this.frameBase}/frame_${padFrame(idx + 1)}.webp?v=20261207j`;
  }

  startRestSequence() {
    if (this.restStarted) return;
    this.restStarted = true;

    const order = buildProgressiveOrder(this.totalFrames).filter((i) => i !== 0);
    let cursor = 0;
    const maxConcurrent = 10;
    let active = 0;

    const pump = () => {
      while (active < maxConcurrent && cursor < order.length) {
        const idx = order[cursor++];
        if (this.loaded[idx]) continue;
        active++;
        this.loadSingleFrame(idx, false, () => {
          active--;
          pump();
        });
      }
    };

    pump();
  }

  warmDecode(idx) {
    if (idx < 0 || idx >= this.totalFrames || !this.loaded[idx] || this.decodedSet.has(idx)) {
      return;
    }
    const img = this.frames[idx];
    if (!img || typeof img.decode !== 'function') return;
    this.decodedSet.add(idx);
    img.decode().catch(() => {});
  }

  warmLookahead(centerIdx) {
    for (let offset = 0; offset <= 4; offset++) {
      this.warmDecode(centerIdx + offset);
      if (offset > 0) this.warmDecode(centerIdx - offset);
    }
  }

  buildPortraitCaches(cw, ch) {
    const bgCanvas = document.createElement('canvas');
    bgCanvas.width = cw;
    bgCanvas.height = ch;
    const bgCtx = bgCanvas.getContext('2d', { alpha: false });
    const bgGrad = bgCtx.createLinearGradient(0, 0, 0, ch);
    bgGrad.addColorStop(0, '#200103');
    bgGrad.addColorStop(0.35, '#2b0103');
    bgGrad.addColorStop(0.75, '#170205');
    bgGrad.addColorStop(1, '#0c0204');
    bgCtx.fillStyle = bgGrad;
    bgCtx.fillRect(0, 0, cw, ch);
    this.portraitBackdrop = bgCanvas;

    const dy = Math.round(ch * 0.25);
    const dh = Math.max(2, Math.round((cw / 16) * 9 * 1.54));

    // Offscreen alpha-feathered frame buffer eliminates any horizontal edge/step at bottom of desk
    const frameBuf = document.createElement('canvas');
    frameBuf.width = cw;
    frameBuf.height = dh;

    const alphaMask = document.createElement('canvas');
    alphaMask.width = cw;
    alphaMask.height = dh;
    const aCtx = alphaMask.getContext('2d');
    const aGrad = aCtx.createLinearGradient(0, 0, 0, dh);
    aGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
    aGrad.addColorStop(0.11, 'rgba(0, 0, 0, 0.55)');
    aGrad.addColorStop(0.22, 'rgba(0, 0, 0, 1)');
    aGrad.addColorStop(0.60, 'rgba(0, 0, 0, 1)');
    aGrad.addColorStop(0.74, 'rgba(0, 0, 0, 0.72)');
    aGrad.addColorStop(0.87, 'rgba(0, 0, 0, 0.34)');
    aGrad.addColorStop(0.95, 'rgba(0, 0, 0, 0.1)');
    aGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    aCtx.fillStyle = aGrad;
    aCtx.fillRect(0, 0, cw, dh);

    this.portraitFeatherCache = {
      frameBuf,
      frameCtx: frameBuf.getContext('2d'),
      alphaMask,
      dy,
      dh
    };
  }

  handleResize() {
    const parent = this.canvas?.parentElement;
    if (!parent) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const rect = parent.getBoundingClientRect();
    const nextW = Math.max(1, Math.floor(rect.width * dpr));
    const nextH = Math.max(1, Math.floor(rect.height * dpr));

    if (this.section) {
      const secRect = this.section.getBoundingClientRect();
      this.sectionTop = secRect.top + window.scrollY;
      this.scrollable = Math.max(1, this.section.offsetHeight - window.innerHeight);
    }

    if (
      this.lastDrawnSource &&
      nextW === this.canvas.width &&
      Math.abs(nextH - this.canvas.height) < Math.round(90 * dpr)
    ) {
      return;
    }
    this.canvas.width = nextW;
    this.canvas.height = nextH;
    this.ctx.imageSmoothingEnabled = true;
    this.ctx.imageSmoothingQuality = 'high';
    if (nextW < nextH) {
      this.buildPortraitCaches(nextW, nextH);
    } else {
      this.portraitBackdrop = null;
      this.portraitFeatherCache = null;
    }
    this.lastDrawnSource = null;
    this.renderAtProgress(this.smoothProgress, true);
  }

  handleScroll() {
    if (!this.section) return;
    const raw = (window.scrollY - this.sectionTop) / Math.max(1, this.scrollable);
    this.targetProgress = Math.min(1, Math.max(0, raw));
  }

  getTargetIndex(progress) {
    return Math.min(this.totalFrames - 1, Math.max(0, Math.round(progress * (this.totalFrames - 1))));
  }

  findBestFrameIdx(desiredIdx) {
    if (this.loaded[desiredIdx]) return desiredIdx;

    for (let offset = 1; offset < this.totalFrames; offset++) {
      const f = desiredIdx + offset;
      if (f < this.totalFrames && this.loaded[f]) return f;
      const b = desiredIdx - offset;
      if (b >= 0 && this.loaded[b]) return b;
    }
    return -1;
  }

  tick(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTickMs) / 1000));
    this.lastTickMs = now;

    const diff = this.targetProgress - this.smoothProgress;
    if (Math.abs(diff) > 0.0002) {
      const rate = this.useMobileFrames ? 20 : 14;
      const alpha = 1 - Math.exp(-dt * rate);
      this.smoothProgress += Math.abs(diff) < 0.002 ? diff : diff * alpha;
      this.renderAtProgress(this.smoothProgress, false);
    }

    requestAnimationFrame(this.tick);
  }

  renderAtProgress(progress, force = false) {
    const desiredIdx = this.getTargetIndex(progress);
    const desiredChanged = desiredIdx !== this.lastDesiredIdx;
    this.lastDesiredIdx = desiredIdx;

    if (desiredChanged || force) {
      this.warmLookahead(desiredIdx);
    }

    const bestIdx = this.findBestFrameIdx(desiredIdx);
    if (bestIdx === -1) return;

    const source = this.frames[bestIdx];
    if (!isSourceReady(source)) return;

    if (!force && source === this.lastDrawnSource) return;
    this.lastDrawnSource = source;
    const { w: sw, h: sh } = getSourceSize(source);
    this.drawFullFrameCover(source, sw, sh);
  }

  drawFullFrameCover(source, sw, sh) {
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    const ctx = this.ctx;
    const isPortrait = cw < ch;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'medium';

    if (isPortrait) {
      if (!this.portraitBackdrop || !this.portraitFeatherCache) {
        this.buildPortraitCaches(cw, ch);
      }
      const { frameBuf, frameCtx, alphaMask, dy, dh } = this.portraitFeatherCache;
      const scale = Math.min(Math.max(cw / sw, ch / sh), (cw / sw) * 1.54);
      const dw = sw * scale;
      const dx = (cw - dw) * 0.5;

      frameCtx.globalCompositeOperation = 'source-over';
      frameCtx.clearRect(0, 0, cw, dh);
      frameCtx.imageSmoothingEnabled = true;
      frameCtx.imageSmoothingQuality = 'medium';
      frameCtx.drawImage(source, dx, 0, dw, dh);
      frameCtx.globalCompositeOperation = 'destination-in';
      frameCtx.drawImage(alphaMask, 0, 0);
      frameCtx.globalCompositeOperation = 'source-over';

      ctx.drawImage(this.portraitBackdrop, 0, 0);
      ctx.drawImage(frameBuf, 0, dy);
      return;
    }

    ctx.fillStyle = '#0d0305';
    ctx.fillRect(0, 0, cw, ch);

    const scale = Math.max(cw / sw, ch / sh) * 1.004;
    const dw = sw * scale;
    const dh = sh * scale;
    const dx = (cw - dw) * 0.5;
    const dy = (ch - dh) * 0.24;

    ctx.drawImage(source, dx, dy, dw, dh);
  }
}
