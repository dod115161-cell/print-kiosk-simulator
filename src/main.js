// Entry point + tiny hash router.
// #mode-a = one customer (GĐ3-4), #mode-b = whole dorm (GĐ2, GĐ5).
// #home = landing (GĐ6, default). Mode A/B load lazily so Three.js
// is only downloaded when a 3D view is opened.
import './style.css';
import { mountLanding } from './ui/landing.js';

const app = document.getElementById('app');
const views = {
  home: { mount: mountLanding, el: null },
  'mode-a': { mount: (el) => import('./ui/modeA.js').then((m) => m.mountModeA(el)), el: null },
  'mode-b': { mount: (el) => import('./ui/dashboard.js').then((m) => m.mountDashboard(el)), el: null },
};

function show(name) {
  if (!views[name]) name = 'home';
  for (const [key, v] of Object.entries(views)) {
    if (key === name && !v.el) {
      // mount lazily the first time the view is opened
      v.el = document.createElement('div');
      app.appendChild(v.el);
      v.mount(v.el);
    }
    if (v.el) v.el.style.display = key === name ? '' : 'none';
  }
  window.scrollTo(0, 0);
  document.querySelectorAll('.nav-link[data-view]').forEach((a) => a.classList.toggle('active', a.dataset.view === name));
}

window.addEventListener('hashchange', () => show(location.hash.slice(1)));
show(location.hash.slice(1));
