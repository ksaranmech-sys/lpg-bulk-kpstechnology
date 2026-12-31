const mongoose = require('mongoose');

const tollRecordSchema = new mongoose.Schema(
  {
    date: { type: Date, required: true },
    amount: { type: Number, required: true, min: 0 },
    vehicleNumber: { type: String, trim: true, uppercase: true, default: null },
    tollRouteName: { type: String, trim: true, default: null },
    tollPlazaName: { type: String, trim: true, default: null },
  },
  { _id: false }
);

const tollUnparsedRowSchema = new mongoose.Schema(
  {
    lineNumber: { type: Number, required: true },
    text: { type: String, default: '' },
    reason: { type: String, default: '' },
  },
  { _id: false }
);

const tollChargeCalculationSchema = new mongoose.Schema(
  {
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true, index: true },
    vehicle: { type: mongoose.Schema.Types.ObjectId, ref: 'Vehicle', required: true },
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
    tollRecords: { type: [tollRecordSchema], default: [] },
    unparsedRows: { type: [tollUnparsedRowSchema], default: [] },
    tollRecordsParserVersion: { type: Number, default: 0 },
    fileHash: { type: String, default: null, index: true },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

tollChargeCalculationSchema.index({ vehicle: 1, month: 1, createdAt: -1 });
tollChargeCalculationSchema.index({ customer: 1, month: 1, createdAt: -1 });

module.exports = mongoose.model('TollChargeCalculation', tollChargeCalculationSchema);
