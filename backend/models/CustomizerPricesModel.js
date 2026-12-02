const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const customizerPricesSchema = new Schema({
    // Base prices for different clothing types
    basePrices: Object.fromEntries(require('../config/garments').garmentTypes.map(type => [type, { type: Number, required: true, min: 0, default: 25 }])),
    
    // Size extra prices
    sizePrices: {
        S: { type: Number, min: 0, default: 0 },
        M: { type: Number, min: 0, default: 0 },
        L: { type: Number, min: 0, default: 3 },
        XL: { type: Number, min: 0, default: 5 },
        XXL: { type: Number, min: 0, default: 8 }
    },
    
    // Preset design prices
    presetDesigns: [{
        id: { type: Number, required: true },
        name: { type: String, required: true },
        price: { type: Number, required: true, min: 0 },
        preview: { type: String, required: true },
        category: { type: String, enum: ['original', 'tropical', 'stripes'], default: 'original' },
        mode: { type: String, enum: ['graphic', 'repeat'], default: 'graphic' },
        repeat: { type: Number, min: 1, max: 10, default: 3 },
        isActive: { type: Boolean, default: true }
    }],
    
    // Custom upload price
    customUploadPrice: {
        type: Number,
        required: true,
        min: 0,
        default: 25
    },
    
    customTextPrice: { type: Number, min: 0, default: 0 },
    // Metadata
    lastUpdated: {
        type: Date,
        default: Date.now
    },
    updatedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
    }
});

// Update lastUpdated timestamp before saving
customizerPricesSchema.pre('save', function(next) {
    this.lastUpdated = new Date();
    next();
});

module.exports = mongoose.model("CustomizerPrices", customizerPricesSchema);
