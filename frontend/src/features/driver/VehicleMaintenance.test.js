import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import * as api from '../../api/api';
import VehicleMaintenance from './VehicleMaintenance';

jest.mock('../../api/api', () => ({
  listVehicleHistory: jest.fn().mockResolvedValue({ data: { history: [] } }),
  listTripsForVehicle: jest.fn().mockResolvedValue({ data: { trips: [] } }),
  getVehicle: jest.fn(),
  updateVehicleMaintenance: jest.fn(),
}));
jest.mock('./VehicleTyreDetails', () => () => null);

beforeEach(() => {
  mockEmptyHistory();
  api.listTripsForVehicle.mockResolvedValue({ data: { trips: [] } });
});

const vehicle = {
  _id: 'vehicle-1',
  vehicleNumber: 'KA01AB1234',
  lastKnownOdometer: 1100,
  maintenanceComponents: [{
    name: 'Engine Oil',
    startingOdometerKm: 1000,
    expectedKm: 2000,
    reminderKm: 500,
  }, {
    name: 'Battery',
    startingOdometerKm: 900,
    expectedKm: 1800,
    reminderKm: 400,
  }],
};

function changeInputValue(input, value) {
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  setValue.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

function mockEmptyHistory() {
  api.listVehicleHistory.mockResolvedValue({ data: { history: [] } });
}

test('maintenance fields are read-only until edit and save returns to read-only mode', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  mockEmptyHistory();
  const updatedVehicle = {
    ...vehicle,
    maintenanceComponents: [{ ...vehicle.maintenanceComponents[0], expectedKm: 2500 }],
  };
  api.updateVehicleMaintenance.mockResolvedValue({ data: { vehicle: updatedVehicle } });
  const onVehicleUpdated = jest.fn();
  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => root.render(
    <VehicleMaintenance vehicle={vehicle} onVehicleUpdated={onVehicleUpdated} />
  ));

  const expectedInput = container.querySelector('[aria-label="Engine Oil expected KM"]');
  expect(expectedInput.readOnly).toBe(true);
  expect(container.querySelector('button[type="submit"]')).toBeNull();
  expect(container.textContent).toContain('Edit');
  expect(container.textContent).not.toContain('Battery');

  await act(async () => container.querySelector('button[type="button"]').click());
  expect(expectedInput.readOnly).toBe(false);
  expect(container.querySelector('button[type="submit"]').textContent).toBe('Save');

  await act(async () => {
    changeInputValue(expectedInput, '2500');
  });
  await act(async () => container.querySelector('form').dispatchEvent(
    new Event('submit', { bubbles: true, cancelable: true })
  ));

  expect(api.updateVehicleMaintenance).toHaveBeenCalledWith('vehicle-1', [{
    name: 'Engine Oil',
    startingOdometerKm: 1000,
    startingTripKm: null,
    expectedKm: 2500,
    reminderKm: 500,
  }, ...['Gear Oil', 'Clutch Oil', 'Crown Oil', 'Wheel Grease', 'Tyre Powder'].map((name) => ({
    name,
    startingOdometerKm: null,
    startingTripKm: null,
    expectedKm: null,
    reminderKm: null,
  }))]);
  expect(onVehicleUpdated).toHaveBeenCalledWith(updatedVehicle);
  expect(container.querySelector('[aria-label="Engine Oil expected KM"]').readOnly).toBe(true);
  expect(container.querySelector('button[type="submit"]')).toBeNull();
  expect(container.querySelector('[role="status"]').textContent).toBe('Vehicle maintenance reminders saved.');

  await act(async () => root.unmount());
  globalThis.IS_REACT_ACT_ENVIRONMENT = false;
});

test('recalculates maintenance usage immediately when starting values change', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  mockEmptyHistory();
  const container = document.createElement('div');
  const root = createRoot(container);
  await act(async () => {
    root.render(<VehicleMaintenance vehicle={vehicle} onVehicleUpdated={jest.fn()} />);
  });

  await act(async () => container.querySelector('button[type="button"]').click());
  const startingOdometer = container.querySelector('[aria-label="Engine Oil starting odometer"]');
  const tillNowOdometer = container.querySelector('[aria-label="Engine Oil till now KM"]');
  await act(async () => changeInputValue(startingOdometer, '900'));
  expect(tillNowOdometer.value).toBe('200');

  await act(async () => root.unmount());
  globalThis.IS_REACT_ACT_ENVIRONMENT = false;
});

