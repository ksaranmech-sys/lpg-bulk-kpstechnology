// Trip lifecycle handlers: create, read, loading/unloading/turn details, close, delete.
const Trip = require('../../models/Trip');
const Vehicle = require('../../models/Vehicle');
const { saveUploadedFile } = require('../../middleware/upload');
const {
  computeTripSettlement,
  calculateTripKm,
} = require('../../utils/tripCalculations');
const { TRIP_STATUS, ROLES } = require('../../config/constants');
const { removeExpiredClosedTrips } = require('../../utils/tripRetention');
const { findCurrentDriverForVehicle } = require('../../utils/driverAssignment');
const metaRoutes = require('../../routes/metaRoutes');
const { routeKmTableForTrip, kmTableValueError } = require('../../utils/customerRouteKm');
const {
  getCorporationKmDetails,
  getTripCorporationKm,
  findRouteKm,
  normalizeLocation,
} = require('../../utils/corporationKm');
const { computeTripIncome, resolveCorporation } = require('../../utils/tripIncome');
const { tripBillingMonth } = require('../../utils/monthlyIncome');
const { isClosedTripEditable, isRecentTripEditable } = require('../../utils/tripEditPolicy');
const {
  getTripCloseDate,
  getEntryFloorDate,
  getMissingTripRouteFields,
  tryCloseVehiclePreviousTrip,
  refreshTripSettlement,
  getOpenTripOr404,
} = require('./tripHelpers');

// POST /api/v1/vehicles/:vehicleId/trips
// body: { loadingLocation, loadingExpense, driverAdvances: [{amount,date}] }
async function createTrip(req, res) {
  const { vehicleId } = req.params;
  const {
    loadingLocation,
    loadingExpense,
    driverAdvances,
    tripStatementId,
    tripStatementName,
    startOdometerKm: rawStartOdometerKm,
  } = req.body;
  const startOdometerKm = rawStartOdometerKm == null || rawStartOdometerKm === ''
    ? null
    : Number(rawStartOdometerKm);
  if (startOdometerKm != null && (!Number.isFinite(startOdometerKm) || startOdometerKm < 0)) {
    return res.status(400).json({ error: 'startOdometerKm must be a non-negative number' });
  }

  await removeExpiredClosedTrips();

  const vehicle = await Vehicle.findById(vehicleId);
  if (!vehicle) return res.status(404).json({ error: 'Vehicle not found' });

  const driver = await findCurrentDriverForVehicle(vehicle._id);

  if (!driver) {
    return res.status(400).json({ error: 'Driver must be assigned before starting a trip' });
  }
  const tableError = kmTableValueError(vehicle.customer, { loadingLocation: String(loadingLocation || '').trim() || undefined });
  if (tableError) return res.status(400).json({ error: tableError });

  const existingUnfinishedTrip = await Trip.findOne({
    vehicle: vehicle._id,
    status: { $in: [TRIP_STATUS.OPEN, TRIP_STATUS.PENDING_CLOSE] },
  }).sort({ createdAt: -1 });

  if (existingUnfinishedTrip?.status === TRIP_STATUS.OPEN) {
    return res.status(400).json({
      error: 'This vehicle already has an open trip. Close the current trip before creating a new one.',
    });
  }

  // A trip awaiting customer close (pending_close) no longer blocks the
  // driver: the vehicle is physically free, so the next trip can start.
  // Try to settle it now (route details + next trip's first fill may exist);
  // the driver sees the outcome in the response message.
  let previousTripNotice = null;
  if (existingUnfinishedTrip?.status === TRIP_STATUS.PENDING_CLOSE) {
    const canAutoClose = getMissingTripRouteFields(existingUnfinishedTrip).length === 0;
    if (canAutoClose) {
      const result = computeTripSettlement(existingUnfinishedTrip, null);
      if (result.ready) {
        existingUnfinishedTrip.settlement = result.settlement;
        existingUnfinishedTrip.status = TRIP_STATUS.CLOSED;
        existingUnfinishedTrip.closedAt = getTripCloseDate(existingUnfinishedTrip);
        await existingUnfinishedTrip.save();
        previousTripNotice = 'Previous trip settled and closed.';
      }
    }
    if (!previousTripNotice) {
      previousTripNotice = 'Previous trip is still awaiting customer close.';
    }
  }

  let trip;
  try {
    trip = await Trip.create({
      customer: vehicle.customer,
      vehicle: vehicle._id,
      ...(tripStatementId ? { tripStatement: tripStatementId } : {}),
      ...(tripStatementName ? { tripStatementName: String(tripStatementName).slice(0, 255) } : {}),
      ...(startOdometerKm != null ? { startOdometerKm } : {}),
      ...(loadingLocation ? { loadingLocation: loadingLocation.trim() } : {}),
      loadingExpense: loadingExpense || 0,
      driverAdvances: driverAdvances || [],
      createdBy: req.user.id,
    });
  } catch (err) {
    // Unique partial index on {vehicle, status: open|pending_close} - catches the rare race
    // where two requests both passed the "no open trip" check before either write committed.
    if (err.code === 11000) {
      return res.status(400).json({
        error: 'This vehicle already has an open trip. Close the current trip before creating a new one.',
      });
    }
    throw err;
  }

  if (startOdometerKm != null) {
    vehicle.lastKnownOdometer = startOdometerKm;
    await vehicle.save();
  }

  res.status(201).json({ trip, ...(previousTripNotice ? { message: previousTripNotice } : {}) });
}

