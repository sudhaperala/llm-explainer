import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Background } from './canvases.jsx';
import { TemplateView, TokensView, InsideView, ImportanceView, ChancesView, WheelView, AnswerView } from './views.jsx';

export const MODELS = {
  '360': { id: 'HuggingFaceTB/SmolLM2-360M-Instruct', short: '360M', name: 'SmolLM2 360M', params: '362 million', mb: 365 },
  '135': { id: 'HuggingFaceTB/SmolLM2-135M-Instruct', short: '135M', name: 'SmolLM2 135M', params: '135 million', mb: 137 },
};
const PRESETS = ['Why is the sky blue?', 'What is the capital of Telangana?', 'What documents can prove my home address?', 'Give me one tip for a job interview.', 'What is 12 + 7?', 'Write a short poem about the sea.'];
const STEPS = [
  ['What the model sees', 'your question, wrapped'],
  ['Tokens', 'text becomes numbers'],
  ['Inside the model', 'numbers per token, every layer'],
  ['What matters', 'which words drive the answer'],
  ['Chances', 'a score for every token'],
  ['Pick one', 'draw by the chances'],
  ['Repeat', 'the full answer, token by token'],
];
const CAPS = ['The model never sees just your question. It sees a script with roles.', 'Tokens: the text is cut into word pieces, and each piece becomes a number.', 'Inside: every token becomes a list of numbers, reworked layer after layer.', 'What matters: which words of your question steer the answer?', 'Chances: the model gives every token in its vocabulary a probability.', 'Pick: one token is drawn by those chances, then added to the text.', 'Repeat: the loop runs again, token by token, until the model says "done".'];
const VIEWS = [TemplateView, TokensView, InsideView, ImportanceView, ChancesView, WheelView, AnswerView];

function say(step, run, cfg) {
  const L = cfg?.layers ?? 32;
  switch (step) {
    case 0: return 'Your question is wrapped in a hidden script before the model sees it. The system line is an instruction from whoever runs the model; you normally never see it. Then everything is turned into tokens.';
    case 1: return `A computer can only calculate with numbers, so the text is cut into ${run.prompt.qTokens.length} tokens and each one is swapped for its number in the vocabulary. The same word always gets the same number.`;
    case 2: return `A single number says nothing about meaning, so each token becomes a long list of numbers (${cfg.hidden} here, many thousands in big models). The list is then reworked ${L} times, once per layer. At each layer, attention lets every token look at the tokens before it.`;
    case 3: return run.imp?.length ? `"${run.imp.reduce((a, b) => (a.share > b.share ? a : b)).text}" steers the answer most. Try your own question: the key word usually wins, while small words like "the" matter little. This is what attention learns to do, without anyone telling it where to look.` : 'The page is re-running the model with each word of your question removed, to measure which ones change the answer most.';
    case 4: return `The last layer gives a score to every one of the ${cfg.vocab.toLocaleString()} tokens, and the scores become chances that add up to 100%. The model never looks an answer up; it only has these chances. That is why small models can state wrong facts confidently. Click any word of the answer to see the chances at that spot.`;
    case 5: return run.temp === 0 ? 'With temperature 0 the model always takes the top token, so the same question always gets the same answer. Raise the temperature and ask again to see the answer change.' : 'The model draws one token at random, weighted by the chances. Likely tokens come up often, unlikely ones sometimes. That is why the same question can get different answers.';
    default: return `The picked token is added to the text and steps 1–5 run again: ${run.gen.length} times for this answer${run.secs ? `, in ${run.secs.toFixed(1)} seconds on your computer` : ''}. It stops when the model picks the "end" marker. Green tokens were easy; pink ones were close calls.`;
  }
}

