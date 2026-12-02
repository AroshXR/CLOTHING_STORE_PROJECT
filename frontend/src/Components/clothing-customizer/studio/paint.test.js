import fs from 'fs';
import path from 'path';
import * as THREE from 'three';
import { center, paintPanel, panelGeometry, panelMask, WIDTH, HEIGHT } from './paint';
import { emptyDesign } from './design';
import { createHoodieMeshes } from './garmentHoodie';
// Exercise the actual shipped garment rather than a second implementation of
// its UV mapping; a changed model should reveal projection/seam regressions.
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
function mesh(name) {
  const node = gltf.nodes.find(node => node.name === name), primitive = gltf.meshes[node.mesh].primitives[0], geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', attribute(primitive.attributes.POSITION, 3)); geometry.setIndex(attribute(primitive.indices, 1)); return geometry;
}
test('front and back artwork is oriented toward each viewer and does not mutate the shared model', () => {
  const original = mesh('Object_10'), front = panelGeometry(original, 'front'), back = panelGeometry(original, 'back');
  expect(original.index).not.toBeNull(); expect(original.getAttribute('uv')).toBeUndefined();
  let maxMirrorError = 0, finite = true;
  for (let i = 0; i < front.attributes.uv.count; i++) { maxMirrorError = Math.max(maxMirrorError, Math.abs(front.attributes.uv.getX(i) + back.attributes.uv.getX(i) - 1)); finite = finite && Number.isFinite(front.attributes.uv.getY(i)); }
  expect(maxMirrorError).toBeLessThan(.00001); expect(finite).toBe(true);
  original.dispose(); front.dispose(); back.dispose();
});
test('both sleeves include the full cuff and no triangle crosses the texture seam', () => {
  for (const [name, side] of [['Object_18','leftSleeve'],['Object_20','rightSleeve']]) {
    const original = mesh(name), geometry = panelGeometry(original, side), uv = geometry.attributes.uv;
    let low = Infinity, high = -Infinity, maxSeamSpan = 0;
    for (let i = 0; i < uv.count; i += 3) {
      const values = [0,1,2].map(j => uv.getX(i + j)); maxSeamSpan = Math.max(maxSeamSpan, Math.max(...values) - Math.min(...values));
      for (let j = 0; j < 3; j++) { low = Math.min(low, uv.getY(i + j)); high = Math.max(high, uv.getY(i + j)); }
    }
    expect(maxSeamSpan).toBeLessThanOrEqual(.50001); expect(low).toBeCloseTo(0); expect(high).toBeCloseTo(1); original.dispose(); geometry.dispose();
  }
});
test('the actual garment produces a clipped placement silhouette without vector tessellation', () => {
  let rendered;
  const create = vi.spyOn(document, 'createElement').mockReturnValue({ getContext: () => ({ createImageData: (width, height) => ({ data: new Uint8ClampedArray(width * height * 4) }), putImageData: data => { rendered = data.data; } }) });
  const original = mesh('Object_10'), geometry = panelGeometry(original, 'front');
  try {
    panelMask([{ panel: 'front', geometry }], 'front');
    let pixels = 0; for (let i = 3; i < rendered.length; i += 4) if (rendered[i]) pixels++;
    expect(pixels).toBeGreaterThan(WIDTH * HEIGHT * .2); expect(pixels).toBeLessThan(WIDTH * HEIGHT * .99);
  } finally { create.mockRestore(); original.dispose(); geometry.dispose(); }
});

