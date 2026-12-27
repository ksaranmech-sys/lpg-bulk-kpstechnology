import { useEffect, useState } from 'react';
import * as api from '../../api/api';
import { VEHICLE_DATA_CHANGED_EVENT } from '../../utils/vehicleDataRefresh';

export function useDashboardData(user) {
  const [vehicles, setVehicles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedCustomerId, setSelectedCustomerId] = useState(user?.role === 'super_admin' ? 'all' : '');
  const [customers, setCustomers] = useState([]);
  const [selectedVehicleId, setSelectedVehicleId] = useState('');
  const [customerData, setCustomerData] = useState(null);
  const [leaves, setLeaves] = useState([]);
  const [leavesLoading, setLeavesLoading] = useState(false);
  const [leaveError, setLeaveError] = useState('');
  const [vehicleExpenses, setVehicleExpenses] = useState([]);
  const [maintenanceExpenses, setMaintenanceExpenses] = useState([]);
  const [vehicleExpensesLoading, setVehicleExpensesLoading] = useState(false);
  const [vehicleExpenseError, setVehicleExpenseError] = useState('');

  useEffect(() => {
    setLoading(true);
    api
      .listVehicles(
        user?.role === 'super_admin' && selectedCustomerId && selectedCustomerId !== 'all'
          ? selectedCustomerId
          : undefined
      )
      .then((res) => {
        const nextVehicles = res.data.vehicles || [];
        setVehicles(nextVehicles);
        setSelectedVehicleId((currentVehicleId) => {
          if (user?.role === 'vehicle_user') {
            return nextVehicles[0]?._id || '';
          }
          return currentVehicleId && !nextVehicles.some((vehicle) => vehicle._id === currentVehicleId)
            ? ''
            : currentVehicleId;
        });
      })
      .finally(() => setLoading(false));
  }, [selectedCustomerId, user]);

  // Refetch vehicles on refresh (focus) and after vehicle data changes so the
  // stored odometer and reminder fields are recalculated by the server.
  useEffect(() => {
    function reloadVehicles() {
      api
        .listVehicles(
          user?.role === 'super_admin' && selectedCustomerId && selectedCustomerId !== 'all'
            ? selectedCustomerId
            : undefined
        )
        .then((res) => setVehicles(res.data.vehicles || []))
        .catch(() => {});
    }
    window.addEventListener(VEHICLE_DATA_CHANGED_EVENT, reloadVehicles);
    window.addEventListener('focus', reloadVehicles);
    return () => {
      window.removeEventListener(VEHICLE_DATA_CHANGED_EVENT, reloadVehicles);
      window.removeEventListener('focus', reloadVehicles);
    };
  }, [selectedCustomerId, user]);

  useEffect(() => {
    if (user?.role !== 'customer_admin' || !user.customer) {
      setCustomerData(null);
      return;
    }

    api
      .getCustomer(user.customer)
      .then((res) => setCustomerData(res.data))
      .catch(() => setCustomerData(null));
  }, [user]);

  useEffect(() => {
    if (!['customer_admin', 'vehicle_user'].includes(user?.role)) {
      setLeaves([]);
      setLeaveError('');
      return;
    }
    setLeavesLoading(true);
    setLeaveError('');
    api
      .listLeaves(user.role === 'customer_admin' ? user.customer : undefined)
      .then((res) => setLeaves(res.data.leaves || []))
      .catch((err) => {
        setLeaves([]);
        setLeaveError(err.response?.data?.error || 'Failed to load leave entries');
      })
      .finally(() => setLeavesLoading(false));
  }, [user]);

  useEffect(() => {
    if (!['super_admin', 'customer_admin', 'maintenance_manager'].includes(user?.role)) {
      setVehicleExpenses([]);
      setMaintenanceExpenses([]);
      setVehicleExpensesLoading(false);
      return;
    }
    setVehicleExpensesLoading(true);
    setVehicleExpenseError('');
    const customerId = user.role === 'customer_admin'
      ? user.customer
      : selectedCustomerId && selectedCustomerId !== 'all'
        ? selectedCustomerId
        : undefined;
    const params = customerId ? { customerId } : undefined;
    // Running costs (Vehicle Expenses tab) and maintenance expenses (Vehicle Reminders & Maintenance) are separate lists.
    Promise.all([
      api.listVehicleExpenses(params),
      api.listVehicleExpenses({ ...params, kind: 'maintenance' }),
    ])
      .then(([running, maintenance]) => {
        setVehicleExpenses(running.data.expenses || []);
        setMaintenanceExpenses(maintenance.data.expenses || []);
      })
      .catch((err) => {
        setVehicleExpenses([]);
        setMaintenanceExpenses([]);
        setVehicleExpenseError(err.response?.data?.error || 'Failed to load vehicle expenses');
      })
      .finally(() => setVehicleExpensesLoading(false));
  }, [selectedCustomerId, user]);

  // Keep all accounts for month-specific salary history; other dashboard sections use active drivers.
  const allDriverUsers = customerData?.users?.filter((item) => item.role === 'vehicle_user') || [];
  const driverUsers = allDriverUsers.filter((item) => item.isActive !== false);

  return {
    vehicles,
    setVehicles,
    loading,
    selectedCustomerId,
    setSelectedCustomerId,
    customers,
    setCustomers,
    selectedVehicleId,
    setSelectedVehicleId,
    customerData,
    setCustomerData,
    leaves,
    setLeaves,
    leavesLoading,
    leaveError,
    setLeaveError,
    vehicleExpenses,
    setVehicleExpenses,
    maintenanceExpenses,
    setMaintenanceExpenses,
    vehicleExpensesLoading,
    vehicleExpenseError,
    setVehicleExpenseError,
    driverUsers,
    allDriverUsers,
  };
}
