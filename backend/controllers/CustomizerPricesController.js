const mongoose = require("mongoose");
const CustomizerPrices = require("../models/CustomizerPricesModel");
const { defaultPrices } = require("../config/commerce");

// Get current customizer prices (read-only; falls back to defaults without mutating DB)
const getCustomizerPrices = async (req, res) => {
    try {
        const prices = await CustomizerPrices.findOne().sort({ lastUpdated: -1 }).lean();
        res.status(200).json({
            status: "ok",
            data: prices || defaultPrices
        });
    } catch (error) {
        res.status(500).json({
            status: "error",
            message: "Error fetching customizer prices",
            error: error.message
        });
    }
};

// Update customizer prices (Admin only)
const updateCustomizerPrices = async (req, res) => {
    try {
        const updateData = {};
        for (const field of ['basePrices', 'sizePrices', 'presetDesigns', 'customUploadPrice', 'customTextPrice']) {
            if (req.body[field] !== undefined) updateData[field] = req.body[field];
        }
        updateData.updatedBy = req.user._id;
        
        let prices = await CustomizerPrices.findOne().sort({ lastUpdated: -1 });
        
        if (!prices) {
            prices = new CustomizerPrices(updateData);
        } else {
            Object.assign(prices, updateData);
        }
        
        const savedPrices = await prices.save();
        
        res.status(200).json({
            status: "ok",
            message: "Customizer prices updated successfully",
            data: savedPrices
        });
    } catch (error) {
        const status = error.name === 'ValidationError' ? 400 : 500;
        res.status(status).json({
            status: "error",
            message: status === 400 ? "Invalid customizer prices" : "Error updating customizer prices",
            error: error.message
        });
    }
};

// Add new preset design
const addPresetDesign = async (req, res) => {
    try {
        const { name, price, preview } = req.body;
        
        let prices = await CustomizerPrices.findOne().sort({ lastUpdated: -1 });
        
        if (!prices) {
            return res.status(404).json({
                status: "error",
                message: "No customizer prices found. Please initialize prices first."
            });
        }
        
        // Generate new ID
        const maxId = Math.max(...prices.presetDesigns.map(d => d.id), 0);
        const newDesign = {
            id: maxId + 1,
            name,
            price,
            preview,
            isActive: true
        };
        
        prices.presetDesigns.push(newDesign);
        prices.updatedBy = req.user._id;
        
        const savedPrices = await prices.save();
        
        res.status(201).json({
            status: "ok",
            message: "Preset design added successfully",
            data: savedPrices
        });
    } catch (error) {
        res.status(500).json({
            status: "error",
            message: "Error adding preset design",
            error: error.message
        });
    }
};

// Update preset design
const updatePresetDesign = async (req, res) => {
    try {
        const { designId } = req.params;
        const updateData = req.body;
        
        let prices = await CustomizerPrices.findOne().sort({ lastUpdated: -1 });
        
        if (!prices) {
            return res.status(404).json({
                status: "error",
                message: "No customizer prices found"
            });
        }
        
        const designIndex = prices.presetDesigns.findIndex(d => d.id == designId);
        
        if (designIndex === -1) {
            return res.status(404).json({
                status: "error",
                message: "Preset design not found"
            });
        }
        
        // Update only whitelisted fields on the preset design
        for (const field of ['name', 'price', 'preview', 'isActive']) {
            if (updateData[field] !== undefined) prices.presetDesigns[designIndex][field] = updateData[field];
        }
        prices.updatedBy = req.user._id;
        
        const savedPrices = await prices.save();
        
        res.status(200).json({
            status: "ok",
            message: "Preset design updated successfully",
            data: savedPrices
        });
    } catch (error) {
        const status = error.name === 'ValidationError' ? 400 : 500;
        res.status(status).json({
            status: "error",
            message: status === 400 ? "Invalid preset design data" : "Error updating preset design",
            error: error.message
        });
    }
};

// Delete preset design
const deletePresetDesign = async (req, res) => {
    try {
        const { designId } = req.params;
        
        let prices = await CustomizerPrices.findOne().sort({ lastUpdated: -1 });
        
        if (!prices) {
            return res.status(404).json({
                status: "error",
                message: "No customizer prices found"
            });
        }
        
        const designIndex = prices.presetDesigns.findIndex(d => d.id == designId);
        
        if (designIndex === -1) {
            return res.status(404).json({
                status: "error",
                message: "Preset design not found"
            });
        }
        
        // Remove the design
        prices.presetDesigns.splice(designIndex, 1);
        prices.updatedBy = req.user._id;
        
        const savedPrices = await prices.save();
        
        res.status(200).json({
            status: "ok",
            message: "Preset design deleted successfully",
            data: savedPrices
        });
    } catch (error) {
        res.status(500).json({
            status: "error",
            message: "Error deleting preset design",
            error: error.message
        });
    }
};

module.exports = {
    getCustomizerPrices,
    updateCustomizerPrices,
    addPresetDesign,
    updatePresetDesign,
    deletePresetDesign
};
