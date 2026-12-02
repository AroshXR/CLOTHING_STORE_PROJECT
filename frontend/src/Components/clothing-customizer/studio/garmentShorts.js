import * as THREE from 'three';
import { bell, clothSurface, mix, printProjection, sampleCurve, seamGeometry, smooth, TAU } from './garmentSurfaces';

// Relaxed cotton shorts: one open waist branches into two hollow leg shells.
// The front/back projections stay continuous across the seat, pockets and hems.
export function createShortsMeshes() {
  const meshes = [];
  const add = (name, panel, geometry, extra = {}) => meshes.push({ name, panel, geometry, fabric: 'jersey', ...extra });
  const detail = (name, geometry, material = 'stitch', colorPanel, extra = {}) => add(name, 'trim', geometry, {
    material, colorPanel, castShadow: material !== 'stitch', receiveShadow: material !== 'stitch',
    ...(material === 'stitch' ? { shade: .95 } : {}), ...extra
  });
  const seam = (name, point, panel, radius = .0008, steps = 96) => detail(name, seamGeometry(sampleCurve(point, steps), radius, steps), 'stitch', panel);
  const width = .37, top = .415, bottom = -.33, crotch = .60, hemStart = .96;
  const project = side => printProjection(side, .48, .49, -.345);

  for (const side of ['front', 'back']) for (const sign of [-1, 1]) {
    const front = side === 'front', direction = front ? 1 : -1;
    // u runs left to right on both halves. t runs from the crotch to the side.
    const localU = t => sign > 0 ? t : 1 - t;
    const at = (u, v, inset = 0) => {
      const t = sign > 0 ? u : 1 - u;
      const seatAngle = t * Math.PI / 2, legAngle = (t - .5) * Math.PI;
      const branch = smooth((v - .32) / (crotch - .32));
      const leg = smooth((v - crotch) / (1 - crotch));
      const seatWidth = width + .018 * bell(v, .23, .19) * Math.sin(Math.PI * Math.min(1, v / .5));
      const center = mix(.215, .257, leg), radius = mix(.215, .210, leg);
      const seatEdge = Math.max(0, Math.cos(seatAngle)), legEdge = Math.max(0, Math.cos(legAngle));
      const edge = mix(seatEdge, legEdge, branch);
      const hipDepth = (front ? .164 : .203) + .017 * bell(v, .25, .23);
      const depth = mix(hipDepth * seatEdge, mix(front ? .182 : .199, .177, leg) * legEdge, branch);
      const falling = .012 * (bell(t, .73 - .06 * v, .075) - .72 * bell(t, .83 - .04 * v, .06)) * smooth(v / .22);
      const innerFold = .006 * Math.sin(v * 11 + .5) * bell(t, .2 + .06 * v, .11) * smooth(v / .25);
      const gather = (.0034 * Math.sin(seatAngle * 47) + .0013 * Math.sin(seatAngle * 79)) * bell(v, .035, .10);
      const seatFold = (front ? .004 : .008) * Math.sin(v * 12 + t * 3) * bell(t, .18, .22) * bell(v, .48, .22);
      const drape = .0025 * Math.sin(t * 17 + v * 3) * Math.sin(v * Math.PI);
      const fold = (falling + innerFold + gather + seatFold + drape) * smooth(v / .03);
      const outerWidth = mix(width, .467, v) + .004 * Math.sin(v * Math.PI);
      const outerCorrection = outerWidth - mix(seatWidth, center + radius, branch);
      const x = sign * (mix(seatWidth * Math.sin(seatAngle), center + radius * Math.sin(legAngle), branch)
        + outerCorrection * Math.sin(seatAngle) + Math.sin(legAngle) * legEdge * fold * branch
        - mix(Math.sin(seatAngle), Math.sin(legAngle), branch) * inset);
      const waistY = top - direction * .018 * seatEdge + .003 * Math.cos(seatAngle * 2);
      const hemY = bottom + .004 * Math.sin(t * 5 + sign * .35) + .003 * Math.cos(legAngle * 2);
      const y = mix(top, hemY, v) + (waistY - top) * (1 - smooth(v / .35));
      return [x, y, direction * (depth + fold * edge - inset * edge)];
    };
    const prefix = 'shorts-' + sign + '-' + side;
    add(prefix, side, clothSurface((u, v) => at(u, v * hemStart), 72, 96, { reverse: !front, uv: project(side) }));
    add(prefix + '-hem', side, clothSurface((u, v) => at(u, mix(hemStart, 1, v)), 72, 8, { reverse: !front, uv: project(side) }));
    detail(prefix + '-inner-hem', clothSurface((u, v) => at(u, mix(.925, 1, v), .0045), 72, 12, { reverse: front }), 'lining', side, { shade: .7 });
    detail(prefix + '-hem-fold', clothSurface((u, v) => {
      const outer = at(u, 1), inner = at(u, 1, .0045);
      return outer.map((value, i) => mix(value, inner[i], v));
    }, 72, 3, { reverse: !front }), 'fabric', side);
    for (const v of [.965, .979]) seam(prefix + '-hem-stitch-' + v, u => at(u, v, -.0008), side, .00065);

    // Front and back share the side seam and the curved center/inseam boundary.
    if (front) {
      seam('shorts-side-seam-' + sign, v => at(localU(1), v, -.0009), side);
      seam('shorts-inseam-' + sign, v => at(localU(0), mix(crotch, 1, v), -.0008), side, .0007);
      // Recessed side-pocket mouth, edged with fabric welts and topstitching.
      const pocket = (u, v, inset = -.0014) => at(localU(mix(.77, .845, v) + (u - .5) * .027), mix(.055, .34, v), inset);
      detail('shorts-pocket-opening-' + sign, clothSurface(pocket, 6, 40, { reverse: sign < 0 }), 'lining', side, { shade: .52, castShadow: false });
      for (const edge of [0, 1]) {
        add('shorts-pocket-welt-' + sign + '-' + edge, 'front', clothSurface((u, v) => pocket(edge + (u - .5) * .23, v, -.0024), 4, 40, { reverse: sign < 0, uv: project('front') }));
        seam('shorts-pocket-stitch-' + sign + '-' + edge, v => pocket(edge + (edge ? .14 : -.14), v, -.003), 'front', .00065);
      }
      for (const v of [0, 1]) seam('shorts-pocket-bartack-' + sign + '-' + v, u => pocket(u, v, -.003), 'front', .001);
    }
    if (sign > 0) seam('shorts-center-seam-' + side, v => at(0, v * crotch, -.0008), side, .0007);
  }

  const waistAt = (u, v, inset = 0) => {
    const a = u * TAU, c = Math.cos(a);
    const gather = (.0021 * Math.sin(a * 76) + .0008 * Math.sin(a * 113)) * Math.sin(v * Math.PI);
    // Match the upper shell exactly along the lower sewn edge.
    const depth = (c >= 0 ? .164 : .203) + .017 * bell(0, .25, .23);
    return [(width + gather - inset) * Math.sin(a), mix(.485, top, v) - .018 * c + .003 * Math.cos(a * 2), (depth + gather - inset) * c];
  };
  add('elastic-waistband', 'trim', clothSurface(waistAt, 320, 20, { wrap: true }), { material: 'rib', fabric: 'rib' });
  detail('waistband-inside', clothSurface((u, v) => waistAt(u, v, .005), 320, 20, { wrap: true, reverse: true }), 'lining', undefined, { fabric: 'rib', shade: .66 });
  for (const edge of [0, 1]) detail('waistband-fold-' + edge, clothSurface((u, v) => {
    const outer = waistAt(u, edge), inner = waistAt(u, edge, .005);
    return outer.map((value, i) => mix(value, inner[i], v));
  }, 320, 3, { wrap: true, reverse: edge === 0 }), 'rib', undefined, { fabric: 'rib' });
  for (const v of [.12, .88]) seam('waistband-topstitch-' + v, u => waistAt(u, v, -.001), undefined, .0007, 640);

  for (const sign of [-1, 1]) {
    const anchor = waistAt((sign > 0 ? .009 : .991), .43, -.002);
    const eyelet = new THREE.TorusGeometry(.0054, .0011, 6, 18);
    eyelet.translate(...anchor); detail('drawcord-eyelet-' + sign, eyelet, 'stitch');
    const path = new THREE.CatmullRomCurve3([
      new THREE.Vector3(...anchor), new THREE.Vector3(sign * .024, .365, .202),
      new THREE.Vector3(sign * .034, .175, .219), new THREE.Vector3(sign * .044, sign > 0 ? -.025 : -.06, .205)
    ]);
    const tapeAt = (u, v, back = false) => {
      const p = path.getPoint(v), twist = .16 * Math.sin(v * 7 + sign);
      const across = (u - .5) * .013;
      p.x += across * Math.cos(twist); p.z += across * Math.sin(twist) + (back ? -.002 : 0);
      return p.toArray();
    };
    for (const back of [false, true]) detail('flat-drawcord-' + sign + (back ? '-back' : ''), clothSurface((u, v) => tapeAt(u, v, back), 4, 72, { reverse: back }), 'cord', undefined, { fabric: 'woven' });
    for (const u of [0, 1]) detail('drawcord-edge-' + sign + '-' + u, clothSurface((v, depth) => {
      const f = tapeAt(u, v), b = tapeAt(u, v, true);
      return f.map((value, i) => mix(value, b[i], depth));
    }, 72, 2), 'cord', undefined, { fabric: 'woven' });
    detail('drawcord-tip-' + sign, clothSurface((u, v) => tapeAt(u, mix(.965, 1, v)), 4, 5), 'button', undefined, { shade: .92 });
    for (const u of [.14, .86]) seam('drawcord-stitch-' + sign + '-' + u, v => { const p = tapeAt(u, v); p[2] += .0005; return p; }, undefined, .00035);
  }
  return meshes;
}
