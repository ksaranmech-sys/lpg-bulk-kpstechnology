const mongoose = require('mongoose');

const vehicleDocumentSchema = new mongoose.Schema(
  {
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true, index: true },
    // Company documents belong to the customer account and are not tied to a vehicle.
    isCompanyDocument: { type: Boolean, default: false, index: true },
    vehicle: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Vehicle',
      default: null,
      index: true,
      required: function requiredForVehicleDocument() {
        return !this.isCompanyDocument;
      },
    },
    documentType: { type: String, required: true, trim: true, maxlength: 60 },
    documentLabel: { type: String, required: true, trim: true, maxlength: 120 },
    expiryDate: { type: Date, default: null },
    originalName: { type: String, required: true, maxlength: 255 },
    contentType: {
      type: String,
      enum: ['application/pdf', 'image/jpeg', 'image/png'],
      required: true,
    },
    fileData: { type: Buffer, required: true, select: false },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('VehicleDocument', vehicleDocumentSchema);
