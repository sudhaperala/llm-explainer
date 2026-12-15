// The whole RAG pipeline in one picture: boxes and arrows, with dots as the data moving between them.
import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { RM } from '../canvases.jsx';
import { PAGES, SHOP } from './docs.js';

// boxes: x, y, width, height, title, subtitle
const B = {
  pages: [20, 64, 150, 84, 'Help pages', '4 pages'], chunk: [215, 64, 150, 84, 'Chunk', 'cut into pieces'], embed: [410, 64, 150, 84, 'Embed', 'meaning model'],
  store: [610, 40, 250, 132, 'Vector store', 'pieces + their numbers'],
  q: [20, 330, 150, 84, 'Question', 'from a customer'], qembed: [215, 330, 150, 84, 'Embed', 'same meaning model'], search: [410, 330, 150, 84, 'Search', 'closest meaning'],
  prompt: [610, 330, 150, 84, 'Prompt', 'facts + question'], llm: [805, 330, 110, 84, 'AI model', 'writes the answer'],
  answer: [690, 452, 310, 112, 'Answer', ''],
};
const corner = (k, i = 0) => { const [x, y, w] = B[k]; return [x + w - 18 - i * 16, y + 18]; };
const mid = k => { const [x, y, w, h] = B[k]; return [x + w / 2, y + h / 2]; };
const slot = (k, i, n, cols) => { // the i-th of n dots laid out in a box
  const [x, y, w, h] = B[k], rows = Math.ceil(n / cols), gx = Math.min(18, (w - 24) / cols), gy = Math.min(16, (h - 44) / Math.max(1, rows));
  const ox = x + w / 2 - ((cols - 1) * gx) / 2, oy = y + 40 + (h - 44 - (rows - 1) * gy) / 2;
  return [ox + (i % cols) * gx, oy + Math.floor(i / cols) * gy];
};
const EDGES = [
  ['pages', 'chunk'], ['chunk', 'embed'], ['embed', 'store'],
  ['q', 'qembed'], ['qembed', 'search'], ['search', 'prompt'], ['prompt', 'llm'],
];
const edgePath = (a, b) => { const [ax, ay, aw, ah] = B[a], [bx, by, , bh] = B[b]; return `M${ax + aw},${ay + ah / 2} L${bx},${by + bh / 2}`; };
const STORE_SEARCH = 'M640,172 C600,250 520,270 500,330';
const STORE_PROMPT = 'M685,172 L685,330';
const LLM_ANSWER = 'M860,414 L860,452';
const BYPASS = 'M95,414 C130,448 770,448 815,416';
const LOOP = 'M520,414 C560,470 410,470 450,414';

