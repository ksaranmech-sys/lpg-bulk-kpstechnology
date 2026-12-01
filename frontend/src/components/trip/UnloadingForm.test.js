import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import * as api from '../../api/api';
import UnloadingDetailsSummary from './UnloadingDetailsSummary';
import UnloadingForm from './UnloadingForm';

function changeInputValue(input, value) {
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  setValue.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

function changeSelectValue(select, value) {
  const setValue = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
  setValue.call(select, value);
  select.dispatchEvent(new Event('change', { bubbles: true }));
}

jest.mock('../../api/api', () => ({
  setUnloading: jest.fn(),
}));

test('allows saving a manually entered corporation for income fallback', async () => {
  window.IS_REACT_ACT_ENVIRONMENT = true;
  api.setUnloading.mockClear();
  api.setUnloading.mockResolvedValue({});
  const onSaved = jest.fn();
  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => {
    root.render(
      <UnloadingForm
        tripId="trip-manual-corporation"
        trip={{
          loadingLocation: 'Unknown Loading',
          unloadingLocation: 'Unknown Destination',
          unloadingWeightTons: 17.8,
          unloadingDate: '2026-11-05T00:00:00.000Z',
          manualKm: 100,
          isDiverted: false,
        }}
        meta={{ routeKmTable: [] }}
        routeUnloadingOptions={['Unknown Destination']}
        onSaved={onSaved}
      />
    );
  });

  const form = container.querySelector('form');
  const corporationSelect = form.querySelector('select');
  expect(Array.from(corporationSelect.options).map((option) => option.value))
    .toEqual(expect.arrayContaining(['IOC', 'BPC', 'HPC']));
  await act(async () => changeSelectValue(corporationSelect, '__manual_corporation__'));
  const manualCorporationInput = Array.from(form.querySelectorAll('.field'))
    .find((field) => field.querySelector('label')?.textContent === 'Manual Corporation *')
    .querySelector('input');
  const unloadingLocationInput = Array.from(form.querySelectorAll('.field'))
    .find((field) => field.querySelector('label')?.textContent === 'Unloading Location')
    .querySelector('input');
  await act(async () => changeInputValue(unloadingLocationInput, 'Unknown Destination'));

  await act(async () => {
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await Promise.resolve();
  });
  expect(container.textContent).toContain('Please enter the corporation.');
  expect(api.setUnloading).not.toHaveBeenCalled();

  await act(async () => changeInputValue(manualCorporationInput, 'Custom Corp-KA'));
  await act(async () => {
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await Promise.resolve();
  });

  expect(api.setUnloading).toHaveBeenCalledWith(
    'trip-manual-corporation',
    expect.objectContaining({ unloadingCorporation: 'Custom Corp-KA' })
  );
  expect(onSaved).toHaveBeenCalledTimes(1);

  await act(async () => root.unmount());
  delete window.IS_REACT_ACT_ENVIRONMENT;
});

test('shows the default route KM, lets it be edited, and saves the salary override', async () => {
  window.IS_REACT_ACT_ENVIRONMENT = true;
  api.setUnloading.mockResolvedValue({});
  const onSaved = jest.fn();
  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => {
    root.render(
      <UnloadingForm
        tripId="trip-1"
        trip={{
          loadingLocation: ' mrpl, Mangalore ',
          unloadingLocation: 'Belgaum',
          unloadingWeightTons: 17.8,
          unloadingDate: '2026-11-05T00:00:00.000Z',
          corpKm: 880,
          tripKmOverride: null,
          isDiverted: false,
        }}
        meta={{
          routeKmTable: [{
            loadingLocation: 'MRPL,Mangalore',
            unloadingLocation: 'Belgaum',
            corporation: 'IOC-KA',
            km: 880,
          }],
        }}
        routeUnloadingOptions={['Belgaum']}
        onSaved={onSaved}
      />
    );
  });

  const form = container.querySelector('form');
  const tripKmField = Array.from(form.querySelectorAll('.field'))
    .find((field) => field.querySelector('label')?.textContent === 'Trip KM (One Way)');
  const tripKmInput = tripKmField.querySelector('input');
  expect(tripKmInput.value).toBe('440');
  expect(tripKmField.textContent).not.toContain('Default:');

  const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  valueSetter.call(tripKmInput, '460');
  await act(async () => {
    tripKmInput.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => {
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await Promise.resolve();
  });

  expect(api.setUnloading).toHaveBeenCalledWith(
    'trip-1',
    expect.objectContaining({ tripKmOverride: 920 })
  );
  expect(onSaved).toHaveBeenCalledTimes(1);

  await act(async () => root.unmount());
  delete window.IS_REACT_ACT_ENVIRONMENT;
});

test('displays a saved round-trip salary override as one-way Trip KM', async () => {
  window.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => {
    root.render(
      <UnloadingForm
        tripId="trip-saved-override"
        trip={{
          loadingLocation: 'Loading',
          unloadingLocation: 'Unloading',
          unloadingWeightTons: 17.8,
          unloadingDate: '2026-11-05T00:00:00.000Z',
          corpKm: 880,
          tripKmOverride: 792,
          isDiverted: false,
        }}
        meta={{
          routeKmTable: [{
            loadingLocation: 'Loading',
            unloadingLocation: 'Unloading',
            corporation: 'IOC-KA',
            km: 880,
          }],
        }}
        routeUnloadingOptions={['Unloading']}
        onSaved={jest.fn()}
      />
    );
  });

  const tripKmField = Array.from(container.querySelectorAll('.field'))
    .find((field) => field.querySelector('label')?.textContent === 'Trip KM (One Way)');
  expect(tripKmField.querySelector('input').value).toBe('396');

  await act(async () => root.unmount());
  delete window.IS_REACT_ACT_ENVIRONMENT;
});

