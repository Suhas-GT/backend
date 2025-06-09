const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const Driver = require("../models/Driver");
const Passenger = require("../models/Passenger");
const Admin = require("../models/Admin");
const router = express.Router();

// Register Route
router.post("/register", async (req, res) => {
  const { name, email, password, userType, city, serviceType, mobileNumber, vehicleNo } = req.body;
  console.log("Register request:", JSON.stringify(req.body, null, 2));

  try {
    // Validate required fields for all user types
    if (!name || !email || !password || !userType) {
      return res.status(400).json({ success: false, message: "Name, email, password, and user type are required" });
    }

    // Validate mobileNumber for Driver and Passenger
    if (userType === "Driver" || userType === "Passenger") {
      if (!mobileNumber) {
        return res.status(400).json({ success: false, message: "Mobile number is required" });
      }
      // Validate mobile number format (10 digits)
      const mobileRegex = /^\d{10}$/;
      if (!mobileRegex.test(mobileNumber)) {
        return res.status(400).json({ success: false, message: "Please provide a valid 10-digit mobile number" });
      }
    }

    let user;
    if (userType === "Driver") {
      // Validate driver-specific fields
      if (!city || !serviceType || !vehicleNo) {
        return res.status(400).json({ success: false, message: "City, service type, and vehicle number are required for drivers" });
      }

      const existingDriver = await Driver.findOne({ email });
      if (existingDriver) {
        return res.status(400).json({ success: false, message: "Driver with this email already exists" });
      }

      const hashedPassword = await bcrypt.hash(password, 10);
      user = new Driver({
        name,
        email,
        password: hashedPassword,
        userType,
        city,
        serviceType,
        mobileNumber,
        vehicleNo,
      });
    } else if (userType === "Passenger") {
      const existingPassenger = await Passenger.findOne({ email });
      if (existingPassenger) {
        return res.status(400).json({ success: false, message: "Passenger with this email already exists" });
      }

      const hashedPassword = await bcrypt.hash(password, 10);
      user = new Passenger({
        name,
        email,
        password: hashedPassword,
        userType,
        mobileNumber, // Now required for passengers
      });
    } else if (userType === "Admin") {
      const existingAdmin = await Admin.findOne({ email });
      if (existingAdmin) {
        return res.status(400).json({ success: false, message: "Admin with this email already exists" });
      }

      const hashedPassword = await bcrypt.hash(password, 10);
      user = new Admin({
        name,
        email,
        password: hashedPassword,
        userType,
      });
    } else {
      return res.status(400).json({ success: false, message: "Invalid user type" });
    }

    await user.save();
    console.log(`${userType} registered:`, user);

    // Generate JWT token
    const token = jwt.sign(
      { id: user._id, userType },
      process.env.JWT_SECRET || "your_jwt_secret", // Use environment variable in production
      { expiresIn: "1h" }
    );

    // Return user data without password
    const userData = user.toObject();
    delete userData.password;

    res.status(201).json({
      success: true,
      message: `${userType} registered successfully`,
      token,
      user: userData,
    });
  } catch (error) {
    console.error("❌ Registration error:", error.message, error.stack);
    res.status(500).json({
      success: false,
      message: error.message || "Registration failed",
    });
  }
});

// Login Route
router.post("/login", async (req, res) => {
  // Check if req.body exists
  if (!req.body) {
    console.error("❌ Login error: Request body is missing");
    return res.status(400).json({
      success: false,
      message: "Request body is missing",
    });
  }

  const { email, password, userType } = req.body;
  console.log("Login request:", JSON.stringify(req.body, null, 2)); // Log the entire body for debugging

  try {
    if (!email || !password || !userType) {
      return res.status(400).json({
        success: false,
        message: "Email, password, and user type are required",
      });
    }

    let user;
    if (userType === "Driver") {
      user = await Driver.findOne({ email });
    } else if (userType === "Passenger") {
      user = await Passenger.findOne({ email });
    } else if (userType === "Admin") {
      user = await Admin.findOne({ email });
    } else {
      return res.status(400).json({
        success: false,
        message: "Invalid user type",
      });
    }

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Invalid credentials: User not found",
      });
    }

    console.log("User found:", JSON.stringify(user, null, 2)); // Log user before password comparison

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: "Invalid credentials: Incorrect password",
      });
    }

    // Generate JWT token
    const token = jwt.sign(
      { id: user._id, userType },
      process.env.JWT_SECRET || "your_jwt_secret",
      { expiresIn: "1h" }
    );

    // Return user data without password
    const userData = user.toObject();
    delete userData.password;
    console.log("Login response user data:", JSON.stringify(userData, null, 2)); // Log user data

    res.json({
      success: true,
      message: `${userType} logged in successfully`,
      token,
      user: userData,
    });
  } catch (error) {
    console.error("❌ Login error:", error.message, error.stack);
    res.status(500).json({
      success: false,
      message: error.message || "Login failed",
    });
  }
});

// Logout Route (Placeholder)
router.post("/logout", (req, res) => {
  console.log("Logout request received");
  res.json({
    success: true,
    message: "Logout successful",
  });
});

module.exports = router;