// PATCH /api/v1/trips/:tripId/loading   body: { loadingLocation, loadingDate, loadingExpense, parkingExpense, turnExpense }
async function setLoadingDetails(req, res) {
  const trip = await getOpenTripOr404(req, res);
  if (!trip) return;

  const { loadingLocation, loadingDate, loadingWeightTons, loadingExpense, parkingExpense, turnExpense } = req.body;
  if (loadingLocation != null) {
    const value = String(loadingLocation).trim();
    if (!value) return res.status(400).json({ error: 'loadingLocation cannot be empty' });
    const tableError = kmTableValueError(trip.customer, { loadingLocation: value, date: trip.date });
    if (tableError) return res.status(400).json({ error: tableError });
    trip.loadingLocation = value;
  }
  if (loadingDate != null) {
    const date = new Date(loadingDate);
    if (Number.isNaN(date.getTime())) return res.status(400).json({ error: 'loadingDate must be a valid date' });
    const floor = await getEntryFloorDate(trip);
    if (floor && date < floor) {
      return res.status(400).json({ error: "Loading date cannot be before the driver's joining date or the previous trip's close date." });
    }
    trip.loadingDate = date;
  }
  if (loadingWeightTons !== undefined) {
    const weight = loadingWeightTons === null || loadingWeightTons === '' ? NaN : Number(loadingWeightTons);
    if (!Number.isFinite(weight) || weight <= 0) {
      return res.status(400).json({ error: 'loadingWeightTons is required and must be greater than 0' });
    }
    trip.loadingWeightTons = weight;
  } else if (trip.loadingWeightTons == null) {
    return res.status(400).json({ error: 'loadingWeightTons is required and must be greater than 0' });
  }
  if (loadingExpense != null) {
    const expense = Number(loadingExpense);
    if (!Number.isFinite(expense) || expense < 0) {
      return res.status(400).json({ error: 'loadingExpense must be a non-negative number' });
    }
    trip.loadingExpense = expense;
  }
  if (parkingExpense != null) {
    const expense = Number(parkingExpense);
    if (!Number.isFinite(expense) || expense < 0) {
      return res.status(400).json({ error: 'parkingExpense must be a non-negative number' });
    }
    trip.parkingExpense = expense;
  }
  if (req.file) {
    const { lat, lng } = req.body;
    const url = await saveUploadedFile(req.file);
    trip.parkingPhoto = { url, gps: lat && lng ? { lat: Number(lat), lng: Number(lng) } : undefined };
  }
  if (turnExpense != null) {
    const expense = Number(turnExpense);
    if (!Number.isFinite(expense) || expense < 0) {
      return res.status(400).json({ error: 'turnExpense must be a non-negative number' });
    }
    trip.turnExpense = expense;
  }
  await trip.save();
  res.json({ trip });
}