// the scenarios and their steps
const SCEN = {
  rag: { label: 'With RAG', q: 'Do you deliver to Australia?' },
  none: { label: 'No RAG', q: 'Do you deliver to Australia?' },
  miss: { label: 'Nothing found', q: 'Do you give student discounts?' },
};
function steps(sc, run) {
  const best = run.searches[0].res[0], kept = run.kept || [];
  if (sc === 'none') return [
    { h: 'Without RAG, the question goes straight to the AI.', s: 'No documents, no search. The AI can only use what it learned in training, and it has never seen this shop.', at: 'start' },
    { h: `A customer asks: "${run.question}"`, s: 'The question arrives at the help desk.', q: 'q', on: ['q'] },
    { h: 'The question goes straight into the AI model.', s: 'Nothing is looked up. The AI writes what sounds most likely.', q: 'llm', on: ['q', 'llm'], bypass: true },
    { h: 'The AI guesses, and gets it wrong.', s: `It says "${run.plain.text}" But ${SHOP} does not ship to Australia. Switch to "With RAG" to see the fix.`, q: 'llm', on: ['q', 'llm', 'answer'], bypass: true, answer: { text: run.plain.text, tone: 'bad', tag: '✗ wrong: a guess' } },
  ];
  const common = [
    { h: 'RAG in one picture: look the answer up first, then write it.', s: 'The top row runs once, when the documents are added. The bottom row runs for every question. Press Play.', at: 'start' },
    { h: `${SHOP}'s 4 help pages hold the knowledge.`, s: 'Each dot is one piece of text, coloured by the page it comes from.', dots: 'pages', on: ['pages'] },
    { h: 'The pages are cut into 13 small pieces.', s: 'Small pieces let the search return just the part that answers, not a whole page.', dots: 'chunk', on: ['pages', 'chunk'] },
    { h: 'A meaning model turns every piece into 384 numbers.', s: 'Pieces that mean similar things get similar numbers, even with different words.', dots: 'embed', on: ['pages', 'chunk', 'embed'] },
    { h: 'The pieces and their numbers are saved in a vector store.', s: 'This is done once. Now any question can be compared with every piece in a split second.', dots: 'store', on: ['pages', 'chunk', 'embed', 'store'] },
    { h: `A customer asks: "${run.question}"`, s: 'From here on, the bottom row runs for every question.', dots: 'store', q: 'q', on: ['store', 'q'] },
    { h: 'The question becomes 384 numbers too.', s: 'The same meaning model is used, so the question and the pieces can be compared.', dots: 'store', q: 'qembed', on: ['store', 'q', 'qembed'] },
  ];
  if (sc === 'miss') return [...common,
    { h: `Search: the closest piece scores only ${best.score.toFixed(2)}.`, s: 'The question\'s numbers are compared with every piece. Nothing reaches the minimum of 0.50: the pages say nothing about this.', dots: 'store', q: 'search', on: ['store', 'search'], link: 'weak' },
    { h: `The agent searches again with other words: still ${run.searches[1]?.res[0].score.toFixed(2) ?? 'low'}.`, s: `Second try: "${run.searches[1]?.q ?? ''}". Still nothing close enough.`, dots: 'store', q: 'search', on: ['store', 'search'], link: 'weak', loop: true },
    { h: 'Nothing found, so the question is handed to a person.', s: 'The AI is not asked to answer: with no facts it could only guess. Saying "I don\'t know" is the honest result.', dots: 'store', q: 'answer', on: ['store', 'search', 'answer'], loop: true, answer: { text: run.final.text, tone: 'warn', tag: '✓ honest: handed to a person' } },
  ];
  return [...common,
    { h: `Search: piece ${best.i + 1} is closest in meaning (${best.score.toFixed(2)}).`, s: 'The question\'s numbers are compared with every piece in the store. The closest piece that scores at least 0.50 is kept.', dots: 'store', q: 'search', on: ['store', 'search'], link: 'hit', hot: kept },
    { h: 'The found piece goes into the prompt, next to the question.', s: 'That is the "augment" in RAG: the AI gets the fact pasted in front of it, for this one answer.', dots: 'store', q: 'prompt', on: ['store', 'search', 'prompt'], hot: kept, pull: 'prompt' },
    { h: 'The AI reads the prompt and writes the answer.', s: 'Same AI as before. The difference: the right fact is now right in front of it.', dots: 'store', q: 'llm', on: ['prompt', 'llm'], hot: kept, pull: 'llm' },
    { h: 'The answer is right, and it comes with its source.', s: `"${run.final.text}" Taken from the "${run.store?.chunks?.[run.final.cite]?.title ?? 'Shipping & delivery'}" page.`, dots: 'store', q: 'llm', on: ['prompt', 'llm', 'answer'], hot: kept, pull: 'llm', answer: { text: run.final.text, tone: 'good', tag: '✓ correct, from the help pages' } },
  ];
}

const wrap = (t, n) => { const out = []; let line = ''; for (const w of t.split(' ')) { if ((line + ' ' + w).trim().length > n) { out.push(line.trim()); line = w; } else line += ' ' + w; } if (line.trim()) out.push(line.trim()); return out; };
// A small label that travels with a dot: what that piece of data is right now.
function Bubble({ text, at, tone }) {
  const w = Math.min(360, 22 + text.length * 7.2), x = Math.max(6, Math.min(1004 - w, at[0] - w / 2)), y = at[1] + 10;
  return <motion.g initial={false} animate={{ x, y, opacity: 1 }} transition={{ duration: RM ? 0 : 1.1, ease: 'easeInOut' }}>
    <motion.rect height="26" rx="13" className={'bub ' + (tone || '')} initial={false} animate={{ width: w }} transition={{ duration: RM ? 0 : 0.5 }} />
    <text x="12" y="17" className="bubt">{text}</text>
  </motion.g>;
}
const Icon = ({ d }) => <svg viewBox="0 0 24 24"><path fill="currentColor" d={d} /></svg>;

