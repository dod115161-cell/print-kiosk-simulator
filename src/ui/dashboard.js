// Mode B dashboard: sliders -> Web Worker -> charts, tables, feasibility card.
// The main thread only draws; all simulation runs inside sim/worker.js.

import Chart from 'chart.js/auto';
import { makeConfig, ASSUMED_KEYS } from '../config.js';
import { openAgentDiary } from './agentDiary.js';
import { createCrowdScene } from '../scene/crowd.js';

// ---------- formatting helpers ----------
const nf0 = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const vnd = (x) => `${nf0.format(Math.round(x))} đ`;
const mil = (x) => `${nf1.format(x / 1e6)} tr`;
const pct = (x) => `${nf1.format(x * 100)}%`;
const months = (x) => (x == null ? '–' : Number.isFinite(x) ? `${Math.round(x)} th` : 'không');
const COLORS = {
  blue: '#257de0', blueBand: 'rgba(37,125,224,0.18)', orange: '#f47230',
  grid: '#e8edf3', text: '#5b6573', ref: '#8a94a3',
};

// ---------- slider definitions (key = config key) ----------
const SLIDERS = [
  { key: 'adoptionRate', label: 'Tỷ lệ dùng (adoption)', min: 0.02, max: 0.5, step: 0.01, fmt: pct, only: 'simple' },
  { key: 'pricePerPage', label: 'Giá kiosk / trang', min: 500, max: 3000, step: 100, fmt: vnd },
  { key: 'rivalPrice', label: 'Giá tiệm photo / trang', min: 400, max: 2000, step: 50, fmt: vnd, only: 'agent' },
  { key: 'revenueShare', label: 'Chia doanh thu cho mặt bằng', min: 0, max: 0.3, step: 0.05, fmt: pct },
  { key: 'jamProbabilityPerJob', label: 'Xác suất kẹt giấy / lượt', min: 0, max: 0.1, step: 0.005, fmt: pct },
  { key: 'catchmentStudents', label: 'Số SV quanh trạm', min: 500, max: 10000, step: 100, fmt: nf0.format },
  { key: 'numAgents', label: 'Số agent mô phỏng', min: 300, max: 5000, step: 100, fmt: nf0.format, only: 'agent', notAssumed: true },
  { key: 'simMonths', label: 'Số tháng mô phỏng', min: 12, max: 24, step: 1, fmt: (v) => `${v} tháng`, notAssumed: true },
  { key: 'speed', label: 'Tốc độ tua (cảnh 3D)', min: 1, max: 240, step: 1, fmt: (v) => (v < 60 ? `${v} phút/giây` : `${(v / 60).toFixed(1).replace('.0', '')} giờ/giây`), live: true, notAssumed: true },
];

const METRIC_ROWS = [
  ['Trang in / ngày', 'pagesPerDay', (x) => nf0.format(x)],
  ['Utilization (máy bận)', 'utilization', pct],
  ['Thời gian chờ TB (phút)', 'avgWaitMinutes', (x) => nf1.format(x)],
  ['Doanh thu / tháng', 'revenuePerMonth', mil],
  ['Lãi ròng / tháng', 'netPerMonth', mil],
  ['Tháng hoàn vốn', 'paybackMonth', months],
  ['Tỷ lệ bỏ vì chờ lâu', 'balkRate', pct],
  ['Doanh thu mất do sự cố', 'incidentLossRate', pct],
  ['Hài lòng TB (0-10)', 'satisfactionAvg', (x) => nf1.format(x)],
];

