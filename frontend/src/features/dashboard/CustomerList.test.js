import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import * as api from '../../api/api';
import CustomerList from './CustomerList';

jest.mock('../../api/api', () => ({
  listCustomers: jest.fn(),
  updateCustomer: jest.fn(),
  setCustomerStatus: jest.fn(),
  deleteCustomer: jest.fn(),
}));

const customer = {
  _id: 'customer-1',
  companyName: 'Alpha Gas',
  email: 'owner@alphagas.in',
  mobileNumber: '9876543210',
  address: 'Old Address',
  adminUsername: 'alphaadmin',
  gstRegistered: true,
  proprietor: true,
  partnership: false,
  isActive: true,
};

function setInputValue(input, value) {
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  setValue.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

test('super admins can edit customer address, admin login, and GST status', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  api.listCustomers.mockResolvedValue({ data: { customers: [customer] } });
  api.updateCustomer.mockResolvedValue({
    data: {
      customer: { ...customer, address: 'New Address', gstRegistered: true },
      adminUser: { username: 'newadmin' },
    },
  });
  const setCustomers = jest.fn();
  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => root.render(
    <MemoryRouter>
      <CustomerList user={{ role: 'super_admin' }} customers={[customer]} setCustomers={setCustomers} />
    </MemoryRouter>,
  ));
  await act(async () => {});

  expect(container.querySelector('.superadmin-customer-section').open).toBe(true);

  await act(async () => container.querySelector('[aria-label="Select Alpha Gas"]').click());
  await act(async () => Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Edit selected').click());

  expect(container.querySelector('[aria-label="Customer address"]').value).toBe('Old Address');
  expect(container.querySelector('[aria-label="Customer admin username"]').value).toBe('alphaadmin');
  expect(container.querySelector('[aria-label="Customer admin password"]').type).toBe('password');
  const gstCheckbox = container.querySelector('[aria-label="Company GST"]');
  const proprietorCheckbox = container.querySelector('[aria-label="Proprietor"]');
  const partnershipCheckbox = container.querySelector('[aria-label="Partnership"]');
  expect(gstCheckbox.checked).toBe(true);
  expect(proprietorCheckbox.checked).toBe(false);

  await act(async () => proprietorCheckbox.click());
  expect(gstCheckbox.checked).toBe(false);
  expect(proprietorCheckbox.checked).toBe(true);
  await act(async () => partnershipCheckbox.click());
  expect(proprietorCheckbox.checked).toBe(false);
  expect(partnershipCheckbox.checked).toBe(true);
  await act(async () => gstCheckbox.click());
  expect(gstCheckbox.checked).toBe(true);
  expect(partnershipCheckbox.checked).toBe(false);

  await act(async () => {
    setInputValue(container.querySelector('[aria-label="Customer address"]'), 'New Address');
    setInputValue(container.querySelector('[aria-label="Customer admin username"]'), 'newadmin');
    setInputValue(container.querySelector('[aria-label="Customer admin password"]'), 'newpass123');
  });
  await act(async () => Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Save changes').click());
  await act(async () => {});

  expect(api.updateCustomer).toHaveBeenCalledWith('customer-1', expect.objectContaining({
    address: 'New Address',
    adminUsername: 'newadmin',
    adminPassword: 'newpass123',
    gstRegistered: true,
  }));

  await act(async () => root.unmount());
  globalThis.IS_REACT_ACT_ENVIRONMENT = false;
});
