// Entry point + tiny hash router.
// #mode-a = one customer (GĐ3-4), #mode-b = whole dorm (GĐ2, GĐ5).
// Landing (GĐ6) will become the default view later.
import './style.css';
import { mountDashboard } from './ui/dashboard.js';
import { mountModeA } from './ui/modeA.js';

const app = document.getElementById('app');
const views = {
  'mode-a': { mount: mountModeA, el: null },
  'mode-b': { mount: mountDashboard, el: null },
};

function show(name) {
  if (!views[name]) name = 'mode-a';
  for (const [key, v] of Object.entries(views)) {
    if (key === name && !v.el) {
      // mount lazily the first time the view is opened
      v.el = document.createElement('div');
      app.appendChild(v.el);
      v.mount(v.el);
    }
    if (v.el) v.el.style.display = key === name ? '' : 'none';
  }
  document.querySelectorAll('.nav-link[data-view]').forEach((a) => a.classList.toggle('active', a.dataset.view === name));
}

window.addEventListener('hashchange', () => show(location.hash.slice(1)));
show(location.hash.slice(1));
