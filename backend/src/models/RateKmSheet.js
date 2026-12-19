const mongoose = require('mongoose');

// Uploaded Rate KM table Excel files. A customer can keep several files; each can be downloaded or deleted,
// and the rows of all of them together form that customer's KM table.
const rateKmSheetSchema = new mongoose.Schema(
  {
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true, index: true },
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
