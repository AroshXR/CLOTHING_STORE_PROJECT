import { emptyDesign, historyReducer, initialHistory, loadDesign, studioPrice, updateLayer } from './design';
test('undo groups drag updates and a new edit discards the redo branch', () => {
  let state = initialHistory(emptyDesign());
  for (const color of ['#111111','#222222','#333333']) state = historyReducer(state, { type: 'change', update: { ...state.present, color }, group: 'drag' });
  expect(state.past).toHaveLength(1);
  state = historyReducer(state, { type: 'undo' }); expect(state.present.color).toBe('#f5f5f5');
  state = historyReducer(state, { type: 'redo' }); expect(state.present.color).toBe('#333333');
  state = historyReducer(state, { type: 'undo' }); state = historyReducer(state, { type: 'change', update: { ...state.present, size: 'L' } });
  expect(state.future).toHaveLength(0); expect(state.present.size).toBe('L');
});
test('legacy designs open as one front layer while modern panel layouts retain their own placements', () => {
  const legacy = loadDesign({ color: '#ffffff', selectedDesign: { id: 2, preview: '/static/media/art.jpg', size: 90, position: { x: 17, y: -5 } } });
  expect(legacy.placedDesigns).toHaveLength(1); expect(legacy.placedDesigns[0]).toMatchObject({ side: 'front', size: 90, position: { x: 17, y: -5 } });
  const modern = loadDesign({ ...legacy, panelColors: { back: '#000000' }, placedDesigns: [{ ...legacy.placedDesigns[0], side: 'back' }] });
  expect(modern.placedDesigns[0].side).toBe('back'); expect(modern.panelColors.back).toBe('#000000');
  const moved = updateLayer(modern, modern.placedDesigns[0].layerId, { rotation: 30 });
  expect(moved.placedDesigns[0].rotation).toBe(30); expect(modern.placedDesigns[0].rotation).toBe(0);
});
test('the estimate prices every panel and honors zero-cost presets and lettering', () => {
  const design = { ...emptyDesign(), size: 'L', quantity: 2, placedDesigns: [{ id: 1, price: 1000 }, { id: 1, price: 1000 }, { isCustomUpload: true }], lettering: [{ text: 'Hello' }] };
  expect(studioPrice(design, { basePrices: { tshirt: 25 }, sizePrices: { L: 3 }, presetDesigns: [{ id: 1, price: 0 }], customUploadPrice: 10, customTextPrice: 2 }).total).toBe(80);
});

test('garment selection survives loading and estimates use its configured base price', () => {
  const cap = loadDesign({ ...emptyDesign('cap'), panelColors: { front: '#ffffff', back: '#263238' } });
  expect(cap.clothingType).toBe('cap');
  expect(Object.keys(cap.panelColors)).toEqual(['front', 'back', 'brim', 'band']);
  expect(studioPrice(cap, { basePrices: { tshirt: 99, cap: 12 } }).total).toBe(12);
  expect(studioPrice(cap, { basePrices: { cap: 0 } }).total).toBe(0);
  expect(studioPrice(emptyDesign('hoodie'), { basePrices: { tshirt: 99 } }).total).toBe(25);
});

test('shirt sleeve variants survive loading and older shirts default to short sleeves', () => {
  const long = emptyDesign('shirt', { sleeveLength: 'long' });
  expect(long.sleeveLength).toBe('long');
  expect(loadDesign(long).sleeveLength).toBe('long');
  expect(loadDesign({ clothingType: 'shirt' }).sleeveLength).toBe('short');
  expect(loadDesign({ clothingType: 'shirt', sleeveLength: 'invalid' }).sleeveLength).toBe('short');
  expect(loadDesign({ clothingType: 'cap', sleeveLength: 'long' })).not.toHaveProperty('sleeveLength');
  expect(studioPrice(long, { basePrices: { shirt: 30 } }).total).toBe(30);
});

test('saved hoodie hood artwork and its independent colour survive loading', () => {
  const hoodie = emptyDesign('hoodie');
  expect(hoodie.panelColors.hood).toBe('#f5f5f5');
  const saved = loadDesign({ ...hoodie, panelColors: { ...hoodie.panelColors, hood: '#64b5f6' }, placedDesigns: [{ layerId: 'hood-art', side: 'hood', id: 1, preview: '/art.jpg', mode: 'repeat', repeat: 4, rotation: 15, position: { x: 12, y: -8 } }] });
  expect(saved.panelColors.hood).toBe('#64b5f6');
  expect(saved.panelColors.front).toBe('#f5f5f5');
  expect(saved.placedDesigns[0]).toMatchObject({ side: 'hood', mode: 'repeat', repeat: 4, rotation: 15, position: { x: 12, y: -8 } });
  expect(loadDesign({ ...hoodie, panelColors: { front: '#ffffff' }, trimColor: '#263238' }).panelColors.hood).toBe('#263238');
  expect(emptyDesign('tshirt').panelColors).not.toHaveProperty('hood');
});

test.each(['cap', 'bucket-hat'])('%s keeps brim and band designs independent and inherits older trim colours', type => {
  const hat = emptyDesign(type);
  expect(hat.panelColors).toMatchObject({ brim: '#f5f5f5', band: '#f5f5f5' });
  const old = loadDesign({ clothingType: type, designVersion: 2, color: '#ffffff', trimColor: '#263238', panelColors: { front: '#64b5f6', back: '#880e4f' } });
  expect(old.panelColors).toEqual({ front: '#64b5f6', back: '#880e4f', brim: '#263238', band: '#263238' });
  const saved = loadDesign({ ...old, panelColors: { ...old.panelColors, brim: '#ff7043', band: '#4db6ac' }, placedDesigns: [
    { layerId: 'bill-art', id: 1, side: 'brim', preview: '/art.jpg', mode: 'half-right', repeat: 4, rotation: 35, position: { x: 18, y: -22 } },
    { layerId: 'band-art', id: 2, side: 'band', preview: '/art2.jpg', mode: 'repeat', repeat: 5, rotation: -15, position: { x: -7, y: 12 } }
  ] });
  expect(saved.panelColors).toMatchObject({ brim: '#ff7043', band: '#4db6ac', front: '#64b5f6' });
  expect(saved.placedDesigns[0]).toMatchObject({ side: 'brim', mode: 'half-right', repeat: 4, rotation: 35, position: { x: 18, y: -22 } });
  expect(saved.placedDesigns[1]).toMatchObject({ side: 'band', mode: 'repeat', repeat: 5, rotation: -15, position: { x: -7, y: 12 } });
  expect(loadDesign({ ...old, panelColors: { brim: '#ff7043' } }).panelColors).toMatchObject({ brim: '#ff7043', band: '#263238' });
  expect(loadDesign({ clothingType: type, color: '#64b5f6' }).panelColors).toMatchObject({ brim: '#64b5f6', band: '#64b5f6' });
});
