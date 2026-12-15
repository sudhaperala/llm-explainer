import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Background } from '../canvases.jsx';
import { chunk, PRESETS, SHOP } from './docs.js';
import { runAgent } from './agent.js';
import { Flow, STAGE_STEP } from './graphics.jsx';
import { DocsView, ChunkView, EmbedView, StoreView, PlanView, SearchView, AugmentView, GenerateView, AnswerView } from './views.jsx';
import REC from './recorded.json';
import './rag.css';

const STEPS = [
  ['Documents', "the shop's own help pages"], ['Chunking', 'cut into small pieces'], ['Embeddings', 'each piece becomes 384 numbers'], ['Vector store', 'pieces placed by meaning'],
  ['Plan', 'the agent decides what to search'], ['Search & grade', 'find pieces, keep the good ones'], ['Augment', 'add them to the prompt'], ['Generate', 'the model writes the answer'], ['Check & answer', 'verify, cite, compare'],
];
const CAPS = [
  'RAG starts with your own documents: here, the help pages of a made-up online shop.',
  'Chunking: the pages are cut into pieces, so a search can return just the part that answers.',
  'Embeddings: a small model turns every piece into 384 numbers that capture its meaning.',
  'Vector store: the pieces are stored by their numbers, so similar meanings sit close together.',
  'Plan: the agent reads the question and decides what to search for.',
  'Search and grade: find the closest pieces, then keep only the ones that really match.',
  'Augment: the kept pieces are added to the prompt, right above the question.',
  'Generate: the model writes the answer from those facts, word by word.',
  'Check and answer: the agent checks the answer, cites its source, and compares with no RAG.',
];
const VIEWS = [DocsView, ChunkView, EmbedView, StoreView, PlanView, SearchView, AugmentView, GenerateView, AnswerView];
const OPTS = { topK: 2, minScore: 0.5 }; // the settings the runs were recorded with

function say(step, run, index) {
  switch (step) {
    case 0: return 'A language model only knows what it read during training. Your shop rules, your policies and last week\'s changes are not in there. RAG (retrieval-augmented generation) looks them up at answer time instead.';
    case 1: return `${index?.n ?? '…'} pieces. Cutting is plain code: by sentence, paragraph or page. The size is a trade-off between being precise and keeping enough context.`;
    case 2: return 'The meaning model reads each piece and writes 384 numbers. Two pieces that mean similar things get similar numbers, even with different words. This runs once, when the documents are added or changed.';
    case 3: return 'All the pieces and their numbers are saved together. That is the vector store. Now any question can be compared with every piece in a split second.';
    case 4: return 'Agentic RAG lets the AI take decisions in a loop: plan the search, look at what came back, try again if needed, and stop when it can\'t help. Plain RAG always does one search and always answers.';
    case 5: return run?.kept?.length === 0 ? 'Nothing reached the minimum match, even after a second try. The agent will not let the model guess.' : 'The search scores every piece against the question (0 to 1). A rule keeps the best few, and only if they score high enough. That rule is the agent\'s quality filter.';
    case 6: return 'The prompt is now: instructions + the found facts + your question. The model has never seen these facts before; they are just in front of it for this one answer.';
    case 7: return 'The model writes the answer word by word, copying from the facts. The coloured words came straight from a found piece.';
    default: return run?.final?.by === 'rule' ? 'Knowing when to say "I don\'t know" is part of a good agent. A wrong answer about refunds or delivery costs more than a hand-over.' : 'Before sending, the agent checks that every number in the answer is in the sources, that every part of the question is answered, and that the answer is close in meaning to them. The source is shown, so a person can check it.';
  }
}

// The vector store for a piece size: the recorded numbers for every piece.
const indexes = {};
function getIndex(size, updated) {
  const key = size + (updated ? '+upd' : '');
  if (!indexes[key]) {
    const chunks = chunk(size, updated), r = REC.indexes[key];
    indexes[key] = { key, chunks, vecs: r.vecs.map(v => Float32Array.from(v)), toks: r.toks, n: chunks.length, status: 'ready' };
  }
  return indexes[key];
}
const wait = ms => new Promise(r => setTimeout(r, ms));

const Icon = ({ d }) => <svg viewBox="0 0 24 24"><path fill="currentColor" d={d} /></svg>;