// Which answer word steps 4 and 5 open on: a word the answer adds (not already in the question, not a small word like "the"),
// and among those the one where the model had the most real choice. Falls back to the least-sure spot.
const SMALL = new Set('the a an is are was were be been of to in on at for and or but it its this that these those with as by from your you i we they he she their there here what which who how why when can will would should could do does did not no yes so if then than also more most very just about into over some any all each one my me our us certainly sure absolutely indeed definitely course great good well hello hi okay ok here thanks thank happy glad help assist question answer let'.split(' '));
function lev(a, b) {
  const d = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) { let prev = d[0]; d[0] = i; for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = t; } }
  return d[b.length];
}
function keySpot(run) {
  const g = run.gen, qText = run.question.toLowerCase(), qWords = qText.match(/[a-z]+/g) || [], qNums = qText.match(/\d+/g) || [], cands = [];
  for (let i = 0; i < g.length; i++) {
    if (g[i].end) break;
    const t = g[i].text, prev = i ? g[i - 1].text : ' ', isNum = /^\s*\d/.test(t);
    const starts = i === 0 || /^\s/.test(t) || /\s$/.test(prev) || (isNum && !/\d$/.test(prev)); // a new word or number starts here
    if (!starts) continue;
    let w = t;
    for (let j = i + 1; j < g.length && !g[j].end && (isNum ? /^\d/ : /^[A-Za-z]/).test(g[j].text); j++) w += g[j].text;
    w = w.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!w) continue;
    if (isNum) { if (qNums.includes(w)) continue; } // a number from the question is not news
    else if (w.length < 3 || SMALL.has(w) || qWords.some(q => lev(q, w) <= Math.max(1, Math.floor(w.length / 3)))) continue; // small word, or already in the question (typos allowed)
    const sp = run.spots?.[i]; if (!sp) continue;
    cands.push([i, sp.top.find(x => x.id === g[i].id)?.raw ?? 0, isNum]);
  }
  if (!cands.length) return run.best ?? 0;
  const nums = cands.filter(c => c[2]); // an answer with a new number: that number is the key word
  return (nums.length ? nums : cands).reduce((a, b) => (b[1] < a[1] ? b : a))[0];
}

const Icon = ({ d }) => <svg viewBox="0 0 24 24"><path fill="currentColor" d={d} /></svg>;

