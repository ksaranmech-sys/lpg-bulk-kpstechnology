import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import * as api from '../api/api';
import { useAuth } from '../context/AuthContext';
import ReminderCenter from './ReminderCenter';
import { notifyVehicleDataChanged } from '../utils/vehicleDataRefresh';

export default function Layout({ children, reminders = [] }) {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const [vehicleId, setVehicleId] = useState('');
  const [startingTrip, setStartingTrip] = useState(false);
  const [startTripError, setStartTripError] = useState('');

  useEffect(() => {
    if (user?.role !== 'vehicle_user') {
      setVehicleId('');
      return;
    }
    api.listVehicles()
      .then((res) => {
        const vehicle = res.data.vehicles?.[0];
        setVehicleId(vehicle?._id || '');
      })
      .catch(() => setVehicleId(''));
  }, [user]);

  async function startTrip() {
    if (!vehicleId || startingTrip) return;
    setStartingTrip(true);
    setStartTripError('');
    try {
      const res = await api.createTrip(vehicleId, {});
      notifyVehicleDataChanged(vehicleId);
      navigate(`/trips/${res.data.trip._id}`);
    } catch (err) {
      setStartTripError(err.response?.data?.error || 'Unable to start a trip. Please try again.');
    } finally {
      setStartingTrip(false);
    }
  }

  return (
    <div className="app-shell">
      <div className="topbar">
        {user ? (
          <span className="topbar-user-name">{user.displayName || user.name || user.username}</span>
        ) : (
          <Link to="/" className="topbar-brand">
            <h1>Developed by KPS Technology</h1>
          </Link>
        )}
        <div className="topbar-actions" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          {user && (
            <Link to="/" className="topbar-site-title">
              Developed by KPS Technology
            </Link>
          )}
          {user && <ReminderCenter reminders={reminders} />}
          {user?.role === 'super_admin' && (
            <Link to="/admin/onboarding" className="btn secondary topbar-action" style={{ color: 'white', borderColor: 'rgba(255,255,255,0.4)', textDecoration: 'none' }}>
              Create Customer
            </Link>
          )}
          {user?.role === 'vehicle_user' && (
            <button
              className="btn secondary"
              style={{ color: 'white', borderColor: 'rgba(255,255,255,0.4)' }}
              onClick={startTrip}
              disabled={!vehicleId || startingTrip}
            >
              {startingTrip ? 'Starting...' : 'Start Trip'}
            </button>
          )}
          {user && (
            <button className="btn secondary topbar-action" style={{ color: 'white', borderColor: 'rgba(255,255,255,0.4)' }} onClick={signOut}>
              Sign out
            </button>
          )}
        </div>
      </div>
      {startTripError && <div className="error-text" style={{ margin: '12px 24px 0' }}>{startTripError}</div>}
      <div className="container">{children}</div>
    </div>
  );
}
