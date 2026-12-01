import * as THREE from 'three';
import { bell, clothSurface, mix, printProjection, sampleCurve, seamGeometry, smooth, TAU } from './garmentSurfaces';

// Measurements are in a consistent garment space. Small deterministic folds
// displace the fabric itself, so artwork follows the drape in every view.
export function createApparelMeshes(type, { sleeveLength = 'short' } = {}) {
  const meshes = [];
  const add = (name, panel, geometry, extra = {}) => { meshes.push({ name, panel, geometry, ...extra }); return geometry; };
  const detail = (name, geometry, material = 'stitch', colorPanel) => add(name, 'trim', geometry, { material, colorPanel });
  const seam = (name, points, colorPanel, radius = .0013) => detail(name, seamGeometry(points, radius), 'stitch', colorPanel);
  const hoodie = type === 'hoodie', shirt = type === 'shirt', crop = type === 'crop-top', oversized = type === 'oversized-tshirt';

  function button(name, position, radius = .011) {
    const disk = new THREE.CylinderGeometry(radius, radius, .0035, 20, 2);
    disk.rotateX(Math.PI / 2); disk.translate(...position); detail(name, disk, 'button');
    for (const sign of [-1, 1]) {
      const hole = new THREE.SphereGeometry(radius * .12, 6, 5);
      hole.scale(1, 1, .2); hole.translate(position[0] + sign * radius * .28, position[1], position[2] + .0028);
      detail(name + '-hole-' + sign, hole, 'lining');
    }
  }

  function sleeve(side, sign, long, shoulder, cuffY, width) {
    const start = new THREE.Vector3(sign * (width - .025), shoulder - .095, -.008);
    const end = new THREE.Vector3(sign * (long ? width + .125 : shirt ? width + .09 : width + .205), cuffY, .015);
    const elbow = new THREE.Vector3(sign * (width + (long ? .17 : .11)), long ? -.18 : (start.y + end.y) / 2, .018);
    const path = new THREE.QuadraticBezierCurve3(start, elbow, end);
    const radiusTop = hoodie ? .148 : oversized ? .148 : crop ? .105 : .123;
    const radiusEnd = long ? hoodie ? .082 : .072 : oversized ? .142 : .113;
    const at = (u, t, inset = 0) => {
      const center = path.getPoint(t), tangent = path.getTangent(t);
      const cross = new THREE.Vector3(-tangent.y, tangent.x, 0).normalize();
      const angle = u * TAU - Math.PI;
      const radius = mix(radiusTop, radiusEnd, smooth(t)) - inset;
      const elbowFold = long ? bell(t, .6, .16) * Math.sin(t * 48 + Math.sin(angle) * 2) * .0028 : 0;
      const drape = .004 * Math.sin(angle * 5 + t * 4) * Math.sin(Math.PI * t) + elbowFold;
      const radial = radius + drape;
      const p = center.addScaledVector(cross, Math.sin(angle) * radial);
      p.z += Math.cos(angle) * radial * (hoodie ? .96 : .85);
      return p.toArray();
    };
    const cuffStart = long ? hoodie ? .89 : .9 : .93;
    add(side + '-cloth', side, clothSurface((u, v) => at(u, v * (long ? cuffStart : 1)), 64, long ? 88 : 42, { wrap: true, uv: (_p, u, v) => [u, v * (long ? cuffStart : 1)] }));
    // Both cuff ends stay open, with a real folded edge and visible lining.
    const cuffAt = (u, v) => at(u, mix(cuffStart, 1, v), -.001);
    const cuffPanel = long ? 'trim' : side;
    add(side + '-cuff', cuffPanel, clothSurface(cuffAt, 64, 14, { wrap: true, uv: (_p, u, v) => [u, mix(cuffStart, 1, v)] }), { material: hoodie ? 'rib' : 'fabric', colorPanel: long ? undefined : side });
    detail(side + '-inside', clothSurface((u, v) => at(u, mix(.82, 1, v), .004), 64, 14, { wrap: true, reverse: true }), 'lining', side);
    for (const offset of long ? [.91, .985] : [.95, .975]) seam(side + '-hem-' + offset, sampleCurve(u => at(u, offset, -.002)), long ? undefined : side, .0011);
    seam(side + '-armhole', sampleCurve(u => at(u, .025, -.001)), side, .0015);
    if (shirt && long) {
      button(side + '-cuff-button', at(sign === 1 ? .46 : .54, .95, -.005), .008);
      seam(side + '-cuff-placket', sampleCurve(v => at(.7, mix(.75, .92, v), -.002)), side, .001);
    }
    return at;
  }

  if (type === 'shorts') {
    const top = .57, bottom = -.46, halfWidth = .425;
    // The upper seat blends into two separate, open, relaxed leg tubes. A
    // shared front/back projection lets a graphic cross the center seam.
    for (const side of ['front', 'back']) for (const sign of [-1, 1]) {
      const front = side === 'front', direction = front ? 1 : -1;
      const at = (u, v, inset = 0) => {
        const angle = (u - .5) * Math.PI;
        const seatAngle = sign > 0 ? u * Math.PI / 2 : (u - 1) * Math.PI / 2;
        const legBlend = smooth((v - .18) / .25), lowerLeg = smooth((v - .43) / .4);
        const centerX = sign * mix(.21, .27, lowerLeg), radius = mix(.21, .197, lowerLeg);
        const x = mix(halfWidth * Math.sin(seatAngle), centerX + Math.sin(angle) * radius, legBlend);
        const y = mix(top, bottom, v) + .004 * Math.cos(angle * 3) * v * v;
        const fullness = (front ? .16 : .19) * mix(Math.cos(seatAngle), Math.cos(angle), legBlend);
        const fold = (.006 * Math.sin(u * 25 + v * 3) + .008 * bell(u, sign === 1 ? .23 : .77, .1) * Math.sin(v * 8)) * smooth(v * 3);
        return [x, y, direction * (fullness + fold * mix(Math.cos(seatAngle), Math.cos(angle), legBlend) - inset)];
      };
      add('shorts-' + sign + '-' + side, side, clothSurface(at, 56, 80, { reverse: !front, uv: printProjection(side, halfWidth + .05, top, bottom - .02) }));
      detail('leg-lining-' + side + sign, clothSurface((u, v) => at(u, mix(.88, 1, v), .004), 56, 12, { reverse: front }), 'lining', side);
      for (const t of [.965, .985]) seam('leg-hem-' + side + sign + t, sampleCurve(u => { const p = at(u, t, -.002); return p; }), side);
      if (front) {
        seam('slash-pocket-' + sign, sampleCurve(t => at(sign === 1 ? mix(.85, .69, t) : mix(.15, .31, t), mix(.08, .32, t), -.002)), side, .0015);
        seam('inseam-' + sign, sampleCurve(t => at(sign === 1 ? .015 : .985, t, -.001)), side);
      }
    }
    const waistAt = (u, v) => {
      const a = u * TAU, gathers = .0028 * Math.sin(a * 48) + .0013 * Math.sin(a * 71);
      return [(halfWidth + gathers) * Math.sin(a), mix(.586, .505, v), (.168 + gathers) * Math.cos(a)];
    };
    add('elastic-waistband', 'trim', clothSurface(waistAt, 192, 18, { wrap: true }), { material: 'rib' });
    for (const v of [.08, .38, .7, .94]) seam('waist-stitch-' + v, sampleCurve(u => waistAt(u, v), 192), undefined, .0011);
    // The fly and cords sit on the front surface rather than floating in space.
    seam('fly-topstitch', [[.012, .45, .168], [.025, .31, .17], [.022, .18, .17], [0, .13, .17]], 'front', .0012);
    for (const sign of [-1, 1]) {
      const points = [[sign * .025, .536, .177], [sign * .035, .41, .188], [sign * .056, .3, .19], [sign * .048, .24, .191]];
      detail('drawcord-' + sign, seamGeometry(points, .0048, 32), 'cord');
      const end = new THREE.CylinderGeometry(.005, .005, .035, 10); end.translate(sign * .048, .225, .191);
      detail('drawcord-tip-' + sign, end, 'button');
    }
    return meshes;
  }

  const width = hoodie ? .405 : oversized ? .415 : crop ? .32 : shirt ? .375 : .355;
  const top = hoodie ? .58 : .6, bottom = crop ? -.25 : shirt ? -.64 : -.68;
  const depth = hoodie ? .167 : crop ? .138 : .143;
  const neck = hoodie ? .14 : .131;
  const neckDrop = shirt ? .11 : hoodie ? .11 : .063;
  const topAt = (s, front) => {
    const x = s * width, shoulder = top - .065 * Math.pow(Math.abs(s), 1.4);
    return Math.abs(x) < neck ? top - (front ? neckDrop : .025) * Math.sqrt(Math.max(0, 1 - x * x / (neck * neck))) : shoulder;
  };
  const body = {};
  for (const side of ['front', 'back']) {
    const front = side === 'front', direction = front ? 1 : -1;
    const at = (u, v, lift = 0) => {
      const angle = (u - .5) * Math.PI, s = Math.sin(angle);
      const widthAt = width * (1 - (crop ? .075 : shirt ? .055 : .025) * Math.sin(v * Math.PI));
      const hem = bottom + (shirt ? .055 * Math.pow(Math.abs(s), 3) : .005 * Math.sin(s * 8));
      const y = mix(topAt(s, front), hem, v);
      const x = s * widthAt;
      const vertical = .006 * Math.sin(s * 19 + 1.5 * Math.sin(v * 3)) * (.25 + .75 * v);
      const falling = .008 * (bell(s, -.68 + .09 * v, .075) - bell(s, .69 - .08 * v, .065)) * smooth(v * 2);
      const armpit = .008 * (bell(Math.abs(s), .86 - .22 * v, .06)) * Math.sin(v * 33) * bell(v, .24, .24);
      const hemFold = .0015 * Math.sin(v * 40 + Math.abs(s) * 9) * bell(v, .95, .12);
      const folds = (vertical + falling + armpit + hemFold) * Math.pow(Math.cos(angle), .6);
      const z = direction * (depth * Math.cos(angle) * (1 + .012 * Math.cos(v * 5)) + folds + lift);
      return [x, y, z];
    };
    body[side] = at;
    add('body-' + side, side, clothSurface(at, 100, 112, { reverse: !front, uv: printProjection(side, width, top, bottom - .01) }));
    // Double-needle hems follow the curved cloth and the shirt's rounded tails.
    for (const t of [.976, .989]) seam('body-hem-' + side + t, sampleCurve(u => at(u, t, .0018)), side, .00115);
    detail('body-inner-hem-' + side, clothSurface((u, v) => at(u, mix(.95, 1, v), -.003), 100, 10, { reverse: front }), 'lining', side);
    for (const sign of [-1, 1]) seam('shoulder-' + side + sign, sampleCurve(t => at(sign === 1 ? mix(.64, .98, t) : mix(.36, .02, t), .007, .0018)), side, .0012);
  }
  // Join the front and back across the shoulders while leaving a genuine neck
  // opening. The seam divides the two colour/print panels across the top.
  for (const sign of [-1, 1]) {
    const shoulder = (u, v) => {
      const x = sign * mix(neck + .002, width, u), mainU = .5 + Math.asin(x / width) / Math.PI;
      const front = body.front(mainU, 0), back = body.back(mainU, 0);
      return [x, mix(front[1], back[1], v) + .012 * Math.sin(v * Math.PI) * Math.sin(u * Math.PI), mix(front[2], back[2], v)];
    };
    for (const side of ['front', 'back']) add('shoulder-cap-' + sign + '-' + side, side,
      clothSurface((u, v) => shoulder(u, side === 'front' ? v * .5 : .5 + v * .5), 48, 24,
        { reverse: sign > 0, uv: printProjection(side, width, top, bottom - .01) }));
    seam('shoulder-topstitch-' + sign, sampleCurve(u => { const p = shoulder(u, .5); p[1] += .0016; return p; }), undefined, .0011);
  }
  const long = hoodie || shirt && sleeveLength === 'long';
  for (const sign of [-1, 1]) sleeve(sign === 1 ? 'leftSleeve' : 'rightSleeve', sign, long, top, long ? hoodie ? -.74 : shirt ? -.5 : -.68 : shirt ? .19 : oversized ? .155 : .245, width);

  if (hoodie) {
    // A hood is an open sewn shell with a crown and a deep face opening, rather
    // than a sphere attached to the neck. Its rim folds back to reveal lining.
    // Parameterize the open front from the neck corners around the back to the
    // crown; front edge decreases to zero width at the rounded hood apex.
    const hood = (u, v, inset = 0) => {
      const opening = mix(.31, 1.02, smooth(v * 2.5));
      const a = mix(opening, TAU - opening, u), h = v;
      const ring = Math.sqrt(Math.max(0, 1 - Math.pow(v, 6)));
      const w = (.245 - inset) * ring * (1 + .025 * Math.sin(v * Math.PI));
      const x = Math.sin(a) * w;
      const edge = Math.cos(a);
      const y = .515 + .45 * h + .009 * Math.sin(a * 3) * Math.sin(v * Math.PI);
      const z = -.035 + (.185 - inset) * Math.cos(a) * Math.sqrt(Math.max(0, 1 - Math.pow(v, 4))) - .015 * h;
      return [x, y, z + .004 * Math.sin(a * 7 + v * 4) * Math.sin(v * Math.PI)];
    };
    detail('hood-shell', clothSurface((u, v) => hood(u, v), 112, 72, { reverse: true }), 'fabric');
    detail('hood-lining', clothSurface((u, v) => hood(u, v, .006), 112, 72), 'lining');
    for (const edge of [0, 1]) {
      seam('hood-face-binding-' + edge, sampleCurve(v => hood(edge, v)), undefined, .005);
      seam('hood-edge-stitch-' + edge, sampleCurve(v => hood(edge === 0 ? .012 : .988, v)), undefined, .0013);
    }
    seam('hood-center-seam', sampleCurve(v => hood(.5, v)), undefined, .0016);
    // Ribbed lower band lies on the same draped body surface.
    for (const side of ['front', 'back']) add('hoodie-hem-band-' + side, 'trim', clothSurface((u, v) => body[side](u, mix(.916, 1, v), .0015), 100, 18, { reverse: side === 'back' }), { material: 'rib' });
    // Pocket has its own drape and inset opening seams, with a shared artwork
    // projection so graphics remain continuous over the sewn-on fabric.
    const pocketAt = (u, v) => {
      const half = mix(.215, .275, smooth(v * 2));
      const x = (u * 2 - 1) * half;
      const y = mix(-.23, -.55, v) + .008 * Math.cos(u * Math.PI);
      const theta = Math.asin(THREE.MathUtils.clamp(x / width, -1, 1));
      const main = body.front(theta / Math.PI + .5, (top - y) / (top - bottom), .01);
      return [x, y, main[2] + .006 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI)];
    };
    add('kangaroo-pocket', 'front', clothSurface(pocketAt, 64, 40, { uv: printProjection('front', width, top, bottom - .01) }));
    for (const u of [.01, .99]) seam('pocket-opening-' + u, sampleCurve(v => pocketAt(u, v * .63)), 'front', .0022);
    seam('pocket-bottom-stitch', sampleCurve(u => pocketAt(u, .985)), 'front', .0012);
    for (const sign of [-1, 1]) {
      const cord = [[sign * .063, .518, .153], [sign * .071, .36, .188], [sign * .085, .18, .191], [sign * .07, .095, .19]];
      detail('hood-drawcord-' + sign, seamGeometry(cord, .0044, 48), 'cord');
      const end = new THREE.CylinderGeometry(.0048, .0048, .034, 12); end.translate(sign * .07, .08, .19);
      detail('hood-aglet-' + sign, end, 'button');
    }
  } else if (shirt) {
    // A standing collar band with folded points, not a crew-neck ring.
    const collarBand = (u, v) => {
      const a = mix(.27, TAU - .27, u);
      const base = top - (Math.cos(a) >= 0 ? neckDrop : .025) * Math.abs(Math.cos(a));
      return [Math.sin(a) * mix(.13, .139, v), base + v * .09, Math.cos(a) * mix(.112, .105, v) - .006];
    };
    add('collar-band', 'trim', clothSurface(collarBand, 96, 18, { reverse: true }), { material: 'fabric' });
    detail('collar-band-inside', clothSurface((u, v) => { const p = collarBand(u, v); p[2] -= Math.cos(mix(.27, TAU - .27, u)) * .003; return p; }, 96, 18), 'lining');
    for (const sign of [-1, 1]) {
      const flap = (u, v) => {
        const inner = new THREE.Vector3(sign * .031, .557, .168);
        const outer = new THREE.Vector3(sign * .135, .626, .137);
        const tip = new THREE.Vector3(sign * .157, .43, .199);
        const left = inner.clone().lerp(tip, v), right = outer.clone().lerp(tip, v);
        const p = left.lerp(right, u); p.z += .013 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI);
        return p.toArray();
      };
      add('collar-point-' + sign, 'trim', clothSurface(flap, 28, 32, { reverse: sign === 1 }), { material: 'fabric' });
      seam('collar-point-topstitch-' + sign, sampleCurve(v => flap(.06, v * .96)), undefined, .001);
      seam('collar-point-outer-stitch-' + sign, sampleCurve(v => flap(.94, v * .96)), undefined, .001);
      if (sleeveLength === 'long') button('collar-tip-button-' + sign, flap(.5, .89), .0055);
    }
    const placket = (u, v) => {
      const y = mix(.49, bottom + .007, v), x = (u - .5) * .037;
      const p = body.front(.5 + Math.asin(x / width) / Math.PI, (top - y) / (top - bottom), .005);
      return [x, y, p[2]];
    };
    add('button-placket', 'trim', clothSurface(placket, 8, 112), { material: 'fabric' });
    for (const u of [.08, .92]) seam('placket-stitch-' + u, sampleCurve(v => placket(u, v)), undefined, .00095);
    for (let i = 0; i < 7; i++) { const p = placket(.5, .055 + i * .142); p[2] += .0035; button('front-button-' + i, p); }
    // Chest patch pocket with a tapered bottom and open upper lip.
    const pocketAt = (u, v) => {
      const half = .064 * (1 - .12 * smooth((v - .7) / .3));
      const x = .178 + (u * 2 - 1) * half, y = mix(.28, .07, v) - .021 * v * (1 - Math.abs(u * 2 - 1));
      const p = body.front(.5 + Math.asin(x / width) / Math.PI, (top - y) / (top - bottom), .0045);
      return [x, y, p[2]];
    };
    add('shirt-chest-pocket', 'front', clothSurface(pocketAt, 30, 32, { uv: printProjection('front', width, top, bottom - .01) }));
    seam('chest-pocket-top', sampleCurve(u => pocketAt(u, .025)), 'front', .0015);
    for (const u of [.02, .98]) seam('chest-pocket-side-' + u, sampleCurve(v => pocketAt(u, v)), 'front', .0011);
    seam('chest-pocket-bottom', sampleCurve(u => pocketAt(u, .975)), 'front', .0011);
    seam('back-yoke', sampleCurve(u => body.back(u, .17, .0017)), 'back', .0012);
  } else {
    // Curved rib-knit neck binding for fallback tees when the authored GLB is
    // unavailable in a geometry-only context.
    const neckRing = (u, v) => {
      const a = u * TAU, x = Math.sin(a) * (neck + v * .013);
      return [x, top - (Math.cos(a) >= 0 ? neckDrop : .025) * Math.abs(Math.cos(a)) + v * .004, Math.cos(a) * .124];
    };
    add('neck-binding', 'trim', clothSurface(neckRing, 96, 10, { wrap: true }), { material: 'rib' });
  }
  return meshes;
}
