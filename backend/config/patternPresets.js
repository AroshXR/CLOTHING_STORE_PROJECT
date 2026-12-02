// Shipped artwork is identified by both a stable preset ID and an exact local
// path. SVG uploads and arbitrary SVG URLs are not part of this catalog.
const tropical = [
  ['Tropical Canopy', 'tropical-canopy'], ['Aqua Palms', 'aqua-palms'],
  ['Coastal Palms', 'coastal-palms'], ['Island Breeze', 'island-breeze'],
  ['Midnight Tropics', 'midnight-tropics'], ['Ocean Rhythm', 'ocean-rhythm'],
  ['Mini Palms', 'mini-palms'], ['Island Escape', 'island-escape'],
  ['Blue Palm Scatter', 'blue-palm-scatter'], ['Lavender Tropics', 'lavender-tropics'],
  ['Twilight Palms', 'twilight-palms'], ['Coral Botanicals', 'coral-botanicals']
];
const stripes = [
  ['Heritage Stripes', 'heritage-stripes'], ['Harbor Bands', 'harbor-bands'],
  ['Coastal Pinstripes', 'coastal-pinstripes'], ['Ribbon Stripes', 'ribbon-stripes'],
  ['Midnight Lines', 'midnight-lines'], ['Woven Chevron', 'woven-chevron'],
  ['Riviera Stripes', 'riviera-stripes'], ['Tailored Stripes', 'tailored-stripes'],
  ['Retro Stripes', 'retro-stripes'], ['Soft Pastel Lines', 'soft-pastel-lines'],
  ['Crimson Ropes', 'crimson-ropes'], ['Charcoal Pinstripes', 'charcoal-pinstripes']
];
const patternPresets = [
  ...tropical.map(([name, slug], index) => ({ id: 101 + index, name, slug, category: 'tropical' })),
  ...stripes.map(([name, slug], index) => ({ id: 201 + index, name, slug, category: 'stripes' }))
].map(({ slug, ...preset }) => ({ ...preset, preview: '/artwork/patterns/' + slug + '.svg', mode: 'repeat', repeat: 3, price: 12, isActive: true }));

const patternById = new Map(patternPresets.map(preset => [String(preset.id), preset]));
const getPatternPreset = id => patternById.get(String(id));

// Enrich old pricing records in memory. Reads do not modify the database, and
// an admin's explicit price (including zero), name and inactive state win.
function withPatternPresets(prices = {}) {
  const source = typeof prices.toObject === 'function' ? prices.toObject() : prices;
  const configured = Array.isArray(source.presetDesigns) ? source.presetDesigns : [];
  const present = new Set(configured.map(preset => String(preset.id)));
  const presetDesigns = configured.map(preset => {
    const bundled = getPatternPreset(preset.id);
    return bundled ? { ...bundled, ...preset, preview: bundled.preview, category: bundled.category, mode: bundled.mode, repeat: bundled.repeat } : { ...preset };
  });
  for (const preset of patternPresets) if (!present.has(String(preset.id))) presetDesigns.push({ ...preset });
  return { ...source, presetDesigns };
}

module.exports = { patternPresets, getPatternPreset, withPatternPresets };
