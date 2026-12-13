import { useEffect, useState } from 'react';
import * as api from '../../api/api';
import { buildMonthlyTripKmRows } from './monthlyTripKm';

// Only vehicles with a trip-KM reminder configured need their trips loaded.
function hasTripKmReminder(vehicle) {
  return (vehicle.maintenanceComponents || []).some((component) => (
    component.startingTripKm != null && component.expectedKm != null && component.reminderKm != null
  ));
}

export default function useLatestTripKmByVehicle(vehicles = []) {
  const [latestTripKmByVehicle, setLatestTripKmByVehicle] = useState({});
  const trackedIds = vehicles.filter(hasTripKmReminder).map((vehicle) => vehicle._id).join(',');

  useEffect(() => {
    let active = true;
    const ids = trackedIds ? trackedIds.split(',') : [];
    if (ids.length === 0) {
      setLatestTripKmByVehicle({});
      return undefined;
    }
    Promise.all(ids.map((id) => api
      .listTripsForVehicle(id)
      .then((res) => {
        const rows = buildMonthlyTripKmRows(res.data.trips || []);
        return [id, rows.length ? rows[rows.length - 1].cumulativeKm : 0];
      })
      .catch(() => [id, null])))
      .then((entries) => {
        if (!active) return;
        setLatestTripKmByVehicle(Object.fromEntries(entries.filter(([, km]) => km != null)));
      });
    return () => {
      active = false;
    };
  }, [trackedIds]);

  return latestTripKmByVehicle;
}
