import * as THREE from 'three';
import { createApparelMeshes } from './garmentApparel';

const dispose = meshes => meshes.forEach(mesh => mesh.geometry.dispose());
const bounds = geometry => { geometry.computeBoundingBox(); return geometry.boundingBox; };

test.each(['hoodie', 'shirt'])('%s has outward fabric normals and closes its shoulders around the open neckline', type => {
  const meshes = createApparelMeshes(type);
  try {
    for (const side of ['front', 'back']) {
      const geometry = meshes.find(mesh => mesh.name === 'body-' + side).geometry;
      const normal = geometry.attributes.normal, position = geometry.attributes.position;
      let total = 0, samples = 0;
      for (let i = 0; i < normal.count; i++) if (Math.abs(position.getX(i)) < .18) { total += normal.getZ(i); samples++; }
      expect(total / samples * (side === 'front' ? 1 : -1)).toBeGreaterThan(.7);
    }
    for (const sign of [-1, 1]) {
      const front = meshes.find(mesh => mesh.name === 'shoulder-cap-' + sign + '-front').geometry;
      const back = meshes.find(mesh => mesh.name === 'shoulder-cap-' + sign + '-back').geometry;
      expect(bounds(front).max.z - bounds(front).min.z).toBeGreaterThan(.07);
      expect(bounds(back).max.z - bounds(back).min.z).toBeGreaterThan(.07);
      expect(Math.abs(bounds(front).min.z - bounds(back).max.z)).toBeLessThan(.001);
    }
  } finally { dispose(meshes); }
});

test('shorts have a shared rounded upper seat, two separate lower legs and open folded hems', () => {
  const meshes = createApparelMeshes('shorts');
  try {
    const points = meshes.filter(mesh => mesh.panel === 'front').flatMap(mesh => {
      const position = mesh.geometry.attributes.position;
      return Array.from({ length: position.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(position, i));
    });
    // Inspect the upper seat and lowest hem relative to the garment's size;
    // the relaxed shorts model is shorter than the original mesh.
    const box = new THREE.Box3().setFromPoints(points);
    const size = box.getSize(new THREE.Vector3());
    const upperCenter = points.filter(p => p.y > box.max.y - size.y * .2 && Math.abs(p.x) < size.x * .016);
    expect(upperCenter.length).toBeGreaterThan(5);
    expect(Math.min(...upperCenter.map(p => p.z))).toBeGreaterThan(.14);
    const hem = points.filter(p => p.y < box.min.y + size.y * .06);
    expect(hem.some(p => p.x < -size.x * .075)).toBe(true); expect(hem.some(p => p.x > size.x * .075)).toBe(true);
    expect(hem.some(p => Math.abs(p.x) < size.x * .03)).toBe(false);
    expect(meshes.filter(mesh => mesh.material === 'lining').length).toBeGreaterThanOrEqual(4);
  } finally { dispose(meshes); }
});

test('long shirt sleeves reach below short sleeves while opaque cuffs stay outside the print guide', () => {
  const short = createApparelMeshes('shirt', { sleeveLength: 'short' }), long = createApparelMeshes('shirt', { sleeveLength: 'long' });
  try {
    for (const side of ['leftSleeve', 'rightSleeve']) {
      const shortCloth = short.find(mesh => mesh.name === side + '-cloth').geometry;
      const longCloth = long.find(mesh => mesh.name === side + '-cloth').geometry;
      expect(bounds(longCloth).min.y).toBeLessThan(bounds(shortCloth).min.y - .4);
      expect(longCloth.attributes.uv.array.every((value, i) => i % 2 === 0 || value <= .90001)).toBe(true);
      expect(long.find(mesh => mesh.name === side + '-cuff').panel).toBe('trim');
      expect(short.find(mesh => mesh.name === side + '-cuff').panel).toBe(side);
    }
  } finally { dispose(short); dispose(long); }
});
