// Driver monthly salary endpoints: JSON summary, PDF token, PDF download.
const Customer = require('../models/Customer');
const Vehicle = require('../models/Vehicle');
const { buildDriverMonthlySummaryPdf, buildDriverMonthlySummariesPdf, formatMonth } = require('../utils/pdfGenerator');
const { signPdfToken } = require('../middleware/auth');
const {
  getLatestCalculableSalaryMonth,
  getProvisionalSalaryMonth,
  validateSalaryMonth,
  calculateDriverMonthlySalary,
} = require('../utils/salary');

// GET /api/v1/customers/:customerId/users/:userId/salary?month=YYYY-MM
async function getDriverMonthlySalary(req, res) {
  const { customerId, userId } = req.params;
  const month = req.query.month || getLatestCalculableSalaryMonth();
  const today = new Date();
  const previewRequested = req.query.preview === 'true';
  const isProvisional = previewRequested && month === getProvisionalSalaryMonth(today);
  const monthError = validateSalaryMonth(month, today, previewRequested);
  if (monthError) return res.status(400).json({ error: monthError });

  const summary = await calculateDriverMonthlySalary(customerId, userId, month);
  if (!summary) return res.status(404).json({ error: 'Driver not found' });
  const { driver, ...response } = summary;
  res.json({ ...response, isProvisional });
}

// `driver` query param picks whose PDF to build: the regular driver (default) or the temporary driver.
function getPdfTarget(req) {
  return req.query.driver === 'temporary' ? 'temporary' : 'regular';
}

// `firstPageOnly=true` returns just the salary calculation page, without the per-trip pages.
function getFirstPageOnly(req) {
  return req.query.firstPageOnly === 'true';
}

// POST /api/v1/customers/:customerId/users/:userId/monthly-summary/token?month=YYYY-MM&driver=regular|temporary
// Issues a short-lived token so the browser can open the PDF URL directly in a new tab and
// pick up the Content-Disposition filename (blob URLs always save as a random UUID).
async function createDriverMonthlySummaryToken(req, res) {
  const { customerId, userId } = req.params;
  const month = req.query.month || getLatestCalculableSalaryMonth();
  const monthError = validateSalaryMonth(month, new Date(), req.query.preview === 'true');
  if (monthError) return res.status(400).json({ error: monthError });
  const token = signPdfToken(req.user, { customerId, userId, month, which: getPdfTarget(req), firstPageOnly: getFirstPageOnly(req) });
  res.json({ token });
}

// GET /api/v1/customers/:customerId/users/:userId/monthly-summary?month=YYYY-MM&driver=regular|temporary
async function downloadDriverMonthlySummary(req, res) {
  const { customerId, userId } = req.params;
  const month = req.query.month || getLatestCalculableSalaryMonth();
  const which = getPdfTarget(req);
  const firstPageOnly = getFirstPageOnly(req);
  const monthError = validateSalaryMonth(month, new Date(), req.query.preview === 'true');
  if (monthError) return res.status(400).json({ error: monthError });
  if (req.user.scope && (req.user.customerId !== customerId || req.user.userId !== userId || req.user.month !== month || (req.user.which || 'regular') !== which || Boolean(req.user.firstPageOnly) !== firstPageOnly)) {
    return res.status(403).json({ error: 'Token is not valid for this report' });
  }
  const summary = await calculateDriverMonthlySalary(customerId, userId, month);
  if (!summary) return res.status(404).json({ error: 'Driver not found' });
  if (which === 'temporary' && !summary.temporaryDriver) {
    return res.status(404).json({ error: 'No temporary driver is recorded for this month' });
  }
  const [vehicle, customer] = await Promise.all([
    summary.driver.vehicle ? Vehicle.findById(summary.driver.vehicle).select('vehicleNumber') : null,
    Customer.findById(customerId).select('companyName'),
  ]);
  const pdfBuffer = await buildDriverMonthlySummaryPdf({
    driver: summary.driver,
    vehicle,
    customer,
    summary,
    which,
    firstPageOnly,
  });
  const personName = which === 'temporary'
    ? `${summary.temporaryDriver.name}-Temporary`
    : (summary.driver?.name || summary.driver?.username);
  const monthlyFilename = [
    cleanFilenamePart(customer?.companyName),
    cleanFilenamePart(personName),
    cleanFilenamePart(formatMonth(month)),
  ].join('-');
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${monthlyFilename}.pdf"`);
  res.send(pdfBuffer);
}

const cleanFilenamePart = (value) => String(value || 'Unknown').trim()
  .replace(/[\\/:*?"<>|]+/g, '-')
  .replace(/\s+/g, '-');

// POST /api/v1/customers/:customerId/monthly-summaries/pdf?month=YYYY-MM
// Body: { userIds: [...], firstPageOnly?: boolean }. Returns one PDF with every listed driver's sheet.
async function downloadMonthlySummariesPdf(req, res) {
  const { customerId } = req.params;
  const month = req.query.month || getLatestCalculableSalaryMonth();
  const monthError = validateSalaryMonth(month);
  if (monthError) return res.status(400).json({ error: monthError });
  const userIds = Array.isArray(req.body?.userIds) ? req.body.userIds.map(String) : [];
  if (userIds.length === 0) return res.status(400).json({ error: 'userIds is required' });
  if (userIds.length > 200) return res.status(400).json({ error: 'Too many drivers in one request' });
  const firstPageOnly = req.body?.firstPageOnly === true;

  const summaries = [];
  for (const userId of userIds) {
    const summary = await calculateDriverMonthlySalary(customerId, userId, month);
    if (summary) summaries.push(summary);
  }
  if (summaries.length === 0) return res.status(404).json({ error: 'No drivers found' });

  const customer = await Customer.findById(customerId).select('companyName');
  const entries = await Promise.all(summaries.map(async (summary) => ({
    driver: summary.driver,
    vehicle: summary.driver.vehicle ? await Vehicle.findById(summary.driver.vehicle).select('vehicleNumber') : null,
    customer,
    summary,
    which: 'regular',
    firstPageOnly,
  })));
  const pdfBuffer = await buildDriverMonthlySummariesPdf(entries);
  const filename = [
    cleanFilenamePart(customer?.companyName),
    'Salary',
    cleanFilenamePart(formatMonth(month)),
  ].join('-');
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${filename}.pdf"`);
  res.send(pdfBuffer);
}

module.exports = {
  getDriverMonthlySalary,
  createDriverMonthlySummaryToken,
  downloadDriverMonthlySummary,
  downloadMonthlySummariesPdf,
};
