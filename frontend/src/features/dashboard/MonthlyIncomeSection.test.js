import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import MonthlyIncomeSection from './MonthlyIncomeSection';
import * as api from '../../api/api';

jest.mock('../../api/api', () => ({
  getCustomerMonthlyIncome: jest.fn(),
  updateCustomerMonthlyIncomeRow: jest.fn(),
  downloadCustomerMonthlyIncomePdf: jest.fn(),
  downloadCustomerMonthlyIncomeXlsx: jest.fn(),
}));

const rates = { tds: 0.02, diesel: 0.4, amount: 0.6, shortagePerKg: 5 };
const row = (overrides) => ({
  sNo: 1,
  tripId: 't1',
  vehicleNumber: 'KA01AA0001',
  vehicleCorporation: 'IOC',
  cutoffDay: 0,
  loadingLocation: 'AEGIS, Mangalore',
  unloadingLocation: 'Belgaum',
  leg: 'load',
  month: '2026-09',
  loadingDate: '2026-09-05T03:00:00Z',
  loadingWeightTons: 18,
  unloadingDate: '2026-09-07T03:00:00Z',
  incomeKm: 76,
  incomeRate: 3.25,
  incomeRateLabel: 'Rate label',
  status: 'closed',
  corporation: 'IOC-KA',
  tripIncome: 10000,
  shortage: null,
  recoveryExtra: 0,
  tds: 200,
  diesel: 3920,
  amount: 5880,
  notes: [],
  ...overrides,
});

function response(month, groups, taxLabel = 'TDS') {
  const all = groups.flatMap((g) => g.periods.flatMap((p) => p.states.flatMap((s) => s.rows)));
  const sum = (key) => all.reduce((s, r) => s + (r[key] || 0), 0);
  const tollRows = all.filter((r) => Number.isFinite(r.tollFromDocument));
  const totals = { trips: all.length, pricedTrips: all.filter((r) => r.tripIncome != null).length, tripIncome: sum('tripIncome'), shortage: sum('shortage'), tds: sum('tds'), diesel: sum('diesel'), amount: sum('amount') };
  if (tollRows.length) totals.tollFromDocument = sum('tollFromDocument');
  return {
    data: {
      month,
      rates,
      taxLabel,
      cutoffDays: { BPC: 5 },
      groups,
      totals,
    },
  };
}

async function mount(ui) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => root.render(ui));
  await act(async () => {});
  return {
    container,
    unmount: async () => {
      await act(async () => root.unmount());
      container.remove();
    },
  };
}

function buttonByText(container, text) {
  return Array.from(container.querySelectorAll('button')).find((button) => button.textContent.trim() === text);
}

async function click(element) {
  await act(async () => { element.click(); });
  await act(async () => {});
}

async function expandDisclosure(disclosure) {
  if (!disclosure.open) await click(disclosure.querySelector(':scope > summary'));
}

async function setInputValue(input, value) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  await act(async () => {
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => {});
}

beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  jest.useFakeTimers().setSystemTime(new Date('2026-10-15T10:00:00'));
  jest.clearAllMocks();
});

afterEach(() => {
  jest.useRealTimers();
  global.IS_REACT_ACT_ENVIRONMENT = false;
});

