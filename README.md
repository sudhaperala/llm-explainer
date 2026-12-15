# How an LLM answers your question

Type a question and watch a real language model answer it, step by step, in your browser:
the hidden prompt, tokens, the numbers inside every layer, which words matter, the chances for
every token, the pick, and the full answer token by token.

- Built with React + Vite. The model runs in a background Web Worker with
  [Transformers.js](https://huggingface.co/docs/transformers.js), so the animations stay smooth.
- Two models to compare: **SmolLM2-360M-Instruct** (default, about 365 MB, knows more facts) and
  **SmolLM2-135M-Instruct** (about 137 MB, faster, more often wrong). Downloaded once, then cached by the browser.
- Every number on the page comes from the model as it runs. Nothing is pre-recorded, nothing leaves your computer,
  and there are no keys or servers.

## Second tab: how RAG works (`#/rag`)

It opens on **Pipeline**: the whole RAG flow in one diagram (help pages → chunk → embed → vector store, then question →
embed → search → prompt → AI → answer), with dots as the data flowing box by box, and a switch between With RAG,
No RAG and Nothing found. The **Step by step** tab then walks through one example:

One example from start to finish: "Do you deliver to Australia?" asked to the help desk of a made-up shop (Brightcart).
Asked alone, the AI says "Yes" (wrong). Then, step by step: the help pages, the pieces they are cut into, each piece's
values (embeddings), the agent's search plan, the question turned into its own 384 values, the match (the two lists
multiplied row by row and added up, plus arrows at the angle each score gives), the closest pieces kept, the prompt with the found piece, the answer (each word flies in from the page it came from, or from the AI),
the checks, and "AI alone" next to "with RAG". Two more examples: return days, and student discounts (nothing found:
the agent searches again, then hands over to a person).

- Layout: steps on the left, one picture in the middle, the player (play, step, speed) and the example switch on the right.
- No download: the page replays real runs. `node scripts/record-rag.mjs` ran the same agent code (`src/rag/agent.js`)
  with the meaning model **all-MiniLM-L6-v2** and the chat model **Qwen3-0.6B** (8-bit) and saved every output to
  `src/rag/recorded.json`. Run it again after changing the pages, questions or prompts (10-20 minutes).
- Code: `src/rag/` (`docs.js` the shop pages, `agent.js` the agent loop, `RagApp.jsx` the steps and pictures).

## Run it locally

```
npm install
npm run dev
```

## Publish

Every push to `main` builds the site and publishes it with GitHub Pages
(`.github/workflows/pages.yml`). One-time setup: repo **Settings → Pages → Source: GitHub Actions**.
