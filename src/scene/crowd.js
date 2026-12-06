// Mode B 3D crowd: a SAMPLE of up to MAX students replaying the event log
// of one detailed simulation run (from the Web Worker).
//
// Key idea: the picture at sim time T is a PURE FUNCTION of T and the event
// log. We never "move" people step by step; for each event we ask "where is
// this person at time T?". So play / pause / scrub the timeline / change
// speed all work for free and the replay always matches the numbers.
//
// Every body part is ONE InstancedMesh (one draw call for all legs, one for
// all heads...). Only Box / Sphere / Cylinder geometries.

import * as THREE from 'three';
import { buildWorld, buildKiosk, KIOSK_FRONT, DORM_DOOR } from './scene.js';
import { UNIFORMS } from './student.js';

const MAX = 80; // max figures drawn at once (spec: sample of 30-100)
const WALK_MIN = 2.5; // sim minutes to walk dorm <-> kiosk
const LOOK_MIN = 1.0; // a "balk" customer looks at the queue for 1 minute
const MIN_PRINT_MIN = 0.5; // shortest visible time at the machine
// Visual time dilation: at high replay speed a 2.5-minute walk would last a
// fraction of a second and nobody would be visible. So walking and standing
// at the machine last at least ~1.2 s / ~0.5 s of REAL time. Arrival times,
// FIFO waits, balks and incidents stay exactly as simulated.
const WALK_REAL_S = 1.2;
const PRINT_REAL_S = 0.5;
const SHOP_FRONT = new THREE.Vector3(4.6, 0, -1.4);
const KIND = { OK: 0, BALK: 1, JAM: 2, NETWORK: 3, SUPPLY: 4, RIVAL: 5 };
const WEEKDAY = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

const smooth = (x) => x * x * (3 - 2 * x);
const clamp01 = (x) => Math.max(0, Math.min(1, x));

// Queue slot i: slot 0 = at the machine, then a line going toward the camera
function queueSlot(i, out) {
  const col = Math.floor(i / 14);
  const row = i % 14;
  return out.set(KIOSK_FRONT.x - 0.12 * row - col * 0.8, 0, KIOSK_FRONT.z + 0.68 * row + col * 0.3);
}

