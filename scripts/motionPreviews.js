export function startCardMotionPreview(canvas, palette, seedIndex = 0) {
  const ctx = canvas.getContext('2d');
  let rafId = null;

  const resize = () => {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(1, Math.floor(rect.height * dpr));
  };

  resize();
  window.addEventListener('resize', resize);

  const [primary, secondary] = palette;

  const draw = (time) => {
    const t = time * 0.001 + seedIndex * 1.7;
    const w = canvas.width;
    const h = canvas.height;
    const cx = w * 0.5;
    const cy = h * 0.5;

    ctx.clearRect(0, 0, w, h);

    // Subtle dark gradient backdrop
    const bg = ctx.createRadialGradient(cx, cy, 10, cx, cy, Math.max(w, h) * 0.65);
    bg.addColorStop(0, 'rgba(255, 30, 56, 0.14)');
    bg.addColorStop(1, 'rgba(4, 4, 6, 0.96)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Kinetic web rings & radial threads
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(t * 0.14);

    const rings = 4;
    for (let r = 1; r <= rings; r++) {
      const radius = (Math.min(w, h) * 0.11) * r + Math.sin(t * 2 + r) * 6;
      ctx.beginPath();
      ctx.strokeStyle = r % 2 === 0 ? secondary : primary;
      ctx.globalAlpha = 0.28;
      ctx.lineWidth = 1.5;
      for (let a = 0; a <= 8; a++) {
        const ang = (a / 8) * Math.PI * 2;
        const px = Math.cos(ang) * radius;
        const py = Math.sin(ang) * radius;
        if (a === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }

    // Diagonal light slashes echoing the Spider-Man mask intro
    for (let s = 0; s < 3; s++) {
      const offset = ((t * 140 + s * 160) % (w * 1.6)) - w * 0.8;
      ctx.beginPath();
      ctx.strokeStyle = s === 1 ? secondary : primary;
      ctx.globalAlpha = 0.48;
      ctx.lineWidth = s === 0 ? 3 : 1.5;
      ctx.moveTo(offset - 180, h * 0.45);
      ctx.lineTo(offset + 180, -h * 0.45);
      ctx.stroke();
    }

    ctx.restore();
    rafId = requestAnimationFrame(draw);
  };

  rafId = requestAnimationFrame(draw);
  return () => {
    cancelAnimationFrame(rafId);
    window.removeEventListener('resize', resize);
  };
}
