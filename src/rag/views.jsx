import { useLayoutEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { RM } from '../canvases.jsx';
import { PAGES, DAYS, SIZES, SHOP } from './docs.js';
import { Barcode, NumGrid, MeaningMap } from './graphics.jsx';
import { NO_ANSWER, words as contentWords } from './agent.js';

const fade = (i, speed = 1) => ({ initial: { opacity: 0, y: 12 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.35, delay: RM ? 0 : i * 0.06 / speed } });
const Wait = ({ what }) => <p className="empty">{what}<br /><span style={{ fontSize: 15 }}>The diagram above shows where the agent is right now.</span></p>;
const Who = ({ k }) => <span className={'who ' + k}>{k === 'ai' ? 'AI' : k === 'emb' ? 'MEANING' : k === 'store' ? 'SEARCH' : 'RULE'}</span>;
const Seg = ({ value, set, opts }) => <div className="seg">{Object.entries(opts).map(([k, o]) => <button key={k} aria-pressed={value === k} onClick={() => set(k)}>{o.label}<small> · {o.hint}</small></button>)}</div>;

// 0 ---------------------------------------------------------------
export function DocsView({ opts, setOpt }) {
  return <>
    <div className="vhead"><p className="h">The knowledge base: {SHOP}'s help pages</p>
      <button className={'ctl upd' + (opts.updated ? ' on' : '')} onClick={() => setOpt('updated', !opts.updated)}>{opts.updated ? '↺ Undo the policy change' : `✎ Change the return policy: ${DAYS.old} → ${DAYS.new} days`}</button></div>
    <div className="pages">{PAGES.map((p, i) => <motion.div key={p.id} className="page" style={{ '--c': p.color }} {...fade(i)}>
      <div className="ptitle"><span>{p.icon}</span>{p.title}</div>
      {p.paras.map((t, k) => { const parts = t.split('{DAYS}'); return <p key={k}>{parts[0]}{parts.length > 1 && <><mark className={opts.updated ? 'new' : ''}>{opts.updated ? DAYS.new : DAYS.old}</mark>{parts[1]}</>}</p>; })}
    </motion.div>)}</div>
    <p className="note"><b>{SHOP} is a made-up shop</b>, so the AI model has never seen these pages. Ask it about them without RAG and it can only guess (step 8 shows this). RAG fixes that: it finds the right lines and hands them to the model with the question.</p>
    <p className="note">Click <b>Change the return policy</b> and ask "How many days do I have to return an item?" again. The answer changes at once. <b>No retraining</b>: the page is just re-read. That is why companies use RAG for facts that change.</p>
  </>;
}

// 1 ---------------------------------------------------------------
export function ChunkView({ index, opts, setOpt }) {
  const byPage = PAGES.map(p => ({ p, cs: index.chunks.filter(c => c.page === p.id) }));
  return <>
    <div className="vhead"><p className="h">{index.chunks.length} pieces ("chunks")</p><Seg value={opts.size} set={v => setOpt('size', v)} opts={SIZES} /></div>
    <div className="chunks">{byPage.map(({ p, cs }) => <div key={p.id} className="cpage" style={{ '--c': p.color }}>
      <div className="ptitle"><span>{p.icon}</span>{p.title}</div>
      <div className="cflow">{cs.map((c, k) => <motion.span key={opts.size + c.i} className="chunk" {...fade(c.i * 0.4)}>
        {k > 0 && <span className="cut">✂</span>}<span className="cnum">{c.i + 1}</span>{c.text}</motion.span>)}</div>
    </div>)}</div>
    <p className="note">The pages are cut into pieces so the search can return <b>just the part that answers</b>, not a whole page. Try the sizes. <b>Small</b> pieces can lose context: "Smaller orders pay $4.99" no longer says it is about delivery. <b>Large</b> pieces bring lots of extra text that the model must read past.</p>
    <p className="note">Real systems often cut every 200–1,000 tokens and let neighbouring pieces <b>overlap</b> a little, so no sentence is cut off from its meaning. (The agent's searches on this page use <b>Medium</b>; the other sizes change steps 1 to 3.)</p>
  </>;
}

// 2 ---------------------------------------------------------------
export function EmbedView({ index, run }) {
  const [sel, setSel] = useState(0), c = index.chunks[Math.min(sel, index.chunks.length - 1)], v = index.vecs[Math.min(sel, index.chunks.length - 1)];
  const q = run?.searches?.[0];
  return <div className="split wide">
    <div>
      <p className="h">Every piece becomes 384 numbers</p>
      {q && <div className="brow2 query"><div className="lab">🔎 your search: "{q.q}"</div><Barcode vec={q.qvec} /></div>}
      <div className="codes">{index.chunks.map((ch, i) => <button key={index.key + i} className={'brow2' + (i === sel ? ' on' : '')} onClick={() => setSel(i)} style={{ '--c': ch.color }}>
        <div className="lab"><span className="cnum">{i + 1}</span>{ch.text}</div><Barcode vec={index.vecs[i]} delay={i * 0.05} /></button>)}</div>
      <p className="cvnote">Each stripe is one number: <span style={{ color: 'var(--brand)' }}>blue</span> above zero, <span style={{ color: 'var(--pink)' }}>pink</span> below. Pieces about the same thing get similar patterns. <b style={{ color: 'var(--text)' }}>Click a piece</b> to look closer.</p>
    </div>
    <div className="emb1">
      <p className="h">Piece {sel + 1}, step by step</p>
      <div className="etext" style={{ borderColor: c.color }}>{c.text}</div>
      <div className="arrow">↓ cut into tokens</div>
      <div className="wp">{(index.toks?.[sel] || []).map((t, k) => <span key={k}>{t}</span>)}</div>
      <div className="arrow">↓ the meaning model ({index.toks?.[sel]?.length || '…'} tokens in, 384 numbers out)</div>
      <NumGrid key={index.key + sel} vec={v} />
      <p className="cvnote">These 384 numbers are the piece's <b style={{ color: 'var(--text)' }}>embedding</b>: its meaning as a point in space. They come from a small model (all-MiniLM-L6) that was trained on millions of sentence pairs to put similar meanings close together. Big systems use 768 to 3,072 numbers.</p>
    </div>
  </div>;
}

// 3 ---------------------------------------------------------------
export function StoreView({ index, run }) {
  const [sel, setSel] = useState(-1), same = run?.storeKey === index.key;
  const qs = same ? run.searches : [], kept = same ? run.kept || run.searches.flatMap(s => s.kept) : [];
  return <div className="split wide">
    <div>
      <p className="h">The vector store: {index.chunks.length} pieces, placed by meaning</p>
      <MeaningMap store={index} queries={qs} kept={kept} sel={sel} setSel={setSel} />
      <div className="legend">{PAGES.map(p => <span key={p.id}><i style={{ background: p.color, borderRadius: '50%' }} />{p.title}</span>)}{qs.length > 0 && <span>☆ your search{qs.length > 1 ? 'es' : ''}</span>}</div>
    </div>
    <div>
      <p className="note" style={{ marginTop: 0 }}>Every dot is one piece. <b>Close dots mean close meaning</b>: notice the pieces of the same page sitting near each other, even though nobody sorted them.</p>
      {qs.length > 0 ? <p className="note">The star is your search, turned into 384 numbers by the same model and dropped onto the map. <b style={{ color: 'var(--green)' }}>Green lines</b> lead to the pieces the agent kept.</p> : <p className="note">Ask a question: it lands here as a star, next to the pieces that match its meaning.</p>}
      <p className="note">A real map has 384 directions; this picture squeezes it into 2, so some distances look a bit off. The search itself always uses all 384 numbers.</p>
      <p className="note">Real systems keep millions of pieces in a <b>vector database</b> (for example OpenSearch, pgvector or Pinecone) that finds the nearest ones in milliseconds.</p>
      {sel >= 0 && <div className="etext" style={{ borderColor: index.chunks[sel].color, marginTop: 12 }}><b>Piece {sel + 1}:</b> {index.chunks[sel].text}</div>}
    </div>
  </div>;
}

// 4 ---------------------------------------------------------------
export function PlanView({ run }) {
  if (!run?.plan?.raw && run?.stage !== 'plan') return <Wait what="The agent hasn't planned yet." />;
  const qs = run.plan.queries;
  return <>
    <p className="h">The agent decides what to search for <Who k="ai" /></p>
    <div className="planrow">
      <div className="bubble user">{run.question}</div>
      <div className="arrow big">→ <small>chat model</small> →</div>
      <div className="qlist">{qs ? qs.map((q, i) => <motion.div key={i} className="qitem" {...fade(i)}>🔎 {q}</motion.div>) : <div className="qitem">{run.plan.raw || 'thinking'}<span className="cursor" /></div>}
        {run.plan.retry && <motion.div className="qitem retry" {...fade(2)}>↻ second try: {run.plan.retry}</motion.div>}</div>
    </div>
    {run.plan.ms && <p className="cvnote">The model's exact reply (it took {(run.plan.ms / 1000).toFixed(1)} s when recorded): <code>{run.plan.raw.replace(/\n/g, ' ⏎ ')}</code></p>}
    <p className="note">This is what makes it <b>agentic</b>: before searching, the AI plans. A message with two questions gets <b>two searches</b>, so each part finds its own facts. Plain RAG would search once with the whole message.</p>
    <p className="note">If the search finds nothing good, the agent comes back here and <b>tries other words</b> (the yellow loop in the diagram). After a second miss it stops instead of guessing.</p>
  </>;
}

// 5 ---------------------------------------------------------------
export function SearchView({ run, opts }) {
  if (!run?.searches?.length) return <Wait what="The agent hasn't searched yet." />;
  const store = run.store;
  return <>
    <p className="h">Search <Who k="store" /> then grade <Who k="code" /> · keep the best {run.opts.topK} per search, only if at least {run.opts.minScore.toFixed(2)}</p>
    {run.searches.map((s, k) => {
      const top = s.res.slice(0, 6), best = store.chunks[s.res[0].i];
      return <div key={k} className="search">
        <div className="sq">{s.round > 1 ? '↻ second try: ' : '🔎 '}"{s.q}"</div>
        <div className="brow3 head"><div>piece</div><div>match by meaning (0 to 1)</div><div /><div>shared words</div></div>
        {top.map((r, j) => {
          const c = store.chunks[r.i], keep = s.kept.includes(r.i);
          return <div key={j} className={'brow3' + (keep ? ' keep' : '')}>
            <div className="lab" title={c.text}><span className="cnum" style={{ background: c.color }}>{r.i + 1}</span>{c.text}</div>
            <div className="track"><motion.div className="fill" initial={{ width: 0 }} animate={{ width: `${Math.max(0, r.score) * 100}%` }} transition={{ duration: RM ? 0 : 0.7, delay: RM ? 0 : j * 0.06 }} />
              <div className="thr" style={{ left: `${run.opts.minScore * 100}%` }} /></div>
            <div className="pct">{r.score.toFixed(2)}{keep && <span className="tag"> ✓</span>}</div>
            <div className="kw">{r.shared.length ? r.shared.join(', ') : <span>none</span>}</div>
          </div>;
        })}
        {s.res[0].shared.length === 0 && <p className="note" style={{ color: 'var(--cyan)' }}>The best piece ("{best.text.slice(0, 40)}…") shares <b>no words</b> with the search, yet it wins: the search goes by <b>meaning</b>, not by keywords.</p>}
        {!s.kept.length && <p className="note" style={{ color: 'var(--amber)' }}>No piece reaches {run.opts.minScore.toFixed(2)}. The grade rule throws them all away, because a weak match would only tempt the model to guess.</p>}
      </div>;
    })}
    <Math1 run={run} />
    <p className="note">The <span className="thrk" /> line is the minimum match ({run.opts.minScore.toFixed(2)}), and the agent keeps at most {run.opts.topK} pieces per search ("top-k"). A lower line keeps weaker matches and risks off-topic facts; a higher one says "I don't know" more often. Big systems often add a <b>re-ranker</b> here: a second model that re-orders the top results more carefully.</p>
  </>;
}
function Math1({ run }) { // how one match score is worked out
  const s = run.searches[0], r = s.res[0], v = run.store.vecs[r.i], n = 6;
  return <div className="math">
    <p className="h" style={{ margin: '0 0 8px' }}>How a match score is worked out</p>
    <div className="mrow"><span>search</span>{Array.from(s.qvec.slice(0, n), (x, i) => <b key={i}>{x.toFixed(2)}</b>)}<em>… 384</em></div>
    <div className="mrow"><span>piece {r.i + 1}</span>{Array.from(v.slice(0, n), (x, i) => <b key={i}>{x.toFixed(2)}</b>)}<em>… 384</em></div>
    <div className="mrow"><span>multiply</span>{Array.from(v.slice(0, n), (x, i) => <b key={i} className="pr">{(x * s.qvec[i]).toFixed(3)}</b>)}<em>…</em></div>
    <p className="cvnote">Multiply the two lists number by number and add up all 384 results: <b style={{ color: 'var(--green)' }}>{r.score.toFixed(2)}</b>. This is the <b style={{ color: 'var(--text)' }}>cosine similarity</b>. 1 means the same meaning, 0 means unrelated.</p>
  </div>;
}

// 6 ---------------------------------------------------------------
export function AugmentView({ run, cfg }) {
  if (run?.final?.by === 'rule') return <><p className="h">Augment</p><p className="empty">Skipped: nothing good was found, so the agent didn't build a prompt. It sent the hand-over message instead (step 8).</p></>;
  if (!run?.prompt) return <Wait what="The agent hasn't built the prompt yet." />;
  const [sys, user] = run.prompt.msgs, store = run.store, kept = run.prompt.kept;
  const [factsPart, rest] = user.content.split('\n\nQuestion: '), [qPart, ...instr] = rest.split('\n\n');
  return <>
    <p className="h">The prompt the model receives <Who k="code" /></p>
    <div className="tmpl">
      <span className="sp">system:</span> <span className="sys">{sys.content}</span>{'\n\n'}
      <span className="sp">user:</span> Facts:{'\n'}
      {kept.map((i, k) => <motion.span key={i} className="fact" style={{ '--c': store.chunks[i].color }} initial={{ opacity: 0, x: -40 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.5, delay: RM ? 0 : 0.3 + k * 0.35 }}>- {store.chunks[i].text}<small>from {store.chunks[i].title}</small></motion.span>)}
      {'\n'}Question: <span className="usr">{qPart}</span>{'\n\n'}<span className="sys">{instr.join('\n\n')}</span>
    </div>
    <div className="budget"><span>Prompt size</span><div className="track"><motion.div className="fill" initial={{ width: 0 }} animate={{ width: `${Math.max(1.5, 100 * (run.prompt.len || 0) / (cfg?.context || 32768))}%` }} /></div><b>{run.prompt.len ? `${run.prompt.len} of ${(cfg?.context || 32768).toLocaleString()} tokens` : 'counting…'}</b></div>
    <p className="note"><b>Augment</b> just means "add to": the kept pieces are pasted into the prompt above your question. The model reads them like notes on a desk. It does not learn them, and they are gone after this answer.</p>
    <p className="note">The model can only read so much at once: its <b>context window</b> ({(cfg?.context || 32768).toLocaleString()} tokens here). That is why RAG sends only the few best pieces, not all the documents. The instruction at the end asks it to copy the rule first, then check it. Small models make fewer mistakes that way.</p>
  </>;
}

// 7 ---------------------------------------------------------------
// Where each answer word comes from: a word (or number) that is in a kept piece comes from that piece; the rest is the model's own wording.
export function sourceOf(word, facts) {
  const w = word.toLowerCase().replace(/[^a-z0-9.$]/g, '').replace(/\.$/, '');
  if (!w) return -1;
  if (/\d/.test(w)) { const n = w.replace(/[^0-9.]/g, ''); return facts.findIndex(f => (f.match(/\d+(?:\.\d+)?/g) || []).includes(n)); }
  const cw = contentWords(w); if (!cw.length) return -1;
  return facts.findIndex(f => contentWords(f).includes(cw[0]));
}
function FlyWord({ text, from, color, delay }) { // the word flies from its source card into place
  const ref = useRef();
  useLayoutEffect(() => {
    const el = ref.current, s = from?.(); if (!el || !s || RM || !el.animate) return;
    const a = el.getBoundingClientRect(), b = s.getBoundingClientRect();
    const dx = b.left + b.width / 2 - (a.left + a.width / 2), dy = b.top + b.height / 2 - (a.top + a.height / 2);
    el.animate([{ transform: `translate(${dx}px,${dy}px) scale(.5)`, opacity: 0.1 }, { transform: 'none', opacity: 1 }], { duration: 750, delay, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'backwards' });
    s.animate([{ boxShadow: `0 0 0 2px ${color}, 0 0 24px ${color}` }, { boxShadow: 'none' }], { duration: 600, delay });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <span ref={ref} className="fw" style={{ color }}>{text}</span>;
}
export function GenerateView({ run }) {
  const srcRefs = useRef([]), modelRef = useRef(), seen = useRef(0);
  if (run?.final?.by === 'rule') return <><p className="h">Generate</p><p className="empty">Skipped: with no facts to quote, the agent doesn't let the model answer. It would only guess.</p></>;
  if (!run?.gen) return <Wait what="The model hasn't started writing yet." />;
  const kept = run.prompt.kept, store = run.store, facts = kept.map(i => store.chunks[i].text);
  const toks = run.gen.text.replace(/\*\*/g, '').split(/(\s+)/);
  const first = seen.current; seen.current = toks.length; // words already shown don't fly again
  let fromFacts = 0, total = 0;
  const out = toks.map((t, i) => {
    if (!t.trim()) return t.includes('\n') ? <br key={i} /> : ' ';
    const lab = /^(Rule|Check|Answer):$/.exec(t);
    if (lab) return <span key={i} className={'gl ' + lab[1].toLowerCase()}>{lab[1]}</span>;
    const k = sourceOf(t, facts); total++; if (k >= 0) fromFacts++;
    const color = k >= 0 ? store.chunks[kept[k]].color : 'var(--violet-2)';
    return <FlyWord key={run.gen.try + ':' + i} text={t} from={k >= 0 ? () => srcRefs.current[k] : () => modelRef.current} color={color} delay={RM || i < first ? 0 : Math.min(2500, (i - first) * 35)} />;
  });
  return <>
    <p className="h">The model writes, word by word <Who k="ai" />{run.gen.try > 1 && <span className="who code" style={{ marginLeft: 8 }}>2ND TRY</span>}</p>
    <div className="sources">
      {kept.map((i, k) => <div key={i} ref={el => { srcRefs.current[k] = el; }} className="srccard" style={{ '--c': store.chunks[i].color }}><small>{store.chunks[i].title}</small>{store.chunks[i].text}</div>)}
      <div ref={modelRef} className="srccard model"><small>The AI model</small>its own words: grammar, linking words, the reply's tone</div>
    </div>
    <div className="genbox">{out}{!run.gen.done && <span className="cursor" />}</div>
    {run.gen.done && <p className="cvnote">{run.gen.outLen} tokens (it took {(run.gen.ms / 1000).toFixed(1)} s when recorded on an ordinary computer). <b style={{ color: 'var(--text)' }}>{total ? Math.round(100 * fromFacts / total) : 0}% of the words</b> came from the found pieces; the rest are the model's own wording.</p>}
    <p className="note">Watch each word fly in from where it came from: <b>coloured</b> words are in one of the pieces the agent found, <span style={{ color: 'var(--violet-2)' }}>violet</span> ones the model added itself. <span className="gl rule">Rule</span> copies the fact, <span className="gl check">Check</span> compares it with the question, <span className="gl answer">Answer</span> is what the customer gets. It's the same next-word loop as on the <a href="#/">LLM page</a>, only now the facts are in front of it.</p>
    {run.regen && <p className="note" style={{ color: 'var(--amber)' }}>The first answer failed a check (step 8), so the agent asked the model to write it again, this time answering every part and using only numbers from the facts.</p>}
  </>;
}
// Static version for the final answer: each word coloured by where it came from.
function Sourced({ text, run }) {
  const kept = run.kept || [], facts = kept.map(i => run.store.chunks[i].text);
  return text.split(/(\s+)/).map((t, i) => { if (!t.trim()) return t; const k = sourceOf(t, facts); return <span key={i} style={{ color: k >= 0 ? run.store.chunks[kept[k]].color : undefined }}>{t}</span>; });
}

// 8 ---------------------------------------------------------------
const IDEAS = [['Knowledge base', 0], ['Fresh facts, no retraining', 0], ['Chunking', 1], ['Embeddings', 2], ['Vector store', 3], ['Query planning', 4], ['Retry with other words', 4], ['Similarity search', 5], ['Top-k and minimum match', 5], ['Meaning, not keywords', 5], ['Augmented prompt', 6], ['Context window', 6], ['Grounded generation', 7], ['Self-check', 8], ['Sources (citations)', 8], ['Hand over when unsure', 8]];
export function AnswerView({ run, setStep }) {
  if (!run?.final) return <Wait what="The agent hasn't answered yet." />;
  const f = run.final, src = f.by === 'ai' ? run.store.chunks[f.cite] : null;
  return <>
    <div className="split">
      <div>
        <p className="h">What the customer gets</p>
        <div className="chat">
          <div className="bubble user">{run.question}</div>
          <motion.div className={'bubble bot' + (f.by === 'rule' ? ' hand' : '')} {...fade(1)}>{f.by === 'ai' ? <Sourced text={f.text} run={run} /> : f.text}
            {src && <div className="src" style={{ '--c': src.color }}>Source: {src.title} · "{src.text.slice(0, 70)}{src.text.length > 70 ? '…' : ''}"</div>}
            {f.by === 'rule' && <div className="src" style={{ '--c': 'var(--pink)' }}>Written by a rule, not the AI: nothing in the help pages matched.</div>}
          </motion.div>
        </div>
        {run.verify && f.by === 'ai' && <><p className="h" style={{ marginTop: 18 }}>The agent's checks <Who k="code" /></p>
          <div className="checks">{run.verify.checks.map((c, i) => <motion.div key={i} className={'check' + (c.ok ? ' ok' : ' bad')} {...fade(i + 2)}><span>{c.ok ? '✓' : '✗'}</span><b>{c.name}</b><em>{c.info}</em></motion.div>)}</div>
          {!f.ok && <p className="note" style={{ color: 'var(--amber)' }}>A check still failed after the second try. A real help desk would send this one to a person to look at.</p>}</>}
      </div>
      <div>
        <p className="h">The same model without the documents</p>
        <div className="vs2">
          <div className="col bad"><b>Without RAG: guessing</b><p>{run.plain?.text || (run.plain ? '' : 'Comes next…')}{run.plain && !run.plain.done && <span className="cursor" />}</p></div>
          <div className="col good"><b>With agentic RAG: {f.by === 'rule' ? 'honest' : 'grounded'}</b><p>{f.text === NO_ANSWER ? 'Says it doesn’t know, and hands over.' : f.text}</p></div>
        </div>
        <p className="note">Without the pages the model doesn't know {SHOP}'s rules, so it writes what sounds likely, often confidently wrong. <b>Same model, same question</b>: the only difference is the facts the agent found.</p>
      </div>
    </div>
    <p className="h" style={{ marginTop: 20 }}>RAG ideas on this page (click to open)</p>
    <div className="ideas">{IDEAS.map(([t, s]) => <button key={t} onClick={() => setStep(s)}>{t}<small>{s}</small></button>)}</div>
  </>;
}
