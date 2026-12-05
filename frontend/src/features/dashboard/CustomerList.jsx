import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  companyNameInput, emailInput, mobileNumberInput, USERNAME_HTML_PATTERN, USERNAME_RULE_HINT, usernameInput,
} from '@kps/shared';
import * as api from '../../api/api';
import DashboardDisclosure from './DashboardDisclosure';

export default function CustomerList({ user, customers, setCustomers }) {
  const [customersLoading, setCustomersLoading] = useState(false);
  const [customersError, setCustomersError] = useState('');
  const [customerActionId, setCustomerActionId] = useState(null);
  const [selectedCustomers, setSelectedCustomers] = useState([]);
  const [customerEditMode, setCustomerEditMode] = useState(false);
  const [customerDrafts, setCustomerDrafts] = useState({});
  const [customerSaving, setCustomerSaving] = useState(false);

  useEffect(() => {
    if (user?.role !== 'super_admin') return;
    setCustomersLoading(true);
    api
      .listCustomers()
      .then((res) => {
        setCustomers(res.data.customers);
        setSelectedCustomers([]);
        setCustomerEditMode(false);
        setCustomerDrafts({});
      })
      .catch((err) => setCustomersError(err.response?.data?.error || 'Failed to load customers'))
      .finally(() => setCustomersLoading(false));
  }, [user]); // eslint-disable-line react-hooks/exhaustive-deps

  async function toggleCustomerStatus(customer) {
    setCustomersError('');
    setCustomerActionId(customer._id);
    try {
      const res = await api.setCustomerStatus(customer._id, !customer.isActive);
      setCustomers((current) => current.map((item) => (
        item._id === customer._id ? res.data.customer : item
      )));
    } catch (err) {
      setCustomersError(err.response?.data?.error || 'Failed to update customer status');
    } finally {
      setCustomerActionId(null);
    }
  }

  function editSelectedCustomers() {
    if (!selectedCustomers.length) return;
    setCustomerDrafts(Object.fromEntries(
      customers
        .filter((customer) => selectedCustomers.includes(customer._id))
        .map((customer) => {
          const gstRegistered = Boolean(customer.gstRegistered);
          const proprietor = !gstRegistered && Boolean(customer.proprietor);
          const partnership = !gstRegistered && !proprietor && Boolean(customer.partnership);
          return [customer._id, {
            companyName: customer.companyName || '',
            email: customer.email || '',
            mobileNumber: customer.mobileNumber || '',
            address: customer.address || '',
            adminUsername: customer.adminUsername || '',
            adminPassword: '',
            gstRegistered,
            proprietor,
            partnership,
          }];
        })
    ));
    setCustomerEditMode(true);
  }

  function updateCustomerDraft(customerId, field, value) {
    setCustomerDrafts((current) => ({
      ...current,
      [customerId]: { ...current[customerId], [field]: value },
    }));
  }

  function updateCustomerBusinessType(customerId, field, selected) {
    setCustomerDrafts((current) => {
      const draft = current[customerId] || {};
      return {
        ...current,
        [customerId]: {
          ...draft,
          gstRegistered: field === 'gstRegistered' ? selected : selected ? false : draft.gstRegistered,
          proprietor: field === 'proprietor' ? selected : selected ? false : draft.proprietor,
          partnership: field === 'partnership' ? selected : selected ? false : draft.partnership,
        },
      };
    });
  }

  async function saveCustomerChanges() {
    if (!selectedCustomers.length) return;
    setCustomersError('');
    setCustomerSaving(true);
    try {
      const updatedCustomers = await Promise.all(selectedCustomers.map(async (customerId) => {
        const res = await api.updateCustomer(customerId, customerDrafts[customerId]);
        return {
          ...res.data.customer,
          adminUsername: res.data.adminUser?.username || customerDrafts[customerId].adminUsername,
        };
      }));
      const updatedById = Object.fromEntries(updatedCustomers.map((customer) => [customer._id, customer]));
      setCustomers((current) => current.map((customer) => updatedById[customer._id] || customer));
      setSelectedCustomers([]);
      setCustomerDrafts({});
      setCustomerEditMode(false);
    } catch (err) {
      setCustomersError(err.response?.data?.error || 'Failed to save customer changes');
    } finally {
      setCustomerSaving(false);
    }
  }

  async function deleteSelectedCustomers() {
    if (!selectedCustomers.length) return;
    if (!window.confirm(`Delete ${selectedCustomers.length} selected customer(s)? This will also delete their users, vehicles, and trips.`)) return;
    setCustomersError('');
    setCustomerActionId('bulk');
    try {
      await Promise.all(selectedCustomers.map((customerId) => api.deleteCustomer(customerId)));
      setCustomers((current) => current.filter((customer) => !selectedCustomers.includes(customer._id)));
      setSelectedCustomers([]);
      setCustomerDrafts({});
      setCustomerEditMode(false);
    } catch (err) {
      setCustomersError(err.response?.data?.error || 'Failed to delete selected customers');
    } finally {
      setCustomerActionId(null);
    }
  }

  return (
    <DashboardDisclosure
      title={`Customers (${customers.length})`}
      headingLevel={2}
      className="superadmin-customer-section"
      defaultOpen
    >
      {customersLoading && <p>Loading customers...</p>}
      {customersError && <p className="error-text">{customersError}</p>}
      {!customersLoading && !customersError && customers.length === 0 && <p>No customers found yet.</p>}
      <div style={{ maxHeight: 300, overflowY: 'auto' }}>
        {customers.map((customer) => (
          <div key={customer._id} className="list-item">
          <input
            type="checkbox"
            checked={selectedCustomers.includes(customer._id)}
            onChange={() => setSelectedCustomers((current) => (
              current.includes(customer._id)
                ? current.filter((id) => id !== customer._id)
                : [...current, customer._id]
            ))}
            aria-label={`Select ${customer.companyName}`}
            style={{ width: 'auto' }}
          />
        <div style={{ flex: 1, minWidth: 0 }}>
          {customerEditMode && selectedCustomers.includes(customer._id) ? (
            <div className="grid-2" style={{ marginBottom: 8 }}>
              <input
                value={customerDrafts[customer._id]?.companyName || ''}
                onChange={(event) => updateCustomerDraft(customer._id, 'companyName', companyNameInput(event.target.value))}
                aria-label="Company name"
                title="Use letters and spaces only"
              />
              <input
                type="email"
                value={customerDrafts[customer._id]?.email || ''}
                onChange={(event) => updateCustomerDraft(customer._id, 'email', emailInput(event.target.value))}
                aria-label="Customer email"
                title="Enter a valid email address (must contain @, no spaces)"
              />
              <input
                inputMode="numeric"
                maxLength={10}
                value={customerDrafts[customer._id]?.mobileNumber || ''}
                onChange={(event) => updateCustomerDraft(customer._id, 'mobileNumber', mobileNumberInput(event.target.value))}
                aria-label="Customer mobile number"
              />
              <input
                value={customerDrafts[customer._id]?.address || ''}
                onChange={(event) => updateCustomerDraft(customer._id, 'address', event.target.value)}
                aria-label="Customer address"
                placeholder="Address"
              />
              <input
                autoComplete="off"
                pattern={USERNAME_HTML_PATTERN}
                title={`Use ${USERNAME_RULE_HINT}`}
                value={customerDrafts[customer._id]?.adminUsername || ''}
                onChange={(event) => updateCustomerDraft(customer._id, 'adminUsername', usernameInput(event.target.value))}
                aria-label="Customer admin username"
                placeholder="Admin username"
              />
              <input
                type="password"
                autoComplete="new-password"
                placeholder="New password (leave blank to keep current)"
                value={customerDrafts[customer._id]?.adminPassword || ''}
                onChange={(event) => updateCustomerDraft(customer._id, 'adminPassword', event.target.value)}
                aria-label="Customer admin password"
              />
              <div className="customer-business-types">
                <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input
                    type="checkbox"
                    checked={Boolean(customerDrafts[customer._id]?.gstRegistered)}
                    onChange={(event) => updateCustomerBusinessType(customer._id, 'gstRegistered', event.target.checked)}
                    aria-label="Company GST"
                    style={{ width: 18, height: 18, margin: 0, padding: 0 }}
                  />
                  Company(GST)
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input
                    type="checkbox"
                    checked={Boolean(customerDrafts[customer._id]?.proprietor)}
                    onChange={(event) => updateCustomerBusinessType(customer._id, 'proprietor', event.target.checked)}
                    aria-label="Proprietor"
                    style={{ width: 18, height: 18, margin: 0, padding: 0 }}
                  />
                  Proprietor
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input
                    type="checkbox"
                    checked={Boolean(customerDrafts[customer._id]?.partnership)}
                    onChange={(event) => updateCustomerBusinessType(customer._id, 'partnership', event.target.checked)}
                    aria-label="Partnership"
                    style={{ width: 18, height: 18, margin: 0, padding: 0 }}
                  />
                  Partnership
                </label>
              </div>
            </div>
          ) : (
            <>
              <Link to={`/customers/${customer._id}`} style={{ color: 'var(--green-900)', fontWeight: 700 }}>
                {customer.companyName}
              </Link>
              <div style={{ fontSize: 12, color: '#666' }}>{customer.email} | {customer.mobileNumber}</div>
            </>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button
            className={`btn ${customer.isActive ? 'danger' : ''}`}
            onClick={() => toggleCustomerStatus(customer)}
            disabled={customerActionId === customer._id}
          >
            {customerActionId === customer._id ? 'Updating...' : customer.isActive ? 'Block' : 'Unblock'}
          </button>
        </div>
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
        <button type="button" className="btn secondary" disabled={!selectedCustomers.length} onClick={editSelectedCustomers}>
          Edit selected
        </button>
        <button type="button" className="btn danger" disabled={!selectedCustomers.length || customerActionId === 'bulk'} onClick={deleteSelectedCustomers}>
          Delete selected
        </button>
        <button type="button" className="btn" disabled={!customerEditMode || customerSaving} onClick={saveCustomerChanges}>
          {customerSaving ? 'Saving...' : 'Save changes'}
        </button>
      </div>
    </DashboardDisclosure>
  );
}