test('shows the current month by default, split by vehicle corporation then route corporation, with the TDS / Diesel / Amount split', async () => {
  const kaState = { state: 'KA', known: true, corporations: ['IOC-KA'], rows: [row({ shortage: 100, amount: 5780, tollFromDocument: 1875 })], totals: { trips: 1, pricedTrips: 1, tripIncome: 10000.7, shortage: 100.4, tds: 200.5, diesel: 3920.6, amount: 5780.1, tollFromDocument: 1875 } };
  const tnState = { state: 'TN', known: true, corporations: ['IOC-TN'], rows: [
    row({ tripId: 't2', vehicleNumber: 'TN01BB0001', corporation: 'IOC-TN', state: 'TN', tripIncome: null, tds: null, diesel: null, amount: null, status: 'open', notes: ['Loading weight (tons) is required to calculate Trip Income.'] }),
    row({ sNo: 2, tripId: 't3', leg: 'divert', vehicleNumber: 'TN01BB0002', corporation: 'IOC-TN', state: 'TN', loadingLocation: 'Chengalpattu', unloadingLocation: 'Salem', unloadingDate: '2026-09-12T03:00:00Z', tripIncome: 5000, tds: 100, diesel: 1960, amount: 2940 }),
  ], totals: { trips: 2, pricedTrips: 1, tripIncome: 5000, tds: 100, diesel: 1960, amount: 2940 } };
  const bpcState = { state: 'TN', known: true, corporations: ['BPC-TN'], rows: [row({ tripId: 't4', vehicleNumber: 'TN02CC0001', vehicleCorporation: 'BPC', cutoffDay: 5, corporation: 'BPC-TN', state: 'TN', unloadingDate: '2026-10-03T03:00:00Z', tripIncome: 7000, tds: 140, diesel: 2744, amount: 4116 })], totals: { trips: 1, pricedTrips: 1, tripIncome: 7000, tds: 140, diesel: 2744, amount: 4116 } };
  const iocTotals = { trips: 3, pricedTrips: 2, tripIncome: 15000, tds: 300, diesel: 5880, amount: 8720, tollFromDocument: 1875 };
  const empty = { trips: 0, pricedTrips: 0, tripIncome: 0, tds: 0, diesel: 0, amount: 0 };
  api.getCustomerMonthlyIncome.mockResolvedValue(response('2026-09', [
    { vehicleCorporation: 'BPC', known: true, cutoffDay: 5, halfMonth: false, periods: [{ key: 'month', label: '6 - 5 (next month)', from: '2026-09-06', to: '2026-10-05', states: [bpcState], totals: bpcState.totals }], totals: bpcState.totals },
    { vehicleCorporation: 'IOC', known: true, cutoffDay: 0, halfMonth: true, periods: [
      { key: 'first-half', label: '1 - 15', from: '2026-09-01', to: '2026-09-15', states: [kaState, tnState], totals: iocTotals },
      { key: 'second-half', label: '16 - 30', from: '2026-09-16', to: '2026-09-30', states: [], totals: empty },
    ], totals: iocTotals },
  ]));

  const { container, unmount } = await mount(<MemoryRouter><MonthlyIncomeSection customerId="c1" /></MemoryRouter>);

  expect(api.getCustomerMonthlyIncome).toHaveBeenCalledWith('c1', '2026-10');
  expect(container.querySelector('h3').textContent).toContain('Monthly Income (October 2026)');
  await click(buttonByText(container, 'September 2026'));
  expect(api.getCustomerMonthlyIncome).toHaveBeenLastCalledWith('c1', '2026-09');
  expect(container.querySelector('h3').textContent).toContain('Monthly Income (September 2026)');
  const report = container.querySelector('[data-testid="monthly-income"]');
  expect(report.tagName).toBe('DETAILS');
  expect(report.open).toBe(false);

  // main split by vehicle corporation (BPC first alphabetically), sub split by route state
  const corporations = Array.from(container.querySelectorAll('[data-testid^="income-corporation-"]'));
  expect(corporations.map((el) => el.getAttribute('data-testid'))).toEqual(['income-corporation-BPC', 'income-corporation-IOC']);
  expect(corporations.every((el) => el.tagName === 'DETAILS' && el.open)).toBe(true);
  const disclosures = Array.from(container.querySelectorAll('.monthly-income-section details'));
  expect(disclosures.length).toBeGreaterThan(corporations.length);
  expect(disclosures.filter((el) => !corporations.includes(el)).every((el) => !el.open)).toBe(true);
  await expandDisclosure(report);
  expect(corporations[0].querySelector('h4').textContent).toContain('BPC');
  expect(corporations[0].querySelector('h4').textContent).toContain('up to the 5th of the next month');
  expect(corporations[1].querySelector('h4').textContent).toContain('calendar month');
  expect(corporations[1].querySelector('h4').textContent).toContain('billed per half month');
  expect(corporations[0].open).toBe(true);
  const bpcPeriod = corporations[0].querySelector('[data-testid^="income-period-"]');
  expect(bpcPeriod.open).toBe(false);
  await click(bpcPeriod.querySelector('summary'));
  expect(bpcPeriod.open).toBe(true);
  expect(bpcPeriod.querySelector('[data-testid^="income-group-"]').open).toBe(false);
  // IOC / HPC: one block per half month, both always shown; BPC: a single block
  const periods = Array.from(container.querySelectorAll('[data-testid^="income-period-"]')).map((el) => el.getAttribute('data-testid'));
  expect(periods).toEqual(['income-period-BPC-month', 'income-period-IOC-first-half', 'income-period-IOC-second-half']);
  const firstHalf = container.querySelector('[data-testid="income-period-IOC-first-half"]');
  const secondHalf = container.querySelector('[data-testid="income-period-IOC-second-half"]');
  expect(firstHalf.querySelector('h5').textContent).toContain('IOC - 1 - 15 September 2026');
  expect(secondHalf.querySelector('h5').textContent).toContain('IOC - 16 - 30 September 2026');
  expect(secondHalf.textContent).toContain('No unloadings in this period.');
  expect(firstHalf.textContent).toContain('Total IOC - 1 - 15 September 2026'); // two states -> period sub-total
  expect(firstHalf.textContent).toContain('Trip Income 15,000');
  expect(firstHalf.textContent).toContain('TDS 300');
  expect(firstHalf.textContent).toContain('Diesel 5,880');
  expect(firstHalf.textContent).toContain('Amount 8,720');
  expect(firstHalf.textContent).toContain('Toll 1,875.00');
  expect(firstHalf.textContent).not.toContain('TDS ₹');
  const bpc = container.querySelector('[data-testid="income-group-BPC-month-BPC-TN"]');
  const ka = container.querySelector('[data-testid="income-group-IOC-first-half-IOC-KA"]');
  const tn = container.querySelector('[data-testid="income-group-IOC-first-half-IOC-TN"]');
  expect(bpc).not.toBeNull();
  expect(ka).not.toBeNull();
  expect(tn).not.toBeNull();
  expect(ka.querySelector('h6').textContent).toMatch(/^KA\s*-/);
  expect(bpc.textContent).toContain('03/10/2026'); // BPC cut-off pulls an October unloading into September
  // IOC has two periods -> an IOC month total; the page also has a grand total
  expect(corporations[1].textContent).toContain('Total IOC - September 2026');
  expect(container.textContent).toContain('Total - all corporations');

  const headers = Array.from(ka.querySelectorAll('thead th')).map((th) => th.textContent);
  expect(headers).toEqual([
    'S.No', 'Vehicle Number', 'Loading location', 'Unloading location', 'Loading date', 'Load weight (tons)', 'Unloading date',
    'KM for income', 'Rate used', 'Trip Income', 'Shortage', 'Recovery', 'TDS', 'Diesel', 'Amount', 'Toll Calculation (Document)',
  ]);
  expect(ka.querySelector('thead').textContent).not.toMatch(/loss above 40|trip income x|\(trip income - tds\)/i);
  expect(ka.textContent).not.toMatch(/451 Mangalore base|0~50 KM/i);
  const kaRows = Array.from(ka.querySelectorAll('tbody tr')).map((tr) => Array.from(tr.querySelectorAll('td')).map((td) => (
    td.querySelector('.no-print')?.textContent || td.textContent
  )));
  expect(kaRows[0]).toEqual([
    '1', 'KA01AA0001', 'AEGIS, Mangalore', 'Belgaum', '05/09/2026', '18 t', '07/09/2026',
    '76.00', '3.25', '10,000.00', '100.00', '0.00', '200.00', '3,920.00', '5,780.00', '1,875.00',
  ]);
  expect(kaRows[1]).toEqual(['₹Total IOC-KA', '76.00', '', '10,001', '100', '0', '201', '3,921', '5,780', '1,875.00']);
  expect(kaRows[1].slice(1).join('')).not.toContain('₹');
  expect(ka.querySelector('tbody tr td a').getAttribute('href')).toBe('/trips/t1');
  expect(ka.querySelector('tbody tr td:nth-child(2)').textContent).not.toContain('IOC');
  expect(ka.querySelector('[aria-label="Load weight for KA01AA0001 load"]')).toBeNull();
  expect(ka.querySelector('tbody tr td:nth-child(6) .no-print').textContent).toBe('18 t');
  expect(ka.querySelector('tbody tr td:nth-child(11) .no-print').textContent).toBe('100.00');
  expect(ka.querySelector('tbody tr td:nth-child(12) .no-print').textContent).toBe('0.00');
  expect(container.querySelectorAll('[data-testid="income-edit-month"]')).toHaveLength(1);
  expect(container.querySelectorAll('[data-testid="income-save-month"]')).toHaveLength(0);

  expect(tn.textContent).toContain('NA');
  expect(tn.textContent).toContain('Loading weight (tons) is required');
  expect(tn.textContent).toContain('1 unloading(s) without income not included');
  const divertRow = Array.from(tn.querySelectorAll('tbody tr'))[1];
  const divertCells = Array.from(divertRow.querySelectorAll('td')).map((td) => (
    td.querySelector('.no-print')?.textContent || td.textContent
  ));
  expect(divertCells[1]).toBe('TN01BB0002');
  expect(divertCells[2]).toBe('Chengalpattu');
  expect(divertCells[3]).toBe('SalemDivert (new unloading)');
  expect(divertCells[4]).toBe('05/09/2026');
  expect(divertCells[5]).toBe('18 t');
  expect(divertCells[6]).toBe('12/09/2026');
  expect(divertCells[9]).toBe('5,000.00');
  const openRow = Array.from(tn.querySelectorAll('tbody tr')).find((tr) => tr.textContent.includes('TN01BB0001'));
  expect(openRow.querySelector('td:nth-child(2)').textContent).toContain('Open');
  await unmount();
});

