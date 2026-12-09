import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { native } from './voice/native';
import './index.css';

async function main() {
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
  if (!native && import.meta.env.PROD && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js').catch(() => undefined);
  }
}
main();
