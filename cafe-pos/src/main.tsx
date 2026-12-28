import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { initDesktopStore } from './lib/desktopStore';

async function bootstrap() {
  try {
    await Promise.race([
      initDesktopStore(),
      new Promise<void>((_, reject) =>
        window.setTimeout(() => reject(new Error('Desktop store bootstrap timeout')), 5000)
      ),
    ]);
  } catch (err) {
    console.warn('Desktop store init fallback to browser storage:', err);
  }

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}

void bootstrap();
