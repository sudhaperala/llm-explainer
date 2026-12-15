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

## Second tab: how agentic RAG works (`#/rag`)

A help desk for a made-up online shop (Brightcart) answers from its own help pages, and every RAG step is shown live:
documents → chunking → embeddings (384 numbers per piece) → vector store (a meaning map) → the agent loop:
**plan** the searches (AI) → **search** → **grade** (rule: minimum match, top-k) → retry with other words, or hand over
to a person → **augment** the prompt → **generate** (each word flies in from the piece it came from) → **verify** (rules:
numbers from the sources, every part answered, close in meaning) → answer with its source, next to the same model's
answer without the documents.

- It plays like a short film (about a minute): each step gets a title card, and an animated data-flow diagram shows
  the data moving. Click any step to pause and explore. The agent log shows each decision and whether the AI or a rule made it.
- No download: the page replays real runs. `node scripts/record-rag.mjs` ran the same agent code (`src/rag/agent.js`)
  with the meaning model **all-MiniLM-L6-v2** and the chat model **Qwen3-0.6B** (8-bit) and saved every output to
  `src/rag/recorded.json`. Run it again after changing the pages, questions or prompts (10–20 minutes).
- Code: `src/rag/` (`docs.js` the shop pages and questions, `agent.js` the agent loop, `views.jsx` the steps, `graphics.jsx` the diagram and map).

## Run it locally

```
npm install
npm run dev
```

## Publish

Every push to `main` builds the site and publishes it with GitHub Pages
(`.github/workflows/pages.yml`). One-time setup: repo **Settings → Pages → Source: GitHub Actions**.
