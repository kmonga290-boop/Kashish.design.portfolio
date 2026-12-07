/**
 * Cleans white/black outer studio backgrounds from PNG assets via edge-BFS.
 */
function stripOuterStudioBg(img) {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const off = document.createElement('canvas');
  off.width = w;
  off.height = h;
  const octx = off.getContext('2d', { willReadFrequently: true });
  octx.drawImage(img, 0, 0, w, h);

  const imageData = octx.getImageData(0, 0, w, h);
  const data = imageData.data;

  const isOpaqueWhite = data[3] > 200 && data[0] > 224 && data[1] > 224 && data[2] > 224;
  const isOpaqueBlack = data[3] > 200 && data[0] < 24 && data[1] < 24 && data[2] < 24;

  if (isOpaqueWhite || isOpaqueBlack) {
    const visited = new Uint8Array(w * h);
    const bgMask = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);
    let head = 0;
    let tail = 0;

    const isOuterPixel = (idx) => {
      const p = idx * 4;
      const r = data[p];
      const g = data[p + 1];
      const b = data[p + 2];
      if (isOpaqueWhite) {
        return Math.min(r, g, b) > 214 && Math.max(r, g, b) - Math.min(r, g, b) < 30;
      }
      return Math.max(r, g, b) < 24;
    };

    const enqueue = (x, y) => {
      if (x < 0 || x >= w || y < 0 || y >= h) return;
      const idx = y * w + x;
      if (visited[idx]) return;
      visited[idx] = 1;
      if (isOuterPixel(idx)) {
        bgMask[idx] = 1;
        queue[tail++] = idx;
      }
    };

    for (let x = 0; x < w; x++) {
      enqueue(x, 0);
      enqueue(x, h - 1);
    }
    for (let y = 0; y < h; y++) {
      enqueue(0, y);
      enqueue(w - 1, y);
    }

    while (head < tail) {
      const idx = queue[head++];
      const x = idx % w;
      const y = (idx - x) / w;
      if (x + 1 < w) enqueue(x + 1, y);
      if (x - 1 >= 0) enqueue(x - 1, y);
      if (y + 1 < h) enqueue(x, y + 1);
      if (y - 1 >= 0) enqueue(x, y - 1);
    }

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        const p = idx * 4;
        if (bgMask[idx] === 1) {
          data[p + 3] = 0;
          continue;
        }
        const touchesBg =
          (x > 0 && bgMask[idx - 1]) ||
          (x + 1 < w && bgMask[idx + 1]) ||
          (y > 0 && bgMask[idx - w]) ||
          (y + 1 < h && bgMask[idx + w]);
        if (touchesBg) {
          if (isOpaqueWhite && Math.min(data[p], data[p + 1], data[p + 2]) > 155) {
            data[p + 3] = Math.round(data[p + 3] * 0.22);
          } else if (isOpaqueBlack && Math.max(data[p], data[p + 1], data[p + 2]) < 48) {
            data[p + 3] = Math.round(data[p + 3] * 0.22);
          }
        }
      }
    }
    octx.putImageData(imageData, 0, 0);
  }

  return off;
}

/**
 * Ambient 60FPS Crimson Atmosphere Embers & Scroll Streaks (no spider webs)
 */
function initInteractiveSpiderBgCanvas() {
  const canvas = document.getElementById('spiderBgCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');

  let w = 0;
  let h = 0;
  let dpr = 1;
  let lastScrollY = window.scrollY;
  let scrollVel = 0;

  const embers = Array.from({ length: 24 }, () => ({
    x: Math.random(),
    y: Math.random(),
    vy: -(0.00028 + Math.random() * 0.00055),
    r: 1 + Math.random() * 1.8,
    alpha: 0.22 + Math.random() * 0.36
  }));

  const resize = () => {
    dpr = 1;
    w = Math.max(1, window.innerWidth);
    h = Math.max(1, window.innerHeight);
    canvas.width = w;
    canvas.height = h;
  };

  resize();
  window.addEventListener('resize', resize);

  window.addEventListener('scroll', () => {
    const dy = window.scrollY - lastScrollY;
    lastScrollY = window.scrollY;
    scrollVel = Math.min(40, Math.max(-40, dy * 0.5));
  }, { passive: true });

  const tick = () => {
    // Skip painting while intro locks viewport, tab is hidden, or Hero covers top viewport
    if (
      document.hidden ||
      document.body.classList.contains('is-intro-locked') ||
      window.scrollY < window.innerHeight * 0.35
    ) {
      requestAnimationFrame(tick);
      return;
    }
    ctx.clearRect(0, 0, w, h);

    scrollVel *= 0.9;
    const speedMag = Math.abs(scrollVel);
    const heroFade = Math.min(1, Math.max(0.14, window.scrollY / (window.innerHeight * 1.2)));

    for (const e of embers) {
      e.y += e.vy - scrollVel * 0.00025;
      if (e.y < -0.05) e.y = 1.05;
      if (e.y > 1.05) e.y = -0.05;

      ctx.beginPath();
      ctx.fillStyle = `rgba(255, 30, 56, ${e.alpha * heroFade})`;
      ctx.arc(e.x * w, e.y * h, e.r * dpr, 0, Math.PI * 2);
      ctx.fill();
    }

    if (speedMag > 1.2) {
      const streakAlpha = Math.min(0.42, speedMag * 0.018);
      const streakLen = Math.min(180, speedMag * 6) * dpr;
      ctx.lineWidth = 1.5 * dpr;

      for (let s = 0; s < 6; s++) {
        const sx = (s % 2 === 0 ? 0.04 + s * 0.025 : 0.96 - s * 0.025) * w;
        const sy = ((s * 0.19 + (window.scrollY * 0.0007)) % 0.9) * h;
        ctx.beginPath();
        ctx.strokeStyle = `rgba(255, 30, 56, ${streakAlpha})`;
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx, sy + (scrollVel > 0 ? -streakLen : streakLen));
        ctx.stroke();
      }
    }

    requestAnimationFrame(tick);
  };

  requestAnimationFrame(tick);
}

