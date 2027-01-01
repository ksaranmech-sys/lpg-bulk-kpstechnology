import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import SalarySection from './SalarySection';
import { defaultReportMonth } from '@kps/shared';
import * as api from '../../api/api';

jest.mock('../../api/api', () => ({
  getDriverMonthlySalary: jest.fn(),
  getDriverMonthlySummaryUrl: jest.fn(),
  downloadMonthlySummariesPdf: jest.fn(),
}));

test('salary PDF icon sits beside the driver mobile number and opens the regular salary PDF', async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  api.getDriverMonthlySalary.mockResolvedValue({ data: { isProvisional: false } });
  api.getDriverMonthlySummaryUrl.mockResolvedValue('https://example.test/salary.pdf');
  const popup = { location: { href: '' }, close: jest.fn() };
  const openSpy = jest.spyOn(window, 'open').mockReturnValue(popup);
  const salaryMonth = defaultReportMonth();

  const container = document.createElement('div');
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <MemoryRouter>
        <SalarySection
          user={{ role: 'customer_admin', customer: 'customer-1' }}
          customerData={{ customer: { companyName: 'KPS Transports' }, vehicles: [] }}
          allDriverUsers={[{ id: 'active-driver', name: 'Active driver', mobileNumber: '9751058486', joiningDate: `${salaryMonth}-01` }]}
          leaves={[]}
          leavesLoading={false}
        />
      </MemoryRouter>
    );
  });
  await act(async () => {});

  const mobileLine = Array.from(container.querySelectorAll('span')).find((el) => el.textContent.includes('9751058486'));
  const pdfButton = mobileLine.parentElement.querySelector('button');
  expect(pdfButton.getAttribute('aria-label')).toContain('Active driver');
  await act(async () => { pdfButton.click(); });

  expect(api.getDriverMonthlySummaryUrl).toHaveBeenCalledWith('customer-1', 'active-driver', salaryMonth, 'regular', true);
  expect(popup.location.href).toBe('https://example.test/salary.pdf');

  openSpy.mockRestore();
  await act(async () => root.unmount());
  global.IS_REACT_ACT_ENVIRONMENT = false;
});

test('download all PDFs saves every listed driver salary sheet as one combined file', async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  api.getDriverMonthlySalary.mockResolvedValue({ data: { isProvisional: false } });
  api.downloadMonthlySummariesPdf.mockResolvedValue({ data: new Blob(['pdf'], { type: 'application/pdf' }) });
  global.URL.createObjectURL = jest.fn(() => 'blob:salary');
  global.URL.revokeObjectURL = jest.fn();
  const clickSpy = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

  const container = document.createElement('div');
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <MemoryRouter>
        <SalarySection
          user={{ role: 'customer_admin', customer: 'customer-1' }}
          customerData={{ customer: { companyName: 'KPS Transports' }, vehicles: [] }}
          allDriverUsers={[
            { id: 'driver-a', name: 'Driver A', joiningDate: `${defaultReportMonth()}-01` },
            { id: 'driver-b', name: 'Driver B', joiningDate: `${defaultReportMonth()}-01` },
          ]}
          leaves={[]}
          leavesLoading={false}
        />
      </MemoryRouter>
    );
  });

  const downloadAll = container.querySelector('.salary-pdf-download-all');
  await act(async () => {
    downloadAll.click();
  });

  expect(api.downloadMonthlySummariesPdf).toHaveBeenCalledTimes(1);
  expect(api.downloadMonthlySummariesPdf).toHaveBeenCalledWith('customer-1', {
    userIds: ['driver-a', 'driver-b'],
    month: defaultReportMonth(),
    firstPageOnly: true,
  });
  expect(clickSpy).toHaveBeenCalledTimes(1);

  clickSpy.mockRestore();
  await act(async () => root.unmount());
  global.IS_REACT_ACT_ENVIRONMENT = false;
});

test('shows only drivers whose active dates overlap the selected salary month', async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  api.getDriverMonthlySalary.mockResolvedValue({ data: { isProvisional: true } });

  const salaryMonth = defaultReportMonth();
  const monthStart = new Date(`${salaryMonth}-01T00:00:00`);
  const previousMonthEnd = new Date(monthStart.getFullYear(), monthStart.getMonth(), 0);
  const nextMonthStart = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 1);
  const formatDate = (date) => (
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
  );
  const oneDay = `${salaryMonth}-15T00:00:00`;
  const driverUsers = [
    { id: 'active-driver', name: 'Active driver', joiningDate: `${salaryMonth}-01` },
    {
      id: 'one-day-driver',
      name: 'One day driver',
      isActive: false,
      joiningDate: oneDay,
      resigningDate: oneDay,
    },
    {
      id: 'ended-driver',
      name: 'Ended driver',
      joiningDate: '2020-01-01',
      resigningDate: formatDate(previousMonthEnd),
    },
    { id: 'future-driver', name: 'Future driver', joiningDate: `${formatDate(nextMonthStart)}T00:00:00` },
    { id: 'undated-inactive-driver', name: 'Undated inactive driver', isActive: false, joiningDate: '2020-01-01' },
  ];

  const container = document.createElement('div');
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <MemoryRouter>
        <SalarySection
          user={{ role: 'customer_admin', customer: 'customer-1' }}
          customerData={{ customer: { companyName: 'KPS Transports' }, vehicles: [] }}
          allDriverUsers={driverUsers}
          leaves={[]}
          leavesLoading={false}
        />
      </MemoryRouter>
    );
  });
  await act(async () => {});

  const salarySection = container.querySelector('.customer-admin-salary-section');
  expect(salarySection.tagName).toBe('DETAILS');
  expect(salarySection.open).toBe(false);
  expect(salarySection.querySelector(':scope > summary').textContent).toContain('Salary Details');
  expect(salarySection.querySelector(':scope > summary').textContent).toContain('Rough estimate');
  expect(container.textContent).toContain('Rough estimate only; trip details and adjustments may change.');
  expect(container.textContent).toContain('Active driver');
  expect(container.textContent).toContain('One day driver');
  expect(container.textContent).not.toContain('Ended driver');
  expect(container.textContent).not.toContain('Future driver');
  expect(container.textContent).not.toContain('Undated inactive driver');
  expect(api.getDriverMonthlySalary.mock.calls.map(([, driverId]) => driverId)).toEqual([
    'active-driver',
    'one-day-driver',
  ]);
  expect(api.getDriverMonthlySalary.mock.calls.every((call) => call[3] === true)).toBe(true);

  await act(async () => root.unmount());
  global.IS_REACT_ACT_ENVIRONMENT = false;
});