test('keeps the Trip KM field visible when no default route KM matches', async () => {
  window.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => {
    root.render(
      <UnloadingForm
        tripId="trip-2"
        trip={{
          loadingLocation: 'Unknown Loading Location',
          unloadingLocation: 'Belgaum',
          unloadingWeightTons: 17.8,
          unloadingDate: '2026-11-05T00:00:00.000Z',
          corpKm: null,
          tripKmOverride: null,
          isDiverted: false,
        }}
        meta={{ routeKmTable: [] }}
        routeUnloadingOptions={['Belgaum']}
        onSaved={jest.fn()}
      />
    );
  });

  const tripKmField = Array.from(container.querySelectorAll('.field'))
    .find((field) => field.querySelector('label')?.textContent === 'Trip KM (One Way)');
  expect(tripKmField).toBeTruthy();
  expect(tripKmField.querySelector('input').value).toBe('');
  expect(tripKmField.textContent).toContain('No matching route KM default');

  await act(async () => root.unmount());
  delete window.IS_REACT_ACT_ENVIRONMENT;
});

test('shows the KM-table value for the divert leg without per-trip manual entry', async () => {
  window.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => {
    root.render(
      <UnloadingForm
        tripId="trip-divert"
        trip={{
          loadingLocation: 'Loading',
          unloadingLocation: 'Unloading',
          unloadingWeightTons: 17.8,
          unloadingDate: '2026-11-05T00:00:00.000Z',
          corpKm: 100,
          tripKmOverride: null,
          isDiverted: true,
          divertUnloadingLocation: 'New Unloading',
          divertDate: '2026-11-06T00:00:00.000Z',
        }}
        meta={{
          routeKmTable: [
            { loadingLocation: 'Loading', unloadingLocation: 'Unloading', corporation: 'IOC-KA', km: 100 },
            { loadingLocation: 'Unloading', unloadingLocation: 'New Unloading', corporation: 'IOC-KA', km: 220 },
          ],
        }}
        routeUnloadingOptions={['Unloading', 'New Unloading']}
        onSaved={jest.fn()}
      />
    );
  });

  const form = container.querySelector('form');
  const divertKmField = Array.from(form.querySelectorAll('.field'))
    .find((field) => field.querySelector('label')?.textContent === 'Trip KM Divert (One Way)');
  const divertKmInput = divertKmField.querySelector('input');
  expect(divertKmInput.value).toBe('110');
  expect(divertKmInput.readOnly).toBe(true);
  expect(form.textContent).not.toContain('Manual KM Divert');

  await act(async () => root.unmount());
  delete window.IS_REACT_ACT_ENVIRONMENT;
});

test('displays saved Trip KM and manual divert KM as one-way values in the summary', async () => {
  window.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => root.render(
    <UnloadingDetailsSummary
      trip={{
        unloadingLocation: 'Unloading',
        tripKmOverride: 792,
        corpKm: 880,
        isDiverted: true,
        divertUnloadingLocation: 'New Unloading',
        manualKmDivert: 200,
      }}
      onEdit={jest.fn()}
    />
  ));

  expect(container.textContent).toContain('Trip KM (One Way) 396 km');
  expect(container.textContent).toContain('Manual KM Divert (One Way) 200 km');

  await act(async () => root.unmount());
  delete window.IS_REACT_ACT_ENVIRONMENT;
});

test('requires a manual divert KM when the route has no KM-table default', async () => {
  window.IS_REACT_ACT_ENVIRONMENT = true;
  api.setUnloading.mockClear();
  api.setUnloading.mockResolvedValue({});
  const onSaved = jest.fn();
  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => {
    root.render(
      <UnloadingForm
        tripId="trip-divert-no-route"
        trip={{
          loadingLocation: 'Loading',
          unloadingLocation: 'Unloading',
          unloadingWeightTons: 17.8,
          unloadingDate: '2026-11-05T00:00:00.000Z',
          corpKm: 100,
          tripKmOverride: null,
          isDiverted: true,
          divertUnloadingLocation: 'New Unloading',
          divertDate: '2026-11-06T00:00:00.000Z',
        }}
        meta={{
          routeKmTable: [
            { loadingLocation: 'Loading', unloadingLocation: 'Unloading', corporation: 'IOC-KA', km: 100 },
          ],
        }}
        routeUnloadingOptions={['Unloading', 'New Unloading']}
        onSaved={onSaved}
      />
    );
  });

  const form = container.querySelector('form');
  const divertKmField = Array.from(form.querySelectorAll('.field'))
    .find((field) => field.querySelector('label')?.textContent === 'Manual KM Divert (One Way) (Required)');
  const manualDivertKmInput = divertKmField.querySelector('input');
  expect(manualDivertKmInput.required).toBe(true);
  expect(manualDivertKmInput.placeholder).toBe('Required');

  await act(async () => {
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await Promise.resolve();
  });
  expect(container.textContent).toContain('Please enter Manual KM Divert between the unloading and divert location (One Way).');
  expect(api.setUnloading).not.toHaveBeenCalled();

  await act(async () => changeInputValue(manualDivertKmInput, '110'));
  await act(async () => {
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await Promise.resolve();
  });
  expect(api.setUnloading).toHaveBeenCalledWith(
    'trip-divert-no-route',
    expect.objectContaining({ manualKmDivert: 110 })
  );
  expect(onSaved).toHaveBeenCalledTimes(1);

  await act(async () => root.unmount());
  delete window.IS_REACT_ACT_ENVIRONMENT;
});
