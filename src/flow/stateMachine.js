// Mode A: ONE state machine = single source of truth.
// The phone UI, the caption and (from GĐ4) the 3D scene only READ
// `flow.state` / `flow.ctx` and send events. Nobody else changes state.
//
// Events: tap, timeout, paymentConfirmed, jam, pause, reset
// Time: the machine has no setTimeout of its own. The UI calls
// flow.tick(dtMs) every frame; when paused, tick does nothing, so every
// timer (and the 3D scene that follows it) freezes on the exact step.

export const S = {
  INTRO: 'INTRO', IDLE: 'IDLE', SCAN_QR: 'SCAN_QR', UPLOAD: 'UPLOAD',
  CHOOSE_OPTIONS: 'CHOOSE_OPTIONS', REVIEW_PRICE: 'REVIEW_PRICE', PAY: 'PAY',
  WAIT_CONFIRM: 'WAIT_CONFIRM', PRINTING: 'PRINTING', DONE: 'DONE',
  JAMMED: 'JAMMED', REFUNDING: 'REFUNDING', DONE_REFUNDED: 'DONE_REFUNDED',
};

// Each state defines 4 things: phone screen, character action, machine
// (light + paper), caption. `auto` = ms before the character acts by itself
// (autoplay only). `machineMs` = ms before the MACHINE acts (always runs).
export const STATES = {
  INTRO: {
    phone: 'off', character: 'Nhìn đồng hồ 23:00, cần in bài nộp sáng mai, đi về phía trạm in',
    machine: { light: 'green' },
    caption: '23h tại KTX. Tiệm photo ngoài cổng đã kéo cửa, tắt đèn, nhưng sáng mai phải nộp bài.',
    auto: 4500,
  },
  IDLE: {
    phone: 'off', character: 'Đứng trước trạm in',
    machine: { light: 'green' },
    caption: 'Trạm in tự phục vụ 24/7, không có nhân viên. Đèn xanh: máy sẵn sàng.',
    auto: 2500,
  },
  SCAN_QR: {
    phone: 'camera', character: 'Rút điện thoại, quét mã QR dán trên thân máy',
    machine: { light: 'green' },
    caption: 'Quét QR là mở ngay trang web của trạm. Không cần cài app, không cần tài khoản.',
    auto: 2800,
  },
  UPLOAD: {
    phone: 'upload', character: 'Chọn file bài tập trong điện thoại',
    machine: { light: 'green' },
    caption: 'Gửi file thẳng từ điện thoại tới máy: không gửi Zalo, không cắm USB.',
    auto: 2000,
  },
  CHOOSE_OPTIONS: {
    phone: 'options', character: 'Chọn số bản, màu, số mặt, khổ giấy',
    machine: { light: 'green' },
    caption: 'Khách tự chọn tuỳ chọn in như ở tiệm, nhưng không phải chờ ai phục vụ.',
    auto: 3000,
  },
  REVIEW_PRICE: {
    phone: 'price', character: 'Xem giá',
    machine: { light: 'green' },
    caption: 'Giá tự tính theo bảng giá công khai: biết trước tiền, không mặc cả.',
    auto: 2500,
  },
  PAY: {
    phone: 'pay', character: 'Mở app ngân hàng, quét VietQR để trả tiền',
    machine: { light: 'green' },
    caption: 'Trả bằng VietQR hoặc ví điện tử (giả lập). Không cầm tiền mặt, không cần thu ngân.',
    auto: 3000,
  },
  WAIT_CONFIRM: {
    phone: 'waiting', character: 'Chờ vài giây',
    machine: { light: 'green' },
    caption: 'Máy CHỈ in khi hệ thống nhận tín hiệu "đã thanh toán" (webhook) từ ngân hàng, không tin lời khách.',
    machineMs: null, // set from config.webhookDelayMs
  },
  PRINTING: {
    phone: 'printing', character: 'Đứng chờ cạnh khay giấy',
    machine: { light: 'yellow-blink' },
    caption: 'Không cần nhân viên: máy chỉ in sau khi nhận tiền. Từng tờ chạy ra khay.',
  },
  DONE: {
    phone: 'done', character: 'Cầm xấp giấy, đi về phòng',
    machine: { light: 'green' },
    caption: 'Xong trong vài phút lúc nửa đêm. File bị xoá ngay sau khi in để bảo vệ dữ liệu cá nhân.',
  },
  JAMMED: {
    phone: 'jammed', character: 'Thấy đèn đỏ, xem thông báo trên điện thoại',
    machine: { light: 'red' },
    caption: 'Kẹt giấy: máy tự phát hiện, bật đèn đỏ và báo kỹ thuật viên. Khách chọn hoàn tiền hoặc mã in bù.',
    auto: 3000,
  },
  REFUNDING: {
    phone: 'refunding', character: 'Chờ hoàn tiền',
    machine: { light: 'red' },
    caption: 'Hệ thống tự hoàn ĐÚNG số tiền của các trang chưa in, không cần ai duyệt.',
    machineMs: 2000,
  },
  DONE_REFUNDED: {
    phone: 'refunded', character: 'Nhận tiền hoàn / mã in bù, cầm các trang đã in',
    machine: { light: 'red' },
    caption: 'Khách không mất tiền oan kể cả khi máy lỗi. Đây là cách tạo niềm tin khi không có nhân viên.',
  },
};

