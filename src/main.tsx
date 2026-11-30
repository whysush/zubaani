import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { native } from './voice/native';
import './index.css';

async function main() {
  // On Android, ask which screen this is BEFORE drawing anything. If that fails, be
  // careful: show only the locked assistant, never the accounts.
  const where = native ? await native.surface().then((r) => r.surface, () => 'lock' as const) : 'app';
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App initial={where === 'bubble' ? 'other' : where} />
    </React.StrictMode>,
  );
  if (!native && import.meta.env.PROD && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js').catch(() => undefined);
  }
}
main();
