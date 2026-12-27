import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { formatMonthLabel } from '@kps/shared';
import MonthlyTripKmSection from './MonthlyTripKmSection';
import * as api from '../../api/api';
import { downloadSectionReportExcel, printSectionReport } from './SectionReport';

jest.mock('../../api/api', () => ({
  getVehicleIncomeKm: jest.fn(),
}));

jest.mock('./SectionReport', () => ({
  ...jest.requireActual('./SectionReport'),
  printSectionReport: jest.fn(),
  downloadSectionReportExcel: jest.fn(),
}));

jest.mock('./MonthlyTripKmChart', () => ({ data }) => <div>Chart months {data.length}</div>);

const vehicles = [
  { _id: 'vehicle-1', vehicleNumber: 'KA01AB1234' },
  { _id: 'vehicle-2', vehicleNumber: 'KA02CD5678' },
];

function buttonByText(container, text) {
  return Array.from(container.querySelectorAll('button')).find((button) => button.textContent === text);
}

test('selecting a vehicle shows its last-12-months table under the chart', async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const previousMonth = new Date();
  previousMonth.setDate(1);
  previousMonth.setMonth(previousMonth.getMonth() - 1);
  const previousMonthKey = `${previousMonth.getFullYear()}-${String(previousMonth.getMonth() + 1).padStart(2, '0')}`;
  const thirteenMonthsAgo = new Date();
  thirteenMonthsAgo.setDate(1);
  thirteenMonthsAgo.setMonth(thirteenMonthsAgo.getMonth() - 13);
  const oldMonthKey = `${thirteenMonthsAgo.getFullYear()}-${String(thirteenMonthsAgo.getMonth() + 1).padStart(2, '0')}`;
  api.getVehicleIncomeKm.mockResolvedValue({
    data: {
      months: [
        { monthKey: previousMonthKey, tripCount: 1, km: 120 },
        { monthKey: oldMonthKey, tripCount: 1, km: 999 },
      ],
    },
  });
  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => {
    root.render(<MonthlyTripKmSection vehicles={vehicles} loading={false} />);
  });

  const vehicleSelect = container.querySelector('#monthly-trip-km-vehicle');
  await act(async () => {
    vehicleSelect.value = 'vehicle-1';
    vehicleSelect.dispatchEvent(new Event('change', { bubbles: true }));
  });

  expect(container.querySelector('#monthly-trip-km-vehicle-bottom')).toBeNull();
  expect(container.querySelector('#monthly-trip-km-vehicle').value).toBe('vehicle-1');
  expect(container.textContent).toContain('Monthly KM - KA01AB1234');
  expect(container.querySelector('table')).not.toBeNull();
  expect(container.textContent).toContain('120 km');
  expect(container.textContent).not.toContain(formatMonthLabel(oldMonthKey));

  await act(async () => root.unmount());
  global.IS_REACT_ACT_ENVIRONMENT = false;
});

test('defaults to All vehicles with a monthly chart and no month selector', async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  api.getVehicleIncomeKm.mockResolvedValue({ data: { months: [] } });
  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => {
    root.render(<MonthlyTripKmSection vehicles={vehicles} loading={false} />);
  });

  expect(container.querySelector('#monthly-trip-km-vehicle').value).toBe('all');
  expect(container.querySelector('.section-period-month')).toBeNull();
  expect(container.textContent).toContain('Monthly KM - All vehicles');
  expect(container.textContent).toContain('Chart months 12');
  expect(api.getVehicleIncomeKm).toHaveBeenCalledWith('vehicle-1');
  expect(api.getVehicleIncomeKm).toHaveBeenCalledWith('vehicle-2');

  await act(async () => root.unmount());
  global.IS_REACT_ACT_ENVIRONMENT = false;
});

test('Download PDF loads trips for every vehicle when All vehicles is selected', async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  // Run the deferred print synchronously so the test does not depend on frame timing.
  const frameSpy = jest.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    callback(0);
    return 0;
  });
  api.getVehicleIncomeKm.mockResolvedValue({ data: { months: [] } });
  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => {
    root.render(<MonthlyTripKmSection vehicles={vehicles} loading={false} />);
  });
  api.getVehicleIncomeKm.mockClear();

  await act(async () => {
    buttonByText(container, 'Download PDF').click();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

  expect(api.getVehicleIncomeKm).toHaveBeenCalledTimes(2);
  expect(api.getVehicleIncomeKm).toHaveBeenCalledWith('vehicle-1');
  expect(api.getVehicleIncomeKm).toHaveBeenCalledWith('vehicle-2');
  expect(printSectionReport).toHaveBeenCalledWith('report-trip-km', expect.stringContaining('Monthly KM (Corporation cutoff date IOC, HPC-Month end & BPC-5th)'));

  frameSpy.mockRestore();
  await act(async () => root.unmount());
  global.IS_REACT_ACT_ENVIRONMENT = false;
});

test('Download Excel is limited to the selected vehicle', async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const frameSpy = jest.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    callback(0);
    return 0;
  });
  api.getVehicleIncomeKm.mockClear();
  api.getVehicleIncomeKm.mockResolvedValue({ data: { months: [] } });
  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => {
    root.render(<MonthlyTripKmSection vehicles={vehicles} loading={false} />);
  });

  const vehicleSelect = container.querySelector('#monthly-trip-km-vehicle');
  await act(async () => {
    vehicleSelect.value = 'vehicle-2';
    vehicleSelect.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect(container.querySelector('#monthly-trip-km-vehicle').value).toBe('vehicle-2');
  api.getVehicleIncomeKm.mockClear();

  await act(async () => {
    buttonByText(container, 'Download Excel').click();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

  expect(api.getVehicleIncomeKm).toHaveBeenCalledTimes(1);
  expect(api.getVehicleIncomeKm).toHaveBeenCalledWith('vehicle-2');
  expect(downloadSectionReportExcel).toHaveBeenCalledWith('report-trip-km', expect.stringContaining('Monthly KM (Corporation cutoff date IOC, HPC-Month end & BPC-5th)'));

  frameSpy.mockRestore();
  await act(async () => root.unmount());
  global.IS_REACT_ACT_ENVIRONMENT = false;
});
