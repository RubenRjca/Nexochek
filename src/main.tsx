import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { AuthProvider } from './context/AuthContext';
import { PwaProvider } from './context/PwaContext';
import { BackButtonProvider } from './context/BackButtonContext';
import './styles.css';
import './styles-enhancements.css';
import './payment.css';
import './skins.css';
import './dashboard-reorder.css';
import './daily-phrase-capsule.css';

try {
  document.documentElement.dataset.theme = localStorage.getItem('nexochek.public-theme.v1') === 'light' ? 'light' : 'dark';
} catch {
  document.documentElement.dataset.theme = 'dark';
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <PwaProvider>
      <BrowserRouter>
        <BackButtonProvider>
          <AuthProvider>
            <App />
          </AuthProvider>
        </BackButtonProvider>
      </BrowserRouter>
    </PwaProvider>
  </React.StrictMode>,
);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}
