// "Xem 1 agent ngẫu nhiên": one month diary of one simulated student.
// Runs in its own worker so it never interrupts the Monte Carlo worker.

const CHOICE_LABEL = { kiosk: 'Kiosk', rival: 'Tiệm photo', none: 'Không in' };
const OUTCOME_LABEL = {
  ok: 'In xong',
  balk: 'Bỏ về (chờ lâu)',
  jam: 'Kẹt giấy, hoàn tiền trang chưa in',
  network: 'Lỗi mạng, hoàn 100%',
  supply: 'Hết giấy/mực, hoàn tiền trang chưa in',
};
const WEEKDAY = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const nf0 = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });

let diaryWorker = null;

export function openAgentDiary(config, seed) {
  const modal = document.createElement('div');
  modal.className = 'modal-backdrop';
  modal.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-label="Nhật ký agent">
    <header><h2>Đang tìm một sinh viên giả lập…</h2><button class="btn secondary" data-close>Đóng</button></header>
    <p class="muted">Chạy lại mô phỏng với cùng seed để ghi nhật ký của 1 agent.</p></div>`;
  document.body.appendChild(modal);
  const close = () => modal.remove();
  modal.addEventListener('click', (e) => { if (e.target === modal || e.target.hasAttribute('data-close')) close(); });

  if (diaryWorker) diaryWorker.terminate(); // only one diary at a time
  diaryWorker = new Worker(new URL('../sim/worker.js', import.meta.url), { type: 'module' });
  diaryWorker.onmessage = (e) => {
    if (e.data.type === 'diary') render(modal.querySelector('.modal'), e.data, config);
    else if (e.data.type === 'error') modal.querySelector('.modal p').textContent = `Lỗi: ${e.data.message}`;
  };
  diaryWorker.postMessage({ type: 'diary', id: 1, config, seed });
}

function monthLabel(config, monthIndex) {
  const [y, m] = config.startDate.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + monthIndex, 1));
  return `tháng ${d.getUTCMonth() + 1}/${d.getUTCFullYear()}`;
}

function render(box, { diary, agent, monthIndex }, config) {
  const a = agent;
  const kioskCount = diary.filter((d) => d.choice === 'kiosk').length;
  const rows = diary.map((d) => {
    const wd = WEEKDAY[new Date(`${d.date}T00:00:00Z`).getUTCDay()];
    const result = d.outcome
      ? `${OUTCOME_LABEL[d.outcome]}${d.wait > 0.05 ? `, chờ ${nf1.format(d.wait)} phút` : ''}`
      : '–';
    return `<tr>
      <td>${wd} ${d.date.slice(8, 10)}/${d.date.slice(5, 7)} ${d.time}</td>
      <td>${d.pages} trang${d.color ? ' màu' : ''}</td>
      <td><span class="choice-tag ${d.choice}">${CHOICE_LABEL[d.choice]}</span></td>
      <td>${d.reason}</td>
      <td>${result}</td>
      <td>${d.satisfaction != null ? `${nf1.format(d.satisfaction)}/10` : '–'}</td>
    </tr>`;
  }).join('');

  box.innerHTML = `
    <header>
      <div>
        <h2>Nhật ký agent #${a.id}, ${monthLabel(config, monthIndex)}</h2>
        <p class="muted" style="margin:4px 0 0">Sinh từ persona ${a.personaName} (có nhiễu, không phải bản sao). ${diary.length} lần cần in, ${kioskCount} lần ở kiosk.</p>
      </div>
      <button class="btn secondary" data-close>Đóng</button>
    </header>
    <div class="profile">
      <div>Ngành<b>${a.major}</b></div>
      <div>Chỗ ở<b>${a.housing}</b></div>
      <div>Giá tối đa chấp nhận<b>${nf0.format(a.maxPricePerPage)} đ/trang</b></div>
      <div>Kiên nhẫn chờ<b>${nf1.format(a.patienceMinutes)} phút</b></div>
      <div>Rành công nghệ<b>${a.techLevel}/5</b></div>
      <div>Ngân sách in/tháng<b>${nf0.format(a.budget)} đ</b></div>
      <div>Nhu cầu in/tháng<b>${nf0.format(a.pagesPerMonth)} trang</b></div>
      <div>Biết kiosk từ đầu?<b>${a.aware ? 'Có' : 'Chưa'}</b></div>
    </div>
    ${diary.length ? `<table class="data diary">
      <thead><tr><th>Thời điểm</th><th>Cần in</th><th>Chọn</th><th>Vì sao</th><th>Kết quả</th><th>Hài lòng</th></tr></thead>
      <tbody>${rows}</tbody></table>` : '<p class="muted">Tháng này agent không có nhu cầu in.</p>'}
    <p class="muted" style="margin-top:12px">Lưu ý: mỗi agent đại diện cho ${nf1.format(config.catchmentStudents / config.numAgents)} sinh viên, nên số lần cần in ở đây là của cả nhóm đó.</p>`;
}
