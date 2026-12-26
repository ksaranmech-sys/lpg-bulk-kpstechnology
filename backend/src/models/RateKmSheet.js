const mongoose = require('mongoose');

// Uploaded Rate KM table Excel files. `pending` is an upload awaiting "Update KM Table"; `applied` sheets
// take effect from `effectiveMonth` onwards, and a trip uses the sheet effective in its trip month.
// Earlier applied sheets stay in the archive. Sheets saved before `status` existed count as applied.
const rateKmSheetSchema = new mongoose.Schema(
  {
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true, index: true },
    status: { type: String, enum: ['pending', 'applied'], default: 'applied' },
    effectiveMonth: { type: String, default: null, match: /^\d{4}-(0[1-9]|1[0-2])$/ },
    appliedAt: { type: Date, default: null },
    fileName: { type: String, required: true, maxlength: 255 },
    file: { type: Buffer, required: true, select: false },
    // Parsed from the file on upload; this customer's KM table (Corporation stored as "<corp>-<state>").
    rows: {
      type: [{
        _id: false,
        loadingLocation: { type: String, required: true },
        unloadingLocation: { type: String, required: true },
        corporation: { type: String, required: true },
        km: { type: Number, required: true, min: 0 },
        id: { type: String },
      }],
      default: [],
    },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('RateKmSheet', rateKmSheetSchema);