// DELETE /api/v1/trips/:tripId/loading-expense
async function deleteLoadingExpense(req, res) {
  const trip = await getOpenTripOr404(req, res);
  if (!trip) return;

  trip.loadingExpense = 0;
  await trip.save();
  res.json({ trip });
}

// A closed trip's KM and mileage depend on its next trip's odometer, which can change after close.
// Recalculate from the current readings (ascending createdAt) and save only when a figure changed.
async function recalculateClosedTripSettlements(orderedTrips) {
  for (let index = 0; index < orderedTrips.length; index += 1) {
    const trip = orderedTrips[index];
    if (trip.status !== TRIP_STATUS.CLOSED) continue;
    const nextTrip = orderedTrips[index + 1] || null;
    const result = computeTripSettlement(trip, nextTrip);
    if (!result.ready) continue;
    const stored = trip.settlement || {};
    const changed = stored.totalKm !== result.settlement.totalKm
      || stored.mileageKmPerLitre !== result.settlement.mileageKmPerLitre
      || stored.totalDieselLitres !== result.settlement.totalDieselLitres;
    if (!changed) continue;
    trip.settlement = result.settlement;
    trip.nextTrip = nextTrip?._id || trip.nextTrip;
    await trip.save();
  }
}

// GET /api/v1/vehicles/:vehicleId/trips?status=open|closed
async function listTripsForVehicle(req, res) {
  const { vehicleId } = req.params;

  const trips = await Trip.find({ vehicle: vehicleId }).sort('-createdAt');
  for (const trip of trips) {
    if (normalizeTurnDateTripStatus(trip)) await trip.save();
  }
  await recalculateClosedTripSettlements([...trips].reverse());
  const visibleTrips = req.query.status
    ? trips.filter((trip) => trip.status === req.query.status)
    : trips;
  // driverKm is the same per-trip KM used for driver salary, so monthly totals match salary KM.
  const routeKmTable = metaRoutes.loadRouteKmTable();
  // billingMonth files each trip under the Monthly Income billing month (see tripBillingMonth).
  const vehicle = await Vehicle.findById(vehicleId).select('corporation').lean();
  res.json({
    trips: visibleTrips.map((trip) => {
      const plain = typeof trip.toObject === 'function' ? trip.toObject() : trip;
      return {
        ...plain,
        driverKm: getTripCorporationKm(plain, routeKmTable),
        billingMonth: tripBillingMonth(plain, routeKmTable, vehicle?.corporation),
      };
    }),
  });
}

