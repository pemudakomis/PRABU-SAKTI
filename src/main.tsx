import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {initWebVitalsAndErrorMonitoring} from './lib/observability';

const gfonts = document.getElementById('gfonts-css') as HTMLLinkElement | null;
if (gfonts) {
  gfonts.media = 'all';
}

initWebVitalsAndErrorMonitoring();

createRoot(document.getElementById('root')!).render(<App />);
