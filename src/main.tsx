import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

const gfonts = document.getElementById('gfonts-css') as HTMLLinkElement | null;
if (gfonts) {
  gfonts.media = 'all';
}

createRoot(document.getElementById('root')!).render(<App />);
