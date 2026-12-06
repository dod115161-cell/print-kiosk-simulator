// Stage 3 console check: `npm run check:flow`
// Acceptance #6: pause freezes on the exact step, jam refunds exactly the
// unprinted pages, PRINTING is impossible without payment.
import { makeConfig } from '../src/config.js';
import { createKioskFlow, S } from '../src/flow/stateMachine.js';
import { createRng } from '../src/sim/rng.js';

const c = makeConfig();
const ok = (b) => (b ? 'ĐẠT' : 'CHƯA ĐẠT');
let allOk = true;
const check = (name, cond, extra = '') => { allOk &&= cond; console.log(`${ok(cond).padEnd(9)} ${name}${extra ? ' | ' + extra : ''}`); };
const run = (flow, ms, step = 50) => { for (let t = 0; t < ms; t += step) flow.tick(step); };

// 1) Autoplay happy path
{
  const f = createKioskFlow(c, { autoplay: true });
  run(f, 60000);
  check('Tự chạy đi hết luồng tới DONE', f.state === S.DONE, f.history.join(' → '));
  check('File bị xoá sau khi in', f.ctx.fileDeleted === true);
  check('Giá = 5 trang × 1.000đ = 5.000đ', f.ctx.total === 5000, `${f.ctx.total}đ`);
}

// 2) Cannot reach PRINTING without payment
{
  const f = createKioskFlow(c, { autoplay: false });
  f.send('tap'); f.send('tap'); f.send('tap'); // -> UPLOAD
  f.send('tap', { source: 'file' }); run(f, 2000); f.send('tap'); // -> CHOOSE_OPTIONS
  f.send('tap'); f.send('tap'); // -> PAY
  const fake = f.send('paymentConfirmed'); // forged webhook before paying
  check('Webhook giả ở bước PAY bị từ chối', !fake && f.state === S.PAY);
  run(f, 20000); // manual mode: nothing happens by itself
  check('Không bấm trả tiền thì đứng yên ở PAY', f.state === S.PAY);

  // Fuzz: 3000 random event sequences, PRINTING must always come right after
  // WAIT_CONFIRM with a confirmed payment.
  const rng = createRng(123);
  const events = ['tap', 'timeout', 'paymentConfirmed', 'jam', 'pause', 'reset'];
  let violations = 0; let reachedPrinting = 0;
  for (let k = 0; k < 3000; k++) {
    const g = createKioskFlow(c, { autoplay: rng.next() < 0.5 });
    let prev = g.state;
    for (let i = 0; i < 60; i++) {
      if (rng.next() < 0.5) g.send(events[rng.int(0, events.length - 1)], { source: 'file' });
      else g.tick(rng.int(10, 3000));
      if (g.state === S.PRINTING && prev !== S.PRINTING) {
        reachedPrinting++;
        if (prev !== S.WAIT_CONFIRM || !g.ctx.paymentConfirmed || !g.ctx.paid) violations++;
      }
      prev = g.state;
    }
  }
  check('Fuzz 3000 chuỗi sự kiện ngẫu nhiên: 0 lần vào PRINTING khi chưa thanh toán', violations === 0, `vào PRINTING hợp lệ ${reachedPrinting} lần`);
}

// 3) Jam refunds exactly the unprinted sides
{
  const f = createKioskFlow(c, { autoplay: true });
  f.send('jam'); // armed before printing -> jams around the middle
  run(f, 60000);
  const unprinted = f.ctx.totalSides - f.ctx.printed;
  check('Kẹt giấy (tự chạy) → DONE_REFUNDED', f.state === S.DONE_REFUNDED, f.history.slice(-4).join(' → '));
  check('Hoàn đúng tiền trang chưa in', f.ctx.refundAmount === unprinted * f.ctx.unitPrice,
    `in ${f.ctx.printed}/${f.ctx.totalSides}, hoàn ${f.ctx.refundAmount}đ = ${unprinted} × ${f.ctx.unitPrice}đ`);

  // Manual: 2 copies, color, A3 -> 10 sides x 6000đ; jam after 4 sides; choose reprint code
  const g = createKioskFlow(c, { autoplay: false });
  g.send('tap'); g.send('tap'); g.send('tap');
  g.send('tap', { source: 'file' }); run(g, 2000); g.send('tap');
  g.send('tap', { options: { copies: 2, color: true, size: 'A3' } });
  g.send('tap'); g.send('tap', { method: 'ewallet' });
  run(g, c.webhookDelayMs + 10);
  check('Webhook sau 2 giây → PRINTING', g.state === S.PRINTING);
  run(g, c.demoMsPerPage * 4 + 10);
  g.send('jam');
  g.send('tap', { refundMethod: 'code' });
  run(g, 3000);
  check('Kẹt giấy (tự thao tác, 2 bản màu A3) hoàn đúng tiền',
    g.ctx.refundAmount === (g.ctx.totalSides - g.ctx.printed) * g.ctx.unitPrice && g.ctx.printed === 4,
    `in ${g.ctx.printed}/${g.ctx.totalSides}, đơn giá ${g.ctx.unitPrice}đ, hoàn ${g.ctx.refundAmount}đ dạng ${g.ctx.refundMethod} ${g.ctx.reprintCode}`);
}

// 4) Pause freezes the exact step
{
  const f = createKioskFlow(c, { autoplay: true });
  while (f.state !== S.PRINTING) f.tick(50);
  run(f, c.demoMsPerPage * 2 + 100);
  const before = { state: f.state, printed: f.ctx.printed, t: f.ctx.pageTimer };
  f.send('pause');
  run(f, 30000);
  f.send('tap');
  const same = f.state === before.state && f.ctx.printed === before.printed && f.ctx.pageTimer === before.t;
  check('Tạm dừng 30 giây: đứng yên đúng bước, đúng trang', same, `${before.state} ${before.printed}/${f.ctx.totalSides}`);
  f.send('pause');
  run(f, 60000);
  check('Tiếp tục: in nốt tới DONE', f.state === S.DONE);
}

console.log(allOk ? '\nTất cả kiểm tra GĐ3 ĐẠT.' : '\nCó kiểm tra CHƯA ĐẠT.');
process.exitCode = allOk ? 0 : 1;