test('uses the IGST label for Company(GST) monthly income columns and totals', async () => {
  const totals = { trips: 2, pricedTrips: 2, tripIncome: 20000, shortage: 0, recoveryExtra: 0, tds: 3600, diesel: 8000, amount: 12000 };
  const state = { state: 'KA', known: true, corporations: ['IOC-KA'], rows: [row({ tds: 1800, diesel: 4000, amount: 6000 })], totals: { ...totals, trips: 1, pricedTrips: 1, tripIncome: 10000, tds: 1800, diesel: 4000, amount: 6000 } };
  const secondState = { state: 'TN', known: true, corporations: ['IOC-TN'], rows: [row({ tripId: 't2', vehicleNumber: 'KA01AA0002', tds: 1800, diesel: 4000, amount: 6000 })], totals: state.totals };
  api.getCustomerMonthlyIncome.mockResolvedValue(response('2026-09', [{
    vehicleCorporation: 'IOC',
    known: true,
    cutoffDay: 0,
    halfMonth: false,
    periods: [{ key: 'month', label: '1 - 30', states: [state, secondState], totals }],
    totals,
  }], 'IGST'));

  const { container, unmount } = await mount(<MemoryRouter><MonthlyIncomeSection customerId="gst-customer" /></MemoryRouter>);
  await expandDisclosure(container.querySelector('[data-testid="monthly-income"]'));
  await expandDisclosure(container.querySelector('[data-testid^="income-corporation-"]'));
  await expandDisclosure(container.querySelector('[data-testid^="income-period-"]'));
  await expandDisclosure(container.querySelector('[data-testid^="income-group-"]'));

  const table = container.querySelector('.income-trip-table');
  expect(Array.from(table.querySelectorAll('thead th')).map((header) => header.textContent)).toContain('IGST');
  expect(Array.from(table.querySelectorAll('thead th')).map((header) => header.textContent)).not.toContain('TDS');
  expect(container.textContent).toContain('IGST 3,600');

  await unmount();
});

