import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import VehicleExpensesCombinedSection from './VehicleExpensesCombinedSection';
import * as SectionReport from './SectionReport';

jest.mock('./VehicleExpenseManagementSection', () => function ManageStub({ filters, onFiltersChange, onDownloadPdf }) {
  return (
    <div>
      <button type="button" id="set-filters" onClick={() => onFiltersChange({ vehicle: 'vehicle-2', year: 2026, month: '12' })}>set</button>
      <button type="button" id="pdf" onClick={onDownloadPdf}>pdf {filters.month}</button>
    </div>
  );
});

test('Download PDF prints the selected vehicle, year and month from the Manage filters', async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const vehicles = [
    { _id: 'vehicle-1', vehicleNumber: 'KA01AB1234' },
    { _id: 'vehicle-2', vehicleNumber: 'KA02CD5678' },
  ];
  const expenses = [
    { vehicle: 'vehicle-1', date: '2026-01-05', amount: 1000, category: 'Fuel' },
    { vehicle: 'vehicle-2', date: '2026-12-10', amount: 500, category: 'Tyre' },
    { vehicle: 'vehicle-2', date: '2026-11-10', amount: 700, category: 'Service' },
  ];
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(<VehicleExpensesCombinedSection vehicles={vehicles} expenses={expenses} loading={false} canManage />);
  });

  let printed = null;
  const printSpy = jest.spyOn(SectionReport, 'printSectionReport').mockImplementation((reportId) => {
    const report = document.getElementById(reportId);
    printed = Array.from(report.querySelectorAll('.vehicle-expenses-print-vehicle')).map((s) => s.textContent).join(' | ')
      + ' || ' + report.querySelector('.vehicle-expenses-report-title:not(h2)').textContent;
  });

  await act(async () => container.querySelector('#set-filters').click());
  await act(async () => container.querySelector('#pdf').click());

  printSpy.mockRestore();
  expect(printed).toContain('KA02CD5678');
  expect(printed).not.toContain('KA01AB1234');
  expect(printed).toContain('Total December 2026: Rs 500');
  await act(async () => root.unmount());
  container.remove();
  global.IS_REACT_ACT_ENVIRONMENT = false;
});
