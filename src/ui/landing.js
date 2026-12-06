// Landing page (GĐ6): problem, solution, business model, risks, roadmap,
// before/after computed from one simulation run, persona cards, entry buttons.
import { CONFIG, ASSUMED_KEYS } from '../config.js';
import { runSimulation } from '../sim/engine.js';
import personas from '../data/personas.json';

const GD = '<span class="badge-assumed">GIẢ ĐỊNH</span>';
const vnd = (n) => Math.round(n).toLocaleString('vi-VN') + ' đ';
const tag = (key) => (ASSUMED_KEYS.includes(key) ? GD : '');

const STEPS = [
  { icon: '📱', title: 'Quét QR', text: 'Quét mã trên máy bằng điện thoại, không cần cài app.' },
  { icon: '📄', title: 'Tải file', text: 'Chọn file PDF/Word hoặc chụp ảnh tài liệu.' },
  { icon: '⚙️', title: 'Chọn tuỳ chọn', text: 'Số bản, 1/2 mặt, đen trắng hay màu, A4/A3.' },
  { icon: '💳', title: 'Thanh toán QR', text: 'Chuyển khoản qua QR ngân hàng/ví, máy nhận xác nhận tự động.' },
  { icon: '🖨️', title: 'Máy in', text: 'Máy in ngay, màn hình báo "Đang in 3/5 trang".' },
  { icon: '✅', title: 'Lấy giấy', text: 'Lấy giấy ở khay. Lỗi máy thì tự hoàn tiền phần chưa in.' },
];

const LOCATIONS = [
  { name: 'Sảnh KTX (ưu tiên 1)', why: 'Gần nơi ở nhất (đi bộ ~2 phút), nhu cầu in khuya cao nhất.', key: 'walkMinutes' },
  { name: 'Thư viện / nhà học cơ sở Linh Trung', why: 'Sinh viên in tài liệu giữa các tiết học.', key: null },
  { name: 'Cơ sở Nguyễn Văn Cừ', why: 'Mở rộng khi máy đầu tiên đạt điểm hoà vốn.', key: null },
];

const RISKS = [
  ['Kẹt giấy, máy đứng nhiều giờ', `Thời gian chờ tháo kẹt ${CONFIG.jamDowntimeHours} giờ ${GD} là thông số nhạy nhất. Ký với ban quản lý KTX để nhân viên trực tháo kẹt; máy tự báo lỗi qua tin nhắn.`],
  ['Đã trả tiền nhưng lệnh in không tới máy', `Tự động hoàn tiền 100% (xác suất ${(CONFIG.networkFailProbability * 100).toFixed(0)}% ${GD}). Chỉ in khi máy đã nhận xác nhận thanh toán.`],
  ['Hết giấy, hết mực lúc khuya', `Cảm biến báo trước; nạp theo lịch mỗi ${CONFIG.paperRefillEveryPages.toLocaleString('vi-VN')} trang ${GD}. Mô phỏng cho thấy chờ nạp ${CONFIG.refillDelayHours} giờ làm mất nhiều doanh thu, nên cần nạp sớm.`],
  ['Giá cao hơn tiệm photo', `Kiosk ${vnd(CONFIG.pricePerPage)}/trang so với tiệm ${vnd(CONFIG.rivalPrice)} ${GD}. Bù lại bằng giờ mở 24/7 và không phải xếp hàng; có thể giảm giá giờ thấp điểm.`],
  ['Lo lộ file cá nhân', 'Xoá file ngay sau khi in xong hoặc sau 30 phút nếu không in; không lưu bản sao.'],
  ['Phá hoại, trộm giấy', 'Đặt trong sảnh có camera của KTX; khay giấy có khoá.'],
];

const ROADMAP = [
  ['Tháng 1–2', 'Khảo sát thật (thay personas.json mẫu), xin địa điểm ở sảnh KTX.'],
  ['Tháng 3–5', 'Thí điểm 1 máy, ghi số liệu thật: trang/ngày, kẹt giấy, thời gian chờ.'],
  ['Tháng 6', 'Thay các con số GIẢ ĐỊNH bằng số đo được, chạy lại mô phỏng.'],
  ['Sau 12 tháng', 'Nếu đã hoà vốn: thêm máy ở thư viện và cơ sở thứ hai.'],
];

