import { useEffect, useMemo, useRef, useState } from 'react';
import { RM } from '../canvases.jsx';
import { dot } from './agent.js';

// ---------- The data flow: every part of RAG as a box, with data moving along the pipes ----------
const N = { // x, y, label, icon, kind (ai = chat model, emb = meaning model, code = plain rules, data = stored data), step it opens
  docs: [70, 50, 'Documents', '📄', 'data', 0], chunk: [200, 50, 'Chunk', '✂', 'code', 1], embed: [330, 50, 'Embed', '🧬', 'emb', 2], store: [470, 50, 'Vector store', '🗄', 'data', 3],
  question: [62, 158, 'Question', '💬', 'data', 4], plan: [180, 158, 'Plan', '🧭', 'ai', 4], search: [300, 158, 'Search', '🔎', 'emb', 5], grade: [420, 158, 'Grade', '⚖', 'code', 5],
  augment: [540, 158, 'Augment', '📎', 'code', 6], generate: [660, 158, 'Generate', '✍', 'ai', 7], verify: [780, 158, 'Verify', '✔', 'code', 8], answer: [905, 158, 'Answer', '📨', 'data', 8],
};
const W = 100, H = 52;
const KIND = { ai: ['#b18cff', 'AI'], emb: ['#5fd8f2', 'MEANING'], code: ['#f2b740', 'RULE'], data: ['#8f89c0', ''] };
const side = (a, b) => { const [ax, ay] = N[a], [bx, by] = N[b]; return ay === by ? `M${ax + W / 2},${ay} L${bx - W / 2},${by}` : null; };
const EDGES = [
  ['docs', 'chunk'], ['chunk', 'embed'], ['embed', 'store'],
  ['store', 'search', 'M470,76 C470,112 300,104 300,132'],
  ['question', 'plan'], ['plan', 'search'], ['search', 'grade'], ['grade', 'augment'], ['augment', 'generate'], ['generate', 'verify'], ['verify', 'answer'],
  ['grade', 'plan', 'M420,184 C420,224 180,224 180,184', 'retry'],
  ['verify', 'generate', 'M780,184 C780,224 660,224 660,184', 'regen'],
  ['grade', 'answer', 'M420,132 C470,96 860,96 905,132', 'handover'],
];
export const STAGE_STEP = { question: 4, plan: 4, search: 5, grade: 5, augment: 6, generate: 7, verify: 8, answer: 8 };

