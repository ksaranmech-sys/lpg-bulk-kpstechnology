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

test('after an upload the card offers Download and Delete instead of the file input', async () => {
  api.getRateKmTable.mockResolvedValue({ data: { sheet: null } });
  api.uploadRateKmTable.mockResolvedValue({ data: { sheet: { fileName: 'km.xlsx', uploadedAt: '2026-12-01T00:00:00Z' } } });
  const { container, root } = await mount();
  expect(container.querySelector('input[type="file"]')).not.toBeNull();

  const file = new File(['x'], 'km.xlsx');
  const input = container.querySelector('input[type="file"]');
  Object.defineProperty(input, 'files', { value: [file] });
  await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
  await act(async () => { container.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });

  expect(api.uploadRateKmTable).toHaveBeenCalledWith(file, 'c1');
  expect(container.querySelector('input[type="file"]')).toBeNull();
  expect(container.textContent).toContain('km.xlsx');
  expect(buttonByText(container, 'Download ↓')).toBeDefined();
  expect(buttonByText(container, 'Delete')).toBeDefined();
  await act(async () => root.unmount());
});

test('deleting the uploaded table returns the card to the upload form', async () => {
  api.getRateKmTable.mockResolvedValue({ data: { sheet: { fileName: 'km.xlsx', uploadedAt: null } } });
  api.deleteRateKmTable.mockResolvedValue({ data: { sheet: null } });
  window.confirm = jest.fn(() => true);
  const { container, root } = await mount();

  await act(async () => { buttonByText(container, 'Delete').click(); });

  expect(api.deleteRateKmTable).toHaveBeenCalledWith('c1');
  expect(container.querySelector('input[type="file"]')).not.toBeNull();
  await act(async () => root.unmount());
});
