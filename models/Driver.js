const mongoose = require('mongoose');

const driverSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
  },
  email: {
    type: String,
    required: true,
    unique: true,
  },
  password: {
    type: String,
    required: true,
  },
  userType: {
    type: String,
    required: true,
    enum: ['Driver'], // Restrict to 'Driver' userType
  },
  city: {
    type: String,
    required: true,
  },
  serviceType: {
    type: String,
    required: true,
    enum: ['Pickup', 'Drop', 'Both'],
  },
  available: {
    type: Boolean,
    default: true,
  },
  currentBookingId: {
    type: String,
    default: null,
  },
  mobileNumber: { // New field
    type: String,
    required: true,
    match: [/^\d{10}$/, 'Please enter a valid 10-digit mobile number'], // Basic validation for 10-digit number
  },
  vehicleNo: { // New field
    type: String,
    required: true,
    match: [/^[A-Z]{2}\d{2}[A-Z]{1,2}\d{4}$/, 'Please enter a valid vehicle number (e.g., KA01AB1234)'], // Example format: KA01AB1234
  },
});

module.exports = mongoose.model('Driver', driverSchema);


// const { Pool } = require('pg');

// const pool = new Pool({
//   user: 'your_user',
//   host: 'localhost',
//   database: 'your_database',
//   password: 'your_password',
//   port: 5432,
// });

// const createTableQuery = `
//   CREATE TABLE IF NOT EXISTS drivers (
//     id SERIAL PRIMARY KEY,
//     name VARCHAR(255) NOT NULL,
//     email VARCHAR(255) UNIQUE NOT NULL
//   );
// `;

// pool.query(createTableQuery)
//   .then(() => console.log('Drivers table ready'))
//   .catch(err => console.error('Error creating table:', err));

// module.exports = pool;
