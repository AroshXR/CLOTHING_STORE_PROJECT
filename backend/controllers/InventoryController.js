const logger = require('../utils/logger').child({ component: 'InventoryController' });
const MaterialInventory = require('../models/MaterialInventoryModel');

// Keep inventory operations available if the optional email service cannot load.
let sendLowStockAlert;
try {
  const emailService = require('../services/emailService');
  sendLowStockAlert = emailService.sendLowStockAlert;
} catch (error) {
  logger.error('Email service not available', { error });
  sendLowStockAlert = async (item) => {
    logger.warn('Low stock email skipped: email service is unavailable', { itemId: String(item._id) });
    return { success: false, error: 'Email service is unavailable' };
  };
}

// Export inventory as CSV
exports.exportCSV = async (_req, res) => {
  try {
    const items = await MaterialInventory.find().sort({ itemName: 1 });
    const headers = [
      'itemName','description','quantity','unit','unitPrice','totalValue','supplierName','category','location','minimumStock','status'
    ];
    const rows = items.map(it => ([
      it.itemName ?? '',
      (it.description ?? '').toString().replace(/\n/g, ' ').replace(/\r/g, ' '),
      it.quantity ?? 0,
      it.unit ?? '',
      it.unitPrice ?? 0,
      it.totalValue ?? (Number(it.unitPrice||0) * Number(it.quantity||0)),
      it.supplierName ?? '',
      it.category ?? '',
      it.location ?? '',
      it.minimumStock ?? '',
      it.status ?? '',
    ]));
    const escape = (v) => {
      const s = String(v ?? '');
      return /[,\"]/.test(s) ? '"' + s.replace(/\"/g, '""') + '"' : s;
    };
    const csv = [headers.join(','), ...rows.map(r => r.map(escape).join(','))].join('\n');
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="inventory_export.csv"');
    return res.status(200).send(csv);
  } catch (error) {
    logger.error('Error exporting CSV', { error });
    return res.status(500).json({ message: 'Error exporting CSV', error: error.message });
  }
};

// Import inventory from CSV (expects JSON body: { csv: string })
exports.importCSV = async (req, res) => {
  try {
    const { csv } = req.body || {};
    if (!csv || typeof csv !== 'string') {
      return res.status(400).json({ message: 'CSV content is required in body.csv' });
    }

    const lines = csv.split(/\r?\n/).filter(l => l.trim().length > 0);
    if (lines.length === 0) return res.status(400).json({ message: 'CSV is empty' });
    const header = lines[0].split(',').map(h => h.trim());

    const idx = (name) => header.findIndex(h => h.toLowerCase() === name.toLowerCase());
    const col = {
      itemName: idx('itemName'), description: idx('description'), quantity: idx('quantity'), unit: idx('unit'),
      unitPrice: idx('unitPrice'), supplierName: idx('supplierName'), category: idx('category'), location: idx('location'),
      minimumStock: idx('minimumStock'), status: idx('status')
    };
    if (col.itemName === -1) return res.status(400).json({ message: 'CSV must include itemName column' });

    let created = 0, updated = 0, errors = 0;
    const payloads = [];

    for (let i = 1; i < lines.length; i++) {
      const raw = lines[i];
      // simple CSV split respecting quoted commas
      const cells = [];
      let cur = '', inQ = false;
      for (let j = 0; j < raw.length; j++) {
        const ch = raw[j];
        if (ch === '"') { inQ = !inQ; continue; }
        if (ch === ',' && !inQ) { cells.push(cur); cur = ''; } else { cur += ch; }
      }
      cells.push(cur);

      const read = (idx) => idx >= 0 ? (cells[idx] ?? '').trim() : '';
      try {
        const itemName = read(col.itemName);
        if (!itemName) continue;
        const rawSupplierName = read(col.supplierName);
        const rawQty = read(col.quantity);
        const rawPrice = read(col.unitPrice);
        const rawMin = read(col.minimumStock);
        const quantity = rawQty === '' ? 0 : Number(rawQty);
        const unitPrice = rawPrice === '' ? 0 : Number(rawPrice);
        const minimumStock = rawMin === '' ? 0 : Number(rawMin);
        if (!Number.isFinite(quantity) || quantity < 0 || !Number.isFinite(unitPrice) || unitPrice < 0 || !Number.isFinite(minimumStock) || minimumStock < 0) {
          errors += 1;
          continue;
        }
        const computedStatus = quantity === 0 ? 'out_of_stock' : quantity <= minimumStock ? 'low_stock' : 'available';
        const payload = {
          itemName,
          description: read(col.description),
          quantity,
          unit: read(col.unit) || 'pieces',
          unitPrice,
          totalValue: quantity * unitPrice,
          ...(rawSupplierName ? { supplierName: rawSupplierName } : {}),
          category: read(col.category) || 'Materials',
          location: read(col.location) || 'Main Warehouse',
          minimumStock,
          status: computedStatus,
          lastUpdated: new Date()
        };
        payloads.push({ rawSupplierName, payload });
      } catch (e) {
        logger.warn('Inventory CSV row could not be parsed', { error: e });
        errors += 1;
      }
    }

    if (payloads.length) {
      // Deduplicate repeated rows within the same CSV (latest row wins per key)
      const dedupedMap = new Map();
      for (const entry of payloads) {
        const dedupKey = entry.rawSupplierName ? `${entry.payload.itemName}::${entry.rawSupplierName}` : `${entry.payload.itemName}::`;
        dedupedMap.set(dedupKey, entry);
      }
      const uniqueEntries = [...dedupedMap.values()];

      const existingDocs = await MaterialInventory.find({
        itemName: { $in: uniqueEntries.map(e => e.payload.itemName) }
      }).select('_id itemName supplierName').lean();
      const existingByKey = new Map();
      const existingByName = new Map();
      for (const doc of existingDocs) {
        existingByKey.set(`${doc.itemName}::${doc.supplierName || ''}`, doc._id);
        if (!existingByName.has(doc.itemName)) existingByName.set(doc.itemName, doc._id);
      }

      const bulkOps = [];
      for (const { rawSupplierName, payload } of uniqueEntries) {
        const matchId = rawSupplierName
          ? existingByKey.get(`${payload.itemName}::${rawSupplierName}`)
          : existingByName.get(payload.itemName);
        if (matchId) {
          bulkOps.push({ updateOne: { filter: { _id: matchId }, update: { $set: payload } } });
          updated += 1;
        } else {
          const insertDoc = { ...payload, supplierName: rawSupplierName || 'Unknown' };
          const validationError = new MaterialInventory(insertDoc).validateSync();
          if (validationError) {
            errors += 1;
            continue;
          }
          bulkOps.push({ insertOne: { document: insertDoc } });
          created += 1;
        }
      }
      if (bulkOps.length) await MaterialInventory.bulkWrite(bulkOps);
    }

    return res.status(200).json({ message: 'Import complete', created, updated, errors });
  } catch (error) {
    logger.error('Error importing CSV', { error });
    return res.status(500).json({ message: 'Error importing CSV', error: error.message });
  }
};

// Get all inventory items
exports.getAllInventoryItems = async (req, res) => {
  try {
    const { status, supplierId, category, search } = req.query;
    let query = {};
    
    // Apply filters
    if (status) query.status = status;
    if (supplierId) query.supplierId = supplierId;
    if (category) query.category = category;
    if (typeof search === 'string' && search.trim()) {
      const safeSearch = search.trim().slice(0, 200).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      query.$or = [
        { itemName: { $regex: safeSearch, $options: 'i' } },
        { description: { $regex: safeSearch, $options: 'i' } }
      ];
    }
    
    const items = await MaterialInventory.find(query)
      .populate('supplierId', 'name email')
      .sort({ createdAt: -1 });
    
    res.status(200).json(items);
  } catch (error) {
    logger.error('Error fetching inventory items', { error });
    res.status(500).json({ message: 'Error fetching inventory items', error: error.message });
  }
};

// Get single inventory item
exports.getInventoryItem = async (req, res) => {
  try {
    const item = await MaterialInventory.findById(req.params.id)
      .populate('supplierId', 'name email contactInfo')
      .populate('orderId');
    
    if (!item) {
      return res.status(404).json({ message: 'Inventory item not found' });
    }
    
    res.status(200).json(item);
  } catch (error) {
    logger.error('Error fetching inventory item', { error });
    res.status(500).json({ message: 'Error fetching inventory item', error: error.message });
  }
};

// Create new inventory item (manual entry)
exports.createInventoryItem = async (req, res) => {
  try {
    const item = new MaterialInventory(req.body);
    const savedItem = await item.save();
    
    const populatedItem = await MaterialInventory.findById(savedItem._id)
      .populate('supplierId', 'name email');
    
    res.status(201).json(populatedItem);
  } catch (error) {
    logger.error('Error creating inventory item', { error });
    res.status(400).json({ message: 'Error creating inventory item', error: error.message });
  }
};

// Update inventory item
exports.updateInventoryItem = async (req, res) => {
  try {
    const item = await MaterialInventory.findById(req.params.id);
    if (!item) {
      return res.status(404).json({ message: 'Inventory item not found' });
    }
    const allowed = ['itemName', 'description', 'quantity', 'unit', 'unitPrice', 'supplierId', 'supplierName', 'category', 'location', 'minimumStock', 'notes'];
    for (const field of allowed) {
      if (req.body[field] !== undefined) item[field] = req.body[field];
    }
    const saved = await item.save();
    await saved.populate('supplierId', 'name email');
    res.status(200).json(saved);
  } catch (error) {
    logger.error('Error updating inventory item', { error });
    res.status(400).json({ message: 'Error updating inventory item', error: error.message });
  }
};

// Delete inventory item
exports.deleteInventoryItem = async (req, res) => {
  try {
    const item = await MaterialInventory.findByIdAndDelete(req.params.id);
    
    if (!item) {
      return res.status(404).json({ message: 'Inventory item not found' });
    }
    
    res.status(200).json({ message: 'Inventory item deleted successfully' });
  } catch (error) {
    logger.error('Error deleting inventory item', { error });
    res.status(500).json({ message: 'Error deleting inventory item', error: error.message });
  }
};

// Update item quantity (for stock adjustments)
exports.updateItemQuantity = async (req, res) => {
  try {
    const { quantity, reason } = req.body;
    const numericQty = Number(quantity);
    
    if (quantity === undefined || quantity === null || quantity === '' || !Number.isFinite(numericQty) || numericQty < 0) {
      return res.status(400).json({ message: 'Quantity must be a non-negative number' });
    }
    
    const item = await MaterialInventory.findById(req.params.id);
    
    if (!item) {
      return res.status(404).json({ message: 'Inventory item not found' });
    }
    
    const oldQuantity = item.quantity;
    const oldStatus = item.status;
    
    item.quantity = numericQty;
    item.description = `${item.description || ''} | Quantity adjusted from ${oldQuantity} to ${numericQty}. Reason: ${reason || 'Manual adjustment'}`;
    
    const updatedItem = await item.save();
    
    // Check if item became low stock or out of stock and send email alert
    if (updatedItem.status !== oldStatus && (updatedItem.status === 'low_stock' || updatedItem.status === 'out_of_stock')) {
      try {
        const result = await sendLowStockAlert(updatedItem);
        if (result?.success) logger.info('Low stock alert sent', { itemId: String(updatedItem._id) });
        else logger.warn('Low stock alert was not sent', { itemId: String(updatedItem._id), reason: result?.error });
      } catch (emailError) {
        logger.error('Failed to send low stock alert:', emailError);
      }
    }
    
    res.status(200).json({
      item: updatedItem,
      message: `Quantity updated from ${oldQuantity} to ${numericQty}`,
      alertSent: updatedItem.status !== oldStatus && (updatedItem.status === 'low_stock' || updatedItem.status === 'out_of_stock')
    });
  } catch (error) {
    logger.error('Error updating quantity', { error });
    res.status(400).json({ message: 'Error updating quantity', error: error.message });
  }
};

// Use item function - decreases quantity when items are used in production
exports.useItem = async (req, res) => {
  try {
    const { quantityUsed, reason, usedBy } = req.body;
    const numericUsed = Number(quantityUsed);
    
    if (!Number.isFinite(numericUsed) || numericUsed <= 0) {
      return res.status(400).json({ message: 'Quantity used must be a positive number' });
    }
    
    const existing = await MaterialInventory.findById(req.params.id).select('quantity status unit').lean();
    if (!existing) {
      return res.status(404).json({ message: 'Inventory item not found' });
    }
    const oldStatus = existing.status;

    const item = await MaterialInventory.findOneAndUpdate(
      { _id: req.params.id, quantity: { $gte: numericUsed } },
      { $inc: { quantity: -numericUsed } },
      { new: true }
    );
    if (!item) {
      return res.status(400).json({ 
        message: `Insufficient stock. Available: ${existing.quantity} ${existing.unit}, Requested: ${numericUsed} ${existing.unit}` 
      });
    }
    
    const oldQuantity = item.quantity + numericUsed;
    
    // Add usage log to description and run pre('save') to update totalValue/status
    const usageLog = `Used ${numericUsed} ${item.unit} on ${new Date().toLocaleDateString()}. Reason: ${reason || 'Production use'}${usedBy ? ` | Used by: ${usedBy}` : ''}`;
    item.description = item.description ? `${item.description} | ${usageLog}` : usageLog;
    
    const updatedItem = await item.save();
    
    // Check if item became low stock or out of stock after usage and send email alert
    if (updatedItem.status !== oldStatus && (updatedItem.status === 'low_stock' || updatedItem.status === 'out_of_stock')) {
      try {
        const result = await sendLowStockAlert(updatedItem);
        if (result?.success) logger.info('Low stock alert sent after usage', { itemId: String(updatedItem._id) });
        else logger.warn('Low stock alert was not sent after usage', { itemId: String(updatedItem._id), reason: result?.error });
      } catch (emailError) {
        logger.error('Failed to send low stock alert:', emailError);
      }
    }
    
    res.status(200).json({
      item: updatedItem,
      message: `Used ${quantityUsed} ${item.unit}. Remaining stock: ${updatedItem.quantity} ${item.unit}`,
      previousQuantity: oldQuantity,
      quantityUsed: quantityUsed,
      remainingStock: updatedItem.quantity,
      statusChanged: updatedItem.status !== oldStatus,
      alertSent: updatedItem.status !== oldStatus && (updatedItem.status === 'low_stock' || updatedItem.status === 'out_of_stock')
    });
  } catch (error) {
    logger.error('Error using item', { error });
    res.status(400).json({ message: 'Error using item', error: error.message });
  }
};

// Check and send low stock alerts for all items
exports.checkLowStockAlerts = async (req, res) => {
  try {
    const lowStockItems = await MaterialInventory.find({ 
      status: { $in: ['low_stock', 'out_of_stock'] } 
    });
    
    if (lowStockItems.length === 0) {
      return res.status(200).json({ 
        message: 'No low stock items found',
        itemsChecked: await MaterialInventory.countDocuments()
      });
    }
    
    const settled = await Promise.allSettled(lowStockItems.map(item => sendLowStockAlert(item)));
    const emailResults = settled.map((entry, idx) => {
      const item = lowStockItems[idx];
      if (entry.status === 'fulfilled') {
        return {
          itemName: item.itemName,
          status: item.status,
          emailSent: entry.value.success,
          error: entry.value.error || null
        };
      }
      return {
        itemName: item.itemName,
        status: item.status,
        emailSent: false,
        error: entry.reason?.message || 'Failed to send alert'
      };
    });
    
    res.status(200).json({
      message: `Processed ${lowStockItems.length} low stock items`,
      lowStockItems: lowStockItems.length,
      emailResults: emailResults,
      successfulEmails: emailResults.filter(r => r.emailSent).length,
      failedEmails: emailResults.filter(r => !r.emailSent).length
    });
  } catch (error) {
    logger.error('Error checking low stock alerts', { error });
    res.status(500).json({ message: 'Error checking low stock alerts', error: error.message });
  }
};

// Get inventory dashboard stats
exports.getInventoryStats = async (req, res) => {
  try {
    const [statusStats, categoryStats, lowStockAlerts] = await Promise.all([
      MaterialInventory.aggregate([
        { $group: { _id: '$status', count: { $sum: 1 }, totalValue: { $sum: '$totalValue' } } }
      ]),
      MaterialInventory.aggregate([
        { $group: { _id: '$category', count: { $sum: 1 }, totalValue: { $sum: '$totalValue' } } }
      ]),
      MaterialInventory.find({
        status: { $in: ['low_stock', 'out_of_stock'] }
      }).select('itemName quantity minimumStock status').lean()
    ]);

    const statusMap = new Map(statusStats.map(s => [s._id, s.count]));
    const totalItems = statusStats.reduce((sum, s) => sum + s.count, 0);
    const totalValue = statusStats.reduce((sum, s) => sum + (s.totalValue || 0), 0);

    res.status(200).json({
      totalItems,
      availableItems: statusMap.get('available') || 0,
      lowStockItems: statusMap.get('low_stock') || 0,
      outOfStockItems: statusMap.get('out_of_stock') || 0,
      totalValue,
      categoryStats,
      lowStockAlerts
    });
  } catch (error) {
    logger.error('Error fetching inventory stats', { error });
    res.status(500).json({ message: 'Error fetching inventory stats', error: error.message });
  }
};

// Get items by supplier
exports.getItemsBySupplier = async (req, res) => {
  try {
    const { supplierId } = req.params;
    
    const items = await MaterialInventory.find({ supplierId })
      .populate('supplierId', 'name email')
      .sort({ itemName: 1 });
    
    if (items.length === 0) {
      return res.status(404).json({ message: 'No items found for this supplier' });
    }
    
    res.status(200).json(items);
  } catch (error) {
    logger.error('Error fetching items by supplier', { error });
    res.status(500).json({ message: 'Error fetching items by supplier', error: error.message });
  }
};

// Search inventory items
exports.searchInventoryItems = async (req, res) => {
  try {
    const { query } = req.query;
    
    if (typeof query !== 'string' || !query.trim()) {
      return res.status(400).json({ message: 'Search query is required' });
    }
    const safeQuery = query.trim().slice(0, 200).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    
    const items = await MaterialInventory.find({
      $or: [
        { itemName: { $regex: safeQuery, $options: 'i' } },
        { description: { $regex: safeQuery, $options: 'i' } },
        { category: { $regex: safeQuery, $options: 'i' } },
        { supplierName: { $regex: safeQuery, $options: 'i' } }
      ]
    }).populate('supplierId', 'name email').limit(20);
    
    res.status(200).json(items);
  } catch (error) {
    logger.error('Error searching inventory items', { error });
    res.status(500).json({ message: 'Error searching inventory items', error: error.message });
  }
};