// Allowed transitions. Anything not listed is rejected.
// PRINTING is reachable ONLY from WAIT_CONFIRM via paymentConfirmed.
const TRANSITIONS = {
  INTRO: { tap: S.IDLE, timeout: S.IDLE },
  IDLE: { tap: S.SCAN_QR, timeout: S.SCAN_QR },
  SCAN_QR: { tap: S.UPLOAD, timeout: S.UPLOAD },
  UPLOAD: { tap: S.CHOOSE_OPTIONS, timeout: S.CHOOSE_OPTIONS },
  CHOOSE_OPTIONS: { tap: S.REVIEW_PRICE, timeout: S.REVIEW_PRICE },
  REVIEW_PRICE: { tap: S.PAY, timeout: S.PAY },
  PAY: { tap: S.WAIT_CONFIRM, timeout: S.WAIT_CONFIRM },
  WAIT_CONFIRM: { paymentConfirmed: S.PRINTING },
  PRINTING: { timeout: S.DONE, jam: S.JAMMED },
  JAMMED: { tap: S.REFUNDING, timeout: S.REFUNDING },
  REFUNDING: { timeout: S.DONE_REFUNDED },
  DONE: {},
  DONE_REFUNDED: {},
};

function freshCtx(config, autoplay) {
  return {
    autoplay,
    paused: false,
    timeInState: 0, // ms spent in the current state (only grows while not paused)
    source: null, // 'file' | 'photo'
    uploadProgress: 0, // 0..1
    options: { copies: 1, color: false, duplex: false, size: 'A4' },
    pages: 0, // pages of the document
    totalSides: 0, // pages x copies = printed sides to deliver
    unitPrice: 0,
    total: 0,
    paid: false, // customer pressed "I paid"
    paymentConfirmed: false, // webhook received (the only key to PRINTING)
    printed: 0,
    pageTimer: 0,
    jamArmed: false, // "Mô phỏng kẹt giấy" pressed before printing started
    jamAtSide: null,
    refundMethod: null, // 'money' | 'code'
    refundAmount: 0,
    reprintCode: null,
    fileDeleted: false,
    rejected: [], // log of rejected events (for tests / debugging)
  };
}