export function mountDashboard(root) {
  // UI state = config overrides + run options
  const state = {
    mode: 'agent',
    overrides: { speed: 30 },
    toggles: { seasonality: true, incidents: true, rival: true },
    seed: 1,
    runs: { simple: 1000, agent: 100 },
  };
  const base = makeConfig();
  for (const s of SLIDERS) if (s.key in base) state.overrides[s.key] = base[s.key];
  state.runs.agent = base.monteCarloRunsAgent;
  state.runs.simple = base.monteCarloRunsSimple;

  root.innerHTML = template();
  const $ = (sel) => root.querySelector(sel);

  buildSliders($('#sliders'), state, scheduleRun);
  wireControls();
  const charts = createCharts(root);

  // ---------- 3D crowd (GĐ5) ----------
  let crowd = null;
  try {
    crowd = createCrowdScene($('#crowd'), $('#crowd-hud'));
  } catch (err) {
    $('#crowd-hud').textContent = 'Trình duyệt không hỗ trợ WebGL nên không hiện cảnh 3D.';
  }
  if (crowd) {
    crowd.setSpeed(state.overrides.speed);
    SLIDERS.find((x) => x.key === 'speed').onLive = (v) => crowd.setSpeed(v);
    $('#crowd-play').onclick = () => {
      crowd.setPlaying(!crowd.playing);
      $('#crowd-play').textContent = crowd.playing ? '⏸ Tạm dừng' : '▶ Chạy';
    };
    root.querySelectorAll('[data-period]').forEach((b) => { b.onclick = () => crowd.seekPeriod(b.dataset.period); });
    $('#crowd-day').addEventListener('input', (e) => crowd.seekDay(Number(e.target.value)));
    crowd.onDayChange((d) => { $('#crowd-day').value = d; });
    let last = performance.now();
    let onScreen = true;
    // Render only when the crowd card is on screen (saves GPU while reading charts)
    if ('IntersectionObserver' in window) {
      new IntersectionObserver((es) => { onScreen = es[0].isIntersecting; }).observe($('#crowd'));
    }
    const loop = (now) => {
      const dt = Math.min(100, now - last);
      last = now;
      if (root.offsetParent !== null && onScreen) crowd.update(dt); // only while visible
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  // ---------- worker management ----------
  let worker = null;
  let busy = false;
  let reqId = 0;
  let lastSingle = null;
  let debounce = null;

  function newWorker() {
    const w = new Worker(new URL('../sim/worker.js', import.meta.url), { type: 'module' });
    w.onmessage = onWorkerMessage;
    return w;
  }

  function currentConfig() {
    const c = makeConfig({ ...state.overrides, toggles: state.toggles });
    delete c.speed;
    return c;
  }

  function scheduleRun() {
    clearTimeout(debounce);
    debounce = setTimeout(run, 300); // wait until the slider stops moving
  }

  function run() {
    // A newer request makes the old one useless: kill the busy worker
    // instead of waiting for it. This is what keeps sliders smooth.
    if (busy && worker) { worker.terminate(); worker = null; }
    if (!worker) worker = newWorker();
    busy = true;
    reqId++;
    setStatus('Đang chạy 1 lần mô phỏng chi tiết…', 0);
    worker.postMessage({
      type: 'run', id: reqId, config: currentConfig(),
      mode: state.mode, runs: state.runs[state.mode], seed: state.seed,
    });
  }

  function onWorkerMessage(e) {
    const m = e.data;
    if (m.id !== reqId) return; // stale answer from an old request
    if (m.type === 'single') {
      lastSingle = m.result;
      renderSingle(m.result);
      if (crowd && m.result.events) {
        crowd.setData(m.result.events, m.result.daily, currentConfig());
        $('#crowd-day').max = m.result.daily.length - 1;
      }
      setStatus(`Đang chạy Monte Carlo ${state.runs[state.mode]} lần…`, 0);
    } else if (m.type === 'progress') {
      setStatus(`Đang chạy Monte Carlo ${state.runs[state.mode]} lần…`, m.p);
    } else if (m.type === 'mc') {
      busy = false;
      renderMonteCarlo(m.mc, m.feasibility);
      setStatus(`Xong: ${m.mc.runs} lần chạy (${state.mode === 'agent' ? 'Agent' : 'Đơn giản'}) trong ${nf1.format(m.ms / 1000)} giây, seed ${state.seed}.`, 1);
    } else if (m.type === 'error') {
      busy = false;
      setStatus(`Lỗi: ${m.message}`, 0);
    }
  }

  function setStatus(text, p) {
    $('#status-text').textContent = text;
    $('#progress-bar').style.width = `${Math.round(p * 100)}%`;
  }

  // ---------- controls ----------
  function wireControls() {
    root.querySelectorAll('[data-mode]').forEach((b) => {
      b.addEventListener('click', () => {
        state.mode = b.dataset.mode;
        root.querySelectorAll('[data-mode]').forEach((x) => x.classList.toggle('on', x === b));
        refreshSliderAvailability(root, state);
        $('#runs').value = state.runs[state.mode];
        $('#diary-btn').disabled = state.mode !== 'agent';
        scheduleRun();
      });
    });
    root.querySelectorAll('[data-toggle]').forEach((cb) => {
      cb.addEventListener('change', () => { state.toggles[cb.dataset.toggle] = cb.checked; scheduleRun(); });
    });
    $('#seed').addEventListener('change', (e) => { state.seed = Math.max(1, parseInt(e.target.value, 10) || 1); scheduleRun(); });
    $('#runs').addEventListener('change', (e) => {
      state.runs[state.mode] = Math.min(2000, Math.max(10, parseInt(e.target.value, 10) || 100));
      scheduleRun();
    });
    $('#rerun').addEventListener('click', run);
    $('#diary-btn').addEventListener('click', () => openAgentDiary(currentConfig(), state.seed));
    refreshSliderAvailability(root, state);
  }

  // ---------- rendering ----------
  function renderSingle(r) {
    // Pages per day (one detailed run)
    const d = r.daily;
    charts.pages.data.labels = d.map((x) => x.date.slice(8, 10) + '/' + x.date.slice(5, 7));
    charts.pages.data.datasets[0].data = d.map((x) => x.pages);
    charts.pages.$seasons = d; // used by the shading plugin
    charts.pages.update('none');

    // Customer metrics (agent mode only)
    const tb = $('#customer-table tbody');
    const c = r.summary.customer;
    if (!c) {
      tb.innerHTML = '<tr><td colspan="2" class="muted">Chỉ có ở chế độ Agent (chế độ Đơn giản không có hành vi khách).</td></tr>';
      return;
    }
    const segs = c.segments;
    const top = r.summary.topReasons[0];
    tb.innerHTML = [
      ['Hài lòng trung bình', r.summary.satisfactionAvg != null ? `${nf1.format(r.summary.satisfactionAvg)} / 10` : '–'],
      ['% khách quay lại (≥ 2 lượt)', pct(c.returnRate)],
      ['NPS giả lập', nf0.format(c.nps)],
      ['Tỷ lệ chuyển từ tiệm sang kiosk', pct(c.switchRate)],
      ['SV đã biết đến kiosk (cuối kỳ)', pct(c.awareShare)],
      ['SV đã dùng kiosk ít nhất 1 lần', pct(c.usersShare)],
      ['Phân khúc dùng nhiều nhất', `${segs[0].housing} (${nf1.format(segs[0].visitsPerAgent)} lượt/người)`],
      ['Phân khúc dùng ít nhất', `${segs[segs.length - 1].housing} (${nf1.format(segs[segs.length - 1].visitsPerAgent)} lượt/người)`],
      ['Lý do không in ở kiosk phổ biến nhất', top ? `${top[0]} (${nf0.format(top[1])} lượt)` : '–'],
    ].map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('');
  }

  function renderMonteCarlo(mc, feas) {
    // Feasibility card
    const card = $('#feas');
    card.className = `card feas ${feas.light}`;
    const lightText = { green: 'XANH: Khả thi', yellow: 'VÀNG: Cần cân nhắc', red: 'ĐỎ: Chưa khả thi' }[feas.light];
    const icon = { green: '✔', yellow: '!', red: '✖' }[feas.light];
    $('#feas-light').innerHTML = `<span class="dot" aria-hidden="true"></span><span>${icon} ${lightText}</span>`;
    $('#feas-text').innerHTML = feas.sentences.map((s) => `<li>${s}</li>`).join('');

    // Headline tiles: P50 big, P10–P90 small
    const tile = (id, v, f) => {
      $(`#${id} .value`).textContent = v ? f(v.p50) : '–';
      $(`#${id} .range`).textContent = v ? `P10–P90: ${f(v.p10)} – ${f(v.p90)}` : 'Chỉ có ở chế độ Agent';
    };
    tile('t-pages', mc.pagesPerDay, (x) => nf0.format(x));
    tile('t-net', mc.netPerMonth, mil);
    tile('t-payback', mc.paybackMonth, months);
    tile('t-sat', mc.satisfactionAvg, (x) => nf1.format(x));
    $('#t-loss .value').textContent = pct(mc.lossProbability);

    // Monte Carlo table (P10/P50/P90) = the table view of everything
    $('#mc-table tbody').innerHTML = METRIC_ROWS.map(([label, key, f]) => {
      const v = mc[key];
      if (!v) return `<tr><td>${label}</td><td colspan="3" class="muted">chỉ ở chế độ Agent</td></tr>`;
      return `<tr><td>${label}</td><td>${f(v.p10)}</td><td class="p50">${f(v.p50)}</td><td>${f(v.p90)}</td></tr>`;
    }).join('') + `<tr><td>Xác suất lỗ</td><td colspan="3" class="p50">${pct(mc.lossProbability)}</td></tr>`;
    $('#mc-runs').textContent = `${mc.runs} lần chạy, chế độ ${mc.mode === 'agent' ? 'Agent' : 'Đơn giản'}`;

    // Cumulative profit band
    const cfg = currentConfig();
    const labels = mc.cumulativeBand.map((_, i) => monthName(cfg.startDate, i));
    const cum = charts.cumulative;
    cum.data.labels = labels;
    cum.data.datasets[0].data = mc.cumulativeBand.map((b) => b.p90 / 1e6);
    cum.data.datasets[1].data = mc.cumulativeBand.map((b) => b.p10 / 1e6);
    cum.data.datasets[2].data = mc.cumulativeBand.map((b) => b.p50 / 1e6);
    cum.data.datasets[3].data = labels.map(() => cfg.capex / 1e6);
    cum.update('none');

    // Payback histogram (% of runs)
    const h = charts.payback;
    h.data.labels = mc.paybackHistogram.labels;
    h.data.datasets[0].data = mc.paybackHistogram.counts.map((c) => (c / mc.runs) * 100);
    h.update('none');

    // Satisfaction band
    const sat = charts.satisfaction;
    const hasSat = mc.satisfactionBand.length > 0;
    $('#sat-empty').style.display = hasSat ? 'none' : 'flex';
    sat.canvas.style.display = hasSat ? 'block' : 'none';
    sat.data.labels = mc.satisfactionBand.map((_, i) => monthName(cfg.startDate, i));
    sat.data.datasets[0].data = mc.satisfactionBand.map((b) => b.p90);
    sat.data.datasets[1].data = mc.satisfactionBand.map((b) => b.p10);
    sat.data.datasets[2].data = mc.satisfactionBand.map((b) => b.p50);
    sat.data.datasets[3].data = mc.satisfactionBand.map(() => cfg.feasibilityThresholds.minSatisfaction);
    sat.update('none');
  }

  run();
  return { run, get lastSingle() { return lastSingle; } };
}

// "T9/26" style label for month i after startDate
function monthName(startDate, i) {
  const [y, m] = startDate.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + i, 1));
  return `T${d.getUTCMonth() + 1}/${String(d.getUTCFullYear()).slice(2)}`;
}

