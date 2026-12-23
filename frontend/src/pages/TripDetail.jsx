import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import * as api from '../api/api';
import { formatDateLong } from '@kps/shared';
import Layout from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import AdvanceSection from '../components/trip/AdvanceSection';
import LoadingDetailsForm from '../components/trip/LoadingDetailsForm';
import LoadingDetailsSummary from '../components/trip/LoadingDetailsSummary';
import StartOdometerForm from '../components/trip/StartOdometerForm';
import TurnDetailsForm from '../components/trip/TurnDetailsForm';
import TurnDetailsSummary from '../components/trip/TurnDetailsSummary';
import UnloadingTurnForm from '../components/trip/UnloadingTurnForm';
import UnloadingTurnSummary from '../components/trip/UnloadingTurnSummary';
import DieselForm from '../components/trip/DieselForm';
import DieselSummary from '../components/trip/DieselSummary';
import DefSection from '../components/trip/DefSection';
import RtoSummary from '../components/trip/RtoSummary';
import RtoForm from '../components/trip/RtoForm';
import OtherExpenseForm from '../components/trip/OtherExpenseForm';
import OtherExpenseSummary from '../components/trip/OtherExpenseSummary';
import UnloadingForm from '../components/trip/UnloadingForm';
import UnloadingDetailsSummary from '../components/trip/UnloadingDetailsSummary';
import EntriesSummary from '../components/trip/EntriesSummary';
import TripIncomeSummary from '../components/trip/TripIncomeSummary';
import { notifyVehicleDataChanged } from '../utils/vehicleDataRefresh';

