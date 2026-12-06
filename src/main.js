// Entry point. GĐ2: only the Mode B dashboard exists.
// Landing (GĐ6) and Mode A (GĐ3-4) will be added as more views here.
import './style.css';
import { mountDashboard } from './ui/dashboard.js';

mountDashboard(document.getElementById('app'));
