import * as THREE from 'three';
import { createApparelMeshes } from './garmentApparel';
import { printProjection } from './garmentSurfaces';

let meshes;
beforeEach(() => { meshes = createApparelMeshes('shirt', { sleeveLength: 'short' }); });
afterEach(() => { meshes.forEach(({ geometry }) => geometry.dispose()); });

const named = name => meshes.find(mesh => mesh.name === name);
const bounds = geometry => { geometry.computeBoundingBox(); return geometry.boundingBox; };
const meanNormalZ = (geometry, include) => {
  const { position, normal, uv } = geometry.attributes;
  let sum = 0, count = 0;
  for (let i = 0; i < position.count; i++) if (include(position, uv, i)) { sum += normal.getZ(i); count++; }
  expect(count).toBeGreaterThan(0);
  return sum / count;
};
const hits = (descriptors, origin, direction) => {
  const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  try {
    return new THREE.Raycaster(origin, direction.clone().normalize()).intersectObjects(descriptors.map(({ geometry }) => new THREE.Mesh(geometry, material)));
  } finally { material.dispose(); }
};

test('short shirts retain all editable panels and the clean pocket-free reference front', () => {
  const panels = ['front', 'back', 'leftSleeve', 'rightSleeve'];
  for (const panel of panels) expect(meshes.some(mesh => mesh.panel === panel)).toBe(true);
  expect(new Set(meshes.map(mesh => mesh.name)).size).toBe(meshes.length);
  expect(meshes.some(mesh => /chest-pocket|collar-tip-button|tower-placket|cuff-button/.test(mesh.name))).toBe(false);
  for (const mesh of meshes) {
    expect([...panels, 'trim']).toContain(mesh.panel);
    for (const key of ['position', 'normal', 'uv']) expect(mesh.geometry.attributes[key].array.every(Number.isFinite)).toBe(true);
    if (mesh.panel !== 'trim') {
      expect(mesh.geometry.index).toBeNull();
      expect(mesh.geometry.attributes.uv.array.every(value => value >= -.00001 && value <= 1.00001)).toBe(true);
    }
  }
  for (const side of ['front', 'back']) {
    const geometry = named('body-' + side).geometry;
    const normal = meanNormalZ(geometry, (p, _uv, i) => Math.abs(p.getX(i)) < .16);
    expect(normal * (side === 'front' ? 1 : -1)).toBeGreaterThan(.7);
    const p = geometry.attributes.position, halfWidth = bounds(geometry).max.x;
    let centerHem = Infinity, sideHem = Infinity;
    for (let i = 0; i < p.count; i++) {
      if (Math.abs(p.getX(i)) < .02) centerHem = Math.min(centerHem, p.getY(i));
      if (Math.abs(p.getX(i)) > halfWidth * .94) sideHem = Math.min(sideHem, p.getY(i));
    }
    expect(sideHem - centerHem).toBeGreaterThan(.04);
  }
});

test('short sleeves end above the waist with printable folded hems and front-facing artwork', () => {
  const long = createApparelMeshes('shirt', { sleeveLength: 'long' });
  try {
    for (const side of ['leftSleeve', 'rightSleeve']) {
      const sleeve = named(side + '-cloth'), hem = named(side + '-cuff');
      const longSleeve = long.find(mesh => mesh.name === side + '-cloth');
      expect(bounds(sleeve.geometry).min.y).toBeGreaterThan(bounds(longSleeve.geometry).min.y + .4);
      expect(bounds(hem.geometry).min.y).toBeGreaterThan(0);
      expect(hem.panel).toBe(side);
      expect(hem.material).toBe('fabric');
      expect(meanNormalZ(sleeve.geometry, (_p, uv, i) => Math.abs(uv.getX(i) - .5) < .00001)).toBeGreaterThan(.65);
      const v = hem.geometry.attributes.uv;
      expect(Math.max(...v.array.filter((_value, i) => i % 2 === 1))).toBeCloseTo(1, 5);
      expect(meanNormalZ(hem.geometry, (_p, uv, i) => Math.abs(uv.getX(i) - .5) < .00001)).toBeGreaterThan(.65);
    }
  } finally { long.forEach(({ geometry }) => geometry.dispose()); }
});

