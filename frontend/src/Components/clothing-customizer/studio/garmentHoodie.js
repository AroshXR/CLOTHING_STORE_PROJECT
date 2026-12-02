import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { bell, clothSurface, mix, printProjection, sampleCurve, seamGeometry, smooth, TAU } from './garmentSurfaces';

// A sewn zip-through hoodie: open shells, inset linings, and shared print
// coordinates on the body and pockets. All folds displace the editable fabric.
export function createHoodieMeshes() {
  const meshes = [];
  const add = (name, panel, geometry, extra = {}) => meshes.push({ name, panel, geometry, ...extra });
  const detail = (name, geometry, material = 'stitch', colorPanel, extra = {}) => add(name, 'trim', geometry, { material, colorPanel, castShadow: material !== 'stitch', ...extra });
  const seam = (name, point, colorPanel, radius = .00095) => detail(name, seamGeometry(sampleCurve(point), radius), 'stitch', colorPanel);
  const width = .405, top = .51, bottom = -.695, bodyEnd = -.59, neck = .145;
  const projection = side => printProjection(side, width, top, bottom);
  const topAt = (s, front) => Math.abs(s * width) < neck
    ? top - (front ? .065 : .025) * Math.sqrt(Math.max(0, 1 - (s * width / neck) ** 2))
    : top - .09 * Math.pow(Math.abs(s), 1.5);

  const body = {};
  for (const side of ['front', 'back']) {
    const front = side === 'front', direction = front ? 1 : -1;
    const at = (u, v, lift = 0) => {
      const a = (u - .5) * Math.PI, s = Math.sin(a), edge = Math.max(0, Math.cos(a));
      const w = width * (.925 + .105 * smooth(v / .23) - .045 * smooth((v - .68) / .32));
      const y = mix(topAt(s, front), bodyEnd, v) + .009 * Math.sin(s * 5 + .6) * v ** 5;
      const falling = .016 * (bell(s, -.72 + .14 * v, .11) - .75 * bell(s, .71 - .1 * v, .10)) * smooth(v * 3);
      const armCrease = .014 * Math.sin(v * 25 + Math.abs(s) * 7) * bell(Math.abs(s), .91 - v * .34, .105) * bell(v, .24, .23);
      const hemGather = (.008 * Math.sin(s * 27 + .8) + .003 * Math.sin(s * 46)) * bell(v, .94, .13);
      const drape = .0035 * Math.sin(s * 16 + v * 4) * Math.sin(v * Math.PI);
      const center = front ? -.003 * bell(s, 0, .04) : .007 * bell(s, -.18, .32) * Math.sin(v * 4);
      const depth = (.171 + .017 * Math.sin(v * Math.PI) - .006 * v) * edge;
      return [s * w, y, direction * (depth + (falling + armCrease + hemGather + drape + center) * edge ** .7 + lift)];
    };
    body[side] = at;
    add('body-' + side, side, clothSurface(at, 112, 128, { reverse: !front, uv: projection(side) }));
    // Ribbed hem tapers inward, leaving the bottom of the garment hollow.
    const band = (u, v, inset = 0) => {
      const p = at(u, 1), a = (u - .5) * Math.PI;
      const taper = 1 - .045 * smooth(v);
      return [p[0] * taper - Math.sin(a) * inset, mix(p[1], bottom + .008 * Math.sin(Math.sin(a) * 5 + .6), v), p[2] * taper - direction * Math.cos(a) * inset];
    };
    add('hoodie-hem-band-' + side, 'trim', clothSurface(band, 112, 22, { reverse: !front }), { material: 'rib' });
    detail('hem-inner-' + side, clothSurface((u, v) => band(u, v, .006), 112, 22, { reverse: front }), 'lining', undefined, { fabric: 'rib', shade: .72 });
    detail('hem-fold-' + side, clothSurface((u, v) => {
      const outside = band(u, 1), inside = band(u, 1, .006);
      return outside.map((p, i) => mix(p, inside[i], v));
    }, 112, 3, { reverse: !front }), 'rib');
    for (const v of [.025, .075]) seam('waist-topstitch-' + side + v, u => band(u, v, -.0012));
    seam('waist-bottom-stitch-' + side, u => band(u, .94, -.001));
  }

  for (const sign of [-1, 1]) {
    const shoulder = (u, v) => {
      const x = sign * mix(neck, width * .925, u);
      const mainU = .5 + Math.asin(x / (width * .925)) / Math.PI;
      const f = body.front(mainU, 0), b = body.back(mainU, 0);
      return [x, mix(f[1], b[1], v) + .012 * Math.sin(v * Math.PI) * Math.sin(u * Math.PI), mix(f[2], b[2], v)];
    };
    for (const side of ['front', 'back']) add('shoulder-cap-' + sign + '-' + side, side,
      clothSurface((u, v) => shoulder(u, side === 'front' ? v / 2 : .5 + v / 2), 48, 24,
        { reverse: sign > 0, uv: projection(side) }));
    seam('shoulder-seam-' + sign, u => { const p = shoulder(u, .5); p[1] += .0015; return p; });

    const panel = sign > 0 ? 'leftSleeve' : 'rightSleeve';
    const path = new THREE.CubicBezierCurve3(
      new THREE.Vector3(sign * .28, .275, 0), new THREE.Vector3(sign * .425, .19, -.012),
      new THREE.Vector3(sign * .665, -.30, .025), new THREE.Vector3(sign * .795, -.595, .047));
    const at = (u, t, inset = 0) => {
      const a = u * TAU - Math.PI, center = path.getPoint(t), tangent = path.getTangent(t);
      const cross = new THREE.Vector3(-tangent.y, tangent.x, 0).normalize();
      const radius = mix(.158, .087, smooth(t)) + .011 * bell(t, .32, .23);
      const compression = (Math.sin(t * 53 + Math.sin(a) * 2.6) * .0065 + Math.sin(t * 82 - a * 2) * .002) * bell(t, .78, .23);
      const elbow = .007 * Math.sin(t * 31 + Math.sin(a) * 3) * bell(t, .48, .18);
      const hanging = .0045 * Math.sin(a * 4 + t * 7) * Math.sin(t * Math.PI);
      const r = radius + (compression + elbow + hanging) * Math.sin(Math.PI * Math.min(1, t / .91)) - inset;
      center.addScaledVector(cross, Math.sin(a) * r);
      center.z += Math.cos(a) * r * .94;
      return center.toArray();
    };
    // Sleeve artwork ends before the opaque rib-knit cuff.
    add(panel + '-cloth', panel, clothSurface((u, v) => at(u, v * .895), 80, 112,
      { wrap: true, uv: (_p, u, v) => [u, v * .895] }));
    const cuff = (u, v, inset = 0) => {
      const a = u * TAU - Math.PI, center = path.getPoint(.895);
      const tangent = path.getTangent(.895), cross = new THREE.Vector3(-tangent.y, tangent.x, 0).normalize();
      const cuffCenter = center.addScaledVector(tangent, .108 * v);
      const r = mix(.081, .075, smooth(v)) - inset;
      const p = cuffCenter.addScaledVector(cross, Math.sin(a) * r); p.z += Math.cos(a) * r * .94;
      return p.toArray();
    };
    add(panel + '-cuff', 'trim', clothSurface(cuff, 80, 24, { wrap: true }), { material: 'rib' });
    detail(panel + '-cuff-inside', clothSurface((u, v) => cuff(u, v, .006), 80, 24, { wrap: true, reverse: true }), 'lining', undefined, { fabric: 'rib', shade: .68 });
    detail(panel + '-cuff-fold', clothSurface((u, v) => {
      const p = cuff(u, 1), q = cuff(u, 1, .006); return p.map((n, i) => mix(n, q[i], v));
    }, 80, 4, { wrap: true }), 'rib');
    for (const t of [.035, .94]) seam(panel + '-cuff-stitch-' + t, u => cuff(u, t, -.001));
    seam(panel + '-underarm-seam', t => at(sign > 0 ? .25 : .75, mix(.12, .89, t), -.001), panel, .00085);
    seam(panel + '-armhole', u => at(u, .075, -.001), panel, .0011);
  }

  // Two shaped side panels meet along the crown/back seam. The front and the
  // neck stay open; the face binding joins outer fleece to the inset lining.
  const hoodPoint = (sign, u, v, inset = 0) => {
    const openingWidth = .071 * (1 - v) ** 4 + .213 * Math.sqrt(Math.max(0, 4 * v * (1 - v)));
    const frontY = .452 + .638 * v, backY = .48 + .61 * Math.sin(v * Math.PI / 2);
    const frontZ = .172 - .038 * v + .014 * Math.sin(v * Math.PI);
    const backZ = -.163 - .075 * Math.sin(v * Math.PI) + .148 * v ** 5;
    const fullness = .125 * (1 - .35 * v) * Math.sin(u * Math.PI) * Math.max(.08, Math.sin(v * Math.PI)) ** .18;
    const folds = .007 * Math.sin(u * 22 + v * 8) * bell(v, .16, .19) * Math.sin(u * Math.PI)
      + .004 * Math.sin(v * 31 + u * 6) * bell(u, .83, .19) * bell(v, .86, .18) * Math.sin(u * Math.PI);
    const p = [openingWidth * Math.cos(u * Math.PI / 2) + fullness + folds,
      mix(frontY, backY, smooth(u)),
      mix(frontZ, backZ, Math.sin(u * Math.PI / 2)) - .014 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI)];
    // Fit the lower hood to the raised neckline rather than letting the
    // shoulder bridge cut through a flat hood base in the side view.
    const a = mix(.43, Math.PI, u), baseBlend = 1 - smooth(v / .22);
    const rawBaseX = .071 * Math.cos(u * Math.PI / 2) + .125 * Math.sin(u * Math.PI) * .08 ** .18
      + .007 * Math.sin(u * 22) * bell(0, .16, .19) * Math.sin(u * Math.PI)
      + .004 * Math.sin(u * 6) * bell(u, .83, .19) * bell(0, .86, .18) * Math.sin(u * Math.PI);
    p[0] += (.145 * Math.sin(a) - rawBaseX) * baseBlend;
    p[1] += (top - (Math.cos(a) >= 0 ? .065 : .025) * Math.abs(Math.cos(a)) - mix(.452, .48, smooth(u))) * baseBlend;
    p[2] += (.17 * Math.cos(a) - mix(.172, -.163, Math.sin(u * Math.PI / 2))) * baseBlend;
    return [sign * p[0] * (1 - inset), p[1] - .003 * inset, p[2] + .09 * inset];
  };
  // A continuous rear-facing print sheet runs from one face edge, across the
  // center seam, to the other edge. Artwork reads normally from behind.
  const hoodV = p => THREE.MathUtils.clamp((1.102 - p[1]) / (1.102 - .445), 0, 1);
  for (const sign of [-1, 1]) {
    add('hood-shell-' + sign, 'hood', clothSurface((u, v) => hoodPoint(sign, u, v), 72, 104,
      { reverse: sign > 0, uv: (p, u) => [sign > 0 ? u / 2 : 1 - u / 2, hoodV(p)] }), { material: 'fabric' });
    detail('hood-lining-' + sign, clothSurface((u, v) => hoodPoint(sign, u, v, .026), 72, 104, { reverse: sign < 0 }), 'lining', 'hood', { shade: .32, receiveShadow: false });
    detail('hood-face-binding-' + sign, clothSurface((u, v) => {
      const p = hoodPoint(sign, 0, v), q = hoodPoint(sign, .027, v, .026);
      return p.map((n, i) => mix(n, q[i], u));
    }, 6, 104, { reverse: sign > 0 }), 'fabric', 'hood');
    seam('hood-face-topstitch-' + sign, v => hoodPoint(sign, .022, v), 'hood', .0011);
    seam('hood-face-second-stitch-' + sign, v => hoodPoint(sign, .041, v), 'hood', .0007);
    seam('hood-neck-seam-' + sign, u => hoodPoint(sign, u, .006), 'hood', .0012);
  }
  // Close the crown across the two side panels without collapsing a complete
  // grid row into a single apex (which creates unstable normals).
  const crown = (u, v, inset = 0) => {
    const a = hoodPoint(-1, u, 1, inset), b = hoodPoint(1, u, 1, inset);
    return [mix(a[0], b[0], v), mix(a[1], b[1], v) + .012 * Math.sin(v * Math.PI) * Math.sin(u * Math.PI) - inset * .1, mix(a[2], b[2], v)];
  };
  add('hood-crown', 'hood', clothSurface(crown, 72, 24, { uv: (p, u, v) => [mix(1 - u / 2, u / 2, v), hoodV(p)] }), { material: 'fabric' });
  detail('hood-crown-lining', clothSurface((u, v) => crown(u, v, .026), 72, 24, { reverse: true }), 'lining', 'hood', { shade: .32, receiveShadow: false });
  seam('hood-crown-seam', u => crown(u, .5), 'hood', .0012);
  seam('hood-center-seam', v => hoodPoint(1, 1, v), 'hood', .0012);

  const frontAt = (x, y, lift = 0) => {
    const v = THREE.MathUtils.clamp((top - y) / (top - bodyEnd), 0, 1);
    const w = width * (.925 + .105 * smooth(v / .23) - .045 * smooth((v - .68) / .32));
    const u = .5 + Math.asin(THREE.MathUtils.clamp(x / w, -1, 1)) / Math.PI;
    // The body's top edge is curved, so invert its actual vertical interpolation.
    const actualV = THREE.MathUtils.clamp((topAt(Math.sin((u - .5) * Math.PI), true) - y) / (topAt(Math.sin((u - .5) * Math.PI), true) - bodyEnd), 0, 1);
    return body.front(u, actualV, lift)[2];
  };

  // Split kangaroo pockets curve outwards below the hand openings. The upper
  // outer edges are unsealed, with a recessed pocket bag visible behind them.
  for (const sign of [-1, 1]) {
    const pocket = (u, v, inset = 0) => {
      const outer = .225 + .091 * smooth(v / .66);
      const x = sign * mix(.019, outer, u), y = mix(-.225, -.545, v) + .007 * Math.sin(u * Math.PI) * v;
      const bulge = .009 + .013 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI);
      return [x, y, frontAt(x, y, bulge - inset)];
    };
    add('split-pocket-' + sign, 'front', clothSurface(pocket, 52, 44, { reverse: sign < 0, uv: projection('front') }));
    detail('pocket-bag-' + sign, clothSurface((u, v) => pocket(mix(.91, 1, u), v * .68, .004), 8, 32, { reverse: sign > 0 }), 'lining', 'front', { shade: .68 });
    seam('pocket-opening-' + sign, v => pocket(.998, v * .68), 'front', .0019);
    seam('pocket-opening-topstitch-' + sign, v => pocket(.965, v * .68), 'front', .00085);
    seam('pocket-top-' + sign, u => pocket(u, .014), 'front');
    seam('pocket-bottom-' + sign, u => pocket(u, .98), 'front');
    seam('pocket-outer-base-' + sign, v => pocket(.986, mix(.68, .99, v)), 'front');
  }

  // Closed zipper: continuous tapes, two interlocking rows of individual teeth,
  // a slider and a hollow pull. Hardware is kept outside the print texture.
  const zipTop = .45, zipBottom = bottom + .008;
  const zipZ = y => y >= bodyEnd ? frontAt(0, y, .006) : mix(frontAt(0, bodyEnd, .006), .159, (bodyEnd - y) / (bodyEnd - bottom));
  const zipPoint = (sign, u, v) => {
    const y = mix(zipTop, zipBottom, v), x = sign * mix(.002, .0135, u);
    return [x, y, zipZ(y) + .0007 * Math.cos(u * Math.PI)];
  };
  for (const sign of [-1, 1]) {
    detail('zipper-tape-' + sign, clothSurface((u, v) => zipPoint(sign, u, v), 6, 144, { reverse: sign < 0 }), 'fabric', undefined, { shade: .9 });
    seam('zipper-tape-stitch-' + sign, v => zipPoint(sign, .89, v), undefined, .0006);
  }
  const teeth = [];
  for (let i = 0; i < 170; i++) for (const sign of [-1, 1]) {
    const y = mix(zipTop - .012, zipBottom + .007, (i + (sign > 0 ? .5 : 0)) / 170);
    const tooth = new THREE.BoxGeometry(.0045, .0032, .0035);
    tooth.translate(sign * .0028, y, zipZ(y) + .0025); teeth.push(tooth);
  }
  detail('zipper-teeth', mergeGeometries(teeth), 'metal'); teeth.forEach(g => g.dispose());
  const slider = new THREE.BoxGeometry(.014, .022, .007); slider.translate(0, zipTop - .012, zipZ(zipTop) + .006);
  detail('zipper-slider', slider, 'metal');
  const pull = new THREE.TorusGeometry(.007, .0016, 6, 16); pull.scale(.7, 1.8, 1); pull.rotateX(-.18); pull.translate(0, zipTop - .034, zipZ(zipTop) + .011);
  detail('zipper-pull', pull, 'metal');

  for (const sign of [-1, 1]) {
    const eye = hoodPoint(sign, .007, .045);
    const eyelet = new THREE.TorusGeometry(.0065, .0013, 6, 16); eyelet.translate(...eye);
    detail('drawcord-eyelet-' + sign, eyelet, 'metal');
    const cord = [eye, [sign * .074, .35, frontAt(sign * .074, .35, .026)],
      [sign * .089, .21, frontAt(sign * .089, .21, .018)], [sign * .092, .09, frontAt(sign * .092, .09, .013)]];
    detail('hood-drawcord-' + sign, seamGeometry(cord, .0031, 48), 'cord', undefined, { shade: .82 });
    const end = new THREE.CylinderGeometry(.0033, .0033, .028, 10); end.translate(sign * .092, .076, cord[3][2]);
    detail('hood-aglet-' + sign, end, 'metal');
  }
  return meshes;
}
