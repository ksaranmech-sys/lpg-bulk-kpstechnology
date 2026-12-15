import React from 'react';
import { AccordionCard } from '../../ui';
import DriversList from '../customers/DriversList';
import LeavesCard from '../leaves/LeavesCard';

// Port of the web VehicleDriverLeaveSection: the Vehicle & Driver List with the leave entries inside the same section.
export default function VehicleDriverLeaveSection({
  customerId, customerData, vehicles, driverUsers, leaves, setLeaves, leavesLoading, leaveError, setLeaveError,
}) {
  return (
    <AccordionCard title="Vehicle & Driver List">
      <DriversList customerId={customerId} data={customerData || { vehicles, users: [] }} canAdd embedded />
      <LeavesCard
        leaves={leaves}
        setLeaves={setLeaves}
        leavesLoading={leavesLoading}
        leaveError={leaveError}
        setLeaveError={setLeaveError}
        drivers={driverUsers}
        isDriver={false}
      />
    </AccordionCard>
  );
}