// Before/after for a KTX student, using one Simple-mode run (seed 1).
function beforeAfter() {
  const r = runSimulation(CONFIG, personas, { mode: 'simple', seed: 1, recordEvents: true });
  const { t, kind } = r.events;
  let served = 0, night = 0;
  for (let i = 0; i < t.length; i++) {
    if (kind[i] !== 0) continue;
    served++;
    const h = (t[i] % 1440) / 60;
    if (h >= CONFIG.rivalClosesAtHour || h < CONFIG.rivalOpensAtHour) night++;
  }
  const walk = CONFIG.walkMinutes['KTX'];
  const printMin = (CONFIG.avgPagesPerJob * CONFIG.secondsPerPage) / 60;
  const before = walk.rival * 2 + CONFIG.rivalWaitMinutes + printMin;
  const after = walk.kiosk * 2 + r.summary.avgWaitMinutes + printMin;
  return { before, after, nightShare: served ? night / served : 0, wait: r.summary.avgWaitMinutes, perDay: r.summary.pagesPerDay };
}

export function mountLanding(root) {
  const c = CONFIG;
  const margin = c.pricePerPage - c.variableCostPerPage;
  const breakEvenPages = c.fixedCostPerMonth / margin;
  root.innerHTML = `
  <div class="landing">
    <section class="hero">
      <div>
        <h1>Print Kiosk 24/7</h1>
        <p class="lead">Trạm in tự phục vụ đặt ở KTX: quét QR, tải file, trả tiền bằng QR và lấy giấy, kể cả lúc 23 giờ khi tiệm photo đã đóng cửa.</p>
        <div class="hero-buttons">
          <a class="big-btn" href="#mode-a"><span>🧑‍🎓</span><b>Chế độ A</b><small>Xem 1 sinh viên in tài liệu, từng bước, có cảnh 3D</small></a>
          <a class="big-btn alt" href="#mode-b"><span>🏢</span><b>Chế độ B</b><small>Mô phỏng cả KTX trong 12 tháng: doanh thu, hoà vốn, đám đông 3D</small></a>
        </div>
      </div>
    </section>

    <section class="card">
      <h2>Vấn đề</h2>
      <div class="grid3">
        <div class="pain"><b>🌙 Tiệm đóng lúc ${c.rivalClosesAtHour}h ${GD}</b><p>Sinh viên làm bài khuya cần in gấp cho sáng hôm sau nhưng không có chỗ in.</p></div>
        <div class="pain"><b>⏳ Xếp hàng mùa thi</b><p>Tiệm photo ở cổng đông người, chờ khoảng ${c.rivalWaitMinutes} phút ${GD}, phải gửi file qua Zalo.</p></div>
        <div class="pain"><b>🚶 Đi xa</b><p>Từ KTX ra tiệm mất khoảng ${c.walkMinutes['KTX'].rival} phút đi bộ mỗi chiều ${GD}.</p></div>
      </div>
    </section>

    <section class="card">
      <h2>Giải pháp: 6 bước</h2>
      <ol class="steps">${STEPS.map((s, i) => `<li><div class="step-icon">${s.icon}</div><b>${i + 1}. ${s.title}</b><p>${s.text}</p></li>`).join('')}</ol>
    </section>

    <section class="card" id="before-after">
      <h2>Trước và sau (sinh viên ở KTX, 1 lần in ${c.avgPagesPerJob} trang)</h2>
      <p class="muted">Đang tính từ mô phỏng…</p>
    </section>

    <section class="card">
      <h2>Địa điểm đề xuất</h2>
      <p class="muted">Chưa khảo sát thực tế, chỉ là đề xuất ${GD}.</p>
      <ul class="loc">${LOCATIONS.map((l) => `<li><b>📍 ${l.name}</b><span>${l.why}</span></li>`).join('')}</ul>
    </section>

    <section class="card">
      <h2>Mô hình kinh doanh</h2>
      <table class="tbl">
        <tbody>
          <tr><td>Giá in đen trắng / trang</td><td>${vnd(c.pricePerPage)} ${tag('pricePerPage')}</td></tr>
          <tr><td>Giá in màu / trang</td><td>${vnd(c.pricePerPageColor)} ${tag('pricePerPageColor')}</td></tr>
          <tr><td>Chi phí biến đổi / trang (giấy, mực, hao mòn, phí thanh toán)</td><td>${vnd(c.variableCostPerPage)} ${tag('variableCostPerPage')}</td></tr>
          <tr><td>Lãi gộp / trang đen trắng</td><td>${vnd(margin)}</td></tr>
          <tr><td>Chi phí cố định / tháng (thuê chỗ, điện, internet, bảo trì)</td><td>${vnd(c.fixedCostPerMonth)} ${tag('fixedCostPerMonth')}</td></tr>
          <tr><td>Vốn đầu tư ban đầu (máy in + vỏ kiosk)</td><td>${vnd(c.capex)} ${tag('capex')}</td></tr>
          <tr><td>Chia doanh thu cho chủ địa điểm</td><td>${(c.revenueShare * 100).toFixed(0)}% ${tag('revenueShare')}</td></tr>
          <tr class="total"><td>Số trang cần in mỗi tháng để không lỗ (chưa tính hoàn vốn)</td><td>≈ ${Math.round(breakEvenPages).toLocaleString('vi-VN')} trang (≈ ${Math.round(breakEvenPages / 30)} trang/ngày)</td></tr>
        </tbody>
      </table>
      <p class="muted">Mọi con số lấy trực tiếp từ <code>src/config.js</code>. Đổi giả định và xem kết quả ở <a href="#mode-b">Chế độ B</a>.</p>
    </section>

    <section class="card">
      <h2>Rủi ro và cách giảm</h2>
      <table class="tbl risks"><thead><tr><th>Rủi ro</th><th>Cách giảm</th></tr></thead>
        <tbody>${RISKS.map(([r, m]) => `<tr><td><b>${r}</b></td><td>${m}</td></tr>`).join('')}</tbody></table>
    </section>

    <section class="card">
      <h2>Lộ trình</h2>
      <ol class="roadmap">${ROADMAP.map(([w, d]) => `<li><b>${w}</b><span>${d}</span></li>`).join('')}</ol>
    </section>

    <section class="card">
      <h2>Chân dung người dùng</h2>
      <p class="muted">10 persona <b>MẪU</b> (không phải dữ liệu khảo sát thật). Thay file <code>src/data/personas.json</code> bằng dữ liệu của nhóm.</p>
      <div class="personas">${personas.map((p) => `
        <div class="persona ${p.wouldUse ? 'yes' : 'no'}">
          <div class="p-head"><b>${p.name}</b><span>${p.wouldUse ? 'Sẽ dùng' : 'Chưa muốn dùng'}</span></div>
          <div class="muted">${p.major} · năm ${p.year} · ${p.housing}</div>
          <div class="p-stats">${p.pagesPerMonth} trang/tháng · chấp nhận tối đa ${vnd(p.maxPricePerPage)}/trang · chờ được ${p.patienceMinutes} phút</div>
          <div>👍 ${p.mainReason}</div>
          <div>⚠️ ${p.mainBlocker}</div>
        </div>`).join('')}</div>
    </section>

    <section class="hero-buttons bottom">
      <a class="big-btn" href="#mode-a"><span>🧑‍🎓</span><b>Xem Chế độ A</b><small>Một sinh viên, từng bước</small></a>
      <a class="big-btn alt" href="#mode-b"><span>🏢</span><b>Xem Chế độ B</b><small>Cả KTX, 12 tháng</small></a>
    </section>
  </div>`;

  // Run the small simulation after first paint so the page shows immediately.
  setTimeout(() => {
    const ba = beforeAfter();
    const saved = ba.before - ba.after;
    root.querySelector('#before-after').innerHTML = `
      <h2>Trước và sau (sinh viên ở KTX, 1 lần in ${c.avgPagesPerJob} trang)</h2>
      <div class="ba">
        <div class="ba-col before"><h3>Trước: ra tiệm photo</h3>
          <div class="ba-num">${ba.before.toFixed(0)} phút</div>
          <p>Đi bộ ${c.walkMinutes['KTX'].rival} phút × 2 chiều + chờ ${c.rivalWaitMinutes} phút ${GD}. Sau ${c.rivalClosesAtHour}h: <b>không in được</b>.</p></div>
        <div class="ba-arrow">→</div>
        <div class="ba-col after"><h3>Sau: kiosk ở sảnh KTX</h3>
          <div class="ba-num">${ba.after.toFixed(0)} phút</div>
          <p>Đi bộ ${c.walkMinutes['KTX'].kiosk} phút × 2 chiều + chờ trung bình ${ba.wait < 0.1 ? "dưới 0,1" : ba.wait.toFixed(1).replace(".", ",")} phút (từ mô phỏng; mùa thi lâu hơn). Mở 24/7.</p></div>
      </div>
      <p><b>Tiết kiệm ≈ ${saved.toFixed(0)} phút mỗi lần in.</b> Trong mô phỏng, <b>${(ba.nightShare * 100).toFixed(0)}%</b> lượt in thành công rơi vào lúc tiệm đã đóng cửa (${c.rivalClosesAtHour}h–${c.rivalOpensAtHour}h), tức là trước đây những lượt này không in được.</p>
      <p class="muted">Kết quả 1 lần chạy chế độ Đơn giản (seed 1), dựa trên giả định trong config, không phải số đo thật.</p>`;
  }, 50);
}
