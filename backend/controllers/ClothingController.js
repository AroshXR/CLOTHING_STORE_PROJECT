const logger = require('../utils/logger').child({ component: 'ClothingController' });
const { isAdmin } = require('../middleware/auth');
const ClothingItem = require('../models/ClothingItemModel');
const Order = require('../models/OrderModel');

exports.getAll = async (req, res) => {
  try {
    const { status = 'active', q, category, brand, material, color, size, minPrice, maxPrice } = req.query;
    const query = {};
    query.status = isAdmin(req.user) ? status : 'active';
    if (typeof q === 'string' && q.trim()) {
      const safeQ = q.trim().slice(0, 200).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      query.name = { $regex: safeQ, $options: 'i' };
    }
    if (category) query.category = category;
    if (brand) query.brand = brand;
    if (material) query.material = material;
    if (color) query.colors = { $in: [color] };
    if (size) query.sizes = { $in: [size] };
    if (minPrice || maxPrice) {
      query.price = {};
      if (minPrice) query.price.$gte = Number(minPrice);
      if (maxPrice) query.price.$lte = Number(maxPrice);
    }
    const items = await ClothingItem.find(query).sort({ createdAt: -1 }).lean();
    return res.status(200).json(items);
  } catch (err) {
    logger.error('Error fetching clothing items:', err);
    return res.status(500).json({ message: 'Failed to fetch clothing items' });
  }
};

// Generate a report for selected clothing items
exports.report = async (req, res) => {
  try {
    const { ids } = req.body || {};
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ message: 'ids array is required' });
    }

    const items = await ClothingItem.find({ _id: { $in: ids } }).lean();
    const data = items.map((it) => {
      const reviews = Array.isArray(it.reviews) ? it.reviews : [];
      const totalReviews = reviews.length;
      const averageRating = totalReviews > 0 ? (reviews.reduce((s, r) => s + (r.rating || 0), 0) / totalReviews) : 0;
      const timeline = reviews
        .map(r => ({ date: r.createdAt, rating: r.rating, username: r.username || 'Anonymous', comment: r.comment || '' }))
        .sort((a, b) => new Date(a.date) - new Date(b.date));

      return {
        _id: it._id,
        name: it.name,
        brand: it.brand,
        category: it.category,
        material: it.material,
        price: it.price,
        stock: it.stock,
        status: it.status,
        rating: Number.isFinite(it.rating) ? it.rating : averageRating,
        numReviews: it.numReviews || totalReviews,
        createdAt: it.createdAt,
        timeline,
      };
    });

    res.json({ count: data.length, data });
  } catch (err) {
    logger.error('Error generating clothing report:', err);
    res.status(500).json({ message: 'Failed to generate report' });
  }
};

// Sales and revenue time series for selected clothing items
// Body: { ids: ["..."], startDate?: ISO, endDate?: ISO, granularity?: 'day'|'week'|'month', groupBy?: 'item' }
exports.salesTimeSeries = async (req, res) => {
  try {
    const { ids, startDate, endDate, granularity = 'day', groupBy } = req.body || {};
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ message: 'ids array is required' });
    }

    // Build match stage (exclude cancelled and failed orders)
    const match = { ItemID: { $in: ids }, status: { $nin: ['cancelled', 'failed'] } };
    if (startDate || endDate) {
      match.CreatedAt = {};
      if (startDate) match.CreatedAt.$gte = new Date(startDate);
      if (endDate) match.CreatedAt.$lte = new Date(endDate);
    }

    // Determine grouping key
    // Prefer $dateTrunc if available, fallback to $dateToString format
    let groupId;
    let sortKey;
    let projectDateExpr;
    if (["day", "week", "month"].includes(granularity)) {
      // Attempt to use $dateTrunc (MongoDB 5.0+)
      groupId = {
        $dateTrunc: {
          date: "$CreatedAt",
          unit: granularity,
          binSize: 1,
          timezone: 'UTC'
        }
      };
      sortKey = { _id: 1 };
      projectDateExpr = "$_id";
    } else {
      return res.status(400).json({ message: 'Invalid granularity. Use day, week, or month.' });
    }

    let responsePayload;
    if (groupBy === 'item') {
      // group by item and date bucket
      const pipeline = [
        { $match: match },
        {
          $group: {
            _id: { bucket: groupId, item: "$ItemID" },
            totalQuantity: { $sum: "$quantity" },
            totalRevenue: { $sum: "$Price" },
          }
        },
        { $sort: { "_id.bucket": 1, "_id.item": 1 } },
        {
          $project: {
            _id: 0,
            date: "$_id.bucket",
            itemId: "$_id.item",
            quantity: "$totalQuantity",
            revenue: { $round: ["$totalRevenue", 2] }
          }
        }
      ];

      const rows = await Order.aggregate(pipeline);
      // Map item names
      const uniqueIds = [...new Set(rows.map(r => r.itemId))];
      const items = await ClothingItem.find({ _id: { $in: uniqueIds } }, { name: 1, brand: 1 }).lean();
      const labelMap = new Map(items.map(it => [String(it._id), `${it.name}${it.brand ? ` (${it.brand})` : ''}`]));
      const grouped = new Map();
      for (const r of rows) {
        const key = String(r.itemId);
        if (!grouped.has(key)) grouped.set(key, []);
        grouped.get(key).push({ date: r.date, quantity: r.quantity, revenue: r.revenue });
      }
      responsePayload = {
        granularity,
        groupBy: 'item',
        series: Array.from(grouped.entries()).map(([itemId, data]) => ({
          itemId,
          label: labelMap.get(itemId) || itemId,
          data
        }))
      };
    } else {
      // combined totals
      const pipeline = [
        { $match: match },
        {
          $group: {
            _id: groupId,
            totalQuantity: { $sum: "$quantity" },
            totalRevenue: { $sum: "$Price" },
          }
        },
        { $sort: sortKey },
        {
          $project: {
            _id: 0,
            date: projectDateExpr,
            quantity: "$totalQuantity",
            revenue: { $round: ["$totalRevenue", 2] }
          }
        }
      ];

      const series = await Order.aggregate(pipeline);
      responsePayload = { granularity, data: series };
    }

    return res.status(200).json(responsePayload);
  } catch (err) {
    logger.error('Error generating sales time series:', err);
    return res.status(500).json({ message: 'Failed to generate sales time series' });
  }
};

