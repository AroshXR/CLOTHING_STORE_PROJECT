const CustomizerPrices = require('../models/CustomizerPricesModel');
const HttpError = require('../utils/HttpError');
const { defaultPrices, shippingPrices, taxRate, giftWrapPrice } = require('../config/commerce');
const { canonicalStudio, number } = require('./studioDesign');
const { garments, garmentTypes } = require('../config/garments');
const { getPatternPreset, withPatternPresets } = require('../config/patternPresets');

const money = value => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
const quantity = value => {
  const result = Number(value);
  if (!Number.isSafeInteger(result) || result < 1 || result > 999) {
    throw new HttpError(400, 'Quantity must be a whole number between 1 and 999');
  }
  return result;
};
const priceValue = value => {
  const result = Number(value);
  if (!Number.isFinite(result) || result < 0) throw new HttpError(503, 'Pricing is not configured correctly');
  return money(result);
};

async function getPrices(session) {
  const query = CustomizerPrices.findOne().sort({ lastUpdated: -1 }).lean();
  if (session) query.session(session);
  return withPatternPresets((await query) || defaultPrices);
}

const PRESET_ARTWORK_PATH = /^\/(?:static\/media|assets|src\/Components\/clothing-customizer\/customizer_preset_designs)\/[^/]+\.(png|jpe?g|gif|webp)$/i;

function artwork(input, prices) {
  if (!input || (!input.id && !input.preview)) return null;
  const uploaded = input.isCustomUpload === true;
  const preset = uploaded ? null : prices.presetDesigns.find(p => String(p.id) === String(input.id) && p.isActive !== false);
  if (!uploaded && !preset) throw new HttpError(400, 'Select an available preset design');
  const preview = String(input.preview || '').trim();
  let url;
  try { url = new URL(preview, 'http://local.invalid'); } catch (_) { throw new HttpError(400, 'Invalid artwork URL'); }
  if (!['http:', 'https:'].includes(url.protocol) || preview.length > 2048) throw new HttpError(400, 'Invalid artwork URL');
  if (uploaded && !/^\/uploads\/image-[\w.-]+\.(png|jpe?g|gif|webp)$/i.test(url.pathname)) {
    throw new HttpError(400, 'Upload your artwork using the image uploader');
  }
  const pattern = uploaded ? null : getPatternPreset(preset.id);
  if (!uploaded && (pattern ? url.pathname !== pattern.preview : !PRESET_ARTWORK_PATH.test(url.pathname))) {
    throw new HttpError(400, 'Invalid preset artwork');
  }
  if (!preview) throw new HttpError(400, 'Artwork preview is required');
  const size = Number(input.size ?? 80);
  const x = Number(input.position?.x ?? 0), y = Number(input.position?.y ?? 0);
  if (!Number.isFinite(size) || size <= 0 || size > 1000 || !Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 100 || Math.abs(y) > 100) {
    throw new HttpError(400, 'Invalid artwork placement');
  }
  const mode = input.mode || pattern?.mode || 'graphic';
  if (!['graphic', 'repeat', 'half-left', 'half-right'].includes(mode)) throw new HttpError(400, 'Invalid artwork style');
  return {
    id: uploaded ? String(input.id || 'custom-image').slice(0, 100) : String(preset.id),
    name: uploaded ? 'Custom Image' : preset.name,
    price: priceValue(uploaded ? prices.customUploadPrice : preset.price),
    preview: url.pathname, position: { x, y }, size, isCustomUpload: uploaded,
    mode, rotation: number(input.rotation, 0, -180, 180, 'artwork rotation'),
    repeat: number(input.repeat, 3, 1, 10, 'pattern density')
  };
}

function priceCustomization(input, prices = defaultPrices) {
  prices = withPatternPresets(prices);
  const clothingType = input.clothingType || 'tshirt';
  if (!garmentTypes.includes(clothingType)) throw new HttpError(400, 'Unsupported clothing type');
  const sleeveLength = input.sleeveLength ?? 'short';
  if (clothingType === 'shirt' && !['short', 'long'].includes(sleeveLength)) throw new HttpError(400, 'Select short or long shirt sleeves');
  const size = String(input.size || '');
  if (!['S', 'M', 'L', 'XL', 'XXL'].includes(size)) throw new HttpError(400, 'Select a valid clothing size');
  const namedColors = { white: '#ffffff', black: '#000000' };
  const color = namedColors[input.color] || String(input.color || '');
  if (!/^#[a-f\d]{6}$/i.test(color)) throw new HttpError(400, 'Select a valid clothing color');
  const modern = input.designVersion === 2;
  const studio = modern ? canonicalStudio(input, color, prices, artwork, priceValue) : null;
  const selectedDesign = modern ? studio.selectedDesign : artwork(input.selectedDesign, prices);
  const count = quantity(input.quantity ?? 1);
  const unitPrice = money(priceValue(prices.basePrices?.[clothingType] ?? defaultPrices.basePrices[clothingType]) + priceValue(prices.sizePrices[size] ?? 0) + (studio ? studio.designPrice : selectedDesign?.price || 0));
  const design = {
    clothingType, ...(clothingType === 'shirt' ? { sleeveLength } : {}), nickname: String(input.nickname || 'My Custom ' + (clothingType === 'shirt' ? (sleeveLength === 'long' ? 'Long Sleeve Shirt' : 'Short Sleeve Shirt') : garments[clothingType].label)).trim().slice(0, 50), color,
    selectedDesign, placedDesigns: studio ? studio.placedDesigns : selectedDesign ? [{ ...selectedDesign, side: 'front' }] : [],
    ...(studio ? { panelColors: studio.panelColors, trimColor: studio.trimColor, lettering: studio.lettering } : {}),
    size, quantity: count, totalPrice: money(unitPrice * count), designVersion: modern ? 2 : 1
  };
  return { design, unitPrice };
}

function totals(items, shippingMethod = 'standard', giftWrap = false) {
  if (!Object.prototype.hasOwnProperty.call(shippingPrices, shippingMethod)) throw new HttpError(400, 'Invalid shipping method');
  if (typeof giftWrap !== 'boolean') throw new HttpError(400, 'Invalid gift wrap selection');
  const collectionOnly = items.every(item => item.kind === 'booking');
  const method = collectionOnly ? 'collection' : shippingMethod;
  const subtotal = money(items.reduce((sum, item) => sum + item.totalPrice, 0));
  const tax = money(items.reduce((sum, item) => sum + money(item.totalPrice * taxRate), 0));
  const shipping = shippingPrices[method];
  const giftWrapFee = giftWrap && !collectionOnly ? giftWrapPrice : 0;
  return { subtotal, tax, shipping, shippingMethod: method, giftWrap: giftWrapFee > 0, giftWrapFee, total: money(subtotal + tax + shipping + giftWrapFee) };
}

module.exports = { money, quantity, priceValue, getPrices, priceCustomization, totals };