export default function Pipeline({ runs, store }) {
  const [sc, setSc] = useState('rag');
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const run = runs[SCEN[sc].q];
  const S = run ? steps(sc, { ...run, store, question: SCEN[sc].q }) : [];
  const last = S.length - 1, cur = S[Math.min(step, last)] || {};
  useEffect(() => {
    if (!playing || !run) return;
    if (step >= last) { setPlaying(false); return; }
    const t = setTimeout(() => setStep(s => s + 1), (step === 0 ? 3500 : 4200) / speed); return () => clearTimeout(t);
  }, [playing, step, speed, run, last]);
  const go = useCallback(i => { setPlaying(false); setStep(Math.max(0, Math.min(last, i))); }, [last]);
  const pick = k => { setSc(k); setStep(0); setPlaying(true); };
  if (!run) return <div className="r2main"><section className="r2stage"><h2>Loading…</h2></section></div>;

  const chunks = store.chunks, kept = run.kept || [], best = run.searches[0].res[0];
  const on = new Set(cur.on || []);
  const dotPos = (c, i) => {
    if (!cur.dots) return null;
    if (cur.hot?.includes(i) && cur.pull) return corner(cur.pull, 1);
    if (cur.dots === 'pages') { const pg = PAGES.findIndex(p => p.id === c.page), within = chunks.filter(x => x.page === c.page).indexOf(c); const [x, y, w] = B.pages; return [x + 26 + pg * ((w - 52) / 3), y + 44 + within * 11]; }
    return slot(cur.dots, i, chunks.length, cur.dots === 'store' ? 7 : 5);
  };
  const qPos = cur.q ? (cur.q === 'answer' ? [B.answer[0] + B.answer[2] - 20, B.answer[1] + 20] : corner(cur.q, 0)) : null;
  const edgeOn = (a, b) => on.has(a) && on.has(b);
  const below = k => { const [x, y, w, h] = B[k]; return [x + w / 2, y + h]; };
  const qv = run.searches[0].qvec, nums = `[${Array.from(qv.slice(0, 3), v => v.toFixed(2)).join(', ')}, …]  384 numbers`;
  const qBub = !cur.q || ['prompt', 'llm', 'answer'].includes(cur.q) ? null
    : { text: cur.q === 'q' ? `"${SCEN[sc].q}"` : nums, at: below(cur.q), tone: cur.q === 'q' ? '' : 'num' };
  const hotPiece = kept.length ? chunks[kept[0]] : null;
  const pBub = hotPiece && (cur.link === 'hit' || cur.pull === 'prompt') ? { text: `"${hotPiece.text.split('.')[0]}."`, at: cur.pull === 'prompt' ? below('prompt') : below('store'), tone: 'piece' } : null;
  const stats = [
    ['Pieces in the store', cur.dots === 'store' ? chunks.length : '–'],
    ['Values per piece', cur.dots === 'embed' || cur.dots === 'store' ? 384 : '–'],
    ['Best match', on.has('search') || cur.pull || (sc === 'miss' && cur.answer) ? best.score.toFixed(2) : '–'],
    ['Pieces sent to the AI', sc === 'none' ? (cur.answer || cur.bypass ? 0 : '–') : cur.pull ? kept.length : sc === 'miss' && cur.answer ? 0 : '–'],
  ];

  return <div className="r2main">
    <section className="r2stage">
      <div className="r2head"><h2>{cur.h}</h2><span className="r2count">{step} / {last}</span></div>
      <div className="pipe">
        <svg viewBox="0 0 1010 570" role="img" aria-label="The RAG pipeline">
          <defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#6b7a99" /></marker>
            <marker id="ahOn" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#1ea7e8" /></marker></defs>
          <text x="20" y="26" className="plane">ONCE, BEFORE ANY QUESTION: INDEXING</text>
          <text x="20" y="306" className="plane">FOR EVERY QUESTION: RETRIEVE → AUGMENT → GENERATE</text>
          {EDGES.map(([a, b]) => { const o = edgeOn(a, b) && sc !== 'none'; return <path key={a + b} d={edgePath(a, b)} className={'pedge' + (o ? ' on' : '')} markerEnd={o ? 'url(#ahOn)' : 'url(#ah)'} />; })}
          <path d={STORE_SEARCH} className={'pedge dash' + (on.has('search') && on.has('store') ? ' on' : '')} />
          <text x="520" y="248" className="plab">compare</text>
          <path d={STORE_PROMPT} className={'pedge' + (cur.pull ? ' on' : '')} markerEnd={cur.pull ? 'url(#ahOn)' : 'url(#ah)'} />
          <text x="693" y="262" className="plab">best piece</text>
          <path d={LLM_ANSWER} className={'pedge' + (on.has('answer') && sc !== 'miss' ? ' on' : '')} markerEnd="url(#ah)" />
          {sc === 'none' && <><path d={BYPASS} className={'pedge dash bad' + (cur.bypass ? ' on' : '')} markerEnd="url(#ah)" /><text x="455" y="462" className="plab bad" textAnchor="middle">straight to the AI: nothing looked up</text></>}
          {sc === 'miss' && <><path d={LOOP} className={'pedge dash warn' + (cur.loop ? ' on' : '')} markerEnd="url(#ah)" /><text x="485" y="482" className="plab warn" textAnchor="middle">search again</text>
            <path d="M485,414 C485,500 700,520 700,505" className={'pedge dash warn' + (cur.answer ? ' on' : '')} markerEnd="url(#ah)" /></>}
          {Object.entries(B).map(([k, [x, y, w, h, t, sub]]) => {
            const lit = on.has(k), isAns = k === 'answer', tone = isAns && cur.answer ? cur.answer.tone : '';
            if (isAns && !cur.answer) return <g key={k} className="pbox"><rect x={x} y={y} width={w} height={h} rx="10" className="dim" /><text x={x + 14} y={y + 26} className="pt dimt">Answer</text></g>;
            return <g key={k} className={'pbox' + (lit ? ' lit' : '') + (tone ? ' ' + tone : '') + (sc === 'none' && ['pages', 'chunk', 'embed', 'store', 'qembed', 'search', 'prompt'].includes(k) ? ' off' : '')}>
              <rect x={x} y={y} width={w} height={h} rx="10" />
              <text x={x + 14} y={y + 24} className="pt">{t}</text>
              {(() => {
                if (k === 'q' && cur.q) return wrap(`"${run.question || SCEN[sc].q}"`, 20).slice(0, 2).map((l, j) => <text key={j} x={x + 14} y={y + 46 + j * 17} className="pin">{l}</text>);
                if (k === 'prompt' && cur.pull) { const f = chunks[kept[0]]?.text || ''; return <><text x={x + 14} y={y + 46} className="pin fact" style={{ fill: chunks[kept[0]]?.color }}>{'Fact: ' + f.slice(0, 13) + '…'}</text><text x={x + 14} y={y + 64} className="pin">{'Q: ' + SCEN[sc].q.slice(0, 16) + '…'}</text></>; }
                if (k === 'llm' && cur.pull) return <text x={x + 14} y={y + 46} className="pin">reads both</text>;
                return <text x={x + 14} y={y + 42} className="ps">{sub}</text>;
              })()}
              {isAns && wrap(cur.answer.text, 44).slice(0, 3).map((l, j) => <text key={j} x={x + 14} y={y + 48 + j * 17} className="pa">{l}</text>)}
              {isAns && <text x={x + 14} y={y + 102} className={'ptag ' + tone}>{cur.answer.tag}</text>}
            </g>;
          })}
          {cur.link && (() => { const tgt = cur.link === 'hit' ? best.i : best.i, [px, py] = slot('store', tgt, chunks.length, 7), [sx, sy] = mid('search');
            return <motion.path key={step + sc} d={`M${sx},${sy - 30} Q${(sx + px) / 2 - 40},${(sy + py) / 2} ${px},${py}`} fill="none" stroke={cur.link === 'hit' ? '#2ec27e' : '#e3b62c'} strokeWidth="3" strokeDasharray={cur.link === 'hit' ? undefined : '6 6'}
              initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: RM ? 0 : 1.1, delay: RM ? 0 : 0.8 }} />; })()}
          {cur.link && (() => { const [px, py] = slot('store', best.i, chunks.length, 7); return <motion.text key={'s' + step} x={px + 12} y={py - 8} className={'pscore ' + (cur.link === 'hit' ? 'hit' : 'weak')} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: RM ? 0 : 1.7 }}>{best.score.toFixed(2)}{cur.link === 'hit' ? ' ✓' : ' (too low)'}</motion.text>; })()}
          {chunks.map((c, i) => { const p = dotPos(c, i); const hot = cur.hot?.includes(i);
            return <motion.circle key={i} r={hot ? 7 : 5.5} fill={c.color} stroke={hot ? '#fff' : 'none'} strokeWidth="2"
              initial={false} animate={p ? { cx: p[0], cy: p[1], opacity: sc === 'none' ? 0 : 1 } : { cx: B.pages[0] + 20, cy: B.pages[1] + 50, opacity: 0 }}
              transition={{ duration: RM ? 0 : 1.1, delay: RM ? 0 : (hot && cur.pull ? 0.3 : i * 0.05), ease: 'easeInOut' }} />; })}
          {(() => { const p = qPos; return <motion.circle r="8" fill="#ffffff" stroke="#1ea7e8" strokeWidth="2.5" initial={false}
            animate={p ? { cx: p[0], cy: p[1], opacity: 1 } : { cx: mid('q')[0], cy: mid('q')[1] + 14, opacity: 0 }}
            transition={{ duration: RM ? 0 : 1.1, ease: 'easeInOut' }} />; })()}
          {qBub && <Bubble key={'q' + sc} {...qBub} />}
          {pBub && <Bubble key={'p' + sc} {...pBub} />}
        </svg>
        <div className="plegend"><span><i style={{ background: '#fff', border: '2px solid #1ea7e8' }} />the question</span>{PAGES.map(p => <span key={p.id}><i style={{ background: p.color }} />{p.title}</span>)}</div>
      </div>
    </section>
    <aside className="r2side">
      <div className="tp">
        <button className="b" disabled={step <= 0} onClick={() => go(step - 1)} aria-label="Back"><Icon d="M5 4h2.6v16H5zM20 4.6v14.8L9 12z" /></button>
        <button className="b main" onClick={() => { if (step >= last) setStep(0); setPlaying(p => !p); }}>{playing ? <><Icon d="M6 4h4v16H6zM14 4h4v16h-4z" /> Pause</> : <><Icon d="M7 4v16l13-8z" /> Play</>}</button>
        <button className="b" disabled={step >= last} onClick={() => go(step + 1)} aria-label="Forward"><Icon d="M16.4 4H19v16h-2.6zM4 4.6v14.8L15 12z" /></button>
      </div>
      <div className="tp2">
        <button className="b" onClick={() => { setStep(0); setPlaying(false); }}><Icon d="M12 5V2L7 6l5 4V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z" /> Reset</button>
        <button className="b" disabled={step >= last} onClick={() => go(last)}><Icon d="M4 5v14l8-7zM12 5v14l8-7z" /> Skip to end</button>
      </div>
      <label className="spd">Speed <input type="range" min="0.5" max="2" step="0.25" value={speed} onChange={e => setSpeed(+e.target.value)} /><b>{speed.toFixed(1)}x</b></label>
      <p className="lbl">Pipeline</p>
      <div className="seg3 col">{Object.entries(SCEN).map(([k, v]) => <button key={k} aria-pressed={sc === k} onClick={() => pick(k)}>{v.label}</button>)}</div>
      <div className="stats2">{stats.map(([k, v]) => <div className="kv" key={k}><span>{k}</span><b>{v}</b></div>)}</div>
      <div className="say2">{cur.s}</div>
    </aside>
  </div>;
}