// GET /api/v1/trips/:tripId
async function getTrip(req, res) {
  const trip = await Trip.findById(req.params.tripId)
    .populate('vehicle', 'vehicleNumber')
    .populate('customer', 'companyName email');
  if (!trip) return res.status(404).json({ error: 'Trip not found' });
  if (normalizeTurnDateTripStatus(trip)) await trip.save();
  const previousTrip = await Trip.findOne({
    vehicle: trip.vehicle._id,
    createdAt: { $lt: trip.createdAt },
  }).sort('-createdAt');
  const nextTrip = await Trip.findOne({
    vehicle: trip.vehicle._id,
    createdAt: { $gt: trip.createdAt },
  }).sort('createdAt');
  const driver = await findCurrentDriverForVehicle(trip.vehicle._id, trip.loadingDate || trip.createdAt || new Date(), 'name temporaryDriver joiningDate');
  if (trip.status === TRIP_STATUS.CLOSED) await refreshTripSettlement(trip);
  const result = trip.toObject();
  const routeKmTable = routeKmTableForTrip(result, metaRoutes.loadRouteKmTable());
  result.editWindowClosed = [ROLES.SUPER_ADMIN, ROLES.CUSTOMER_ADMIN].includes(req.user?.role) &&
    !isClosedTripEditable(trip);
  // Drivers can edit closed-trip entries only within the last 30 days.
  result.recentEntriesEditable = isRecentTripEditable(trip);
  result.odometerKm = trip.status === TRIP_STATUS.CLOSED && trip.settlement?.totalKm != null
    ? trip.settlement.totalKm
    : calculateTripKm(trip, nextTrip);
  result.corporationKmSource = getCorporationKmDetails(
    result,
    routeKmTable
  ).source;
  result.corpKm = findRouteKm(routeKmTable, result.loadingLocation, result.unloadingLocation);
  result.corporationKm = getCorporationKmDetails(
    result,
    routeKmTable
  ).value;
  result.driverName = driver?.getDisplayName() || null;
  const resolvedCorporation = resolveCorporation(
    routeKmTable,
    result.loadingLocation,
    result.unloadingLocation
  );
  result.unloadingCorporation = resolvedCorporation.corporation || result.unloadingCorporation || null;
  // Income figures are for admins only; drivers never see what the customer is billed.
  if (req.user?.role !== ROLES.VEHICLE_USER) {
    result.tripIncome = computeTripIncome(result, routeKmTable);
  }
  // Used by the frontend to grey out dates before whichever is later: the driver's joining date,
  // or the previous trip's Load Turn date (that trip counts as closed once the driver pressed
  // Trip Close, even if its settlement is still finalizing in the background).
  const driverJoiningDate = driver?.joiningDate ? new Date(driver.joiningDate) : null;
  const previousTripCloseDate = (previousTrip?.status !== TRIP_STATUS.OPEN && previousTrip?.turnDate)
    ? new Date(previousTrip.turnDate)
    : null;
  result.entryMinDate = driverJoiningDate && previousTripCloseDate
    ? (driverJoiningDate > previousTripCloseDate ? driverJoiningDate : previousTripCloseDate)
    : (driverJoiningDate || previousTripCloseDate || null);
  res.json({ trip: result });
}