// ---------------------------------------------------------------------
function template() {
  return `
  <main class="dash">
    <aside class="controls">
      <div class="card">
        <h2>Chế độ tính</h2>
        <div class="segmented" role="group" aria-label="Chế độ tính">
          <button data-mode="simple">Đơn giản</button>
          <button data-mode="agent" class="on">Agent</button>
        </div>
        <p class="muted" style="margin:8px 0 0">Đơn giản: kiểm tra phép tính theo tỷ lệ dùng cố định. Agent: mỗi SV giả lập tự chọn kiosk / tiệm / bỏ.</p>
      </div>
      <div class="card">
        <h2>Thông số</h2>
        <div id="sliders"></div>
      </div>
      <div class="card">
        <h2>Kiểm tra (bật/tắt)</h2>
        <div class="toggles">
          <label><input type="checkbox" data-toggle="seasonality" checked> Mùa vụ + thứ trong tuần</label>
          <label><input type="checkbox" data-toggle="incidents" checked> Sự cố (kẹt giấy, lỗi mạng, hết giấy)</label>
          <label><input type="checkbox" data-toggle="rival" checked> Tiệm photo đối thủ</label>
        </div>
        <div class="inline-fields" style="margin-top:8px">
          <label>Seed<input id="seed" type="number" min="1" value="1"></label>
          <label>Số lần Monte Carlo<input id="runs" type="number" min="10" max="2000" value="100"></label>
        </div>
        <button class="btn secondary" id="rerun" style="margin-top:10px;width:100%">Chạy lại</button>
      </div>
    </aside>

    <section class="results">
      <div class="status"><span id="status-text">Đang khởi động…</span><div class="progress"><div id="progress-bar"></div></div></div>

      <div class="top-row">
        <div class="card feas" id="feas">
          <h2>Thẻ khả thi</h2>
          <div class="light" id="feas-light"><span class="dot"></span><span>Đang tính…</span></div>
          <ol id="feas-text"></ol>
          <p class="muted" style="margin:8px 0 0">Ngưỡng Xanh/Vàng/Đỏ lấy từ config <span class="badge-assumed">GIẢ ĐỊNH</span></p>
        </div>
        <div class="tiles">
          <div class="tile" id="t-pages"><div class="label">Trang in / ngày (P50)</div><div class="value">–</div><div class="range"></div></div>
          <div class="tile" id="t-net"><div class="label">Lãi ròng / tháng (P50)</div><div class="value">–</div><div class="range"></div></div>
          <div class="tile" id="t-payback"><div class="label">Tháng hoàn vốn (P50)</div><div class="value">–</div><div class="range"></div></div>
          <div class="tile" id="t-sat"><div class="label">Hài lòng TB (P50)</div><div class="value">–</div><div class="range"></div></div>
          <div class="tile" id="t-loss"><div class="label">Xác suất lỗ</div><div class="value">–</div><div class="range">Lãi ròng TB/tháng ≤ 0</div></div>
        </div>
      </div>

      <div class="card crowd-card">
        <div class="crowd-head">
          <h3>Cả khu KTX theo thời gian (cảnh 3D, 1 lần chạy chi tiết)</h3>
          <div class="crowd-controls">
            <button class="btn secondary small" id="crowd-play">⏸ Tạm dừng</button>
            <button class="btn secondary small" data-period="normal">Ngày thường</button>
            <button class="btn secondary small" data-period="exam">Mùa thi</button>
            <button class="btn secondary small" data-period="tet">Tết</button>
            <button class="btn secondary small" data-period="summer">Nghỉ hè</button>
          </div>
        </div>
        <div class="crowd-box"><div class="crowd-canvas" id="crowd"></div><div class="crowd-hud" id="crowd-hud">Đang chờ dữ liệu mô phỏng…</div></div>
        <div class="crowd-timeline"><span class="muted">Tháng 9</span><input type="range" id="crowd-day" min="0" max="364" value="0" aria-label="Chọn ngày"><span class="muted">Tháng 8</span></div>
        <p class="chart-note">Mỗi hình người là 1 lượt khách thật trong lần chạy chi tiết (tối đa 80 người vẽ cùng lúc). Áo HCMUS/UEH chỉ để minh hoạ (tỷ lệ áo <span class="badge-assumed">GIẢ ĐỊNH</span>). Chấm đỏ trên đầu: bỏ về vì chờ lâu hoặc gặp kẹt giấy/hết giấy; chấm cam: lỗi mạng, được hoàn tiền.</p>
      </div>

      <div class="charts">
        <div class="card"><h3>Trang in mỗi ngày (1 lần chạy chi tiết)</h3><div class="chart-box"><canvas id="c-pages"></canvas></div>
          <p class="chart-note season-legend"><span><i style="background:rgba(244,114,48,0.35)"></i>Mùa thi</span><span><i style="background:rgba(220,60,61,0.25)"></i>Tết (tháng 1)</span><span><i style="background:rgba(0,184,148,0.3)"></i>Nghỉ hè</span><span>lịch <span class="badge-assumed">GIẢ ĐỊNH</span></span></p></div>
        <div class="card"><h3>Lãi tích lũy sau chi phí vận hành (triệu đ), dải P10–P90</h3><div class="chart-box"><canvas id="c-cum"></canvas></div>
          <p class="chart-note">Hoàn vốn khi đường lãi tích lũy vượt đường “Vốn đầu tư”.</p></div>
        <div class="card"><h3>Phân bố tháng hoàn vốn (% số lần chạy)</h3><div class="chart-box"><canvas id="c-payback"></canvas></div>
          <p class="chart-note">Chưa hoàn vốn trong thời gian mô phỏng thì ngoại suy bằng lãi TB 12 tháng cuối.</p></div>
        <div class="card"><h3>Hài lòng theo tháng (0–10), dải P10–P90</h3><div class="chart-box"><canvas id="c-sat"></canvas>
          <div class="chart-empty" id="sat-empty" style="display:none">Chế độ Đơn giản không đo hài lòng.<br>Chuyển sang chế độ Agent.</div></div>
          <p class="chart-note">Đường nét đứt: mức hài lòng tối thiểu trong config.</p></div>
      </div>

      <div class="tables">
        <div class="card">
          <h2>Kết quả Monte Carlo <span class="muted" id="mc-runs"></span></h2>
          <table class="data" id="mc-table"><thead><tr><th>Chỉ số</th><th>P10</th><th>P50</th><th>P90</th></tr></thead><tbody></tbody></table>
        </div>
        <div class="card">
          <h2>Chỉ số khách hàng <span class="muted">(1 lần chạy)</span></h2>
          <table class="data" id="customer-table"><tbody></tbody></table>
          <button class="btn" id="diary-btn" style="margin-top:12px;width:100%">Xem 1 agent ngẫu nhiên</button>
        </div>
      </div>
    </section>
  </main>`;
}

