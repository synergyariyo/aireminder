import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { SplashScreen } from './components/Splash';
import { StoreProvider } from './store';
import './styles.css';
import './liveWidget.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <SplashScreen />
    <StoreProvider>
      <App />
    </StoreProvider>
  </React.StrictMode>
);

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}