/**
 * Controls hardware-accelerated looping playback for the high-quality character_hello _prob3 video.
 */
function initAboutHelloLoop() {
  const video = document.getElementById('aboutHelloVideo');
  if (!video) return;

  video.muted = true;
  video.loop = true;
  video.playsInline = true;

  const ensurePlay = () => {
    if (video.paused) {
      video.play().catch(() => {});
    }
  };

  if ('IntersectionObserver' in window && video.parentElement) {
    const obs = new IntersectionObserver(
      (entries) => {
        const visible = entries.some((entry) => entry.isIntersecting);
        if (visible) {
          ensurePlay();
        } else {
          video.pause();
        }
      },
      { rootMargin: '250px 0px' }
    );
    obs.observe(video.parentElement);
  } else {
    video.addEventListener('canplay', ensurePlay);
    if (video.readyState >= 2) {
      ensurePlay();
    }
  }
}

export function initSpiderAssetsAndHangers() {
  const container = document.getElementById('scrollHangers');
  const rightHanger = document.getElementById('rightHanger');
  const rightWeb = document.getElementById('rightWebLine');
  const rightCanvas = document.getElementById('rightSpiderCanvas');

  initInteractiveSpiderBgCanvas();
  initAboutHelloLoop();

  const spiderImg = new Image();
  spiderImg.src = '/assets/images/spider-emblem.webp?v=4';
  spiderImg.onload = () => {
    const cleanSpider = stripOuterStudioBg(spiderImg);

    if (rightCanvas) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      rightCanvas.width = Math.round(38 * dpr);
      rightCanvas.height = Math.round(50 * dpr);
      const rctx = rightCanvas.getContext('2d');
      rctx.clearRect(0, 0, rightCanvas.width, rightCanvas.height);
      const scale = Math.min(rightCanvas.width / cleanSpider.width, rightCanvas.height / cleanSpider.height);
      const dw = cleanSpider.width * scale;
      const dh = cleanSpider.height * scale;
      rctx.drawImage(cleanSpider, (rightCanvas.width - dw) / 2, (rightCanvas.height - dh) / 2, dw, dh);
    }

    const bgSpider = document.querySelector('[data-bg-spider]');
    if (bgSpider) {
      const w = 240;
      const h = Math.round((cleanSpider.height / cleanSpider.width) * w);
      bgSpider.width = w;
      bgSpider.height = h;
      const bctx = bgSpider.getContext('2d');
      bctx.clearRect(0, 0, w, h);
      bctx.drawImage(cleanSpider, 0, 0, w, h);

      const positionMobileSpider = () => {
        if (window.innerWidth <= 768) {
          const brands = document.getElementById('brands');
          const brandsList = document.getElementById('brandsList');
          if (brands && brandsList) {
            const centerY = brands.offsetTop + brandsList.offsetTop + brandsList.offsetHeight * 0.5;
            bgSpider.style.top = `${Math.round(centerY)}px`;
          }
        } else {
          bgSpider.style.top = '';
        }
      };

      positionMobileSpider();
      window.addEventListener('resize', positionMobileSpider);
      document.fonts?.ready?.then(positionMobileSpider);
    }

    const ctaSpider = document.querySelector('[data-cta-spider]');
    if (ctaSpider) {
      const w = 440;
      const h = Math.round((cleanSpider.height / cleanSpider.width) * w);
      ctaSpider.width = w;
      ctaSpider.height = h;
      const cctx = ctaSpider.getContext('2d');
      cctx.clearRect(0, 0, w, h);
      cctx.drawImage(cleanSpider, 0, 0, w, h);
    }
  };

  if (!container) return;
  let targetY = 0;
  let currentY = 0;

  const onScroll = () => {
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    targetY = Math.min(1, Math.max(0, window.scrollY / maxScroll));
    container.classList.toggle('is-visible', window.scrollY > 100);
  };

  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  const animate = () => {
    if (window.innerWidth > 768 && !document.hidden) {
      const diff = targetY - currentY;
      if (Math.abs(diff) > 0.0005) {
        currentY += diff * 0.12;
        const vh = window.innerHeight;
        const rightLen = Math.round(44 + currentY * (vh * 0.56));
        if (rightWeb) rightWeb.style.height = `${rightLen}px`;

        const vel = diff * 28;
        if (rightHanger) rightHanger.style.transform = `translate3d(0, 0, 0) rotate(${(vel * 0.65).toFixed(2)}deg)`;
      }
    }
    requestAnimationFrame(animate);
  };
  requestAnimationFrame(animate);
}
