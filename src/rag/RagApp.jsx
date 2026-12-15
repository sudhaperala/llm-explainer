// How RAG works, told with one example from start to finish (in the style of a step-by-step explainer:
// steps on the left, one picture in the middle, the player on the right).
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { RM } from '../canvases.jsx';
import { chunk, PAGES, SHOP } from './docs.js';
import { runAgent, words as contentWords } from './agent.js';
import REC from './recorded.json';
import Pipeline from './Pipeline.jsx';
import './rag.css';

const OPTS = { topK: 2, minScore: 0.5 }; // the settings the runs were recorded with
const EXAMPLES = [
  { label: 'Australia', q: 'Do you deliver to Australia?', truth: 'Brightcart does not ship to Australia.' },
  { label: 'Return days', q: 'How many days do I have to return an item?', truth: 'Items can be returned within 30 days.' },
  { label: 'Student discount', q: 'Do you give student discounts?', truth: 'The help pages say nothing about student discounts.' },
];
const STEPS = [
  ['Documents', "the shop's help pages"], ['Chunks', 'pages cut into pieces'], ['Embeddings', 'a list of values per piece'],
  ['Plan', 'the agent picks a search', 'AI'], ['Embed the question', 'the question becomes values'], ['Match', 'compare the values'],
  ['Retrieve', 'keep the closest pieces'], ['Augment', 'pieces go into the prompt'],
  ['Generate', 'the answer, word by word', 'AI'], ['Check & answer', 'rules check, then send'],
];
const LAST = STEPS.length; // steps 0 (the problem) .. 10

// The store and a finished run, rebuilt from the recording (same agent code, the models' real outputs).
const STORE = (() => { const chunks = chunk('paragraph', false); return { key: 'paragraph', chunks, vecs: REC.indexes.paragraph.vecs.map(v => Float32Array.from(v)), toks: REC.indexes.paragraph.toks }; })();
async function finished(q) {
  const calls = [...REC.runs[q]];
  let st = { trace: [], reached: [], plan: { raw: '' }, searches: [] };
  const api = {
    gen: async () => { const c = calls.shift(); return { text: c.text, ms: c.ms, promptLen: c.promptLen, outLen: c.outLen }; },
    embed: async () => { const c = calls.shift(); return { vecs: c.vecs.map(v => Float32Array.from(v)), toks: c.toks }; },
  };
  await runAgent({ question: q, store: STORE, opts: OPTS, api, set: f => { st = f(st); }, alive: () => true });
  return st;
}

// Where each answer word comes from: part of a phrase copied from a used piece (2+ words in a row), a key word or number
// that is in a piece, or otherwise the AI's own word. Returns the piece index per word, or -1.
const norm = w => w.toLowerCase().replace(/[^a-z0-9.$]/g, '').replace(/\.$/, '');
function sources(ws, facts) {
  const ft = facts.map(f => f.split(/\s+/).map(norm)), a = ws.map(norm);
  const inRun = (k, j) => { const t = ft[k]; for (let x = 0; x + 1 < t.length; x++) if (t[x] === a[j] && t[x + 1] === a[j + 1]) return true; return false; };
  return a.map((w, j) => {
    if (!w) return -1;
    for (let k = 0; k < ft.length; k++) if ((j + 1 < a.length && inRun(k, j)) || (j > 0 && inRun(k, j - 1))) return k;
    if (/\d/.test(w)) { const n = w.replace(/[^0-9.]/g, ''); return facts.findIndex(f => (f.match(/\d+(?:\.\d+)?/g) || []).includes(n)); }
    const cw = contentWords(w); return cw.length ? facts.findIndex(f => contentWords(f).includes(cw[0])) : -1;
  });
}
const short = (t, n = 4) => t.split(' ').slice(0, n).join(' ') + '…';
const cellBg = (v, mx) => { const a = Math.min(1, 0.18 + 0.82 * Math.abs(v) / mx); return v >= 0 ? `rgba(30,167,232,${a})` : `rgba(217,71,156,${a})`; };
const fade = (i = 0) => ({ initial: { opacity: 0, y: 10 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.4, delay: RM ? 0 : i } });

