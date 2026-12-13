import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import * as api from '../../api/api';
import DriverTripsByMonth from './DriverTripsByMonth';

jest.mock('../../api/api', () => ({
  listTripsForVehicle: jest.fn(),
  createTrip: jest.fn(),
}));

function LocationProbe() {
  const location = useLocation();
  return <span data-testid="location">{location.pathname}</span>;
}

test('starts a new trip from the trip history card and opens it', async () => {
  window.IS_REACT_ACT_ENVIRONMENT = true;
  api.listTripsForVehicle.mockResolvedValue({ data: { trips: [] } });
  api.createTrip.mockResolvedValue({ data: { trip: { _id: 'trip-new' } } });
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);

  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={['/drivers/x']}>
        <Routes>
          <Route
            path="/drivers/x"
            element={<DriverTripsByMonth vehicle={{ _id: 'vehicle-1' }} setError={jest.fn()} setShowArchivedLeaves={jest.fn()} />}
          />
          <Route path="/trips/:id" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>
    );
  });

  const button = Array.from(container.querySelectorAll('button')).find((item) => item.textContent === 'Start Trip');
  expect(button).toBeTruthy();

  await act(async () => {
    button.click();
  });

  expect(api.createTrip).toHaveBeenCalledWith('vehicle-1', {});
  expect(container.querySelector('[data-testid="location"]').textContent).toBe('/trips/trip-new');

  await act(async () => {
    root.unmount();
  });
  container.remove();
});
