const express = require("express");
const mongoose = require("mongoose");
const dotenv = require("dotenv");
const authRoutes = require("./routes/auth");
const busRoutes = require("./routes/busRoutes"); // Import busRoutes
const pool = require("./db"); // Import PostgreSQL connection

// Load environment variables
dotenv.config();

// Initialize the Express app
const app = express();

// Middleware to parse JSON
app.use(express.json());

// Connect to MongoDB (For Authentication)
const MONGO_URI = process.env.MONGO_URI || "mongodb://localhost:27017/feeder-transit";
mongoose
  .connect(MONGO_URI)
  .then(() => console.log("✅ Connected to MongoDB"))
  .catch((err) => console.error("❌ MongoDB Connection Error:", err));

// Test PostgreSQL Connection
pool.query("SELECT NOW()", (err, res) => {
  if (err) {
    console.error("❌ PostgreSQL Connection Error:", err);
  } else {
    console.log("✅ PostgreSQL Connected:", res.rows);
  }
});

// Mount Routes
app.use("/api/auth", authRoutes); // Authentication (MongoDB)
app.use("/api", busRoutes); // Bus Schedules (PostgreSQL)

// Start the server
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`🚀 Server running on http://0.0.0.0:${PORT}`);
});
