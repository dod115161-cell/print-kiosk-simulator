// Low-poly student wearing a school polo shirt (HCMUS or UEH).
// Only Box / Sphere / Cylinder geometries. Shirt designs are drawn on
// canvas textures (text only, no external images or official logos).
// Reused by Mode A (scene.js) and later by the Mode B crowd (GĐ5).

import * as THREE from 'three';

// Shirt designs, taken from the reference photos the user sent.
export const UNIFORMS = {
  HCMUS: {
    label: 'HCMUS',
    body: '#1f2f6b', // navy
    band: '#f4f6fa', // white upper chest / shoulder band
    collar: '#1f2f6b',
    collarStripe: '#ffffff',
    sleeveL: '#1f2f6b',
    sleeveR: '#1f2f6b',
    cuffL: '#1f2f6b',
    cuffR: '#1f2f6b',
  },
  UEH: {
    label: 'UEH',
    body: '#0f9a9c', // teal
    band: null,
    collar: '#1b2a5c', // navy collar
    collarStripe: null,
    sleeveL: '#f27a35', // wearer's left sleeve fully orange
    sleeveR: '#0f9a9c',
    cuffL: '#f27a35',
    cuffR: '#f27a35', // orange cuff on the teal sleeve
  },
};

const TEX_W = 1024;
const TEX_H = 512;

// Torso texture wraps around a cylinder. We build the cylinder with
// thetaStart = PI so that u = 0.5 is the FRONT (facing +z) and the seam
// is at the back. Wearer's left chest = +x = u a bit above 0.5.
function shirtTexture(u, maxAniso) {
  const canvas = document.createElement('canvas');
  canvas.width = TEX_W * 2; canvas.height = TEX_H * 2; // 2x for sharpness
  const c = canvas.getContext('2d');
  c.scale(2, 2); // keep drawing in TEX_W x TEX_H units
  c.fillStyle = u.body;
  c.fillRect(0, 0, TEX_W, TEX_H);

  if (u.band) {
    // white band across the upper ~40% (front and back, like the photo)
    c.fillStyle = u.band;
    c.fillRect(0, 0, TEX_W, TEX_H * 0.4);
  }

  // placket (button strip) at the front centre
  const cx = TEX_W * 0.5;
  c.fillStyle = u.band ? '#e4e8f0' : shade(u.body, -12);
  c.fillRect(cx - 14, 0, 28, TEX_H * 0.33);
  c.fillStyle = '#1b2a5c';
  for (const y of [40, 95, 150]) { c.beginPath(); c.arc(cx, y, 7, 0, Math.PI * 2); c.fill(); }

  // chest print on wearer's left = viewer's right of the front
  // the front quarter of the cylinder is only ~u 0.375..0.625, so the print
  // must stay inside u 0.52..0.62 to sit on the wearer's left chest
  const px = TEX_W * 0.522;
  c.textBaseline = 'alphabetic';
  if (u.label === 'UEH') {
    c.fillStyle = '#ffffff';
    c.font = 'bold 44px "Segoe UI", system-ui, sans-serif';
    c.fillText('UEH', px, 150);
    c.fillStyle = '#f27a35';
    c.font = 'bold 17px "Segoe UI", system-ui, sans-serif';
    c.fillText('UNIVERSITY', px + 2, 170);
  } else {
    // simple round emblem + 3 text lines in blue on the white band
    c.save();
    c.translate(px, 110);
    c.scale(0.55, 0.55); // bigger so it reads in the 3D view
    c.strokeStyle = '#2a50b8'; c.lineWidth = 4;
    c.beginPath(); c.arc(20, 36, 18, 0, Math.PI * 2); c.stroke();
    c.fillStyle = '#2a50b8';
    c.beginPath(); c.moveTo(12, 46); c.lineTo(22, 20); c.lineTo(28, 46); c.fill();
    c.font = 'bold 16px "Segoe UI", system-ui, sans-serif';
    c.fillText('TRƯỜNG ĐẠI HỌC', 46, 24);
    c.fillRect(44, 29, 150, 20);
    c.fillStyle = '#ffffff'; c.font = 'bold 15px "Segoe UI", system-ui, sans-serif';
    c.fillText('KHOA HỌC TỰ NHIÊN', 48, 44);
    c.fillStyle = '#2a50b8'; c.font = 'bold 14px "Segoe UI", system-ui, sans-serif';
    c.fillText('ĐHQG-HCM', 46, 66);
    c.restore();
  }

  // big back print so the school is readable when the student walks away
  const bx = 0.0; // u = 0 / 1 is the back centre (seam)
  c.fillStyle = u.label === 'UEH' ? '#ffffff' : u.band ? '#1f2f6b' : '#ffffff';
  c.font = 'bold 64px "Segoe UI", system-ui, sans-serif';
  c.textAlign = 'center';
  const backY = u.band ? 120 : 150;
  c.fillText(u.label, bx + 0, backY); // left half of the word (wraps)
  c.fillText(u.label, TEX_W, backY); // right half
  c.textAlign = 'left';

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function collarTexture(u, maxAniso) {
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 64;
  const c = canvas.getContext('2d');
  c.fillStyle = u.collar; c.fillRect(0, 0, 256, 64);
  if (u.collarStripe) {
    c.fillStyle = u.collarStripe;
    c.fillRect(0, 12, 256, 5);
    c.fillRect(0, 24, 256, 5);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const f = (x) => Math.max(0, Math.min(255, x + amt));
  return `#${((f(n >> 16) << 16) | (f((n >> 8) & 255) << 8) | f(n & 255)).toString(16).padStart(6, '0')}`;
}

const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...extra });

