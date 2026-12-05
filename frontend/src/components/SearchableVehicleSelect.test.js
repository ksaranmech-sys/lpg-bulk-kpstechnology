import React, { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import SearchableVehicleSelect from './SearchableVehicleSelect';

function VehicleSelectHarness() {
  const [selectedVehicleId, setSelectedVehicleId] = useState('');
  const vehicles = [
    { _id: 'vehicle-1', vehicleNumber: 'KA01AB1234', driverName: 'Ashok' },
    { _id: 'vehicle-2', vehicleNumber: 'KA02CD5678', driverName: 'Ravi' },
  ];

  return (
    <>
      <SearchableVehicleSelect
        id="vehicle-search"
        vehicles={vehicles}
        value={selectedVehicleId}
        onChange={setSelectedVehicleId}
        getOptionLabel={(vehicle) => `${vehicle.vehicleNumber} | ${vehicle.driverName}`}
        allOptionLabel="All vehicles"
      />
      <span>{selectedVehicleId}</span>
    </>
  );
}

test('filters vehicles by typed text and selects the matching vehicle', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => root.render(<VehicleSelectHarness />));

  const input = container.querySelector('#vehicle-search');
  expect(input.value).toBe('All vehicles');
  await act(async () => {
    input.focus();
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setValue.call(input, 'CD5678');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });

  expect(Array.from(container.querySelectorAll('[role="option"]')).map((option) => option.textContent))
    .toEqual(['KA02CD5678 | Ravi']);

  await act(async () => container.querySelector('[role="option"]').click());

  expect(container.querySelector('#vehicle-search').value).toBe('KA02CD5678 | Ravi');
  expect(container.querySelector('span').textContent).toBe('vehicle-2');

  await act(async () => root.unmount());
  globalThis.IS_REACT_ACT_ENVIRONMENT = false;
});
