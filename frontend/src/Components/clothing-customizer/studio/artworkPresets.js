import print1 from '../customizer_preset_designs/print 1.jpg';
import print2 from '../customizer_preset_designs/print 2.jpg';
import print3 from '../customizer_preset_designs/print 3.jpg';
import print4 from '../customizer_preset_designs/print 4.jpg';
import print5 from '../customizer_preset_designs/print 5.jpg';
import print6 from '../customizer_preset_designs/print 6.jpg';
import { PATTERN_PRESETS } from './patternCatalog';

const images = [print1, print2, print3, print4, print5, print6];
export const DEFAULT_ARTWORK_PRESETS = [
  ...[15, 20, 18, 12, 10, 8].map((price, i) => ({ id: i + 1, name: 'Design ' + (i + 1), price,
    preview: images[i], category: 'original', mode: 'graphic', repeat: 3, isActive: true })),
  ...PATTERN_PRESETS
];
const catalog = new Map(DEFAULT_ARTWORK_PRESETS.map(preset => [String(preset.id), preset]));
export const artworkPreview = id => catalog.get(String(id))?.preview;

// Old price records still expose the new bundled patterns. An admin's existing
// price (including zero), name and active state always win over the defaults.
export function artworkPresets(configured = DEFAULT_ARTWORK_PRESETS) {
  const saved = Array.isArray(configured) ? configured : [];
  const seen = new Set(saved.map(preset => String(preset.id)));
  return [
    ...saved.filter(preset => catalog.has(String(preset.id))).map(preset => {
      const asset = catalog.get(String(preset.id));
      return { ...asset, ...preset, preview: asset.preview, category: asset.category, mode: asset.mode };
    }),
    ...PATTERN_PRESETS.filter(preset => !seen.has(String(preset.id)))
  ];
}
