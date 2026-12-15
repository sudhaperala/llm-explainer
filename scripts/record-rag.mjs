// Records the RAG page's data once, so the page can replay it without downloading any model.
// It runs the real agent loop (src/rag/agent.js) with the real models and saves every model output.
// Run: node scripts/record-rag.mjs   (takes 10-20 minutes; writes src/rag/recorded.json)
import { writeFileSync } from 'fs';
import { pipeline, AutoTokenizer, AutoModelForCausalLM, TextStreamer } from '@huggingface/transformers';
import { chunk, SIZES, PRESETS, EMB_ID, LLM_ID } from '../src/rag/docs.js';
import { runAgent } from '../src/rag/agent.js';

const R = v => Array.from(v, x => Math.round(x * 1e4) / 1e4); // 4 decimals keeps the file small; the page uses exactly these numbers
const emb = await pipeline('feature-extraction', EMB_ID, { dtype: 'q8' });
const embed = async texts => { const o = await emb(texts, { pooling: 'mean', normalize: true }), d = o.dims[1]; return texts.map((_, i) => R(o.data.slice(i * d, (i + 1) * d))); };
const pieces = texts => texts.map(t => emb.tokenizer.tokenize(t));
const tok = await AutoTokenizer.from_pretrained(LLM_ID), model = await AutoModelForCausalLM.from_pretrained(LLM_ID, { dtype: 'q8' });
const c = model.config;
const out = { recorded: new Date().toISOString().slice(0, 10), models: { emb: EMB_ID, llm: LLM_ID }, cfg: { context: c.max_position_embeddings, layers: c.num_hidden_layers, hidden: c.hidden_size }, indexes: {}, runs: {} };

for (const size of Object.keys(SIZES)) for (const upd of [false, true]) {
  const texts = chunk(size, upd).map(x => x.text);
  out.indexes[size + (upd ? '+upd' : '')] = { vecs: await embed(texts), toks: pieces(texts) };
}

const opts = { topK: 2, minScore: 0.5 };
for (const upd of [false, true]) for (const q of PRESETS) {
  const store = { chunks: chunk('paragraph', upd), vecs: out.indexes['paragraph' + (upd ? '+upd' : '')].vecs.map(v => Float32Array.from(v)) };
  const calls = [];
  const api = {
    gen: async (messages, maxNew) => {
      const prompt = tok.apply_chat_template(messages, { tokenize: false, add_generation_prompt: true, enable_thinking: false });
      const inputs = tok(prompt, { add_special_tokens: false }), n0 = inputs.input_ids.dims[1], bits = [], t0 = performance.now();
      const streamer = new TextStreamer(tok, { skip_prompt: true, skip_special_tokens: true, callback_function: s => bits.push(s) });
      const o = await model.generate({ ...inputs, max_new_tokens: maxNew, do_sample: false, streamer });
      const res = { text: bits.join('').trim(), ms: Math.round(performance.now() - t0), promptLen: n0, outLen: o.dims[1] - n0 };
      calls.push({ type: 'gen', bits, ...res }); return res;
    },
    embed: async (texts, withPieces) => {
      const v = await embed(texts), tk = withPieces ? pieces(texts) : null;
      calls.push({ type: 'embed', vecs: v, toks: tk }); return { vecs: v.map(x => Float32Array.from(x)), toks: tk };
    },
  };
  let st = { trace: [], reached: [], plan: { raw: '' }, searches: [] };
  await runAgent({ question: q, store, opts, api, set: f => { st = f(st); }, alive: () => true });
  out.runs[q + (upd ? '|upd' : '')] = calls;
  console.log(`${upd ? '[60 days] ' : ''}${q}\n   -> ${st.final.text}\n   checks: ${st.verify ? st.verify.checks.map(x => (x.ok ? '✓ ' : '✗ ') + x.name).join(', ') : 'none'} | no-RAG: ${st.plain.text}`);
}
writeFileSync(new URL('../src/rag/recorded.json', import.meta.url), JSON.stringify(out));
console.log('saved src/rag/recorded.json');
