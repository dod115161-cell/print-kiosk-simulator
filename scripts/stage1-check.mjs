// Stage 1 console check: run with `npm run check`
// Prints the numeric acceptance tests (#1, #2, #3, #4, #7) + a demo run.
import { readFileSync } from 'node:fs';
import { makeConfig } from '../src/config.js';
import { runSimulation, runMonteCarlo } from '../src/sim/engine.js';
import { computeFeasibility } from '../src/sim/feasibility.js';

const personas = JSON.parse(readFileSync(new URL('../src/data/personas.json', import.meta.url), 'utf8'));
const vnd = (x) => Math.round(x).toLocaleString('vi-VN');
const pct = (x) => `${(x * 100).toFixed(1)}%`;
const ok = (cond) => (cond ? 'ĐẠT' : 'CHƯA ĐẠT');
const allOff = { toggles: { seasonality: false, incidents: false, rival: false } };

console.log('\n=== TEST 1: hòa vốn (Đơn giản, tắt mùa vụ/sự cố/đối thủ) ===');
{
  const c = makeConfig({ ...allOff, colorShare: 0 });
  const breakEven = c.fixedCostPerMonth / (c.pricePerPage - c.variableCostPerPage);
  console.log(`Công thức: ${vnd(c.fixedCostPerMonth)} / (${c.pricePerPage} - ${c.variableCostPerPage}) = ${vnd(breakEven)} trang/tháng`);
  // adoption chosen so expected demand = break-even pages
  const adoption = breakEven / (c.catchmentStudents * c.pagesPerUserPerMonth);
  const mc = runMonteCarlo(makeConfig({ ...allOff, colorShare: 0, adoptionRate: adoption }), personas, { mode: 'simple', runs: 200 });
  console.log(`Mô phỏng với adoption = ${adoption.toFixed(4)}: trang/tháng(30 ngày) P50 ≈ ${vnd(mc.pagesPerDay.p50 * 30)}, lãi ròng/tháng P50 ≈ ${vnd(mc.netPerMonth.p50)} đ`);
  console.log(`=> lãi ≈ 0 so với chi phí cố định 5 triệu: ${ok(Math.abs(mc.netPerMonth.p50) < 0.05 * c.fixedCostPerMonth)}`);
}

console.log('\n=== TEST 2: adoption 15% (Đơn giản, trước mùa vụ) ===');
{
  const c = makeConfig({ ...allOff });
  const users = c.catchmentStudents * c.adoptionRate;
  const mc = runMonteCarlo(c, personas, { mode: 'simple', runs: 200 });
  const pages30 = mc.pagesPerDay.p50 * 30;
  console.log(`Người dùng: ${users} ; kỳ vọng ${vnd(users * c.pagesPerUserPerMonth)} trang/tháng`);
  console.log(`Mô phỏng: ${vnd(pages30)} trang/30 ngày (P50) => ${ok(Math.abs(pages30 - 13500) / 13500 < 0.03)}`);
}

console.log('\n=== TEST 3: cùng seed -> cùng kết quả ===');
{
  const c = makeConfig();
  const a = JSON.stringify(runSimulation(c, personas, { mode: 'agent', seed: 42 }));
  const b = JSON.stringify(runSimulation(c, personas, { mode: 'agent', seed: 42 }));
  const s1 = JSON.stringify(runSimulation(c, personas, { mode: 'simple', seed: 42 }));
  const s2 = JSON.stringify(runSimulation(c, personas, { mode: 'simple', seed: 42 }));
  console.log(`Agent: ${ok(a === b)} ; Đơn giản: ${ok(s1 === s2)}`);
}

console.log('\n=== TEST 4: Monte Carlo 1000 lần chế độ Đơn giản < 3 giây ===');
{
  const c = makeConfig();
  const t0 = performance.now();
  runMonteCarlo(c, personas, { mode: 'simple', runs: 1000 });
  const sec = (performance.now() - t0) / 1000;
  console.log(`Thời gian: ${sec.toFixed(2)} giây (12 tháng) => ${ok(sec < 3)}`);
  const t1 = performance.now();
  runMonteCarlo(makeConfig(), personas, { mode: 'agent', runs: 50 });
  const perRun = (performance.now() - t1) / 50;
  console.log(`Chế độ Agent: ${perRun.toFixed(0)} ms/lần => 1000 lần ≈ ${(perRun).toFixed(0)} giây ; mặc định chạy ${c.monteCarloRunsAgent} lần ≈ ${(perRun * c.monteCarloRunsAgent / 1000).toFixed(1)} giây`);
}

