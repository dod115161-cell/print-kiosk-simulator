// Mode A 3D scene (Three.js, low-poly). Only Box / Sphere / Cylinder
// geometries are used for the character and the machine.
//
// The scene NEVER decides anything. Every frame it reads the state machine
// (flow.state, flow.ctx) and turns it into positions, colors and camera.
// Its own clock (sceneTime) only advances when the flow is not paused, so a
// pause freezes the picture on the exact step.

import * as THREE from 'three';
import { S } from '../flow/stateMachine.js';
import { createRng } from '../sim/rng.js';
import { buildStudent } from './student.js';

export const KIOSK_FRONT = new THREE.Vector3(-0.55, 0, 1.05); // where the customer stands
export const DORM_DOOR = new THREE.Vector3(-4.3, 0, -2.6);
const LIGHT_COLORS = { green: 0x2bd94a, 'yellow-blink': 0xffc21a, red: 0xff3b3b };

// Camera presets per state: [position, look-at target]
const CAMERA = {
  INTRO: [[1.4, 5.0, 13.5], [0.4, 1.4, -2.5]],
  DEFAULT: [[2.3, 2.0, 4.4], [0, 1.1, 0.4]],
  SCAN_QR: [[1.4, 1.6, 2.9], [-0.25, 1.0, 0.3]],
  PRINTING: [[1.25, 1.05, 1.6], [0.1, 0.6, 0.45]], // zoom on the paper tray
  ERROR: [[1.9, 1.7, 3.3], [0, 1.0, 0.3]],
  DONE: [[2.6, 2.6, 6.5], [-1.2, 1.0, -0.6]],
};

// ---------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------
const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...extra });
function box(w, h, d, material) { return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material); }
function cyl(rTop, rBot, h, material, seg = 12) { return new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, seg), material); }
function sphere(r, material, seg = 16) { return new THREE.Mesh(new THREE.SphereGeometry(r, seg, seg), material); }
const smooth = (x) => x * x * (3 - 2 * x); // ease in-out, x in [0,1]
const clamp01 = (x) => Math.max(0, Math.min(1, x));

// Canvas texture with text, used for the kiosk screen and signs
function textCanvas(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return { canvas, ctx: canvas.getContext('2d'), tex };
}

function makeLabel(text, { bg = 'rgba(10,25,50,0.8)', fg = '#fff', w = 512, h = 96, scale = 1.6 } = {}) {
  const t = textCanvas(w * 2, h * 2); // 2x resolution for sharp text
  t.ctx.scale(2, 2);
  t.ctx.fillStyle = bg; t.ctx.fillRect(0, 0, w, h);
  t.ctx.fillStyle = fg;
  let size = Math.round(h * 0.5);
  t.ctx.font = `bold ${size}px system-ui, sans-serif`;
  while (t.ctx.measureText(text).width > w * 0.92 && size > 8) { // shrink to fit
    size -= 2;
    t.ctx.font = `bold ${size}px system-ui, sans-serif`;
  }
  t.ctx.textAlign = 'center'; t.ctx.textBaseline = 'middle';
  t.ctx.fillText(text, w / 2, h / 2);
  t.tex.needsUpdate = true;
  t.tex.anisotropy = 8;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: t.tex, transparent: true }));
  sprite.scale.set(scale, (scale * h) / w, 1);
  return sprite;
}

