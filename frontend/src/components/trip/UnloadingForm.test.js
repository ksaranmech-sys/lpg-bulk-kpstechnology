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

jest.mock('../../api/api', () => ({
  setUnloading: jest.fn(),
}));

test('offers only the uploaded Rate KM table corporations', async () => {
  window.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => {
    root.render(
      <UnloadingForm
        tripId="trip-table-corporation"
        trip={{ loadingLocation: 'IPPL, Chennai', unloadingWeightTons: 17.8, unloadingDate: '2026-11-05T00:00:00.000Z', isDiverted: false }}
        meta={{ routeKmTable: [
          { loadingLocation: 'IPPL, Chennai', unloadingLocation: 'Trichy', corporation: 'IOC-TN', km: 383 },
          { loadingLocation: 'IPPL, Chennai', unloadingLocation: 'Belgaum', corporation: 'IOC-KA', km: 900 },
        ] }}
        routeUnloadingOptions={['Trichy', 'Belgaum']}
        onSaved={jest.fn()}
      />
    );
  });

  const form = container.querySelector('form');
  const corporationField = Array.from(form.querySelectorAll('.field'))
    .find((field) => field.querySelector('label')?.textContent === 'Corporation');
  await act(async () => {
    corporationField.querySelector('[aria-hidden="true"]')
      .dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  expect(container.textContent).toContain('IOC');
  expect(container.textContent).not.toContain('BPC');
  expect(container.textContent).not.toContain('HPC');
  await act(async () => root.unmount());
});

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
        meta={{ routeKmTable: [{ loadingLocation: 'Some Loading', unloadingLocation: 'Some Unloading', corporation: 'IOC-KA', km: 50 }] }}
        routeUnloadingOptions={['Unknown Destination']}
        onSaved={onSaved}
      />
    );
  });

  const form = container.querySelector('form');
  const corporationField = Array.from(form.querySelectorAll('.field'))
    .find((field) => field.querySelector('label')?.textContent === 'Corporation');
  const corporationInput = corporationField.querySelector('input');
  await act(async () => {
    corporationField.querySelector('[aria-hidden="true"]')
      .dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  expect(container.textContent).toContain('IOC');
  expect(container.textContent).not.toContain('BPC');
  expect(container.textContent).not.toContain('HPC');
  expect(Array.from(form.querySelectorAll('.field label')).map((label) => label.textContent))
    .not.toContain('Manual Corporation *');
  await act(async () => changeInputValue(corporationInput, 'Custom Corp'));
  const stateField = Array.from(form.querySelectorAll('.field'))
    .find((field) => field.querySelector('label')?.textContent === 'State');
  await act(async () => changeInputValue(stateField.querySelector('input'), 'KA'));
  const unloadingLocationInput = Array.from(form.querySelectorAll('.field'))
    .find((field) => field.querySelector('label')?.textContent === 'Unloading Location')
    .querySelector('input');
  expect(unloadingLocationInput.value).toBe('Unknown Destination');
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

test('shows every uploaded state when the arrow is clicked after the State input is focused', async () => {
  window.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement('div');
  const root = createRoot(container);
  const routeKmTable = ['AP', 'KA', 'KL', 'PY', 'TN', 'TS'].map((state, index) => ({
    loadingLocation: 'IPPL, Chennai', unloadingLocation: `Loc ${index}`, corporation: `IOC-${state}`, km: 100 + index,
  }));

  await act(async () => {
    root.render(
      <UnloadingForm
        tripId="trip-state-arrow"
        trip={{ loadingLocation: 'IPPL, Chennai', unloadingWeightTons: 17.8, unloadingDate: '2026-11-05T00:00:00.000Z', isDiverted: false }}
        meta={{ routeKmTable }}
        routeUnloadingOptions={routeKmTable.map((row) => row.unloadingLocation)}
        onSaved={jest.fn()}
      />
    );
  });

  const stateField = Array.from(container.querySelectorAll('form .field'))
    .find((field) => field.querySelector('label')?.textContent === 'State');
  await act(async () => stateField.querySelector('input').dispatchEvent(new FocusEvent('focus', { bubbles: true })));
  await act(async () => stateField.querySelector('[aria-hidden="true"]').dispatchEvent(new MouseEvent('click', { bubbles: true })));
  expect(Array.from(stateField.querySelectorAll('li')).map((li) => li.textContent)).toEqual(['AP', 'KA', 'KL', 'PY', 'TN', 'TS']);

  await act(async () => root.unmount());
  delete window.IS_REACT_ACT_ENVIRONMENT;
});

test('shows a saved IOC-KL corporation as separate Corporation and State inputs', async () => {
  window.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement('div');
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <UnloadingForm
        tripId="trip-split-corporation"
        trip={{
          loadingLocation: 'Chennai',
          unloadingLocation: 'Kochi',
          unloadingCorporation: 'IOC-KL',
          unloadingWeightTons: 17.8,
          unloadingDate: '2026-11-05T00:00:00.000Z',
          isDiverted: false,
        }}
        meta={{ routeKmTable: [] }}
        routeUnloadingOptions={['Kochi']}
        onSaved={jest.fn()}
      />
    );
  });

  const valueOf = (label) => Array.from(container.querySelectorAll('form .field'))
    .find((field) => field.querySelector('label')?.textContent === label)
    .querySelector('input').value;
  expect(valueOf('Corporation')).toBe('IOC');
  expect(valueOf('State')).toBe('KL');

  await act(async () => root.unmount());
  delete window.IS_REACT_ACT_ENVIRONMENT;
});

