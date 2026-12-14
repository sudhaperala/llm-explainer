import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { pct, shown, rng, hash } from './math.js';
import { Tower, Ring, Galaxy, RM } from './canvases.jsx';

const PAL = ['#7c9cff', '#b18cff', '#5fd8f2', '#3fd39b', '#f2b740', '#ff6fa8', '#9aa7ff'];

export function Tok({ text }) { // a token, with a leading space shown as a cyan dot
  const s = shown(text);
  return s.startsWith(' ') ? <><span className="space">·</span>{s.slice(1)}</> : <>{s}</>;
}
function Bar({ q, color, delay = 0 }) {
  return <div className="track"><motion.div className="fill" style={color ? { background: color } : null} initial={{ width: 0 }} animate={{ width: `${q * 100}%` }} transition={{ duration: RM ? 0 : 0.7, delay, ease: 'easeOut' }} /></div>;
}
function SoFar({ run, focus, setSpot, autoSpot, rolling, roll }) { // the answer as clickable words: pick the spot to look at
  const i0 = focus.index, box = useRef();
  useEffect(() => { // keep the highlighted word in view inside the answer box
    const el = box.current, on = el?.querySelector('.spot.on'); if (!on) return;
    const lh = parseFloat(getComputedStyle(el).lineHeight) || 34; // scroll by whole lines
    el.scrollTop = Math.max(0, Math.floor((on.offsetTop - el.clientHeight / 2 + on.offsetHeight / 2) / lh) * lh);
  }, [i0, run.gen.length]);
  return <>
    <div className="sofar spots" ref={box}><span style={{ color: 'var(--muted)' }}>Answer:</span>{' '}
      {run.gen.map((g, i) => <button key={i} className={'spot' + (i === i0 ? ' on' : i > i0 ? ' later' : '')} onClick={() => setSpot(i)} disabled={!run.spots?.[i]}>{g.end ? '[done]' : g.text}</button>)}
    </div>
    <div className="rollrow">
      <button className={'ctl roll' + (rolling ? ' on' : '')} onClick={() => roll(!rolling)}>{rolling ? '■ Stop' : '▶ Roll through all words'}</button>
      {rolling && <span className="rollinfo">word {i0 + 1} of {run.gen.length}</span>}
    </div>
    <p className="note" style={{ margin: '0 0 14px', fontSize: 14 }}>
      Showing the chances just before token {i0 + 1}{autoSpot === i0 ? ', the key word of the answer' : ''}: the model has only read the text before the highlighted word. <b>Click any word above</b> to look at another spot.
    </p>
  </>;
}

export function TemplateView({ run }) {
  return <>
    <p className="h">Exactly what goes into the model</p>
    <div className="tmpl">
      <span className="sp">&lt;|im_start|&gt;</span>system{'\n'}<span className="sys">{run.prompt.system}</span><span className="sp">&lt;|im_end|&gt;</span>{'\n'}
      <span className="sp">&lt;|im_start|&gt;</span>user{'\n'}<span className="usr">{run.question}</span><span className="sp">&lt;|im_end|&gt;</span>{'\n'}
      <span className="sp">&lt;|im_start|&gt;</span>assistant{'\n'}<span style={{ color: 'var(--green)' }}><span className="cursor" /> the model writes from here</span>
    </div>
    <div className="legend"><span><i style={{ background: 'var(--amber)' }} />special markers</span><span><i style={{ background: 'var(--muted)' }} />hidden instructions (system prompt)</span><span><i style={{ background: '#7c9cff80' }} />your question</span></div>
    <p className="note">The model has no idea it is "chatting". It only continues text. The markers make your question look like the start of a conversation, so the most likely continuation is an assistant's reply.</p>
  </>;
}

export function TokensView({ run, speed, cfg }) {
  const q = run.prompt.qTokens;
  return <>
    <p className="h">Your question as tokens ({q.length})</p>
    <div className="toks">{q.map((t, i) => (
      <motion.span key={i} className="tok" initial={{ opacity: 0, y: -28, scale: 0.6 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: 'spring', stiffness: 380, damping: 16, delay: RM ? 0 : i * 0.09 / speed }}>
        <span className="t"><Tok text={t.text} /></span><span className="id">{t.id}</span>
      </motion.span>))}
    </div>
    <p className="note"><span className="space">·</span> marks a space. Common words are one token; rare or long words are cut into pieces, so the model can read any word, even one it has never seen, or one with a typo.</p>
    <p className="note">The whole script from the step before is <b>{run.prompt.promptLen} tokens</b>. The model knows <b>{cfg.vocab.toLocaleString()}</b> different tokens; ChatGPT-sized models know 100,000 or more.</p>
  </>;
}

