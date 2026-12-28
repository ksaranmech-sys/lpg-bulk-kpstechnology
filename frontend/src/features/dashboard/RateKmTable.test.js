import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import * as api from '../../api/api';
import RateKmTable from './RateKmTable';

jest.mock('../../api/api', () => ({
  getRateKmTable: jest.fn(),
  uploadRateKmTable: jest.fn(),
  applyRateKmTable: jest.fn(),
  downloadRateKmTable: jest.fn(),
  deleteRateKmTable: jest.fn(),
}));

const user = { role: 'customer_admin' };

async function mount() {
  window.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => { root.render(<RateKmTable user={user} customerId="c1" />); });
  return { container, root };
}

function buttonByText(container, text) {
  return [...container.querySelectorAll('button')].find((button) => button.textContent.trim() === text);
}

afterEach(() => {
  jest.clearAllMocks();
  document.body.innerHTML = '';
  delete window.IS_REACT_ACT_ENVIRONMENT;
});

test('an uploaded KM Table stays pending until Update KM Table applies it from the chosen date', async () => {
  const pending = { id: 'p1', fileName: 'km.xlsx', uploadedAt: '2026-12-01T00:00:00Z', effectiveDate: null, appliedAt: null };
  const applied = { ...pending, id: 'p1', effectiveDate: '2026-06-15', appliedAt: '2026-06-02T00:00:00Z' };
  api.getRateKmTable.mockResolvedValue({ data: { pending: null, current: null, archive: [] } });
  api.uploadRateKmTable.mockResolvedValue({ data: { pending, current: null, archive: [] } });
  api.applyRateKmTable.mockResolvedValue({ data: { pending: null, current: applied, archive: [applied] } });
  const { container, root } = await mount();

  const file = new File(['x'], 'km.xlsx');
  const input = container.querySelector('input[type="file"]');
  Object.defineProperty(input, 'files', { value: [file] });
  await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
  await act(async () => { container.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });

  expect(api.uploadRateKmTable).toHaveBeenCalledWith(file, 'c1');
  expect(container.textContent).toContain('Pending: km.xlsx');
  const dateInput = container.querySelector('#rate-km-effective-date');
  expect(dateInput.type).toBe('date');

  await act(async () => { buttonByText(container, 'Update KM Table').click(); });

  expect(api.applyRateKmTable).toHaveBeenCalledWith('p1', expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), 'c1');
  expect(container.textContent).toContain('km.xlsx');
  expect(container.textContent).not.toContain('Pending:');
  await act(async () => root.unmount());
});

test('deleting an archived KM Table removes only that sheet from the archive', async () => {
  const current = { id: 's2', fileName: 'new.xlsx', effectiveDate: '2026-06-15', appliedAt: '2026-06-02T00:00:00Z' };
  const archived = { id: 's1', fileName: 'old.xlsx', effectiveDate: '2026-01-01', appliedAt: '2026-01-02T00:00:00Z' };
  api.getRateKmTable.mockResolvedValue({ data: { pending: null, current, archive: [current, archived] } });
  api.deleteRateKmTable.mockResolvedValue({ data: { pending: null, current, archive: [current] } });
  window.confirm = jest.fn(() => true);
  const { container, root } = await mount();

  await act(async () => { buttonByText(container, 'View archive (2)').click(); });
  await act(async () => { container.querySelectorAll('.archive-delete')[1].click(); });

  expect(api.deleteRateKmTable).toHaveBeenCalledWith('s1', 'c1');
  expect(container.textContent).toContain('old.xlsx deleted from the archive.');
  expect(container.textContent).toContain('new.xlsx');
  await act(async () => root.unmount());
});

