const sleeves = ['front', 'back', 'leftSleeve', 'rightSleeve'];
export const GARMENTS = [
  { id: 'tshirt', label: 'T-shirt', plural: 'T-shirts', description: 'The everyday original. A classic fit, made your way.', panels: sleeves, trim: 'Collar & cuffs', tone: '#c3cdd9' },
  { id: 'oversized-tshirt', label: 'Oversize T-shirt', plural: 'Oversize T-shirts', description: 'Room to express yourself. A relaxed, boxy silhouette.', panels: sleeves, trim: 'Collar & cuffs', tone: '#b5c6ad' },
  { id: 'hoodie', label: 'Hoodie', plural: 'Hoodies', description: 'Your next favourite layer, with a personal touch.', panels: [...sleeves, 'hood'], trim: 'Cuffs & hem', tone: '#b4aed0' },
  { id: 'shorts', label: 'Male shorts', plural: 'Male shorts', description: 'Easygoing shorts for everyday adventures.', panels: ['front', 'back'], trim: 'Waistband & hems', tone: '#d1bea1' },
  { id: 'shirt', label: 'Shirt', plural: 'Shirts', description: 'A collared classic with your own signature.', panels: sleeves, trim: 'Collar, placket & cuffs', tone: '#a4c5ce' },
  { id: 'crop-top', label: 'Female crop top', plural: 'Female crop tops', description: 'A cropped silhouette. A canvas for your creativity.', panels: sleeves, trim: 'Neckline & hems', tone: '#d3aebc' },
  { id: 'cap', label: 'Cap', plural: 'Caps', description: 'Top off your look with your own colour and artwork.', panels: ['front', 'back', 'brim', 'band'], trim: 'Stitching & details', tone: '#b8c9c1' },
  { id: 'bucket-hat', label: 'Bucket hat', plural: 'Bucket hats', description: 'An all-round favourite, reimagined by you.', panels: ['front', 'back', 'brim', 'band'], trim: 'Top & details', tone: '#d5cba7' }
];
export const getGarment = type => GARMENTS.find(item => item.id === type) || GARMENTS[0];
export function isStudioQuery(search) {
  const params = new URLSearchParams(search);
  return params.get('edit') === 'true' || params.get('resume') === 'true' || GARMENTS.some(item => item.id === params.get('garment'));
}
export const garmentPanels = type => getGarment(type).panels;
export const designGarmentLabel = design => design.clothingType === 'shirt' ? (design.sleeveLength === 'long' ? 'Long sleeve shirt' : 'Short sleeve shirt') : getGarment(design.clothingType).label;
