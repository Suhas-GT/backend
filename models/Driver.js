const mongoose = require('mongoose');

const driverSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  userType: { type: String, required: true, enum: ['Driver'] },
  city: { type: String, required: true },
  serviceType: { type: String, required: true, enum: ['Pickup', 'Drop', 'Both'] },
  available: { type: Boolean, default: true },
  currentBookingId: { type: String, default: null },
  mobileNumber: { type: String, required: true, match: [/^\d{10}$/, 'Please enter a valid 10-digit mobile number'] },
  vehicleNo: { type: String, required: true, match: [/^[A-Z]{2}\d{2}[A-Z]{1,2}\d{4}$/, 'Please enter a valid vehicle number'] },
  passengerInfo: {
    type: {
      name: String,
      email: String,
      contact: String,
      pickupLocation: String,
      dropLocation: String,
      fromCity: String,
      toCity: String,
      seats: String,
      departureTime: String,
    },
    default: null,
  },
  tripHistory: [{
    bookingId: String,
    fromCity: String,
    toCity: String,
    seats: String,
    departureTime: String,
    pickupLocation: String,
    dropLocation: String,
    passengerName: String,
    passengerEmail: String,
    passengerContact: String,
    completedAt: Date,
    serviceType: String,
  }],
  averageRating: { type: Number, default: 5 }, // Default 5 stars
  ratingCount: { type: Number, default: 0 }, // Number of ratings received
});

module.exports = mongoose.model('Driver', driverSchema);