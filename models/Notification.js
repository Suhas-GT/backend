const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema({
  recipientEmail: {
    type: String,
    required: true,
  },
  message: {
    type: String,
    required: true,
  },
  bookingId: {
    type: String,
    required: true,
  },
  driverId: {
    type: String,
    required: true,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
  driverName: { type: String, required: true },
  driverContact: { type: String, required: true },
  driverCity: { type: String, required: true },
  action: { type: String, default: null }, // New optional field
});

module.exports = mongoose.model('Notification', notificationSchema);