test('renders IOC-KA and IOC-KL as separate route-corporation components', async () => {
  const kaState = {
    state: 'KA',
    corporation: 'IOC-KA',
    corporations: ['IOC-KA'],
    known: true,
    rows: [row({ tripId: 'ka-trip', corporation: 'IOC-KA', state: 'KA' })],
    totals: { trips: 1, pricedTrips: 1, tripIncome: 10000, tds: 200, diesel: 3920, amount: 5880 },
  };
  const klState = {
    state: 'KL',
    corporation: 'IOC-KL',
    corporations: ['IOC-KL'],
    known: true,
    rows: [row({ tripId: 'kl-trip', vehicleNumber: 'KL01AA0001', corporation: 'IOC-KL', state: 'KL' })],
    totals: { trips: 1, pricedTrips: 1, tripIncome: 10000, tds: 200, diesel: 3920, amount: 5880 },
  };
  const periodTotals = { trips: 2, pricedTrips: 2, tripIncome: 20000, tds: 400, diesel: 7840, amount: 11760 };
  const group = {
    vehicleCorporation: 'IOC',
    known: true,
    cutoffDay: 0,
    halfMonth: true,
    periods: [
      { key: 'first-half', label: '1 - 15', from: '2026-09-01', to: '2026-09-15', states: [kaState, klState], totals: periodTotals },
      { key: 'second-half', label: '16 - 30', from: '2026-09-16', to: '2026-09-30', states: [], totals: { trips: 0, pricedTrips: 0, tripIncome: 0, tds: 0, diesel: 0, amount: 0 } },
    ],
    totals: periodTotals,
  };
  api.getCustomerMonthlyIncome.mockResolvedValue(response('2026-09', [group]));

  const { container, unmount } = await mount(<MemoryRouter><MonthlyIncomeSection customerId="c1" /></MemoryRouter>);

  const ka = container.querySelector('[data-testid="income-group-IOC-first-half-IOC-KA"]');
  const kl = container.querySelector('[data-testid="income-group-IOC-first-half-IOC-KL"]');
  expect(ka).not.toBeNull();
  expect(kl).not.toBeNull();
  expect(ka.querySelector('h6').textContent).toMatch(/^KA\s*-/);
  expect(kl.querySelector('h6').textContent).toMatch(/^KL\s*-/);
  expect(ka.textContent).toContain('₹Total IOC-KA');
  expect(kl.textContent).toContain('₹Total IOC-KL');
  expect(ka.querySelector('tbody a').getAttribute('href')).toBe('/trips/ka-trip');
  expect(kl.querySelector('tbody a').getAttribute('href')).toBe('/trips/kl-trip');
  await unmount();
});