// ---------------------------------------------------------------------
// Builders
// ---------------------------------------------------------------------
export function buildWorld(scene) {
  const rng = createRng(2311);
  // ground + path
  const ground = box(40, 0.1, 30, mat(0x2a3646));
  ground.position.y = -0.05;
  ground.receiveShadow = true;
  scene.add(ground);
  const path = box(2.2, 0.02, 9, mat(0x3a4656));
  path.position.set(-2.4, 0.01, -0.8);
  path.rotation.y = -0.75;
  scene.add(path);

  // Dorm building with lit windows
  const dorm = new THREE.Group();
  const body = box(8, 6, 4, mat(0x51627a));
  body.position.y = 3;
  dorm.add(body);
  const lit = mat(0xffe7a3, { emissive: 0xffd36b, emissiveIntensity: 0.9 });
  const dark = mat(0x26303e);
  for (let fl = 0; fl < 4; fl++) {
    for (let c = 0; c < 6; c++) {
      const w = box(0.7, 0.6, 0.05, rng.next() < 0.55 ? lit : dark);
      w.position.set(-3.2 + c * 1.28, 1.0 + fl * 1.35, 2.03);
      dorm.add(w);
    }
  }
  const door = box(1.2, 1.9, 0.06, mat(0x2c3644));
  door.position.set(1.2, 0.95, 2.03);
  dorm.add(door);
  dorm.position.set(-5.5, 0, -5.4);
  dorm.traverse((o) => { if (o.isMesh) o.receiveShadow = true; });
  scene.add(dorm);

  // Wall clock showing 23:00 (box with a canvas face on the front side)
  const face = textCanvas(128, 128);
  const c = face.ctx;
  c.fillStyle = '#f6f3ea'; c.beginPath(); c.arc(64, 64, 60, 0, Math.PI * 2); c.fill();
  c.strokeStyle = '#222'; c.lineWidth = 6; c.stroke();
  c.lineCap = 'round';
  c.lineWidth = 8; c.beginPath(); c.moveTo(64, 64); c.lineTo(64 - 18, 64 - 26); c.stroke(); // hour hand ~23h
  c.lineWidth = 5; c.beginPath(); c.moveTo(64, 64); c.lineTo(64, 14); c.stroke(); // minute hand 00
  face.tex.needsUpdate = true;
  const clockMats = Array(6).fill(mat(0x222222));
  clockMats[4] = new THREE.MeshBasicMaterial({ map: face.tex });
  const clock = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.08), clockMats);
  clock.position.set(-5.5, 5.0, -3.33);
  scene.add(clock);
  const dormLabel = makeLabel('KÝ TÚC XÁ · 23:00', { w: 768, h: 140, scale: 2.8 });
  dormLabel.position.set(-5.5, 6.6, -3.3);
  scene.add(dormLabel);

  // Photo shop at the gate: shutter down, lights off
  const shop = new THREE.Group();
  const shopBody = box(3.2, 2.8, 2.6, mat(0x4a4f58));
  shopBody.position.y = 1.4;
  shop.add(shopBody);
  const shutter = new THREE.Group(); // rolled down = closed
  for (let i = 0; i < 10; i++) {
    const slat = box(2.6, 0.16, 0.05, mat(i % 2 ? 0x6b7380 : 0x5d6470));
    slat.position.set(0, 0.15 + i * 0.2, 1.33);
    shutter.add(slat);
  }
  shop.add(shutter);
  // shop interior light, visible only when the shutter is up (Mode B daytime)
  const shopInside = box(2.6, 2.0, 0.04, mat(0xfff3c4, { emissive: 0xffe39a, emissiveIntensity: 0.9 }));
  shopInside.position.set(0, 1.05, 1.31);
  shopInside.visible = false;
  shop.add(shopInside);
  const sign = box(3.0, 0.5, 0.1, mat(0x2a2f36));
  sign.position.set(0, 2.45, 1.35);
  shop.add(sign);
  const shopLabel = makeLabel('TIỆM PHOTO · ĐÃ ĐÓNG CỬA', { bg: 'rgba(40,40,40,0.85)', fg: '#c9ced6', w: 1024, h: 150, scale: 3.4 });
  shopLabel.position.set(0, 3.3, 1.4);
  shop.add(shopLabel);
  const shopOpenLabel = makeLabel('TIỆM PHOTO · ĐANG MỞ', { bg: 'rgba(30,90,40,0.9)', fg: '#ffffff', w: 1024, h: 150, scale: 3.4 });
  shopOpenLabel.position.set(0, 3.3, 1.4);
  shopOpenLabel.visible = false;
  shop.add(shopOpenLabel);
  shop.position.set(5.0, 0, -3.2);
  shop.rotation.y = -0.35;
  scene.add(shop);

  // Gate pillars + bar
  for (const x of [2.3, 7.7]) {
    const p = cyl(0.18, 0.18, 2.6, mat(0x8b93a1));
    p.position.set(x, 1.3, -0.9);
    scene.add(p);
  }
  const bar = box(5.8, 0.25, 0.25, mat(0x8b93a1));
  bar.position.set(5.0, 2.5, -0.9);
  bar.scale.x = 5.4 / 5.8;
  scene.add(bar);

  // Street lamp near the kiosk
  const pole = cyl(0.05, 0.07, 3.2, mat(0x2f3845));
  pole.position.set(-1.9, 1.6, 0.9);
  scene.add(pole);
  const bulb = sphere(0.18, mat(0xfff1c9, { emissive: 0xffd98a, emissiveIntensity: 1.5 }));
  bulb.position.set(-1.9, 3.25, 0.9);
  scene.add(bulb);
  // street lamp = spot light pointing down, casting soft shadows
  const lampLight = new THREE.SpotLight(0xffd59a, 40, 14, 0.95, 0.5, 1.4);
  lampLight.position.copy(bulb.position);
  lampLight.target.position.set(-0.6, 0, 0.6);
  lampLight.castShadow = true;
  lampLight.shadow.mapSize.set(2048, 2048);
  lampLight.shadow.bias = -0.0005;
  lampLight.shadow.radius = 4;
  scene.add(lampLight, lampLight.target);

  // Night lights
  const hemi = new THREE.HemisphereLight(0x7d9ad0, 0x1a2230, 1.25);
  scene.add(hemi);
  const moon = new THREE.DirectionalLight(0xb8ccff, 0.9);
  moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048);
  moon.shadow.camera.left = -12; moon.shadow.camera.right = 12;
  moon.shadow.camera.top = 12; moon.shadow.camera.bottom = -12;
  moon.shadow.bias = -0.0005;
  // soft fill from the viewer side so faces and shirts are readable
  const fill = new THREE.DirectionalLight(0xdfe8ff, 0.55);
  fill.position.set(4, 4, 10);
  scene.add(fill);
  moon.position.set(-6, 10, 6);
  scene.add(moon);
  scene.background = new THREE.Color(0x0b1a33);
  scene.fog = new THREE.Fog(0x0b1a33, 20, 40);

  // stars
  const starMat = new THREE.MeshBasicMaterial({ color: 0xdfe8ff, transparent: true });
  for (let i = 0; i < 60; i++) {
    const s = sphere(0.03 + rng.next() * 0.03, starMat, 6);
    s.position.set(rng.uniform(-18, 18), rng.uniform(7, 13), rng.uniform(-16, -8));
    scene.add(s);
  }
  // handles so Mode B can turn night into day
  return { hemi, moon, fill, lampLight, bulbMat: bulb.material, litWindows: lit, starMat,
    shop: { shutter, shopInside, closedLabel: shopLabel, openLabel: shopOpenLabel }, dormLabel, clock, ground };
}