export function InsideView({ run, layer, setLayer, speed, model }) {
  const { heat } = run.inside, NL = heat.length, rows = heat[layer], qt = run.prompt.qTokens.slice(0, rows.length);
  let mx = 1e-6; rows.forEach(r => r.forEach(v => { mx = Math.max(mx, Math.abs(v)); }));
  return <div className="split">
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
        <p className="h" style={{ margin: 0 }}>Layer {layer + 1} of {NL}: real numbers per token</p>
        <div className="seg">{[0, Math.floor(NL / 2) - 1, NL - 1].map(l => <button key={l} aria-pressed={layer === l} onClick={() => setLayer(l)}>Layer {l + 1}</button>)}</div>
      </div>
      <p className="note" style={{ margin: '0 0 12px', fontSize: 14 }}>All {NL} layers always run, one after another, for every token. These buttons (or a click on the tower) only choose which depth you look at: <b>start</b>, <b>middle</b> or <b>end</b>.</p>
      <div className="heat" style={{ gridTemplateColumns: '110px repeat(24, 1fr)' }} key={layer}>
        {rows.map((r, j) => [
          <div className="rl" key={'l' + j}><Tok text={qt[j].text} /></div>,
          ...r.map((v, c) => {
            const a = (0.12 + 0.88 * Math.abs(v) / mx).toFixed(2);
            return <motion.div key={j + '-' + c} className="c" title={v.toFixed(3)} style={{ background: v >= 0 ? `rgba(124,156,255,${a})` : `rgba(255,111,168,${a})` }}
              initial={{ opacity: 0, scale: 0.3 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.35, delay: RM ? 0 : (j * 0.03 + c * 0.012) / speed }} />;
          })])}
      </div>
      <p className="note">Each row is one token of your question. Each square is one number the model computed for it (<span style={{ color: 'var(--brand)' }}>blue</span> positive, <span style={{ color: 'var(--pink)' }}>pink</span> negative; hover to see it). Shown: 24 of the 64 "key" numbers one attention head uses at this layer. Nobody wrote these; they come from {model.params} learned weights.</p>
      <p className="note">Early layers mostly say <b>what</b> each token is and <b>where</b> it sits; later layers mix in meaning from the words around it.</p>
    </div>
    <div>
      <Tower run={run} layer={layer} setLayer={setLayer} speed={speed} qTexts={qt.map(t => t.text)} />
      <p className="cvnote">All {NL} layers, bottom to top, one column per token. Brightness = how strong that token's numbers are at that layer (real values). <b style={{ color: 'var(--text)' }}>Click any layer</b> to show its numbers on the left.</p>
    </div>
  </div>;
}

