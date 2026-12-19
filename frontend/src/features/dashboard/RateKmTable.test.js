import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import * as api from '../../api/api';
import RateKmTable from './RateKmTable';

jest.mock('../../api/api', () => ({
  getRateKmTable: jest.fn(),
  uploadRateKmTable: jest.fn(),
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

test('the upload form stays visible and each uploaded file gets Download and Delete', async () => {
  api.getRateKmTable.mockResolvedValue({ data: { sheets: [{ id: 's1', fileName: 'old.xlsx', uploadedAt: null }] } });
  api.uploadRateKmTable.mockResolvedValue({ data: { sheets: [
    { id: 's1', fileName: 'old.xlsx', uploadedAt: null },
    { id: 's2', fileName: 'km.xlsx', uploadedAt: '2026-12-01T00:00:00Z' },
  ] } });
  const { container, root } = await mount();
  expect(container.querySelector('input[type="file"]')).not.toBeNull();

  const file = new File(['x'], 'km.xlsx');
  const input = container.querySelector('input[type="file"]');
  Object.defineProperty(input, 'files', { value: [file] });
  await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
  await act(async () => { container.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });

  expect(api.uploadRateKmTable).toHaveBeenCalledWith(file, 'c1');
  expect(container.querySelector('input[type="file"]')).not.toBeNull();
  expect(container.textContent).toContain('old.xlsx');
  expect(container.textContent).toContain('km.xlsx');
  expect(buttonByText(container, 'Download ↓')).toBeDefined();
  expect(container.querySelectorAll('button.danger')).toHaveLength(2);
  await act(async () => root.unmount());
});

test('deleting one uploaded file removes only that file', async () => {
  api.getRateKmTable.mockResolvedValue({ data: { sheets: [
    { id: 's1', fileName: 'a.xlsx', uploadedAt: null },
    { id: 's2', fileName: 'b.xlsx', uploadedAt: null },
  ] } });
  api.deleteRateKmTable.mockResolvedValue({ data: { sheets: [{ id: 's2', fileName: 'b.xlsx', uploadedAt: null }] } });
  window.confirm = jest.fn(() => true);
  const { container, root } = await mount();

  await act(async () => { container.querySelectorAll('button.danger')[0].click(); });

  expect(api.deleteRateKmTable).toHaveBeenCalledWith('s1', 'c1');
  expect(container.textContent).not.toContain('a.xlsx');
  expect(container.textContent).toContain('b.xlsx');
  await act(async () => root.unmount());
});
