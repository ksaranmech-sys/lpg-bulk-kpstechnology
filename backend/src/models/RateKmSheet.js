const mongoose = require('mongoose');

// The uploaded Rate KM table Excel file of one customer. A customer keeps a single file: it can be
// downloaded or deleted, and a new one can be uploaded only after the current one is deleted.
const rateKmSheetSchema = new mongoose.Schema(
  {
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true, unique: true },
    fileName: { type: String, required: true, maxlength: 255 },
    file: { type: Buffer, required: true, select: false },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('RateKmSheet', rateKmSheetSchema);