export default function TripDetail() {
  const { tripId } = useParams();
  const { user } = useAuth() || {};
  const [trip, setTrip] = useState(null);
  const [meta, setMeta] = useState({ loadingLocations: [], unloadingLocations: [], routeKmTable: [] });
  const [editingLoadingDetails, setEditingLoadingDetails] = useState(false);
  const [editingUnloadingDetails, setEditingUnloadingDetails] = useState(false);
  const [editingTurnDetails, setEditingTurnDetails] = useState(false);
  // After an entry is added, the page scrolls to the next section so the driver keeps moving
  // down the form (Advance -> Loading -> Diesel -> DEF -> ...).
  const sectionRefs = useRef({});
  const [scrollTarget, setScrollTarget] = useState(null);

  const load = useCallback(
    () => api.getTrip(tripId).then((res) => {
      setTrip(res.data.trip);
      // Entry edits change odometer, trip KM and expenses shown on the dashboard reminders.
      notifyVehicleDataChanged(res.data.trip?.vehicle);
    }),
    [tripId]
  );
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!scrollTarget) return;
    sectionRefs.current[scrollTarget]?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    setScrollTarget(null);
  }, [scrollTarget]);
  const savedAndGoTo = (nextSection) => () => load().then(() => setScrollTarget(nextSection));
  const sectionRef = (key) => (el) => { sectionRefs.current[key] = el; };
  // Location lists / KM table change rarely - fetch once per trip customer, not after every save.
  const tripCustomerId = trip?.customer?._id || trip?.customer;
  useEffect(() => {
    if (!tripCustomerId) return;
    api.getMeta(tripCustomerId).then((res) => setMeta(res.data));
  }, [tripCustomerId]);

  if (!trip) return <Layout><p>Loading...</p></Layout>;

  const hasLoadingDetails = Boolean(trip.loadingLocation && trip.loadingDate);
  const hasUnloadingDetails = Boolean(trip.unloadingLocation && trip.unloadingDate);
  const hasTurnDetails = trip.turnNumber != null && trip.turnDate;
  const hasUnloadingTurnDetails = trip.unTurnNumber != null && trip.unTurnDate;
  // Keep the editable Load Turn form visible until all salary KM routes are resolvable.
  const returnKmMissingForClose = trip.corporationKmSource === 'manual_required';
  const loadingDateText = formatDateLong(trip.loadingDate);
  const unloadingDateText = formatDateLong(trip.unloadingDate);

  const routeUnloadingOptions = Array.from(new Set((meta.routeKmTable || []).map((row) => row.unloadingLocation).filter(Boolean)));
  // Drivers can edit closed trips only for entries from the last 30 days.
  const lockedForDriver = user?.role === 'vehicle_user' && trip.status !== 'open' && !trip.recentEntriesEditable;
  const readOnly = lockedForDriver || trip.editWindowClosed;

  return (
    <Layout>
      <Link to="/">&larr; Back to vehicles and trips</Link>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginTop: 12 }}>
        <h2 className="section-title" style={{ margin: 0 }}>
          Trip: {trip.loadingLocation}{loadingDateText ? ` (${loadingDateText})` : ''} &rarr; {trip.unloadingLocation || '(unloading pending)'}{unloadingDateText ? ` (${unloadingDateText})` : ''}
          {trip.isDiverted && trip.divertUnloadingLocation ? ` \u2192 ${trip.divertUnloadingLocation}${trip.divertDate ? ` (${formatDateLong(trip.divertDate)})` : ''} - Divert` : ''}
        </h2>
        <span className={`badge ${trip.status}`}>{trip.status}</span>
      </div>
      <div style={{ marginTop: 12, marginBottom: 12 }}>
        <p style={{ color: '#666', margin: 0 }}>
          Customer: {trip.customer?.companyName || 'Unknown'}
        </p>
      </div>
      {trip.status !== 'open' && trip.recentEntriesEditable && user?.role === 'vehicle_user' && (
        <p
          role="status"
          style={{ padding: 10, border: '1px solid #bfdbfe', borderRadius: 8, background: '#eff6ff', color: '#1e40af' }}
        >
          This trip is closed. Entries from the last 30 days can still be edited.
        </p>
      )}
      {trip.editWindowClosed && (
        <p
          role="status"
          style={{ padding: 10, border: '1px solid #fed7aa', borderRadius: 8, background: '#fff7ed', color: '#9a3412' }}
        >
          This trip is outside the edit window. Trip entries can only be edited within 60 days of their trip date.
        </p>
      )}

      <fieldset disabled={readOnly} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
        <>
        <div ref={sectionRef('advance')}>
          <AdvanceSection trip={trip} tripId={tripId} onSaved={load} onAdded={savedAndGoTo('loading')} />
        </div>
        <div className="card" ref={sectionRef('loading')}>
          <h3 className="section-title" style={{ marginTop: 0 }}>Loading Details & Expenses</h3>
          <StartOdometerForm tripId={tripId} trip={trip} onSaved={load} />
          {hasLoadingDetails && (
            <LoadingDetailsSummary trip={trip} onEdit={() => setEditingLoadingDetails(true)} />
          )}
          {(!hasLoadingDetails || editingLoadingDetails) && (
            <LoadingDetailsForm
              tripId={tripId}
              trip={trip}
              meta={meta}
              onSaved={() => {
                const isNew = !hasLoadingDetails;
                setEditingLoadingDetails(false);
                return isNew ? savedAndGoTo('diesel')() : load();
              }}
            />
          )}
        </div>
        <div className="card" ref={sectionRef('diesel')}>
          <DieselSummary trip={trip} tripId={tripId} onSaved={load} />
          <div style={{ marginTop: 14 }}>
            <DieselForm tripId={tripId} trip={trip} onSaved={savedAndGoTo('def')} title="" />
          </div>
        </div>
        <div className="card" ref={sectionRef('def')}>
          <DefSection trip={trip} tripId={tripId} onSaved={savedAndGoTo('rto')} />
        </div>
        <div className="card" ref={sectionRef('rto')}>
          <RtoSummary trip={trip} onSaved={load} />
          <div style={{ marginTop: 14 }}>
            <RtoForm tripId={tripId} trip={trip} onSaved={savedAndGoTo('unloadingTurn')} />
          </div>
        </div>
        <div ref={sectionRef('unloadingTurn')}>
          {hasUnloadingTurnDetails ? (
            <UnloadingTurnSummary trip={trip} onDeleted={load} />
          ) : (
            <UnloadingTurnForm tripId={tripId} trip={trip} onSaved={savedAndGoTo('unloading')} />
          )}
        </div>
        <div ref={sectionRef('unloading')}>
          {hasUnloadingDetails && <UnloadingDetailsSummary trip={trip} onEdit={() => setEditingUnloadingDetails(true)} />}
          {(!hasUnloadingDetails || editingUnloadingDetails) && (
            <UnloadingForm
              tripId={tripId}
              meta={meta}
              trip={trip}
              routeUnloadingOptions={routeUnloadingOptions}
              onSaved={() => {
                const isNew = !hasUnloadingDetails;
                setEditingUnloadingDetails(false);
                return isNew ? savedAndGoTo('other')() : load();
              }}
            />
          )}
        </div>
        <div className="card" ref={sectionRef('other')}>
          <OtherExpenseSummary trip={trip} tripId={tripId} onSaved={load} />
          <div style={{ marginTop: 14 }}>
            <OtherExpenseForm tripId={tripId} trip={trip} onSaved={savedAndGoTo('turn')} />
          </div>
        </div>
        <div ref={sectionRef('turn')}>
          {hasTurnDetails && !returnKmMissingForClose && <TurnDetailsSummary trip={trip} meta={meta} onEdit={() => setEditingTurnDetails(true)} />}
          {(!hasTurnDetails || editingTurnDetails || returnKmMissingForClose) && (
            <TurnDetailsForm
              tripId={tripId}
              trip={trip}
              meta={meta}
              onSaved={() => { setEditingTurnDetails(false); load(); }}
            />
          )}
        </div>
        </>

      </fieldset>
      {user?.role !== 'vehicle_user' && trip.tripIncome && <TripIncomeSummary income={trip.tripIncome} />}
      <EntriesSummary
        trip={trip}
        corporationKm={(meta.routeKmTable || []).find((row) => (
          String(row.loadingLocation || '').trim() === String(trip.loadingLocation || '').trim() &&
          String(row.unloadingLocation || '').trim() === String(trip.unloadingLocation || '').trim()
        ))?.km}
        calculatedCorporationKm={trip.corporationKm}
      />
    </Layout>
  );
}