test('the current month and two most recent completed months are one click away; older months are archived behind a month picker', async () => {
  api.getCustomerMonthlyIncome.mockImplementation((_, month) => Promise.resolve(response(month, [])));

  const { container, unmount } = await mount(<MemoryRouter><MonthlyIncomeSection customerId="c1" /></MemoryRouter>);
  await expandDisclosure(container.querySelector('[data-testid="monthly-income"]'));
  expect(container.textContent).toContain('No unloadings in October 2026');
  expect(container.querySelector('#income-month')).toBeNull();
  expect(buttonByText(container, 'October 2026')).not.toBeNull();

  await click(buttonByText(container, 'August 2026'));
  expect(api.getCustomerMonthlyIncome).toHaveBeenLastCalledWith('c1', '2026-08');
  expect(container.querySelector('h3').textContent).toContain('Monthly Income (August 2026)');
  expect(container.textContent).toContain('No unloadings in August 2026');

  await click(buttonByText(container, 'View archived income'));
  const picker = container.querySelector('#income-month');
  expect(picker.getAttribute('max')).toBe('2026-10');
  await setInputValue(picker, '2026-06');
  expect(api.getCustomerMonthlyIncome).toHaveBeenLastCalledWith('c1', '2026-06');
  expect(container.querySelector('h3').textContent).toContain('Monthly Income (June 2026)');
  expect(container.querySelector('h3').textContent).toContain(' - Archived');

  // closing the archive returns to the current month
  await click(buttonByText(container, 'Hide archived income'));
  expect(api.getCustomerMonthlyIncome).toHaveBeenLastCalledWith('c1', '2026-10');
  expect(container.querySelector('h3').textContent).toContain('Monthly Income (October 2026)');
  await unmount();
});

test('one monthly edit/save control applies edits across all report rows', async () => {
  const report = (incomeRows) => {
    const sum = (field) => incomeRows.reduce((total, item) => total + (item[field] || 0), 0);
    const totals = {
      trips: incomeRows.length,
      pricedTrips: incomeRows.filter((item) => item.tripIncome != null).length,
      tripIncome: sum('tripIncome'),
      shortage: sum('shortage'),
      recoveryExtra: sum('recoveryExtra'),
      tds: sum('tds'),
      diesel: sum('diesel'),
      amount: sum('amount'),
    };
    const state = { state: 'KA', known: true, corporations: ['IOC-KA'], rows: incomeRows, totals };
    return response('2026-09', [{
      vehicleCorporation: 'IOC',
      known: true,
      cutoffDay: 0,
      halfMonth: false,
      periods: [{ key: 'month', label: '1 - 30', states: [state], totals }],
      totals,
    }]);
  };
  const initialRows = [
    row({ loadingWeightTons: 18, shortage: 100, recoveryExtra: 0 }),
    row({ tripId: 't2', vehicleNumber: 'KA01AA0002', loadingWeightTons: 20, shortage: 0, recoveryExtra: 0 }),
  ];
  const updatedRows = [
    row({ loadingWeightTons: 17.5, incomeKm: 80, incomeRate: 4.5, tds: 300, shortage: 160, recoveryExtra: 300 }),
    row({ tripId: 't2', vehicleNumber: 'KA01AA0002', loadingWeightTons: 20, shortage: 0, recoveryExtra: -50 }),
  ];
  api.getCustomerMonthlyIncome
    .mockResolvedValueOnce(report(initialRows))
    .mockResolvedValueOnce(report(updatedRows));
  api.updateCustomerMonthlyIncomeRow.mockResolvedValue({});

  const { container, unmount } = await mount(<MemoryRouter><MonthlyIncomeSection customerId="c1" /></MemoryRouter>);
  await expandDisclosure(container.querySelector('[data-testid="monthly-income"]'));
  await expandDisclosure(container.querySelector('[data-testid^="income-corporation-"]'));
  await expandDisclosure(container.querySelector('[data-testid^="income-period-"]'));
  await expandDisclosure(container.querySelector('[data-testid^="income-group-"]'));
  await click(container.querySelector('[data-testid="income-edit-month"]'));
  expect(container.querySelectorAll('[data-testid="income-save-month"]')).toHaveLength(1);
  const tableRows = container.querySelectorAll('.income-trip-table tbody tr');
  const tableRow = tableRows[0];
  await setInputValue(tableRow.querySelector('[aria-label="Load weight for KA01AA0001 load"]'), '17.5');
  await setInputValue(tableRow.querySelector('[aria-label="KM for income for KA01AA0001 load"]'), '80');
  await setInputValue(tableRow.querySelector('[aria-label="Rate used for KA01AA0001 load"]'), '4.5');
  await setInputValue(tableRow.querySelector('[aria-label="Shortage for KA01AA0001 load"]'), '160');
  await setInputValue(tableRow.querySelector('[aria-label="Recovery for KA01AA0001 load"]'), '300');
  await setInputValue(tableRow.querySelector('[aria-label="TDS for KA01AA0001 load"]'), '300');
  await setInputValue(tableRows[1].querySelector('[aria-label="Recovery for KA01AA0002 load"]'), '-50');
  await act(async () => {
    container.querySelector('[data-testid="income-save-month"]').click();
    await Promise.resolve();
    await Promise.resolve();
  });

  expect(api.updateCustomerMonthlyIncomeRow).toHaveBeenCalledWith('c1', 't1', {
    leg: 'load',
    loadingWeightTons: 17.5,
    incomeKmOverride: 80,
    incomeRateOverride: 4.5,
    shortageOverride: 160,
    recoveryExtra: 300,
    tdsOverride: 300,
  });
  expect(api.updateCustomerMonthlyIncomeRow).toHaveBeenCalledWith('c1', 't2', {
    leg: 'load',
    recoveryExtra: -50,
  });
  expect(api.updateCustomerMonthlyIncomeRow).toHaveBeenCalledTimes(2);
  expect(api.getCustomerMonthlyIncome).toHaveBeenCalledTimes(2);
  expect(container.querySelector('[data-testid="income-edit-month"]')).not.toBeNull();
  expect(container.querySelector('[data-testid="income-save-month"]')).toBeNull();
  expect(container.querySelector('tbody tr td:nth-child(6) .no-print').textContent).toBe('17.5 t');
  expect(container.querySelector('tbody tr td:nth-child(8) .no-print').textContent).toBe('80.00');
  expect(container.querySelector('tbody tr td:nth-child(9) .no-print').textContent).toBe('4.50');
  expect(container.querySelector('tbody tr td:nth-child(11) .no-print').textContent).toBe('160.00');
  expect(container.querySelector('tbody tr td:nth-child(12) .no-print').textContent).toBe('300.00');
  expect(container.querySelector('tbody tr td:nth-child(13) .no-print').textContent).toBe('300.00');
  expect(container.querySelectorAll('.income-trip-table tbody tr')[1].querySelector('td:nth-child(12) .no-print').textContent).toBe('-50.00');
  await unmount();
});

