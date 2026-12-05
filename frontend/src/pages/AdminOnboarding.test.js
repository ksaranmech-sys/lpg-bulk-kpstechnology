import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import * as api from '../api/api';
import AdminOnboarding from './AdminOnboarding';

jest.mock('../api/api', () => ({
  createCustomer: jest.fn(),
}));

jest.mock('../components/Layout', () => function MockLayout({ children }) {
  return <div>{children}</div>;
});

jest.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { role: 'super_admin' } }),
}));

test('onboarding submits company GST and company type checkbox values', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement('div');
  const root = createRoot(container);
  api.createCustomer.mockResolvedValue({
    data: { customer: { companyName: 'Alpha Beta Gas' }, adminUser: { username: 'alphabetagas' } },
  });

  await act(async () => root.render(<AdminOnboarding />));
  const checkbox = container.querySelector('[aria-label="Company GST"]');
  const proprietorCheckbox = container.querySelector('[aria-label="Proprietor"]');
  const partnershipCheckbox = container.querySelector('[aria-label="Partnership"]');
  expect(container.querySelector('.admin-onboarding-credentials').querySelectorAll('.field')).toHaveLength(3);
  expect(checkbox.checked).toBe(false);

  await act(async () => checkbox.click());
  await act(async () => proprietorCheckbox.click());
  expect(checkbox.checked).toBe(false);
  expect(proprietorCheckbox.checked).toBe(true);
  expect(partnershipCheckbox.checked).toBe(false);
  await act(async () => partnershipCheckbox.click());
  expect(checkbox.checked).toBe(false);
  expect(proprietorCheckbox.checked).toBe(false);
  expect(partnershipCheckbox.checked).toBe(true);

  await act(async () => container.querySelector('form').dispatchEvent(
    new Event('submit', { bubbles: true, cancelable: true }),
  ));
  expect(api.createCustomer).toHaveBeenCalledWith(expect.objectContaining({
    gstRegistered: false,
    proprietor: false,
    partnership: true,
  }));

  await act(async () => root.unmount());
  globalThis.IS_REACT_ACT_ENVIRONMENT = false;
});