console.log('\n=== TEST 7: tăng giá vượt maxPricePerPage của đa số persona ===');
{
  const maxPrices = personas.map((p) => p.maxPricePerPage).sort((a, b) => a - b);
  console.log(`maxPricePerPage của persona: ${maxPrices.join(', ')}`);
  for (const price of [1000, 1600, 2500]) {
    const mc = runMonteCarlo(makeConfig({ pricePerPage: price }), personas, { mode: 'agent', runs: 30 });
    console.log(`Giá ${price}đ: trang/ngày P50 ${mc.pagesPerDay.p50.toFixed(0)}, hài lòng P50 ${mc.satisfactionAvg.p50.toFixed(2)}, lãi/tháng P50 ${vnd(mc.netPerMonth.p50)} đ`);
  }
}

console.log('\n=== DEMO: Monte Carlo chế độ Agent, config mặc định ===');
{
  const c = makeConfig();
  const mc = runMonteCarlo(c, personas, { mode: 'agent', runs: c.monteCarloRunsAgent });
  const row = (name, v, f) => console.log(`${name.padEnd(28)} P10 ${f(v.p10).padStart(12)} | P50 ${f(v.p50).padStart(12)} | P90 ${f(v.p90).padStart(12)}`);
  const n1 = (x) => x.toFixed(1);
  const m = (x) => (Number.isFinite(x) ? `${x}` : 'không');
  console.log(`Số lần chạy: ${mc.runs}`);
  row('Trang/ngày', mc.pagesPerDay, n1);
  row('Utilization', mc.utilization, pct);
  row('Chờ trung bình (phút)', mc.avgWaitMinutes, (x) => x.toFixed(2));
  row('Doanh thu/tháng (đ)', mc.revenuePerMonth, vnd);
  row('Lãi ròng/tháng (đ)', mc.netPerMonth, vnd);
  row('Tháng hoàn vốn', mc.paybackMonth, m);
  row('Tỷ lệ bỏ vì chờ lâu', mc.balkRate, pct);
  row('Doanh thu mất do sự cố', mc.incidentLossRate, pct);
  row('Hài lòng TB (0-10)', mc.satisfactionAvg, (x) => x.toFixed(2));
  console.log(`Xác suất lỗ: ${pct(mc.lossProbability)}`);
  console.log('Phân bố tháng hoàn vốn:', mc.paybackHistogram.labels.map((l, i) => `${l}: ${mc.paybackHistogram.counts[i]}`).join(' | '));

  const f = computeFeasibility(mc, c.feasibilityThresholds);
  console.log(`\nTHẺ KHẢ THI: ${f.light.toUpperCase()}`);
  f.sentences.forEach((s, i) => console.log(`  ${i + 1}. ${s}`));

  const one = runSimulation(c, personas, { mode: 'agent', seed: 7 });
  const cm = one.summary.customer;
  console.log('\nChỉ số khách hàng (1 lần chạy, seed 7):');
  console.log(`  Biết đến kiosk cuối kỳ: ${pct(cm.awareShare)} ; đã dùng: ${pct(cm.usersShare)} ; quay lại: ${pct(cm.returnRate)} ; NPS: ${cm.nps.toFixed(0)} ; chuyển từ tiệm: ${pct(cm.switchRate)}`);
  console.log('  Phân khúc (lượt kiosk/agent):', cm.segments.map((s) => `${s.housing} ${s.visitsPerAgent.toFixed(1)}`).join(' | '));
  console.log('  Lý do không in ở kiosk (top 3):', one.summary.topReasons.slice(0, 3).map(([r, n]) => `${r} (${n})`).join(' ; '));
  console.log('  Theo tháng (trang, hài lòng):', one.monthly.map((mo) => `${mo.pages}/${mo.satisfaction?.toFixed(1)}`).join(' '));

  // Diary: try agents until we find one who used the kiosk in month 3 (Nov)
  let diaryAgent = 100;
  let d;
  do {
    diaryAgent++;
    d = runSimulation(c, personas, { mode: 'agent', seed: 7, diaryAgentId: diaryAgent, diaryMonth: 2, light: true });
  } while (!d.diary.some((e) => e.choice === 'kiosk') && diaryAgent < 140);
  console.log(`\nNhật ký agent #${diaryAgent} (tháng 11, có tuần thi giữa kỳ):`);
  for (const e of d.diary) {
    console.log(`  ${e.date} ${e.time} | ${e.pages} trang${e.color ? ' màu' : ''} | chọn ${e.choice} (P kiosk ${pct(e.pKiosk)}) | ${e.reason}` +
      (e.outcome ? ` | ${e.outcome}, chờ ${e.wait.toFixed(1)}p, hài lòng ${e.satisfaction.toFixed(1)}` : ''));
  }
}
