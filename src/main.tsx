import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {ErrorBoundary} from './components/ErrorBoundary.tsx';
import './index.css';

const rootEl = document.getElementById('root');

function showFatalMountFallback(message: string) {
  if (!rootEl || rootEl.childElementCount > 0) return;
  const wrap = document.createElement('div');
  wrap.style.cssText =
    'min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;background:#f8fafc;font-family:system-ui,sans-serif;';
  const card = document.createElement('div');
  card.style.cssText =
    'max-width:440px;width:100%;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:24px;';
  const title = document.createElement('h1');
  title.textContent = 'Gagal Memuat Aplikasi';
  title.style.cssText = 'font-size:18px;font-weight:700;color:#0f172a;margin:0 0 8px;';
  const desc = document.createElement('p');
  desc.textContent = message;
  desc.style.cssText = 'font-size:13px;color:#b91c1c;margin:0 0 16px;word-break:break-word;';
  const btn = document.createElement('button');
  btn.textContent = 'Muat Ulang';
  btn.style.cssText =
    'width:100%;padding:10px 16px;background:#0f766e;color:#fff;border:none;border-radius:8px;font-weight:600;cursor:pointer;';
  btn.onclick = () => window.location.reload();
  card.append(title, desc, btn);
  wrap.appendChild(card);
  rootEl.appendChild(wrap);
}

window.addEventListener('error', (event) => {
  showFatalMountFallback(event.message || 'Terjadi error JavaScript saat startup.');
});

window.addEventListener('unhandledrejection', (event) => {
  const reason = event.reason instanceof Error ? event.reason.message : String(event.reason || '');
  if (reason) {
    showFatalMountFallback(reason);
  }
});

if (rootEl) {
  createRoot(rootEl).render(
    <ErrorBoundary>
      <App />
    </ErrorBoundary>,
  );
}
