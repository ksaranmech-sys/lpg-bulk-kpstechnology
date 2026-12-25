import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import Dashboard from './Dashboard';
import * as api from '../api/api';

jest.mock('../api/api', () => ({
  listVehicles: jest.fn(),
  listTripsForVehicle: jest.fn(),
  listLeaves: jest.fn(),
  getCustomer: jest.fn(),
  listCustomers: jest.fn(),
  listVehicleExpenses: jest.fn(),
  reportDownloadUrl: jest.fn(),
}));

const mockAuthenticatedDriver = {
  id: 'driver-1',
  role: 'vehicle_user',
  customer: 'customer-1',
  vehicle: 'vehicle-1',
};

jest.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: mockAuthenticatedDriver }),
}));

jest.mock('../components/Layout', () => {
  const React = require('react');
  const ReminderCenter = require('../components/ReminderCenter').default;
  return ({ children, reminders }) => (
    <>
      <ReminderCenter reminders={reminders} />
      {children}
    </>
  );
});
jest.mock('../features/dashboard/MonthlyIncomeSection', () => () => <div>Monthly income</div>);
jest.mock('../features/dashboard/SalarySection', () => () => <div>Salary Details</div>);
jest.mock('../features/dashboard/MonthlyTripKmSection', () => () => <div>Monthly Trip KM</div>);
jest.mock('../features/dashboard/MobileAppCard', () => () => null);
jest.mock('../features/dashboard/ShortageRateForm', () => () => null);
jest.mock('../features/dashboard/DieselPriceTable', () => () => null);
jest.mock('../features/dashboard/RateTables', () => () => null);
jest.mock('../features/dashboard/DriverList', () => () => <div>Vehicle and driver list</div>);
jest.mock('../features/dashboard/AdminLeaveSection', () => () => <div>Leave entries</div>);
jest.mock('../features/dashboard/VehicleDriverLeaveSection', () => () => (
  <div data-dashboard-section="vehicle-driver-leave">Vehicle and driver list Leave entries</div>
));
jest.mock('../features/dashboard/VehicleReminderEditor', () => () => <div>Reminder / Expiry Dates</div>);
jest.mock('../features/dashboard/VehicleMaintenanceSection', () => () => <div>Vehicle Maintenance</div>);
jest.mock('../features/dashboard/VehicleReminderMaintenanceSection', () => () => (
  <div data-dashboard-section="vehicle-reminders-maintenance">Vehicle Reminders &amp; Maintenance</div>
));
jest.mock('../features/dashboard/DieselVerificationSection', () => () => <div>Diesel Verification</div>);
jest.mock('../features/dashboard/AdvanceVerificationSection', () => () => <div>Advance Verification</div>);
jest.mock('../features/dashboard/SampleRateTripManagement', () => () => (
  <div data-dashboard-section="sample-rate-trip">Sample / Rate & Trip Management</div>
));
jest.mock('../features/dashboard/VerificationCombinedSection', () => () => (
  <div data-dashboard-section="verification">Diesel, DEF &amp; Advance Verification</div>
));
jest.mock('../features/dashboard/VehicleExpensesSection', () => () => <div data-dashboard-section="vehicle-expenses">Vehicle Expenses</div>);
jest.mock('../features/dashboard/VehicleExpenseManagementSection', () => () => <div data-dashboard-section="manage-vehicle-expenses">Manage Vehicle Expenses</div>);
jest.mock('../features/dashboard/VehicleExpensesCombinedSection', () => () => (
  <div data-dashboard-section="vehicle-expenses">Vehicle Expenses</div>
));
jest.mock('../features/customer/VehiclesTable', () => ({ customerId }) => (
  <div data-testid="dashboard-vehicle-crud" data-customer-id={customerId}>
    Add Vehicle Edit selected Delete selected
  </div>
));

test('loads the assigned vehicle open trips from the API on a fresh dashboard mount', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  mockAuthenticatedDriver.role = 'vehicle_user';
  api.listVehicles.mockResolvedValue({
    data: { vehicles: [{ _id: 'vehicle-1', vehicleNumber: 'KA01AB1234' }] },
  });
  api.listTripsForVehicle.mockResolvedValue({
    data: {
      trips: [{
        _id: 'trip-1',
        status: 'open',
        loadingLocation: 'MRPL',
        createdAt: '2026-09-14T00:00:00.000Z',
      }],
    },
  });
  api.listLeaves.mockResolvedValue({ data: { leaves: [] } });

  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => {
    root.render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>
    );
  });
  await act(async () => {});

  expect(api.listTripsForVehicle).toHaveBeenCalledWith('vehicle-1');
  expect(container.textContent).toContain('Open Trips (1)');
  expect(container.textContent).toContain('MRPL');
  expect(container.textContent).not.toContain('Reminder / Expiry Dates');

  await act(async () => root.unmount());
  globalThis.IS_REACT_ACT_ENVIRONMENT = false;
});

