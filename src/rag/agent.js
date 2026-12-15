// The agent loop. It runs on the page and calls the models in the worker.
// AI decides: the search plan, a new search when nothing fits, and the answer text.
// Code rules decide: which pieces are good enough, and whether the answer passes its checks.
import { SHOP } from './docs.js';

export const PLAN_SYS = 'You split customer messages into search queries.';
const planUser = q => `Customer message: "${q}"\n\nList each separate question in the message as a short search query, one per line. Most messages have only one question. No other text.`;
const RETRY_SYS = 'You write search queries for a help-page search engine.';
const retryUser = (q, tried) => `Customer message: "${q}"\nThe search "${tried}" found nothing useful.\n\nWrite one different, short search query with other words. Only the query.`;
export const ANSWER_SYS = `You are the help desk assistant of ${SHOP}, an online shop. Answer only from the facts.`;
export const answerUser = (q, facts, strict) => `Facts:\n${facts.map(f => '- ' + f).join('\n')}\n\nQuestion: ${q}\n\n${facts.length > 1 ? 'For each part of the question, write "Rule:" and copy the fact that matters, then "Check:" and compare it with the question.' : 'First write "Rule:" and copy the fact that matters. Then write "Check:" and compare it with the question.'} Then write "Answer:" with a short reply to the customer.${strict ? ' Answer every part of the question, and use only numbers that are written in the facts.' : ''}`;
export const PLAIN_SYS = `You are the help desk assistant of ${SHOP}, an online shop. Answer in one or two short sentences.`;
export const NO_ANSWER = `Sorry, I couldn't find this in the ${SHOP} help pages. I'll pass your question to a person on our team.`;

const STOP = new Set('a an the is are was were be been am i you we they it my your our me us to of in on at for and or but if so do does did can could will would should what which who how why when where this that these those with from by as any all some there here have has had get got still not no yes please'.split(' '));
const stem = w => w.replace(/(ing|ed|es|s)$/, '');
export const words = t => [...new Set((t.toLowerCase().match(/[a-z]+/g) || []).filter(w => w.length > 2 && !STOP.has(w)).map(stem))];
export const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
const nums = t => (t.match(/\d+(?:\.\d+)?/g) || []).map(Number);
// The customer's reply = every "Answer:" part (a two-part question can have two), without the Rule/Check notes.
export function finalPart(t) {
  const bits = t.replace(/\*\*/g, '').split(/(Rule:|Check:|Answer:)/i), out = [];
  for (let i = 1; i < bits.length; i += 2) if (/^answer:$/i.test(bits[i])) out.push(bits[i + 1].replace(/^\s*[-*]\s*/gm, '').trim());
  return out.filter(Boolean).join(' ');
}

