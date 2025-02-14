const mongoose = require('mongoose');

const DriverSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  userType: { type: String, default: 'Driver' },
});

module.exports = mongoose.model('Driver', DriverSchema);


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
