// Small number helpers shared by the page and the model worker.
export function softmaxT(lg, temp) { // chances at a temperature (0 is shown as nearly 0; the pick is then always the top token)
  const t = Math.max(temp, 0.05); let m = -Infinity;
  for (let i = 0; i < lg.length; i++) if (lg[i] > m) m = lg[i];
  const p = new Float32Array(lg.length); let s = 0;
  for (let i = 0; i < lg.length; i++) { p[i] = Math.exp((lg[i] - m) / t); s += p[i]; }
  for (let i = 0; i < lg.length; i++) p[i] /= s;
  return p;
}
export function topk(p, k) {
  const idx = [];
  for (let i = 0; i < p.length; i++) {
    if (idx.length < k) { idx.push(i); idx.sort((a, b) => p[b] - p[a]); }
    else if (p[i] > p[idx[k - 1]]) { idx[k - 1] = i; idx.sort((a, b) => p[b] - p[a]); }
  }
  return idx.map(i => [i, p[i]]);
}
export function entropy(p) { let h = 0; for (const v of p) if (v > 1e-9) h -= v * Math.log(v); return h; }
export function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function hash(s) { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; }
export function choose(p, temp, u) { // temperature 0: always the top token; otherwise draw from the top 40
  const top = topk(p, 40); if (temp === 0) return top[0][0];
  const s = top.reduce((a, b) => a + b[1], 0); let v = u * s;
  for (const [i, q] of top) { if (v < q) return i; v -= q; }
  return top[0][0];
}
export const pct = v => v >= 0.995 ? '>99%' : v < 0.005 && v > 0 ? '<1%' : Math.round(v * 100) + '%';
export const shown = s => s.replace(/\n/g, '↵');