// ---------- the scenes ----------
function Problem({ ex, run }) {
  return <div className="scene0">
    <motion.div className="qchip big" {...fade(0)}>💬 {ex.q}</motion.div>
    <motion.div className="arrowdown" {...fade(0.5)}>asked to the AI alone, with no documents ↓</motion.div>
    <motion.div className="aibox" {...fade(0.9)}>AI model</motion.div>
    <motion.div className="arrowdown" {...fade(1.4)}>↓</motion.div>
    <motion.div className="achip bad" {...fade(1.8)}>{run.plain.text}</motion.div>
    <motion.p className="lead" {...fade(2.4)}><b>{ex.label === 'Student discount' ? 'A guess.' : 'Wrong.'}</b> {ex.truth} The AI has never read this shop's rules, so it writes what sounds likely.</motion.p>
    <motion.p className="sub" {...fade(2.8)}>RAG fixes this by looking the answer up first. Step through to see how.</motion.p>
  </div>;
}
function Docs({ key0 }) {
  return <div className="docs">{PAGES.map((p, i) => <motion.div key={p.id} className="doc" style={{ '--c': p.color }} {...fade(i * 0.25)}>
    <b>{p.icon} {p.title}</b>
    {p.paras.map((t, k) => { const txt = t.replace('{DAYS}', '30'); return <p key={k} className={key0 === txt ? 'hit' : ''}>{txt}</p>; })}
  </motion.div>)}</div>;
}
function Chunks({ key0 }) {
  return <div className="pieces">{STORE.chunks.map((c, i) => <motion.div key={i} className={'piece' + (c.text === key0 ? ' hit' : '')} style={{ '--c': c.color }}
    initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.35, delay: RM ? 0 : i * 0.12 }}>
    <span className="pn">{i + 1}</span>{c.text}</motion.div>)}</div>;
}
function Columns({ items, qcol, scores, kept, showScores }) { // each piece as a column of its first 8 values, like word embeddings
  let mx = 1e-6; [...items.map(i => STORE.vecs[i]), ...(qcol ? [qcol.vec] : [])].forEach(v => { for (let j = 0; j < 8; j++) mx = Math.max(mx, Math.abs(v[j])); });
  const col = (label, vec, cls, color, k) => <div className={'col ' + cls} style={{ '--c': color }}>
    <div className="chead">{label}</div>
    {Array.from(vec.slice(0, 8), (v, j) => <motion.div key={j} className="cell" style={{ background: cellBg(v, mx) }} initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.3, delay: RM ? 0 : k * 0.25 + j * 0.05 }}>{v.toFixed(2)}</motion.div>)}
    <div className="cmore">+ 376 more</div>
  </div>;
  return <div className="cols">
    {qcol && <div className="colwrap">{col(<>🔎 {short(qcol.q, 3)}</>, qcol.vec, 'qc', '#ffffff', 0)}{showScores && <div className="score q">question</div>}</div>}
    {items.map((i, k) => <div key={i} className="colwrap">
      {col(<><span className="pn" style={{ background: STORE.chunks[i].color }}>{i + 1}</span>{short(STORE.chunks[i].text, 3)}</>, STORE.vecs[i], kept?.includes(i) ? 'kept' : '', STORE.chunks[i].color, k + (qcol ? 1 : 0))}
      {showScores && <motion.div className={'score' + (kept?.includes(i) ? ' kept' : '')} {...fade(RM ? 0 : 1.6 + k * 0.15)}>{scores[i].toFixed(2)}<small>{kept?.includes(i) ? 'kept ✓' : 'match'}</small></motion.div>}
    </div>)}
  </div>;
}
function Plan({ ex, run }) {
  return <div className="flowrow">
    <motion.div className="qchip" {...fade(0)}>💬 {ex.q}</motion.div>
    <motion.div className="arrowr" {...fade(0.5)}>→</motion.div>
    <motion.div className="aibox small" {...fade(0.8)}>AI plans<small>what to search for</small></motion.div>
    <motion.div className="arrowr" {...fade(1.2)}>→</motion.div>
    <div className="qstack">{run.plan.queries.map((q, i) => <motion.div key={i} className="schip" {...fade(1.5 + i * 0.4)}>🔎 {q}</motion.div>)}</div>
  </div>;
}
function EmbedQ({ run }) { // the question goes through the same meaning model as the pieces
  const s = run.searches[0], toks = s.toks || [], v = s.qvec;
  let mx = 1e-6; for (const x of v) mx = Math.max(mx, Math.abs(x));
  const t0 = 0.6, t1 = t0 + toks.length * 0.18 + 0.4, t2 = t1 + 0.8;
  return <div className="embq">
    <motion.div className="qchip" {...fade(0)}>🔎 {s.q}</motion.div>
    <motion.div className="arrowdown" {...fade(t0 - 0.2)}>cut into word pieces (tokens) ↓</motion.div>
    <div className="toks">{toks.map((t, k) => <motion.span key={k} className="tk" initial={{ opacity: 0, y: -14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, delay: RM ? 0 : t0 + k * 0.18 }}>{t}</motion.span>)}</div>
    <motion.div className="arrowdown" {...fade(t1 - 0.3)}>↓</motion.div>
    <motion.div className="aibox mm" {...fade(t1)}>Meaning model<small>the same one that read every shop piece</small></motion.div>
    <motion.div className="arrowdown" {...fade(t2 - 0.3)}>↓ 384 values out</motion.div>
    <div className="qvals">
      <div className="qcol">{Array.from(v.slice(0, 8), (x, j) => <motion.div key={j} className="cell" style={{ background: cellBg(x, mx * 0.35) }} initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.3, delay: RM ? 0 : t2 + j * 0.08 }}>{x.toFixed(2)}</motion.div>)}<div className="cmore">first 8 of 384</div></div>
      <div className="grid384">{Array.from(v, (x, j) => <motion.i key={j} style={{ background: cellBg(x, mx) }} initial={{ opacity: 0, scale: 0 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.2, delay: RM ? 0 : t2 + 0.7 + (j % 24) * 0.02 + Math.floor(j / 24) * 0.05 }} title={`value ${j + 1}: ${x.toFixed(3)}`} />)}<div className="cmore">all 384 values</div></div>
    </div>
    <motion.p className="lead" {...fade(RM ? 0 : t2 + 1.8)}>The question is now a list of <b>384 values</b>, in exactly the same format as every piece in the store. That's what makes them comparable: the next step puts them side by side.</motion.p>
  </div>;
}
function Match({ run }) { // multiply and add, row by row, then the same idea drawn as arrows
  const s = run.searches[0], best = s.res[0], low = s.res[Math.min(3, s.res.length - 1)];
  const q = s.qvec, p = STORE.vecs[best.i], N = 8;
  const [k, setK] = useState(RM ? N + 1 : 0); // how many rows are worked out so far
  useEffect(() => { if (RM) return; if (k > N) return; const t = setTimeout(() => setK(k + 1), k === 0 ? 900 : 650); return () => clearTimeout(t); }, [k]);
  let mx = 1e-6; for (let j = 0; j < N; j++) mx = Math.max(mx, Math.abs(q[j]), Math.abs(p[j]));
  const partial = Array.from({ length: N }, (_, j) => q[j] * p[j]).slice(0, Math.min(k, N)).reduce((a, b) => a + b, 0);
  const done = k > N, c = STORE.chunks[best.i];
  // arrows: each piece drawn at the angle its score really gives (score = cosine of the angle)
  const R = 120, cx = 150, cy = 150, arrows = s.res.slice(0, 6).map((r, j) => ({ ...r, a: Math.acos(Math.max(-1, Math.min(1, r.score))) * (j % 2 ? -1 : 1) }));
  arrows.forEach(r => { r.x = cx + R * Math.cos(-Math.PI / 2 + r.a); r.y = cy + R * Math.sin(-Math.PI / 2 + r.a); r.ly = r.y + 4; });
  for (const side of [arrows.filter(r => r.x > cx), arrows.filter(r => r.x <= cx)]) { // keep labels apart
    side.sort((m, n) => m.ly - n.ly).forEach((r, j, arr) => { if (j && r.ly - arr[j - 1].ly < 16) r.ly = arr[j - 1].ly + 16; });
  }
  return <div className="match">
    <div className="mtable">
      <div className="mhead"><span>🔎 question</span><span>×</span><span><i className="pn" style={{ background: c.color }}>{best.i + 1}</i>piece</span><span>=</span><span>product</span></div>
      {Array.from({ length: N }, (_, j) => <div key={j} className={'mrow2' + (j < k ? ' on' : '') + (j === k - 1 && !done ? ' now' : '')}>
        <b style={{ background: cellBg(q[j], mx) }}>{q[j].toFixed(2)}</b><span>×</span><b style={{ background: cellBg(p[j], mx) }}>{p[j].toFixed(2)}</b><span>=</span><em>{j < k ? (q[j] * p[j]).toFixed(4) : ''}</em>
      </div>)}
      <div className="mrow2 more on"><span className="dots">… 376 more rows, done the same way</span></div>
      <div className="msum"><span>Add them all up</span><b className={done ? 'fin' : ''}>{done ? best.score.toFixed(2) : partial.toFixed(4)}</b></div>
      {done && <motion.p className="sub" {...fade(0)}>With piece {low.i + 1} ("{short(STORE.chunks[low.i].text, 4)}") the same sum gives only <b>{low.score.toFixed(2)}</b>.</motion.p>}
    </div>
    <div className="compass">
      <svg viewBox="0 0 300 300">
        <circle cx={cx} cy={cy} r={R} fill="none" stroke="#2b2f37" />
        {arrows.map((r, j) => { const x = r.x, y = r.y, col = STORE.chunks[r.i].color;
          return <motion.g key={j} initial={{ opacity: 0 }} animate={{ opacity: done ? 1 : 0.15 }} transition={{ duration: 0.5, delay: RM ? 0 : j * 0.12 }}>
            <line x1={cx} y1={cy} x2={x} y2={y} stroke={col} strokeWidth={j ? 2 : 3.5} />
            <circle cx={x} cy={y} r={j ? 4 : 6} fill={col} />
            <text x={x + (x > cx ? 10 : -10)} y={r.ly} textAnchor={x > cx ? 'start' : 'end'} className="clab">{r.i + 1} · {r.score.toFixed(2)}</text>
          </motion.g>; })}
        <line x1={cx} y1={cy} x2={cx} y2={cy - R - 10} stroke="#fff" strokeWidth="3.5" />
        <circle cx={cx} cy={cy - R - 10} r="6" fill="#fff" />
        <text x={cx} y={cy - R - 22} textAnchor="middle" className="clab q">question</text>
      </svg>
      <p className="cvn">Each piece as an arrow. <b>Pointing the same way as the question = same meaning</b> (score near 1). The score is exactly how much two arrows point the same way, measured in 384 directions instead of 2.</p>
    </div>
  </div>;
}
function Retrieve({ run }) {
  const box = useRef(), [arcs, setArcs] = useState([]);
  const first = run.searches[0], again = run.searches.find(s => s.round > 1);
  const show = first.res.slice(0, 5).map(r => r.i), scores = Object.fromEntries(first.res.map(r => [r.i, r.score]));
  const kept = run.kept || [];
  useLayoutEffect(() => { // arcs from the question's column to each piece: thicker = closer in meaning
    const el = box.current; if (!el) return;
    const measure = () => {
      const b = el.getBoundingClientRect(), heads = [...el.querySelectorAll('.chead')]; if (heads.length < 2) return;
      const q = heads[0].getBoundingClientRect(), mx = Math.max(...show.map(i => scores[i]));
      setArcs(heads.slice(1).map((h, k) => {
        const r = h.getBoundingClientRect(), x1 = q.left + q.width / 2 - b.left, x2 = r.left + r.width / 2 - b.left, y = q.top - b.top - 2, s = scores[show[k]], up = 34 + k * 9;
        return { d: `M${x1},${y} C${x1},${y - up} ${x2},${y - up} ${x2},${y}`, w: Math.max(1.2, 11 * Math.pow(Math.max(0, s) / mx, 3)), keep: kept.includes(show[k]) };
      }));
    };
    measure(); addEventListener('resize', measure); return () => removeEventListener('resize', measure);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run]);
  const word = first.q.match(/\b[A-Z][a-z]{3,}\b(?=\?|$)/)?.[0];
  return <div className="retr" ref={box}>
    <svg className="arcs">{arcs.map((a, k) => <motion.path key={k} d={a.d} fill="none" stroke={a.keep ? '#2ec27e' : '#4b5160'} strokeWidth={a.w} strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: RM ? 0 : 0.9, delay: RM ? 0 : 1 + k * 0.15 }} />)}</svg>
    <Columns items={show} qcol={{ q: first.q, vec: first.qvec }} scores={scores} kept={kept} showScores />
    <motion.p className="lead" {...fade(2.4)}>{kept.length
      ? <>The question gets its own values. Each piece is scored against it: multiply the two lists number by number and add up all 384. <b>Higher = closer in meaning.</b> Pieces scoring at least {OPTS.minScore.toFixed(2)} are kept.{word && !STORE.chunks[first.res[0].i].text.includes(word) && <> The best piece doesn't even contain "{word}": the search goes by meaning, not keywords.</>}</>
      : <>The question gets its own values, and each piece is scored against it. <b>No piece reaches {OPTS.minScore.toFixed(2)}</b>: nothing in the pages is about this.</>}</motion.p>
    {again && <motion.div className="retry" {...fade(3.2)}>↻ The agent tries again with other words: <b>"{again.q}"</b>, best match {again.res[0].score.toFixed(2)}. {again.kept.length ? 'Found it.' : 'Still nothing, so it stops instead of guessing.'}</motion.div>}
  </div>;
}
function Augment({ ex, run }) {
  if (!run.kept?.length) return <div className="flowrow col1"><motion.div className="handover" {...fade(0)}>Nothing was found, so there is nothing to add.<br /><b>The agent stops here and hands the question to a person.</b></motion.div></div>;
  return <div className="prompt">
    <motion.div className="pline sys" {...fade(0)}><small>Instructions</small>You are {SHOP}'s help desk. Answer only from the facts.</motion.div>
    {run.kept.map((i, k) => <motion.div key={i} className="pline fact" style={{ '--c': STORE.chunks[i].color }} initial={{ opacity: 0, x: -120 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.7, delay: RM ? 0 : 0.6 + k * 0.5, type: 'spring', stiffness: 120, damping: 16 }}>
      <small>Fact from "{STORE.chunks[i].title}"</small>{STORE.chunks[i].text}</motion.div>)}
    <motion.div className="pline q" {...fade(0.9 + run.kept.length * 0.5)}><small>Question</small>{ex.q}</motion.div>
    <motion.p className="lead" {...fade(1.6 + run.kept.length * 0.5)}>That's all "augment" means: the found pieces are <b>pasted above the question</b>. The AI reads them like notes, for this one answer only. It learns nothing.</motion.p>
  </div>;
}
function FlyWord({ text, from, color, delay, label }) { // flies from where the word came from into the answer
  const ref = useRef();
  useLayoutEffect(() => {
    const el = ref.current, s = from(); if (!el || !s || RM || !el.animate) return;
    const a = el.getBoundingClientRect(), b = s.getBoundingClientRect();
    const dx = b.left + b.width / 2 - (a.left + a.width / 2), dy = b.top + b.height / 2 - (a.top + a.height / 2);
    el.animate([{ transform: `translate(${dx}px,${dy}px) scale(.6)`, opacity: 0 }, { transform: `translate(${dx}px,${dy}px) scale(.7)`, opacity: 1, offset: 0.12 }, { transform: 'none', opacity: 1 }], { duration: 950, delay, easing: 'cubic-bezier(.25,.8,.25,1)', fill: 'backwards' });
    s.animate([{ boxShadow: `0 0 0 2px ${color}` }, { boxShadow: `0 0 0 2px ${color}`, offset: 0.6 }, { boxShadow: '0 0 0 0 transparent' }], { duration: 700, delay });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <span ref={ref} className="wchip" style={{ '--c': color }}>{text}<small>{label}</small></span>;
}
function Generate({ run }) {
  const refs = useRef([]), ai = useRef();
  if (!run.kept?.length) return <div className="flowrow col1"><motion.div className="handover" {...fade(0)}>The AI is not asked to write anything: with no facts, it could only guess.</motion.div></div>;
  const facts = run.kept.map(i => STORE.chunks[i].text), ws = run.final.text.split(/\s+/).filter(Boolean);
  const src = sources(ws, facts);
  return <div className="gen">
    <div className="srcrow">
      {run.kept.map((i, k) => <div key={i} ref={el => { refs.current[k] = el; }} className="src" style={{ '--c': STORE.chunks[i].color }}><small>{STORE.chunks[i].title}</small>{STORE.chunks[i].text}</div>)}
      <div ref={ai} className="src ai"><small>AI model</small>adds its own small words to make a sentence</div>
    </div>
    <div className="answerrow">{ws.map((w, k) => {
      const s = src[k], color = s >= 0 ? STORE.chunks[run.kept[s]].color : '#8b93a1';
      return <FlyWord key={k} text={w} from={() => (s >= 0 ? refs.current[s] : ai.current)} color={color} delay={RM ? 0 : 500 + k * 420} label={s >= 0 ? 'from the page' : "AI's own"} />;
    })}</div>
    <motion.p className="lead" {...fade(RM ? 0 : 1 + ws.length * 0.42)}>Each word flew in from where it came from. <b>Coloured</b> words come from the shop's page; <b>grey</b> ones are the AI's own wording. The AI still writes word by word, like on the <a href="#/">LLM tab</a>; RAG just put the right facts in front of it.</motion.p>
  </div>;
}
function Answer({ ex, run }) {
  const f = run.final, src = f.by === 'ai' ? STORE.chunks[f.cite] : null;
  return <div className="final">
    {run.verify && f.by === 'ai' && <div className="checks">{run.verify.checks.map((c, i) => <motion.div key={i} className={'check' + (c.ok ? ' ok' : ' bad')} {...fade(i * 0.35)}><span>{c.ok ? '✓' : '✗'}</span>{c.name}</motion.div>)}</div>}
    <div className="compare">
      <motion.div className="sidebox bad" {...fade(1.4)}><small>AI alone</small>{run.plain.text}<em>{ex.label === 'Student discount' ? 'a guess' : '✗ wrong'}</em></motion.div>
      <motion.div className="sidebox good" {...fade(1.9)}><small>With RAG</small>{f.text}<em>{f.by === 'rule' ? '✓ honest: hands over to a person' : `✓ source: ${src.title}`}</em></motion.div>
    </div>
    <motion.p className="lead" {...fade(2.4)}>Same AI, same question. The only difference: RAG <b>found the right piece</b> of the shop's pages and put it in front of the AI{f.by === 'rule' ? ', and when there was none, it said so' : ''}.</motion.p>
  </div>;
}

// ---------- headlines and side text per step ----------
function headline(step, run) {
  const kept = run.kept?.length, best = run.searches[0].res[0];
  return [
    'Ask an AI about one shop, and it has to guess.',
    `The answer is in ${SHOP}'s own help pages.`,
    `The pages are cut into ${STORE.chunks.length} small pieces.`,
    'Embeddings: each piece becomes a list of learned values.',
    'Plan: the agent turns the question into a search.',
    'The question becomes 384 values too, with the same meaning model.',
    `Match: multiply the two lists and add them up. Piece ${best.i + 1} scores ${best.score.toFixed(2)}.`,
    kept ? `Retrieve: piece ${best.i + 1} is closest in meaning (${best.score.toFixed(2)}).` : 'Retrieve: nothing in the pages is close enough.',
    kept ? 'Augment: the found piece is added to the prompt.' : 'Augment: nothing to add.',
    kept ? 'Generate: the AI writes the answer from that piece.' : 'Generate: skipped, so the AI can\'t guess.',
    run.final.by === 'rule' ? 'Answer: "I don\'t know", handed to a person.' : 'Check, then answer, with its source.',
  ][step];
}
const SAY = [
  'A language model only knows what it read in training. A shop\'s rules, prices and last week\'s changes are not in there. RAG (retrieval-augmented generation) looks them up at answer time.',
  'These four pages are the knowledge base. In a real company it could be thousands of documents, policies or tickets.',
  'A search should return just the part that answers, not a whole page. So the pages are cut into pieces ("chunks"). Real systems cut every few hundred words.',
  'A small "meaning model" turns each piece into 384 values. Pieces that mean similar things get similar values, even with different words. They are saved in a vector store. This happens once, before any question.',
  'This is the "agentic" part: instead of searching blindly, the AI first decides what to search for. A question with two parts gets two searches.',
  'The search text goes through the same meaning model that read the shop pages: word pieces in, 384 values out. The question and the pieces now speak the same "language of numbers".',
  'To compare two lists of values, multiply them position by position and add everything up. Lists that point the same way give a high score (near 1), unrelated ones a score near 0. This is called cosine similarity.',
  'Every piece in the store gets a score like this. The closest ones are kept, but only if they score high enough. If nothing is close enough, the agent searches again with other words, and then stops.',
  'The prompt now holds instructions, the found facts and the question. Only the best few pieces go in, because the AI can read only so much at once (its "context window").',
  'The AI writes one word at a time. Because the facts are right in front of it, it copies them instead of guessing.',
  'Before sending, plain rules check the answer: every number must be in the sources, every part of the question answered, and the answer close in meaning to a source. The source is shown so a person can check it.',
];
const DUR = [7000, 6000, 6500, 7500, 6000, 8500, 10500, 8500, 7000, 0, 8000]; // the generate step's length depends on the answer

// Background: streams of data flowing along smooth curves, in the help pages' colours, with a few drifting values.
function FlowField() {
  const ref = useRef();
  useEffect(() => {
    const cv = ref.current, g = cv.getContext('2d'), dpr = Math.min(devicePixelRatio || 1, 2), cols = PAGES.map(p => p.color);
    let W = 0, H = 0, id = 0; const mouse = { x: -1e4, y: -1e4 };
    const size = () => { W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = '#0c0d10'; g.fillRect(0, 0, W, H); };
    size();
    const N = Math.round(Math.min(600, Math.max(220, (W * H) / 3200)));
    const spawn = (p = {}) => Object.assign(p, { x: Math.random() * W, y: Math.random() * H, life: 120 + Math.random() * 260, c: cols[(Math.random() * cols.length) | 0], num: Math.random() < 0.035 ? (Math.random() * 0.6 - 0.1).toFixed(2) : null });
    const ps = Array.from({ length: N }, () => spawn());
    const onMove = e => { mouse.x = e.clientX; mouse.y = e.clientY; };
    addEventListener('resize', size); addEventListener('pointermove', onMove);
    const t0 = performance.now();
    const draw = now => {
      const t = (now - t0) / 1000;
      g.fillStyle = 'rgba(12,13,16,0.06)'; g.fillRect(0, 0, W, H); // old strokes fade into trails
      g.lineWidth = 1.7; g.font = '600 11px ui-monospace, Consolas, monospace';
      for (const p of ps) {
        const a = Math.sin(p.x * 0.0021 + t * 0.12) * 1.7 + Math.cos(p.y * 0.0027 - t * 0.09) * 1.7 + 0.35; // the flow direction here
        let vx = Math.cos(a) * 1.05 + 0.35, vy = Math.sin(a) * 1.05;
        const dx = p.x - mouse.x, dy = p.y - mouse.y, d = Math.hypot(dx, dy);
        if (d < 130 && d > 1) { vx += (dx / d) * 2.2 * (1 - d / 130); vy += (dy / d) * 2.2 * (1 - d / 130); }
        if (p.num) { vx *= 0.25; vy *= 0.25; } // values drift slowly, so they stay readable
        const ox = p.x, oy = p.y; p.x += vx; p.y += vy; p.life--;
        if (p.num) { if (((now / 16) | 0) % 6 === 0) { g.fillStyle = p.c + '55'; g.fillText(p.num, p.x, p.y); } }
        else { g.strokeStyle = p.c + 'cc'; g.beginPath(); g.moveTo(ox, oy); g.lineTo(p.x, p.y); g.stroke(); }
        if (p.life < 0 || p.x < -20 || p.x > W + 20 || p.y < -20 || p.y > H + 20) spawn(p);
      }
      if (!RM) id = requestAnimationFrame(draw);
    };
    if (RM) { for (let i = 0; i < 120; i++) draw(t0 + i * 16); } else id = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(id); removeEventListener('resize', size); removeEventListener('pointermove', onMove); };
  }, []);
  return <canvas ref={ref} className="flowbg" aria-hidden="true" />;
}

const Icon = ({ d }) => <svg viewBox="0 0 24 24"><path fill="currentColor" d={d} /></svg>;

export default function RagApp() {
  const [view, setView] = useState('pipeline'); // the overview first, then the detail
  const [exI, setExI] = useState(0), ex = EXAMPLES[exI];
  const [runs, setRuns] = useState({});
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  useEffect(() => { Promise.all(EXAMPLES.map(e => finished(e.q))).then(rs => setRuns(Object.fromEntries(rs.map((r, i) => [EXAMPLES[i].q, r])))); }, []);
  const run = runs[ex.q];
  const answerKey = useMemo(() => { const k = run?.kept?.[0]; return k !== undefined ? STORE.chunks[k].text : null; }, [run]);
  const dur = step === 9 ? (run?.kept?.length ? 2500 + run.final.text.split(/\s+/).length * 420 + 3500 : 5000) : DUR[step];
  useEffect(() => {
    if (!playing || !run || view !== 'steps') return;
    if (step >= LAST) { setPlaying(false); return; }
    const t = setTimeout(() => setStep(s => s + 1), dur / speed); return () => clearTimeout(t);
  }, [playing, step, speed, run, dur, view]);
  const go = useCallback(i => { setPlaying(false); setStep(Math.max(0, Math.min(LAST, i))); }, []);
  useEffect(() => {
    const k = e => { if (view !== 'steps') return; if (e.key === 'ArrowRight') go(step + 1); else if (e.key === 'ArrowLeft') go(step - 1); else if (e.key === ' ') { e.preventDefault(); setPlaying(p => !p); } };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, [step, go, view]);
  const pick = i => { setExI(i); setStep(0); setPlaying(true); };
  const kv = (k, v) => <div className="kv" key={k}><span>{k}</span><b>{v}</b></div>;
  const best = run?.searches?.[0]?.res[0];
  const loopOn = run?.retried && step >= 7;

  let scene = null;
  if (run) scene = [<Problem ex={ex} run={run} />, <Docs key0={answerKey} />, <Chunks key0={answerKey} />,
    <><Columns items={[...new Set([...(run.kept || []), ...run.searches[0].res.slice(0, 5).map(r => r.i)])].slice(0, 5)} />
      <motion.p className="lead" {...fade(2.4)}>Each piece is now a list of <b>384 values</b> (8 shown). Nobody wrote them: the meaning model learned them from millions of sentences.</motion.p>
      <p className="sub">Blue = above zero, pink = below. Pieces about the same thing get similar patterns. Big systems use 1,000 to 3,000 values per piece.</p></>,
    <Plan ex={ex} run={run} />, <EmbedQ run={run} />, <Match run={run} />, <Retrieve run={run} />, <Augment ex={ex} run={run} />, <Generate run={run} />, <Answer ex={ex} run={run} />][step];

  return <div className="r2">
    <FlowField />
    <header className="r2top"><h1>How RAG answers from your own documents</h1><span className="r2ex">The help desk of {SHOP}, a made-up online shop</span>
      <div className="r2tabs" role="tablist">{[['pipeline', 'Pipeline'], ['steps', 'Step by step']].map(([k, t]) => <button key={k} role="tab" aria-selected={view === k} onClick={() => { setView(k); if (k === 'steps') { setStep(0); setPlaying(true); } }}>{t}</button>)}</div></header>
    {view === 'pipeline' ? <Pipeline runs={runs} store={STORE} /> : <div className="r2main">
      <section className="r2stage">
        <div className="r2head"><h2>{run ? headline(step, run) : 'Loading…'}</h2><span className="r2count">{step} / {LAST}</span></div>
        <div className="r2body">
          <nav className="r2steps" aria-label="Steps">
            <button className={'sbox q' + (step === 0 ? ' on' : '')} onClick={() => go(0)}><b>Question</b><small>"{ex.q}"</small></button>
            {(() => {
              const box = i => { const [t, s, tag] = STEPS[i]; return <div key={i} className="swrap"><i className="down" />
                <button className={'sbox' + (step === i + 1 ? ' on' : step > i + 1 ? ' done' : '')} onClick={() => go(i + 1)}><b>{i + 1} {t}</b><small>{s}</small>{tag && <em>{tag}</em>}</button></div>; };
              return <>{[0, 1, 2].map(box)}<div className={'loopgrp' + (loopOn ? ' on' : '')}>{[3, 4, 5, 6].map(box)}<span className="looplab">nothing found? search again</span></div>{[7, 8, 9].map(box)}</>;
            })()}
            <p className="snote">Steps 1–3 run once, before any question. Steps 4–10 run for every question.</p>
          </nav>
          <div className="r2scene" key={exI + ':' + step}>{scene}</div>
        </div>
      </section>
      <aside className="r2side">
        <div className="tp">
          <button className="b" disabled={step <= 0} onClick={() => go(step - 1)} aria-label="Back"><Icon d="M5 4h2.6v16H5zM20 4.6v14.8L9 12z" /></button>
          <button className="b main" onClick={() => { if (step >= LAST) setStep(0); setPlaying(p => !p); }}>{playing ? <><Icon d="M6 4h4v16H6zM14 4h4v16h-4z" /> Pause</> : <><Icon d="M7 4v16l13-8z" /> Play</>}</button>
          <button className="b" disabled={step >= LAST} onClick={() => go(step + 1)} aria-label="Forward"><Icon d="M16.4 4H19v16h-2.6zM4 4.6v14.8L15 12z" /></button>
        </div>
        <div className="tp2">
          <button className="b" onClick={() => { setStep(0); setPlaying(false); }}><Icon d="M12 5V2L7 6l5 4V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z" /> Reset</button>
          <button className="b" disabled={step >= LAST} onClick={() => go(LAST)}><Icon d="M4 5v14l8-7zM12 5v14l8-7z" /> Skip to end</button>
        </div>
        <label className="spd">Speed <input type="range" min="0.5" max="2" step="0.25" value={speed} onChange={e => setSpeed(+e.target.value)} /><b>{speed.toFixed(1)}x</b></label>
        <p className="lbl">Example question</p>
        <div className="seg3">{EXAMPLES.map((e, i) => <button key={i} aria-pressed={exI === i} onClick={() => pick(i)}>{e.label}</button>)}</div>
        <div className="stats2">
          {kv('Help pages', PAGES.length)}{kv('Pieces in the store', STORE.chunks.length)}{kv('Values per piece', 384)}
          {kv('Best match', step >= 6 && best ? best.score.toFixed(2) : '–')}{kv('Pieces used in the prompt', step >= 8 && run ? run.kept.length : '–')}
        </div>
        <div className="say2">{SAY[step]}</div>
      </aside>
    </div>}
    <footer className="r2foot">Real outputs, recorded on {REC.recorded}: the meaning model <a href="https://huggingface.co/Xenova/all-MiniLM-L6-v2" target="_blank" rel="noopener">all-MiniLM-L6-v2</a> and the chat model <a href="https://huggingface.co/onnx-community/Qwen3-0.6B-ONNX" target="_blank" rel="noopener">Qwen3-0.6B</a> ran this exact agent once; the page replays what they produced. {SHOP} is made up.</footer>
  </div>;
}
