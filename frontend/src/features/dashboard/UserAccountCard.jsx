import React from 'react';
import DashboardDisclosure from './DashboardDisclosure';

export default function UserAccountCard({ user, vehicle }) {
  return (
    <DashboardDisclosure title="User Account" className="card" style={{ marginTop: 24 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <span><strong>Name:</strong> {user.name || 'Unnamed user'}</span>
        <span><strong>Mobile Number:</strong> {user.mobileNumber || 'No phone'}</span>
        <span><strong>Vehicle:</strong> {vehicle.vehicleNumber}</span>
      </div>
    </DashboardDisclosure>
  );
}
