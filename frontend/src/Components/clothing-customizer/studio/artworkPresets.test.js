import fs from 'fs';
import path from 'path';
import { artworkPresets } from './artworkPresets';
import { PATTERN_PRESETS } from './patternCatalog';

test('older price records gain the bundled patterns while configured free prices and inactive choices survive', () => {
  const configured = [{ id: 1, name: 'Original print', price: 15 },
    { id: 101, name: 'Custom canopy', price: 0, isActive: false, preview: '/wrong.svg', mode: 'graphic' }];
  const presets = artworkPresets(configured);
  expect(presets.filter(preset => preset.category !== 'original')).toHaveLength(24);
  expect(presets.find(preset => preset.id === 1)).toMatchObject({ name: 'Original print', price: 15, mode: 'graphic' });
  expect(presets.find(preset => preset.id === 101)).toMatchObject({ name: 'Custom canopy', price: 0, isActive: false,
    preview: '/artwork/patterns/tropical-canopy.svg', category: 'tropical', mode: 'repeat' });
  expect(configured[1].preview).toBe('/wrong.svg');
  expect(new Set(presets.map(preset => String(preset.id))).size).toBe(presets.length);
});

test('every bundled tile exists as self-contained SVG artwork with no remote dependencies', () => {
  expect(PATTERN_PRESETS.filter(preset => preset.category === 'tropical')).toHaveLength(12);
  expect(PATTERN_PRESETS.filter(preset => preset.category === 'stripes')).toHaveLength(12);
  expect(new Set(PATTERN_PRESETS.map(preset => preset.preview)).size).toBe(24);
  for (const preset of PATTERN_PRESETS) {
    expect(preset.mode).toBe('repeat');
    const source = fs.readFileSync(path.join(process.cwd(), 'public', preset.preview), 'utf8');
    expect(source).toMatch(/<svg\b/);
    expect(source).toMatch(/viewBox=/);
    expect(source).not.toMatch(/<script|<foreignObject|<image|(?:href|src)=["'](?:https?:|\/\/|data:)|\bon\w+=/i);
  }
});
