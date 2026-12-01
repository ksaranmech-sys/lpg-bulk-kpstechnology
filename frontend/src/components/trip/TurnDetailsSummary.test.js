import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import TurnDetailsSummary from './TurnDetailsSummary';

test('shows one-way KM from Load Turn to the normal unloading location', async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => root.render(
    <TurnDetailsSummary
      trip={{
        turnNumber: 10,
        turnDate: '2026-11-06T12:00:00.000Z',
        fillingOrderLocation: 'Filling Order',
        unloadingLocation: 'Unloading',
      }}
      meta={{
        routeKmTable: [
          { loadingLocation: 'Filling Order', unloadingLocation: 'Unloading', km: 792 },
        ],
      }}
      onEdit={jest.fn()}
    />
  ));

  expect(container.textContent).toMatch(/\d{2}\/\d{2}\/2026, \d{1,2}:\d{2}/);
  expect(container.textContent).toContain('Trip KM Return (One Way) 396 km');

  await act(async () => root.unmount());
  global.IS_REACT_ACT_ENVIRONMENT = false;
});

test('uses the normal unloading location for Load Turn KM on diverted trips', async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => root.render(
    <TurnDetailsSummary
      trip={{
        turnNumber: 10,
        turnDate: '2026-11-06T12:00:00.000Z',
        fillingOrderLocation: 'Filling Order',
        unloadingLocation: 'Unloading',
        isDiverted: true,
        divertUnloadingLocation: 'Diverted',
      }}
      meta={{
        routeKmTable: [
          { loadingLocation: 'Filling Order', unloadingLocation: 'Unloading', km: 310 },
          { loadingLocation: 'Filling Order', unloadingLocation: 'Diverted', km: 410 },
        ],
      }}
      onEdit={jest.fn()}
    />
  ));

  expect(container.textContent).toContain('Trip KM Return (One Way) 155 km');

  await act(async () => root.unmount());
  global.IS_REACT_ACT_ENVIRONMENT = false;
});