// Build one student. Returns the group + joint handles for posing.
// opts: { uniform: 'HCMUS'|'UEH', skin, hair, pants, maxAniso }
export function buildStudent(opts = {}) {
  const u = UNIFORMS[opts.uniform ?? 'HCMUS'];
  const aniso = opts.maxAniso ?? 4;
  const skin = std(opts.skin ?? 0xf0c49c, { roughness: 0.6 });
  const hairMat = std(opts.hair ?? 0x1b1513, { roughness: 0.9 });
  const pants = std(opts.pants ?? 0x23262d);
  const shoe = std(0xf2f2f2, { roughness: 0.5 });
  const shirtMat = new THREE.MeshStandardMaterial({ map: shirtTexture(u, aniso), roughness: 0.85 });
  const capMat = std(u.band ?? u.body); // top / bottom of the torso cylinder

  const g = new THREE.Group();
  g.userData.uniform = u.label;
  const cast = (m) => { m.castShadow = true; m.receiveShadow = true; return m; };

  // torso: open-ended textured cylinder + plain caps
  const torsoGeo = new THREE.CylinderGeometry(0.2, 0.22, 0.62, 32, 1, true, Math.PI, Math.PI * 2);
  const torso = cast(new THREE.Mesh(torsoGeo, shirtMat));
  torso.position.y = 1.13;
  torso.scale.z = 0.78; // flatter chest = less "tube" look
  g.add(torso);
  const shoulders = cast(new THREE.Mesh(new THREE.SphereGeometry(0.2, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), capMat));
  shoulders.position.y = 1.44;
  shoulders.scale.set(1.05, 0.35, 0.8);
  g.add(shoulders);
  const hem = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.02, 32), std(u.body)));
  hem.position.y = 0.82;
  hem.scale.z = 0.78;
  g.add(hem);

  // collar: short open cylinder with stripes
  const collar = cast(new THREE.Mesh(
    new THREE.CylinderGeometry(0.085, 0.11, 0.07, 24, 1, true),
    new THREE.MeshStandardMaterial({ map: collarTexture(u, aniso), roughness: 0.8, side: THREE.DoubleSide }),
  ));
  collar.position.y = 1.5;
  g.add(collar);

  // neck + head
  const neck = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.1, 16), skin));
  neck.position.y = 1.52;
  g.add(neck);
  const head = new THREE.Group();
  head.position.y = 1.68;
  const face = cast(new THREE.Mesh(new THREE.SphereGeometry(0.15, 32, 24), skin));
  face.scale.set(0.95, 1.08, 1);
  head.add(face);
  const hair = cast(new THREE.Mesh(new THREE.SphereGeometry(0.158, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.55), hairMat));
  hair.position.set(0, 0.02, -0.012);
  head.add(hair);
  const eyeMat = std(0x111111, { roughness: 0.3 });
  for (const x of [-0.05, 0.05]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.018, 12, 8), eyeMat);
    eye.position.set(x, 0.01, 0.138);
    head.add(eye);
  }
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.008, 0.01), std(0x9c4a3c));
  mouth.position.set(0, -0.06, 0.142);
  head.add(mouth);
  g.add(head);

  // backpack
  const pack = cast(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.38, 0.14), std(0x30343c)));
  pack.position.set(0, 1.16, -0.23);
  g.add(pack);
  for (const x of [-0.16, 0.16]) {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.42, 0.02), std(0x30343c));
    strap.position.set(x, 1.22, 0.16);
    strap.rotation.x = -0.08;
    g.add(strap);
  }

  // limbs hang from pivots (shoulder / hip) so they rotate like joints
  const limbPivot = (x, y) => { const p = new THREE.Group(); p.position.set(x, y, 0); g.add(p); return p; };
  function arm(x, sleeveColor, cuffColor) {
    const pivot = limbPivot(x, 1.4);
    const sleeve = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.068, 0.24, 16), std(sleeveColor)));
    sleeve.position.y = -0.11;
    pivot.add(sleeve);
    const cuff = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.035, 16), std(cuffColor)));
    cuff.position.y = -0.23;
    pivot.add(cuff);
    const fore = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.042, 0.36, 12), skin));
    fore.position.y = -0.41;
    pivot.add(fore);
    const hand = cast(new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 10), skin));
    hand.position.y = -0.61;
    pivot.add(hand);
    return pivot;
  }
  // wearer's left = +x
  const armL = arm(0.27, u.sleeveL, u.cuffL);
  const armR = arm(-0.27, u.sleeveR, u.cuffR);

  function leg(x) {
    const pivot = limbPivot(x, 0.84);
    const l = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.065, 0.78, 12), pants));
    l.position.y = -0.39;
    pivot.add(l);
    const foot = cast(new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.07, 0.22), shoe));
    foot.position.set(0, -0.8, 0.04);
    pivot.add(foot);
    return pivot;
  }
  const legL = leg(0.09);
  const legR = leg(-0.09);

  // props: phone in right hand, paper stack in left hand
  const phone = cast(new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.15, 0.012),
    new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0x4a8cff, emissiveIntensity: 0.5, roughness: 0.3 })));
  phone.position.set(0, -0.63, 0.05);
  armR.add(phone);
  const papers = cast(new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.035, 0.29), std(0xffffff)));
  papers.position.set(0, -0.62, 0.12);
  papers.visible = false;
  armL.add(papers);

  return { group: g, head, armL, armR, legL, legR, phone, papers };
}
