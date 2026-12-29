const test = require('node:test');
const assert = require('node:assert/strict');
const { PDFParse } = require('pdf-parse');
const {
  buildDriverMonthlySummaryPdf,
  buildDriverMonthlySummariesPdf,
  buildTripSettlementPdf,
} = require('../src/utils/pdfGenerator');

test('keeps the single-trip summary, expenses, and balance on one A4 page', async () => {
  const trip = {
    _id: 'single-trip-1',
    status: 'closed',
    customer: { companyName: 'KPS Transports' },
    vehicle: { vehicleNumber: 'TN28BL6304' },
    loadingLocation: 'IPPL, Chennai',
    unloadingLocation: 'Erode',
    loadingDate: '2026-10-12T00:00:00.000Z',
    unloadingDate: '2026-10-25T00:00:00.000Z',
    settlement: { totalKm: 952, totalDieselLitres: 339.89, mileageKmPerLitre: 2.8 },
    corporationKm: 952,
    corpKm: 900,
    dieselEntries: Array.from({ length: 6 }, (_, index) => ({
      filledAt: `2026-10-${String(12 + index).padStart(2, '0')}T00:00:00.000Z`,
      paymentMethod: index === 0 ? 'cash' : 'diesel_card',
      odometerKm: 10000 + index * 200,
      volumeLitres: 85,
      amount: 10000 + index * 500,
      loadingPointTankFill: index === 1,
    })),
    driverAdvances: Array.from({ length: 6 }, (_, index) => ({
      date: `2026-10-${String(12 + index).padStart(2, '0')}T00:00:00.000Z`,
      amount: 1000,
    })),
    rtoEntries: [
      { date: '2026-10-17T00:00:00.000Z', amount: 250 },
      { date: '2026-10-18T00:00:00.000Z', amount: 300 },
    ],
    otherExpenses: Array.from({ length: 8 }, (_, index) => ({
      date: `2026-10-${String(19 + index).padStart(2, '0')}T00:00:00.000Z`,
      amount: 200,
      description: `Other expense ${index + 1}`,
    })),
    loadingExpense: 700,
    turnExpense: 500,
    parkingExpense: 100,
    unloadingExpense: 300,
  };
  const pdf = await buildTripSettlementPdf(trip, null, 3);
  const parser = new PDFParse({ data: pdf });
  try {
    const result = await parser.getText();
    assert.equal(result.pages.length, 1);
    assert.match(result.pages[0].text, /Trip Details/);
    assert.doesNotMatch(result.pages[0].text, /Trip ID|single-trip-1/);
    assert.match(result.pages[0].text, /Diesel Filled Details/);
    assert.match(result.pages[0].text, /Expenses/);
    assert.match(result.pages[0].text, /Trip Balance/);
    assert.match(result.pages[0].text, /Driver KM/);
    assert.match(result.pages[0].text, /Mileage/);
    assert.match(result.pages[0].text, /2\.8 km\/L/);
    assert.match(result.pages[0].text, /Diesel for Trip/);
    assert.match(result.pages[0].text, /339\.89 L/);
    assert.match(result.pages[0].text, /TANK FILL/);
    assert.doesNotMatch(result.pages[0].text, /KM Beta/);
    assert.match(result.pages[0].text, /Generated on/);
  } finally {
    await parser.destroy();
  }
});

