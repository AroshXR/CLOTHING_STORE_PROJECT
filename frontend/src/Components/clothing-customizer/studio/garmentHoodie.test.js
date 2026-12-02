import * as THREE from 'three';
import { createHoodieMeshes } from './garmentHoodie';
import { printProjection } from './garmentSurfaces';

let meshes;
beforeEach(() => { meshes = createHoodieMeshes(); });
afterEach(() => { meshes.forEach(({ geometry }) => geometry.dispose()); });

const bounds = geometry => { geometry.computeBoundingBox(); return geometry.boundingBox; };
const named = name => meshes.find(mesh => mesh.name === name);
const points = geometry => {
  const p = geometry.attributes.position;
  return Array.from({ length: p.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(p, i));
};
const meanNormalZ = (geometry, include) => {
  const { position, normal } = geometry.attributes;
  let sum = 0, count = 0;
  for (let i = 0; i < position.count; i++) if (include(position, i)) { sum += normal.getZ(i); count++; }
  expect(count).toBeGreaterThan(0);
  return sum / count;
};
const rayHits = (descriptors, origin, direction) => {
  const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const ray = new THREE.Raycaster(new THREE.Vector3(...origin), new THREE.Vector3(...direction).normalize());
  try {
    return ray.intersectObjects(descriptors.map(({ geometry }) => new THREE.Mesh(geometry, material))).sort((a, b) => a.distance - b.distance);
  } finally { material.dispose(); }
};

test('hoodie exposes valid printable panels and finite cloth normals and coordinates', () => {
  const printable = ['front', 'back', 'leftSleeve', 'rightSleeve', 'hood'];
  expect(new Set(meshes.map(mesh => mesh.name)).size).toBe(meshes.length);
  for (const panel of printable) expect(meshes.some(mesh => mesh.panel === panel)).toBe(true);
  for (const mesh of meshes) {
    expect([...printable, 'trim']).toContain(mesh.panel);
    for (const attribute of ['position', 'normal', 'uv']) {
      expect(mesh.geometry.attributes[attribute].array.every(Number.isFinite)).toBe(true);
    }
    expect(mesh.geometry.attributes.uv.array.every(value => value >= -.00001 && value <= 1.00001)).toBe(true);
    if (mesh.panel !== 'trim') {
      expect(mesh.geometry.index).toBeNull();
      expect(mesh.geometry.attributes.position.count % 3).toBe(0);
    }
  }
});

test('the outer hood has continuous artwork coordinates across its sewn back seam', () => {
  const halves = [-1, 1].map(sign => named('hood-shell-' + sign));
  expect(named('hood-crown').panel).toBe('hood');
  const seamCoordinates = halves.map(mesh => {
    expect(mesh.panel).toBe('hood');
    const { position, uv } = mesh.geometry.attributes, seam = new Map();
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
      if (Math.abs(x) > .000001 || y <= .6 || y >= 1.02) continue;
      expect(uv.getX(i)).toBeCloseTo(.5, 5);
      expect(z).toBeLessThan(0);
      seam.set(y.toFixed(6) + ':' + z.toFixed(6), uv.getY(i));
    }
    expect(seam.size).toBeGreaterThan(25);
    return seam;
  });
  expect(seamCoordinates[0].size).toBe(seamCoordinates[1].size);
  for (const [position, v] of seamCoordinates[0]) {
    expect(seamCoordinates[1].has(position)).toBe(true);
    expect(seamCoordinates[1].get(position)).toBeCloseTo(v, 5);
  }
  // The lining is kept out of the artwork map but follows the hood's colour.
  for (const sign of [-1, 1]) expect(named('hood-lining-' + sign)).toMatchObject({ panel: 'trim', colorPanel: 'hood' });
});

test('body and both sleeves face outward while sleeve artwork stops before the rib cuffs', () => {
  for (const side of ['front', 'back']) {
    const normal = meanNormalZ(named('body-' + side).geometry, (p, i) => Math.abs(p.getX(i)) < .18);
    expect(normal * (side === 'front' ? 1 : -1)).toBeGreaterThan(.7);
  }
  for (const side of ['leftSleeve', 'rightSleeve']) {
    const cloth = named(side + '-cloth');
    expect(meanNormalZ(cloth.geometry, (p, i) => p.getZ(i) > .10)).toBeGreaterThan(.45);
    expect(cloth.geometry.attributes.uv.array.every((value, i) => i % 2 === 0 || value <= .89501)).toBe(true);
    // The editor places graphics at U=.5, so that line must face the customer
    // rather than wrapping a centered graphic onto the back of either sleeve.
    const { position, uv } = cloth.geometry.attributes;
    const midline = Array.from({ length: position.count }, (_, i) => i).filter(i => Math.abs(uv.getX(i) - .5) < .00001);
    expect(midline.length).toBeGreaterThan(0);
    expect(midline.every(i => position.getZ(i) > .075)).toBe(true);
    expect(meanNormalZ(cloth.geometry, (_p, i) => Math.abs(uv.getX(i) - .5) < .00001)).toBeGreaterThan(.75);
    const cuff = named(side + '-cuff');
    expect(cuff.panel).toBe('trim');
    expect(cuff.material).toBe('rib');
    expect(meanNormalZ(cuff.geometry, (p, i) => p.getZ(i) > .10)).toBeGreaterThan(.45);
  }
});

