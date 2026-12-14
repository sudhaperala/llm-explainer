import { useEffect, useRef } from 'react';
import { pct, shown } from './math.js';

export const RM = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const NODE_COLORS = [[124, 156, 255], [177, 140, 255], [95, 216, 242], [63, 211, 155], [255, 111, 168], [242, 183, 64]];

// Runs draw(t, ctx, canvas) every frame until it returns false or the component goes away.
function useLoop(ref, draw, deps) {
  useEffect(() => {
    const cv = ref.current; if (!cv) return;
    const g = cv.getContext('2d'); let id = 0; const t0 = performance.now();
    const f = now => { if (draw((now - t0) / 1000, g, cv) === false) return; if (!RM) id = requestAnimationFrame(f); };
    id = requestAnimationFrame(f);
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

// Background: a living network of glowing nodes, with signals running along the links.
export function Background() {
  const ref = useRef();
  useEffect(() => {
    const cv = ref.current, g = cv.getContext('2d'); let W, H, id = 0, dpr = Math.min(devicePixelRatio || 1, 2);
    const mouse = { x: -1e4, y: -1e4 };
    const size = () => { W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0); };
    size();
    const N = Math.round(Math.min(220, Math.max(90, (W * H) / 9000)));
    const pts = Array.from({ length: N }, (_, i) => ({ x: Math.random() * W, y: Math.random() * H, vx: (Math.random() - .5) * 0.35, vy: (Math.random() - .5) * 0.35, c: NODE_COLORS[i % NODE_COLORS.length], r: 1.6 + Math.random() * 2.6, ph: Math.random() * 6.28 }));
    const pulses = [];
    const onMove = e => { mouse.x = e.clientX; mouse.y = e.clientY; };
    addEventListener('resize', size); addEventListener('pointermove', onMove);
    const LINK = 150;
    const draw = now => {
      const t = now / 1000; g.clearRect(0, 0, W, H);
      for (const p of pts) {
        p.x += p.vx; p.y += p.vy;
        if (p.x < 0 || p.x > W) p.vx *= -1; if (p.y < 0 || p.y > H) p.vy *= -1;
        const dx = p.x - mouse.x, dy = p.y - mouse.y, d = Math.hypot(dx, dy);
        if (d < 140 && d > 1) { p.x += dx / d * 1.2; p.y += dy / d * 1.2; }
      }
      g.lineWidth = 1;
      for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) {
        const a = pts[i], b = pts[j], dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy;
        if (d2 < LINK * LINK) {
          const k = 1 - Math.sqrt(d2) / LINK, [r, gg, bb] = a.c;
          g.strokeStyle = `rgba(${r},${gg},${bb},${(0.22 * k).toFixed(3)})`;
          g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
          if (pulses.length < 40 && Math.random() < 0.0009) pulses.push({ a, b, s: 0, v: 0.008 + Math.random() * 0.012 });
        }
      }
      g.globalCompositeOperation = 'lighter';
      for (let i = pulses.length - 1; i >= 0; i--) {
        const q = pulses[i]; q.s += q.v; if (q.s >= 1) { pulses.splice(i, 1); continue; }
        const x = q.a.x + (q.b.x - q.a.x) * q.s, y = q.a.y + (q.b.y - q.a.y) * q.s, [r, gg, bb] = q.a.c;
        const gr = g.createRadialGradient(x, y, 0, x, y, 10); gr.addColorStop(0, `rgba(${r},${gg},${bb},.95)`); gr.addColorStop(1, `rgba(${r},${gg},${bb},0)`);
        g.fillStyle = gr; g.fillRect(x - 10, y - 10, 20, 20);
      }
      for (const p of pts) {
        const [r, gg, bb] = p.c, tw = 0.65 + 0.35 * Math.sin(t * 2 + p.ph), rad = p.r * 4;
        const gr = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, rad); gr.addColorStop(0, `rgba(${r},${gg},${bb},${(0.55 * tw).toFixed(3)})`); gr.addColorStop(1, `rgba(${r},${gg},${bb},0)`);
        g.fillStyle = gr; g.fillRect(p.x - rad, p.y - rad, rad * 2, rad * 2);
        g.fillStyle = `rgba(${r},${gg},${bb},${(0.9 * tw).toFixed(3)})`; g.beginPath(); g.arc(p.x, p.y, p.r, 0, 6.283); g.fill();
      }
      g.globalCompositeOperation = 'source-over';
      if (!RM) id = requestAnimationFrame(draw);
    };
    id = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(id); removeEventListener('resize', size); removeEventListener('pointermove', onMove); };
  }, []);
  return <canvas ref={ref} className="bgcanvas" aria-hidden="true" />;
}

