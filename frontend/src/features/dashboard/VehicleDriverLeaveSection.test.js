import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import VehicleDriverLeaveSection from './VehicleDriverLeaveSection';

jest.mock('./DriverList', () => ({ footer }) => (
  <div>Vehicle &amp; Driver List{footer}</div>
));

jest.mock('./AdminLeaveSection', () => () => <div>Leave Entries</div>);

test('renders the driver list in one card and leave entries as a separate section', () => {
  const markup = renderToStaticMarkup(
    <VehicleDriverLeaveSection
      vehicles={[]}
      driverUsers={[]}
      leaves={[]}
    />
  );
  const container = document.createElement('div');
  container.innerHTML = markup;

  expect(container.querySelectorAll('.card')).toHaveLength(1);
  expect(container.textContent).toContain('Vehicle & Driver List');
  expect(container.textContent).toContain('Leave Entries');
});
