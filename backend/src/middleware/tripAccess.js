const Trip = require('../models/Trip');
const User = require('../models/User');
const { ROLES } = require('../config/constants');
const { CLOSED_TRIP_EDIT_ERROR, isClosedTripEditable, isRecentTripEditable } = require('../utils/tripEditPolicy');

async function scopeToTrip(req, res, next) {
  const trip = await getTripOr404(req, res);
  if (!trip) return;

  if (hasAdministrativeTripAccess(req, trip)) return next();
  if (
    req.user.role === ROLES.VEHICLE_USER &&
    String(trip.vehicle) === String(req.user.vehicle)
  ) return next();

  return res.status(403).json({ error: 'Not allowed to access this trip' });
}

// Assigned drivers edit open trips. Administrators can edit scoped trips through the salary deadline.
async function scopeToOpenTripForUser(req, res, next) {
  const trip = await getTripOr404(req, res);
  if (!trip) return;

  if (hasAdministrativeTripAccess(req, trip)) {
    if (!isClosedTripEditable(trip)) {
      return res.status(403).json({ error: CLOSED_TRIP_EDIT_ERROR });
    }
    return next();
  }
  if (req.user.role === ROLES.CUSTOMER_ADMIN) {
    return res.status(403).json({ error: 'Trip does not belong to your customer account' });
  }

  const currentUser = req.user.role === ROLES.VEHICLE_USER
    ? await User.findById(req.user.id).select('role vehicle isActive')
    : null;
  const assignedVehicle = currentUser?.vehicle || req.user.vehicle;
  if (
    req.user.role === ROLES.VEHICLE_USER &&
    currentUser?.role === ROLES.VEHICLE_USER &&
    currentUser.isActive &&
    String(trip.vehicle) === String(assignedVehicle) &&
    (trip.status === 'open' || isRecentTripEditable(trip))
  ) {
    return next();
  }

  return res.status(403).json({ error: 'Only the assigned user can edit this trip' });
}

async function scopeToTripClose(req, res, next) {
  const trip = await getTripOr404(req, res);
  if (!trip) return;

  if (hasAdministrativeTripAccess(req, trip) && ['open', 'pending_close'].includes(trip.status)) return next();
  if (trip.status !== 'open') {
    return res.status(400).json({ error: 'Trip is already awaiting or has completed customer close' });
  }

  const currentUser = req.user.role === ROLES.VEHICLE_USER
    ? await User.findById(req.user.id).select('role vehicle isActive')
    : null;
  const assignedVehicle = currentUser?.vehicle || req.user.vehicle;
  if (
    req.user.role === ROLES.VEHICLE_USER &&
    currentUser?.role === ROLES.VEHICLE_USER &&
    currentUser.isActive &&
    String(trip.vehicle) === String(assignedVehicle)
  ) return next();

  return res.status(403).json({ error: 'Only the assigned user or customer can close this trip' });
}

async function getTripOr404(req, res) {
  const trip = await Trip.findById(req.params.tripId);
  if (!trip) {
    res.status(404).json({ error: 'Trip not found' });
    return null;
  }
  return trip;
}

function hasAdministrativeTripAccess(req, trip) {
  return req.user.role === ROLES.SUPER_ADMIN || (
    req.user.role === ROLES.CUSTOMER_ADMIN && String(trip.customer) === String(req.user.customer)
  );
}

module.exports = { scopeToTrip, scopeToOpenTripForUser, scopeToTripClose };