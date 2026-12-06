// Phone frame (HTML/CSS) showing exactly the web page the character uses.
// It only READS flow.state / flow.ctx and SENDS events; it never changes
// state by itself (single source of truth = flow/stateMachine.js).

import { S } from '../flow/stateMachine.js';

const nf0 = new Intl.NumberFormat('vi-VN');
const vnd = (x) => `${nf0.format(x)}đ`;
const STATION = 'Trạm in KTX · K01';

// Deterministic fake QR pattern (clearly labelled as simulated)
function fakeQr(seed, size = 21) {
  let s = seed >>> 0;
  const cells = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const finder = (x < 7 && y < 7) || (x >= size - 7 && y < 7) || (x < 7 && y >= size - 7);
      let on;
      if (finder) {
        const fx = x >= size - 7 ? x - (size - 7) : x;
        const fy = y >= size - 7 ? y - (size - 7) : y;
        on = fx === 0 || fx === 6 || fy === 0 || fy === 6 || (fx >= 2 && fx <= 4 && fy >= 2 && fy <= 4);
      } else {
        s = (s * 1103515245 + 12345) >>> 0;
        on = (s >>> 16) % 2 === 0;
      }
      cells.push(`<i class="${on ? 'on' : ''}"></i>`);
    }
  }
  return `<div class="qr" style="--n:${size}">${cells.join('')}</div>`;
}

export function mountPhone(el, flow) {
  el.innerHTML = `
    <div class="phone" aria-label="Màn hình điện thoại của khách">
      <div class="phone-notch"></div>
      <div class="phone-status"><span id="ph-clock">23:0x</span><span>📶 🔋</span></div>
      <div class="phone-screen" id="ph-screen"></div>
    </div>`;
  const screen = el.querySelector('#ph-screen');
  const clock = el.querySelector('#ph-clock');
  let lastKey = '';
  let draft = null; // options being edited on CHOOSE_OPTIONS

  // Clicks: one delegated handler, reads data-* attributes
  screen.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b || b.disabled) return;
    const act = b.dataset.act;
    if (act === 'source') flow.send('tap', { source: b.dataset.v });
    else if (act === 'next') flow.send('tap');
    else if (act === 'options') flow.send('tap', { options: draft });
    else if (act === 'pay') flow.send('tap', { method: b.dataset.v });
    else if (act === 'refund') flow.send('tap', { refundMethod: b.dataset.v });
  });
  screen.addEventListener('change', (e) => {
    const t = e.target;
    if (!draft || !t.name) return;
    if (t.name === 'copies') draft.copies = Math.max(1, Math.min(20, parseInt(t.value, 10) || 1));
    else if (t.name === 'color') draft.color = t.value === 'color';
    else if (t.name === 'duplex') draft.duplex = t.value === '2';
    else if (t.name === 'size') draft.size = t.value;
  });

  function render(state, ctx) {
    const minute = Math.min(59, Math.floor(flow.history.length * 0.7));
    clock.textContent = `23:${String(minute).padStart(2, '0')}`;
    // Re-render only when something visible changed (keeps clicks/forms stable)
    const key = [state, ctx.source, Math.round(ctx.uploadProgress * 100), ctx.printed, ctx.autoplay,
      ctx.refundMethod, state === S.PAY ? ctx.paid : ''].join('|');
    if (key === lastKey) return;
    lastKey = key;
    if (state === S.CHOOSE_OPTIONS && !draft) draft = { ...ctx.options };
    if (state !== S.CHOOSE_OPTIONS) draft = null;
    screen.innerHTML = screens[STATES_TO_SCREEN[state]](ctx, draft, state);
    screen.classList.toggle('autoplay', ctx.autoplay);
  }

  flow.subscribe(render);
}

const STATES_TO_SCREEN = {
  INTRO: 'off', IDLE: 'off', SCAN_QR: 'camera', UPLOAD: 'upload', CHOOSE_OPTIONS: 'options',
  REVIEW_PRICE: 'price', PAY: 'pay', WAIT_CONFIRM: 'waiting', PRINTING: 'printing',
  DONE: 'done', JAMMED: 'jammed', REFUNDING: 'refunding', DONE_REFUNDED: 'refunded',
};