test('orders customer admin dashboard sections as requested', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  mockAuthenticatedDriver.role = 'customer_admin';
  mockAuthenticatedDriver.customer = 'customer-1';
  api.listVehicles.mockResolvedValue({
    data: { vehicles: [{ _id: 'vehicle-1', vehicleNumber: 'KA01AB1234' }] },
  });
  api.getCustomer.mockResolvedValue({
    data: { customer: { _id: 'customer-1' }, users: [], vehicles: [] },
  });
  api.listLeaves.mockResolvedValue({ data: { leaves: [] } });
  api.listVehicleExpenses.mockResolvedValue({ data: { expenses: [] } });

  const container = document.createElement('div');
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>
    );
  });
  await act(async () => {});

  const renderedSections = Array.from(container.querySelectorAll('[data-dashboard-section]'))
    .map((section) => section.dataset.dashboardSection);
  expect(renderedSections.indexOf('vehicle-driver-leave')).toBeLessThan(renderedSections.indexOf('vehicle-expenses'));

  const sections = Array.from(container.querySelectorAll('[data-dashboard-section]'))
    .sort((a, b) => Number(a.parentElement.style.order) - Number(b.parentElement.style.order))
    .map((section) => section.dataset.dashboardSection);
  expect(sections).toEqual([
    'monthly-income',
    'salary-details',
    'monthly-trip-km',
    'trip-history',
    'vehicle-driver-leave',
    'vehicle-documents',
    'vehicle-expenses',
    'vehicle-reminders-maintenance',
    'sample-rate-trip',
    'verification',
  ]);
  expect(sections.indexOf('trip-history')).toBeLessThan(sections.indexOf('vehicle-driver-leave'));
  expect(container.querySelector('[aria-label="Vehicle management"]')).toBeNull();

  await act(async () => root.unmount());
  mockAuthenticatedDriver.role = 'vehicle_user';
  globalThis.IS_REACT_ACT_ENVIRONMENT = false;
});

test('customer admin tabs show one section at a time without a pull-down', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  mockAuthenticatedDriver.role = 'customer_admin';
  mockAuthenticatedDriver.customer = 'customer-1';
  api.listVehicles.mockResolvedValue({
    data: { vehicles: [{ _id: 'vehicle-1', vehicleNumber: 'KA01AB1234' }] },
  });
  api.getCustomer.mockResolvedValue({
    data: { customer: { _id: 'customer-1' }, users: [], vehicles: [] },
  });
  api.listLeaves.mockResolvedValue({ data: { leaves: [] } });
  api.listVehicleExpenses.mockResolvedValue({ data: { expenses: [] } });

  const container = document.createElement('div');
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>
    );
  });
  await act(async () => {});

  const tabs = Array.from(container.querySelectorAll('[role="tab"]'));
  expect(tabs).toHaveLength(10);
  expect(tabs[0].getAttribute('aria-selected')).toBe('true');
  const tripHistoryPanel = container.querySelector('[data-dashboard-section="trip-history"]').closest('[role="tabpanel"]');
  expect(tripHistoryPanel.hidden).toBe(true);

  await act(async () => {
    tabs[3].click();
  });

  expect(tabs[3].getAttribute('aria-selected')).toBe('true');
  expect(tripHistoryPanel.hidden).toBe(false);
  expect(container.querySelector('[data-dashboard-section="monthly-income"]').closest('[role="tabpanel"]').hidden).toBe(true);
  const activePanelDisclosure = container.querySelector('[role="tabpanel"]:not([hidden]) details.dashboard-disclosure');
  expect(activePanelDisclosure.open).toBe(true);
  expect(activePanelDisclosure.querySelector('summary').textContent).toContain('Trip History');

  await act(async () => root.unmount());
  mockAuthenticatedDriver.role = 'vehicle_user';
  globalThis.IS_REACT_ACT_ENVIRONMENT = false;
});