// Step 2: every layer, bottom to top, one column per question token. Click a layer to inspect it.
export function Tower({ run, layer, setLayer, speed, qTexts }) {
  const ref = useRef();
  const tower = run.inside.tower, NL = tower.length, n = qTexts.length;
  useLoop(ref, (t, g, cv) => {
    const W = cv.width, Hh = cv.height, left = 54, top = 20, bottom = 80, cw = (W - left - 16) / n, ch = (Hh - top - bottom) / NL;
    if (!cv._parts) cv._parts = Array.from({ length: 90 }, (_, i) => ({ j: i % n, y: Math.random(), v: 0.15 + Math.random() * 0.35, c: NODE_COLORS[i % 4] }));
    g.clearRect(0, 0, W, Hh); const wave = (t * 0.45 * speed) % 1.25;
    for (let l = 0; l < NL; l++) {
      const y = top + (NL - 1 - l) * ch, near = Math.max(0, 1 - Math.abs(wave * NL - l) / 3);
      for (let j = 0; j < n; j++) {
        const v = tower[l][j], a = 0.08 + 0.72 * v + 0.25 * near;
        g.fillStyle = `rgba(${Math.round(124 + 53 * v)},${Math.round(156 - 16 * v)},255,${Math.min(1, a).toFixed(3)})`;
        rr(g, left + j * cw + 2, y + 2, cw - 4, ch - 4, 3); g.fill();
      }
      if (l === layer) { g.strokeStyle = '#f4f2ff'; g.lineWidth = 2.5; rr(g, left - 2, y, W - left - 14, ch, 4); g.stroke(); }
      if (l === 0 || (l + 1) % 5 === 0 || l === layer) { g.fillStyle = l === layer ? '#f4f2ff' : '#9d97c4'; g.font = '700 15px Plus Jakarta Sans, sans-serif'; g.textAlign = 'right'; g.fillText(String(l + 1), left - 10, y + ch / 2 + 5); }
    }
    g.globalCompositeOperation = 'lighter';
    for (const p of cv._parts) {
      p.y += p.v * 0.012 * speed; if (p.y > 1) { p.y = 0; p.j = Math.floor(Math.random() * n); }
      const x = left + p.j * cw + cw / 2, y = top + (1 - p.y) * NL * ch, [r, gg, bb] = p.c;
      const gr = g.createRadialGradient(x, y, 0, x, y, 10); gr.addColorStop(0, `rgba(${r},${gg},${bb},.95)`); gr.addColorStop(1, `rgba(${r},${gg},${bb},0)`); g.fillStyle = gr; g.fillRect(x - 10, y - 10, 20, 20);
    }
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#cfcaf0'; g.font = '600 15px ui-monospace, Consolas, monospace'; g.textAlign = 'right';
    qTexts.forEach((s, j) => { g.save(); g.translate(left + j * cw + cw / 2 + 5, Hh - bottom + 12); g.rotate(-Math.PI / 3); g.fillText(s.trim().slice(0, 9), 0, 0); g.restore(); });
  }, [run, layer, speed]);
  const click = e => {
    const cv = ref.current, b = cv.getBoundingClientRect(), Hh = cv.height, top = 20, ch = (Hh - top - 80) / NL;
    const l = NL - 1 - Math.floor(((e.clientY - b.top) * Hh / b.height - top) / ch); if (l >= 0 && l < NL) setLayer(l);
  };
  return <canvas ref={ref} className="cv tall" width="600" height="780" style={{ cursor: 'pointer' }} onClick={click} aria-label={`All ${NL} layers`} />;
}

