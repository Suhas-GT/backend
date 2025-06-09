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
});

module.exports = mongoose.model('Notification', notificationSchema);