test('hood has an open face and closed crown while hem and cuffs stay hollow', () => {
  const hood = meshes.filter(mesh => /^hood-(shell|lining|face-binding)-/.test(mesh.name));
  const hits = rayHits(hood, [.015, .80, 1], [0, 0, -1]);
  expect(hits.length).toBeGreaterThan(0);
  // Looking through the face opening reaches the back of the hood first.
  expect(hits[0].point.z).toBeLessThan(0);
  expect(Math.max(...hood.map(mesh => bounds(mesh.geometry).max.y))).toBeGreaterThan(1);
  // Rays above the central crown must strike cloth, rather than enter the hood
  // through an unsewn gap between its two side panels.
  for (const x of [-.015, .015]) {
    const crownHits = rayHits([named('hood-crown')], [x, 2, .05], [0, -1, 0]);
    expect(crownHits.length).toBeGreaterThan(0);
    expect(crownHits[0].point.y).toBeGreaterThan(1.05);
    expect(crownHits[0].face.normal.y).toBeGreaterThan(.5);
  }

  const hem = meshes.filter(mesh => /^hem-fold-/.test(mesh.name));
  expect(hem).toHaveLength(2);
  expect(rayHits(hem, [0, -1, 0], [0, 1, 0])).toHaveLength(0);
  const rimPoints = hem.flatMap(mesh => points(mesh.geometry));
  expect(rimPoints.every(p => Math.abs(p.x) > .27 || Math.abs(p.z) > .09)).toBe(true);
  expect(meshes.filter(mesh => /^hem-inner-/.test(mesh.name)).every(mesh => mesh.material === 'lining')).toBe(true);

  for (const side of ['leftSleeve', 'rightSleeve']) {
    const rim = named(side + '-cuff-fold').geometry;
    const ring = points(rim), center = ring.reduce((sum, p) => sum.add(p), new THREE.Vector3()).divideScalar(ring.length);
    expect(Math.min(...ring.map(p => p.distanceTo(center)))).toBeGreaterThan(.05);
    expect(Math.max(...ring.map(p => p.distanceTo(center)))).toBeLessThan(.095);
    expect(named(side + '-cuff-inside').material).toBe('lining');
  }
});

test('zipper runs down the center from the neckline through the lower rib band', () => {
  const teeth = named('zipper-teeth');
  const box = bounds(teeth.geometry);
  const hemBottom = Math.min(...meshes.filter(mesh => /^hoodie-hem-band-/.test(mesh.name)).map(mesh => bounds(mesh.geometry).min.y));
  expect(teeth.panel).toBe('trim');
  expect(teeth.material).toBe('metal');
  expect(box.max.y).toBeGreaterThan(.42);
  expect(box.min.y).toBeLessThan(hemBottom + .03);
  expect(box.min.x).toBeLessThan(0);
  expect(box.max.x).toBeGreaterThan(0);
  expect(Math.max(Math.abs(box.min.x), Math.abs(box.max.x))).toBeLessThan(.012);
  expect(box.min.z).toBeGreaterThan(.14);
});

test('split pockets leave a zipper gap and align their artwork with the body', () => {
  const pockets = meshes.filter(mesh => mesh.name.startsWith('split-pocket-'));
  expect(pockets).toHaveLength(2);
  const boxes = pockets.map(mesh => bounds(mesh.geometry)).sort((a, b) => a.min.x - b.min.x);
  expect(boxes[0].max.x).toBeLessThan(-.015);
  expect(boxes[1].min.x).toBeGreaterThan(.015);
  expect(boxes[1].min.x - boxes[0].max.x).toBeGreaterThan(.03);
  const project = printProjection('front', .405, .51, -.695);
  for (const mesh of [...pockets, named('body-front')]) {
    expect(mesh.panel).toBe('front');
    const { position, uv } = mesh.geometry.attributes;
    for (let i = 0; i < position.count; i += 97) {
      const expected = project([position.getX(i), position.getY(i)]);
      expect(uv.getX(i)).toBeCloseTo(expected[0], 5);
      expect(uv.getY(i)).toBeCloseTo(expected[1], 5);
    }
  }
});
