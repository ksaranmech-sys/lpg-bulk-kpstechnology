const mongoose = require('mongoose');

const monthlyVerificationArchiveSchema = new mongoose.Schema(
  {
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true },
    month: { type: String, required: true, match: /^\d{4}-(0[1-9]|1[0-2])$/ },
    fileName: { type: String, required: true, maxlength: 180 },
    fileData: { type: Buffer, required: true, select: false },
    vehicleCount: { type: Number, required: true, min: 0 },
    generatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    generatedAt: { type: Date, required: true, default: Date.now },
    pdfLayoutVersion: { type: Number, min: 1, default: 1 },
  },
  { timestamps: true }
);

monthlyVerificationArchiveSchema.index({ customer: 1, month: 1 }, { unique: true });

module.exports = mongoose.model('MonthlyVerificationArchive', monthlyVerificationArchiveSchema);
