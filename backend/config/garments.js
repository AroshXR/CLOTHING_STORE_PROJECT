// New garment types inherit the existing base price until an admin configures them.
const garments = {
  tshirt: { label: 'T-Shirt', sleeves: true },
  'oversized-tshirt': { label: 'Oversize T-Shirt', sleeves: true },
  hoodie: { label: 'Hoodie', sleeves: true },
  shorts: { label: 'Male Shorts', sleeves: false },
  shirt: { label: 'Shirt', sleeves: true },
  'crop-top': { label: 'Female Crop Top', sleeves: true },
  cap: { label: 'Cap', sleeves: false },
  'bucket-hat': { label: 'Bucket Hat', sleeves: false }
};
const garmentTypes = Object.keys(garments);
const basePrices = Object.fromEntries(garmentTypes.map(type => [type, 25]));
const garmentPanels = type => {
  const panels = garments[type]?.sleeves ? ['front', 'back', 'leftSleeve', 'rightSleeve'] : ['front', 'back'];
  if (type === 'cap' || type === 'bucket-hat') return [...panels, 'brim', 'band'];
  return type === 'hoodie' ? [...panels, 'hood'] : panels;
};
module.exports = { garments, garmentTypes, basePrices, garmentPanels };
