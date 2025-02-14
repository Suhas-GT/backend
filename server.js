const express = require("express");
const mongoose = require("mongoose");
const dotenv = require("dotenv");
const cors = require("cors");
const pool = require("./db"); // PostgreSQL connection
const authRoutes = require("./routes/auth");
const busRoutes = require("./routes/busRoutes"); // Passenger Routes
const adminBusRoutes = require("./routes/adminBusRoutes"); // Admin Bus Routes
const driverRoutes = require("./routes/driverRoutes"); // MongoDB Driver Management
const adminBusSchedules = require("./routes/adminBusSchedules"); // ✅ Import admin schedules route

// Load environment variables
dotenv.config();

// Initialize Express app
const app = express();

// Middleware
app.use(cors());
app.use(express.json());

// Connect to MongoDB (For Drivers & Authentication)
const MONGO_URI = process.env.MONGO_URI || "mongodb://localhost:27017/feeder-transit";
mongoose
  .connect(MONGO_URI, { useNewUrlParser: true, useUnifiedTopology: true })
  .then(() => console.log("✅ Connected to MongoDB"))
  .catch((err) => {
    console.error("❌ MongoDB Connection Error:", err.message);
    process.exit(1);
  });

// Connect to PostgreSQL
pool.query("SELECT NOW()", (err, res) => {
  if (err) {
    console.error("❌ PostgreSQL Connection Error:", err.message);
    process.exit(1);
  } else {
    console.log("✅ PostgreSQL Connected:", res.rows);
  }
});

// Mount Routes
app.use("/api/auth", authRoutes);
app.use("/api", busRoutes); // Passenger Dashboard Routes
app.use("/api/admin", adminBusRoutes); // ✅ Correctly Mounting Admin Bus Routes
app.use("/api/admin", driverRoutes); // MongoDB Routes
app.use("/api/admin", adminBusSchedules); // ✅ Add admin schedule management

// Handle Undefined Routes
app.use((req, res) => {
  res.status(404).json({ error: "API endpoint not found" });
});

// Start the server
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`🚀 Server running on http://localhost:${PORT}`);
});
