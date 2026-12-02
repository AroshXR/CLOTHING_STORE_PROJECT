import * as THREE from 'three';
import { bell, clothSurface, mix, printProjection, sampleCurve, seamGeometry, smooth, TAU } from './garmentSurfaces';

// Pocket-free button shirts. The shoulder and neckline are
// sections of the same sewn surface, so the collar grows out of a real opening.
export function createLongSleeveShirtMeshes() {
  return createShirtMeshes({ sleeveLength: 'long' });
}

export function createShirtMeshes({ sleeveLength = 'short' } = {}) {
  const short = sleeveLength !== 'long';
  const meshes = [];
  const add = (name, panel, geometry, extra = {}) => meshes.push({ name, panel, geometry, ...extra });
  const detail = (name, geometry, material = 'stitch', colorPanel, extra = {}) => add(name, 'trim', geometry,
    { material, colorPanel, castShadow: material !== 'stitch', shade: material === 'stitch' ? .94 : undefined, ...extra });
  const seam = (name, point, colorPanel, radius = .0007) => detail(name, seamGeometry(sampleCurve(point), radius), 'stitch', colorPanel);
  const neckWidth = .115, neckDepth = .104, top = .535, bottom = -.70, shoulderEnd = .085;
  // This physical projection has the same 2:3 aspect as the artwork canvas.
  const projection = side => printProjection(side, .44, .60, -.72);
  const widthAt = v => mix(neckWidth, (short ? .345 : .337) - .034 * bell(v, shoulderEnd, .075) - (short ? .018 : .024) * bell(v, .57, .25) - .01 * smooth((v - .82) / .18), smooth(v / shoulderEnd));
  const neckline = (a, front) => top - (front ? .06 : .018) * Math.max(0, Math.cos(a));
  const hemAt = (s, front) => bottom - (front ? 0 : .01 * (1 - Math.abs(s) ** 3)) + (short ? .09 : .064) * Math.abs(s) ** 3;
  const yokeV = u => .125 + (short ? .042 : .065) * Math.sin((u - .5) * Math.PI) ** 2;
  const body = {};
  for (const side of ['front', 'back']) {
    const front = side === 'front', direction = front ? 1 : -1;
    const at = (u, v, lift = 0) => {
      const a = (u - .5) * Math.PI, s = Math.sin(a), edge = Math.max(0, Math.cos(a));
      const y = mix(neckline(a, front), hemAt(s, front), v);
      const shoulder = smooth(v / .12);
      const depth = mix(neckDepth, (front ? .131 : .139) - .009 * bell(v, .57, .22), shoulder);
      const sideDrape = .0085 * (bell(s, -.75 + .11 * v, .10) - .8 * bell(s, .72 - .08 * v, .11)) * smooth(v * 4);
      const armFold = .007 * Math.sin(v * 32 + Math.abs(s) * 5) * bell(Math.abs(s), .94 - .48 * v, .11) * bell(v, .23, .16);
      const falling = .0025 * Math.sin(s * 21 + v * 3) * Math.sin(v * Math.PI) + .003 * Math.sin(s * 31) * bell(v, .87, .16);
      const backDrape = front ? 0 : .0045 * Math.sin(s * 11 + v * 2) * Math.sin(v * Math.PI);
      // A real box pleat opens below the short shirt's yoke, with a raised
      // center and two narrow return folds, then releases into the lower back.
      const x = s * widthAt(v), creaseX = Math.abs(x);
      const pleat = short && !front ? (.009 * smooth((.034 - creaseX) / .011) - .004 * bell(creaseX, .029, .004))
        * smooth((v - yokeV(u)) / .022) * (1 - .78 * smooth((v - .34) / .62)) : 0;
      const folds = (sideDrape + armFold + falling + backDrape) * shoulder * edge ** .7 + pleat;
      return [s * widthAt(v), y, direction * (depth * edge + folds + lift)];
    };
    body[side] = at;
    add('body-' + side, side, clothSurface((u, v) => at(u, mix(front ? shoulderEnd : yokeV(u), 1, v)), 112, 120,
      { reverse: !front, uv: projection(side) }));
    if (!front) {
      add('back-yoke-panel', 'back', clothSurface((u, v) => at(u, mix(shoulderEnd, yokeV(u), v)), 112, 24,
        { reverse: true, uv: projection('back') }));
      for (const offset of [0, .0035]) seam('back-yoke-stitch-' + offset, u => at(u, yokeV(u) + offset, .001), 'back');
    }
    for (const sign of [-1, 1]) {
      add('shoulder-cap-' + sign + '-' + side, side, clothSurface((u, v) => at(sign > 0 ? .5 + u / 2 : u / 2, v * shoulderEnd), 56, 30,
        { reverse: !front, uv: projection(side) }));
    }
    detail('body-inner-hem-' + side, clothSurface((u, v) => at(u, mix(.955, 1, v), -.003), 112, 10, { reverse: front }), 'lining', side);
    detail('body-hem-fold-' + side, clothSurface((u, v) => {
      const p = at(u, 1), q = at(u, 1, -.003); return p.map((n, i) => mix(n, q[i], v));
    }, 112, 3, { reverse: !front }), 'fabric', side);
    for (const t of [.986, .994]) seam('body-hem-' + side + t, u => at(u, t, .001), side, .00065);
  }
  for (const sign of [-1, 1]) {
    // Front/back meet exactly at the shoulder and down the side seam.
    seam('shoulder-topstitch-' + sign, v => body.front(sign > 0 ? 1 : 0, v * shoulderEnd, .0007), undefined);
    seam('side-seam-' + sign, v => {
      const p = body.front(sign > 0 ? 1 : 0, mix(.18, .99, v)); p[0] += sign * .0006; return p;
    }, 'front', .0006);
  }
  if (short) {
    // The pleat is caught into the yoke seam; its lower fold is left unstitched.
    seam('back-pleat-tack', t => {
      const x = mix(-.026, .026, t), v = .143;
      return body.back(.5 + Math.asin(x / widthAt(v)) / Math.PI, v, .0007);
    }, 'back', .00065);
  }

  function button(name, p, radius = .008, direction = 1) {
    const disk = new THREE.CylinderGeometry(radius, radius, .0024, 24, 2);
    disk.rotateX(Math.PI / 2); disk.translate(...p); detail(name, disk, 'button', undefined, { shade: .84 });
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + i * Math.PI / 2, hole = new THREE.SphereGeometry(radius * .10, 6, 4);
      hole.scale(1, 1, .3); hole.translate(p[0] + Math.cos(a) * radius * .37, p[1] + Math.sin(a) * radius * .37, p[2] + direction * .0015);
      detail(name + '-hole-' + i, hole, 'lining', undefined, { shade: .45, castShadow: false });
    }
  }

  for (const sign of [-1, 1]) {
    const panel = sign > 0 ? 'leftSleeve' : 'rightSleeve';
    const path = new THREE.CubicBezierCurve3(new THREE.Vector3(sign * .232, .33, -.005),
      new THREE.Vector3(sign * .348, .32, -.015),
      new THREE.Vector3(sign * (short ? .395 : .442), short ? .205 : -.26, short ? -.008 : .012),
      new THREE.Vector3(sign * (short ? .424 : .445), short ? .09 : -.67, short ? .002 : .024));
    const at = (u, t, inset = 0) => {
      const a = u * TAU - Math.PI, tangent = path.getTangent(t), cross = new THREE.Vector3(-tangent.y, tangent.x, 0).normalize();
      const center = path.getPoint(t), radius = mix(.113, short ? .105 : .057, smooth(t)) + .004 * bell(t, .34, .2);
      const wrist = short ? 0 : .0048 * Math.sin(t * 52 + Math.sin(a) * 2) * bell(t, .82, .11);
      const elbow = short ? .0015 * Math.sin(a * 3 + t * 4) * Math.sin(t * Math.PI) : .0035 * Math.sin(t * 31 + a * 1.7) * bell(t, .57, .18);
      const longFold = .0022 * Math.sin(a * 4 + t * 3) * Math.sin(t * Math.PI);
      const r = radius + (wrist + elbow + longFold) * smooth(t / .12) - inset;
      center.addScaledVector(cross, Math.sin(a) * r); center.z += Math.cos(a) * r * .87;
      return center.toArray();
    };
    const cuffStart = short ? .94 : .895;
    add(panel + '-cloth', panel, clothSurface((u, v) => at(u, v * cuffStart), 80, short ? 56 : 112,
      { wrap: true, uv: (_p, u, v) => [u, v * cuffStart] }));
    if (short) {
      add(panel + '-cuff', panel, clothSurface((u, v) => at(u, mix(cuffStart, 1, v)), 80, 10,
        { wrap: true, uv: (_p, u, v) => [u, mix(cuffStart, 1, v)] }), { material: 'fabric' });
      detail(panel + '-hem-inside', clothSurface((u, v) => at(u, mix(.87, 1, v), .003), 80, 12,
        { wrap: true, reverse: true }), 'lining', panel);
      detail(panel + '-hem-fold', clothSurface((u, v) => {
        const p = at(u, 1), q = at(u, 1, .003); return p.map((n, i) => mix(n, q[i], v));
      }, 80, 3, { wrap: true }), 'fabric', panel);
      for (const t of [.958, .984]) seam(panel + '-hem-stitch-' + t, u => at(u, t, -.0008), panel, .00065);
      seam(panel + '-underarm', t => at(sign > 0 ? .25 : .75, mix(.12, 1, t), -.0008), panel, .00065);
      seam(panel + '-armhole', u => at(u, .12, -.0008), panel, .0008);
      continue;
    }
    const cuff = (u, v, inset = 0) => {
      const a = u * TAU - Math.PI, tangent = path.getTangent(cuffStart), cross = new THREE.Vector3(-tangent.y, tangent.x, 0).normalize();
      const p = path.getPoint(cuffStart).addScaledVector(tangent, v * .106), r = mix(.055, .053, v) - inset;
      p.addScaledVector(cross, Math.sin(a) * r); p.z += Math.cos(a) * r * .87; return p.toArray();
    };
    add(panel + '-cuff', 'trim', clothSurface(cuff, 80, 24, { wrap: true }), { material: 'fabric' });
    detail(panel + '-cuff-join', clothSurface((u, v) => {
      const p = at(u, cuffStart), q = cuff(u, 0); return p.map((n, i) => mix(n, q[i], v));
    }, 80, 5, { wrap: true }), 'fabric');
    detail(panel + '-cuff-inside', clothSurface((u, v) => cuff(u, v, .003), 80, 24, { wrap: true, reverse: true }), 'lining');
    detail(panel + '-cuff-fold', clothSurface((u, v) => {
      const p = cuff(u, 1), q = cuff(u, 1, .003); return p.map((n, i) => mix(n, q[i], v));
    }, 80, 3, { wrap: true }), 'fabric');
    for (const v of [.025, .95]) seam(panel + '-cuff-stitch-' + v, u => cuff(u, v, -.0008));
    // A narrow tower placket and its button sit on the back of each wrist.
    const placketU = sign > 0 ? .91 : .09;
    const towerT = (u, v) => mix(.70 + .02 * Math.abs(u * 2 - 1), cuffStart, v);
    const placket = (u, v) => at(placketU + (u - .5) * .046, towerT(u, v), -.0015);
    add(panel + '-tower-placket', panel, clothSurface(placket, 10, 36,
      { uv: (_p, u, v) => [placketU + (u - .5) * .046, towerT(u, v)] }));
    for (const u of [.06, .94]) seam(panel + '-placket-stitch-' + u, v => placket(u, v), panel, .0006);
    seam(panel + '-placket-top', u => placket(u, .015), panel, .00065);
    const cuffButton = cuff(placketU, .55, -.002); button(panel + '-cuff-button', cuffButton, .0065, -1);
    seam(panel + '-underarm', t => at(sign > 0 ? .25 : .75, mix(.12, cuffStart, t), -.0008), panel, .00065);
    // The sleeve starts inside the shoulder volume, hiding the open tube edge.
    seam(panel + '-armhole', u => at(u, .12, -.0008), panel, .0008);
  }

  const bandAt = (a, v, inset = 0) => {
    const front = Math.cos(a) >= 0;
    const baseY = top - (front ? .06 : .018) * Math.abs(Math.cos(a));
    return [Math.sin(a) * (mix(neckWidth, .12, v) - inset),
      mix(baseY, .572 - .022 * Math.cos(a), v),
      Math.cos(a) * (mix(neckDepth, .098, v) - inset)];
  };
  const collarBand = (u, v, inset = 0) => bandAt(mix(.16, TAU - .16, u), v, inset);
  add('collar-band', 'trim', clothSurface(collarBand, 112, 20, { reverse: true }), { material: 'fabric' });
  detail('collar-band-inside', clothSurface((u, v) => collarBand(u, v, .0025), 112, 20), 'lining', undefined, { shade: short ? .5 : .7 });
  // The folded collar wraps behind the neck and meets two spread points.
  const leafStart = 1.27;
  const leafAt = (a, v) => {
    const p = bandAt(a, 1), outer = [Math.sin(a) * .151, p[1] - .065, Math.cos(a) * .129];
    return p.map((n, i) => mix(n, outer[i], v) + (i === 1 ? .004 * Math.sin(v * Math.PI) : 0));
  };
  add('collar-fold', 'trim', clothSurface((u, v) => leafAt(mix(leafStart, TAU - leafStart, u), v), 96, 20), { material: 'fabric' });
  detail('collar-fold-underneath', clothSurface((u, v) => {
    const p = leafAt(mix(leafStart, TAU - leafStart, u), v); p[1] -= .0018; return p;
  }, 96, 20, { reverse: true }), 'lining');
  seam('collar-back-topstitch', u => leafAt(mix(leafStart, TAU - leafStart, u), .95), undefined, .0006);
  for (const sign of [-1, 1]) {
    const flap = (u, v) => {
      const inner = bandAt(sign > 0 ? .20 : TAU - .20, 1), outer = leafAt(sign > 0 ? leafStart : TAU - leafStart, 0);
      const tip = [sign * .075, short ? .442 : .425, .151], edge = leafAt(sign > 0 ? leafStart : TAU - leafStart, 1);
      const p = inner.map((n, i) => mix(mix(n, outer[i], u), mix(tip[i], edge[i], u), v));
      p[2] += .005 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI); return p;
    };
    add('collar-point-' + sign, 'trim', clothSurface(flap, 32, 36, { reverse: sign < 0 }), { material: 'fabric' });
    detail('collar-point-underneath-' + sign, clothSurface((u, v) => { const p = flap(u, v); p[2] -= .002; return p; }, 32, 36, { reverse: sign > 0 }), 'lining');
    seam('collar-point-inner-stitch-' + sign, v => flap(.035, v * .97), undefined, .0006);
    seam('collar-point-edge-stitch-' + sign, u => flap(u, .965), undefined, .0006);
    seam('collar-point-fold-' + sign, u => flap(u, .012), undefined, .0006);
  }

  const frontZ = (x, y, lift = 0) => {
    let v = THREE.MathUtils.clamp((.475 - y) / (.475 - bottom), 0, 1), u = .5;
    for (let i = 0; i < 4; i++) {
      const w = widthAt(v); u = .5 + Math.asin(THREE.MathUtils.clamp(x / w, -.9999, .9999)) / Math.PI;
      const a = (u - .5) * Math.PI, start = neckline(a, true), end = hemAt(Math.sin(a), true);
      v = THREE.MathUtils.clamp((start - y) / (start - end), 0, 1);
    }
    return body.front(u, v, lift)[2];
  };
  const placket = (u, v) => {
    const x = mix(-.015, .015, u), y = mix(.52, bottom + .004, v);
    return [x, y, frontZ(x, y, .0038)];
  };
  add('button-placket', 'trim', clothSurface(placket, 10, 144), { material: 'fabric' });
  for (const u of [.10, .90]) seam('placket-stitch-' + u, v => placket(u, v), undefined, .00065);
  for (let i = 0; i < 6; i++) {
    const y = .425 - i * .195; button('front-button-' + i, [0, y, frontZ(0, y, .006)]);
    seam('buttonhole-' + i, t => [.0035 + .007 * t, y, frontZ(.006, y, .005)], undefined, .00045);
  }
  button('collar-button', [0, .515, .108], .0065);
  return meshes;
}