export default function App() {
  const worker = useRef(null), runSeq = useRef(0);
  const [modelKey, setModelKey] = useState('360');
  const [status, setStatus] = useState({ state: 'loading', text: 'Starting…', pct: 0 });
  const [cfg, setCfg] = useState(null);
  const [run, setRun] = useState(null);
  const [q, setQ] = useState('');
  const [step, setStepRaw] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [temp, setTemp] = useState(0.4);
  const [layer, setLayer] = useState(0);
  const [sel, setSel] = useState(-1);
  const [spot, setSpot] = useState(-1); // which answer token steps 4 and 5 look at (-1 = the key word)
  const [rolling, setRolling] = useState(false); // walking through every answer word, one by one
  const model = MODELS[modelKey];
  const lastQ = useRef(PRESETS[0]), tempRef = useRef(temp);
  tempRef.current = temp;

  // With multi-core on, the page and the worker share one number: the newest question. A running answer sees it change and stops at once.
  const flag = useRef(typeof SharedArrayBuffer !== 'undefined' && self.crossOriginIsolated ? new Int32Array(new SharedArrayBuffer(4)) : null);
  const busyRef = useRef(false), modelRef = useRef(modelKey);
  modelRef.current = modelKey;

  const startRun = useCallback((question, keepStep) => {
    question = (question || '').trim(); if (!question || !worker.current) return;
    const id = ++runSeq.current; lastQ.current = question;
    setQ(question); setSel(-1); setSpot(-1); setRolling(false); if (keepStep === undefined) { setStepRaw(0); setPlaying(false); }
    setRun({ id, question, temp: tempRef.current, gen: [], done: false });
    if (!flag.current && busyRef.current) { // no shared number (e.g. Safari): restart the worker so the old answer stops; it reloads the model from the browser cache
      makeWorker.current(); return;
    }
    busyRef.current = true;
    if (flag.current) Atomics.store(flag.current, 0, id);
    worker.current.postMessage({ type: 'run', runId: id, question, temp: tempRef.current });
  }, []);

  // the model worker; switching models reloads inside it
  const makeWorker = useRef(null);
  useEffect(() => {
    makeWorker.current = () => {
      worker.current?.terminate(); busyRef.current = false;
      const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
      worker.current = w;
      if (flag.current) w.postMessage({ type: 'shared', buffer: flag.current.buffer });
      w.onmessage = onMsg;
      setStatus({ state: 'loading', text: 'Loading the model…', pct: 0 }); window.__ready = false;
      w.postMessage({ type: 'load', modelId: MODELS[modelRef.current].id });
    };
    const upd = (id, f) => setRun(r => (r && r.id === id ? f(r) : r));
    const onMsg = ({ data: m }) => {
      if (m.type === 'done' || m.type === 'imp' || m.type === 'runError') { if (m.type !== 'done') busyRef.current = false; }
      if (m.type === 'progress') setStatus({ state: 'loading', text: `Downloading the model… ${(m.loaded / 1e6).toFixed(0)} of ${(m.total / 1e6).toFixed(0)} MB`, pct: 100 * m.loaded / m.total });
      else if (m.type === 'ready') { setCfg(m.cfg); setLayer(0); setStatus({ state: 'ready', text: 'Model ready, running on your computer', pct: 100 }); window.__ready = true; startRun(lastQ.current, 0); }
      else if (m.type === 'error') { setStatus({ state: 'error', text: 'The model could not load: ' + m.message }); window.__error = m.message; }
      else if (m.type === 'prompt') upd(m.runId, r => ({ ...r, prompt: m, inside: { heat: m.heat, tower: m.tower } }));
      else if (m.type === 'spot') upd(m.runId, r => { const spots = r.spots ? r.spots.slice() : []; spots[m.index] = m; return { ...r, spots }; });
      else if (m.type === 'best') upd(m.runId, r => ({ ...r, best: m.index }));
      else if (m.type === 'token') upd(m.runId, r => ({ ...r, gen: [...r.gen, m] }));
      else if (m.type === 'done') upd(m.runId, r => ({ ...r, done: true, secs: m.secs }));
      else if (m.type === 'imp') upd(m.runId, r => ({ ...r, imp: m.imp }));
      else if (m.type === 'runError') upd(m.runId, r => ({ ...r, done: true, error: m.message, imp: r.imp || [] }));
    };
    makeWorker.current();
    return () => worker.current?.terminate();
  }, [startRun]);
  const firstModel = useRef(true);
  useEffect(() => { // switching model: a fresh worker loads the other one
    if (firstModel.current) { firstModel.current = false; return; }
    setCfg(null); setRun(null); makeWorker.current();
  }, [modelKey]);

  const ok = !!run?.prompt;
  const setStep = useCallback(i => { setStepRaw(Math.max(0, Math.min(6, i))); setSel(-1); setRolling(false); }, []);
  useEffect(() => { // autoplay through the steps
    if (!playing) return;
    if (step >= 6) { setPlaying(false); return; }
    const t = setTimeout(() => setStep(step + 1), 6000 / speed); return () => clearTimeout(t);
  }, [playing, step, speed, setStep]);
  useEffect(() => { // re-ask after the temperature settles
    if (!run || run.temp === temp) return;
    const t = setTimeout(() => startRun(run.question, step), 500); return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [temp]);
  useEffect(() => {
    const k = e => {
      if (e.target.tagName === 'INPUT' || !ok) return;
      if (e.key === ' ') { e.preventDefault(); if (step >= 6) setStep(0); setPlaying(p => !p); }
      else if (e.key === 'ArrowRight') { setPlaying(false); setStep(step + 1); }
      else if (e.key === 'ArrowLeft') { setPlaying(false); setStep(step - 1); }
      else if (e.key === 'r' || e.key === 'R') { setPlaying(false); setStep(0); }
      else if (e.key === 'e' || e.key === 'E') { setPlaying(false); setStep(6); }
    };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, [ok, step, setStep]);

  const ready = status.state === 'ready', busy = run && !(run.imp && run.done);
  const View = VIEWS[step];
  const needFocus = step === 4 || step === 5;
  const autoSpot = run?.spots ? keySpot(run) : -1;
  const spotIdx = run?.spots ? (spot >= 0 && run.spots[spot] ? spot : autoSpot) : -1;
  const focus = spotIdx >= 0 ? run.spots[spotIdx] : null;
  useEffect(() => { // roll through the answer: next word after a pause (longer on the wheel, so each spin can finish)
    if (!rolling || spotIdx < 0) return;
    const last = (run.gen.length || 1) - 1;
    if (spotIdx >= last) { setRolling(false); return; }
    const t = setTimeout(() => setSpot(spotIdx + 1), (step === 5 ? 6000 : 1800) / speed);
    return () => clearTimeout(t);
  }, [rolling, spotIdx, speed, step, run]);
  const roll = on => { if (on) { setPlaying(false); setSpot(0); } setRolling(on); };
  const kv = (k, v) => <div className="kv" key={k}><span>{k}</span><b>{v}</b></div>;

  return <>
    <div className="glow-a" /><div className="glow-b" /><Background />
    <header className="top">
      <div className="brand"><h1>How an <span className="g">LLM</span> answers your question</h1><p>A real language model, running in your browser. Watch every step.</p></div>
      <div className="topright">
        <div className="modelsw" role="group" aria-label="Model">
          {Object.entries(MODELS).map(([k, m]) => <button key={k} aria-pressed={modelKey === k} disabled={!ready && modelKey !== k} onClick={() => modelKey !== k && setModelKey(k)} title={`${m.name}, about ${m.mb} MB`}>{m.short}{k === '360' ? ' · smarter' : ' · faster'}</button>)}
        </div>
        <div className={'pill ' + status.state} role="status"><span className="dot" /><span>{status.text}</span>{status.state === 'loading' && <span className="bar"><i style={{ width: status.pct + '%' }} /></span>}</div>
      </div>
    </header>

    <section className="ask">
      <form className="askrow" onSubmit={e => { e.preventDefault(); if (ready) startRun(q); }}>
        <input value={q} onChange={e => setQ(e.target.value)} maxLength={160} placeholder="Type any question, for example: Why is the sky blue?" aria-label="Your question" />
        <button className="go" disabled={!ready || !q.trim()}>Ask the model</button>
      </form>
      <div className="presets"><span className="lbl">Or try</span>{PRESETS.map(p => <button key={p} className="preset" onClick={() => (ready ? startRun(p) : setQ(p))}>{p}</button>)}</div>
    </section>

    <main className="main">
      <nav className="rail card" aria-label="Steps">
        {STEPS.map(([t, s], i) => <button key={i} className={'stepbtn' + (i === step && ok ? ' on' : i < step && ok ? ' done' : '')} onClick={() => { if (ok) { setPlaying(false); setStep(i); } }}>
          <span className="n">{i}</span><span><b>{t}</b><small>{s}</small></span></button>)}
        <p className="loopnote"><b>↺ Steps 1–5 run again for every token</b> of the answer. ChatGPT, Claude and Gemini work the same way, just much bigger.</p>
      </nav>

      <section className="stage">
        <div><div className="counter">{ok ? `STEP ${step} OF 6` : ' '}</div><div className="caption" aria-live="polite">{ok ? CAPS[step] : 'Type a question or pick one above.'}</div></div>
        <div className="view card">
          {!ok ? <p className="empty">The model runs inside your browser. Nothing you type leaves your computer.<br />The first visit downloads the model once (about {model.mb} MB); after that it loads from the browser's cache.{ready && run && <><br /><br />Reading your question…</>}</p>
            : <AnimatePresence mode="wait">
              <motion.div key={step + ':' + run.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.3 }}>
                {needFocus && !focus ? <p className="empty">Working out the chances…</p>
                  : <View run={run} cfg={cfg} model={model} speed={speed} layer={Math.min(layer, cfg.layers - 1)} setLayer={setLayer} sel={sel} setSel={setSel} focus={focus} setSpot={i => { setRolling(false); setSpot(i); }} autoSpot={autoSpot} rolling={rolling} roll={roll} />}
                {run.error && <p className="note" style={{ color: 'var(--pink)' }}>Something went wrong while the model was running: {run.error}</p>}
              </motion.div>
            </AnimatePresence>}
        </div>
      </section>

      <aside className="side card">
        <div className="transport">
          <button className="ctl" disabled={!ok || step <= 0} onClick={() => { setPlaying(false); setStep(step - 1); }} title="Back (Left arrow)" aria-label="Back one step"><Icon d="M5 4h2.6v16H5zM20 4.6v14.8L9 12z" /></button>
          <button className="ctl primary" disabled={!ok} onClick={() => { if (step >= 6) setStep(0); setPlaying(p => !p); }} title="Play or pause (Space)">{playing ? 'Pause' : 'Play'}</button>
          <button className="ctl" disabled={!ok || step >= 6} onClick={() => { setPlaying(false); setStep(step + 1); }} title="Forward (Right arrow)" aria-label="Forward one step"><Icon d="M16.4 4H19v16h-2.6zM4 4.6v14.8L15 12z" /></button>
        </div>
        <div className="transport-2">
          <button className="ctl" disabled={!ok} onClick={() => { setPlaying(false); setStep(0); }} title="Reset (R)">Reset</button>
          <button className="ctl" disabled={!ok || step >= 6} onClick={() => { setPlaying(false); setStep(6); }} title="Skip to the end (E)">Skip to end</button>
        </div>
        <label className="slider">Speed <output>{speed}x</output><input type="range" min="0.5" max="3" step="0.5" value={speed} onChange={e => setSpeed(+e.target.value)} /></label>
        <label className="slider">Temperature <output>{temp.toFixed(1)}</output><input type="range" min="0" max="1.5" step="0.1" value={temp} onChange={e => setTemp(+e.target.value)} />
          <small>0 = always take the top word (same answer every time). Higher = more random and creative, until it stops making sense.</small></label>
        <div className="stats">
          {kv('Model', model.name)}{kv('Weights (learned numbers)', model.params)}{kv('Layers', cfg?.layers ?? '…')}{kv('Vocabulary', cfg ? cfg.vocab.toLocaleString() + ' tokens' : '…')}
          {ok && kv('Tokens in the prompt', run.prompt.promptLen)}{ok && kv('Tokens in the answer', run.gen.length + (run.done ? '' : '…'))}
          {busy && ok && kv('Status', run.done ? 'measuring what matters…' : 'writing…')}
        </div>
        <div className="say"><p className="h">What is happening</p><p>{ok ? say(step, run, cfg) : 'A language model has one skill: given some text, say how likely each word piece is to come next. Everything else, answering questions, writing code, is that one step repeated.'}</p></div>
      </aside>
    </main>

    <footer>
      The models are <a href="https://huggingface.co/HuggingFaceTB/SmolLM2-360M-Instruct" target="_blank" rel="noopener">SmolLM2-360M-Instruct</a> and <a href="https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct" target="_blank" rel="noopener">SmolLM2-135M-Instruct</a> (Hugging Face, Apache 2.0), run in the browser with <a href="https://huggingface.co/docs/transformers.js" target="_blank" rel="noopener">Transformers.js</a>.
      They are hundreds of times smaller than ChatGPT or Claude, so their answers can be wrong (the 135M one more often); the steps are the same.
      Every number on this page comes from the model as it runs; nothing is pre-recorded.
    </footer>
  </>;
}
