import * as THREE from 'three';
import { createApparelMeshes } from './garmentApparel';
import { printProjection } from './garmentSurfaces';

let meshes;
beforeEach(() => { meshes = createApparelMeshes('shorts'); });
afterEach(() => { meshes.forEach(({ geometry }) => geometry.dispose()); });
const named = name => meshes.find(mesh => mesh.name === name);
const bounds = geometry => { geometry.computeBoundingBox(); return geometry.boundingBox; };
const hits = (parts, origin, direction, far = Infinity) => {
  const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  try {
    return new THREE.Raycaster(new THREE.Vector3(...origin), new THREE.Vector3(...direction), 0, far)
      .intersectObjects(parts.map(({ geometry }) => new THREE.Mesh(geometry, material)));
  } finally { material.dispose(); }
};

test('shorts have the relaxed reference proportions and valid editable front/back fabric', () => {
  const box = meshes.reduce((result, mesh) => result.union(bounds(mesh.geometry)), new THREE.Box3());
  const size = box.getSize(new THREE.Vector3());
  expect(size.x / size.y).toBeGreaterThan(1);
  expect(size.x / size.y).toBeLessThan(1.2);
  expect(new Set(meshes.map(mesh => mesh.name)).size).toBe(meshes.length);
  for (const mesh of meshes) {
    for (const attribute of ['position', 'normal', 'uv']) expect(mesh.geometry.attributes[attribute].array.every(Number.isFinite)).toBe(true);
    expect(['front', 'back', 'trim']).toContain(mesh.panel);
    if (mesh.panel !== 'trim') {
      expect(mesh.geometry.index).toBeNull();
      const project = printProjection(mesh.panel, .48, .49, -.345);
      const { position, uv, normal } = mesh.geometry.attributes;
      for (let i = 0; i < position.count; i += 197) {
        const expected = project([position.getX(i), position.getY(i)]);
        expect(uv.getX(i)).toBeCloseTo(expected[0], 5);
        expect(uv.getY(i)).toBeCloseTo(expected[1], 5);
      }
      if (/^shorts-[-1]+-(front|back)$/.test(mesh.name)) {
        let sum = 0, count = 0;
        for (let i = 0; i < position.count; i++) if (Math.abs(position.getZ(i)) > .1) { sum += normal.getZ(i); count++; }
        expect(sum / count * (mesh.panel === 'front' ? 1 : -1)).toBeGreaterThan(.5);
      }
    }
  }
});

test('waist and both leg hems have visible thickness without capped openings', () => {
  const waist = meshes.filter(mesh => /waistband/.test(mesh.name));
  expect(hits(waist, [0, .65, 0], [0, -1, 0])).toHaveLength(0);
  expect(named('waistband-inside').material).toBe('lining');
  for (const sign of [-1, 1]) {
    const hem = meshes.filter(mesh => mesh.name.includes('shorts-' + sign + '-') && /hem/.test(mesh.name));
    expect(hits(hem, [sign * .257, -.42, 0], [0, 1, 0], .16)).toHaveLength(0);
    expect(hem.filter(mesh => mesh.name.includes('inner-hem'))).toHaveLength(2);
    expect(hem.filter(mesh => mesh.name.endsWith('hem-fold'))).toHaveLength(2);
  }
  // Below the crotch the legs separate; above it the front and seat are sewn.
  expect(hits(meshes, [0, -.25, 1], [0, 0, -1])).toHaveLength(0);
  expect(hits(meshes.filter(mesh => mesh.panel === 'back'), [0, .18, -1], [0, 0, 1]).length).toBeGreaterThan(0);
});

test('the waist joins the body and both front/back inseams meet without gaps', () => {
  const key = (p, i) => [p.getX(i), p.getY(i), p.getZ(i)].map(value => Math.round(value * 1e5) / 1e5).join(',');
  for (const sign of [-1, 1]) {
    const front = named('shorts-' + sign + '-front').geometry.attributes.position;
    const back = named('shorts-' + sign + '-back').geometry.attributes.position;
    const frontBoundary = new Set();
    for (let i = 0; i < front.count; i++) if (Math.abs(front.getZ(i)) < .000001) frontBoundary.add(key(front, i));
    let shared = new Set();
    for (let i = 0; i < back.count; i++) if (frontBoundary.has(key(back, i))) shared.add(key(back, i));
    expect(shared.size).toBeGreaterThan(100);
  }
  const waist = bounds(named('elastic-waistband').geometry);
  for (const side of ['front', 'back']) {
    const body = bounds(named('shorts-1-' + side).geometry);
    expect(body.max.y).toBeGreaterThan(waist.min.y);
    expect(body.max.y).toBeLessThan(waist.max.y);
  }
});

test('long flat drawstrings, recessed side pockets and a clean fly-free front match the references', () => {
  for (const sign of [-1, 1]) {
    const cord = named('flat-drawcord-' + sign);
    expect(bounds(cord.geometry).getSize(new THREE.Vector3()).y).toBeGreaterThan(.45);
    expect(cord.material).toBe('cord');
    expect(named('drawcord-eyelet-' + sign)).toBeDefined();
    expect(named('drawcord-tip-' + sign)).toBeDefined();
    expect(named('shorts-pocket-opening-' + sign).material).toBe('lining');
    expect(named('shorts-pocket-welt-' + sign + '-0').panel).toBe('front');
    expect(named('shorts-pocket-welt-' + sign + '-1').panel).toBe('front');
  }
  expect(meshes.some(mesh => /fly|back-pocket/.test(mesh.name))).toBe(false);
});
