import fs from 'fs';
import path from 'path';
import * as THREE from 'three';
import { createAdaptedMeshes } from './garmentAdapted';

const bytes = fs.readFileSync(path.join(process.cwd(), 'public/models/t_shirt.glb'));
const jsonLength = bytes.readUInt32LE(12), gltf = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString());
const binary = bytes.subarray(28 + jsonLength);
function attribute(index, size) {
  const accessor = gltf.accessors[index], view = gltf.bufferViews[accessor.bufferView];
  const TypedArray = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[accessor.componentType];
  const offset = (view.byteOffset || 0) + (accessor.byteOffset || 0);
  const copy = Uint8Array.from(binary.subarray(offset, offset + accessor.count * size * TypedArray.BYTES_PER_ELEMENT));
  return new THREE.BufferAttribute(new TypedArray(copy.buffer), size);
}
function sourceNodes() {
  return Object.fromEntries(gltf.nodes.filter(node => node.mesh !== undefined).map(node => {
    const primitive = gltf.meshes[node.mesh].primitives[0], geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', attribute(primitive.attributes.POSITION, 3));
    geometry.setAttribute('normal', attribute(primitive.attributes.NORMAL, 3));
    geometry.setIndex(attribute(primitive.indices, 1));
    return [node.name, { geometry }];
  }));
}

test('authored cloth adaptations preserve source geometry and every printable panel', () => {
  const nodes = sourceNodes(), source = Float32Array.from(nodes.Object_10.geometry.attributes.position.array);
  const results = {};
  for (const type of ['oversized-tshirt', 'crop-top']) {
    const meshes = createAdaptedMeshes(nodes, type), box = new THREE.Box3();
    expect(meshes).toHaveLength(11);
    expect(meshes.find(mesh => mesh.name.endsWith('-ChestDesignFace'))).toMatchObject({ panel: 'front', castShadow: true });
    for (const name of ['Object_11', 'Object_15']) expect(meshes.find(mesh => mesh.name.endsWith('-' + name))).toMatchObject({ castShadow: false, receiveShadow: false });
    // The source outer body contains a rectangular cutout for its chest mesh.
    // Omitting that mesh reveals the inward-facing lining as a gray rectangle.
    const chest = meshes.find(mesh => mesh.name.endsWith('-ChestDesignFace'));
    chest.geometry.computeBoundingBox();
    const target = chest.geometry.boundingBox.getCenter(new THREE.Vector3());
    const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    const printable = meshes.filter(mesh => mesh.panel === 'front').map(mesh => {
      const surface = new THREE.Mesh(mesh.geometry, material); surface.name = mesh.name; surface.updateMatrixWorld(); return surface;
    });
    for (const dx of [-.04, 0, .04]) {
      const ray = new THREE.Raycaster(new THREE.Vector3(target.x + dx, target.y, 2), new THREE.Vector3(0, 0, -1));
      const hit = ray.intersectObjects(printable)[0];
      expect(hit.object.name).toBe(chest.name);
      expect(hit.face.normal.z).toBeGreaterThan(0);
    }
    material.dispose();
    for (const panel of ['front', 'back', 'leftSleeve', 'rightSleeve']) {
      const surfaces = meshes.filter(mesh => mesh.panel === panel);
      expect(surfaces.length).toBeGreaterThan(0);
      for (const { geometry } of surfaces) {
        expect(geometry.index).toBeNull();
        expect(geometry.attributes.position.array.every(Number.isFinite)).toBe(true);
        expect(geometry.attributes.normal.array.every(Number.isFinite)).toBe(true);
        const uv = geometry.attributes.uv;
        let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
        for (let i = 0; i < uv.count; i++) {
          minU = Math.min(minU, uv.getX(i)); maxU = Math.max(maxU, uv.getX(i));
          minV = Math.min(minV, uv.getY(i)); maxV = Math.max(maxV, uv.getY(i));
        }
        expect(minV).toBeGreaterThanOrEqual(0); expect(maxV).toBeLessThanOrEqual(1);
        expect(minU).toBeGreaterThanOrEqual(0); expect(maxU).toBeLessThanOrEqual(panel.includes('Sleeve') ? 2 : 1);
      }
    }
    meshes.forEach(({ geometry }) => { geometry.computeBoundingBox(); box.union(geometry.boundingBox); });
    results[type] = box.getSize(new THREE.Vector3());
    expect(box.getCenter(new THREE.Vector3()).length()).toBeLessThan(.00001);
    meshes.forEach(mesh => mesh.geometry.dispose());
  }
  expect(results['crop-top'].y).toBeLessThan(results['oversized-tshirt'].y * .8);
  expect(results['oversized-tshirt'].x).toBeGreaterThan(results['crop-top'].x);
  expect(nodes.Object_10.geometry.attributes.position.array).toEqual(source);
  Object.values(nodes).forEach(node => node.geometry.dispose());
});

test('unsupported types or incomplete source nodes fall back without allocating partial garments', () => {
  expect(createAdaptedMeshes({}, 'crop-top')).toBeNull();
  expect(createAdaptedMeshes({}, 'hoodie')).toBeNull();
});