exports.getById = async (req, res) => {
  try {
    const item = await ClothingItem.findById(req.params.id);
    if (!item || (item.status !== 'active' && !isAdmin(req.user))) {
      return res.status(404).json({ message: 'Item not found' });
    }
    return res.status(200).json(item);
  } catch (err) {
    logger.error('Error fetching clothing item:', err);
    return res.status(500).json({ message: 'Failed to fetch clothing item' });
  }
};

exports.create = async (req, res) => {
  try {
    const item = new ClothingItem(req.body);
    const saved = await item.save();
    return res.status(201).json(saved);
  } catch (err) {
    logger.error('Error creating clothing item:', err);
    return res.status(400).json({ message: 'Failed to create clothing item', error: err.message });
  }
};

exports.update = async (req, res) => {
  try {
    const allowed = ['name', 'description', 'price', 'category', 'brand', 'material', 'colors', 'sizes', 'variants', 'stock', 'imageUrl', 'gallery', 'tags', 'status'];
    const updatePayload = {};
    for (const field of allowed) {
      if (req.body[field] !== undefined) updatePayload[field] = req.body[field];
    }
    const updated = await ClothingItem.findByIdAndUpdate(req.params.id, { $set: updatePayload }, { new: true, runValidators: true });
    if (!updated) {
      return res.status(404).json({ message: 'Item not found' });
    }
    return res.status(200).json(updated);
  } catch (err) {
    logger.error('Error updating clothing item:', err);
    return res.status(400).json({ message: 'Failed to update clothing item', error: err.message });
  }
};

exports.remove = async (req, res) => {
  try {
    const deleted = await ClothingItem.findByIdAndUpdate(req.params.id, { $set: { status: 'archived' } }, { new: true, runValidators: true });
    if (!deleted) {
      return res.status(404).json({ message: 'Item not found' });
    }
    return res.status(200).json({ message: 'Item archived; order and stock history retained' });
  } catch (err) {
    logger.error('Error deleting clothing item:', err);
    return res.status(500).json({ message: 'Failed to delete clothing item' });
  }
};

exports.addReview = async (req, res) => {
  try {
    const { rating, comment } = req.body;
    const numericRating = Number(rating);
    if (rating === undefined || rating === null || rating === '' || !Number.isFinite(numericRating) || numericRating < 1 || numericRating > 5) {
      return res.status(400).json({ message: 'Rating must be a number between 1 and 5' });
    }
    const item = await ClothingItem.findById(req.params.id);
    if (!item || item.status !== 'active') return res.status(404).json({ message: 'Item not found' });
    const reviewerId = req.user?._id;
    if (!reviewerId) return res.status(401).json({ message: 'Authentication required' });
    if (item.reviews.some((r) => r.userId && String(r.userId) === String(reviewerId))) {
      return res.status(409).json({ message: 'You have already reviewed this item' });
    }
    item.reviews.push({
      rating: numericRating,
      comment: typeof comment === 'string' ? comment.trim() : '',
      username: req.user.username || 'Customer',
      userId: reviewerId
    });
    item.numReviews = item.reviews.length;
    item.rating = item.reviews.reduce((sum, r) => sum + (r.rating || 0), 0) / (item.numReviews || 1);
    await item.save();
    return res.status(201).json({ message: 'Review added', reviews: item.reviews, rating: item.rating, numReviews: item.numReviews });
  } catch (err) {
    logger.error('Error adding review:', err);
    return res.status(500).json({ message: 'Failed to add review' });
  }
};


