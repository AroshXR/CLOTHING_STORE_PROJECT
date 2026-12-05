const logger = require('../utils/logger').child({ component: 'CustomizerPricesController' });
const CustomizerPrices = require('../models/CustomizerPricesModel');
const { defaultPrices } = require('../config/commerce');
const { getPatternPreset, withPatternPresets } = require('../config/patternPresets');

const failure = (res, message, error) => {
  logger.error(message, { error });
  return res.status(500).json({ status: 'error', message, error: error.message });
};
const missing = (res, message) => res.status(404).json({ status: 'error', message });

// Only explicit admin writes initialize or enrich stored configuration.
async function editablePrices() {
  const found = await CustomizerPrices.findOne().sort({ lastUpdated: -1 });
  const prices = found || new CustomizerPrices(defaultPrices);
  prices.presetDesigns = withPatternPresets(prices).presetDesigns;
  return prices;
}

const getCustomizerPrices = async (req, res) => {
  try {
    const prices = await CustomizerPrices.findOne().sort({ lastUpdated: -1 });
    res.status(200).json({ status: 'ok', data: withPatternPresets(prices || defaultPrices) });
  } catch (error) { failure(res, 'Error fetching customizer prices', error); }
};

const updateCustomizerPrices = async (req, res) => {
  try {
    const prices = await editablePrices();
    Object.assign(prices, req.body, { updatedBy: req.user._id });
    prices.presetDesigns = withPatternPresets(prices).presetDesigns;
    const saved = await prices.save();
    res.status(200).json({ status: 'ok', message: 'Customizer prices updated successfully', data: withPatternPresets(saved) });
  } catch (error) { failure(res, 'Error updating customizer prices', error); }
};

const addPresetDesign = async (req, res) => {
  try {
    const prices = await editablePrices();
    const { name, price, preview, category = 'original', mode = 'graphic', repeat = 3 } = req.body;
    const id = Math.max(...prices.presetDesigns.map(preset => preset.id), 0) + 1;
    prices.presetDesigns.push({ id, name, price, preview, category, mode, repeat, isActive: true });
    prices.updatedBy = req.user._id;
    const saved = await prices.save();
    res.status(201).json({ status: 'ok', message: 'Preset design added successfully', data: withPatternPresets(saved) });
  } catch (error) { failure(res, 'Error adding preset design', error); }
};

const updatePresetDesign = async (req, res) => {
  try {
    const prices = await editablePrices();
    const preset = prices.presetDesigns.find(item => String(item.id) === String(req.params.designId));
    if (!preset) return missing(res, 'Preset design not found');
    Object.assign(preset, req.body, { id: preset.id });
    // Bundled artwork keeps its trusted asset path while admin pricing and
    // visibility changes remain configurable.
    prices.presetDesigns = withPatternPresets(prices).presetDesigns;
    prices.updatedBy = req.user._id;
    const saved = await prices.save();
    res.status(200).json({ status: 'ok', message: 'Preset design updated successfully', data: withPatternPresets(saved) });
  } catch (error) { failure(res, 'Error updating preset design', error); }
};

const deletePresetDesign = async (req, res) => {
  try {
    const prices = await editablePrices();
    const index = prices.presetDesigns.findIndex(item => String(item.id) === String(req.params.designId));
    if (index < 0) return missing(res, 'Preset design not found');
    const bundled = getPatternPreset(prices.presetDesigns[index].id);
    // A tombstone preserves removal across future in-memory catalog merges.
    if (bundled) prices.presetDesigns[index].isActive = false;
    else prices.presetDesigns.splice(index, 1);
    prices.updatedBy = req.user._id;
    const saved = await prices.save();
    res.status(200).json({ status: 'ok', message: bundled ? 'Preset design disabled successfully' : 'Preset design deleted successfully', data: withPatternPresets(saved) });
  } catch (error) { failure(res, 'Error deleting preset design', error); }
};

module.exports = { getCustomizerPrices, updateCustomizerPrices, addPresetDesign, updatePresetDesign, deletePresetDesign };
