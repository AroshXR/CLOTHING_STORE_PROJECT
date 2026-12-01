import * as THREE from 'three';

export const TAU = Math.PI * 2;
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = t => { const v = THREE.MathUtils.clamp(t, 0, 1); return v * v * (3 - 2 * v); };
export const bell = (x, center, width) => Math.exp(-Math.pow((x - center) / width, 2));

// Indexed while calculating normals, then expanded for the shared print-mask
// rasterizer. Positions and UVs belong to the same cloth surface.
export function clothSurface(point, columns = 64, rows = 64, { reverse = false, uv, wrap = false } = {}) {
  const positions = [], coords = [], indices = [];
  for (let row = 0; row <= rows; row++) for (let col = 0; col <= columns; col++) {
    const u = col / columns, v = row / rows, p = point(u, v);
    positions.push(...p); coords.push(...(uv ? uv(p, u, v) : [u, v]));
  }
  for (let row = 0; row < rows; row++) for (let col = 0; col < columns; col++) {
    const a = row * (columns + 1) + col, b = a + columns + 1;
    if (reverse) indices.push(a, a + 1, b, a + 1, b + 1, b);
    else indices.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const grid = new THREE.BufferGeometry();
  grid.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  grid.setAttribute('uv', new THREE.Float32BufferAttribute(coords, 2)); grid.setIndex(indices); grid.computeVertexNormals();
  if (wrap) {
    const normal = grid.attributes.normal;
    for (let row = 0; row <= rows; row++) {
      const a = row * (columns + 1), b = a + columns;
      const n = new THREE.Vector3().fromBufferAttribute(normal, a).add(new THREE.Vector3().fromBufferAttribute(normal, b)).normalize();
      normal.setXYZ(a, n.x, n.y, n.z); normal.setXYZ(b, n.x, n.y, n.z);
    }
  }
  const geometry = grid.toNonIndexed(); grid.dispose(); return geometry;
}

export function printProjection(side, halfWidth, top, bottom) {
  return ([x, y]) => {
    const u = THREE.MathUtils.clamp(.5 + x / (halfWidth * 2), 0, 1);
    return [side === 'back' ? 1 - u : u, THREE.MathUtils.clamp((top - y) / (top - bottom), 0, 1)];
  };
}

export function seamGeometry(points, radius = .0014, segments = 96) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
  return new THREE.TubeGeometry(curve, segments, radius, 5, false);
}

export function sampleCurve(point, steps = 96) {
  return Array.from({ length: steps + 1 }, (_, i) => point(i / steps));
}
