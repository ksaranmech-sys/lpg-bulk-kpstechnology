import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import * as api from '../../api/api';
import TollChargeCalculationSection from './TollChargeCalculationSection';

jest.mock('../../api/api', () => ({
  calculateTollCharges: jest.fn(),
}));

test('calculates and displays document toll totals without trip or driver inputs', async () => {
  window.IS_REACT_ACT_ENVIRONMENT = true;
  api.calculateTollCharges.mockResolvedValue({
    data: {
      rows: [{
        date: '2026-11-10',
        vehicleNumber: 'KA01AB1234',
        transactionCount: 2,
        amount: 145.75,
      }],
      totals: { transactionCount: 2, amount: 145.75 },
    },
  });
  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => root.render(<TollChargeCalculationSection />));
  expect(container.textContent).toContain('Toll Charge Calculation');
  expect(container.textContent).toContain('no driver or trip records are changed');
  expect(container.querySelector('#toll-charge-file').accept).toContain('.pdf');
  expect(container.querySelector('#toll-charge-file').accept).toContain('.xlsx');
  expect(container.querySelector('#toll-charge-file').accept).toContain('.csv');
  expect(container.querySelector('#toll-charge-file')).not.toBeNull();
  expect(container.querySelector('#toll-charge-vehicle')).toBeNull();

  const file = new File(['statement'], 'tolls.csv', { type: 'text/csv' });
  const input = container.querySelector('#toll-charge-file');
  Object.defineProperty(input, 'files', { configurable: true, value: [file] });
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await act(async () => {
    container.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await Promise.resolve();
  });

  expect(api.calculateTollCharges).toHaveBeenCalledWith(file);
  expect(container.textContent).toContain('₹145.75');
  expect(container.textContent).toContain('KA01AB1234');
  expect(container.textContent).toContain('2 transactions');

  await act(async () => root.unmount());
  delete window.IS_REACT_ACT_ENVIRONMENT;
});
