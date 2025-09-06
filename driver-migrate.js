const mongoose = require('mongoose');
const Driver = require('./models/Driver');

mongoose.connect('mongodb://localhost:27017/feeder-transit', {
  useNewUrlParser: true,
  useUnifiedTopology: true,
})
  .then(async () => {
    console.log('Connected to MongoDB');
    // Update all drivers to include averageRating and ratingCount
    await Driver.updateMany(
      { averageRating: { $exists: false } },
      { $set: { averageRating: 5, ratingCount: 0 } }
    );
    console.log('Driver documents updated');
    mongoose.disconnect();
  })
  .catch(err => {
    console.error('Migration error:', err);
    process.exit(1);
  });