function buildSliders(container, state, onChange) {
  container.innerHTML = SLIDERS.map((s) => {
    const assumed = !s.notAssumed && ASSUMED_KEYS.includes(s.key) ? '<span class="badge-assumed">GIẢ ĐỊNH</span>' : '';
    return `
    <div class="slider" data-key="${s.key}" ${s.only ? `data-only="${s.only}"` : ''}>
      <div class="row"><label for="s-${s.key}">${s.label}${assumed}</label><span class="val" id="v-${s.key}"></span></div>
      <input type="range" id="s-${s.key}" min="${s.min}" max="${s.max}" step="${s.step}" ${s.disabled ? 'disabled' : ''}>
      <span class="hint">${s.disabled ?? ''}</span>
    </div>`;
  }).join('');
  for (const s of SLIDERS) {
    const input = container.querySelector(`#s-${s.key}`);
    const out = container.querySelector(`#v-${s.key}`);
    input.value = state.overrides[s.key];
    out.textContent = s.fmt(Number(input.value));
    input.addEventListener('input', () => {
      const v = Number(input.value);
      out.textContent = s.fmt(v); // show the value instantly
      state.overrides[s.key] = v;
      if (s.live) { if (s.onLive) s.onLive(v); return; } // display-only slider: no re-run
      if (!s.disabled) onChange(); // simulation is debounced
    });
  }
}

