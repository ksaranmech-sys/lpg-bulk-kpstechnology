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

test('onboarding submits the GST Registered checkbox value', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement('div');
  const root = createRoot(container);
  api.createCustomer.mockResolvedValue({
    data: { customer: { companyName: 'Alpha Beta Gas' }, adminUser: { username: 'alphabetagas' } },
  });

  await act(async () => root.render(<AdminOnboarding />));
  const checkbox = container.querySelector('input[type="checkbox"]');
  expect(container.querySelector('.admin-onboarding-credentials').querySelectorAll('.field')).toHaveLength(3);
  expect(checkbox.checked).toBe(false);

  await act(async () => checkbox.click());
  expect(checkbox.checked).toBe(true);

  await act(async () => container.querySelector('form').dispatchEvent(
    new Event('submit', { bubbles: true, cancelable: true }),
  ));
  expect(api.createCustomer).toHaveBeenCalledWith(expect.objectContaining({ gstRegistered: true }));

  await act(async () => root.unmount());
  globalThis.IS_REACT_ACT_ENVIRONMENT = false;
});
