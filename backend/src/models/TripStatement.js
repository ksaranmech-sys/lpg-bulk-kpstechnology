const mongoose = require('mongoose');

const tripStatementSchema = new mongoose.Schema(
  {
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true, index: true },
    // Legacy statements may still carry a vehicle; new statements cover several vehicles per file.
    vehicle: { type: mongoose.Schema.Types.ObjectId, ref: 'Vehicle', default: null },
    month: { type: String, required: true, match: /^\d{4}-(0[1-9]|1[0-2])$/ },
    originalName: { type: String, required: true, maxlength: 255 },
    contentType: {
      type: String,
      enum: [
        'application/pdf',
        'application/vnd.ms-excel',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'text/csv',
      ],
      required: true,
    },
    fileData: { type: Buffer, required: true, select: false },
    fileHash: { type: String, default: null, index: true },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

tripStatementSchema.index({ customer: 1, month: 1, createdAt: -1 });

module.exports = mongoose.model('TripStatement', tripStatementSchema);