test('Battery cannot be added as a custom maintenance component', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  mockEmptyHistory();
  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => root.render(<VehicleMaintenance vehicle={vehicle} />));
  await act(async () => container.querySelector('button[type="button"]').click());
  const nameInput = container.querySelector(`#maintenance-component-${vehicle._id}`);
  await act(async () => changeInputValue(nameInput, 'Battery'));
  await act(async () => {
    Array.from(container.querySelectorAll('button'))
      .find((button) => button.textContent === 'Add Component')
      .click();
  });

  expect(container.querySelector('[role="alert"]').textContent)
    .toBe('Battery is not available as a maintenance component.');
  expect(container.querySelector('[aria-label="Battery starting odometer"]')).toBeNull();

  await act(async () => root.unmount());
  globalThis.IS_REACT_ACT_ENVIRONMENT = false;
});

test('cancel discards unsaved maintenance edits', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  mockEmptyHistory();
  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => root.render(<VehicleMaintenance vehicle={vehicle} />));
  await act(async () => container.querySelector('button[type="button"]').click());
  const expectedInput = container.querySelector('[aria-label="Engine Oil expected KM"]');
  await act(async () => {
    changeInputValue(expectedInput, '2500');
  });
  expect(expectedInput.value).toBe('2500');
  await act(async () => {
    Array.from(container.querySelectorAll('button'))
      .find((button) => button.textContent === 'Cancel')
      .click();
  });

  expect(container.querySelector('[aria-label="Engine Oil expected KM"]').value).toBe('2000');
  expect(container.querySelector('[aria-label="Engine Oil expected KM"]').readOnly).toBe(true);
  expect(api.updateVehicleMaintenance).not.toHaveBeenCalled();

  await act(async () => root.unmount());
  globalThis.IS_REACT_ACT_ENVIRONMENT = false;
});

test('vehicle maintenance renders the cumulative trip KM box', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => root.render(<VehicleMaintenance vehicle={vehicle} />));

  expect(container.textContent).not.toContain('Vehicle Change History');
  expect(container.querySelector('[aria-label="Latest cumulative trip KM"]')).not.toBeNull();

  await act(async () => root.unmount());
  globalThis.IS_REACT_ACT_ENVIRONMENT = false;
});

test('shows latest cumulative trip KM beside the vehicle heading, excluding open trips', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  api.listTripsForVehicle.mockResolvedValueOnce({
    data: {
      trips: [
        { status: 'closed', turnDate: '2020-01-10T10:00:00', driverKm: 100 },
        { status: 'closed', turnDate: '2020-02-10T10:00:00', driverKm: 50 },
        { status: 'open', turnDate: '2020-02-12T10:00:00', driverKm: 999 },
      ],
    },
  });
  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => root.render(<VehicleMaintenance vehicle={vehicle} />));

  const box = container.querySelector('[aria-label="Latest cumulative trip KM"]');
  expect(box.textContent).toContain('150 km');
  expect(api.listTripsForVehicle).toHaveBeenCalledWith('vehicle-1');

  await act(async () => root.unmount());
  globalThis.IS_REACT_ACT_ENVIRONMENT = false;
});

test('starting odo / trip KM split shows till-now ODO and trip KM', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  mockEmptyHistory();
  api.listTripsForVehicle.mockResolvedValueOnce({
    data: { trips: [{ status: 'closed', turnDate: '2020-01-10T10:00:00', driverKm: 150 }] },
  });
  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => root.render(<VehicleMaintenance vehicle={{
    ...vehicle,
    maintenanceComponents: [{ ...vehicle.maintenanceComponents[0], startingTripKm: 40 }],
  }} />));

  expect(container.querySelector('[aria-label="Engine Oil starting odometer"]').value).toBe('1000');
  expect(container.querySelector('[aria-label="Engine Oil starting trip KM"]').value).toBe('40');
  expect(container.querySelector('[aria-label="Engine Oil till now KM"]').value).toBe('100');
  expect(container.querySelector('[aria-label="Engine Oil till now trip KM"]').value).toBe('110');

  await act(async () => root.unmount());
  globalThis.IS_REACT_ACT_ENVIRONMENT = false;
});

test('trip KM till now stays blank until a starting trip KM is entered', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  mockEmptyHistory();
  api.listTripsForVehicle.mockResolvedValueOnce({
    data: { trips: [{ status: 'closed', turnDate: '2020-01-10T10:00:00', driverKm: 150 }] },
  });
  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => root.render(<VehicleMaintenance vehicle={vehicle} />));

  expect(container.querySelector('[aria-label="Engine Oil till now trip KM"]').value).toBe('');

  await act(async () => root.unmount());
  globalThis.IS_REACT_ACT_ENVIRONMENT = false;
});