export function Flow({ index, run, step, setStep, scene = null }) { // scene: the indexing step the movie is showing (0-3), or null
  const reached = new Set(run?.reached || []), live = run && !run.final;
  const idx = index?.status;
  const status = k => {
    if (scene !== null && k in { docs: 1, chunk: 1, embed: 1, store: 1 }) { const st = N[k][5]; return st < scene ? 'done' : st === scene ? 'active' : 'idle'; }
    if (k in { docs: 1, chunk: 1 }) return idx ? 'done' : 'active';
    if (k === 'embed') return idx === 'ready' ? 'done' : 'active';
    if (k === 'store') return idx === 'ready' ? 'done' : 'idle';
    if (!run) return 'idle';
    if (k === 'answer') return run.final ? 'done' : 'idle';
    if (k === run.stage && live) return 'active';
    return reached.has(k) ? 'done' : 'idle';
  };
  const sub = {
    docs: '4 help pages', chunk: index ? `${index.n} pieces` : '…', embed: idx === 'ready' ? '384 numbers each' : 'working…', store: idx === 'ready' ? `${index.n} vectors` : '…',
    question: run ? 'from you' : 'waiting', plan: !run ? '' : run.plan?.queries ? `${run.plan.queries.length + (run.plan.retry ? 1 : 0)} ${run.plan.queries.length + (run.plan.retry ? 1 : 0) > 1 ? 'queries' : 'query'}` : run.stage === 'plan' ? 'thinking…' : '',
    search: run?.searches?.length ? `best ${Math.max(...run.searches.map(s => s.res[0].score)).toFixed(2)}` : '', grade: run?.searches?.length && reached.has('grade') ? `${(run.kept?.length ?? run.searches.flatMap(s => s.kept).length)} kept` : '',
    augment: run?.prompt ? (run.prompt.len ? `${run.prompt.len} tokens` : `${run.prompt.kept.length} pieces`) : '', generate: run?.gen ? (run.gen.done ? `${run.gen.outLen} tokens` : 'writing…') : '',
    verify: run?.verify ? `${run.verify.checks.filter(c => c.ok).length}/${run.verify.checks.length} checks` : '', answer: run?.final ? (run.final.by === 'rule' ? 'handed over' : 'with source') : '',
  };
  const edgeOn = ([a, b, , kind]) => {
    if (kind === 'retry') return run?.retried ? (run.stage === 'plan' && live ? 'active' : 'done') : 'idle';
    if (kind === 'regen') return run?.regen ? (run.stage === 'generate' && live ? 'active' : 'done') : 'idle';
    if (kind === 'handover') return run?.final?.by === 'rule' ? 'done' : 'idle';
    const sa = status(a), sb = status(b);
    if (a === 'grade' && b === 'augment' && run?.final?.by === 'rule') return 'idle';
    if (sb === 'active' && sa !== 'idle') return 'active';
    if (a === 'store' && b === 'search') return status('search') === 'active' ? 'active' : status('search') === 'done' ? 'done' : 'idle';
    return sa === 'done' && sb === 'done' ? 'done' : 'idle';
  };
  return <div className="flow">
    <svg viewBox="0 0 1000 244" role="img" aria-label="How the data moves through RAG">
      <defs>
        <linearGradient id="pipe" x1="0" x2="1"><stop offset="0" stopColor="#7c9cff" /><stop offset="1" stopColor="#5fd8f2" /></linearGradient>
        <filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="4" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
      </defs>
      <text x="14" y="14" className="lane">INDEXING · done once, before any question</text>
      <text x="14" y="118" className="lane">AGENT LOOP · for every question</text>
      {EDGES.map((e, k) => {
        const d = e[2] || side(e[0], e[1]), on = edgeOn(e), kind = e[3];
        const col = kind === 'retry' || kind === 'regen' ? '#f2b740' : kind === 'handover' ? '#ff6fa8' : 'url(#pipe)';
        return <g key={k} className={'edge ' + on}>
          <path d={d} fill="none" stroke={on === 'idle' ? '#2e2953' : col} strokeWidth={on === 'idle' ? 2 : 3} strokeDasharray={kind && on === 'idle' ? '5 6' : undefined} />
          {on === 'active' && !RM && [0, 1, 2].map(j => <circle key={j} r="5" fill={kind ? '#f2b740' : '#bff3ff'} filter="url(#glow)">
            <animateMotion dur="1.5s" begin={`${j * 0.5}s`} repeatCount="indefinite" path={d} />
          </circle>)}
        </g>;
      })}
      <text x="300" y="238" className="elab" style={{ fill: run?.retried ? '#f2b740' : undefined }}>nothing fits → search again, other words</text>
      <text x="720" y="238" className="elab" style={{ fill: run?.regen ? '#f2b740' : undefined }}>check failed → write again</text>
      <text x="662" y="96" className="elab" style={{ fill: run?.final?.by === 'rule' ? '#ff6fa8' : undefined }}>still nothing → hand over to a person</text>
      {Object.entries(N).map(([k, [x, y, label, icon, kind, st]]) => {
        const s = status(k), [col, tag] = KIND[kind], here = st === step;
        return <g key={k} className={'node ' + s + (here ? ' here' : '')} transform={`translate(${x - W / 2},${y - H / 2})`} onClick={() => setStep(st)} style={{ cursor: 'pointer' }}>
          <title>{label}: open step {st}</title>
          <rect width={W} height={H} rx="12" fill={s === 'idle' ? '#15122d' : '#1f1b3d'} stroke={here ? '#f4f2ff' : s === 'idle' ? '#2e2953' : col} strokeWidth={here ? 2.5 : 1.6} filter={s === 'active' ? 'url(#glow)' : undefined} />
          {s === 'active' && !RM && <rect width={W} height={H} rx="12" fill="none" stroke={col} strokeWidth="2" className="pulse" />}
          <text x="12" y="22" className="ic">{icon}</text>
          <text x="32" y="22" className="nl" style={{ fill: s === 'idle' ? '#9d97c4' : '#f4f2ff' }}>{label}</text>
          <text x="12" y="41" className="ns" style={{ fill: s === 'done' ? col : '#9d97c4' }}>{sub[k] || ''}</text>
          {tag && <text x={W - 6} y="-5" textAnchor="end" className="tag" style={{ fill: col }}>{tag}</text>}
          {s === 'done' && <circle cx={W - 4} cy="4" r="7" fill="#3fd39b" />}
          {s === 'done' && <path d={`M${W - 7.5},4 l2.5,2.5 l4.5,-5`} stroke="#0b0a1c" strokeWidth="2" fill="none" />}
        </g>;
      })}
    </svg>
    <div className="flowkey"><span><i style={{ background: '#b18cff' }} />AI: the chat model decides</span><span><i style={{ background: '#5fd8f2' }} />MEANING: the embedding model</span><span><i style={{ background: '#f2b740' }} />RULE: plain code decides</span><span className="hint">Click any box to open its step</span></div>
  </div>;
}