// PATCH /api/v1/trips/:tripId/unloading
async function setUnloading(req, res) {
  const trip = await getOpenTripOr404(req, res);
  if (!trip) return;

  const {
    unloadingLocation,
    unloadingCorporation,
    unloadingWeightTons,
    unloadingDate,
    unloadingExpense,
    manualKm,
    tripKmOverride,
    manualKmDivert,
    isDiverted,
    divertUnloadingLocation,
    divertDate,
  } = req.body;
  const divertTarget = isDiverted ? String(divertUnloadingLocation || '').trim() : '';
  const tableError = kmTableValueError(trip.customer, {
    unloadingLocation: String(unloadingLocation || '').trim() || undefined,
    corporation: typeof unloadingCorporation === 'string' ? unloadingCorporation.trim() || undefined : undefined,
    date: trip.date,
  }) || (divertTarget ? kmTableValueError(trip.customer, { unloadingLocation: divertTarget, date: trip.date }) : null);
  if (tableError) return res.status(400).json({ error: tableError });
  if (unloadingLocation) trip.unloadingLocation = unloadingLocation;
  if (unloadingCorporation !== undefined) {
    if (unloadingCorporation !== null && typeof unloadingCorporation !== 'string') {
      return res.status(400).json({ error: 'unloadingCorporation must be a string' });
    }
    const corporation = String(unloadingCorporation || '').trim();
    if (corporation.length > 100) {
      return res.status(400).json({ error: 'unloadingCorporation must be 100 characters or fewer' });
    }
    trip.unloadingCorporation = corporation || null;
  }
  // Weight is compulsory: it drives Trip Income. Accept the saved value when the request omits it
  // (e.g. a turn-only edit), but never allow saving unloading details without one.
  if (unloadingWeightTons !== undefined) {
    const tons = unloadingWeightTons === null || unloadingWeightTons === '' ? NaN : Number(unloadingWeightTons);
    if (!Number.isFinite(tons) || tons <= 0) {
      return res.status(400).json({ error: 'Unloading weight (tons) is required and must be greater than 0' });
    }
    trip.unloadingWeightTons = tons;
  } else if (trip.unloadingWeightTons == null) {
    return res.status(400).json({ error: 'Unloading weight (tons) is required and must be greater than 0' });
  }
  if (!unloadingDate) return res.status(400).json({ error: 'unloadingDate is required' });
  const date = new Date(unloadingDate);
  if (Number.isNaN(date.getTime())) return res.status(400).json({ error: 'unloadingDate must be a valid date' });
  if (trip.unTurnDate && date < trip.unTurnDate) {
    return res.status(400).json({ error: 'Unloading date must be the same as or after the Unload Turn date.' });
  }
  trip.unloadingDate = date;
  if (unloadingExpense != null) trip.unloadingExpense = Number(unloadingExpense);
  if (manualKm != null && manualKm !== '') {
    const km = Number(manualKm);
    if (!Number.isFinite(km) || km < 0) {
      return res.status(400).json({ error: 'manualKm must be a non-negative number' });
    }
    trip.manualKm = km;
  }
  if (tripKmOverride !== undefined) {
    if (tripKmOverride === null || tripKmOverride === '') {
      trip.tripKmOverride = null;
    } else {
      const km = Number(tripKmOverride);
      if (!Number.isFinite(km) || km < 0) {
        return res.status(400).json({ error: 'tripKmOverride must be a non-negative number' });
      }
      trip.tripKmOverride = km;
    }
  }
  if (manualKmDivert !== undefined) {
    if (manualKmDivert === null || manualKmDivert === '') {
      trip.manualKmDivert = null;
    } else {
      const km = Number(manualKmDivert);
      if (!Number.isFinite(km) || km < 0) {
        return res.status(400).json({ error: 'manualKmDivert must be a non-negative number' });
      }
      trip.manualKmDivert = km;
    }
  }
  // Once loading + unloading location are both known, the route must be resolvable from the KM
  // table or the driver/admin must supply Manual KM Load - otherwise Driver KM would silently be wrong.
  if (trip.unloadingLocation && trip.manualKm == null) {
    const routeKm = findRouteKm(routeKmTableForTrip(trip, metaRoutes.loadRouteKmTable()), trip.loadingLocation, trip.unloadingLocation);
    if (routeKm == null) {
      return res.status(400).json({
        error: 'Please enter Manual KM Load between the loading and unloading location (Round trip).',
      });
    }
  }
  if (isDiverted != null) {
    trip.isDiverted = Boolean(isDiverted);
    if (trip.isDiverted) {
      const location = String(divertUnloadingLocation || '').trim();
      if (!location) return res.status(400).json({ error: 'divertUnloadingLocation is required when diverted' });
      const date = new Date(divertDate);
      if (!divertDate || Number.isNaN(date.getTime())) {
        return res.status(400).json({ error: 'divertDate must be a valid date when diverted' });
      }
      if (trip.unloadingDate && date < trip.unloadingDate) {
        return res.status(400).json({ error: 'Divert Unloading date must be the same as or after the Unloading date.' });
      }
      trip.divertUnloadingLocation = location;
      trip.divertDate = date;
      // Use the KM-table default when available; otherwise require the manual one-way fallback.
      if (trip.manualKmDivert == null) {
        const divertRouteKm = findRouteKm(routeKmTableForTrip(trip, metaRoutes.loadRouteKmTable()), trip.unloadingLocation, trip.divertUnloadingLocation);
        if (divertRouteKm == null) {
          return res.status(400).json({
            error: 'Enter Manual KM Divert when no KM-table route is available.',
          });
        }
      }
    } else {
      trip.divertUnloadingLocation = null;
      trip.divertDate = null;
      trip.manualKmDivert = null;
    }
  }
  await trip.save();
  // Unloading being done is another signal (besides the first diesel fill or Unload Turn) that
  // this trip has genuinely started, so it can also unblock closing the vehicle's previous trip.
  await tryCloseVehiclePreviousTrip(trip);
  res.json({ trip });
}

