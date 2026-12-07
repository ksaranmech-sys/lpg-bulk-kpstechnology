import React, { useState } from 'react';
import { currentMonth } from '@kps/shared';
import DriverList from './DriverList';
import AdminLeaveSection from './AdminLeaveSection';

export default function VehicleDriverLeaveSection({
  user,
  vehicles,
  setVehicles,
  customerData,
  setCustomerData,
  driverUsers,
  leaves,
  setLeaves,
  leavesLoading,
  leaveError,
  setLeaveError,
}) {
  const [activeMonth, setActiveMonth] = useState(currentMonth);

  return (
    <section className="card" data-dashboard-section="vehicle-driver-leave">
      <DriverList
        user={user}
        vehicles={vehicles}
        setVehicles={setVehicles}
        customerData={customerData}
        setCustomerData={setCustomerData}
        driverUsers={driverUsers}
        embedded
        activeMonth={activeMonth}
        setActiveMonth={setActiveMonth}
        footer={(
          <AdminLeaveSection
            leaves={leaves}
            setLeaves={setLeaves}
            leavesLoading={leavesLoading}
            leaveError={leaveError}
            setLeaveError={setLeaveError}
            driverUsers={driverUsers}
            activeMonth={activeMonth}
          />
        )}
      />
    </section>
  );
}