test('uses the KM table route when the saved Trip KM override is 0', async () => {
  window.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => {
    root.render(
      <UnloadingForm
        tripId="trip-1"
        trip={{
          loadingLocation: 'MRPL,Mangalore',
          unloadingLocation: 'Shimoga',
          unloadingWeightTons: 18,
          unloadingDate: '2026-12-07T00:00:00.000Z',
          corpKm: 0,
          tripKmOverride: 0,
          isDiverted: false,
        }}
        meta={{
          routeKmTable: [{
            loadingLocation: 'MRPL,Mangalore',
            unloadingLocation: 'Shimoga',
            corporation: 'IOC-KA',
            km: 640,
          }],
        }}
        routeUnloadingOptions={['Shimoga']}
        onSaved={jest.fn()}
      />
    );
  });

  const tripKmField = Array.from(container.querySelectorAll('.field'))
    .find((field) => field.querySelector('label')?.textContent === 'Trip KM (Two Way)');
  expect(tripKmField.querySelector('input').value).toBe('640');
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
    .find((field) => field.querySelector('label')?.textContent === 'Trip KM (Two Way)');
  const tripKmInput = tripKmField.querySelector('input');
  expect(tripKmInput.value).toBe('880');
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
    expect.objectContaining({ tripKmOverride: 460 })
  );
  expect(onSaved).toHaveBeenCalledTimes(1);

  await act(async () => root.unmount());
  delete window.IS_REACT_ACT_ENVIRONMENT;
});

test('displays a saved round-trip salary override as two-way Trip KM', async () => {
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
    .find((field) => field.querySelector('label')?.textContent === 'Trip KM (Two Way)');
  expect(tripKmField.querySelector('input').value).toBe('792');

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
    .find((field) => field.querySelector('label')?.textContent === 'Trip KM (Two Way)');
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
    .find((field) => field.querySelector('label')?.textContent === 'Trip KM Divert (Two Way)');
  const divertKmInput = divertKmField.querySelector('input');
  expect(divertKmInput.value).toBe('220');
  expect(divertKmInput.readOnly).toBe(true);
  expect(form.textContent).not.toContain('Manual KM Divert');

  await act(async () => root.unmount());
  delete window.IS_REACT_ACT_ENVIRONMENT;
});

test('displays saved Trip KM as two-way and manual divert KM as one-way in the summary', async () => {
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

  expect(container.textContent).toContain('Trip KM (Two Way) 792 km');
  expect(container.textContent).toContain('Manual KM Divert (Two Way) 400 km');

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
    .find((field) => field.querySelector('label')?.textContent === 'Manual KM Divert (Two Way) (Required)');
  const manualDivertKmInput = divertKmField.querySelector('input');
  expect(manualDivertKmInput.required).toBe(true);
  expect(manualDivertKmInput.placeholder).toBe('Required');

  await act(async () => {
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await Promise.resolve();
  });
  expect(container.textContent).toContain('Please enter Manual KM Divert between the unloading and divert location (Two Way).');
  expect(api.setUnloading).not.toHaveBeenCalled();

  await act(async () => changeInputValue(manualDivertKmInput, '220'));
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