// PATCH /api/v1/trips/:tripId/turn   body: { turnNumber, turnDate, fillingOrderLocation }
async function setTurnDetails(req, res) {
  const trip = await getOpenTripOr404(req, res);
  if (!trip) return;

  const { turnNumber, turnDate, fillingOrderLocation, manualKmReturn } = req.body;
  if (turnNumber == null || turnNumber === '') {
    return res.status(400).json({ error: 'turnNumber is required' });
  }
  const number = Number(turnNumber);
  if (!Number.isInteger(number) || number < 0) {
    return res.status(400).json({ error: 'turnNumber must be a non-negative integer' });
  }
  if (!turnDate) return res.status(400).json({ error: 'turnDate is required' });
  const date = new Date(turnDate);
  if (Number.isNaN(date.getTime())) return res.status(400).json({ error: 'turnDate must be a valid date' });
  const turnDateFloor = (trip.isDiverted && trip.divertUnloadingLocation) ? trip.divertDate : trip.unloadingDate;
  if (turnDateFloor && date < turnDateFloor) {
    return res.status(400).json({ error: 'Load Turn date must be the same as or after the New Unloading/Unloading date.' });
  }

  const missingRouteFields = getMissingTripRouteFields(trip);
  if (missingRouteFields.length > 0) {
    return res.status(400).json({
      error: `Cannot close trip: ${missingRouteFields.join(', ')} ${missingRouteFields.length === 1 ? 'is' : 'are'} required. Update the trip details and try again.`,
    });
  }

  const fillingError = kmTableValueError(trip.customer, {
    loadingLocation: String(fillingOrderLocation || '').trim() || undefined,
    date: trip.date,
  });
  if (fillingError) return res.status(400).json({ error: fillingError.replace('Loading location', 'Filling order location') });

  trip.turnNumber = number;
  trip.turnDate = date;
  trip.fillingOrderLocation = fillingOrderLocation ? String(fillingOrderLocation).trim() : undefined;
  if (manualKmReturn !== undefined && manualKmReturn !== '') {
    const km = Number(manualKmReturn);
    if (!Number.isFinite(km) || km < 0) {
      return res.status(400).json({ error: 'manualKmReturn must be a non-negative number' });
    }
    trip.manualKmReturn = km;
  }
  // The Load Turn return KM targets the normal unloading location, including on diverted trips.
  if (trip.manualKmReturn == null) {
    if (!trip.fillingOrderLocation) {
      return res.status(400).json({
        error: 'Filling Order Location is required to calculate return KM from the KM table.',
      });
    }
    const routeKmTable = routeKmTableForTrip(trip, metaRoutes.loadRouteKmTable());
    const returnTarget = trip.unloadingLocation;
    if (trip.fillingOrderLocation && returnTarget) {
      const returnRouteKm = findRouteKm(routeKmTable, trip.fillingOrderLocation, returnTarget);
      if (returnRouteKm == null) {
        const sameAsUnloading = normalizeLocation(trip.fillingOrderLocation) === normalizeLocation(trip.unloadingLocation);
        const reusesLoadLeg = !sameAsUnloading
          && normalizeLocation(trip.fillingOrderLocation) === normalizeLocation(trip.loadingLocation);
        const loadRouteKm = findRouteKm(routeKmTable, trip.loadingLocation, trip.unloadingLocation);
        const reusedRouteKm = sameAsUnloading
          ? 0
          : reusesLoadLeg
          ? (trip.tripKmOverride || null) ?? loadRouteKm ?? (trip.manualKm != null ? Number(trip.manualKm) * 2 : null)
          : null;
        if (reusedRouteKm == null) {
          return res.status(400).json({
            error: 'Add the route between the filling order location and unloading location to the KM table.',
          });
        }
      }
    }
  }
  await trip.save();
  // Entering the Load Turn closes this trip, then finalizes the previous trip it confirms.
  await finalizeTripClose(trip, req.user);
  await tryCloseVehiclePreviousTrip(trip);
  res.json({ trip });
}

