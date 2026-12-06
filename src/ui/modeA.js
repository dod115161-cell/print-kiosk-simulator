// Mode A view: left = scene (GĐ3: 2D placeholder, GĐ4: Three.js),
// right = phone, bottom = caption + controls.
// Everything reads the same flow (state machine). The animation loop only
// calls flow.tick(dt); pausing the flow freezes the whole picture.

import { createKioskFlow, STATES, S } from '../flow/stateMachine.js';
import { mountPhone } from './phone.js';
import { makeConfig } from '../config.js';
import { createKioskScene } from '../scene/scene.js';

const ORDER = [S.INTRO, S.IDLE, S.SCAN_QR, S.UPLOAD, S.CHOOSE_OPTIONS, S.REVIEW_PRICE, S.PAY, S.WAIT_CONFIRM, S.PRINTING, S.DONE];
const LIGHT_TEXT = { green: 'Xanh: sẵn sàng', 'yellow-blink': 'Vàng nhấp nháy: đang in', red: 'Đỏ: sự cố' };

export function mountModeA(root) {
  const config = makeConfig();
  const flow = createKioskFlow(config, { autoplay: true });

  root.innerHTML = `
  <main class="mode-a">
    <div class="mode-a-grid">
      <section class="scene-panel card" id="scene-panel">
        <div class="scene3d" id="scene3d"></div>
        <div class="scene-stub" id="scene-stub">
          <div class="stub-top"><span id="stub-clock">🌙 23:00 · KTX</span><span class="stub-tag" id="stub-tag">Bản 2D (trình duyệt không hỗ trợ WebGL)</span></div>
          <div class="stub-row">
            <div class="stub-shop"><div class="shop-sign">PHOTO</div><div class="shutter"></div><small>Tiệm photo ngoài cổng<br><b>ĐÃ ĐÓNG CỬA</b></small></div>
            <div class="stub-kiosk">
              <div class="k-screen" id="k-screen">K01</div>
              <div class="k-qr">QR</div>
              <div class="k-light" id="k-light"></div>
              <div class="k-glass">mặt kính</div>
              <div class="k-tray" id="k-tray"></div>
            </div>
            <div class="stub-person" id="stub-person">🧑‍🎓</div>
          </div>
          <div class="stub-info">
            <div><span class="lbl">Nhân vật</span><span id="stub-char"></span></div>
            <div><span class="lbl">Máy</span><span id="stub-machine"></span></div>
          </div>
        </div>
      </section>
      <section class="phone-panel" id="phone-panel"></section>
    </div>

    <div class="caption card" aria-live="polite">
      <div class="cap-step" id="cap-step"></div>
      <p id="cap-text"></p>
      <div class="cap-dots" id="cap-dots"></div>
    </div>

    <div class="mode-a-controls">
      <div class="segmented two" role="group" aria-label="Cách chạy">
        <button id="btn-auto" class="on">▶ Tự chạy</button>
        <button id="btn-manual">👆 Tự thao tác</button>
      </div>
      <button class="btn secondary" id="btn-jam">⚠ Mô phỏng kẹt giấy</button>
      <button class="btn secondary" id="btn-pause">⏸ Tạm dừng</button>
      <button class="btn" id="btn-reset">↺ Chạy lại</button>
      <div class="segmented two" role="group" aria-label="Áo nhân vật" id="uniform-switch">
        <button data-uniform="HCMUS" class="on">Áo HCMUS</button>
        <button data-uniform="UEH">Áo UEH</button>
      </div>
    </div>
    <p class="muted center-text" id="mode-hint"></p>
  </main>`;

  const $ = (s) => root.querySelector(s);
  mountPhone($('#phone-panel'), flow);

  // 3D scene; if WebGL is not available, keep the 2D picture as a fallback
  let scene3d = null;
  try {
    scene3d = createKioskScene($('#scene3d'), flow, config);
    $('#scene-panel').classList.add('has-3d');
  } catch (err) {
    console.warn('WebGL not available, using 2D fallback', err);
  }

  // ---- controls ----
  const setAuto = (on) => {
    flow.setAutoplay(on);
    $('#btn-auto').classList.toggle('on', on);
    $('#btn-manual').classList.toggle('on', !on);
  };
  $('#btn-auto').onclick = () => setAuto(true);
  $('#btn-manual').onclick = () => setAuto(false);
  $('#btn-jam').onclick = () => flow.send('jam');
  $('#btn-pause').onclick = () => flow.send('pause');
  root.querySelectorAll('[data-uniform]').forEach((b) => {
    b.onclick = () => {
      if (scene3d) scene3d.setUniform(b.dataset.uniform); // friend wears the other shirt
      root.querySelectorAll('[data-uniform]').forEach((x) => x.classList.toggle('on', x === b));
    };
  });
  $('#btn-reset').onclick = () => { flow.send('reset'); if (flow.ctx.paused) flow.send('pause'); };

  // ---- render scene stub + caption from the SAME state ----
  flow.subscribe((state, ctx) => {
    const def = STATES[state];
    root.querySelector('.mode-a').classList.toggle('paused', ctx.paused);

    // machine light + tray
    const light = def.machine.light;
    $('#k-light').className = `k-light ${light}`;
    $('#k-screen').textContent = state === S.PRINTING ? `${Math.min(ctx.printed + 1, ctx.totalSides)}/${ctx.totalSides}` : state === S.JAMMED || state === S.REFUNDING || state === S.DONE_REFUNDED ? 'LỖI' : 'K01';
    const sheets = state === S.PRINTING || state === S.DONE || state.startsWith('JAM') || state.startsWith('REFUND') || state === S.DONE_REFUNDED ? ctx.printed : 0;
    $('#k-tray').innerHTML = Array.from({ length: Math.min(sheets, 12) }, (_, i) => `<i style="--i:${i}"></i>`).join('');
    $('#stub-person').className = `stub-person p-${state.toLowerCase()}`;
    $('#stub-char').textContent = def.character;
    $('#stub-machine').textContent = `Đèn ${LIGHT_TEXT[light]}${state === S.PRINTING ? `, đã ra ${ctx.printed}/${ctx.totalSides} tờ` : ''}`;

    // caption
    const idx = ORDER.indexOf(state);
    const errorBranch = idx === -1;
    $('#cap-step').textContent = errorBranch
      ? `Nhánh sự cố · ${state === S.JAMMED ? 'Kẹt giấy' : state === S.REFUNDING ? 'Hoàn tiền' : 'Đã xử lý xong'}`
      : `Bước ${idx + 1}/${ORDER.length}`;
    $('#cap-text').textContent = def.caption;
    $('#cap-dots').innerHTML = ORDER.map((s, i) => `<i class="${i < idx || (errorBranch && i <= 8) ? 'done' : i === idx ? 'cur' : ''}"></i>`).join('');

    $('#btn-pause').textContent = ctx.paused ? '▶ Tiếp tục' : '⏸ Tạm dừng';
    $('#btn-jam').classList.toggle('armed', ctx.jamArmed && state !== S.JAMMED);
    $('#btn-jam').textContent = ctx.jamArmed && state !== S.PRINTING && !state.startsWith('JAM') && !state.startsWith('REFUND') && state !== S.DONE_REFUNDED
      ? '⚠ Sẽ kẹt giấy khi in' : '⚠ Mô phỏng kẹt giấy';
    $('#mode-hint').textContent = ctx.paused ? 'Đang tạm dừng: mọi thứ đứng yên đúng bước này.'
      : ctx.autoplay ? 'Tự chạy: nhân vật tự thao tác. Chuyển sang "Tự thao tác" để tự bấm trên điện thoại.'
        : 'Tự thao tác: bấm các nút trên màn hình điện thoại. Máy (webhook, in, hoàn tiền) vẫn tự chạy.';
  });

  // ---- animation loop: the ONLY place time advances ----
  let last = performance.now();
  let raf = 0;
  const loop = (now) => {
    const dt = Math.min(100, now - last); // clamp: tab switch must not skip steps
    last = now;
    if (root.offsetParent !== null) {
      // only when visible
      flow.tick(dt); // 1) the state machine moves time forward
      if (scene3d) scene3d.update(dt); // 2) the scene draws what the state says
    }
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);

  return { flow, stop: () => cancelAnimationFrame(raf) };
}
