// Runs the language model in a background thread, so the page stays smooth while it thinks.
// Every number sent to the page comes from the model as it runs.
import { AutoTokenizer, AutoModelForCausalLM, Tensor, LogitsProcessor, env } from '@huggingface/transformers';
import { softmaxT, topk, rng, hash, choose, entropy } from './math.js';

env.allowLocalModels = false;
const SYSTEM = 'You are a helpful AI assistant named SmolLM, trained by Hugging Face';
const MAX_NEW = 60;
const FOCUS_WINDOW = 16; // look for the least-sure token among the first 16
const Q_MAX = 14; // question tokens shown in the "inside" views

let tok = null, model = null, imEnd = 2, eos = 2;
let cur = 0; // the newest run id; older runs stop as soon as they notice
let shared = null; // set by the page when multi-core is on: the page writes the newest run id here, so a running answer can stop at once
const latest = () => (shared ? Atomics.load(shared, 0) : cur);
let chain = Promise.resolve(); // one job at a time on the model

const send = (m, t) => self.postMessage(m, t || []);
const T = a => new Tensor('int64', BigInt64Array.from(a.map(BigInt)), [1, a.length]);
const enc = s => Array.from(tok(s, { add_special_tokens: false }).input_ids.data, Number);
const piece = id => tok.decode([id], { skip_special_tokens: false });

async function forward(ids, keys = false) {
  const o = await model({ input_ids: T(ids), attention_mask: T(ids.map(() => 1)) });
  const res = { logits: o.logits, L: o.logits.dims[1], V: o.logits.dims[2] };
  if (keys) { res.keys = []; for (const k in o) if (k.startsWith('present.') && k.endsWith('.key')) res.keys[+k.split('.')[1]] = o[k]; }
  return res;
}
const row = (f, i) => f.logits.data.subarray(i * f.V, (i + 1) * f.V);

async function load(modelId) {
  const files = {};
  const progress = x => {
    if (x.status === 'progress' && x.total) {
      files[x.file] = [x.loaded, x.total];
      const [a, b] = Object.values(files).reduce((s, v) => [s[0] + v[0], s[1] + v[1]], [0, 0]);
      send({ type: 'progress', loaded: a, total: b });
    }
  };
  try {
    if (model) { await model.dispose?.(); model = null; }
    tok = await AutoTokenizer.from_pretrained(modelId, { progress_callback: progress });
    model = await AutoModelForCausalLM.from_pretrained(modelId, { dtype: 'q8', device: 'wasm', progress_callback: progress });
    imEnd = enc('<|im_end|>')[0]; eos = tok.eos_token_id ?? 2;
    const c = model.config;
    send({ type: 'ready', modelId, cfg: { layers: c.num_hidden_layers, heads: c.num_attention_heads, kvHeads: c.num_key_value_heads, hidden: c.hidden_size, vocab: c.vocab_size } });
  } catch (err) {
    send({ type: 'error', message: String(err?.message || err) });
  }
}

// Numbers for the "inside the model" step: a slice of real key values per layer, and how strong each token is per layer.
function insideSummary(keys, qStart, n) {
  const heat = [], tower = [];
  for (const K of keys) {
    const [, H, L, D] = K.dims, d = K.data;
    heat.push(Array.from({ length: n }, (_, j) => Array.from(d.subarray((qStart + j) * D, (qStart + j) * D + 24))));
    const r = [];
    for (let j = 0; j < n; j++) { let s = 0; for (let h = 0; h < H; h++) for (let c = 0; c < D; c++) { const v = d[((h * L) + qStart + j) * D + c]; s += v * v; } r.push(Math.sqrt(s / (H * D))); }
    const mx = Math.max(...r), mn = Math.min(...r);
    tower.push(r.map(v => (v - mn) / ((mx - mn) || 1)));
  }
  return { heat, tower };
}

// The chances at one answer position, ready to draw: top 12 with their text, and every token's chance sorted high to low.
function focusPacket(runId, index, lg, temp, soFar) {
  const p = softmaxT(lg, temp);
  const sorted = Float32Array.from(p).sort().reverse();
  const top = topk(p, 12).map(([id, q]) => ({ id, q, text: piece(id) }));
  return [{ type: 'focus', runId, index, soFar, top, sorted }, [sorted.buffer]];
}

