import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { initPwaRegistration } from './lib/pwa';
import { initSyncEngine } from './lib/syncEngine';
import './index.css';

initPwaRegistration();
initSyncEngine();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