test('neckline, shirttail and both short sleeve openings stay hollow', () => {
  const full = meshes.reduce((box, mesh) => box.union(bounds(mesh.geometry)), new THREE.Box3());
  expect(hits(meshes, new THREE.Vector3(0, full.max.y + .1, 0), new THREE.Vector3(0, -1, 0))).toHaveLength(0);
  expect(hits(meshes, new THREE.Vector3(0, full.min.y - .1, 0), new THREE.Vector3(0, 1, 0))).toHaveLength(0);
  for (const side of ['leftSleeve', 'rightSleeve']) {
    const geometry = named(side + '-cuff').geometry, { position, uv } = geometry.attributes;
    const values = Array.from({ length: uv.count }, (_, i) => uv.getY(i));
    const min = Math.min(...values), max = Math.max(...values), centers = [];
    for (const end of [min, max]) {
      const sum = new THREE.Vector3(); let count = 0;
      for (let i = 0; i < position.count; i++) if (Math.abs(uv.getY(i) - end) < .00001) { sum.add(new THREE.Vector3().fromBufferAttribute(position, i)); count++; }
      expect(count).toBeGreaterThan(10); centers.push(sum.divideScalar(count));
    }
    const inward = centers[0].clone().sub(centers[1]).normalize();
    const origin = centers[1].clone().addScaledVector(inward, -.025);
    expect(hits(meshes.filter(mesh => mesh.name.startsWith(side + '-cuff') || mesh.name.startsWith(side + '-hem')), origin, inward)).toHaveLength(0);
  }
});

test('the center back pleat has physical relief below the yoke and releases toward the tail', () => {
  const back = meshes.filter(mesh => mesh.panel === 'back');
  const depth = (x, y) => {
    const intersections = hits(back, new THREE.Vector3(x, y, -1), new THREE.Vector3(0, 0, 1));
    expect(intersections.length).toBeGreaterThan(0);
    return intersections[0].point.z;
  };
  // Compare against nearby fabric to remove the ordinary rounded torso depth.
  const relief = y => depth(0, y) - (depth(-.07, y) + depth(.07, y)) / 2;
  const upper = relief(.20), aboveYoke = relief(.43), nearTail = relief(-.55);
  expect(upper).toBeLessThan(-.007);
  expect(upper).toBeLessThan(aboveYoke - .004);
  expect(upper).toBeLessThan(nearTail - .002);
  expect(named('back-pleat-tack').colorPanel).toBe('back');
  const long = createApparelMeshes('shirt', { sleeveLength: 'long' });
  try { expect(long.some(mesh => mesh.name === 'back-pleat-tack')).toBe(false); }
  finally { long.forEach(({ geometry }) => geometry.dispose()); }
});

test('the back yoke shares its sewn boundary and artwork projection with the short shirt body', () => {
  const body = named('body-back'), yoke = named('back-yoke-panel');
  const project = printProjection('back', .44, .60, -.72);
  const key = (p, i) => [p.getX(i), p.getY(i), p.getZ(i)].map(value => value.toFixed(6)).join(',');
  const bodyPoints = new Set(), p = body.geometry.attributes.position;
  for (let i = 0; i < p.count; i++) bodyPoints.add(key(p, i));
  const shared = new Set(), y = yoke.geometry.attributes.position;
  for (let i = 0; i < y.count; i++) if (bodyPoints.has(key(y, i))) shared.add(key(y, i));
  expect(shared.size).toBeGreaterThan(80);
  for (const mesh of [body, yoke]) {
    expect(mesh.panel).toBe('back');
    const { position, uv } = mesh.geometry.attributes;
    for (let i = 0; i < position.count; i += 97) {
      const expected = project([position.getX(i), position.getY(i)]);
      expect(uv.getX(i)).toBeCloseTo(expected[0], 5); expect(uv.getY(i)).toBeCloseTo(expected[1], 5);
    }
  }
});