export function createKioskFlow(config, { autoplay = true } = {}) {
  let state = S.INTRO;
  let ctx = freshCtx(config, autoplay);
  const listeners = new Set();
  const history = [S.INTRO];

  const notify = () => listeners.forEach((fn) => fn(state, ctx));

  // Price = sides x unit price; A3 multiplies the unit price.
  function computePrice() {
    const o = ctx.options;
    const base = o.color ? config.pricePerPageColor : config.pricePerPage;
    ctx.unitPrice = base * (o.size === 'A3' ? config.a3PriceMultiplier : 1);
    ctx.totalSides = ctx.pages * o.copies;
    ctx.total = ctx.totalSides * ctx.unitPrice;
  }

  function go(to) {
    // SAFETY RULE: never enter PRINTING without a confirmed payment.
    if (to === S.PRINTING && !(ctx.paid && ctx.paymentConfirmed)) {
      ctx.rejected.push({ from: state, to, why: 'chưa thanh toán' });
      return false;
    }
    state = to;
    ctx.timeInState = 0;
    history.push(to);
    onEnter(to);
    return true;
  }

  function onEnter(s) {
    if (s === S.REVIEW_PRICE) computePrice();
    if (s === S.PRINTING) {
      ctx.printed = 0;
      ctx.pageTimer = 0;
      // a jam armed earlier happens around the middle of the job
      if (ctx.jamArmed) ctx.jamAtSide = Math.max(1, Math.floor(ctx.totalSides / 2) + 1);
    }
    if (s === S.DONE) ctx.fileDeleted = true;
    if (s === S.REFUNDING) {
      // refund EXACTLY the sides that were not printed
      const unprinted = ctx.totalSides - ctx.printed;
      ctx.refundAmount = unprinted * ctx.unitPrice;
      if (!ctx.refundMethod) ctx.refundMethod = 'money';
      if (ctx.refundMethod === 'code') ctx.reprintCode = `INBU-${String(1000 + unprinted * 37 + ctx.printed).slice(-4)}`;
    }
    if (s === S.DONE_REFUNDED) ctx.fileDeleted = true;
  }

  // Default choices the character makes in autoplay
  function autoPayload(s) {
    if (s === S.UPLOAD) return { source: 'file' };
    if (s === S.JAMMED) return { refundMethod: 'money' };
    return {};
  }

  // ---------------- public API ----------------
  function send(event, payload = {}) {
    if (event === 'reset') {
      state = S.INTRO;
      ctx = freshCtx(config, ctx.autoplay);
      history.length = 0;
      history.push(S.INTRO);
      notify();
      return true;
    }
    if (event === 'pause') {
      ctx.paused = payload.paused ?? !ctx.paused;
      notify();
      return true;
    }
    if (ctx.paused) { ctx.rejected.push({ from: state, event, why: 'đang tạm dừng' }); return false; }

    // "jam" outside PRINTING just arms a jam for the coming print job
    if (event === 'jam' && state !== S.PRINTING) {
      if ([S.DONE, S.DONE_REFUNDED, S.JAMMED, S.REFUNDING].includes(state)) return false;
      ctx.jamArmed = true;
      notify();
      return true;
    }

    // Per-state rules for taps that carry data or need preconditions
    if (event === 'tap' || event === 'timeout') {
      if (state === S.UPLOAD) {
        if (!ctx.source) {
          // first tap chooses the source and starts the upload bar
          const src = payload.source ?? (event === 'timeout' ? 'file' : null);
          if (!src) return false;
          ctx.source = src;
          ctx.pages = src === 'photo' ? config.demoPhotoPages : config.demoDocPages;
          ctx.timeInState = 0;
          notify();
          return true;
        }
        if (ctx.uploadProgress < 1) return false; // wait for the bar
      }
      if (state === S.CHOOSE_OPTIONS && payload.options) {
        ctx.options = { ...ctx.options, ...payload.options };
      }
      if (state === S.PAY) {
        ctx.paid = true; // customer says "paid": NOT enough to print
        ctx.payMethod = payload.method ?? 'vietqr';
      }
      if (state === S.JAMMED && payload.refundMethod) ctx.refundMethod = payload.refundMethod;
    }

    if (event === 'paymentConfirmed') {
      if (state !== S.WAIT_CONFIRM || !ctx.paid) {
        ctx.rejected.push({ from: state, event, why: 'webhook không hợp lệ ở bước này' });
        return false;
      }
      ctx.paymentConfirmed = true;
    }

    const to = TRANSITIONS[state][event];
    if (!to) {
      ctx.rejected.push({ from: state, event, why: 'không có chuyển trạng thái này' });
      return false;
    }
    const ok = go(to);
    notify();
    return ok;
  }

  // Advance time. Called every frame by the UI (or by tests).
  function tick(dt) {
    if (ctx.paused) return;
    ctx.timeInState += dt;
    const def = STATES[state];

    if (state === S.UPLOAD && ctx.source && ctx.uploadProgress < 1) {
      ctx.uploadProgress = Math.min(1, ctx.uploadProgress + dt / 1500);
      notify();
      if (ctx.uploadProgress < 1) return;
      ctx.timeInState = 0;
    }

    if (state === S.WAIT_CONFIRM && ctx.timeInState >= config.webhookDelayMs) {
      send('paymentConfirmed'); // the simulated bank webhook
      return;
    }

    if (state === S.PRINTING) {
      ctx.pageTimer += dt;
      while (ctx.pageTimer >= config.demoMsPerPage && state === S.PRINTING) {
        ctx.pageTimer -= config.demoMsPerPage;
        if (ctx.jamAtSide !== null && ctx.printed + 1 >= ctx.jamAtSide) {
          send('jam');
          return;
        }
        ctx.printed++;
        if (ctx.printed >= ctx.totalSides) {
          send('timeout'); // -> DONE
          return;
        }
      }
      notify();
      return;
    }

    if (def.machineMs && ctx.timeInState >= def.machineMs) {
      send('timeout');
      return;
    }

    if (ctx.autoplay && def.auto && ctx.timeInState >= def.auto) {
      send('timeout', autoPayload(state));
    }
  }

  return {
    get state() { return state; },
    get ctx() { return ctx; },
    get def() { return STATES[state]; },
    get history() { return [...history]; },
    send,
    tick,
    setAutoplay(on) { ctx.autoplay = on; ctx.timeInState = 0; notify(); },
    subscribe(fn) { listeners.add(fn); fn(state, ctx); return () => listeners.delete(fn); },
  };
}