async function run({ runId, question, temp }) {
  if (!model || runId !== latest()) return;
  const pre = enc(`<|im_start|>system\n${SYSTEM}<|im_end|>\n<|im_start|>user\n`), qIds = enc(question), post = enc(`<|im_end|>\n<|im_start|>assistant\n`);
  const prompt = [...pre, ...qIds, ...post], qStart = pre.length, n = Math.min(qIds.length, Q_MAX);
  const f = await forward(prompt, true);
  if (runId !== latest()) return;
  send({ type: 'prompt', runId, system: SYSTEM, promptLen: prompt.length, qTokens: qIds.map(id => ({ id, text: piece(id) })), ...insideSummary(f.keys, qStart, n) });
  const first = Float32Array.from(row(f, f.L - 1));
  { const [m, t] = focusPacket(runId, 0, first, temp, ''); send(m, t); }

  // Answer: generate() keeps a cache (fast); our processor sees each step's scores and makes the pick.
  const r = rng(hash(question) ^ Math.round(temp * 100)), t0 = performance.now(), gen = [];
  let best = -1, bestH = -1, stopped = false;
  class Watch extends LogitsProcessor {
    _call(_ids, logits) {
      const d = logits.data;
      if (runId !== latest() || stopped) { d.fill(-Infinity); d[eos] = 0; return logits; }
      const lg = Float32Array.from(d);
      for (const g of gen) { const v = lg[g.id]; lg[g.id] = v > 0 ? v / 1.15 : v * 1.15; } // mild repetition penalty
      const p = softmaxT(lg, temp), id = choose(p, temp, r()), i = gen.length, end = id === imEnd || id === eos;
      gen.push({ id, text: piece(id) });
      send({ type: 'token', runId, i, id, text: piece(id), p: p[id], end, top: topk(p, 5).map(([k, q]) => ({ id: k, q, text: piece(k) })) });
      if (i < FOCUS_WINDOW && !end && !stopped) {
        const h = entropy(softmaxT(lg, 1));
        if (h > bestH) { bestH = h; best = i; const [m, t] = focusPacket(runId, i, lg, temp, gen.slice(0, i).map(g => g.text).join('')); send(m, t); }
      }
      if (end) stopped = true;
      d.fill(-Infinity); d[id] = 0; return logits;
    }
  }
  await model.generate({ input_ids: T(prompt), attention_mask: T(prompt.map(() => 1)), max_new_tokens: MAX_NEW, do_sample: false, repetition_penalty: 1.0, logits_processor: [new Watch()] });
  if (runId !== latest()) return;
  send({ type: 'done', runId, secs: (performance.now() - t0) / 1000 });

  // What matters: leave each word out in turn and measure how much less likely the model's own answer becomes.
  const ans = gen.filter(g => g.id !== imEnd && g.id !== eos).slice(0, 12).map(g => g.id);
  if (!ans.length) { send({ type: 'imp', runId, imp: [] }); return; }
  const score = async q => {
    const ids = [...pre, ...q, ...post], ff = await forward([...ids, ...ans]); let lp = 0;
    for (let j = 0; j < ans.length; j++) { const lg = row(ff, ids.length - 1 + j); let m = -Infinity; for (const v of lg) if (v > m) m = v; let s = 0; for (const v of lg) s += Math.exp(v - m); lp += lg[ans[j]] - m - Math.log(s); }
    return lp / ans.length;
  };
  const words = [];
  qIds.forEach((id, i) => { const t = piece(id); if (!words.length || /^\s/.test(t)) words.push({ text: t.trim(), idx: [i] }); else { words[words.length - 1].text += t; words[words.length - 1].idx.push(i); } });
  const base = await score(qIds), out = [];
  const pause = () => new Promise(r => setTimeout(r, 0)); // lets a newer question get through
  for (const w of words.filter(w => w.text).slice(0, 14)) {
    await pause(); if (runId !== latest()) return;
    const d = base - await score(qIds.filter((_, i) => !w.idx.includes(i)));
    out.push({ text: w.text, drop: Math.max(0, d) });
  }
  const tot = out.reduce((a, b) => a + b.drop, 0) || 1;
  out.forEach(o => { o.share = o.drop / tot; });
  send({ type: 'imp', runId, imp: out });
}

self.onmessage = ({ data }) => {
  if (data.type === 'shared') { shared = new Int32Array(data.buffer); return; }
  if (data.type === 'load') { cur++; chain = chain.then(() => load(data.modelId)); }
  if (data.type === 'run') { cur = data.runId; chain = chain.then(() => run(data)).catch(err => send({ type: 'runError', runId: data.runId, message: String(err?.message || err) })); }
};
