import * as THREE from 'three';
import { createApparelMeshes } from './garmentApparel';
import { printProjection } from './garmentSurfaces';

let meshes;
beforeEach(() => { meshes = createApparelMeshes('shirt', { sleeveLength: 'long' }); });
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
const rayHits = (descriptors, origin, direction) => {
  const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const ray = new THREE.Raycaster(origin, direction.clone().normalize());
  try { return ray.intersectObjects(descriptors.map(({ geometry }) => new THREE.Mesh(geometry, material))); }
  finally { material.dispose(); }
};

test('tailored long shirts keep all editable panels valid and omit the reference-free chest pocket', () => {
  const panels = ['front', 'back', 'leftSleeve', 'rightSleeve'];
  for (const panel of panels) expect(meshes.some(mesh => mesh.panel === panel)).toBe(true);
  expect(new Set(meshes.map(mesh => mesh.name)).size).toBe(meshes.length);
  expect(meshes.some(mesh => /chest-pocket|collar-tip-button/.test(mesh.name))).toBe(false);
  for (const mesh of meshes) {
    expect([...panels, 'trim']).toContain(mesh.panel);
    for (const key of ['position', 'normal', 'uv']) expect(mesh.geometry.attributes[key].array.every(Number.isFinite)).toBe(true);
    if (mesh.panel !== 'trim') {
      expect(mesh.geometry.attributes.uv.array.every(value => value >= -.00001 && value <= 1.00001)).toBe(true);
      expect(mesh.geometry.index).toBeNull();
      expect(mesh.geometry.attributes.position.count % 3).toBe(0);
    }
  }
});

test('both tailored sleeves face outward and center artwork on the front above the cuffs', () => {
  for (const side of ['front', 'back']) {
    const normal = meanNormalZ(named('body-' + side).geometry, (position, _uv, i) => Math.abs(position.getX(i)) < .16);
    expect(normal * (side === 'front' ? 1 : -1)).toBeGreaterThan(.7);
  }
  for (const side of ['leftSleeve', 'rightSleeve']) {
    const sleeve = named(side + '-cloth').geometry;
    expect(meanNormalZ(sleeve, (position, _uv, i) => position.getZ(i) > .08)).toBeGreaterThan(.45);
    expect(meanNormalZ(sleeve, (_position, uv, i) => Math.abs(uv.getX(i) - .5) < .00001)).toBeGreaterThan(.75);
    expect(sleeve.attributes.uv.array.every((value, i) => i % 2 === 0 || value <= .90001)).toBe(true);
    const cuff = named(side + '-cuff');
    expect(cuff.panel).toBe('trim');
    expect(meanNormalZ(cuff.geometry, (position, _uv, i) => position.getZ(i) > .045)).toBeGreaterThan(.4);
  }
});

test('sleeves hang close to the body and the front and back hems curve up at the side seams', () => {
  const bodyBounds = bounds(named('body-front').geometry);
  for (const side of ['leftSleeve', 'rightSleeve']) {
    const box = bounds(named(side + '-cloth').geometry), size = box.getSize(new THREE.Vector3());
    expect(size.y).toBeGreaterThan(size.x * 2.3);
    const cuffCenter = bounds(named(side + '-cuff').geometry).getCenter(new THREE.Vector3());
    expect(Math.abs(cuffCenter.x)).toBeGreaterThan(bodyBounds.max.x);
    expect(Math.abs(cuffCenter.x) - bodyBounds.max.x).toBeLessThan(.20);
  }
  for (const side of ['front', 'back']) {
    const geometry = named('body-' + side).geometry, position = geometry.attributes.position;
    const halfWidth = bounds(geometry).max.x;
    let center = Infinity, edge = Infinity;
    for (let i = 0; i < position.count; i++) {
      if (Math.abs(position.getX(i)) < .025) center = Math.min(center, position.getY(i));
      if (Math.abs(position.getX(i)) > halfWidth * .94) edge = Math.min(edge, position.getY(i));
    }
    expect(edge - center).toBeGreaterThan(.025);
  }
  // Longer back tails must still join the front at each physical side seam.
  for (const sign of [-1, 1]) {
    const seam = side => {
      const p = named('body-' + side).geometry.attributes.position, points = [];
      for (let i = 0; i < p.count; i++) if (p.getX(i) * sign > 0 && Math.abs(p.getZ(i)) < .0000001) points.push([p.getY(i), p.getX(i)]);
      return [...new Map(points.map(point => [point[0].toFixed(7), point])).values()].sort((a, b) => a[0] - b[0]);
    };
    const front = seam('front'), back = seam('back');
    expect(front.length).toBeGreaterThan(20); expect(back.length).toBeGreaterThan(20);
    expect(front[0][0]).toBeCloseTo(back[0][0], 5);
    for (const [y, x] of back) {
      const after = front.findIndex(point => point[0] >= y);
      if (after <= 0) continue;
      const a = front[after - 1], b = front[after], t = (y - a[0]) / (b[0] - a[0]);
      expect(Math.abs(x - (a[1] + (b[1] - a[1]) * t))).toBeLessThan(.0002);
    }
  }
});

