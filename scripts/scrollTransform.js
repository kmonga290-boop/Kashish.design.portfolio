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

export class ScrollTransformController {
  constructor({ section, canvas }) {
    this.section = section;
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });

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
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      this.frames[idx] = img;
      this.loaded[idx] = 1;
      if (isInitial || Math.abs(idx - this.lastDesiredIdx) <= 4) {
        this.warmDecode(idx);
        this.renderAtProgress(this.smoothProgress, true);
      }
      if (onDone) onDone();
    };
    img.onerror = () => {
      if (onDone) onDone();
    };
    img.src = `/assets/video_frames/frame_${padFrame(idx + 1)}.jpg`;
  }

  startRestSequence() {
    if (this.restStarted) return;
    this.restStarted = true;

    const order = buildProgressiveOrder(TOTAL_FRAMES).filter((i) => i !== 0);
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
    if (!source || !source.complete || !source.naturalWidth) return;

    if (!force && source === this.lastDrawnSource) return;
    this.lastDrawnSource = source;
    this.drawFullFrameCover(source, source.naturalWidth, source.naturalHeight);
  }

  drawFullFrameCover(source, sw, sh) {
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    const ctx = this.ctx;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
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
