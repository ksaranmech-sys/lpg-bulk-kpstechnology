const mongoose = require('mongoose');
const { TRIP_STATUS } = require('../config/constants');

const photoSchema = new mongoose.Schema(
  {
    url: { type: String, required: true }, // returned by /api/v1/uploads (local disk or S3)
    gps: {
      lat: { type: Number },
      lng: { type: Number },
    },
  },
  { _id: false }
);

const advanceSchema = new mongoose.Schema(
  {
    amount: { type: Number, required: true, min: 0 },
    date: { type: Date, required: true },
  },
  { _id: false }
);

// One diesel fill event. `odometerKm` is optional per fill (spec: "KM optional"),
// but the FIRST fill of a trip and the fill that closes it must have odometerKm
// for the mileage math to work — this is enforced in tripCalculations.js, not
// at the schema level, so partial entries can still be saved from the field.
const dieselEntrySchema = new mongoose.Schema(
  {
    volumeLitres: { type: Number, required: true, min: 0 },
    ratePerLitre: { type: Number, required: true, min: 0 },
    amount: { type: Number, required: true, min: 0 }, // volumeLitres * ratePerLitre, computed
    paymentMethod: { type: String, enum: ['diesel_card', 'cash'], default: 'diesel_card' },
    loadingPointTankFill: { type: Boolean, default: false },
    odometerKm: { type: Number, default: null },
    filledAt: { type: Date, required: true, default: Date.now },
    gps: {
      lat: { type: Number },
      lng: { type: Number },
    },
    photo: photoSchema,
  },
  { timestamps: true }
);

const defEntrySchema = new mongoose.Schema(
  {
    volumeLitres: { type: Number, required: true, min: 0.01 },
    filledAt: { type: Date, required: true, default: Date.now },
    photo: photoSchema,
  },
  { timestamps: true }
);

const rtoEntrySchema = new mongoose.Schema(
  {
    amount: { type: Number, required: true, min: 0 },
    date: { type: Date, required: true },
    photo: photoSchema,
  },
  { timestamps: true }
);

const otherExpenseSchema = new mongoose.Schema(
  {
    description: { type: String, trim: true },
    amount: { type: Number, required: true, min: 0 },
    date: { type: Date, required: true },
    photo: photoSchema,
  },
  { timestamps: true }
);

const incomeAdjustmentSchema = new mongoose.Schema(
  {
    leg: { type: String, enum: ['load', 'divert'], required: true },
    incomeKmOverride: { type: Number, min: 0.01, default: null },
    incomeRateOverride: { type: Number, min: 0, default: null },
    tdsOverride: { type: Number, min: 0, default: null },
    shortageOverride: { type: Number, min: 0, default: null },
    recoveryExtra: { type: Number, default: 0 },
  },
  { _id: false }
);

const tripSchema = new mongoose.Schema(
  {
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true, index: true },
    // No separate single-field index here - the {vehicle:1, createdAt:1} and partial unique
    // indexes below already cover vehicle-scoped lookups (avoids a duplicate-index warning).
    vehicle: { type: mongoose.Schema.Types.ObjectId, ref: 'Vehicle', required: true },
    tripStatement: { type: mongoose.Schema.Types.ObjectId, ref: 'TripStatement', default: null, index: true },
    // Every statement whose rows have been applied to this trip, so re-running create-trips is a no-op.
    importedTripStatements: { type: [mongoose.Schema.Types.ObjectId], ref: 'TripStatement', default: [] },
    tripStatementName: { type: String, trim: true, maxlength: 255, default: '' },
    startOdometerKm: { type: Number, min: 0, default: null },

    driverAdvances: { type: [advanceSchema], default: [] },

    loadingLocation: { type: String, trim: true },
    loadingDate: { type: Date },
    loadingWeightTons: { type: Number, default: null, min: 0.01 },
    incomeAdjustments: { type: [incomeAdjustmentSchema], default: [] },
    loadingExpense: { type: Number, default: 0, min: 0 },
    parkingExpense: { type: Number, default: 0, min: 0 },
    parkingPhoto: photoSchema,
    turnExpense: { type: Number, default: 0, min: 0 },

    dieselEntries: { type: [dieselEntrySchema], default: [] },
    defEntries: { type: [defEntrySchema], default: [] },

    rtoEntries: { type: [rtoEntrySchema], default: [] },

    unloadingLocation: { type: String, trim: true },
    unloadingCorporation: { type: String, trim: true, maxlength: 100, default: null },
    unloadingWeightTons: { type: Number, default: null, min: 0.01 },
    unloadingDate: { type: Date },
    unloadingExpense: { type: Number, default: 0, min: 0 },
    // Manual fallback KM for the loading->unloading leg, used only when the route KM table
    // has no exact match for that leg.
    manualKm: { type: Number, default: null, min: 0 },
    // Per-trip round-trip KM override for the loading->unloading route, used in driver salary KM.
    tripKmOverride: { type: Number, default: null, min: 0 },
    // Manual fallback KM for the unloading->divertUnloading leg (divert case only), used only
    // when the route KM table has no exact match for that leg.
    manualKmDivert: { type: Number, default: null, min: 0 },
    // Manual fallback KM for the fillingOrder->unloading return leg, used
    // only when the route KM table has no exact match for that leg.
    manualKmReturn: { type: Number, default: null, min: 0 },
    isDiverted: { type: Boolean, default: false },
    divertUnloadingLocation: { type: String, trim: true, default: null },
    divertDate: { type: Date, default: null },

    turnNumber: { type: Number, min: 0 },
    turnDate: { type: Date },
    fillingOrderLocation: { type: String, trim: true },
    unTurnNumber: { type: Number, min: 0 },
    unTurnDate: { type: Date },

    otherExpenses: { type: [otherExpenseSchema], default: [] },

    status: { type: String, enum: Object.values(TRIP_STATUS), default: TRIP_STATUS.OPEN },

    // Set when the trip closes; diesel-derived settlement fields may remain null until the
    // next trip records its first fill.
    closedAt: { type: Date, default: null },
    nextTrip: { type: mongoose.Schema.Types.ObjectId, ref: 'Trip', default: null },

    settlement: {
      totalDieselLitres: { type: Number, default: null },
      totalDieselCost: { type: Number, default: null },
      totalKm: { type: Number, default: null },
      mileageKmPerLitre: { type: Number, default: null },
      totalExpense: { type: Number, default: null }, // everything except diesel
      totalAdvance: { type: Number, default: null },
      balance: { type: Number, default: null }, // advance - totalExpense (+ve = driver owes back, -ve = company owes driver)
      calculatedAt: { type: Date, default: null },
    },

    reportSentAt: { type: Date, default: null },
    reportSentTo: { type: String, default: null },

    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

tripSchema.index({ vehicle: 1, createdAt: 1 });

// Guards against the createTrip check-then-create race (two near-simultaneous requests both
// passing the "no open trip" check before either write commits) from ever producing two
// open/pending_close trips for the same vehicle at the database level.
tripSchema.index(
  { vehicle: 1 },
  { unique: true, partialFilterExpression: { status: { $in: ['open', 'pending_close'] } } }
);

module.exports = mongoose.model('Trip', tripSchema);