test('the collar and lower hem remain hollow and the cuff tubes have no solid end caps', () => {
  const fullBounds = meshes.reduce((box, mesh) => box.union(bounds(mesh.geometry)), new THREE.Box3());
  expect(rayHits(meshes, new THREE.Vector3(0, fullBounds.max.y + .1, 0), new THREE.Vector3(0, -1, 0))).toHaveLength(0);
  expect(rayHits(meshes, new THREE.Vector3(0, fullBounds.min.y - .1, 0), new THREE.Vector3(0, 1, 0))).toHaveLength(0);
  for (const side of ['leftSleeve', 'rightSleeve']) {
    const { position, uv } = named(side + '-cuff').geometry.attributes;
    const low = new THREE.Vector3(), high = new THREE.Vector3();
    let minV = Infinity, maxV = -Infinity, lowCount = 0, highCount = 0;
    for (let i = 0; i < uv.count; i++) { minV = Math.min(minV, uv.getY(i)); maxV = Math.max(maxV, uv.getY(i)); }
    for (let i = 0; i < uv.count; i++) {
      if (Math.abs(uv.getY(i) - minV) < .00001) { low.add(new THREE.Vector3().fromBufferAttribute(position, i)); lowCount++; }
      if (Math.abs(uv.getY(i) - maxV) < .00001) { high.add(new THREE.Vector3().fromBufferAttribute(position, i)); highCount++; }
    }
    expect(lowCount).toBeGreaterThan(10); expect(highCount).toBeGreaterThan(10);
    low.divideScalar(lowCount); high.divideScalar(highCount);
    const direction = low.clone().sub(high).normalize();
    const origin = high.clone().addScaledVector(direction, -.025);
    expect(rayHits(meshes.filter(mesh => mesh.name.startsWith(side + '-cuff')), origin, direction)).toHaveLength(0);
  }
});

test('the sewn back yoke meets the torso and shares its artwork coordinates', () => {
  const body = named('body-back'), yoke = named('back-yoke-panel');
  expect(yoke.panel).toBe('back');
  const project = printProjection('back', .44, .60, -.72);
  const key = (position, i) => [position.getX(i), position.getY(i), position.getZ(i)].map(value => value.toFixed(6)).join(',');
  const bodyPoints = new Set();
  for (let i = 0; i < body.geometry.attributes.position.count; i++) bodyPoints.add(key(body.geometry.attributes.position, i));
  const shared = new Set();
  const position = yoke.geometry.attributes.position;
  for (let i = 0; i < position.count; i++) if (bodyPoints.has(key(position, i))) shared.add(key(position, i));
  expect(shared.size).toBeGreaterThan(80);
  for (const { geometry } of [body, yoke]) {
    const { position: p, uv } = geometry.attributes;
    for (let i = 0; i < p.count; i += 97) {
      const expected = project([p.getX(i), p.getY(i)]);
      expect(uv.getX(i)).toBeCloseTo(expected[0], 5);
      expect(uv.getY(i)).toBeCloseTo(expected[1], 5);
    }
  }
  const frontButtons = meshes.filter(mesh => /^front-button-\d+$/.test(mesh.name));
  expect(frontButtons).toHaveLength(6);
  expect(named('collar-button').material).toBe('button');
  expect(frontButtons.every(mesh => mesh.material === 'button' && mesh.panel === 'trim')).toBe(true);
  for (const side of ['leftSleeve', 'rightSleeve']) expect(named(side + '-cuff-button').material).toBe('button');
});