export function ImportanceView({ run, speed }) {
  const box = useRef(), [paths, setPaths] = useState([]);
  const imp = run.imp;
  useLayoutEffect(() => {
    if (!imp?.length) return;
    const measure = () => {
      const el = box.current; if (!el) return;
      const b = el.getBoundingClientRect(), a = el.querySelector('.anslane .chip').getBoundingClientRect(), mx = Math.max(...imp.map(o => o.share)) || 1;
      const ax = a.left + a.width / 2 - b.left, ay = a.bottom - b.top;
      setPaths([...el.querySelectorAll('.words .chip')].map((c0, i) => {
        const c = c0.getBoundingClientRect(), x = c.left + c.width / 2 - b.left, y = c.top - b.top, o = imp[i], mid = (ay + y) / 2;
        return { d: `M${ax},${ay + 2} C${ax},${mid} ${x},${mid} ${x},${y - 2}`, w: 1.5 + 12 * o.share / mx, a: 0.2 + 0.8 * o.share / mx };
      }));
    };
    measure(); addEventListener('resize', measure); return () => removeEventListener('resize', measure);
  }, [imp]);
  if (!run.done || !imp) return <><p className="h">What matters</p><p className="empty">Measuring… {run.done ? 'the model re-reads your question once per word, each time with one word left out.' : 'the model is still writing its answer; the measuring starts right after.'}</p></>;
  if (!imp.length) return <p className="empty">The model gave an empty answer, so there is nothing to measure.</p>;
  const mx = Math.max(...imp.map(o => o.share)), ans = run.gen.slice(0, 4).map(g => g.text).join('').trim();
  return <div className="split">
    <div>
      <p className="h">Which words of your question shape the answer</p>
      <div className="imp" ref={box}>
        <svg>{paths.map((p, i) => <motion.path key={i} d={p.d} fill="none" stroke={`rgba(177,140,255,${p.a.toFixed(2)})`} strokeWidth={p.w} strokeLinecap="round"
          initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: RM ? 0 : 1.2, delay: RM ? 0 : i * 0.12 / speed }} />)}</svg>
        <div className="anslane"><em>the answer</em><span className="chip">{ans || '…'} …</span></div>
        <div className="words">
          {imp.map((o, i) => <div key={i} className={'w' + (o.share === mx ? ' top' : '')}><span className="chip">{o.text}</span><em>{Math.round(o.share * 100)}%</em></div>)}
        </div>
      </div>
      <p className="note">Thick line = the answer leans on that word a lot. This is <b>measured</b>, not guessed: the page removed each word in turn, re-ran the model, and checked how much less likely its own answer became. Inside the model the same job is done by <b>attention</b>: every token can look back at every earlier token and decide how much to borrow from it.</p>
    </div>
    <div><Ring imp={imp} speed={speed} /><p className="cvnote">The same shares as a ring. The biggest slice is the word the answer depends on most.</p></div>
  </div>;
}

export function ChancesView({ run, speed, cfg, focus: f, setSpot, autoSpot, rolling, roll }) {
  const top = f.top.slice(0, 8), rest = Math.max(0, 1 - top.reduce((a, b) => a + b.q, 0)), picked = run.gen[f.index]?.id;
  return <div className="split">
    <div>
      <p className="h">Chances for the next token</p>
      <SoFar run={run} focus={f} setSpot={setSpot} autoSpot={autoSpot} rolling={rolling} roll={roll} />
      <div className="brow head"><div /><div>after temperature {run.temp} (used for the pick)</div><div /><div className="raw">raw</div></div>
      <div className="bars">{top.map((t, i) => <div className="brow" key={i}><div className="lab"><Tok text={t.text} /></div><Bar q={t.q} delay={i * 0.05} /><div className="pct">{pct(t.q)}</div><div className="raw">{pct(t.raw)}{t.id === picked ? <span className="tag"> ✓</span> : ''}</div></div>)}</div>
      {(() => { const w = f.top.find(t => t.id === picked); return w && picked !== top[0].id
        ? <p className="note" style={{ color: 'var(--amber)' }}>The model wrote <b>"{shown(w.text).trim()}"</b> ({pct(w.q)}) here, not the most likely <b>"{shown(top[0].text).trim()}"</b> ({pct(top[0].q)}). That is not a mistake: the next word is drawn like a lottery, weighted by these chances, so a less likely word sometimes wins (step 5). It is why the same question can get different answers.</p>
        : null; })()}
      <p className="note"><b>Raw</b> is the model's own chance. The <b>temperature</b> then reshapes it: below 1 the top token gets even more of the share, above 1 the chances even out. All the other {(cfg.vocab - 8).toLocaleString()} tokens share the remaining <b>{pct(rest)}</b>. ✓ marks the token the model actually wrote here.</p>
      <p className="note" style={{ fontSize: 13, color: 'var(--muted)' }}>These are the real chances of the 8-bit (compressed) model running in your browser. The full-size model gives somewhat different numbers, especially where it is unsure.</p>
    </div>
    <div><Galaxy focus={f} speed={speed} /><p className="cvnote">Every dot is one of the {cfg.vocab.toLocaleString()} tokens, the most likely in the centre. Bright = likely to come next. Almost all of them stay dark.</p></div>
  </div>;
}