test('per-table Edit and Print affect only that table', async () => {
  const totals = { trips: 1, pricedTrips: 1, tripIncome: 0, shortage: 0, recoveryExtra: 0, tds: 0, diesel: 0, amount: 0 };
  const state = { state: 'KA', known: true, corporations: ['IOC-KA'], rows: [row()], totals };
  api.getCustomerMonthlyIncome.mockResolvedValue(response('2026-09', [{
    vehicleCorporation: 'IOC',
    known: true,
    cutoffDay: 0,
    halfMonth: false,
    periods: [{ key: 'month', label: '1 - 30', states: [state], totals }],
    totals,
  }]));
  const originalPrint = window.print;
  const printState = {};
  window.print = jest.fn(() => {
    printState.block = document.querySelector('.monthly-income-print-area')?.getAttribute('data-printing-block');
    printState.active = document.querySelectorAll('.income-group[data-print-active]').length;
    const landscapeStyles = Array.from(document.body.querySelectorAll('style[data-landscape-print]'));
    printState.landscape = landscapeStyles.length > 0
      && landscapeStyles[landscapeStyles.length - 1] === document.body.lastElementChild
      && landscapeStyles[landscapeStyles.length - 1].textContent.includes('A4 landscape');
  });

  const { container, unmount } = await mount(<MemoryRouter><MonthlyIncomeSection customerId="c1" /></MemoryRouter>);
  await click(buttonByText(container, 'September 2026'));
  await expandDisclosure(container.querySelector('[data-testid="monthly-income"]'));
  await expandDisclosure(container.querySelector('[data-testid^="income-corporation-"]'));
  await expandDisclosure(container.querySelector('[data-testid^="income-period-"]'));
  await expandDisclosure(container.querySelector('[data-testid^="income-group-"]'));

  const blockActions = container.querySelector('.income-block-actions');
  const blockEditButton = Array.from(blockActions.querySelectorAll('button')).find((button) => button.textContent === 'Edit');
  const blockPrintButton = Array.from(blockActions.querySelectorAll('button')).find((button) => button.textContent.includes('Print / Save PDF'));
  await click(blockEditButton);

  expect(container.querySelector('[data-testid="income-edit-month"]').disabled).toBe(true);
  expect(container.querySelector('[aria-label="Load weight for KA01AA0001 load"]').disabled).toBe(false);
  expect(blockActions.querySelector('[data-testid^="income-save-"]').textContent).toBe('Save changes');

  await click(blockPrintButton);
  expect(window.print).toHaveBeenCalledTimes(1);
  expect(printState.block).toBeTruthy();
  expect(printState.active).toBe(1);
  expect(printState.landscape).toBe(true);
  expect(document.querySelectorAll('[data-print-active]').length).toBe(3);
  window.dispatchEvent(new Event('afterprint'));
  expect(document.querySelector('[data-printing-block]')).toBeNull();
  expect(document.querySelector('[data-print-active]')).toBeNull();
  expect(document.querySelector('[data-landscape-print]')).toBeNull();

  window.print = originalPrint;
  await unmount();
});

