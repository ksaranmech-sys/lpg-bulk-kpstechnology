import React from 'react';
import Layout from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import { useDashboardData } from '../features/dashboard/useDashboardData';
import { getVehicleReminderItems } from '../features/dashboard/getVehicleReminderItems';
import useLatestVehicleUsageByVehicle from '../features/dashboard/useLatestVehicleUsageByVehicle';
import VehiclesTable from '../features/customer/VehiclesTable';
import ShortageRateForm from '../features/dashboard/ShortageRateForm';
import DieselPriceTable from '../features/dashboard/DieselPriceTable';
import RateTables from '../features/dashboard/RateTables';
import CustomerList from '../features/dashboard/CustomerList';
import OpenTripsCard from '../features/dashboard/OpenTripsCard';
import VehicleFilter from '../features/dashboard/VehicleFilter';
import UserAccountCard from '../features/dashboard/UserAccountCard';
import VehicleReminderMaintenanceSection from '../features/dashboard/VehicleReminderMaintenanceSection';
import DriverLeaveSection from '../features/dashboard/DriverLeaveSection';
import ClosedTripHistory from '../features/dashboard/ClosedTripHistory';
import SalarySection from '../features/dashboard/SalarySection';
import MonthlyTripKmSection from '../features/dashboard/MonthlyTripKmSection';
import VehicleDriverLeaveSection from '../features/dashboard/VehicleDriverLeaveSection';
import MobileAppCard from '../features/dashboard/MobileAppCard';
import VehicleDocumentsSection from '../features/dashboard/VehicleDocumentsSection';
import VehicleExpensesCombinedSection from '../features/dashboard/VehicleExpensesCombinedSection';
import MonthlyIncomeSection from '../features/dashboard/MonthlyIncomeSection';
import VerificationCombinedSection from '../features/dashboard/VerificationCombinedSection';
import SampleRateTripManagement from '../features/dashboard/SampleRateTripManagement';
import DashboardDisclosure from '../features/dashboard/DashboardDisclosure';
import CustomerAdminTabs from '../features/dashboard/CustomerAdminTabs';