test('shows vehicle management in the selected superadmin customer vehicle list', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  mockAuthenticatedDriver.role = 'super_admin';
  api.listVehicles.mockResolvedValue({ data: { vehicles: [] } });
  api.listCustomers.mockResolvedValue({
    data: { customers: [{ _id: 'customer-1', companyName: 'Customer One' }] },
  });
  api.listVehicleExpenses.mockResolvedValue({ data: { expenses: [] } });

  const container = document.createElement('div');
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>
    );
  });
  await act(async () => {});

  const customerFilter = container.querySelector('#customer-filter');
  expect(customerFilter.value).toBe('all');
  const allVehiclesManagement = container.querySelector('[data-testid="dashboard-vehicle-crud"]');
  expect(allVehiclesManagement).not.toBeNull();
  const customersSection = container.querySelector('.superadmin-customer-section');
  const vehicleManagementSection = container.querySelector('[aria-label="Vehicle management"]');
  const vehicleFilterSection = container.querySelector('.superadmin-filter-section');
  expect(customersSection.compareDocumentPosition(vehicleManagementSection) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(vehicleManagementSection.compareDocumentPosition(vehicleFilterSection) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(vehicleManagementSection.style.order).toBe('-2');
  expect(allVehiclesManagement.textContent).toContain('Add Vehicle');
  expect(allVehiclesManagement.textContent).toContain('Edit selected');
  expect(allVehiclesManagement.textContent).toContain('Delete selected');
  await act(async () => {
    customerFilter.value = 'customer-1';
    customerFilter.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await act(async () => {});

  const management = container.querySelector('[data-testid="dashboard-vehicle-crud"]');
  expect(management).not.toBeNull();
  expect(management.dataset.customerId).toBe('customer-1');
  expect(management.textContent).toContain('Add Vehicle');
  expect(management.textContent).toContain('Edit selected');
  expect(management.textContent).toContain('Delete selected');
  expect(container.querySelector('.superadmin-vehicle-list')).toBeNull();

  await act(async () => root.unmount());
  mockAuthenticatedDriver.role = 'vehicle_user';
  globalThis.IS_REACT_ACT_ENVIRONMENT = false;
});

test('reloads vehicles on window focus so reminders use the latest odometer', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  mockAuthenticatedDriver.role = 'customer_admin';
  mockAuthenticatedDriver.customer = 'customer-1';
  api.listVehicles.mockResolvedValue({ data: { vehicles: [] } });
  api.getCustomer.mockResolvedValue({ data: { customer: { _id: 'customer-1' }, users: [], vehicles: [] } });
  api.listLeaves.mockResolvedValue({ data: { leaves: [] } });
  api.listVehicleExpenses.mockResolvedValue({ data: { expenses: [] } });

  const container = document.createElement('div');
  const root = createRoot(container);
  await act(async () => {
    root.render(<MemoryRouter><Dashboard /></MemoryRouter>);
  });
  await act(async () => {});
  const initialCalls = api.listVehicles.mock.calls.length;

  await act(async () => window.dispatchEvent(new Event('focus')));
  expect(api.listVehicles.mock.calls.length).toBe(initialCalls + 1);

  await act(async () => root.unmount());
  mockAuthenticatedDriver.role = 'vehicle_user';
  globalThis.IS_REACT_ACT_ENVIRONMENT = false;
});

test('opens the near-due maintenance reminder from dashboard data and the header button', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  mockAuthenticatedDriver.role = 'customer_admin';
  mockAuthenticatedDriver.customer = 'customer-1';
  api.listVehicles.mockResolvedValue({
    data: {
      vehicles: [{
        _id: 'vehicle-1',
        vehicleNumber: 'KA01AH6269',
        lastKnownOdometer: 1800,
        maintenanceComponents: [{
          name: 'Engine Oil',
          startingOdometerKm: 799,
          expectedKm: 2000,
          reminderKm: 1000,
        }],
      }],
    },
  });
  api.getCustomer.mockResolvedValue({
    data: { customer: { _id: 'customer-1' }, users: [], vehicles: [] },
  });
  api.listLeaves.mockResolvedValue({ data: { leaves: [] } });
  api.listVehicleExpenses.mockResolvedValue({ data: { expenses: [] } });

  const container = document.createElement('div');
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>
    );
  });
  await act(async () => {});

  expect(container.querySelector('[role="dialog"]').textContent).toContain(
    'KA01AH6269 - Engine Oil - Due in 999 km'
  );

  await act(async () => container.querySelector('[role="dialog"] button').click());
  expect(container.querySelector('[role="dialog"]')).toBeNull();
  await act(async () => container.querySelector('.reminder-button').click());
  expect(container.querySelector('[role="dialog"]')).not.toBeNull();

  await act(async () => root.unmount());
  mockAuthenticatedDriver.role = 'vehicle_user';
  globalThis.IS_REACT_ACT_ENVIRONMENT = false;
});