test('renders salary calculation first, followed by a single-trip report for every trip', async () => {
  const trip = {
    _id: 'trip-1',
    loadingLocation: 'IPPL, Chennai',
    unloadingLocation: 'Erode',
    unloadingDate: '2026-10-25T00:00:00.000Z',
    loadingDate: '2026-10-20T00:00:00.000Z',
    corporationKm: 952,
    dieselLitres: 339.89,
    dieselTotal: 42470.98,
    advanceTotal: 4000,
    expenseTotal: 1200,
    balance: 2800,
    driverAdvances: [],
    dieselEntries: [],
    rtoEntries: [],
    otherExpenses: [],
    settlement: { totalKm: 800, totalDieselLitres: 339.89 },
    incomeKm: 952,
    status: 'closed',
  };
  const trips = Array.from({ length: 5 }, (_, index) => ({
    ...trip,
    _id: `trip-${index + 1}`,
    driverAdvances: [{ date: '2026-10-24T00:00:00.000Z', amount: 4000 + index }],
    dieselEntries: [{
      filledAt: '2026-10-24T00:00:00.000Z',
      amount: 42470.98 + index,
      volumeLitres: 339.89,
      paymentMethod: 'diesel_card',
      loadingPointTankFill: index === 0,
    }],
    unloadingLocation: ['Erode', 'Chengalpattu', 'Trichy', 'Trichy', 'Cochin'][index],
    corporationKm: [952, 192, 748, 748, 1190][index],
    dieselLitres: [339.89, 0, 100.2, 372.01, 431.01][index],
    dieselTotal: [42470.98, 0, 10020, 37239.8, 42470.98][index],
    advanceTotal: [4000, 4000, 4000, 4000, 9000][index],
    expenseTotal: [1200, 1200, 3200, 1200, 5740][index],
    balance: [2800, 2800, 800, 2800, 3260][index],
  }));
  const temporaryDriver = {
    name: 'TEMP DRIVER',
    joiningDate: '2026-10-20T00:00:00.000Z',
    days: 1,
    trips: [{
      ...trip,
      _id: 'temporary-trip-1',
      driverAdvances: [{ date: '2026-10-24T00:00:00.000Z', amount: 1000 }],
      dieselEntries: [],
      rtoEntries: [],
      otherExpenses: [],
    }],
    basicSalary: 1000,
    corporationKm: 100,
    kmCharges: 2,
    kmBeta: 200,
    totalExpense: 0,
    totalAdvance: 1000,
    salaryBalance: 200,
    specialTripCharges: 0,
  };
  const buffer = buildDriverMonthlySummaryPdf({
    driver: { name: 'MANIKANDAN' },
    vehicle: { vehicleNumber: 'TN28BL6304' },
    customer: { companyName: 'KPS Transports' },
    summary: {
      month: '2026-10',
      isLive: true,
      trips,
      basicSalary: 15000,
      corporationKm: 952,
      kmCharges: 2,
      kmBeta: 1904,
      totalExpense: 0,
      totalAdvance: 4000,
      salaryBalance: 12904,
      payableDays: 31,
      unpaidLeaveDays: 0,
      specialTripCharges: 0,
      temporaryDriver,
    },
  });
  const pdf = await buffer;
  const parser = new PDFParse({ data: pdf });
  try {
    const result = await parser.getText();
    assert.equal(result.pages.length, 6);
    assert.match(result.pages[0].text, /Closed Trips/);
    assert.match(result.pages[0].text, /UNLOADING\s+DATE/);
    assert.match(result.pages[0].text, /ODOMETER\s+KM/);
    assert.match(result.pages[0].text, /DIESEL L/);
    assert.match(result.pages[0].text, /TANK\s+FILL/);
    assert.match(result.pages[0].text, /339\.89 L/);
    assert.match(result.pages[0].text, /4,000 km/);
    assert.match(result.pages[0].text, /DIESEL\(TRIP\)/);
    assert.match(result.pages[0].text, /Avg\. Odometer Mileage:/);
    assert.match(result.pages[0].text, /Avg\. Trip Mileage:/);
    assert.doesNotMatch(result.pages[0].text, /Closed trips:/);
    assert.match(result.pages[0].text, /TRIP\s+KM/);
    assert.match(result.pages[0].text, /4,760 km/);
    assert.match(result.pages[0].text, /ADVANCE/);
    assert.match(result.pages[0].text, /EXPENSE/);
    assert.match(result.pages[0].text, /42,470\.98/);
    assert.match(result.pages[0].text, /Live calculation through today/);
    assert.match(result.pages[1].text, /Driver KM/);
    assert.doesNotMatch(result.pages[1].text, /KM Beta/);
    assert.match(result.pages[0].text, /Salary Calculation/);
    assert.match(result.pages[0].text, /Settlement to Driver/);
    result.pages.slice(1).forEach((page, index) => {
      assert.match(page.text, new RegExp(`Single Trip ${index + 1} of 5`));
      assert.doesNotMatch(page.text, /Trip ID|trip-[1-5]/);
      assert.match(page.text, /Trip Details/);
      assert.match(page.text, /Diesel Filled Details/);
      assert.match(page.text, /Expenses/);
      assert.match(page.text, /Trip Balance/);
    });
  } finally {
    await parser.destroy();
  }

  const temporaryPdf = await buildDriverMonthlySummaryPdf({
    driver: { name: 'MANIKANDAN' },
    vehicle: { vehicleNumber: 'TN28BL6304' },
    customer: { companyName: 'KPS Transports' },
    summary: {
      month: '2026-10',
      isLive: true,
      trips: [],
      temporaryDriver,
    },
    which: 'temporary',
  });
  const temporaryParser = new PDFParse({ data: temporaryPdf });
  try {
    const result = await temporaryParser.getText();
    assert.equal(result.pages.length, 2);
    assert.match(result.pages[0].text, /Temporary Driver Salary Calculation/);
    assert.match(result.pages[0].text, /Live calculation through today/);
    assert.doesNotMatch(result.pages[1].text, /Trip ID|temporary-trip-1/);
    assert.match(result.pages[1].text, /Single Trip 1 of 1/);
  } finally {
    await temporaryParser.destroy();
  }
});

