import { createHatMeshes } from './garmentHats';

const boundsOf = geometry => { geometry.computeBoundingBox(); return geometry.boundingBox; };
const dispose = meshes => meshes.forEach(mesh => mesh.geometry.dispose());

test('the baseball bill is sewn directly to the crown hem across its entire root', () => {
  const meshes = createHatMeshes('cap');
  try {
    const geometry = meshes.find(mesh => mesh.name === 'cap-bill-upper').geometry;
    const position = geometry.attributes.position, uv = geometry.attributes.uv;
    let roots = 0;
    for (let i = 0; i < position.count; i++) if (uv.getY(i) === 0) {
      roots++;
      expect(position.getY(i)).toBeCloseTo(-.13, 5);
      expect((position.getX(i) / .428) ** 2 + (position.getZ(i) / .442) ** 2).toBeCloseTo(1, 4);
    }
    expect(roots).toBeGreaterThan(70);
  } finally { dispose(meshes); }
});

test.each(['cap', 'bucket-hat'])('%s keeps artwork coordinates and smooth normals valid on both curved print surfaces', type => {
  const meshes = createHatMeshes(type);
  try {
    for (const side of ['front', 'back']) {
      const print = meshes.find(mesh => mesh.panel === side), geometry = print.geometry;
      expect(geometry.index).toBeNull();
      expect(geometry.attributes.position.count).toBeGreaterThan(10000);
      for (const attribute of Object.values(geometry.attributes)) expect(attribute.array.every(Number.isFinite)).toBe(true);
      const uv = geometry.attributes.uv;
      expect(Math.min(...uv.array)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...uv.array)).toBeLessThanOrEqual(1);
      const position = geometry.attributes.position;
      let horizontalOrientation = 0, verticalOrientation = 0;
      for (let i = 0; i < uv.count; i++) {
        horizontalOrientation += position.getX(i) * (uv.getX(i) - .5);
        verticalOrientation += position.getY(i) * (uv.getY(i) - .5);
      }
      expect(horizontalOrientation * (side === 'front' ? 1 : -1)).toBeGreaterThan(100);
      expect(verticalOrientation).toBeLessThan(0);
      const box = boundsOf(geometry);
      expect(box.max.z - box.min.z).toBeGreaterThan(.3);
    }
    expect(meshes.filter(mesh => mesh.material === 'stitch').length).toBeGreaterThan(8);
    expect(meshes.some(mesh => mesh.material === 'lining')).toBe(true);
  } finally { dispose(meshes); }
});

test('the baseball cap has a curved forward-only bill, six stitched crown panels, six eyelets and a rear adjustment strap', () => {
  const meshes = createHatMeshes('cap');
  try {
    const crown = boundsOf(meshes.find(mesh => mesh.name === 'cap-crown-front').geometry);
    const bill = boundsOf(meshes.find(mesh => mesh.name === 'cap-bill-upper').geometry);
    expect(bill.min.z).toBeGreaterThan(0);
    expect(bill.max.z).toBeGreaterThan(crown.max.z + .3);
    expect(bill.max.y - bill.min.y).toBeGreaterThan(.07);
    expect(meshes.filter(mesh => mesh.name.startsWith('cap-panel-seam-'))).toHaveLength(6);
    expect(meshes.filter(mesh => mesh.name.startsWith('cap-embroidered-eyelet-'))).toHaveLength(6);
    expect(meshes.some(mesh => mesh.name === 'cap-covered-top-button')).toBe(true);
    expect(meshes.some(mesh => mesh.name === 'cap-adjustment-strap')).toBe(true);
    const normal = meshes.find(mesh => mesh.name === 'cap-bill-upper').geometry.attributes.normal;
    let upward = 0;
    for (let i = 0; i < normal.count; i++) upward += normal.getY(i);
    expect(upward / normal.count).toBeGreaterThan(.7);
  } finally { dispose(meshes); }
});

test('the bucket hat has a closed soft top, a tapered crown, a broad sloped cloth brim and six rows of brim stitches', () => {
  const meshes = createHatMeshes('bucket-hat');
  try {
    const front = meshes.find(mesh => mesh.name === 'bucket-hat-crown-front').geometry;
    const position = front.attributes.position;
    let topWidth = 0, bottomWidth = 0;
    const crown = boundsOf(front);
    for (let i = 0; i < position.count; i++) {
      if (position.getY(i) > crown.max.y - .01) topWidth = Math.max(topWidth, Math.abs(position.getX(i)));
      if (position.getY(i) < crown.min.y + .01) bottomWidth = Math.max(bottomWidth, Math.abs(position.getX(i)));
    }
    expect(bottomWidth).toBeGreaterThan(topWidth * 1.15);
    const brim = boundsOf(meshes.find(mesh => mesh.name === 'bucket-brim-upper').geometry);
    expect(brim.max.x - brim.min.x).toBeGreaterThan((crown.max.x - crown.min.x) * 1.4);
    expect(brim.max.y - brim.min.y).toBeGreaterThan(.08);
    expect(meshes.some(mesh => mesh.name === 'bucket-soft-top')).toBe(true);
    expect(meshes.some(mesh => mesh.name === 'bucket-brim-under')).toBe(true);
    expect(meshes.filter(mesh => mesh.name.startsWith('bucket-brim-stitch-'))).toHaveLength(6);
  } finally { dispose(meshes); }
});

test('unknown hat types do not create an unrelated replacement model', () => {
  expect(createHatMeshes('shirt')).toEqual([]);
});