// ---------- 384 numbers as a strip of colours ----------
export function Barcode({ vec, h = 22, delay = 0 }) {
  const ref = useRef();
  useEffect(() => {
    const cv = ref.current; if (!cv || !vec) return;
    const g = cv.getContext('2d'); cv.width = vec.length; cv.height = 1;
    let mx = 1e-6; for (const v of vec) mx = Math.max(mx, Math.abs(v));
    for (let i = 0; i < vec.length; i++) {
      const a = Math.min(1, 0.15 + Math.abs(vec[i]) / mx);
      g.fillStyle = vec[i] >= 0 ? `rgba(124,156,255,${a})` : `rgba(255,111,168,${a})`; g.fillRect(i, 0, 1, 1);
    }
  }, [vec]);
  return <canvas ref={ref} className="barcode" style={{ height: h, animationDelay: RM ? '0s' : `${delay}s` }} />;
}
export function NumGrid({ vec }) { // the same 384 numbers as a 24 × 16 grid
  let mx = 1e-6; for (const v of vec) mx = Math.max(mx, Math.abs(v));
  return <div className="numgrid">{Array.from(vec, (v, i) => {
    const a = (0.12 + 0.88 * Math.abs(v) / mx).toFixed(2);
    return <i key={i} title={`number ${i + 1}: ${v.toFixed(3)}`} style={{ background: v >= 0 ? `rgba(124,156,255,${a})` : `rgba(255,111,168,${a})`, animationDelay: RM ? '0s' : `${(i % 24) * 0.012 + Math.floor(i / 24) * 0.02}s` }} />;
  })}</div>;
}

// ---------- Flatten 384 numbers to 2 (principal components), only for drawing ----------
export function pca2(vecs) {
  const n = vecs.length, d = vecs[0].length, mean = new Float32Array(d);
  for (const v of vecs) for (let j = 0; j < d; j++) mean[j] += v[j] / n;
  const X = vecs.map(v => v.map((x, j) => x - mean[j]));
  const comps = [];
  for (let c = 0; c < 2; c++) {
    let w = Float32Array.from({ length: d }, (_, j) => Math.sin(j * 12.9898 + c * 78.233));
    for (let it = 0; it < 60; it++) {
      const u = new Float32Array(d);
      for (const x of X) { const s = dot(x, w); for (let j = 0; j < d; j++) u[j] += s * x[j]; }
      for (const p of comps) { const s = dot(u, p); for (let j = 0; j < d; j++) u[j] -= s * p[j]; }
      const nn = Math.hypot(...u) || 1; w = u.map(x => x / nn);
    }
    comps.push(w);
  }
  return v => { const x = v.map((a, j) => a - mean[j]); return [dot(x, comps[0]), dot(x, comps[1])]; };
}

