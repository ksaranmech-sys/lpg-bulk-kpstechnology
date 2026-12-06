const test = require('node:test');
const assert = require('node:assert/strict');
const { PDFParse } = require('pdf-parse');
const { ROLES } = require('../src/config/constants');
const { resolveCustomerId } = require('../src/controllers/verificationArchiveController');
const { createVerificationArchivePdf } = require('../src/utils/verificationArchive');

test('monthly verification PDF includes all vehicles and each verification calculation', async () => {
  const buffer = await createVerificationArchivePdf({
    customerName: 'Fleet One',
    month: '2026-03',
    generatedAt: new Date('2026-04-01T10:00:00.000Z'),
    vehicles: [
      {
        vehicleNumber: 'KA01AB1234',
        driverName: 'Driver One',
        dieselRows: [{
          previousLoadTurnDate: '2026-03-01T00:00:00.000Z',
          loading: 'Chennai',
          unloading: 'Bengaluru',
          unloadingDate: '2026-03-03T00:00:00.000Z',
          tripKm: 300,
          mileageKmPerLitre: 3,
          dieselForTrip: 100,
          tripDiesel: 95,
          dieselFromDocument: 98,
          defAmountFromDocument: 750,
        }],
        advanceRows: [{
          previousLoadTurnDate: '2026-03-01T00:00:00.000Z',
          loading: 'Chennai',
          unloading: 'Bengaluru',
          unloadingDate: '2026-03-03T00:00:00.000Z',
          advancesAdded: 5000,
          advanceFromDocument: 4800,
        }],
        tollRows: [{
          loading: 'Chennai',
          unloading: 'Bengaluru',
          unloadingDate: '2026-03-03T00:00:00.000Z',
          loadTurnDate: '2026-03-04T05:30:00.000Z',
          tollFromDocument: 1250,
        }],
      },
      {
        vehicleNumber: 'KA02CD5678',
        driverName: '',
        dieselRows: [],
        advanceRows: [],
        tollRows: [],
      },
    ],
  });

  assert.equal(buffer.subarray(0, 5).toString('ascii'), '%PDF-');
  const parser = new PDFParse({ data: buffer });
  let text;
  try {
    text = (await parser.getText()).text;
  } finally {
    await parser.destroy();
  }
  assert.match(text, /Monthly Diesel, DEF, Advance & Toll Verification/);
  assert.match(text, /Fleet One/);
  assert.match(text, /KA01AB1234/);
  assert.match(text, /KA02CD5678/);
  assert.match(text, /Diesel Verification & DEF/);
  assert.match(text, /Advance Verification/);
  assert.match(text, /Toll Charge Calculation/);
  assert.match(text, /1,250/);
});

test('customer administrators cannot select another customer for their monthly archive', () => {
  assert.deepEqual(
    resolveCustomerId(
      { role: ROLES.CUSTOMER_ADMIN, customer: '507f1f77bcf86cd799439011' },
      '507f1f77bcf86cd799439012'
    ),
    { error: { status: 403, message: 'Customer does not belong to your account' } }
  );
});
