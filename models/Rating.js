const mongoose = require('mongoose');

const ratingSchema = new mongoose.Schema({
  driverId: { type: mongoose.Schema.Types.ObjectId, ref: 'Driver', required: true },
  passengerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Passenger', required: true },
  bookingId: { type: String, required: true },
  rating: { type: Number, required: true, min: 1, max: 5 },
  createdAt: { type: Date, default: Date.now },
});

module.exports = mongoose.model('Rating', ratingSchema);