// PATCH /api/v1/trips/:tripId/unloading-turn   body: { turnNumber, turnDate }
async function setUnloadingTurnDetails(req, res) {
  const trip = await getOpenTripOr404(req, res);
  if (!trip) return;

  const { turnNumber, turnDate } = req.body;
  if (turnNumber == null || turnNumber === '') {
    return res.status(400).json({ error: 'turnNumber is required' });
  }
  const number = Number(turnNumber);
  if (!Number.isInteger(number) || number < 0) {
    return res.status(400).json({ error: 'turnNumber must be a non-negative integer' });
  }
  if (!turnDate) return res.status(400).json({ error: 'turnDate is required' });
  const date = new Date(turnDate);
  if (Number.isNaN(date.getTime())) return res.status(400).json({ error: 'turnDate must be a valid date' });
  if (trip.loadingDate && date < trip.loadingDate) {
    return res.status(400).json({ error: 'Unload Turn date must be the same as or after the Loading date.' });
  }

  trip.unTurnNumber = number;
  trip.unTurnDate = date;
  await trip.save();
  // Unload Turn is the other signal (besides the next trip's first diesel fill) that this trip
  // has genuinely started, so it can also unblock closing the vehicle's previous trip.
  await tryCloseVehiclePreviousTrip(trip);
  res.json({ trip });
}

// DELETE /api/v1/trips/:tripId/unloading-turn
async function deleteUnloadingTurnDetails(req, res) {
  const trip = await getOpenTripOr404(req, res);
  if (!trip) return;

  trip.unTurnNumber = undefined;
  trip.unTurnDate = undefined;
  await trip.save();
  res.json({ trip });
}

// Settles the trip and sets its status. Returns true when it is closed, false when it only moved to pending_close.
async function finalizeTripClose(trip, user) {
  const nextTrip = await Trip.findOne({
    vehicle: trip.vehicle,
    _id: { $ne: trip._id },
    createdAt: { $gt: trip.createdAt },
  }).sort({ createdAt: 1 });

  const result = computeTripSettlement(trip, nextTrip);
  if (result.ready) {
    trip.settlement = result.settlement;
    trip.nextTrip = nextTrip?._id || null;
  } else if (nextTrip) {
    trip.nextTrip = nextTrip._id;
  }

  const isFinalClose = user.role === ROLES.CUSTOMER_ADMIN
    || user.role === ROLES.SUPER_ADMIN
    || Boolean(trip.turnDate)
    || result.ready;
  trip.status = isFinalClose ? TRIP_STATUS.CLOSED : TRIP_STATUS.PENDING_CLOSE;
  if (isFinalClose) trip.closedAt = getTripCloseDate(trip);
  await trip.save();
  return isFinalClose;
}

function normalizeTurnDateTripStatus(trip) {
  if (trip.status !== TRIP_STATUS.CLOSED && trip.turnDate) {
    trip.status = TRIP_STATUS.CLOSED;
    trip.closedAt = getTripCloseDate(trip);
    return true;
  }
  return false;
}

// POST /api/v1/trips/:tripId/close
async function closeTrip(req, res) {
  const trip = await getOpenTripOr404(req, res);
  if (!trip) return;

  const missingRouteFields = getMissingTripRouteFields(trip);
  if (missingRouteFields.length > 0) {
    return res.status(400).json({
      error: `Cannot close trip: ${missingRouteFields.join(', ')} ${missingRouteFields.length === 1 ? 'is' : 'are'} required. Update the trip details and try again.`,
    });
  }

  const isFinalClose = await finalizeTripClose(trip, req.user);
  res.json({
    trip,
    message: isFinalClose
      ? 'Trip closed successfully.'
      : 'Trip marked ready for customer close.',
  });
}

async function deleteTrip(req, res) {
  const trip = await Trip.findById(req.params.tripId);
  if (!trip) return res.status(404).json({ error: 'Trip not found' });

  if (req.user.role === ROLES.SUPER_ADMIN) {
    await trip.deleteOne();
    return res.json({ message: 'Trip deleted successfully' });
  }

  if (req.user.role === ROLES.CUSTOMER_ADMIN && String(trip.customer) === String(req.user.customer)) {
    await trip.deleteOne();
    return res.json({ message: 'Trip deleted successfully' });
  }

  return res.status(403).json({ error: 'Only customer admins and super admins can delete trip history' });
}

module.exports = {
  createTrip,
  listTripsForVehicle,
  getTrip,
  setLoadingDetails,
  deleteLoadingExpense,
  setUnloading,
  setTurnDetails,
  setUnloadingTurnDetails,
  deleteUnloadingTurnDetails,
  closeTrip,
  deleteTrip,
  normalizeTurnDateTripStatus,
};