test('hood graphics preserve image proportions and use the wider hood canvas for painting and placement', () => {
  const image = { width: 400, height: 200 }, layer = { side: 'hood', preview: '/art.jpg', mode: 'graphic', size: 40, rotation: 0, position: { x: 10, y: -20 } };
  const context = () => ({ clearRect: vi.fn(), fillRect: vi.fn(), save: vi.fn(), restore: vi.fn(), translate: vi.fn(), rotate: vi.fn(), drawImage: vi.fn() });
  const hoodContext = context(), hoodCanvas = { width: 0, height: 0, getContext: () => hoodContext };
  const design = { ...emptyDesign('hoodie'), placedDesigns: [layer] };
  paintPanel('hood', design, { '/art.jpg': image }, hoodCanvas);
  expect(hoodCanvas).toMatchObject({ width: 1536, height: 1152 });
  expect(hoodContext.clearRect).toHaveBeenCalledWith(0, 0, hoodCanvas.width, hoodCanvas.height);
  expect(hoodContext.translate).toHaveBeenCalledWith(hoodCanvas.width * .54, hoodCanvas.height * .36);
  expect(center(layer)).toEqual({ x: hoodCanvas.width * .54, y: hoodCanvas.height * .36 });
  const hoodDraw = hoodContext.drawImage.mock.calls[0];
  expect(hoodDraw[0]).toBe(image);
  expect(hoodDraw[3] / hoodDraw[4]).toBeCloseTo(image.width / image.height, 6);

  const frontLayer = { ...layer, side: 'front', size: 80 }, frontContext = context(), frontCanvas = { width: 0, height: 0, getContext: () => frontContext };
  paintPanel('front', { ...design, placedDesigns: [frontLayer] }, { '/art.jpg': image }, frontCanvas);
  expect(frontCanvas).toMatchObject({ width: WIDTH, height: HEIGHT });
  expect(frontContext.translate).toHaveBeenCalledWith(WIDTH * .54, HEIGHT * .36);
  const frontDraw = frontContext.drawImage.mock.calls[0];
  expect(frontDraw[3] / frontDraw[4]).toBeCloseTo(image.width / image.height, 6);

  let rendered;
  const create = vi.spyOn(document, 'createElement').mockReturnValue({ getContext: () => ({ createImageData: (width, height) => ({ data: new Uint8ClampedArray(width * height * 4) }), putImageData: data => { rendered = data.data; } }) });
  const meshes = createHoodieMeshes();
  try {
    const mask = panelMask(meshes, 'hood'), point = center(layer);
    expect(mask).toMatchObject({ width: hoodCanvas.width, height: hoodCanvas.height });
    expect(rendered[(Math.floor(point.y) * mask.width + Math.floor(point.x)) * 4 + 3]).toBe(255);
  } finally { create.mockRestore(); meshes.forEach(({ geometry }) => geometry.dispose()); }
});

test.each(['cap', 'bucket-hat'])('%s paints brim artwork at its actual canvas size and fits repeating motifs into the narrow band', type => {
  const image = { width: 400, height: 200 };
  const context = () => ({ clearRect: vi.fn(), fillRect: vi.fn(), save: vi.fn(), restore: vi.fn(), translate: vi.fn(), rotate: vi.fn(),
    drawImage: vi.fn(), beginPath: vi.fn(), rect: vi.fn(), clip: vi.fn(), createPattern: vi.fn(() => 'repeat-pattern') });
  const brimContext = context(), brimCanvas = { width: 0, height: 0, getContext: () => brimContext };
  const brimLayer = { side: 'brim', preview: '/hat.jpg', mode: 'graphic', size: 12, rotation: 0, position: { x: 0, y: 0 } };
  paintPanel('brim', { ...emptyDesign(type), placedDesigns: [brimLayer] }, { '/hat.jpg': image }, brimCanvas);
  expect(brimCanvas).toMatchObject({ width: type === 'cap' ? 1536 : 1152, height: 1152 });
  expect(brimContext.clearRect).toHaveBeenCalledWith(0, 0, brimCanvas.width, brimCanvas.height);
  const point = center(brimLayer, type);
  expect(brimContext.translate).toHaveBeenCalledWith(point.x, point.y);
  expect(point).toEqual({ x: brimCanvas.width * .5, y: brimCanvas.height * .90 });
  const brimDraw = brimContext.drawImage.mock.calls[0];
  expect(brimDraw[0]).toBe(image);
  expect(brimDraw[3] / brimDraw[4]).toBeCloseTo(image.width / image.height, 6);

  const tiles = [];
  const create = vi.spyOn(document, 'createElement').mockImplementation(() => {
    const tile = { width: 0, height: 0, getContext: () => ({ drawImage: vi.fn() }) }; tiles.push(tile); return tile;
  });
  try {
    for (const repeat of [3, 6]) {
      const bandContext = context(), bandCanvas = { width: 0, height: 0, getContext: () => bandContext };
      const bandLayer = { side: 'band', preview: '/hat.jpg', mode: 'repeat', repeat, rotation: 0, position: { x: 0, y: 0 } };
      paintPanel('band', { ...emptyDesign(type), placedDesigns: [bandLayer] }, { '/hat.jpg': image }, bandCanvas);
      expect(bandCanvas).toMatchObject({ width: 3072, height: 128 });
      expect(bandContext.rect).toHaveBeenCalledWith(0, 0, bandCanvas.width, bandCanvas.height);
      expect(bandContext.translate).toHaveBeenCalledWith(bandCanvas.width / 2, bandCanvas.height / 2);
      const tile = tiles[tiles.length - 1];
      // At standard density the full motif fits the band height. Increasing
      // density adds complete smaller motifs instead of cropping a huge tile.
      expect(tile.height).toBe(repeat === 3 ? 128 : 64);
      expect(tile.width / tile.height).toBeCloseTo(image.width / image.height, 6);
      expect(bandContext.createPattern).toHaveBeenCalledWith(tile, 'repeat');
    }
  } finally { create.mockRestore(); }
});
