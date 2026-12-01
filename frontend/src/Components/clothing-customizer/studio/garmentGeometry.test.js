import { GARMENTS } from './garments';
import { createGarmentMeshes } from './garmentGeometry';

test.each(GARMENTS.filter(item => item.id !== 'tshirt'))('$label has valid, separate printable surfaces for every supported panel', garment => {
  const meshes = createGarmentMeshes(garment.id);
  for (const panel of garment.panels) {
    const surfaces = meshes.filter(mesh => mesh.panel === panel);
    expect(surfaces.length).toBeGreaterThan(0);
    for (const { geometry } of surfaces) {
      expect(geometry.index).toBeNull();
      expect(geometry.attributes.position.count % 3).toBe(0);
      expect(geometry.attributes.position.array.every(Number.isFinite)).toBe(true);
      const uv = geometry.attributes.uv.array;
      expect(uv.every(value => value >= -.00001 && value <= 1.00001)).toBe(true);
    }
  }
  expect(meshes.every(mesh => mesh.panel === 'trim' || garment.panels.includes(mesh.panel))).toBe(true);
  meshes.forEach(mesh => mesh.geometry.dispose());
});