export default function RagApp() {
  const runSeq = useRef(0);
  const [opts, setOpts] = useState({ size: 'paragraph', updated: false });
  const [run, setRun] = useState(null);
  const [step, setStepRaw] = useState(0);
  const [follow, setFollow] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [movie, setMovie] = useState(false); // playing everything on its own, like a film
  const [card, setCard] = useState(null); // the title card shown at each new scene
  const shownAt = useRef(0);
  const speedRef = useRef(speed); speedRef.current = speed;
  const index = getIndex(opts.size, opts.updated);

  // Replay one recorded run: the real agent code runs again, and each model call returns what the model really said, at a watchable pace.
  const ask = useCallback((question, updated) => {
    const id = ++runSeq.current, store = getIndex('paragraph', updated), calls = [...REC.runs[question + (updated ? '|upd' : '')]];
    const alive = () => runSeq.current === id, pace = ms => wait(ms / speedRef.current);
    setRun({ id, question, store, storeKey: store.key, opts: OPTS, stage: 'question', reached: ['question'], trace: [], plan: { raw: '' }, searches: [], retried: false, regen: false });
    const set = f => setRun(r => (r && r.id === id ? f(r) : r));
    const api = {
      gen: async (_messages, _maxNew, onText) => {
        const c = calls.shift(); let text = '';
        await pace(500);
        for (const b of c.bits) { if (!alive()) break; text += b; onText?.(text); await pace(70); }
        return { text: c.text, ms: c.ms, promptLen: c.promptLen, outLen: c.outLen };
      },
      beat: () => pace(4200),
      embed: async () => { const c = calls.shift(); await pace(700); return { vecs: c.vecs.map(v => Float32Array.from(v)), toks: c.toks }; },
    };
    runAgent({ question, store, opts: OPTS, api, set, alive })
      .catch(err => { if (err.message !== 'stale') set(r => ({ ...r, error: err.message, done: true })); });
  }, []);

  const qRef = useRef(PRESETS[0]);
  const play = useCallback(q => { // the movie: indexing scenes first, then the agent answers
    if (q) qRef.current = q;
    runSeq.current++; setRun(null); setFollow(false); setStepRaw(0); setMovie(true);
  }, []);
  const started = useRef(false);
  useEffect(() => { if (!started.current) { started.current = true; play(PRESETS[0]); } }, [play]);
  useEffect(() => { // indexing scenes advance on a timer; at the end of step 3 the agent starts and the film follows it
    if (!movie || run) return;
    const t = setTimeout(() => { if (step < 3) setStepRaw(step + 1); else { setFollow(true); ask(qRef.current, optsRef.current.updated); } }, [6500, 6500, 8000, 7500][step] / speed);
    return () => clearTimeout(t);
  }, [movie, step, run, speed, ask]);
  useEffect(() => { if (movie && run?.done) { const t = setTimeout(() => setMovie(false), 500); return () => clearTimeout(t); } }, [movie, run?.done]);
  useEffect(() => { // title card at each new scene of the movie
    if (!movie) return;
    setCard(step); const t = setTimeout(() => setCard(null), 1600 / Math.max(1, speed)); return () => clearTimeout(t);
  }, [movie, step, speed]);

  // follow the agent: the open step moves along with it
  useEffect(() => { // one scene at a time, each on screen long enough to watch
    if (!follow || !run?.stage) return;
    const target = STAGE_STEP[run.stage]; if (step === target) return;
    const left = step < 4 || step > target ? 0 : 5500 / speed - (performance.now() - shownAt.current); // time since this scene began
    const t = setTimeout(() => setStepRaw(s => (s < target ? Math.max(s + 1, 4) : target)), Math.max(0, left));
    return () => clearTimeout(t);
  }, [follow, run?.stage, step, speed]);
  useEffect(() => { shownAt.current = performance.now(); }, [step]);
  const setStep = useCallback(i => { setStepRaw(Math.max(0, Math.min(8, i))); setFollow(false); setMovie(false); }, []);
  const askNow = text => { qRef.current = text; setMovie(false); setFollow(true); ask(text, opts.updated); };
  const optsRef = useRef(opts); optsRef.current = opts;

  useEffect(() => {
    const k = e => { if (e.key === 'ArrowRight') setStep(step + 1); else if (e.key === 'ArrowLeft') setStep(step - 1); };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, [step, setStep]);

  const setOpt = (k, v) => setOpts(o => ({ ...o, [k]: v }));
  const changed = run && run.storeKey !== getIndex('paragraph', opts.updated).key;
  const busy = run && !run.done;
  const View = VIEWS[step];
  const kv = (k, v) => <div className="kv" key={k}><span>{k}</span><b>{v}</b></div>;

  return <>
    <div className="glow-a" /><div className="glow-b" /><Background />
    <header className="top">
      <div className="brand"><h1>How <span className="g">agentic RAG</span> answers from your documents</h1><p>A short animated film of RAG: pick a question and watch the data move through every step.</p></div>
      <div className="topright"><div className="pill ready" role="status"><span className="dot" /><span>Replaying real model runs · no download</span></div></div>
    </header>

    <section className="ask">
      <div className="presets big"><span className="lbl">Pick a question for {SHOP}'s help desk</span>{PRESETS.map(p => <button key={p} className={'preset' + (run?.question === p ? ' on' : '')} onClick={() => { qRef.current = p; setMovie(true); setFollow(true); ask(p, opts.updated); }}>{p}</button>)}</div>
    </section>

    <main className="main rag">
      <nav className="rail card" aria-label="Steps">
        {STEPS.map(([t, s], i) => <div key={i} className="railitem">
          {i === 0 && <p className="railhead">Indexing · once</p>}{i === 4 && <p className="railhead">Agent loop · each question</p>}
          <button className={'stepbtn' + (i === step ? ' on' : '') + (i < 4 ? ' done' : run?.reached?.some(r => STAGE_STEP[r] === i) || (i === 8 && run?.final) ? ' done' : '')} onClick={() => setStep(i)}>
            <span className="n">{i}</span><span><b>{t}</b><small>{s}</small></span></button></div>)}
      </nav>

      <section className="stage">
        <div className="card flowcard"><Flow index={index} run={run} step={step} setStep={setStep} scene={movie && !run && step < 4 ? step : null} /></div>
        <div><div className="counter">STEP {step} OF 8 · {step < 4 ? 'INDEXING' : 'AGENT LOOP'}</div><div className="caption" aria-live="polite">{CAPS[step]}</div></div>
        <div className="view card">
          <AnimatePresence>{card !== null && <motion.div key={'card' + card} className="scene" initial={{ opacity: 0, scale: 1.06 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.97 }} transition={{ duration: 0.45 }}>
            <small>{card < 4 ? 'Indexing' : 'Agent loop'} · step {card} of 8</small><b>{STEPS[card][0]}</b><span>{STEPS[card][1]}</span></motion.div>}</AnimatePresence>
          <AnimatePresence mode="wait">
            <motion.div key={step + ':' + (step < 4 ? index.key : run?.id)} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.25 }}>
              {step >= 4 && !run ? <p className="empty">Pick a question above.</p>
                : <View index={index} run={run} opts={opts} setOpt={setOpt} cfg={REC.cfg} setStep={setStep} />}
              {run?.error && step >= 4 && <p className="note" style={{ color: 'var(--pink)' }}>Something went wrong while replaying: {run.error}</p>}
            </motion.div>
          </AnimatePresence>
        </div>
      </section>

      <aside className="side card">
        <div className="transport">
          <button className="ctl" disabled={step <= 0} onClick={() => setStep(step - 1)} title="Back (Left arrow)" aria-label="Back one step"><Icon d="M5 4h2.6v16H5zM20 4.6v14.8L9 12z" /></button>
          <button className="ctl primary" onClick={() => (movie ? setMovie(false) : play(run?.question || qRef.current))} title="Play everything from the start, like a film">{movie ? '❚❚ Pause' : '▶ Play the movie'}</button>
          <button className="ctl" disabled={step >= 8} onClick={() => setStep(step + 1)} title="Forward (Right arrow)" aria-label="Forward one step"><Icon d="M16.4 4H19v16h-2.6zM4 4.6v14.8L15 12z" /></button>
        </div>
        <div className="transport-2">
          <button className={'ctl' + (follow ? ' on' : '')} disabled={!run} onClick={() => setFollow(f => !f)} title="The open step moves along with the agent">{follow ? '● Following' : 'Follow agent'}</button>
          <button className="ctl" disabled={!run} onClick={() => askNow(run.question)} title="Only the agent part again, for this question">↺ Agent again</button>
        </div>
        <label className="slider">Speed <output>{speed}x</output><input type="range" min="0.5" max="3" step="0.5" value={speed} onChange={e => setSpeed(+e.target.value)} /></label>
        <label className="check1"><input type="checkbox" checked={opts.updated} onChange={e => setOpt('updated', e.target.checked)} /> Return policy changed to 60 days</label>
        {changed && <button className="ctl primary again" onClick={() => askNow(run.question)}>Ask again with the new policy</button>}
        <div className="trace">
          <p className="h">Agent log {busy && <span className="live">● running</span>}</p>
          {run?.trace?.length ? <ol>{run.trace.map((t, i) => <li key={i} className={t.who}><span className="tt">{(t.t / 1000).toFixed(1)}s</span><span className={'who ' + t.who}>{t.who === 'ai' ? 'AI' : t.who === 'store' ? 'SEARCH' : 'RULE'}</span>{t.text}</li>)}</ol> : <p className="cvnote">Each decision the agent makes appears here.</p>}
        </div>
        <div className="stats">
          {kv('Help pages', 4)}{kv('Pieces in the store', index.n)}{kv('Numbers per piece', 384)}
          {kv('Meaning model', 'all-MiniLM-L6')}{kv('Chat model', 'Qwen3 0.6B')}
          {run?.prompt?.len && kv('Prompt tokens', run.prompt.len)}
        </div>
        <div className="say"><p className="h">What is happening</p><p>{say(step, run, index)}</p></div>
      </aside>
    </main>

    <footer>
      This page replays real runs, recorded on {REC.recorded}: the same agent code ran with the meaning model <a href="https://huggingface.co/Xenova/all-MiniLM-L6-v2" target="_blank" rel="noopener">all-MiniLM-L6-v2</a> and the chat model <a href="https://huggingface.co/onnx-community/Qwen3-0.6B-ONNX" target="_blank" rel="noopener">Qwen3-0.6B</a> (both Apache 2.0), and every number and word shown is what they produced.
      Nothing is downloaded and nothing is sent anywhere. {SHOP} and its help pages are made up for this demo. The chat model is about a thousand times smaller than the ones in ChatGPT or Claude, so it can still slip; the agent's checks are there to catch that.
      To see a model run live in your browser, open the <a href="#/">LLM tab</a>.
    </footer>
  </>;
}
