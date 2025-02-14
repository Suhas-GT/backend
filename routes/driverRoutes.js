// routes/driverRoutes.js

const express = require("express");
const router = express.Router();
const Driver = require("../models/Driver"); // Assuming you have a Driver model

// Fetch all drivers
router.get("/drivers", async (req, res) => {
  try {
    const drivers = await Driver.find(); // Fetch drivers from MongoDB
    res.json(drivers); // Return the result as JSON
  } catch (error) {
    console.error("Error fetching drivers:", error);
    res.status(500).json({ error: "Failed to fetch drivers" }); // Handle errors gracefully
  }
});

// Delete a driver by ID
router.delete("/drivers/:id", async (req, res) => {
  const { id } = req.params;
  try {
    const driver = await Driver.findByIdAndDelete(id); // Delete driver from MongoDB
    if (!driver) {
      return res.status(404).json({ error: "Driver not found" });
    }
    res.json({ message: "Driver deleted successfully" });
  } catch (error) {
    console.error("Error deleting driver:", error);
    res.status(500).json({ error: "Failed to delete driver" });
  }
});

module.exports = router;