export function WheelView({ run, speed, focus: f, setSpot, autoSpot, rolling, roll }) {
  // tiny chances go into "others"
  const top = f.top.slice(0, 7).filter((t, i) => i === 0 || t.q >= 0.005), rest = Math.max(0, 1 - top.reduce((a, b) => a + b.q, 0));
  const sl = top.map((t, i) => ({ ...t, color: PAL[i % PAL.length] })); if (rest > 0.001) sl.push({ id: -1, q: rest, text: 'others', color: '#2e2953' });
  let acc = 0; sl.forEach(s => { s.a0 = acc; acc += s.q * 360; s.a1 = acc; });
  const pickTok = run.gen[f.index], pick = pickTok?.id;
  const [rot, setRot] = useState(0), [landed, setLanded] = useState(false), [sims, setSims] = useState(null);
  const dur = RM ? 0 : 4.2 / speed;
  const pickQ = sl.find(x => x.id === pick)?.q ?? pickTok?.p ?? 0;
  const versus = q => { // how a word compares with the picked one, in plain words
    if (!pickQ || !q) return '';
    const r = q / pickQ;
    if (r >= 1.15) return `${r >= 10 ? Math.round(r) : r.toFixed(1)}× more likely`;
    if (r <= 1 / 1.15) return `${1 / r >= 10 ? Math.round(1 / r) : (1 / r).toFixed(1)}× less likely`;
    return 'about as likely';
  };
  const spin100 = () => { // spin the same wheel 100 times: how often does each slice win?
    const n = sl.map(() => 0);
    for (let k = 0; k < 100; k++) { let u = Math.random(), j = 0; while (j < sl.length - 1 && u >= sl[j].q) { u -= sl[j].q; j++; } n[j]++; }
    setSims(n);
  };
  useEffect(() => {
    setLanded(false); setRot(0); setSims(null); if (pick === undefined) return;
    const s = sl.find(x => x.id === pick) || sl[sl.length - 1], r = rng(hash(run.question) + 7)(), mid = s.a0 + (s.a1 - s.a0) * (0.25 + 0.5 * r);
    const a = setTimeout(() => setRot(360 * 6 - mid), 250), b = setTimeout(() => setLanded(true), 250 + dur * 1000 + 50);
    return () => { clearTimeout(a); clearTimeout(b); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f, pick]);
  const R = 175, c = 190, pt = (ang, r) => { const t = (ang - 90) * Math.PI / 180; return [c + r * Math.cos(t), c + r * Math.sin(t)]; };
  return <>
    <p className="h">Spin: the model draws the next token by the chances (after temperature {run.temp})</p>
    <div className="wheelbox">
      <svg className="wheel" viewBox="0 0 380 380" aria-label="Chance wheel">
        <defs><filter id="wg"><feGaussianBlur stdDeviation="6" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter></defs>
        <circle cx="190" cy="190" r="184" fill="none" stroke="#463f78" strokeWidth="4" />
        <g style={{ transformOrigin: '190px 190px', transform: `rotate(${rot}deg)`, transition: rot ? `transform ${dur}s cubic-bezier(.12,.75,.18,1)` : 'none' }}>
          {sl.map((s, i) => {
            const [x0, y0] = pt(s.a0, R), [x1, y1] = pt(s.a1, R), big = s.a1 - s.a0 > 180 ? 1 : 0;
            const d = s.a1 - s.a0 >= 359.9 ? `M${c},${c - R} A${R},${R} 0 1 1 ${c - 0.01},${c - R} Z` : `M${c},${c} L${x0},${y0} A${R},${R} 0 ${big} 1 ${x1},${y1} Z`;
            const [lx, ly] = pt((s.a0 + s.a1) / 2, R * 0.66);
            return <g key={i}><path d={d} fill={s.color} stroke="#0b0a1c" strokeWidth="2" />
              {s.id !== -1 && s.a1 - s.a0 > 16 && <text x={lx} y={ly} fill="#0b0a1c" fontSize="17" fontWeight="800" textAnchor="middle" dominantBaseline="middle" fontFamily="ui-monospace,Consolas,monospace" transform={`rotate(${(s.a0 + s.a1) / 2} ${lx} ${ly})`}>{shown(s.text).trim() || '·'}</text>}</g>;
          })}
        </g>
        <circle cx="190" cy="190" r="26" fill="#0b0a1c" stroke="#cfcaf0" strokeWidth="3" />
        <path d="M176,0 L204,0 L190,30 Z" fill="#f4f2ff" filter="url(#wg)" />
      </svg>
      <div>
        <SoFar run={run} focus={f} setSpot={setSpot} autoSpot={autoSpot} rolling={rolling} roll={roll} />
        <div className="brow head wcols"><div /><div>chance</div><div /><div>vs. the picked word</div>{sims && <div>won in 100 spins</div>}</div>
        <div className="bars">{sl.map((s, i) => <div key={i} className={'brow wcols' + (landed ? (s.id === pick ? ' pick' : ' dim') : '') + (sims ? ' sims' : '')}>
          <div className="lab">{s.id === -1 ? 'others' : <Tok text={s.text} />}</div><Bar q={s.q} color={s.color} delay={i * 0.05} /><div className="pct">{pct(s.q)}</div>
          <div className="vs">{landed ? (s.id === pick ? <span className="tag">✓ picked</span> : versus(s.q)) : ''}</div>
          {sims && <div className="won">{sims[i]}</div>}</div>)}</div>
        <div className="landrow">
          <p className="picked">{landed && pickTok && <>Landed on<br /><motion.b initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 400, damping: 14 }}><Tok text={pickTok.text} /></motion.b></>}</p>
          {landed && sl.length > 1 && <button className="ctl spin100" onClick={spin100}>{sims ? 'Spin 100 times again' : 'Spin 100 times'}</button>}
        </div>
        {landed && pickTok && (() => {
          const best = sl.filter(x => x.id !== -1)[0];
          if (!best || run.temp === 0) return null;
          return best.id === pick
            ? <p className="note">It landed on the most likely word. {sl.length > 2 ? `The others were still possible: "${shown(sl[1].text).trim()}" had ${pct(sl[1].q)}.` : ''}</p>
            : <p className="note" style={{ color: 'var(--amber)' }}>It landed on <b>"{shown(pickTok.text).trim()}"</b> ({pct(pickQ)}), even though <b>"{shown(best.text).trim()}"</b> had {pct(best.q)}, {versus(best.q)}. Luck decided this word.</p>;
        })()}
        {sims && <p className="note">100 spins of this same wheel: each word wins about as often as its chance. That is the whole trick: likely words come up most of the time, unlikely ones now and then.</p>}
        <p className="note">Each slice is as big as the token's chance. {run.temp === 0 ? 'At temperature 0 the model skips the luck and always takes the biggest slice.' : 'A big slice wins often, a thin one sometimes, which is why the same question can get different answers.'}</p>
      </div>
    </div>
  </>;
}

