import * as THREE from 'three';

const BODY = {
  ChestDesignFace: 'front', Object_10: 'front', Object_11: 'front', Object_12: 'front',
  Object_14: 'back', Object_15: 'back', Object_16: 'back',
  Object_6: 'trim', Object_8: 'trim', Object_18: 'leftSleeve', Object_20: 'rightSleeve'
};
const smooth = (a, b, value) => THREE.MathUtils.smoothstep(value, a, b);
const clamp = value => THREE.MathUtils.clamp(value, 0, 1);

// Adapt the authored garment as a continuous cloth surface. Every piece passes
// through the same deformation, keeping the sewn armhole and collar edges joined.
function point(type, x, y, z) {
  if (type === 'oversized-tshirt') {
    const distanceFromCenter = Math.abs(x);
    const outer = smooth(.08, .18, distanceFromCenter);
    const collar = smooth(1.52, 1.635, y) * (1 - outer);
    const side = smooth(.12, .26, distanceFromCenter);
    x *= 1 + .14 * (1 - collar);
    const sleeveEnd = smooth(.20, .315, distanceFromCenter);
    const sleeveDrop = .055 * sleeveEnd;
    const sleeveOpening = (y - 1.445) * .13 * sleeveEnd;
    y = 1.637 - (1.637 - y) * 1.075 - .028 * side * smooth(1.23, 1.52, y) - sleeveDrop + sleeveOpening;
    // The source is inflated around a mannequin; flatten the depth to match
    // the reference's relaxed hanging fabric rather than a barrel silhouette.
    z *= .72 * (1 + .08 * sleeveEnd);
  } else {
    // Shorten below the armhole instead of cutting off the existing sewn hem.
    // The actual hem folds, twin-needle stitching, and lining remain intact.
    const lower = 1 - smooth(.96, 1.54, y);
    const waist = 1 - smooth(1.11, 1.52, y);
    x *= 1 + .08 * waist;
    y += .235 * lower;
    z *= .65;
  }
  return new THREE.Vector3(x * 2, (y - 1.287) * 2, z * 2);
}

function normalMatrixAt(type, x, y, z) {
  const epsilon = .00005;
  const dx = point(type, x + epsilon, y, z).sub(point(type, x - epsilon, y, z));
  const dy = point(type, x, y + epsilon, z).sub(point(type, x, y - epsilon, z));
  const dz = point(type, x, y, z + epsilon).sub(point(type, x, y, z - epsilon));
  return new THREE.Matrix3().set(dx.x, dy.x, dz.x, dx.y, dy.y, dz.y, dx.z, dy.z, dz.z).invert().transpose();
}

function bodyUV(geometry, side, bounds) {
  const position = geometry.attributes.position, uv = new Float32Array(position.count * 2);
  const width = Math.max(.0001, bounds.max.x - bounds.min.x), height = Math.max(.0001, bounds.max.y - bounds.min.y);
  for (let i = 0; i < position.count; i++) {
    const u = clamp((position.getX(i) - bounds.min.x) / width);
    uv[i * 2] = side === 'back' ? 1 - u : u;
    uv[i * 2 + 1] = clamp((bounds.max.y - position.getY(i)) / height);
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

function sleeveUV(geometry, type, side) {
  const sign = side === 'leftSleeve' ? 1 : -1;
  const shoulder = point(type, sign * .195, 1.54, -.035);
  const cuff = point(type, sign * .315, 1.385, -.035);
  const axis = cuff.clone().sub(shoulder).normalize();
  const radial = new THREE.Vector3(-axis.y, axis.x, 0).normalize();
  const position = geometry.attributes.position, uv = new Float32Array(position.count * 2), along = new Float32Array(position.count);
  const relative = new THREE.Vector3();
  let min = Infinity, max = -Infinity;
  for (let i = 0; i < position.count; i++) {
    relative.fromBufferAttribute(position, i).sub(shoulder);
    along[i] = relative.dot(axis);
    min = Math.min(min, along[i]); max = Math.max(max, along[i]);
    uv[i * 2] = Math.atan2(relative.dot(radial), relative.z) / (Math.PI * 2) + .5;
  }
  for (let i = 0; i < position.count; i++) uv[i * 2 + 1] = clamp((along[i] - min) / Math.max(.0001, max - min));
  for (let i = 0; i < position.count; i += 3) {
    const values = [uv[i * 2], uv[(i + 1) * 2], uv[(i + 2) * 2]];
    if (Math.max(...values) - Math.min(...values) > .5) {
      for (let j = 0; j < 3; j++) if (values[j] < .5) uv[(i + j) * 2] += 1;
    }
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

export function createAdaptedMeshes(nodes, type) {
  if (!['oversized-tshirt', 'crop-top'].includes(type) || !['ChestDesignFace', 'Object_10', 'Object_14', 'Object_18', 'Object_20', 'Object_6', 'Object_8'].every(name => nodes?.[name]?.geometry?.attributes?.position)) return null;
  const meshes = Object.entries(BODY).filter(([name]) => nodes[name]?.geometry).map(([name, panel]) => {
    const cloned = nodes[name].geometry.clone(), position = cloned.attributes.position, normals = cloned.attributes.normal;
    const normal = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
      const value = point(type, x, y, z);
      if (normals) {
        normal.fromBufferAttribute(normals, i).applyMatrix3(normalMatrixAt(type, x, y, z)).normalize();
        normals.setXYZ(i, normal.x, normal.y, normal.z);
      }
      position.setXYZ(i, value.x, value.y, value.z);
    }
    position.needsUpdate = true;
    // ChestDesignFace is the real outer chest panel; Object_10 has a rectangular
    // opening for it. Preserve the authored normal field across that split.
    // Its source node's +.00315 Z offset is a design-preview lift, not cloth.
    if (normals) normals.needsUpdate = true; else cloned.computeVertexNormals();
    cloned.computeBoundingBox();
    const geometry = cloned.index ? cloned.toNonIndexed() : cloned;
    if (geometry !== cloned) cloned.dispose();
    const lining = name === 'Object_11' || name === 'Object_15';
    return { name: type + '-' + name, panel, geometry, fabric: panel === 'trim' ? 'rib' : 'jersey', castShadow: !lining, receiveShadow: !lining };
  });
  const torso = new THREE.Box3(), whole = new THREE.Box3();
  meshes.forEach(mesh => {
    mesh.geometry.computeBoundingBox();
    whole.union(mesh.geometry.boundingBox);
    if (mesh.panel === 'front' || mesh.panel === 'back') torso.union(mesh.geometry.boundingBox);
  });
  const center = whole.getCenter(new THREE.Vector3());
  meshes.forEach(mesh => {
    if (mesh.panel === 'front' || mesh.panel === 'back') bodyUV(mesh.geometry, mesh.panel, torso);
    else if (mesh.panel.includes('Sleeve')) sleeveUV(mesh.geometry, type, mesh.panel);
    mesh.geometry.translate(-center.x, -center.y, -center.z);
  });
  return meshes;
}