export default function Dashboard() {
  const { user } = useAuth();
  const [rateRefreshKey, setRateRefreshKey] = React.useState(0);
  const {
    vehicles, setVehicles, loading,
    selectedCustomerId, setSelectedCustomerId,
    customers, setCustomers,
    selectedVehicleId, setSelectedVehicleId,
    customerData, setCustomerData,
    leaves, setLeaves, leavesLoading, leaveError, setLeaveError,
    vehicleExpenses, vehicleExpensesLoading, vehicleExpenseError,
    maintenanceExpenses,
    driverUsers, allDriverUsers,
  } = useDashboardData(user);
  const vehicleManagementCustomerId = user?.role === 'customer_admin'
    ? user.customer
    : selectedCustomerId && selectedCustomerId !== 'all'
      ? selectedCustomerId
      : '';
  const canManageDashboardVehicles = user?.role === 'customer_admin'
    || (user?.role === 'super_admin' && Boolean(vehicleManagementCustomerId));
  const dashboardVehicleData = { vehicles };
  const { latestTripKmByVehicle, latestOdometerByVehicle } = useLatestVehicleUsageByVehicle(vehicles);
  const reminders = getVehicleReminderItems(vehicles, {
    includeExpiryReminders: ['vehicle_user', 'customer_admin', 'maintenance_manager'].includes(user?.role),
    includeMaintenanceReminders: ['super_admin', 'customer_admin', 'vehicle_user', 'maintenance_manager'].includes(user?.role),
    latestTripKmByVehicle,
    latestOdometerByVehicle,
  });

  function updateDashboardVehicleData(update) {
    const nextData = typeof update === 'function' ? update(dashboardVehicleData) : update;
    setVehicles(nextData.vehicles);
  }

  const customerAdminTabs = user?.role === 'customer_admin' ? [
    {
      id: 'monthly-income',
      label: 'Monthly Income',
      icon: '/dashboard-icons/trip_income.png',
      children: (
        <div className="monthly-income-print-wrapper customer-admin-section" style={{ order: 0 }}>
          <div data-dashboard-section="monthly-income">
            <MonthlyIncomeSection customerId={user.customer} className="customer-admin-income-section" />
          </div>
        </div>
      ),
    },
    {
      id: 'salary-details',
      label: 'Salary Details',
      icon: '/dashboard-icons/driver_salary.png',
      children: (
        <div className="customer-admin-section" style={{ order: 1 }}>
          <div data-dashboard-section="salary-details">
            <SalarySection
              user={user}
              customerData={customerData}
              allDriverUsers={allDriverUsers}
              leaves={leaves}
              leavesLoading={leavesLoading}
            />
          </div>
        </div>
      ),
    },
    {
      id: 'monthly-trip-km',
      label: 'Monthly trip KM and Cumulative KM',
      icon: '/dashboard-icons/trip_income.png',
      children: (
        <div className="customer-admin-section" style={{ order: 2 }}>
          <div data-dashboard-section="monthly-trip-km">
            <MonthlyTripKmSection vehicles={vehicles} loading={loading} />
          </div>
        </div>
      ),
    },
    {
      id: 'trip-history',
      label: 'Trip History',
      icon: '/dashboard-icons/rip_history.png',
      children: (
        <div className="customer-admin-section" style={{ order: 3 }}>
          <div data-dashboard-section="trip-history">
            <OpenTripsCard
              loading={loading}
              vehicles={vehicles}
              selectedVehicleId={selectedVehicleId}
              setSelectedVehicleId={setSelectedVehicleId}
            />
          </div>
        </div>
      ),
    },
    {
      id: 'vehicle-driver-leave',
      label: 'Vehicle, Driver List & Maintenance Manager',
      icon: '/dashboard-icons/vehicle_driver_list.png',
      children: (
        <div className="customer-admin-section" style={{ order: 4 }}>
          <VehicleDriverLeaveSection
            user={user}
            vehicles={vehicles}
            setVehicles={setVehicles}
            customerData={customerData}
            setCustomerData={setCustomerData}
            driverUsers={allDriverUsers}
            leaves={leaves}
            setLeaves={setLeaves}
            leavesLoading={leavesLoading}
            leaveError={leaveError}
            setLeaveError={setLeaveError}
          />
        </div>
      ),
    },
    {
      id: 'vehicle-documents',
      label: 'Vehicle Documents',
      icon: '/dashboard-icons/vehicle_documents.png',
      children: (
        <div className="customer-admin-section" style={{ order: 5 }}>
          <VehicleDocumentsSection
            vehicles={vehicles}
            onRemindersSynced={(vehicleId, documentReminders) => setVehicles((current) => current.map((vehicle) => (
              String(vehicle._id) === String(vehicleId) ? { ...vehicle, documentReminders } : vehicle
            )))}
          />
        </div>
      ),
    },
    {
      id: 'vehicle-expenses',
      label: 'Vehicle Expenses',
      icon: '/dashboard-icons/vehicle_expenses.png',
      children: (
        <div className="customer-admin-section" style={{ order: 6 }}>
          <VehicleExpensesCombinedSection
            vehicles={vehicles}
            driverUsers={driverUsers}
            expenses={vehicleExpenses}
            loading={vehicleExpensesLoading}
            error={vehicleExpenseError}
            customerId={vehicleManagementCustomerId}
            canManage={canManageDashboardVehicles}
          />
        </div>
      ),
    },
    {
      id: 'vehicle-reminders-maintenance',
      label: 'Vehicle Reminders & Maintenance',
      icon: '/dashboard-icons/vehicle_reminders_maintenance.png',
      children: (
        <div className="customer-admin-section" style={{ order: 7 }}>
          <VehicleReminderMaintenanceSection
            vehicles={vehicles}
            loading={loading}
            setVehicles={setVehicles}
            latestTripKmByVehicle={latestTripKmByVehicle}
            expenses={vehicleExpenses}
            expensesLoading={vehicleExpensesLoading}
            expenseError={vehicleExpenseError}
            maintenanceExpenses={maintenanceExpenses}
            maintenanceExpensesLoading={vehicleExpensesLoading}
            maintenanceExpenseError={vehicleExpenseError}
            canManageMaintenance={canManageDashboardVehicles}
            customerId={vehicleManagementCustomerId}
            driverUsers={driverUsers}
            onVehicleUpdated={(updatedVehicle) => setVehicles((current) => current.map((vehicle) => (
              vehicle._id === updatedVehicle._id ? updatedVehicle : vehicle
            )))}
          />
        </div>
      ),
    },
    {
      id: 'sample-rate-trip',
      label: 'Sample / Rate & Trip Management',
      icon: '/dashboard-icons/sample_rate_trip_management.png',
      children: (
        <div className="customer-admin-section" style={{ order: 8 }}>
          <SampleRateTripManagement customers={customers} user={user} onRateApplied={() => setRateRefreshKey((key) => key + 1)} />
        </div>
      ),
    },
    {
      id: 'verification',
      label: 'Diesel / DEF / Advance & Toll Verification',
      icon: '/dashboard-icons/diesel_advance_toll_verification.png',
      children: (
        <div className="customer-admin-section" style={{ order: 9 }}>
          <VerificationCombinedSection vehicles={vehicles} loading={loading} />
        </div>
      ),
    },
  ] : [];

  return (
    <Layout reminders={reminders}>
      {user?.role === 'super_admin' && (
        <>
          <MobileAppCard />
          <ShortageRateForm user={user} />
          <CustomerList user={user} customers={customers} setCustomers={setCustomers} />
          <DashboardDisclosure title="Vehicle Management" className="card" ariaLabel="Vehicle management" style={{ order: -2 }}>
            <VehiclesTable
              key={selectedCustomerId || 'all'}
              customerId={vehicleManagementCustomerId}
              customers={customers}
              data={dashboardVehicleData}
              setData={updateDashboardVehicleData}
              user={user}
              vehicleExpenses={vehicleExpenses}
              loading={loading}
            />
          </DashboardDisclosure>
        </>
      )}
      {user?.role === 'customer_admin' && (
        <div style={{ order: 2 }}>
          <CustomerAdminTabs tabs={customerAdminTabs} />
        </div>
      )}
      {user?.role === 'super_admin' && (
        <VehicleFilter
          selectedCustomerId={selectedCustomerId}
          setSelectedCustomerId={setSelectedCustomerId}
          customers={customers}
          loading={loading}
          vehicles={vehicles}
        />
      )}
      {user?.role !== 'super_admin' && (loading || vehicles.length === 0) && (
        <div style={{ order: user?.role === 'customer_admin' ? 2 : 0 }}>
          {loading && <p>Loading...</p>}
          {!loading && vehicles.length === 0 && <p>No vehicles found for your account yet.</p>}
        </div>
      )}
      {user?.role === 'vehicle_user' && vehicles[0] && (
        <UserAccountCard user={user} vehicle={vehicles[0]} />
      )}
      {user?.role === 'vehicle_user' && (
        <DriverLeaveSection
          leaves={leaves}
          setLeaves={setLeaves}
          leavesLoading={leavesLoading}
          leaveError={leaveError}
          setLeaveError={setLeaveError}
        />
      )}
      {user?.role === 'vehicle_user' && vehicles[0] && (
        <ClosedTripHistory selectedVehicleId={selectedVehicleId} />
      )}
      {user?.role === 'maintenance_manager' && (
        <div className="customer-admin-section" style={{ order: 0 }}>
          <VehicleReminderMaintenanceSection
            defaultOpen
            vehicles={vehicles}
            loading={loading}
            setVehicles={setVehicles}
            latestTripKmByVehicle={latestTripKmByVehicle}
            expenses={vehicleExpenses}
            expensesLoading={vehicleExpensesLoading}
            expenseError={vehicleExpenseError}
            maintenanceExpenses={maintenanceExpenses}
            maintenanceExpensesLoading={vehicleExpensesLoading}
            maintenanceExpenseError={vehicleExpenseError}
            canManageMaintenance
            driverUsers={driverUsers}
            onVehicleUpdated={(updatedVehicle) => setVehicles((current) => current.map((vehicle) => (
              vehicle._id === updatedVehicle._id ? updatedVehicle : vehicle
            )))}
          />
        </div>
      )}
      {user?.role === 'super_admin' && (
        <div style={{ order: 0 }}>
          <VehicleExpensesCombinedSection
            vehicles={vehicles}
            driverUsers={driverUsers}
            expenses={vehicleExpenses}
            loading={vehicleExpensesLoading}
            error={vehicleExpenseError}
            customerId={vehicleManagementCustomerId}
            canManage={canManageDashboardVehicles}
          />
        </div>
      )}
      {user?.role === 'super_admin' && (
        <div style={{ order: 9998 }}>
          <VehicleReminderMaintenanceSection
            vehicles={vehicles}
            loading={loading}
            setVehicles={setVehicles}
            latestTripKmByVehicle={latestTripKmByVehicle}
            expenses={vehicleExpenses}
            expensesLoading={vehicleExpensesLoading}
            expenseError={vehicleExpenseError}
            maintenanceExpenses={maintenanceExpenses}
            maintenanceExpensesLoading={vehicleExpensesLoading}
            maintenanceExpenseError={vehicleExpenseError}
            canManageMaintenance={canManageDashboardVehicles}
            customerId={vehicleManagementCustomerId}
            driverUsers={driverUsers}
            onVehicleUpdated={(updatedVehicle) => setVehicles((current) => current.map((vehicle) => (
              vehicle._id === updatedVehicle._id ? updatedVehicle : vehicle
            )))}
          />
        </div>
      )}
      {user?.role === 'super_admin' && (
        <div style={{ order: 10000 }}>
          <SampleRateTripManagement customers={customers} user={user} onRateApplied={() => setRateRefreshKey((key) => key + 1)} />
        </div>
      )}
      {user?.role === 'super_admin' && (
        <div style={{ order: 9999 }}>
          <VerificationCombinedSection vehicles={vehicles} loading={loading} />
        </div>
      )}
      {user?.role === 'super_admin' && (
        <>
          <div style={{ order: 10000.5 }}>
            <DieselPriceTable user={user} />
          </div>
          <div style={{ order: 10001 }}>
            <RateTables user={user} refreshKey={rateRefreshKey} />
          </div>
        </>
      )}
    </Layout>
  );
}