// Step 3: the same "what matters" shares as a glowing ring.
export function Ring({ imp, speed }) {
  const ref = useRef();
  useLoop(ref, (t, g, cv) => {
    const W = cv.width, c = W / 2, R = 230, r0 = 140, mx = Math.max(...imp.map(o => o.share)), best = imp.find(o => o.share === mx);
    const k = RM ? 1 : Math.min(1, t * 0.8 * speed), e = 1 - Math.pow(1 - k, 3); g.clearRect(0, 0, W, W); let a = -Math.PI / 2;
    imp.forEach(o => {
      const sw = o.share * Math.PI * 2 * e, isB = o === best;
      g.beginPath(); g.arc(c, c, isB ? R + 12 : R, a, a + sw); g.arc(c, c, r0, a + sw, a, true); g.closePath();
      g.fillStyle = isB ? '#b18cff' : `rgba(177,140,255,${(0.18 + 0.5 * o.share / mx).toFixed(2)})`;
      if (isB) { g.shadowColor = '#b18cff'; g.shadowBlur = 30; } g.fill(); g.shadowBlur = 0; g.strokeStyle = '#08071a'; g.lineWidth = 3; g.stroke();
      if (o.share > 0.06 && k === 1) { const m = a + sw / 2; g.fillStyle = isB ? '#0b0a1c' : '#f4f2ff'; g.font = '800 20px Plus Jakarta Sans, sans-serif'; g.textAlign = 'center'; g.fillText(o.text.slice(0, 10), c + Math.cos(m) * (R + r0) / 2, c + Math.sin(m) * (R + r0) / 2 + 7); }
      a += sw;
    });
    g.textAlign = 'center'; g.fillStyle = '#d4bfff'; g.font = '800 64px Plus Jakarta Sans, sans-serif'; g.fillText(Math.round(best.share * 100 * e) + '%', c, c + 10);
    g.fillStyle = '#cfcaf0'; g.font = '700 22px Plus Jakarta Sans, sans-serif'; g.fillText('"' + best.text.slice(0, 14) + '"', c, c + 50);
    return k < 1;
  }, [imp, speed]);
  return <canvas ref={ref} className="cv" width="600" height="600" aria-label="Share of each word" />;
}

// Step 4: every token in the vocabulary as a dot; the likely ones glow near the centre.
export function Galaxy({ focus, speed }) {
  const ref = useRef(); const off = useRef(null);
  useLoop(ref, (t, g, cv) => {
    const W = cv.width, c = W / 2, N = focus.sorted.length, top = focus.top;
    if (!off.current || off.current.key !== focus) {
      const o = document.createElement('canvas'); o.width = o.height = W; const og = o.getContext('2d'), GA = Math.PI * (3 - Math.sqrt(5));
      for (let rank = 12; rank < N; rank++) {
        const rad = 60 + (W / 2 - 72) * Math.sqrt((rank - 11) / N), th = rank * GA, x = c + rad * Math.cos(th), y = c + rad * Math.sin(th);
        const a = Math.max(0.05, Math.min(1, (Math.log(focus.sorted[rank] + 1e-12) + 18) / 18));
        og.fillStyle = rank % 7 === 0 ? `rgba(177,140,255,${a.toFixed(3)})` : rank % 11 === 0 ? `rgba(95,216,242,${a.toFixed(3)})` : `rgba(124,156,255,${a.toFixed(3)})`; og.fillRect(x, y, 1.6, 1.6);
      }
      off.current = { key: focus, o };
    }
    const k = RM ? 1 : Math.min(1, t * 0.7 * speed); g.clearRect(0, 0, W, W); g.globalAlpha = k; g.drawImage(off.current.o, 0, 0); g.globalAlpha = 1;
    top.forEach((tk, i) => {
      let x = c, y = c; if (i > 0) { const th = -Math.PI / 2 + (i - 1) * 2 * Math.PI / 11, rad = i % 2 ? 118 : 178; x = c + rad * Math.cos(th); y = c + rad * Math.sin(th); }
      const rad = (7 + 46 * Math.sqrt(tk.q)) * k * (1 + 0.06 * Math.sin(t * 3 + i)), gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, i === 0 ? 'rgba(63,211,155,.95)' : 'rgba(179,196,255,.85)'); gr.addColorStop(1, 'rgba(124,156,255,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
      if (i < 8 && k === 1) { g.fillStyle = '#f4f2ff'; g.font = `700 ${i === 0 ? 22 : 16}px ui-monospace, Consolas, monospace`; g.textAlign = 'center'; g.fillText(`${shown(tk.text).trim() || '·'} ${pct(tk.q)}`, x, y + 6); }
    });
  }, [focus, speed]);
  return <canvas ref={ref} className="cv" width="600" height="600" aria-label="Every token's chance" />;
}