export function AnswerView({ run, speed, sel, setSel }) {
  const g = run.gen, firstSeen = useRef(g.length);
  const col = p => p > 0.7 ? '#3fd39b' : p > 0.35 ? '#f2b740' : '#ff6fa8';
  const s = sel >= 0 ? g[sel] : null;
  return <>
    <p className="h">The answer, {g.length} tokens{run.done ? '' : ' (still writing…)'}</p>
    <div className="answer">{g.map((x, i) => {
      const delay = i < firstSeen.current ? i * 0.07 / speed : 0;
      return <span key={i} className={'atok new' + (sel === i ? ' sel' : '')} onClick={() => setSel(i)} style={{ animationDelay: `${RM ? 0 : delay.toFixed(2)}s`, borderBottomColor: col(x.p), color: x.end ? 'var(--muted)' : undefined }}>{x.end ? '[done]' : x.text}</span>;
    })}{!run.done && <span className="cursor" />}</div>
    <div className="scale">sure <i /> unsure (line under each token = its chance)</div>
    {s ? <div className="alt"><p className="h">Token {sel + 1}: the top choices at that moment</p>
      <div className="bars">{s.top.map((t, i) => <div key={sel + '-' + i} className={'brow' + (t.id === s.id ? ' pick' : ' dim')}><div className="lab"><Tok text={t.text} /></div><Bar q={t.q} /><div className="pct">{pct(t.q)}</div><div className="tag">{t.id === s.id ? 'picked' : ''}</div></div>)}</div></div>
      : <p className="note">Click any token to see what else the model could have written there. A wrong fact usually shows up as a close call: the right word was there, just with a smaller chance.</p>}
  </>;
}
