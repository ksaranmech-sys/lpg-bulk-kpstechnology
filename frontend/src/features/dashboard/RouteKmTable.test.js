import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import * as api from '../../api/api';
import RouteKmTable from './RouteKmTable';

jest.mock('../../api/api', () => ({
  getMeta: jest.fn(),
  updateRouteKmTable: jest.fn(),
}));

test('splits the stored corporation into Corporation and State columns', async () => {
  window.IS_REACT_ACT_ENVIRONMENT = true;
  api.getMeta.mockResolvedValue({
    data: { routeKmTable: [{ id: 'r1', loadingLocation: 'Chennai', unloadingLocation: 'Bengaluru', corporation: 'IOC-KA', km: 350 }] },
  });
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);

  await act(async () => {
    root.render(<RouteKmTable user={{ role: 'super_admin' }} />);
  });
  const headers = Array.from(container.querySelectorAll('thead th')).map((th) => th.textContent);
  expect(headers).toEqual(['Select', 'Loading Location', 'Unloading Location', 'Corporation', 'State', 'KM']);

  const corporationInput = container.querySelector('tbody tr:first-child input[placeholder="Corporation"]');
  const stateInput = container.querySelector('tbody tr:first-child input[placeholder="State"]');
  expect(corporationInput.value).toBe('IOC');
  expect(stateInput.value).toBe('KA');

  await act(async () => {
    root.unmount();
  });
  container.remove();
});
