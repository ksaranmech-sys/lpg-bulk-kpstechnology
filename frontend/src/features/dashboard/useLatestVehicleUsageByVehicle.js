import { useEffect, useState } from 'react';
import * as api from '../../api/api';
import { buildMonthlyTripKmRows } from './monthlyTripKm';
import { latestOdometerFromTrips } from '../../utils/vehicleDataRefresh';
import { VEHICLE_DATA_CHANGED_EVENT } from '../../utils/vehicleDataRefresh';

export default function useLatestVehicleUsageByVehicle(vehicles = []) {
  const [usage, setUsage] = useState({
    latestTripKmByVehicle: {},
    latestOdometerByVehicle: {},
  });
  const [refreshVersion, setRefreshVersion] = useState(0);
  const trackedIds = (vehicles || []).map((vehicle) => String(vehicle._id)).filter(Boolean).join(',');

  useEffect(() => {
    function refresh() {
      setRefreshVersion((current) => current + 1);
    }
    window.addEventListener(VEHICLE_DATA_CHANGED_EVENT, refresh);
    window.addEventListener('focus', refresh);
    return () => {
      window.removeEventListener(VEHICLE_DATA_CHANGED_EVENT, refresh);
      window.removeEventListener('focus', refresh);
    };
  }, []);

  useEffect(() => {
    let active = true;
    const ids = trackedIds ? trackedIds.split(',') : [];
    if (!ids.length) {
      setUsage({ latestTripKmByVehicle: {}, latestOdometerByVehicle: {} });
      return undefined;
    }
    Promise.all(ids.map(async (id) => {
      const vehicle = (vehicles || []).find((entry) => String(entry._id) === id);
      try {
        const response = await api.listTripsForVehicle(id);
        const trips = response.data.trips || [];
        const rows = buildMonthlyTripKmRows(trips);
        return {
          id,
          tripKm: rows.length ? rows[rows.length - 1].cumulativeKm : 0,
          odometer: latestOdometerFromTrips(trips, vehicle?.lastKnownOdometer),
        };
      } catch (error) {
        return {
          id,
          tripKm: null,
          odometer: vehicle?.lastKnownOdometer ?? null,
        };
      }
    })).then((entries) => {
      if (!active) return;
      const latestTripKmByVehicle = {};
      const latestOdometerByVehicle = {};
      entries.forEach((entry) => {
        if (entry.tripKm != null) latestTripKmByVehicle[entry.id] = entry.tripKm;
        if (entry.odometer != null) latestOdometerByVehicle[entry.id] = entry.odometer;
      });
      setUsage({ latestTripKmByVehicle, latestOdometerByVehicle });
    });
    return () => { active = false; };
  }, [vehicles, trackedIds, refreshVersion]); // membership and vehicle/trip changes drive refresh

  return usage;
}
