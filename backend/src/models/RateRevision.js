const mongoose = require('mongoose');

// An uploaded Rate Management sheet of one customer. `pending` is the uploaded file awaiting
// "Update Rate"; `applied` revisions take effect from `effectiveMonth` (the month they were applied)
// onwards and are never edited, which keeps the rate history. Only that customer's trips use them.
// Revisions saved before customers had their own rates have no `customer` and are ignored.
const rateRevisionSchema = new mongoose.Schema(
  {
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', index: true },
    status: { type: String, enum: ['pending', 'applied'], required: true, index: true },
    fileName: { type: String, required: true, maxlength: 255 },
    // Original Excel bytes, so the file can be downloaded later. Revisions uploaded before this was
    // stored have hasFile false.
    file: { type: Buffer, select: false },
    hasFile: { type: Boolean, default: false },
    entries: {
      type: [{
        _id: false,
        tableId: { type: String, required: true },
        rowKey: { type: String, required: true },
        value: { type: Number, required: true, min: 0 },
      }],
      default: [],
    },
    effectiveMonth: { type: String, default: null, match: /^\d{4}-(0[1-9]|1[0-2])$/ },
    appliedAt: { type: Date, default: null },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('RateRevision', rateRevisionSchema);
