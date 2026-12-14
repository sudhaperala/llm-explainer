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

## Run it locally

```
npm install
npm run dev
```

## Publish

Every push to `main` builds the site and publishes it with GitHub Pages
(`.github/workflows/pages.yml`). One-time setup: repo **Settings → Pages → Source: GitHub Actions**.
