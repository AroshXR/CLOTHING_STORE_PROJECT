import * as THREE from 'three';

const TAU = Math.PI * 2;
const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
const wrappedAngle = angle => Math.atan2(Math.sin(angle), Math.cos(angle));
const vector = point => new THREE.Vector3(...point);

// Both shells and their flat print guides consume these very same vertices and
// UVs. Detail meshes are deliberately separate from the printable shell.
function surface(sample, columns, rows, { reverse = false, project } = {}) {
  const positions = [], uvs = [], indices = [];
  for (let row = 0; row <= rows; row++) {
    for (let column = 0; column <= columns; column++) {
      const u = column / columns, v = row / rows, point = sample(u, v);
      positions.push(...point);
      uvs.push(...(project ? project(point, u, v) : [u, v]));
    }
  }
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const a = row * (columns + 1) + column, b = a + 1, c = a + columns + 1, d = c + 1;
      indices.push(...(reverse ? [a, c, b, b, c, d] : [a, b, c, b, d, c]));
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const result = geometry.toNonIndexed(); geometry.dispose();
  return result;
}

function mergeGeometries(geometries) {
  const positions = [], normals = [], uvs = [];
  for (const source of geometries) {
    const geometry = source.index ? source.toNonIndexed() : source;
    positions.push(...geometry.attributes.position.array);
    normals.push(...geometry.attributes.normal.array);
    uvs.push(...geometry.attributes.uv.array);
    if (geometry !== source) geometry.dispose();
    source.dispose();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return geometry;
}

function pathGeometry(sample, { segments = 96, radius = .0015, closed = false } = {}) {
  const points = Array.from({ length: segments + 1 }, (_, i) => vector(sample(i / segments)));
  const curve = new THREE.CatmullRomCurve3(points, closed, 'centripetal');
  return new THREE.TubeGeometry(curve, segments, radius, 5, closed);
}

// Actual short thread segments catch light independently; keeping all of a
// stitch row in one geometry avoids hundreds of small draw calls.
function stitchedPath(sample, { segments = 128, radius = .0008, closed = false } = {}) {
  const points = Array.from({ length: segments + 1 }, (_, i) => vector(sample(i / segments)));
  const curve = new THREE.CatmullRomCurve3(points, closed, 'centripetal');
  const length = curve.getLength(), count = Math.max(8, Math.round(length / .009));
  const pieces = [];
  for (let i = 0; i < count; i++) {
    const begin = i / count, end = (i + .63) / count;
    const a = curve.getPointAt(begin), b = curve.getPointAt(end);
    pieces.push(new THREE.TubeGeometry(new THREE.LineCurve3(a, b), 1, radius, 4, false));
  }
  return mergeGeometries(pieces);
}

function capPoint(phi, v, inset = 0) {
  const theta = .0008 + clamp(v) * (Math.PI / 2 - .0008);
  const sine = Math.sin(theta), cosine = Math.cos(theta);
  const front = Math.cos(phi) >= 0;
  const backAngle = Math.abs(wrappedAngle(phi - Math.PI));
  const backOpening = backAngle < .37 ? .115 * Math.cos(backAngle / .37 * Math.PI / 2) : 0;
  const hem = -.13 + backOpening, top = .455;
  const crease = Math.pow(.5 + .5 * Math.cos(phi * 6), 18) * .0016 * Math.sin(Math.PI * v);
  const wrinkles = (.0023 * Math.sin(phi * 17 + v * 8) + .0013 * Math.sin(phi * 29 - v * 13))
    * Math.pow(v, 2) * Math.sin(Math.PI * v);
  const radial = wrinkles - crease - inset;
  const x = (.428 * Math.pow(sine, .88) + radial) * Math.sin(phi);
  const z = ((front ? .442 : .392) * Math.pow(sine, front ? .76 : .91) + radial) * Math.cos(phi);
  const y = hem + (top - hem) * Math.pow(cosine, 1.04) - inset * .4;
  return [x, y, z];
}

function capNormal(phi, v) {
  const point = capPoint(phi, v);
  return new THREE.Vector3(point[0] / (.428 ** 2), (point[1] + .13) / (.585 ** 2), point[2] / (.43 ** 2)).normalize();
}

function capBill(s, t, underside = false) {
  const side = s * 2 - 1, square = side * side;
  const attachment = capPoint(Math.asin(.985 * side), 1);
  const attachX = attachment[0], frontX = .483 * side;
  const attachZ = attachment[2];
  const frontZ = .39 + .405 * Math.sqrt(Math.max(0, 1 - square));
  const x = THREE.MathUtils.lerp(attachX, frontX, t);
  const z = THREE.MathUtils.lerp(attachZ, frontZ, t);
  const y = attachment[1] - (.079 * square + .025) * t + .012 * Math.sin(Math.PI * t) * (1 - square)
    - (underside ? .008 : 0);
  return [x, y, z];
}

function bucketPoint(phi, t, inset = 0) {
  const radius = .326 + .075 * Math.pow(t, .83) + .006 * Math.sin(Math.PI * t);
  const folds = (.0027 * Math.sin(11 * phi + t * 5) + .0018 * Math.sin(23 * phi - t * 9)
    + .0031 * Math.sin(5 * phi + .6)) * (.3 + .7 * t) * Math.sin(Math.PI * (.08 + .84 * t));
  const topSoftening = .003 * Math.sin(phi * 3) * Math.pow(1 - t, 4);
  const x = (radius + folds - inset) * Math.sin(phi);
  const z = (radius * .96 + folds - inset) * Math.cos(phi);
  const y = .292 - .403 * t + topSoftening - inset * .2;
  return [x, y, z];
}

function bucketBrim(phi, t, underside = false) {
  const inner = bucketPoint(phi, 1);
  const radius = .403 + .191 * t;
  const wave = (.012 * Math.sin(phi * 3 + .4) + .006 * Math.sin(phi * 7 - .5)) * t * t;
  const x = radius * Math.sin(phi);
  const z = radius * .96 * Math.cos(phi);
  const y = inner[1] - .106 * t + .012 * Math.sin(Math.PI * t) + .012 * Math.pow(t, 7)
    + wave - (underside ? .0055 : 0);
  return [x, y, z];
}

export function createHatMeshes(type) {
  if (type !== 'cap' && type !== 'bucket-hat') return [];
  const meshes = [];
  const add = (name, panel, geometry, material, extra = {}) => meshes.push({ name, panel, geometry, ...(material ? { material } : {}), ...extra });
  const detail = (name, geometry, material = 'stitch', colorPanel) => add(name, 'trim', geometry, material, { colorPanel });
  const cap = type === 'cap';
  const crownPoint = cap ? capPoint : bucketPoint;
  const halfWidth = cap ? .432 : .414;
  const top = cap ? .455 : .297, bottom = cap ? -.131 : -.114;
  const bandStart = cap ? .87 : .73;
  for (const side of ['front', 'back']) {
    const start = side === 'front' ? -Math.PI / 2 : Math.PI / 2;
    add(type + '-crown-' + side, side,
      surface((u, v) => crownPoint(start + u * Math.PI, v * bandStart), 72, cap ? 48 : 40, {
        reverse: true,
        project: point => [clamp(side === 'back' ? 1 - (point[0] + halfWidth) / (halfWidth * 2)
          : (point[0] + halfWidth) / (halfWidth * 2)), clamp((top - point[1]) / (top - bottom))]
      }));
  }
  detail(type + '-inner-crown', surface((u, v) => crownPoint(u * TAU, .025 + v * .975, .006), 96, 32), 'lining');

  if (cap) {
    // A bill is a broad forward-only sewn crescent, with its own thin underside
    // and a cupped cross-section rather than a circular disk around the crown.
    add('cap-bill-upper', 'brim', surface(capBill, 72, 24, { reverse: true,
      project: ([x, _y, z]) => [clamp(.5 + x / .98), clamp((z - .06) / .735)] }), 'fabric');
    detail('cap-bill-under', surface((u, v) => capBill(u, v, true), 72, 24), 'lining', 'brim');
    detail('cap-bill-edge', surface((u, v) => {
      const point = capBill(u, 1); return [point[0], point[1] - .008 * v, point[2]];
    }, 72, 2), 'fabric', 'brim');
    for (let row = 0; row < 7; row++) {
      const t = .26 + row * .105;
      detail('cap-bill-stitch-' + row, stitchedPath(u => {
        const p = capBill(u, t); return [p[0], p[1] + .0018, p[2]];
      }, { segments: 128, radius: .00075 }), 'stitch', 'brim');
    }
    for (let seam = 0; seam < 6; seam++) {
      const phi = seam * Math.PI / 3;
      for (const sign of [-1, 1]) detail('cap-panel-stitch-' + seam + '-' + sign, stitchedPath(v => {
        const p = capPoint(phi + sign * .011, .035 + v * .825), n = capNormal(phi, .035 + v * .825);
        return vector(p).addScaledVector(n, .0015).toArray();
      }, { segments: 96, radius: .00075 }));
      // The narrow sewn ridge between adjacent crown panels remains the
      // chosen garment colour, with two rows of topstitching alongside it.
      detail('cap-panel-seam-' + seam, pathGeometry(v => {
        const p = capPoint(phi, .025 + v * .84), n = capNormal(phi, .025 + v * .84);
        return vector(p).addScaledVector(n, .0008).toArray();
      }, { segments: 64, radius: .0012 }), 'fabric');
    }
    add('cap-bottom-binding', 'band', surface((u, v) => {
      const phi = (u - .5) * TAU, p = capPoint(phi, bandStart + v * (1 - bandStart));
      const n = capNormal(phi, .985); return vector(p).addScaledVector(n, .001).toArray();
    }, 120, 3, { reverse: true }), 'fabric');
    detail('cap-bottom-stitch', stitchedPath(u => {
      const phi = u * TAU, p = capPoint(phi, .972), n = capNormal(phi, .972);
      return vector(p).addScaledVector(n, .0019).toArray();
    }, { segments: 160, closed: true }), 'stitch', 'band');
    const button = new THREE.SphereGeometry(.027, 24, 12);
    button.scale(1, .48, 1); button.translate(0, .461, 0);
    detail('cap-covered-top-button', button, 'button');
    for (let eyelet = 0; eyelet < 6; eyelet++) {
      const phi = (eyelet + .5) * Math.PI / 3, v = .48;
      const normal = capNormal(phi, v), p = vector(capPoint(phi, v)).addScaledVector(normal, .002);
      const rotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
      const ring = new THREE.TorusGeometry(.0085, .0019, 7, 18);
      ring.applyQuaternion(rotation); ring.translate(...p.toArray());
      detail('cap-embroidered-eyelet-' + eyelet, ring, 'stitch');
      const hole = new THREE.CircleGeometry(.0064, 18);
      hole.applyQuaternion(rotation); hole.translate(...p.clone().addScaledVector(normal, -.0006).toArray());
      detail('cap-eyelet-recess-' + eyelet, hole, 'lining');
    }
    // Back panels stop at a raised half-oval opening. A separate fabric strap
    // bridges the opening at head-band level.
    detail('cap-adjustment-strap', surface((u, v) => {
      const phi = Math.PI - .37 + .74 * u;
      return [.397 * Math.sin(phi), -.128 + .033 * v, .397 * Math.cos(phi)];
    }, 32, 4), 'fabric', 'band');
    const keeper = new THREE.BoxGeometry(.011, .039, .012);
    keeper.translate(-.092, -.111, -.387);
    detail('cap-strap-keeper', keeper, 'button');
    return meshes;
  }

  // The softly rounded top closes the tapered crown. The visible outer shell
  // joins a thin inner shell rather than the solid cylinder used by a proxy.
  detail('bucket-soft-top', surface((u, v) => {
    const phi = u * TAU, r = .0001 + .326 * v;
    const rim = bucketPoint(phi, 0), softness = .012 * (1 - v * v);
    return [r * Math.sin(phi), .292 + softness + (rim[1] - .292) * Math.pow(v, 3), r * .96 * Math.cos(phi)];
  }, 96, 24, { reverse: true }), 'fabric');
  detail('bucket-top-bound-seam', pathGeometry(u => bucketPoint(u * TAU, .006),
    { segments: 128, radius: .0018, closed: true }), 'fabric');
  detail('bucket-top-stitch', stitchedPath(u => {
    const phi = u * TAU, p = bucketPoint(phi, .019);
    return [p[0] * 1.003, p[1], p[2] * 1.003];
  }, { segments: 160, closed: true }));
  add('bucket-lower-band', 'band', surface((u, v) => {
    const p = bucketPoint((u - .5) * TAU, bandStart + (1 - bandStart) * v);
    return [p[0] * 1.0025, p[1], p[2] * 1.0025];
  }, 120, 10, { reverse: true }), 'fabric');
  for (const bandT of [.735, .963]) detail('bucket-band-stitch-' + bandT, stitchedPath(u => {
    const p = bucketPoint(u * TAU, bandT);
    return [p[0] * 1.005, p[1], p[2] * 1.005];
  }, { segments: 160, closed: true }), 'stitch', 'band');
  add('bucket-brim-upper', 'brim', surface((u, v) => bucketBrim(u * TAU, v), 144, 24, { reverse: true,
    project: ([x, _y, z]) => [clamp(.5 + x / 1.2), clamp(.5 + z / 1.2)] }), 'fabric');
  detail('bucket-brim-under', surface((u, v) => bucketBrim(u * TAU, v, true), 144, 24), 'lining', 'brim');
  detail('bucket-brim-binding', pathGeometry(u => bucketBrim(u * TAU, 1),
    { segments: 160, radius: .0032, closed: true }), 'fabric', 'brim');
  for (let row = 0; row < 6; row++) {
    const t = .16 + row * .157;
    detail('bucket-brim-stitch-' + row, stitchedPath(u => {
      const p = bucketBrim(u * TAU, t);
      return [p[0], p[1] + .0017, p[2]];
    }, { segments: 192, closed: true, radius: .0008 }), 'stitch', 'brim');
  }
  for (let seam = 0; seam < 4; seam++) detail('bucket-crown-seam-' + seam, stitchedPath(v => {
    const phi = Math.PI / 4 + seam * Math.PI / 2, p = bucketPoint(phi, .04 + .68 * v);
    return [p[0] * 1.004, p[1], p[2] * 1.004];
  }, { segments: 64, radius: .00075 }));
  return meshes;
}
