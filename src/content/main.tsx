import { createRoot } from 'react-dom/client';
import { App } from './App';
import { getSheet, stopKeyLeak } from './Slot';

// Mount React inside a shadow root so Tailwind never leaks into (or is overridden by) Google's styles.
function mount() {
  document.getElementById('messages-plus-root')?.remove();
  const host = document.createElement('div');
  host.id = 'messages-plus-root';
  host.style.pointerEvents = 'none';
  document.body.appendChild(host);
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.addEventListener('keydown', stopKeyLeak);
  shadow.addEventListener('keypress', stopKeyLeak);
  shadow.addEventListener('keyup', stopKeyLeak);

  shadow.adoptedStyleSheets = [getSheet()];
  const el = document.createElement('div');
  shadow.appendChild(el);
  createRoot(el).render(<App />);
}

mount();