const header = () => `<div class="web-head"><span class="web-logo">🖨️</span><div><b>Print Kiosk 24/7</b><small>${STATION}</small></div></div>`;
const btn = (act, label, v = '', cls = '') => `<button class="ph-btn ${cls}" data-act="${act}" data-v="${v}">${label}</button>`;
const steps = (n) => `<div class="ph-steps">${['Tải file', 'Tuỳ chọn', 'Giá', 'Trả tiền', 'In'].map((s, i) => `<span class="${i < n ? 'done' : i === n ? 'cur' : ''}">${s}</span>`).join('')}</div>`;

const screens = {
  off: (ctx, d, state) => `<div class="ph-lock"><div class="big-clock">23:00</div><p>Thứ Ba</p><p class="note">🔔 Nhắc: nộp bài báo cáo lúc 7:00 sáng mai</p>
    <div class="lock-action">${state === 'INTRO' ? btn('next', '🚶 Đi tới trạm in', '', 'primary') : btn('next', '📷 Mở camera quét QR', '', 'primary')}</div></div>`,

  camera: () => `<div class="ph-camera"><div class="viewfinder">${fakeQr(7, 21)}<div class="scanline"></div></div>
    <p>Đang quét mã QR trên máy…</p><div class="url-pill">kiosk.example/K01</div>
    <div class="lock-action">${btn('next', 'Mở trang web của trạm', '', 'primary')}</div></div>`,

  upload: (ctx) => {
    if (!ctx.source) {
      return `${header()}${steps(0)}<div class="ph-body"><h3>Bạn muốn làm gì?</h3>
        ${btn('source', '📄 In file<br><small>PDF, Word, ảnh</small>', 'file', 'tile primary')}
        ${btn('source', '📑 Photo<br><small>Đặt giấy lên mặt kính</small>', 'photo', 'tile')}
        <p class="hint">File chỉ dùng để in và bị xoá ngay sau khi in.</p></div>`;
    }
    const pct = Math.round(ctx.uploadProgress * 100);
    const name = ctx.source === 'file' ? 'BaoCao_ThiNghiem.pdf' : 'Ảnh quét mặt kính';
    const doing = ctx.source === 'file' ? 'Đang tải lên' : 'Đang quét';
    return `${header()}${steps(0)}<div class="ph-body"><h3>${doing}</h3>
      <div class="file-row">${ctx.source === 'file' ? '📄' : '📑'} ${name}<small>${ctx.pages} trang</small></div>
      <div class="ph-progress"><div style="width:${pct}%"></div></div><p class="hint">${pct}%</p>
      ${btn('next', 'Tiếp tục', '', `primary ${pct < 100 ? 'wait' : ''}`).replace('<button', pct < 100 ? '<button disabled' : '<button')}</div>`;
  },

  options: (ctx, d) => {
    const o = d ?? ctx.options;
    const radio = (name, v, label, on) => `<label class="chip"><input type="radio" name="${name}" value="${v}" ${on ? 'checked' : ''}><span>${label}</span></label>`;
    return `${header()}${steps(1)}<div class="ph-body"><h3>Tuỳ chọn in</h3>
      <div class="opt"><span>Số bản</span><input type="number" name="copies" min="1" max="20" value="${o.copies}"></div>
      <div class="opt"><span>Màu</span><div>${radio('color', 'bw', 'Đen trắng', !o.color)}${radio('color', 'color', 'Màu', o.color)}</div></div>
      <div class="opt"><span>Số mặt</span><div>${radio('duplex', '1', '1 mặt', !o.duplex)}${radio('duplex', '2', '2 mặt', o.duplex)}</div></div>
      <div class="opt"><span>Khổ</span><div>${radio('size', 'A4', 'A4', o.size === 'A4')}${radio('size', 'A3', 'A3', o.size === 'A3')}</div></div>
      ${btn('options', 'Xem giá', '', 'primary')}</div>`;
  },

  price: (ctx) => {
    const o = ctx.options;
    return `${header()}${steps(2)}<div class="ph-body"><h3>Xác nhận giá</h3>
      <table class="bill">
        <tr><td>Tài liệu</td><td>${ctx.pages} trang × ${o.copies} bản</td></tr>
        <tr><td>Kiểu in</td><td>${o.color ? 'Màu' : 'Đen trắng'}, ${o.duplex ? '2 mặt' : '1 mặt'}, ${o.size}</td></tr>
        <tr><td>Đơn giá</td><td>${vnd(ctx.unitPrice)}/trang</td></tr>
        <tr class="total"><td>Tổng</td><td>${vnd(ctx.total)}</td></tr>
      </table>
      <p class="hint">Bảng giá lấy từ config <span class="badge-assumed">GIẢ ĐỊNH</span></p>
      ${btn('next', 'Thanh toán', '', 'primary')}</div>`;
  },

  pay: (ctx) => `${header()}${steps(3)}<div class="ph-body"><h3>Thanh toán ${vnd(ctx.total)}</h3>
      <div class="qr-box">${fakeQr(ctx.total + 99, 25)}<small>VietQR · GIẢ LẬP, không quét được</small></div>
      ${btn('pay', 'Tôi đã chuyển khoản', 'vietqr', 'primary')}
      ${btn('pay', 'Trả bằng ví điện tử (giả lập)', 'ewallet')}</div>`,

  waiting: () => `${header()}${steps(3)}<div class="ph-body center"><div class="spinner"></div>
      <h3>Đang chờ ngân hàng xác nhận…</h3>
      <p class="hint">Máy chỉ in khi nhận được tín hiệu "đã thanh toán" (webhook). Bấm "đã chuyển" thôi là chưa đủ.</p></div>`,

  printing: (ctx) => {
    const pct = Math.round((ctx.printed / ctx.totalSides) * 100);
    return `${header()}${steps(4)}<div class="ph-body center"><div class="ok-badge">✓ Đã nhận ${vnd(ctx.total)}</div>
      <h3>Đang in ${Math.min(ctx.printed + 1, ctx.totalSides)}/${ctx.totalSides} trang</h3>
      <div class="ph-progress"><div style="width:${pct}%"></div></div>
      <p class="hint">Lấy giấy ở khay phía dưới máy.</p></div>`;
  },

  done: (ctx) => `${header()}<div class="ph-body center"><div class="done-icon">✓</div>
      <h3>Hoàn tất</h3><p>Đã in ${ctx.totalSides}/${ctx.totalSides} trang.</p>
      <p class="secure">🔒 File của bạn đã được xoá để bảo mật.</p></div>`,

  jammed: (ctx) => `${header()}<div class="ph-body"><div class="alert">⚠ Máy bị kẹt giấy</div>
      <p>Đã in <b>${ctx.printed}/${ctx.totalSides}</b> trang. Kỹ thuật viên đã được báo tự động.</p>
      <p>Chọn cách xử lý <b>${ctx.totalSides - ctx.printed} trang</b> chưa in:</p>
      ${btn('refund', `Hoàn ${vnd((ctx.totalSides - ctx.printed) * ctx.unitPrice)}`, 'money', 'primary')}
      ${btn('refund', 'Nhận mã in bù (dùng lần sau)', 'code')}</div>`,

  refunding: (ctx) => `${header()}<div class="ph-body center"><div class="spinner red"></div>
      <h3>${ctx.refundMethod === 'code' ? 'Đang tạo mã in bù…' : 'Đang hoàn tiền…'}</h3>
      <p>${ctx.totalSides - ctx.printed} trang chưa in × ${vnd(ctx.unitPrice)} = <b>${vnd(ctx.refundAmount)}</b></p></div>`,

  refunded: (ctx) => `${header()}<div class="ph-body center"><div class="done-icon warn">↺</div>
      ${ctx.refundMethod === 'code'
        ? `<h3>Mã in bù: ${ctx.reprintCode}</h3><p>Dùng được cho ${ctx.totalSides - ctx.printed} trang, trị giá ${vnd(ctx.refundAmount)}.</p>`
        : `<h3>Đã hoàn ${vnd(ctx.refundAmount)}</h3><p>Về tài khoản đã thanh toán.</p>`}
      <p>Bạn đã nhận ${ctx.printed} trang in được.</p>
      <p class="secure">🔒 File của bạn đã được xoá để bảo mật.</p></div>`,
};
