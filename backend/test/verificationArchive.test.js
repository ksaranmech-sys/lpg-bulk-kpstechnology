const test = require('node:test');
const assert = require('node:assert/strict');
const { PDFParse } = require('pdf-parse');
const { ROLES } = require('../src/config/constants');
const DieselVerification = require('../src/models/DieselVerification');
const AdvanceVerification = require('../src/models/AdvanceVerification');
const TollChargeCalculation = require('../src/models/TollChargeCalculation');
const MonthlyVerificationArchive = require('../src/models/MonthlyVerificationArchive');
const { resolveCustomerId } = require('../src/controllers/verificationArchiveController');
const {
  createVerificationArchivePdf,
  getScheduledArchiveAt,
} = require('../src/utils/verificationArchive');

test('schedules a month archive for midnight IST on the 10th of the following month', () => {
  assert.equal(
    getScheduledArchiveAt('2026-11').toISOString(),
    '2026-12-09T18:30:00.000Z'
  );
  assert.equal(
    getScheduledArchiveAt('2026-12').toISOString(),
    '2027-01-09T18:30:00.000Z'
  );
});

test('does not archive the previous month before its 10th, then recognizes that schedule as due', async () => {
  const models = [
    DieselVerification,
    AdvanceVerification,
    TollChargeCalculation,
    MonthlyVerificationArchive,
  ];
  const originals = models.map((model) => ({
    aggregate: model.aggregate,
    findOne: model.findOne,
  }));
  const candidate = { customer: 'customer-1', month: '2026-11' };
  let archiveLookups = 0;
  DieselVerification.aggregate = async () => [{ _id: candidate }];
  AdvanceVerification.aggregate = async () => [];
  TollChargeCalculation.aggregate = async () => [];
  MonthlyVerificationArchive.findOne = () => {
    archiveLookups += 1;
    return {
      select: () => ({
        lean: async () => ({ generatedAt: getScheduledArchiveAt(candidate.month) }),
      }),
    };
  };

  try {
    const { archiveCompletedVerificationMonths } = require('../src/utils/verificationArchive');
    assert.equal(
      await archiveCompletedVerificationMonths(new Date('2026-12-09T18:29:59.999Z')),
      0
    );
    assert.equal(archiveLookups, 0);

    assert.equal(
      await archiveCompletedVerificationMonths(new Date('2026-12-09T18:30:00.000Z')),
      0
    );
    assert.equal(archiveLookups, 1);
  } finally {
    models.forEach((model, index) => {
      model.aggregate = originals[index].aggregate;
      model.findOne = originals[index].findOne;
    });
  }
});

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
  assert.match(text, /Monthly Verification Report/);
  assert.match(text, /Fleet One/);
  assert.match(text, /KA01AB1234/);
  assert.match(text, /KA02CD5678/);
  assert.match(text, /Diesel Verification & DEF/);
  assert.match(text, /Advance Verification/);
  assert.match(text, /Toll Charge Calculation/);
  assert.match(text, /1,250/);
  assert.match(text, /Advance \(Trip\): Rs 5,000\.00 \| Document: Rs 4,800\.00/);
  assert.match(text, /Toll total: Rs 1,250\.00/);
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