// Small deterministic hash -> [0, 1)
function hash01(n) {
  let x = (n + 0x9e3779b9) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

export function createCrowdScene(container, hudEl) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio)); // many figures: no supersampling
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 120);
  camera.position.set(4.2, 5.6, 10.5);
  camera.lookAt(-0.4, 0.7, -0.6);

  const world = buildWorld(scene);
  world.dormLabel.visible = false; // its text says 23:00; Mode B has a moving clock
  world.clock.visible = false;
  const kiosk = buildKiosk(scene, renderer.capabilities.getMaxAnisotropy());
  world.lampLight.shadow.mapSize.set(1024, 1024); // cheaper shadows in the busy scene
  world.moon.shadow.mapSize.set(1024, 1024);

  // Sun (re-uses the moon light: we change its color/intensity/direction)
  const NIGHT_SKY = new THREE.Color(0x0b1a33);
  const DAY_SKY = new THREE.Color(0x9cc9f0);
  const DUSK_SKY = new THREE.Color(0xf0a070);

  // ---------------- instanced body parts ----------------
  const base = (opts = {}) => new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75, ...opts });
  function inst(geo, count, material = base()) {
    const m = new THREE.InstancedMesh(geo, material, count);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.castShadow = true;
    m.receiveShadow = true;
    m.frustumCulled = false;
    for (let i = 0; i < count; i++) m.setColorAt(i, new THREE.Color(0xffffff));
    scene.add(m);
    return m;
  }
  const parts = {
    legs: inst(new THREE.CylinderGeometry(0.08, 0.065, 0.78, 10), MAX * 2),
    shoes: inst(new THREE.BoxGeometry(0.11, 0.07, 0.22), MAX * 2),
    lower: inst(new THREE.CylinderGeometry(0.21, 0.22, 0.36, 16), MAX), // shirt body
    upper: inst(new THREE.CylinderGeometry(0.2, 0.21, 0.27, 16), MAX), // HCMUS white band / UEH teal
    collar: inst(new THREE.CylinderGeometry(0.085, 0.11, 0.07, 12), MAX),
    head: inst(new THREE.SphereGeometry(0.15, 16, 12), MAX),
    hair: inst(new THREE.SphereGeometry(0.158, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), MAX),
    armL: inst(new THREE.CylinderGeometry(0.06, 0.048, 0.6, 8), MAX),
    armR: inst(new THREE.CylinderGeometry(0.06, 0.048, 0.6, 8), MAX),
    pack: inst(new THREE.BoxGeometry(0.3, 0.36, 0.14), MAX),
    marker: inst(new THREE.SphereGeometry(0.09, 12, 8), MAX, base({ emissive: 0xffffff, emissiveIntensity: 0.6 })),
  };

  // fixed colors per instance slot are set when a slot gets a person
  const C = (hex) => new THREE.Color(hex);
  const SKIN = [C(0xf0c49c), C(0xe2b08a), C(0xf5d0b0), C(0xd9a27a)];
  const HAIR = [C(0x1b1513), C(0x2a1d16), C(0x3b2a20)];
  const COL = {
    HCMUS: { lower: C(UNIFORMS.HCMUS.body), upper: C(UNIFORMS.HCMUS.band), collar: C(UNIFORMS.HCMUS.collar), armL: C(UNIFORMS.HCMUS.sleeveL), armR: C(UNIFORMS.HCMUS.sleeveR) },
    UEH: { lower: C(UNIFORMS.UEH.body), upper: C(UNIFORMS.UEH.body), collar: C(UNIFORMS.UEH.collar), armL: C(UNIFORMS.UEH.sleeveL), armR: C(UNIFORMS.UEH.sleeveR) },
  };
  const PANTS = C(0x23262d);
  const SHOE = C(0xf2f2f2);
  const PACK = [C(0x30343c), C(0x6b2f2f), C(0x2f4a6b)];
  const RED = C(0xff3b3b);
  const ORANGE = C(0xffa21a);

  // ---------------- state ----------------
  let ev = null; // event log (typed arrays)
  let daily = null;
  let cfg = null;
  let T = 0; // sim time in minutes since start
  let speed = 30; // sim minutes per real second
  let playing = true;
  let uehShare = 0.4;
  let lastStatus = '';
  let onDayChange = null;
  let lastDay = -1;
  let shopOpenNow = false;
  const NIGHT_GROUND = new THREE.Color(0x2a3646);
  const HEMI_NIGHT = new THREE.Color(0x7d9ad0);
  const HEMI_DAY = new THREE.Color(0xfffaf0);
  const DAY_GROUND = new THREE.Color(0x7d8a78);
  let walkMin = WALK_MIN; // dilated walk time (sim minutes), depends on speed
  let printMinVis = MIN_PRINT_MIN;
  const setDilation = () => { walkMin = Math.max(WALK_MIN, speed * WALK_REAL_S); printMinVis = Math.max(MIN_PRINT_MIN, speed * PRINT_REAL_S); };

  // scratch objects (no allocation per frame)
  const m4 = new THREE.Matrix4();
  const root = new THREE.Matrix4();
  const tmp = new THREE.Matrix4();
  const v = new THREE.Vector3();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const one = new THREE.Vector3(1, 1, 1);
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);

  function local(x, y, z, rx = 0, rz = 0, ox = 0, oy = 0, sx = 1, sy = 1, sz = 1) {
    // translate(x,y,z) * rotX(rx) * rotZ(rz) * translate(ox,oy,0) * scale
    e.set(rx, 0, rz, 'XYZ');
    q.setFromEuler(e);
    tmp.compose(v.set(x, y, z), q, one);
    m4.makeTranslation(ox, oy, 0);
    tmp.multiply(m4);
    if (sx !== 1 || sy !== 1 || sz !== 1) tmp.multiply(m4.makeScale(sx, sy, sz));
    return tmp;
  }
  function put(mesh, idx, localM) {
    m4.multiplyMatrices(root, localM);
    mesh.setMatrixAt(idx, m4);
  }

  // Draw one figure into slot s
  function drawFigure(s, pos, heading, swing, pose, who, marker) {
    root.compose(pos, q.setFromEuler(e.set(0, heading, 0)), one);
    const uni = hash01(who) < uehShare ? COL.UEH : COL.HCMUS;
    const h = hash01(who * 7 + 3);
    // colors (cheap to set every frame)
    parts.lower.setColorAt(s, uni.lower);
    parts.upper.setColorAt(s, uni.upper);
    parts.collar.setColorAt(s, uni.collar);
    parts.armL.setColorAt(s, uni.armL);
    parts.armR.setColorAt(s, uni.armR);
    parts.head.setColorAt(s, SKIN[Math.floor(h * SKIN.length)]);
    parts.hair.setColorAt(s, HAIR[Math.floor(h * 31) % HAIR.length]);
    parts.pack.setColorAt(s, PACK[Math.floor(h * 17) % PACK.length]);
    for (const k of [0, 1]) { parts.legs.setColorAt(s * 2 + k, PANTS); parts.shoes.setColorAt(s * 2 + k, SHOE); }

    put(parts.lower, s, local(0, 0.99, 0, 0, 0, 0, 0, 1, 1, 0.8));
    put(parts.upper, s, local(0, 1.3, 0, 0, 0, 0, 0, 1, 1, 0.8));
    put(parts.collar, s, local(0, 1.47, 0));
    put(parts.head, s, local(0, 1.62, 0, pose === 'phone' ? 0.4 : 0));
    put(parts.hair, s, local(0, 1.64, -0.012, pose === 'phone' ? 0.4 : 0));
    put(parts.pack, s, local(0, 1.12, -0.22));
    put(parts.legs, s * 2, local(0.09, 0.84, 0, swing, 0, 0, -0.39));
    put(parts.legs, s * 2 + 1, local(-0.09, 0.84, 0, -swing, 0, 0, -0.39));
    put(parts.shoes, s * 2, local(0.09, 0.84, 0, swing, 0, 0, -0.8));
    put(parts.shoes, s * 2 + 1, local(-0.09, 0.84, 0, -swing, 0, 0, -0.8));
    put(parts.armL, s, local(0.27, 1.4, 0, -swing * 0.6, 0.1, 0, -0.3));
    put(parts.armR, s, local(-0.27, 1.4, 0, pose === 'phone' ? -1.0 : swing * 0.6, pose === 'phone' ? 0.4 : -0.1, 0, -0.3));
    if (marker) {
      parts.marker.setColorAt(s, marker);
      put(parts.marker, s, local(0, 2.0, 0));
    } else {
      parts.marker.setMatrixAt(s, zero);
    }
  }
  function hideFigure(s) {
    for (const p of Object.values(parts)) {
      if (p === parts.legs || p === parts.shoes) { p.setMatrixAt(s * 2, zero); p.setMatrixAt(s * 2 + 1, zero); } else p.setMatrixAt(s, zero);
    }
  }

  // ---------------- where is event i at time T? ----------------
  // returns false if the person is not on screen at time T
  const out = { pos: new THREE.Vector3(), heading: 0, walking: false, pose: 'stand', marker: null, atMachine: false, waiting: false };
  function locate(i, waitingRank) {
    const t = ev.t[i];
    const kind = ev.kind[i];
    const who = ev.who[i];
    const jitter = (hash01(who * 13 + i) - 0.5) * 1.6; // spread walking paths
    out.marker = null; out.atMachine = false; out.waiting = false; out.pose = 'stand';
    a.copy(DORM_DOOR); a.x += jitter * 0.6; a.z += jitter * 0.3;

    if (kind === KIND.RIVAL) {
      if (!shopOpenNow) return false; // never show people at a closed shop
      const k = (T - (t - walkMin)) / (walkMin * 2);
      if (k < 0 || k > 1) return false;
      out.pos.lerpVectors(a, b.copy(SHOP_FRONT).setX(SHOP_FRONT.x + jitter * 0.5), smooth(k));
      out.heading = Math.atan2(SHOP_FRONT.x - a.x, SHOP_FRONT.z - a.z);
      out.walking = true;
      return true;
    }

    const wait = ev.wait[i];
    const start = t + (kind === KIND.BALK ? 0 : wait);
    const end = kind === KIND.BALK ? t + Math.max(LOOK_MIN, printMinVis) : start + Math.max(ev.dur[i], printMinVis);
    if (T < t - walkMin || T > end + walkMin) return false;

    if (T < t) {
      // walking in, toward the end of the current queue
      const k = smooth(clamp01((T - (t - walkMin)) / walkMin));
      queueSlot(waitingRank.count + 1, b);
      out.pos.lerpVectors(a, b, k);
      out.heading = Math.atan2(b.x - a.x, b.z - a.z);
      out.walking = true;
    } else if (kind === KIND.BALK && T < end) {
      queueSlot(waitingRank.count + 1, out.pos);
      out.pos.x += 0.7;
      out.heading = Math.PI; out.walking = false; out.pose = 'phone';
      out.marker = RED; // left because the queue was too long
    } else if (T < start) {
      // waiting in the FIFO queue: rank decides the slot
      out.waiting = true;
      queueSlot(1 + waitingRank.next(), out.pos);
      out.heading = Math.PI; out.walking = false; out.pose = 'phone';
    } else if (T < end) {
      out.atMachine = true;
      // more than one person "at the machine" only happens because of the
      // visual dilation: put them side by side (printing / picking up paper)
      const k2 = waitingRank.atMachine++;
      out.pos.copy(KIOSK_FRONT);
      out.pos.x -= 0.55 * k2;
      out.pos.z += 0.25 * k2;
      out.heading = Math.PI; out.walking = false;
      if (kind === KIND.JAM || kind === KIND.SUPPLY) out.marker = RED;
      if (kind === KIND.NETWORK) out.marker = ORANGE;
    } else {
      // walking home
      const k = smooth(clamp01((T - end) / walkMin));
      out.pos.lerpVectors(KIOSK_FRONT, a, k);
      out.heading = Math.atan2(a.x - KIOSK_FRONT.x, a.z - KIOSK_FRONT.z);
      out.walking = true;
      if (kind !== KIND.OK) out.marker = kind === KIND.NETWORK ? ORANGE : RED;
    }
    return true;
  }

  // binary search: first event with t >= x
  function lowerBound(arr, x) {
    let lo = 0; let hi = arr.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (arr[mid] < x) lo = mid + 1; else hi = mid; }
    return lo;
  }
  function isDown(time) {
    const d = ev.down;
    if (!d || d.length === 0) return false;
    // starts are at even indexes; find last start <= time (linear back-scan is short)
    let lo = 0; let hi = d.length / 2;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (d[mid * 2] <= time) lo = mid + 1; else hi = mid; }
    for (let k = lo - 1; k >= Math.max(0, lo - 4); k--) if (d[k * 2] <= time && time < d[k * 2 + 1]) return true;
    return false;
  }

  // ---------------- lighting by hour ----------------
  const skyTmp = new THREE.Color();
  function applyDaylight(hour) {
    // 0 = night, 1 = full day; dawn 5:30-7:00, dusk 17:30-19:00
    const dl = hour < 5.5 || hour > 19 ? 0 : hour < 7 ? (hour - 5.5) / 1.5 : hour > 17.5 ? 1 - (hour - 17.5) / 1.5 : 1;
    const dusk = Math.max(0, 1 - Math.abs(dl - 0.5) * 2) * (hour > 12 ? 1 : 0.6);
    skyTmp.copy(NIGHT_SKY).lerp(DAY_SKY, dl).lerp(DUSK_SKY, dusk * 0.35);
    scene.background = skyTmp;
    scene.fog.color.copy(skyTmp);
    world.hemi.intensity = 1.1 + dl * 1.4;
    world.hemi.color.copy(HEMI_NIGHT).lerp(HEMI_DAY, dl); // neutral daylight, no blue tint on shirts
    world.moon.intensity = 0.8 + dl * 1.6;
    world.moon.color.setHex(dl > 0.5 ? 0xfff2dd : 0xb8ccff);
    world.moon.position.set(-6 + dl * 12, 10, 6);
    world.lampLight.intensity = dl < 0.6 ? 40 : 0;
    world.bulbMat.emissiveIntensity = dl < 0.6 ? 1.5 : 0.1;
    world.litWindows.emissiveIntensity = 0.15 + (1 - dl) * 0.8;
    world.starMat.opacity = 1 - dl;
    world.ground.material.color.copy(NIGHT_GROUND).lerp(DAY_GROUND, dl);
    renderer.toneMappingExposure = 1.1 - dl * 0.25;
    return dl;
  }

  function setShop(open) {
    const sh = world.shop;
    sh.shutter.visible = !open;
    sh.shopInside.visible = open;
    sh.closedLabel.visible = !open;
    sh.openLabel.visible = open;
  }

  function drawKioskStatus(status) {
    if (status === lastStatus) return;
    lastStatus = status;
    const color = status === 'down' ? 0xff3b3b : status === 'printing' ? 0xffc21a : 0x2bd94a;
    kiosk.lightMat.color.setHex(color);
    kiosk.lightMat.emissive.setHex(color);
    kiosk.glow.color.setHex(color);
    const { canvas, ctx: c, tex } = kiosk.screen;
    c.fillStyle = status === 'down' ? '#3a0d0d' : '#0f2747';
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.fillStyle = status === 'down' ? '#ff9b9b' : '#9fd0ff';
    c.textAlign = 'center';
    c.font = 'bold 58px system-ui, sans-serif';
    c.fillText(status === 'down' ? 'TẠM DỪNG' : status === 'printing' ? 'ĐANG IN' : 'QUÉT QR ĐỂ IN', 256, 112);
    c.font = '40px system-ui, sans-serif';
    c.fillText(status === 'down' ? 'kẹt giấy / hết giấy' : '24/7', 256, 192);
    tex.needsUpdate = true;
  }

  // ---------------- HUD ----------------
  function dayInfo(d) {
    const [y, m, dd] = cfg.startDate.split('-').map(Number);
    const date = new Date(Date.UTC(y, m - 1, dd + d));
    return { date, month: date.getUTCMonth() + 1 };
  }
  function renderHud(day, minuteOfDay, onScreen, drawn, queueLen, dl) {
    if (!hudEl) return;
    const { date, month } = dayInfo(day);
    const hh = String(Math.floor(minuteOfDay / 60)).padStart(2, '0');
    const mm = String(Math.floor(minuteOfDay % 60)).padStart(2, '0');
    const dd = daily[day];
    const badges = [];
    if (dd.isExam) badges.push(`<span class="season exam">📚 Mùa thi · ${dd.examLabel}</span>`);
    if (month === 1) badges.push('<span class="season tet">🧧 Tết</span>');
    if (month >= 6 && month <= 8) badges.push('<span class="season summer">☀️ Nghỉ hè</span>');
    if (!badges.length) badges.push('<span class="season normal">Học kỳ bình thường</span>');
    const hour = minuteOfDay / 60;
    const shopOpen = cfg.toggles.rival && hour >= cfg.rivalOpensAtHour && hour < cfg.rivalClosesAtHour;
    hudEl.innerHTML = `
      <div class="hud-time"><span class="hud-icon">${dl > 0.5 ? '☀️' : '🌙'}</span>
        <div><b>${hh}:${mm}</b><small>${WEEKDAY[date.getUTCDay()]}, ${date.getUTCDate()}/${month}/${date.getUTCFullYear()} · ngày ${day + 1}</small></div></div>
      <div class="hud-badges">${badges.join('')}</div>
      <div class="hud-stats">
        <span>Hôm nay: <b>${dd.jobs}</b> lượt in, <b>${dd.pages}</b> trang</span>
        <span>Đang xếp hàng: <b>${queueLen}</b></span>
        <span>Tiệm photo: <b>${shopOpen ? 'mở' : 'đóng'}</b></span>
        <span class="hud-sample">Hiển thị ${drawn}/${onScreen} người (mẫu tối đa ${MAX})</span>
      </div>`;
  }

  // ---------------- per frame ----------------
  const waitingRank = { count: 0, i: 0, atMachine: 0, next() { return this.i++; } };
  function update(dtMs) {
    if (!ev) { renderer.render(scene, camera); return; }
    const total = daily.length * 1440;
    if (playing) T = Math.min(total - 1, T + (dtMs / 1000) * speed);
    if (playing && T >= total - 1) playing = false;

    const day = Math.floor(T / 1440);
    const minuteOfDay = T - day * 1440;
    const hour = minuteOfDay / 60;
    const dl = applyDaylight(hour);
    shopOpenNow = cfg.toggles.rival && hour >= cfg.rivalOpensAtHour && hour < cfg.rivalClosesAtHour;
    setShop(shopOpenNow);

    // events that may be on screen now
    const from = lowerBound(ev.t, T - (2 * walkMin + printMinVis + 90));
    const to = lowerBound(ev.t, T + walkMin + 0.001);

    // pass 1: how many are waiting in the queue right now (for slots)
    let waitingNow = 0;
    let printing = false;
    for (let i = from; i < to; i++) {
      const k = ev.kind[i];
      if (k === KIND.RIVAL || k === KIND.BALK) continue;
      const t = ev.t[i];
      const start = t + ev.wait[i];
      if (T >= t && T < start) waitingNow++;
      if (T >= start && T < start + Math.max(ev.dur[i], printMinVis)) printing = true;
    }
    waitingRank.count = waitingNow;
    waitingRank.i = 0;
    waitingRank.atMachine = 0;

    // pass 2: draw (events are in arrival order = FIFO order, so the
    // waiting rank is simply the order we meet them)
    let slot = 0;
    let onScreen = 0;
    for (let i = from; i < to; i++) {
      if (!locate(i, waitingRank)) continue;
      onScreen++;
      if (slot >= MAX) continue; // sample cap
      const swing = out.walking ? Math.sin(T * 9 + i) * 0.55 : 0;
      drawFigure(slot, out.pos, out.heading, swing, out.pose, ev.who[i], out.marker);
      slot++;
    }
    for (let s = slot; s < MAX; s++) hideFigure(s);
    for (const p of Object.values(parts)) {
      p.instanceMatrix.needsUpdate = true;
      if (p.instanceColor) p.instanceColor.needsUpdate = true;
    }

    // kiosk light: red if down, blinking yellow if printing, else green
    const down = isDown(T);
    drawKioskStatus(down ? 'down' : printing ? 'printing' : 'idle');
    const blinkOn = !printing || down || Math.floor(performance.now() / 300) % 2 === 0;
    kiosk.lightMat.emissiveIntensity = blinkOn ? 2.2 : 0.2;
    kiosk.glow.intensity = blinkOn ? 2.5 : 0.1;

    renderHud(day, minuteOfDay, onScreen, slot, waitingNow, dl);
    if (day !== lastDay) { lastDay = day; if (onDayChange) onDayChange(day); }
    renderer.render(scene, camera);
  }

  function resize() {
    const w = container.clientWidth || 1;
    const h = container.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  return {
    // new detailed run from the worker
    setData(events, dailyRows, config) {
      ev = events; daily = dailyRows; cfg = config;
      uehShare = config.crowdUehShare;
      if (T === 0 || T >= daily.length * 1440) {
        // start on the busiest day of the first exam period, 20:30
        const firstExam = Math.max(0, daily.findIndex((d) => d.isExam));
        let best = firstExam;
        for (let d = firstExam; d < daily.length && daily[d].isExam; d++) if (daily[d].jobs > daily[best].jobs) best = d;
        T = best * 1440 + 20.5 * 60;
      }
      T = Math.min(T, daily.length * 1440 - 1);
      lastDay = -1;
    },
    setSpeed(minPerSec) { speed = minPerSec; setDilation(); },
    setPlaying(p) { playing = p; },
    get playing() { return playing; },
    seekDay(d, hour = 20.5) { T = d * 1440 + hour * 60; lastDay = -1; },
    // jump to the first day of a period: 'exam' | 'tet' | 'summer' | 'normal'
    seekPeriod(kind) {
      if (!daily) return;
      const idx = daily.findIndex((d) => (kind === 'exam' ? d.isExam : kind === 'tet' ? d.month === 1
        : kind === 'summer' ? d.month >= 6 && d.month <= 8 : !d.isExam && d.month >= 9));
      if (idx >= 0) this.seekDay(idx);
    },
    onDayChange(fn) { onDayChange = fn; },
    update,
    dispose() { ro.disconnect(); renderer.dispose(); renderer.domElement.remove(); },
  };
}
