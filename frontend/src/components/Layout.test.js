import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import Layout from './Layout';

jest.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: { displayName: 'KPS Transports Admin', role: 'customer_admin' },
    signOut: jest.fn(),
  }),
}));

jest.mock('./ReminderCenter', () => () => null);

test('shows the larger user name on the left and smaller site title with the actions', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => {
    root.render(
      <MemoryRouter>
        <Layout><div>Dashboard</div></Layout>
      </MemoryRouter>
    );
  });

  const topbar = container.querySelector('.topbar');
  expect(topbar.firstElementChild.className).toBe('topbar-user-name');
  expect(topbar.firstElementChild.textContent).toContain('KPS Transports Admin');
  expect(topbar.querySelector('.topbar-user-role').textContent).toBe('(customer_admin)');
  expect(topbar.querySelector('.topbar-actions .topbar-site-title').textContent)
    .toBe('KPS Technology — Fleet Management');

  await act(async () => root.unmount());
  globalThis.IS_REACT_ACT_ENVIRONMENT = false;
});
