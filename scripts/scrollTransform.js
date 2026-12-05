const TOTAL_FRAMES = 121;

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

async function decodeScrollBitmap(img, targetMaxW) {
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

export class ScrollTransformController {
  constructor({ section, canvas }) {
    this.section = section;
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.isCompactDevice = window.innerWidth <= 1024 || window.matchMedia?.('(pointer: coarse)')?.matches;

    this.frames = new Array(TOTAL_FRAMES).fill(null);
    this.loaded = new Uint8Array(TOTAL_FRAMES);
    this.decodedSet = new Set();
    this.restStarted = false;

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
    const targetMaxW = this.isCompactDevice
      ? Math.min(1280, Math.max(720, Math.round(this.canvas.width * 1.4)))
      : 0;
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      decodeScrollBitmap(img, targetMaxW)
        .then((src) => {
          this.frames[idx] = src;
          this.loaded[idx] = 1;
          this.decodedSet.add(idx);
          if (isInitial || Math.abs(idx - this.lastDesiredIdx) <= 4) {
            this.renderAtProgress(this.smoothProgress, true);
          }
          if (onDone) onDone();
        })
        .catch(() => {
          this.frames[idx] = img;
          this.loaded[idx] = 1;
          if (isInitial || Math.abs(idx - this.lastDesiredIdx) <= 4) {
            this.renderAtProgress(this.smoothProgress, true);
          }
          if (onDone) onDone();
        });
    };
    img.onerror = () => {
      if (onDone) onDone();
    };
    img.src = `/assets/video_frames/frame_${padFrame(idx + 1)}.jpg`;
  }

  startRestSequence() {
    if (this.restStarted) return;
    this.restStarted = true;

    const order = buildProgressiveOrder(TOTAL_FRAMES).filter((i) => {
      if (i === 0) return false;
      return !this.isCompactDevice || i % 2 === 0 || i === TOTAL_FRAMES - 1;
    });
    let cursor = 0;
    const maxConcurrent = 4;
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
    if (idx < 0 || idx >= TOTAL_FRAMES || !this.loaded[idx] || this.decodedSet.has(idx)) {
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

  handleResize() {
    const parent = this.canvas?.parentElement;
    if (!parent) return;
    const dpr = Math.min(window.devicePixelRatio || 1, window.innerWidth < 768 ? 1.5 : 2);
    const rect = parent.getBoundingClientRect();
    const nextW = Math.max(1, Math.floor(rect.width * dpr));
    const nextH = Math.max(1, Math.floor(rect.height * dpr));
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
    this.lastDrawnSource = null;
    this.renderAtProgress(this.smoothProgress, true);
  }

  handleScroll() {
    if (!this.section) return;
    const rect = this.section.getBoundingClientRect();
    const scrollable = Math.max(1, this.section.offsetHeight - window.innerHeight);
    const raw = -rect.top / scrollable;
    this.targetProgress = Math.min(1, Math.max(0, raw));
  }

  getTargetIndex(progress) {
    return Math.min(TOTAL_FRAMES - 1, Math.max(0, Math.round(progress * (TOTAL_FRAMES - 1))));
  }

  findBestFrameIdx(desiredIdx) {
    if (this.loaded[desiredIdx]) return desiredIdx;

    for (let offset = 1; offset < TOTAL_FRAMES; offset++) {
      const f = desiredIdx + offset;
      if (f < TOTAL_FRAMES && this.loaded[f]) return f;
      const b = desiredIdx - offset;
      if (b >= 0 && this.loaded[b]) return b;
    }
    return -1;
  }

  tick(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTickMs) / 1000));
    this.lastTickMs = now;

    const diff = this.targetProgress - this.smoothProgress;
    if (Math.abs(diff) > 0.00025) {
      const alpha = 1 - Math.exp(-dt * 9.5);
      this.smoothProgress += diff * alpha;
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
    ctx.imageSmoothingQuality = this.isCompactDevice ? 'medium' : 'high';

    if (isPortrait) {
      const bgGrad = ctx.createLinearGradient(0, 0, 0, ch);
      bgGrad.addColorStop(0, '#200103');
      bgGrad.addColorStop(0.35, '#2b0103');
      bgGrad.addColorStop(0.75, '#170205');
      bgGrad.addColorStop(1, '#0c0204');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, cw, ch);

      const coverScale = Math.max(cw / sw, ch / sh);
      const scale = Math.min(coverScale, (cw / sw) * 1.56);
      const dw = sw * scale;
      const dh = sh * scale;
      const dx = (cw - dw) * 0.5;
      const dy = Math.round(ch * 0.23);

      ctx.drawImage(source, dx, dy, dw, dh);

      const topFeather = Math.max(26, dh * 0.16);
      const topGrad = ctx.createLinearGradient(0, dy, 0, dy + topFeather);
      topGrad.addColorStop(0, '#240103');
      topGrad.addColorStop(1, 'rgba(36, 1, 3, 0)');
      ctx.fillStyle = topGrad;
      ctx.fillRect(0, dy - 2, cw, topFeather + 2);

      const botFeather = Math.max(32, dh * 0.2);
      const botGrad = ctx.createLinearGradient(0, dy + dh - botFeather, 0, dy + dh);
      botGrad.addColorStop(0, 'rgba(20, 2, 5, 0)');
      botGrad.addColorStop(1, '#140205');
      ctx.fillStyle = botGrad;
      ctx.fillRect(0, dy + dh - botFeather, cw, botFeather + 2);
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
