import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import * as api from '../api/api';
import Layout from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import CustomerInfoForm from '../features/customer/CustomerInfoForm';
import VehiclesTable from '../features/customer/VehiclesTable';
import CustomerTripHistory from '../features/customer/CustomerTripHistory';
import DriversTable from '../features/customer/DriversTable';
import MonthlyIncomeSection from '../features/dashboard/MonthlyIncomeSection';
import VehicleMaintenanceSection from '../features/dashboard/VehicleMaintenanceSection';
import { getVehicleReminderItems } from '../features/dashboard/getVehicleReminderItems';
import useLatestVehicleUsageByVehicle from '../features/dashboard/useLatestVehicleUsageByVehicle';
import DieselVerificationSection from '../features/dashboard/DieselVerificationSection';
import RateManagement from '../features/dashboard/RateManagement';

export default function CustomerDetail() {
  const { user } = useAuth();
  const { customerId } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const { latestTripKmByVehicle, latestOdometerByVehicle } = useLatestVehicleUsageByVehicle(data?.vehicles || []);

  useEffect(() => {
    if (!['super_admin', 'customer_admin'].includes(user?.role)) return;
    api
      .getCustomer(customerId)
      .then((res) => {
        setData(res.data);
      })
      .catch((err) => setError(err.response?.data?.error || 'Failed to load customer'));
  }, [customerId, user]);

  if (!['super_admin', 'customer_admin'].includes(user?.role)) {
    return <Layout><p>You do not have access to this page.</p></Layout>;
  }

  if (error) {
    return (
      <Layout>
        <Link to="/">&larr; Back to customers</Link>
        <p className="error-text">{error}</p>
      </Layout>
    );
  }

  const customer = data?.customer;
  const reminders = getVehicleReminderItems(data?.vehicles || [], {
    includeExpiryReminders: false,
    latestTripKmByVehicle,
    latestOdometerByVehicle,
  });

  return (
    <Layout reminders={reminders}>
      <Link to="/">&larr; Back to customers</Link>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 }}>
        <h2 className="section-title" style={{ margin: 0 }}>
          {customer ? customer.companyName : 'Loading...'}
        </h2>
        {customer && (
          <span className={`badge ${customer.isActive ? 'closed' : 'open'}`}>
            {customer.isActive ? 'Active' : 'Blocked'}
          </span>
        )}
      </div>

      {user?.role === 'super_admin' && (
        <CustomerInfoForm customerId={customerId} data={data} setData={setData} />
      )}

      <VehiclesTable customerId={customerId} data={data} setData={setData} user={user} managementEnabled={false} />

      <MonthlyIncomeSection customerId={customerId} />

      <CustomerTripHistory vehicles={data?.vehicles} />
      {user?.role === 'customer_admin' && (
        <DriversTable customerId={customerId} data={data} setData={setData} />
      )}
      <VehicleMaintenanceSection
        vehicles={data?.vehicles || []}
        loading={!data}
        onVehicleUpdated={(updatedVehicle) => setData((current) => ({
          ...current,
          vehicles: current.vehicles.map((vehicle) => (
            vehicle._id === updatedVehicle._id ? updatedVehicle : vehicle
          )),
        }))}
      />
      <DieselVerificationSection vehicles={data?.vehicles || []} loading={!data} />
      <div style={{ marginTop: 16 }}>
        <RateManagement user={user} customerId={customerId} />
      </div>
    </Layout>
  );
}
