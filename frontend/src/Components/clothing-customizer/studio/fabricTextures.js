import * as THREE from 'three';

// Tileable yarn relief adds grazing-light fabric detail without baking colour
// or a photograph into the garment's editable print texture.
export function createFabricTextures() {
  const result = {}, size = 128;
  for (const kind of ['jersey', 'woven', 'rib', 'fleece']) {
    const data = new Uint8Array(size * size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const a = x * Math.PI / 4, b = y * Math.PI / 4;
      let relief;
      if (kind === 'rib') relief = .58 * Math.cos(a / 2) + .1 * Math.sin(b * 2);
      else if (kind === 'woven') relief = .34 * Math.sin(a) * Math.cos(b) + .12 * Math.sin(a + b);
      else if (kind === 'fleece') relief = .2 * Math.sin(a + Math.cos(b)) + .13 * Math.cos(b * 2 - a);
      else relief = .32 * Math.cos(a + .65 * Math.sin(b)) + .17 * Math.cos(b * 2);
      data[y * size + x] = Math.round(128 + relief * 105);
    }
    const texture = new THREE.DataTexture(data, size, size, THREE.RedFormat);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(kind === 'rib' ? 16 : 36, kind === 'rib' ? 10 : 48);
    texture.magFilter = THREE.LinearFilter; texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true; texture.anisotropy = 4; texture.needsUpdate = true;
    result[kind] = texture;
  }
  return result;
}