test('defaults to the previous month on or before the 10th', async () => {
  jest.setSystemTime(new Date('2026-10-04T10:00:00'));
  api.getCustomerMonthlyIncome.mockImplementation((_, month) => Promise.resolve(response(month, [])));

  const { container, unmount } = await mount(<MemoryRouter><MonthlyIncomeSection customerId="c1" /></MemoryRouter>);

  expect(api.getCustomerMonthlyIncome).toHaveBeenCalledWith('c1', '2026-09');
  expect(container.querySelector('h3').textContent).toContain('Monthly Income (September 2026)');
  await unmount();
});

test('labels the current month as live and offers it before the 11th', async () => {
  jest.setSystemTime(new Date('2026-10-04T10:00:00'));
  api.getCustomerMonthlyIncome.mockImplementation((_, month) => Promise.resolve(response(month, [])));

  const { container, unmount } = await mount(<MemoryRouter><MonthlyIncomeSection customerId="c1" /></MemoryRouter>);
  await expandDisclosure(container.querySelector('[data-testid="monthly-income"]'));
  await click(buttonByText(container, 'October 2026'));

  expect(api.getCustomerMonthlyIncome).toHaveBeenLastCalledWith('c1', '2026-10');
  expect(container.querySelector('h3').textContent).toContain('Monthly Income (October 2026)');
  expect(container.querySelector('h3').textContent).not.toContain('Archived');
  await unmount();
});

test('header Download Excel saves the server-generated workbook named for the month', async () => {
  const totals = { trips: 1, pricedTrips: 1, tripIncome: 10000, shortage: 0, tds: 200, diesel: 3920, amount: 5880 };
  const state = { state: 'KA', rows: [row({ vehicleNumber: 'KA01AA0001' })], totals };
  api.getCustomerMonthlyIncome.mockResolvedValue(response('2026-09', [{
    vehicleCorporation: 'IOC',
    known: true,
    cutoffDay: 0,
    halfMonth: false,
    periods: [{ key: 'month', label: '1 - 30', states: [state], totals }],
    totals,
  }]));
  api.downloadCustomerMonthlyIncomeXlsx.mockResolvedValue({ data: new Blob(['xlsx'], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }) });
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;
  const originalClick = HTMLAnchorElement.prototype.click;
  let downloadName = null;
  URL.createObjectURL = jest.fn(() => 'blob:xlsx');
  URL.revokeObjectURL = jest.fn();
  HTMLAnchorElement.prototype.click = function clickAnchor() { downloadName = this.download; };

  const { container, unmount } = await mount(<MemoryRouter><MonthlyIncomeSection customerId="c1" /></MemoryRouter>);
  await click(buttonByText(container, 'September 2026'));
  await click(buttonByText(container, 'Download Excel'));

  expect(api.downloadCustomerMonthlyIncomeXlsx).toHaveBeenCalledWith('c1', '2026-09');
  expect(downloadName).toBe('Monthly-Income_September-2026.xlsx');

  URL.createObjectURL = originalCreateObjectURL;
  URL.revokeObjectURL = originalRevokeObjectURL;
  HTMLAnchorElement.prototype.click = originalClick;
  await unmount();
});

test('header Download PDF saves the server-generated landscape PDF named for the month', async () => {
  const totals = { trips: 0, pricedTrips: 0, tripIncome: 0, shortage: 0, tds: 0, diesel: 0, amount: 0 };
  api.getCustomerMonthlyIncome.mockResolvedValue(response('2026-09', [{
    vehicleCorporation: 'IOC',
    known: true,
    cutoffDay: 0,
    halfMonth: true,
    periods: [],
    totals,
  }]));
  api.downloadCustomerMonthlyIncomePdf.mockResolvedValue({ data: new Blob(['%PDF-1.4'], { type: 'application/pdf' }) });
  const originalCreate = URL.createObjectURL;
  const originalRevoke = URL.revokeObjectURL;
  const originalClick = HTMLAnchorElement.prototype.click;
  const originalPrint = window.print;
  const print = jest.fn();
  window.print = print;
  let downloadName = null;
  URL.createObjectURL = jest.fn(() => 'blob:monthly-income');
  URL.revokeObjectURL = jest.fn();
  HTMLAnchorElement.prototype.click = function clickAnchor() { downloadName = this.download; };

  const { container, unmount } = await mount(
    <MemoryRouter>
      <MonthlyIncomeSection customerId="c1" />
    </MemoryRouter>
  );
  await click(buttonByText(container, 'September 2026'));
  const downloadButton = Array.from(container.querySelectorAll('button'))
    .find((button) => button.textContent.includes('Download PDF'));
  await click(downloadButton);

  expect(api.downloadCustomerMonthlyIncomePdf).toHaveBeenCalledWith('c1', '2026-09');
  expect(downloadName).toBe('Monthly-Income_September-2026.pdf');
  expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
  expect(print).not.toHaveBeenCalled();

  URL.createObjectURL = originalCreate;
  URL.revokeObjectURL = originalRevoke;
  HTMLAnchorElement.prototype.click = originalClick;
  window.print = originalPrint;
  await unmount();
});

