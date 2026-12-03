const analytics = require('../services/adminAnalyticsService');
const reports = require('../services/adminReportService');
const SiteSettings = require('../models/SiteSettings');
const HttpError = require('../utils/HttpError');

exports.dashboard = async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ status: 'ok', data: await analytics.dashboard(req.query, req.user) });
};
exports.report = async (req, res) => {
  const format = req.query.format || 'csv';
  if (!['csv', 'xlsx', 'pdf'].includes(format)) throw new HttpError(400, 'Select CSV, Excel or PDF');
  const data = await analytics.report(req.query, req.user, format === 'pdf' ? 2000 : 100000);
  const branding = await SiteSettings.findOne().select('name').lean() || { name: 'Your Store' };
  const content = await reports[format](data, branding);
  res.set('Cache-Control', 'no-store');
  res.attachment(`sales-report-${data.filters.from || 'all'}-${data.filters.to || 'time'}.${format}`);
  res.type({ csv: 'text/csv; charset=utf-8', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', pdf: 'application/pdf' }[format]);
  res.send(content);
};
