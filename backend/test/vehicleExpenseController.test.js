const test = require('node:test');
const assert = require('node:assert/strict');
const { createVehicleExpense } = require('../src/controllers/vehicleExpenseController');

function fakeRes() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('rejects a note longer than the 500 character limit with a 400 instead of a 500', async () => {
  const req = {
    user: { id: 'u1', role: 'customer_admin' },
    body: { vehicleId: 'v1', category: 'Insurance', amount: '100', date: '2026-12-01', note: 'x'.repeat(501) },
    files: [],
  };
  const res = fakeRes();
  await createVehicleExpense(req, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.error, /500 characters/);
});