export function buildKiosk(scene, maxAniso) {
  const g = new THREE.Group();
  const body = box(1.0, 1.6, 0.7, mat(0xe8edf4, { roughness: 0.35, metalness: 0.15 }));
  body.position.y = 0.8;
  g.add(body);
  const stripe = box(1.01, 0.12, 0.71, mat(0x2370cd));
  stripe.position.y = 1.5;
  g.add(stripe);

  // Glass top for photocopy (light blue, slightly transparent)
  const glass = box(0.9, 0.05, 0.6, mat(0x9cc7e8, { transparent: true, opacity: 0.75, roughness: 0.1 }));
  glass.position.y = 1.625;
  g.add(glass);
  const lid = box(0.92, 0.04, 0.62, mat(0x9aa6b6));
  lid.position.set(0, 1.67, -0.02);
  g.add(lid);

  // Small screen with canvas text
  const screen = textCanvas(512, 256);
  screen.tex.anisotropy = maxAniso;
  const screenMesh = box(0.62, 0.32, 0.02, new THREE.MeshBasicMaterial({ map: screen.tex }));
  screenMesh.position.set(0, 1.22, 0.36);
  g.add(screenMesh);

  // QR sticker on the body
  const qr = textCanvas(128, 128);
  qr.tex.magFilter = THREE.NearestFilter; // crisp QR squares
  const q = qr.ctx;
  q.fillStyle = '#fff'; q.fillRect(0, 0, 128, 128);
  q.fillStyle = '#111';
  const r = createRng(42);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (r.next() < 0.5) q.fillRect(8 + x * 7, 8 + y * 7, 7, 7);
  for (const [x, y] of [[8, 8], [78, 8], [8, 78]]) { q.fillRect(x, y, 42, 42); q.fillStyle = '#fff'; q.fillRect(x + 6, y + 6, 30, 30); q.fillStyle = '#111'; q.fillRect(x + 12, y + 12, 18, 18); }
  qr.tex.needsUpdate = true;
  const qrMesh = box(0.24, 0.24, 0.01, new THREE.MeshBasicMaterial({ map: qr.tex }));
  qrMesh.position.set(-0.26, 0.88, 0.355);
  g.add(qrMesh);

  // Status light (sphere + its own point light)
  const lightMat = mat(0x2bd94a, { emissive: 0x2bd94a, emissiveIntensity: 2 });
  const statusLight = sphere(0.06, lightMat);
  statusLight.position.set(0.32, 1.47, 0.36);
  g.add(statusLight);
  const glow = new THREE.PointLight(0x2bd94a, 2.5, 3, 2);
  glow.position.set(0.32, 1.5, 0.6);
  g.add(glow);

  // Output slot + paper tray
  const slot = box(0.6, 0.04, 0.05, mat(0x1d2633));
  slot.position.set(0.12, 0.72, 0.36);
  g.add(slot);
  const tray = box(0.62, 0.04, 0.42, mat(0xb7c1cf));
  tray.position.set(0.12, 0.52, 0.55);
  g.add(tray);

  // Paper sheets (pool of thin boxes, shown as needed)
  const paperMat = mat(0xffffff, { roughness: 0.9 });
  const sheets = [];
  for (let i = 0; i < 20; i++) {
    const s = box(0.42, 0.006, 0.3, paperMat);
    s.visible = false;
    g.add(s);
    sheets.push(s);
  }
  const movingSheet = box(0.42, 0.006, 0.3, paperMat);
  movingSheet.visible = false;
  g.add(movingSheet);

  const label = makeLabel('PRINT KIOSK 24/7', { bg: 'rgba(35,112,205,0.95)', scale: 0.95 });
  label.position.set(0, 1.95, 0);
  g.add(label);

  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  scene.add(g);
  return { group: g, screen, statusLight, lightMat, glow, sheets, movingSheet };
}