// Clean the planner's lines: no numbering or quotes, no repeats, at most 3.
function cleanQueries(raw, q) {
  const out = [];
  for (const line of raw.split('\n')) {
    const s = line.replace(/^\s*(?:[-*•]|\d+[.)]|query\s*\d*:)\s*/i, '').replace(/^["'“]+|["'”]+$/g, '').trim();
    if (s.length < 3 || out.some(o => o.toLowerCase() === s.toLowerCase())) continue;
    out.push(s); if (out.length === 3) break;
  }
  return out.length ? out : [q];
}

// One search: score every piece against the query (all 384 numbers), plus a keyword count for comparison.
export function score(qvec, qtext, store) {
  const qw = words(qtext);
  return store.chunks.map((c, i) => {
    const cw = words(c.text);
    return { i, score: dot(qvec, store.vecs[i]), shared: qw.filter(w => cw.includes(w)) };
  }).sort((a, b) => b.score - a.score);
}

export async function runAgent({ question, store, opts, api, set, alive }) {
  const t0 = performance.now(), ms = () => Math.round(performance.now() - t0);
  const log = (who, text) => set(r => ({ ...r, trace: [...r.trace, { t: ms(), who, text }] }));
  const stage = (s, extra = {}) => set(r => ({ ...r, stage: s, reached: r.reached.includes(s) ? r.reached : [...r.reached, s], ...extra }));
  const guard = () => { if (!alive()) throw new Error('stale'); };
  const beat = async () => { await api.beat?.(); guard(); };

  // 1. Plan (AI): turn the message into one search query per question.
  stage('plan'); log('ai', 'Plan: turn the message into search queries');
  const p = await api.gen([{ role: 'system', content: PLAN_SYS }, { role: 'user', content: planUser(question) }], 40, txt => set(r => ({ ...r, plan: { ...r.plan, raw: txt } }))); guard();
  const queries = cleanQueries(p.text, question);
  set(r => ({ ...r, plan: { raw: p.text, queries, ms: p.ms } }));
  log('ai', `${queries.length} search ${queries.length > 1 ? 'queries' : 'query'}: ${queries.map(x => `"${x}"`).join(', ')}`);
  await beat(); // the replay pauses here so a viewer can follow; live runs don't

  // 2-3. Search the vector store, then grade (code): keep pieces that score at least the minimum.
  const doSearch = async (qs, round) => {
    stage('search');
    const e = await api.embed(qs, true); guard();
    const found = qs.map((q, k) => {
      const res = score(e.vecs[k], q, store);
      return { q, qvec: e.vecs[k], toks: e.toks[k], round, res, kept: res.slice(0, opts.topK).filter(x => x.score >= opts.minScore).map(x => x.i) };
    });
    set(r => ({ ...r, searches: [...r.searches, ...found] }));
    found.forEach(f => log('store', `Search "${f.q}": best match ${f.res[0].score.toFixed(2)}`));
    stage('grade'); await beat();
    return found;
  };
  let found = await doSearch(queries, 1); const all = [...found];
  let kept = [...new Set(found.flatMap(f => f.kept))];
  log('code', kept.length ? `Grade: ${kept.length} piece${kept.length > 1 ? 's' : ''} at or above ${opts.minScore.toFixed(2)}` : `Grade: no piece reaches ${opts.minScore.toFixed(2)}`);

  if (!kept.length) { // agent decision: try again with other words (AI), once
    set(r => ({ ...r, retried: true })); stage('plan');
    log('ai', 'Nothing good enough: rewrite the search with other words');
    const rq = await api.gen([{ role: 'system', content: RETRY_SYS }, { role: 'user', content: retryUser(question, queries[0]) }], 30); guard();
    const q2 = cleanQueries(rq.text, question)[0];
    set(r => ({ ...r, plan: { ...r.plan, retry: q2 } }));
    log('ai', `New search query: "${q2}"`);
    found = await doSearch([q2], 2); all.push(...found);
    kept = [...new Set(found.flatMap(f => f.kept))];
    log('code', kept.length ? `Grade: ${kept.length} piece${kept.length > 1 ? 's' : ''} found on the second try` : 'Grade: still nothing. Stop and hand over to a person');
  }
  set(r => ({ ...r, kept }));

  if (!kept.length) { // agent decision: don't let the model guess
    stage('answer', { final: { text: NO_ANSWER, by: 'rule' } });
    log('code', 'Answer: fixed hand-over message (no AI, nothing to quote)');
  } else {
    // 4. Augment: put the kept pieces into the prompt.
    stage('augment');
    const facts = kept.map(i => store.chunks[i].text);
    let strict = false, tries = 0, res = null, checks = null, sims = [];
    while (tries < 2) {
      const msgs = [{ role: 'system', content: ANSWER_SYS }, { role: 'user', content: answerUser(question, facts, strict) }];
      set(r => ({ ...r, prompt: { msgs, kept } }));
      if (!tries) log('code', `Augment: ${kept.length} piece${kept.length > 1 ? 's' : ''} added to the prompt`);
      await beat(); guard();
      // 5. Generate (AI)
      stage('generate', { gen: { text: '', done: false, try: tries + 1 } });
      log('ai', tries ? 'Write the answer again: answer every part, numbers only from the facts' : 'Write the answer from the facts');
      res = await api.gen(msgs, 170, txt => set(r => ({ ...r, gen: { ...r.gen, text: txt } }))); guard();
      set(r => ({ ...r, gen: { ...r.gen, text: res.text, done: true, ms: res.ms, outLen: res.outLen }, prompt: { ...r.prompt, len: res.promptLen } }));
      // 6. Verify (code)
      stage('verify');
      const ans = finalPart(res.text) || res.text.trim();
      const e = await api.embed([question + ' ' + ans], false); guard(); // question + answer, so a short reply like "30 days." still carries its meaning
      sims = kept.map(i => ({ i, s: dot(e.vecs[0], store.vecs[i]) })).sort((a, b) => b.s - a.s);
      const allowed = new Set([...nums(facts.join(' ')), ...nums(question)]);
      const bad = nums(ans).filter(n => !allowed.has(n));
      const aw = new Set([...words(ans), ...nums(ans).map(String)]);
      const parts = all.filter(x => x.kept.length).map(x => ({ q: x.q, ok: x.kept.some(i => [...words(store.chunks[i].text), ...nums(store.chunks[i].text).map(String)].some(w => aw.has(w))) })); // each search's facts show up in the reply
      checks = [
        { name: 'Has an answer', ok: ans.length > 0, info: ans.length ? `${ans.split(/\s+/).length} words` : 'empty' },
        { name: 'Numbers come from the sources', ok: !bad.length, info: bad.length ? `not in the sources: ${bad.join(', ')}` : nums(ans).length ? `${nums(ans).join(', ')} found in the sources` : 'no numbers to check' },
        { name: 'Answers every part', ok: parts.every(x => x.ok), info: parts.length > 1 ? parts.map(x => `${x.ok ? '✓' : '✗'} "${x.q}"`).join('  ') : 'one question' },
        { name: 'Question + answer close in meaning to a source', ok: sims[0].s >= 0.4, info: `${sims[0].s.toFixed(2)} with "${store.chunks[sims[0].i].title}"` },
      ];
      set(r => ({ ...r, verify: { checks, sims, ans, try: tries + 1 } }));
      const pass = checks.every(c => c.ok);
      log('code', pass ? 'Verify: all checks passed' : `Verify: ${checks.filter(c => !c.ok).map(c => c.name.toLowerCase()).join(', ')} failed`);
      tries++;
      if (pass || tries >= 2) break;
      strict = true; set(r => ({ ...r, regen: true }));
    }
    const ans = finalPart(res.text) || res.text.trim(), ok = checks.every(c => c.ok);
    stage('answer', { final: { text: ans, by: 'ai', ok, cite: sims[0].i } });
    log('code', ok ? 'Answer sent, with its sources' : 'Answer sent with a warning: a check still failed');
  }

  // For comparison only: the same model, same question, without any documents.
  set(r => ({ ...r, plain: { text: '', done: false } }));
  const pl = await api.gen([{ role: 'system', content: PLAIN_SYS }, { role: 'user', content: question }], 70, txt => set(r => ({ ...r, plain: { text: txt, done: false } }))); guard();
  set(r => ({ ...r, plain: { text: pl.text, done: true }, done: true, secs: ms() / 1000 }));
  log('ai', 'For comparison: the same model answered without the documents');
}
