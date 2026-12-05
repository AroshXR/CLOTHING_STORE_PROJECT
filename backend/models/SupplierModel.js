const mongoose = require('mongoose');

const supplierSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true
  },
  contact: {
    type: String,
    required: true,
    trim: true
  },
  email: {
    type: String,
    required: true,
    trim: true,
    lowercase: true
  },
  phone: {
    type: String,
    required: true,
    trim: true
  },
  status: {
    type: String,
    enum: ['active', 'inactive'],
    default: 'active'
  },
  companyDetails: {
    registrationNumber: {
      type: String,
      unique: true,
      sparse: true, // This allows multiple null values
      trim: true
    }
  },
  totalOrders: {
    type: Number,
    default: 0
  },
  lastOrder: {
    type: String,
    default: 'Never'
  },
  createdAt: {
    type: Date,
    default: Date.now
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
});

const supplierCounterSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  seq: { type: Number, default: 0 }
}, { collection: 'counters' });

const SupplierCounter = mongoose.models.SupplierCounter || mongoose.model('SupplierCounter', supplierCounterSchema);

// Generate automatic registration number using an atomic per-year counter
const generateRegistrationNumber = async () => {
  const currentYear = new Date().getFullYear();
  const prefix = `SUP${currentYear}`;

  let counter = await SupplierCounter.findByIdAndUpdate(
    prefix,
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );

  // If the counter was just initialized, seed past any pre-existing records using numeric max
  if (counter.seq === 1) {
    const existing = await mongoose.model('Supplier')
      .find({ 'companyDetails.registrationNumber': { $regex: `^${prefix}\\d+$` } })
      .select('companyDetails.registrationNumber')
      .lean();
    let maxExisting = 0;
    for (const doc of existing) {
      const parsed = parseInt(String(doc.companyDetails?.registrationNumber || '').slice(prefix.length), 10);
      if (Number.isFinite(parsed) && parsed > maxExisting) maxExisting = parsed;
    }
    if (maxExisting >= 1) {
      const bumped = await SupplierCounter.findOneAndUpdate(
        { _id: prefix, seq: { $lt: maxExisting + 1 } },
        { $set: { seq: maxExisting + 1 } },
        { new: true }
      );
      counter = bumped || await SupplierCounter.findByIdAndUpdate(
        prefix,
        { $inc: { seq: 1 } },
        { new: true }
      );
    }
  }

  return `${prefix}${String(counter.seq).padStart(3, '0')}`;
};

// Pre-save middleware to generate registration number and update timestamp
supplierSchema.pre('save', async function(next) {
  this.updatedAt = Date.now();
  
  // Generate registration number if it doesn't exist (for new suppliers)
  if (this.isNew && (!this.companyDetails || !this.companyDetails.registrationNumber)) {
    try {
      const registrationNumber = await generateRegistrationNumber();
      if (!this.companyDetails) {
        this.companyDetails = {};
      }
      this.companyDetails.registrationNumber = registrationNumber;
    } catch (error) {
      require('../utils/logger').error('Error generating supplier registration number', { error });
      return next(error);
    }
  }
  
  next();
});

module.exports = mongoose.model('Supplier', supplierSchema);