// ---------------------------------------------------------------------
// Public: mount scene into a container, follow the flow
// ---------------------------------------------------------------------
export function createKioskScene(container, flow, config) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  // Render at >= 1.5x even on 1x screens (supersampling) = sharper edges & text
  renderer.setPixelRatio(Math.min(2, Math.max(1.5, window.devicePixelRatio)));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; // nicer contrast for bright lights
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
  buildWorld(scene);
  const kiosk = buildKiosk(scene, maxAniso);

  // Main character + a friend in the other school's shirt (background)
  let uniform = 'HCMUS';
  let person = null;
  let friend = null;
  function placeStudents() {
    if (person) scene.remove(person.group);
    if (friend) scene.remove(friend.group);
    person = buildStudent({ uniform, maxAniso });
    friend = buildStudent({ uniform: uniform === 'HCMUS' ? 'UEH' : 'HCMUS', maxAniso, hair: 0x2a1d16, pants: 0x3a3f4a });
    scene.add(person.group, friend.group);
    // friend stands under the street lamp, reading on the phone
    friend.group.position.set(-2.6, 0, 1.9);
    friend.group.rotation.y = 0.9;
    friend.armR.rotation.set(-1.1, 0, -0.35);
    friend.head.rotation.x = 0.4;
  }
  placeStudents();

  const camPos = new THREE.Vector3(...CAMERA.INTRO[0]);
  const camTarget = new THREE.Vector3(...CAMERA.INTRO[1]);
  camera.position.copy(camPos);

  let sceneTime = 0; // advances only when not paused
  let lastScreenText = '';
  let lastState = null;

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

  // ---- kiosk screen text ----
  function screenText(state, ctx) {
    switch (state) {
      case S.INTRO: case S.IDLE: return ['QUÉT QR ĐỂ IN', '24/7 · không cần nhân viên'];
      case S.SCAN_QR: return ['Đã kết nối', 'Mở web trên điện thoại'];
      case S.UPLOAD: return ctx.source === 'photo' ? ['PHOTO', 'Đặt giấy lên mặt kính'] : ['Đang nhận file', `${Math.round(ctx.uploadProgress * 100)}%`];
      case S.CHOOSE_OPTIONS: case S.REVIEW_PRICE: return ['Đang chọn tuỳ chọn', ''];
      case S.PAY: return ['CHỜ THANH TOÁN', `${ctx.total.toLocaleString('vi-VN')}đ`];
      case S.WAIT_CONFIRM: return ['Chờ ngân hàng', 'xác nhận…'];
      case S.PRINTING: return ['ĐANG IN', `${Math.min(ctx.printed + 1, ctx.totalSides)}/${ctx.totalSides} trang`];
      case S.DONE: return ['HOÀN TẤT', 'File đã được xoá'];
      case S.JAMMED: return ['LỖI: KẸT GIẤY', 'Đã báo kỹ thuật'];
      case S.REFUNDING: return ['ĐANG HOÀN TIỀN', ''];
      case S.DONE_REFUNDED: return ['TẠM NGƯNG', 'Đã hoàn tiền'];
      default: return ['', ''];
    }
  }
  function drawScreen(state, ctx) {
    const [a, b] = screenText(state, ctx);
    const key = a + b;
    if (key === lastScreenText) return;
    lastScreenText = key;
    const { canvas, ctx: c, tex } = kiosk.screen;
    const err = state === S.JAMMED || state === S.REFUNDING || state === S.DONE_REFUNDED;
    c.fillStyle = err ? '#3a0d0d' : '#0f2747';
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.fillStyle = err ? '#ff9b9b' : '#9fd0ff';
    c.textAlign = 'center';
    c.font = 'bold 58px system-ui, sans-serif';
    c.fillText(a, 256, 112);
    c.font = '40px system-ui, sans-serif';
    c.fillText(b, 256, 192);
    tex.needsUpdate = true;
  }

  // ---- character pose & position for each state ----
  function poseCharacter(state, ctx, t) {
    const p = person;
    // reset pose
    p.legL.rotation.x = p.legR.rotation.x = 0;
    p.armL.rotation.set(0, 0, 0.1); p.armR.rotation.set(0, 0, -0.1);
    p.head.rotation.set(0, 0, 0);
    p.phone.visible = true;
    p.papers.visible = false;
    let pos = KIOSK_FRONT.clone();
    let heading = Math.PI; // facing the kiosk (-z)
    let walking = false;

    if (state === S.INTRO) {
      // 0-1.3s: look at the watch | 1.3-2.2s: look at the closed shop | 2.2-4.5s: walk
      p.phone.visible = false;
      pos = DORM_DOOR.clone();
      heading = 0.4;
      if (t < 1.3) {
        p.armL.rotation.set(-1.5, 0, -0.6); // watch on the left wrist
        p.head.rotation.x = 0.45;
      } else if (t < 2.2) {
        p.head.rotation.y = -1.0;
        heading = 0.9;
      } else {
        const k = smooth(clamp01((t - 2.2) / 2.3));
        pos.lerpVectors(DORM_DOOR, KIOSK_FRONT, k);
        const d = new THREE.Vector3().subVectors(KIOSK_FRONT, DORM_DOOR);
        heading = k < 1 ? Math.atan2(d.x, d.z) : Math.PI;
        walking = k < 1;
      }
    } else if (state === S.IDLE) {
      // turn toward the viewer for a moment, so the school shirt is visible
      p.phone.visible = false;
      heading = t < 1.6 ? 0.7 : Math.PI;
      p.armL.rotation.z = -0.05;
    } else if (state === S.SCAN_QR) {
      p.armR.rotation.set(-1.35, 0, 0.2); // phone pointed at the QR sticker
      p.head.rotation.x = 0.15;
      heading = Math.PI - 0.25;
    } else if ([S.UPLOAD, S.CHOOSE_OPTIONS, S.REVIEW_PRICE, S.PAY, S.WAIT_CONFIRM, S.REFUNDING].includes(state)) {
      p.armR.rotation.set(-1.0, 0, 0.5); // phone in front of the chest
      p.head.rotation.x = 0.45; // looking at the phone
      if (state === S.UPLOAD && ctx.source === 'photo') {
        p.armL.rotation.set(-1.7, 0, 0); // placing a sheet on the glass
      }
    } else if (state === S.PRINTING) {
      p.head.rotation.x = 0.35;
      p.head.rotation.y = -0.3;
      heading = Math.PI - 0.5; // turned toward the tray on the right
    } else if (state === S.JAMMED) {
      p.armL.rotation.set(-0.6, 0, -0.5);
      p.armR.rotation.set(-0.9, 0, 0.3);
      p.head.rotation.x = -0.1;
    } else if (state === S.DONE || state === S.DONE_REFUNDED) {
      p.papers.visible = ctx.printed > 0;
      p.armL.rotation.set(-1.0, 0, -0.2); // holding the paper stack
      if (state === S.DONE && t > 1.0) {
        // walk back to the dorm
        const k = smooth(clamp01((t - 1.0) / 3.5));
        pos.lerpVectors(KIOSK_FRONT, DORM_DOOR, k);
        const d = new THREE.Vector3().subVectors(DORM_DOOR, KIOSK_FRONT);
        heading = Math.atan2(d.x, d.z);
        walking = k < 1;
      }
    }

    if (walking) {
      const swing = Math.sin(sceneTime * 9) * 0.55;
      p.legL.rotation.x = swing;
      p.legR.rotation.x = -swing;
      if (state !== S.DONE) p.armR.rotation.x = -swing * 0.6;
      if (state === S.INTRO) p.armL.rotation.x = swing * 0.6;
    }
    p.group.position.copy(pos);
    p.group.rotation.y = heading;
  }

  // ---- machine light + paper ----
  function updateMachine(state, ctx, def) {
    const color = LIGHT_COLORS[def.machine.light];
    const on = def.machine.light !== 'yellow-blink' || Math.floor(sceneTime * 3.3) % 2 === 0;
    kiosk.lightMat.color.setHex(color);
    kiosk.lightMat.emissive.setHex(color);
    kiosk.lightMat.emissiveIntensity = on ? 2.2 : 0.15;
    kiosk.glow.color.setHex(color);
    kiosk.glow.intensity = on ? 2.5 : 0.1;

    const showSheets = [S.PRINTING, S.DONE, S.JAMMED, S.REFUNDING, S.DONE_REFUNDED].includes(state);
    // after DONE the customer took the paper
    const taken = (state === S.DONE || state === S.DONE_REFUNDED);
    const inTray = showSheets && !taken ? Math.min(ctx.printed, kiosk.sheets.length) : 0;
    kiosk.sheets.forEach((s, i) => {
      s.visible = i < inTray;
      s.position.set(0.12, 0.545 + i * 0.008, 0.58);
      s.rotation.y = (i % 3 - 1) * 0.03;
    });
    // the sheet currently coming out of the slot
    const m = kiosk.movingSheet;
    if (state === S.PRINTING) {
      const k = clamp01(ctx.pageTimer / config.demoMsPerPage);
      m.visible = true;
      m.position.set(0.12, 0.72 - k * 0.17 + inTray * 0.008 * k, 0.25 + k * 0.33);
      m.rotation.x = 0.5 * (1 - k);
    } else if (state === S.JAMMED || state === S.REFUNDING || state === S.DONE_REFUNDED) {
      // crumpled sheet stuck in the slot
      m.visible = true;
      m.position.set(0.12, 0.71, 0.38);
      m.rotation.set(0.9, 0.2, 0.15);
    } else {
      m.visible = false;
    }
  }

  function cameraFor(state) {
    if (state === S.INTRO) return CAMERA.INTRO;
    if (state === S.SCAN_QR) return CAMERA.SCAN_QR;
    if (state === S.PRINTING) return CAMERA.PRINTING;
    if (state === S.JAMMED || state === S.REFUNDING || state === S.DONE_REFUNDED) return CAMERA.ERROR;
    if (state === S.DONE) return CAMERA.DONE;
    return CAMERA.DEFAULT;
  }

  // ---- per-frame update (called by modeA.js after flow.tick) ----
  function update(dt) {
    const state = flow.state;
    const ctx = flow.ctx;
    const def = flow.def;
    if (state !== lastState) {
      if (state === S.INTRO) { camPos.set(...CAMERA.INTRO[0]); camTarget.set(...CAMERA.INTRO[1]); }
      lastState = state;
    }
    if (!ctx.paused) sceneTime += dt / 1000; // frozen while paused

    const t = ctx.timeInState / 1000; // seconds in the current state (also frozen)
    poseCharacter(state, ctx, t);
    updateMachine(state, ctx, def);
    drawScreen(state, ctx);

    // smooth camera move toward the preset (no movement while paused)
    if (!ctx.paused) {
      const [p, tg] = cameraFor(state);
      const k = 1 - Math.exp(-(dt / 1000) * 2.2);
      camPos.lerp(new THREE.Vector3(...p), k);
      camTarget.lerp(new THREE.Vector3(...tg), k);
    }
    camera.position.copy(camPos);
    camera.lookAt(camTarget);
    renderer.render(scene, camera);
  }

  function dispose() {
    ro.disconnect();
    renderer.dispose();
    renderer.domElement.remove();
  }

  function setUniform(name) {
    if (name === uniform) return;
    uniform = name;
    placeStudents();
  }

  return { update, dispose, setUniform };
}