function refreshSliderAvailability(root, state) {
  root.querySelectorAll('.slider[data-only]').forEach((el) => {
    const on = el.dataset.only === state.mode;
    el.classList.toggle('off', !on);
    el.querySelector('input').disabled = !on;
    el.querySelector('.hint').textContent = on ? '' : (el.dataset.only === 'simple'
      ? 'Chỉ dùng ở chế độ Đơn giản (chế độ Agent tự sinh tỷ lệ dùng)'
      : 'Chỉ dùng ở chế độ Agent');
  });
}

// ---------------------------------------------------------------------
// Charts (Chart.js). One axis per chart, thin lines, recessive grid,
// hover tooltip on every chart.
// ---------------------------------------------------------------------
function createCharts(root) {
  Chart.defaults.font.family = getComputedStyle(document.documentElement).fontFamily;
  Chart.defaults.font.size = 12;
  Chart.defaults.color = COLORS.text;

  const baseOpts = (yTitle, extra = {}) => ({
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    interaction: { mode: 'index', intersect: false },
    plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, boxHeight: 2 } } },
    scales: {
      x: { grid: { display: false }, ticks: { maxTicksLimit: 12, autoSkip: true } },
      y: { grid: { color: COLORS.grid }, title: { display: true, text: yTitle }, ...extra.y },
    },
    ...extra.root,
  });

  const pages = new Chart(root.querySelector('#c-pages'), {
    type: 'line',
    data: { labels: [], datasets: [{ label: 'Trang/ngày', data: [], borderColor: COLORS.blue, borderWidth: 1.5, pointRadius: 0, pointHitRadius: 6 }] },
    options: { ...baseOpts('trang'), plugins: { legend: { display: false } } },
    plugins: [seasonShading],
  });

  const band = (unit, refLabel, yExtra) => ({
    type: 'line',
    data: {
      labels: [],
      datasets: [
        { label: 'P90', data: [], borderColor: 'transparent', pointRadius: 0, fill: false },
        { label: 'Dải P10–P90', data: [], borderColor: 'transparent', backgroundColor: COLORS.blueBand, pointRadius: 0, fill: '-1' },
        { label: 'P50', data: [], borderColor: COLORS.blue, borderWidth: 2, pointRadius: 3, pointHoverRadius: 5 },
        { label: refLabel, data: [], borderColor: COLORS.ref, borderWidth: 1.5, borderDash: [6, 4], pointRadius: 0 },
      ],
    },
    options: {
      ...baseOpts(unit, { y: yExtra }),
      plugins: {
        legend: { position: 'bottom', labels: { boxWidth: 12, boxHeight: 8, filter: (i) => i.text !== 'P90' } },
        tooltip: {
          callbacks: {
            label: (ctx) => {
              const n = ctx.dataset.label === 'Dải P10–P90' ? 'P10' : ctx.dataset.label;
              return `${n}: ${nf1.format(ctx.parsed.y)}`;
            },
          },
        },
      },
    },
  });

  const cumulative = new Chart(root.querySelector('#c-cum'), band('triệu đ', 'Vốn đầu tư (capex)'));
  const satisfaction = new Chart(root.querySelector('#c-sat'), band('điểm', 'Mức tối thiểu', { min: 0, max: 10 }));

  const payback = new Chart(root.querySelector('#c-payback'), {
    type: 'bar',
    data: { labels: [], datasets: [{ label: '% số lần chạy', data: [], backgroundColor: COLORS.blue, borderRadius: 4, maxBarThickness: 48 }] },
    options: {
      ...baseOpts('% số lần chạy', { y: { min: 0, max: 100 } }),
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => `${nf1.format(c.parsed.y)}% số lần chạy` } } },
      scales: {
        x: { grid: { display: false }, title: { display: true, text: 'tháng' } },
        y: { min: 0, max: 100, grid: { color: COLORS.grid }, title: { display: true, text: '%' } },
      },
    },
  });

  return { pages, cumulative, payback, satisfaction };
}

