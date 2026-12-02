import { createHatMeshes } from './garmentHats';
import { center, panelMask, panelSize } from './paint';

const boundsOf = geometry => { geometry.computeBoundingBox(); return geometry.boundingBox; };
const dispose = meshes => meshes.forEach(mesh => mesh.geometry.dispose());

test('the baseball bill is sewn directly to the crown hem across its entire root', () => {
  const meshes = createHatMeshes('cap');
  try {
    const geometry = meshes.find(mesh => mesh.name === 'cap-bill-upper').geometry;
    const position = geometry.attributes.position;
    let roots = 0;
    // The bill now uses a planar print projection; physical attachment is
    // independent of the artwork coordinates.
    for (let i = 0; i < position.count; i++) if (Math.abs(position.getY(i) + .13) < .0000001) {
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

test.each(['cap', 'bucket-hat'])('%s has separate printable brim and band surfaces with outward normals', type => {
  const meshes = createHatMeshes(type);
  try {
    const brim = meshes.find(mesh => mesh.name === (type === 'cap' ? 'cap-bill-upper' : 'bucket-brim-upper'));
    const band = meshes.find(mesh => mesh.name === (type === 'cap' ? 'cap-bottom-binding' : 'bucket-lower-band'));
    expect(brim.panel).toBe('brim'); expect(band.panel).toBe('band');
    for (const mesh of [brim, band]) {
      expect(mesh.geometry.index).toBeNull();
      expect(mesh.geometry.attributes.position.count).toBeGreaterThan(2000);
      for (const attribute of Object.values(mesh.geometry.attributes)) expect(attribute.array.every(Number.isFinite)).toBe(true);
      expect(mesh.geometry.attributes.uv.array.every(value => value >= -.00001 && value <= 1.00001)).toBe(true);
    }
    const normal = brim.geometry.attributes.normal;
    let up = 0;
    for (let i = 0; i < normal.count; i++) up += normal.getY(i);
    expect(up / normal.count).toBeGreaterThan(.7);
    const { position, normal: bandNormal } = band.geometry.attributes;
    let radial = 0;
    for (let i = 0; i < position.count; i++) radial += position.getX(i) * bandNormal.getX(i) + position.getZ(i) * bandNormal.getZ(i);
    expect(radial / position.count).toBeGreaterThan(.2);
    const under = meshes.find(mesh => mesh.name === (type === 'cap' ? 'cap-bill-under' : 'bucket-brim-under'));
    expect(under.panel).toBe('trim'); expect(under.material).toBe('lining'); expect(under.colorPanel).toBe('brim');
    // Planar top-view coordinates keep the artwork aligned across the curved
    // bill/brim rather than bending its image into a polar wedge.
    const { position: p, uv } = brim.geometry.attributes;
    for (let i = 0; i < p.count; i += 97) {
      expect(uv.getX(i)).toBeCloseTo(.5 + p.getX(i) / (type === 'cap' ? .98 : 1.2), 5);
      expect(uv.getY(i)).toBeCloseTo(type === 'cap' ? (p.getZ(i) - .06) / .735 : .5 + p.getZ(i) / 1.2, 5);
    }
  } finally { dispose(meshes); }
});

test.each(['cap', 'bucket-hat'])('%s placement masks include the new surfaces and preserve the bucket brim opening', type => {
  const meshes = createHatMeshes(type), masks = {};
  const create = vi.spyOn(document, 'createElement').mockReturnValue({
    getContext: () => ({
      createImageData: (width, height) => ({ data: new Uint8ClampedArray(width * height * 4) }),
      putImageData: data => { masks.latest = data.data; }
    })
  });
  try {
    const size = panelSize('brim', type), mask = panelMask(meshes, 'brim', type), pixels = masks.latest;
    expect(mask).toMatchObject(size);
    let filled = 0;
    for (let i = 3; i < pixels.length; i += 4) if (pixels[i]) filled++;
    expect(filled).toBeGreaterThan(size.width * size.height * .1);
    expect(filled).toBeLessThan(size.width * size.height * .85);
    const alpha = (u, v) => pixels[(Math.floor(v * size.height) * size.width + Math.floor(u * size.width)) * 4 + 3];
    expect(alpha(.5, .9)).toBe(255);
    const defaultPoint = center({ side: 'brim', position: { x: 0, y: 0 } }, type);
    expect(pixels[(Math.floor(defaultPoint.y) * size.width + Math.floor(defaultPoint.x)) * 4 + 3]).toBe(255);
    if (type === 'bucket-hat') expect(alpha(.5, .5)).toBe(0);
    const bandSize = panelSize('band', type), bandMask = panelMask(meshes, 'band', type), bandPixels = masks.latest;
    expect(bandMask).toMatchObject(bandSize);
    expect(bandPixels[(Math.floor(bandSize.height / 2) * bandSize.width + Math.floor(bandSize.width / 2)) * 4 + 3]).toBe(255);
  } finally { create.mockRestore(); dispose(meshes); }
});