test('firstPageOnly returns only the salary calculation page', async () => {
  const trip = {
    _id: 'trip-1',
    loadingLocation: 'IPPL, Chennai',
    unloadingLocation: 'Erode',
    unloadingDate: '2026-10-25T00:00:00.000Z',
    loadingDate: '2026-10-20T00:00:00.000Z',
    corporationKm: 952,
    dieselLitres: 0,
    dieselTotal: 0,
    advanceTotal: 0,
    expenseTotal: 0,
    balance: 0,
    driverAdvances: [],
    dieselEntries: [],
    rtoEntries: [],
    otherExpenses: [],
    settlement: { totalKm: 952, totalDieselLitres: 0 },
    status: 'closed',
  };
  const pdf = await buildDriverMonthlySummaryPdf({
    driver: { name: 'MANIKANDAN' },
    vehicle: { vehicleNumber: 'TN28BL6304' },
    customer: { companyName: 'KPS Transports' },
    summary: {
      month: '2026-10',
      trips: [trip, { ...trip, _id: 'trip-2' }],
      basicSalary: 15000,
      corporationKm: 1904,
      kmCharges: 2,
      kmBeta: 3808,
      totalExpense: 0,
      totalAdvance: 0,
      salaryBalance: 18808,
      payableDays: 31,
      unpaidLeaveDays: 0,
      specialTripCharges: 0,
    },
    firstPageOnly: true,
  });
  const parser = new PDFParse({ data: pdf });
  try {
    const result = await parser.getText();
    assert.equal(result.pages.length, 1);
    assert.match(result.pages[0].text, /Salary Calculation/);
  } finally {
    await parser.destroy();
  }
});

test('combined PDF puts each driver salary sheet on its own page in one file', async () => {
  const summary = {
    month: '2026-10',
    trips: [],
    basicSalary: 15000,
    corporationKm: 0,
    kmCharges: 0,
    kmBeta: 0,
    totalExpense: 0,
    totalAdvance: 0,
    salaryBalance: 15000,
    payableDays: 31,
    unpaidLeaveDays: 0,
    specialTripCharges: 0,
  };
  const entryFor = (name) => ({
    driver: { name },
    vehicle: { vehicleNumber: 'TN28BL6304' },
    customer: { companyName: 'KPS Transports' },
    summary,
    firstPageOnly: true,
  });
  const pdf = await buildDriverMonthlySummariesPdf([entryFor('MANIKANDAN'), entryFor('RAVI')]);
  const parser = new PDFParse({ data: pdf });
  try {
    const result = await parser.getText();
    assert.equal(result.pages.length, 2);
    assert.match(result.pages[0].text, /MANIKANDAN/);
    assert.match(result.pages[1].text, /RAVI/);
  } finally {
    await parser.destroy();
  }
});