// Chart.js plugin: shade exam weeks, Tết and summer behind the daily line,
// with a text label so the meaning never depends on color alone.
const seasonShading = {
  id: 'seasonShading',
  beforeDatasetsDraw(chart) {
    const days = chart.$seasons;
    if (!days || !days.length) return;
    const { ctx, chartArea, scales } = chart;
    const kindOf = (d) => (d.isExam ? 'exam' : d.month === 1 ? 'tet' : d.month >= 6 && d.month <= 8 ? 'summer' : null);
    const style = {
      exam: { fill: 'rgba(244,114,48,0.14)', label: 'Mùa thi' },
      tet: { fill: 'rgba(220,60,61,0.10)', label: 'Tết' },
      summer: { fill: 'rgba(0,184,148,0.12)', label: 'Nghỉ hè' },
    };
    ctx.save();
    let i = 0;
    while (i < days.length) {
      const k = kindOf(days[i]);
      let j = i;
      while (j + 1 < days.length && kindOf(days[j + 1]) === k) j++;
      if (k) {
        const x0 = scales.x.getPixelForValue(i) - 1;
        const x1 = scales.x.getPixelForValue(j) + 1;
        ctx.fillStyle = style[k].fill;
        ctx.fillRect(x0, chartArea.top, x1 - x0, chartArea.bottom - chartArea.top);
        if (x1 - x0 > 28) {
          ctx.fillStyle = '#4a5563';
          ctx.font = '11px system-ui, sans-serif';
          ctx.fillText(style[k].label, x0 + 3, chartArea.top + 12);
        }
      }
      i = j + 1;
    }
    ctx.restore();
  },
};
