import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' so the built site works at https://<user>.github.io/llm-explainer/
export default defineConfig({
  base: './',
  plugins: [react()],
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['@huggingface/transformers'] },
});