// ---------- The vector store as a map: close dots = close meaning ----------
export function MeaningMap({ store, queries, kept, sel, setSel }) {
  const ref = useRef(), [hover, setHover] = useState(null);
  const proj = useMemo(() => pca2(store.vecs), [store]);
  const pts = useMemo(() => store.vecs.map(proj), [store, proj]);
  const qpts = useMemo(() => (queries || []).map(q => ({ ...q, p: proj(q.qvec) })), [queries, proj]);
  const box = useMemo(() => {
    const all = [...pts, ...qpts.map(q => q.p)], xs = all.map(p => p[0]), ys = all.map(p => p[1]);
    return [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  }, [pts, qpts]);
  const place = useRef([]);
  useEffect(() => {
    const cv = ref.current, g = cv.getContext('2d'); let id = 0; const t0 = performance.now();
    const draw = () => {
      const t = (performance.now() - t0) / 1000, dpr = Math.min(devicePixelRatio || 1, 2), Wd = cv.clientWidth, Hd = cv.clientHeight;
      if (cv.width !== Wd * dpr) { cv.width = Wd * dpr; cv.height = Hd * dpr; }
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, Wd, Hd);
      const pad = 34, [x0, x1, y0, y1] = box, sx = x => pad + (x - x0) / ((x1 - x0) || 1) * (Wd - 2 * pad), sy = y => pad + (y - y0) / ((y1 - y0) || 1) * (Hd - 2 * pad);
      g.strokeStyle = '#ffffff08'; g.lineWidth = 1; // faint grid
      for (let i = 1; i < 8; i++) { g.beginPath(); g.moveTo(Wd * i / 8, 0); g.lineTo(Wd * i / 8, Hd); g.stroke(); g.beginPath(); g.moveTo(0, Hd * i / 8); g.lineTo(Wd, Hd * i / 8); g.stroke(); }
      place.current = pts.map(p => [sx(p[0]), sy(p[1])]);
      const intro = RM ? 1 : Math.min(1, t / 1.2);
      qpts.forEach((q, k) => { // lines from each search to its kept pieces, with moving dashes
        const qx = sx(q.p[0]), qy = sy(q.p[1]);
        q.res.slice(0, 4).forEach(r => {
          const [px, py] = place.current[r.i], on = q.kept.includes(r.i);
          g.strokeStyle = on ? `rgba(63,211,155,${0.9 * intro})` : `rgba(157,151,196,${0.35 * intro})`; g.lineWidth = on ? 2.5 : 1;
          g.setLineDash(on ? [7, 6] : [3, 5]); g.lineDashOffset = RM ? 0 : -t * 30;
          g.beginPath(); g.moveTo(qx, qy); g.lineTo(qx + (px - qx) * intro, qy + (py - qy) * intro); g.stroke();
        });
        g.setLineDash([]);
      });
      pts.forEach((p, i) => {
        const c = store.chunks[i], [x, y] = place.current[i], on = kept?.includes(i), r = on ? 9 : 6.5, pulse = RM ? 0 : Math.sin(t * 2 + i) * 1.2;
        g.shadowColor = c.color; g.shadowBlur = on || sel === i || hover === i ? 22 : 8;
        g.fillStyle = c.color; g.beginPath(); g.arc(x, y, r + (on ? pulse : 0), 0, 7); g.fill(); g.shadowBlur = 0;
        if (sel === i || hover === i) { g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, r + 4, 0, 7); g.stroke(); }
        if (on) { g.strokeStyle = '#3fd39b'; g.lineWidth = 2.5; g.beginPath(); g.arc(x, y, r + 3, 0, 7); g.stroke(); }
      });
      qpts.forEach((q, k) => { // the searches as stars
        const x = sx(q.p[0]), y = sy(q.p[1]), R = 11 + (RM ? 0 : Math.sin(t * 3) * 1.5);
        g.shadowColor = '#fff'; g.shadowBlur = 20; g.fillStyle = k ? '#f2b740' : '#ffffff';
        g.beginPath(); for (let j = 0; j < 10; j++) { const a = -Math.PI / 2 + j * Math.PI / 5, rr = j % 2 ? R * 0.45 : R; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.closePath(); g.fill(); g.shadowBlur = 0;
        g.font = '700 13px Plus Jakarta Sans, sans-serif'; g.fillStyle = '#f4f2ff'; g.textAlign = 'center';
        const lab = q.q.length > 34 ? q.q.slice(0, 33) + '…' : q.q; g.fillText(lab, Math.min(Math.max(x, 90), Wd - 90), y - R - 8);
      });
      if (!RM) id = requestAnimationFrame(draw);
    };
    draw(); return () => cancelAnimationFrame(id);
  }, [pts, qpts, box, kept, sel, hover, store]);
  const near = e => {
    const b = ref.current.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
    let best = -1, bd = 18; place.current.forEach(([px, py], i) => { const d = Math.hypot(px - x, py - y); if (d < bd) { bd = d; best = i; } });
    return best;
  };
  const hv = hover >= 0 && hover !== null ? store.chunks[hover] : null;
  return <div className="mapwrap">
    <canvas ref={ref} className="cv map" onPointerMove={e => setHover(near(e))} onPointerLeave={() => setHover(null)} onClick={e => { const i = near(e); if (i >= 0) setSel(i); }} />
    {hv && <div className="maptip" style={{ borderColor: hv.color }}><b style={{ color: hv.color }}>{hv.title}</b>{hv.text}</div>}
  </div>;
}
