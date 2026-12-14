# How an LLM answers your question

An interactive page that shows, step by step, how a large language model answers a question:
the hidden prompt, tokens, the numbers inside the model across 30 layers, which words matter,
the chances for every next token, the pick (as a spinning wheel), and the full answer token by token.

Everything runs in the visitor's browser with [Transformers.js](https://huggingface.co/docs/transformers.js)
and the small open model [SmolLM2-135M-Instruct](https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct) (Apache 2.0).
No server, no API key, and nothing typed leaves the browser. The first visit downloads the model once (about 140 MB).

All numbers on the page come from the model as it runs:
- **Inside the model**: the real "key" vectors from every layer.
- **What matters**: measured by removing each word of the question and checking how much less likely the answer becomes.
- **Chances / Pick**: the model's real next-token probabilities, at the chosen temperature.

## Run locally
Any static file server, for example `python -m http.server`, then open http://localhost:8000.

## Publish
GitHub → Settings → Pages → Deploy from branch → `main` / root.
