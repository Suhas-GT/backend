const express = require('express');
const router = express.Router();
const Driver = require('../models/Driver');

// Fetch all drivers
router.get('/drivers', async (req, res) => {
  try {
    const drivers = await Driver.find();
    res.json(drivers);
  } catch (error) {
    console.error('Error fetching drivers:', error);
    res.status(500).json({ error: 'Failed to fetch drivers' });
  }
});

// Delete a driver by ID
router.delete('/drivers/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const driver = await Driver.findByIdAndDelete(id);
    if (!driver) {
      return res.status(404).json({ error: 'Driver not found' });
    }
    res.json({ message: 'Driver deleted successfully' });
  } catch (error) {
    console.error('Error deleting driver:', error);
    res.status(500).json({ error: 'Failed to delete driver' });
  }
});

// Update Driver Profile
router.put('/update-profile', async (req, res) => {
  const { email, city, serviceType } = req.body;

  console.log('Update profile request received:', req.body);

  try {
    if (!email || !city || !serviceType) {
      return res.status(400).json({ error: 'Email, city, and serviceType are required' });
    }

    const driver = await Driver.findOneAndUpdate(
      { email },
      { city, serviceType },
      { new: true }
    );

    if (!driver) {
      return res.status(404).json({ error: 'Driver not found' });
    }

    res.json({
      message: 'Profile updated successfully',
      driver: {
        name: driver.name,
        email: driver.email,
        city: driver.city,
        serviceType: driver.serviceType,
      },
    });
  } catch (error) {
    console.error('Error updating driver profile:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;