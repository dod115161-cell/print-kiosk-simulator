// Feasibility card: traffic light + 3 template sentences built from numbers.
// Rules (thresholds from config.feasibilityThresholds, all GIẢ ĐỊNH):
//   RED    if P50 payback > redPaybackMonths  OR  lossProbability > maxLossProbability
//   GREEN  if P50 payback <= greenPaybackMonths AND satisfaction >= minSatisfaction
//   YELLOW otherwise

const fmtMonths = (m) => (Number.isFinite(m) ? `${Math.round(m)} tháng` : 'không hoàn vốn');
const fmtPct = (x) => `${Math.round(x * 100)}%`;
const fmtVnd = (x) => `${Math.round(x / 1000).toLocaleString('vi-VN')}k đ`;

export function computeFeasibility(mc, thresholds) {
  const t = thresholds;
  const payback = mc.paybackMonth.p50;
  const loss = mc.lossProbability;
  const sat = mc.satisfactionAvg ? mc.satisfactionAvg.p50 : null;

  let light = 'yellow';
  if (payback > t.redPaybackMonths || loss > t.maxLossProbability) light = 'red';
  else if (payback <= t.greenPaybackMonths && (sat === null || sat >= t.minSatisfaction)) light = 'green';

  const sentences = [];

  // 1) Payback
  if (Number.isFinite(payback)) {
    const cmp = payback <= t.greenPaybackMonths ? 'nằm trong'
      : payback <= t.redPaybackMonths ? 'vượt' : 'vượt xa';
    sentences.push(
      `Trong một nửa số kịch bản, trạm hoàn vốn sau ${fmtMonths(payback)} ` +
      `(${cmp} mốc ${t.greenPaybackMonths} tháng); kịch bản xấu (P90) là ${fmtMonths(mc.paybackMonth.p90)}.`,
    );
  } else {
    sentences.push('Trong đa số kịch bản, lãi hằng tháng không đủ bù chi phí nên trạm không hoàn vốn.');
  }

  // 2) Loss probability + monthly profit
  sentences.push(
    `Xác suất lỗ (lãi ròng trung bình/tháng ≤ 0) là ${fmtPct(loss)} ` +
    `(ngưỡng chấp nhận ${fmtPct(t.maxLossProbability)}); lãi ròng/tháng P50 khoảng ${fmtVnd(mc.netPerMonth.p50)}.`,
  );

  // 3) Customer side
  if (sat !== null) {
    const ok = sat >= t.minSatisfaction ? 'đạt' : 'chưa đạt';
    sentences.push(
      `Hài lòng trung bình ${sat.toFixed(1)}/10, ${ok} mức tối thiểu ${t.minSatisfaction}; ` +
      `${fmtPct(mc.balkRate.p50)} lượt bỏ về vì chờ lâu và ${fmtPct(mc.incidentLossRate.p50)} doanh thu mất do sự cố.`,
    );
  } else {
    sentences.push(
      `Chế độ Đơn giản không đo hài lòng; ${fmtPct(mc.balkRate.p50)} lượt bỏ về vì chờ lâu, ` +
      `${fmtPct(mc.incidentLossRate.p50)} doanh thu mất do sự cố.`,
    );
  }

  return { light, sentences };
}
