const mongoose = require('mongoose');

const vehicleHistorySchema = new mongoose.Schema(
  {
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true, index: true },
    vehicles: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Vehicle', required: true }],
    category: {
      type: String,
      enum: ['profile', 'document_reminders', 'maintenance', 'warranty', 'tyres'],
      required: true,
    },
    before: { type: mongoose.Schema.Types.Mixed, default: null },
    after: { type: mongoose.Schema.Types.Mixed, default: null },
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    eventDate: { type: Date, required: true, default: Date.now, index: true },
  },
  { timestamps: true }
);

vehicleHistorySchema.index({ vehicles: 1, eventDate: -1 });

module.exports = mongoose.model('VehicleHistory', vehicleHistorySchema);
