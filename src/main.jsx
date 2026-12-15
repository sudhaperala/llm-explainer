import { lazy, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';

const RagApp = lazy(() => import('./rag/RagApp.jsx'));
const pageOf = () => (location.hash.startsWith('#/rag') ? 'rag' : 'llm');

function Root() { // two pages, switched by the address (#/ and #/rag)
  const [page, setPage] = useState(pageOf);
  useEffect(() => { const f = () => setPage(pageOf()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  useEffect(() => { document.title = page === 'rag' ? 'How Agentic RAG Works' : 'How an LLM Answers'; scrollTo(0, 0); }, [page]);
  return <>
    <nav className="tabs" aria-label="Pages">
      <a href="#/" aria-current={page === 'llm' ? 'page' : undefined}>How an LLM answers</a>
      <a href="#/rag" aria-current={page === 'rag' ? 'page' : undefined}>How agentic RAG works <span className="newtag">new</span></a>
    </nav>
    {page === 'rag' ? <Suspense fallback={<p className="empty" style={{ padding: 28 }}>Loading…</p>}><RagApp /></Suspense> : <App />}
  </>;
}
createRoot(document.getElementById('root')).render(<Root />);