test('each state bar has a plant pull-down: All Plants by default, and a plant keeps only its unloadings and recalculates the state', async () => {
  const stateTotals = { trips: 2, pricedTrips: 2, tripIncome: 15000, tds: 300, diesel: 5880, amount: 8820 };
  const state = { state: 'KA', known: true, corporations: ['IOC-KA'], rows: [
    row({ unloadingLocation: 'Belgaum', tripIncome: 10000, tds: 200, diesel: 3920, amount: 5880 }),
    row({ sNo: 2, tripId: 't2', vehicleNumber: 'KA01AA0002', unloadingLocation: 'SALEM ', tripIncome: 5000, tds: 100, diesel: 1960, amount: 2940 }),
  ], totals: stateTotals };
  api.getCustomerMonthlyIncome.mockResolvedValue(response('2026-09', [
    { vehicleCorporation: 'IOC', known: true, cutoffDay: 0, halfMonth: false, periods: [{ key: 'month', label: '1 - 30', from: '2026-09-01', to: '2026-09-30', states: [state], totals: stateTotals }], totals: stateTotals },
  ]));

  const { container, unmount } = await mount(<MemoryRouter><MonthlyIncomeSection customerId="c1" /></MemoryRouter>);
  await click(buttonByText(container, 'September 2026'));

  const period = container.querySelector('[data-testid="income-period-IOC-month"]');
  expect(period.querySelector(':scope > summary select[aria-label^="Plant"]')).toBeNull();

  const select = container.querySelector('select[aria-label="Plant for KA"]');
  expect(select.value).toBe('');
  expect(Array.from(select.options).map((option) => option.textContent)).toEqual(['All Plants', 'Belgaum', 'SALEM']);

  const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
  await act(async () => {
    setter.call(select, 'SALEM');
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await act(async () => {});

  const stateBlock = container.querySelector('[data-testid="income-group-IOC-month-IOC-KA"]');
  expect(stateBlock.querySelector(':scope > summary').textContent).toContain('- 1 unloading');
  const tableText = Array.from(stateBlock.querySelectorAll('tbody tr')).map((tr) => tr.textContent).join(' ');
  expect(tableText).toContain('SALEM');
  expect(tableText).not.toContain('Belgaum');
  expect(tableText).toContain('5,000');
  expect(tableText).not.toContain('15,000');
  await unmount();
});

test('each billing period bar has a vehicle pull-down on the right: All Vehicles by default, and a vehicle keeps only its unloadings and recalculates the period', async () => {
  const stateTotals = { trips: 2, pricedTrips: 2, tripIncome: 15000, tds: 300, diesel: 5880, amount: 8820 };
  const state = { state: 'KA', known: true, corporations: ['IOC-KA'], rows: [
    row({ vehicleNumber: 'KA01AA0001', unloadingLocation: 'Belgaum', tripIncome: 10000, tds: 200, diesel: 3920, amount: 5880 }),
    row({ sNo: 2, tripId: 't2', vehicleNumber: 'KA01AA0002', unloadingLocation: 'SALEM', tripIncome: 5000, tds: 100, diesel: 1960, amount: 2940 }),
  ], totals: stateTotals };
  api.getCustomerMonthlyIncome.mockResolvedValue(response('2026-09', [
    { vehicleCorporation: 'IOC', known: true, cutoffDay: 0, halfMonth: false, periods: [{ key: 'month', label: '1 - 30', from: '2026-09-01', to: '2026-09-30', states: [state], totals: stateTotals }], totals: stateTotals },
  ]));

  const { container, unmount } = await mount(<MemoryRouter><MonthlyIncomeSection customerId="c1" /></MemoryRouter>);
  await click(buttonByText(container, 'September 2026'));

  const select = container.querySelector('select[aria-label^="Vehicle for IOC"]');
  expect(select.value).toBe('');
  expect(Array.from(select.options).map((option) => option.textContent)).toEqual(['All Vehicles', 'KA01AA0001 (KA)', 'KA01AA0002 (KA)']);

  const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
  await act(async () => {
    setter.call(select, 'KA01AA0002');
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await act(async () => {});

  const period = container.querySelector('[data-testid="income-period-IOC-month"]');
  expect(period.querySelector(':scope > summary').textContent).toContain('- 1 unloading');
  const tableText = Array.from(period.querySelectorAll('tbody tr')).map((tr) => tr.textContent).join(' ');
  expect(tableText).toContain('KA01AA0002');
  expect(tableText).not.toContain('KA01AA0001');
  expect(tableText).toContain('5,000');
  await unmount();
});

