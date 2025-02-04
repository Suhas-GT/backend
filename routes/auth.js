const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const Driver = require('../models/Driver');
const Passenger = require('../models/Passenger');
const Admin = require('../models/Admin');

const router = express.Router();



// Logout Route (optional, mainly clears tokens if stored in a database or blacklist)
// Logout Route
router.post('/logout', async (req, res) => {
  try {
    // You can implement token revocation logic here if needed
    res.status(200).json({ message: 'Logged out successfully' });
  } catch (error) {
    console.error('Error during logout:', error);
    res.status(500).json({ error: 'Logout failed' });
  }
});


module.exports = router;




// Register Route
router.post('/register', async (req, res) => {
  const { name, email, password, userType } = req.body;

  console.log('Register request received:', req.body);

  try {
    // Determine which user model to use based on userType
    let UserModel;
    if (userType === 'Driver') {
      UserModel = Driver;
    } else if (userType === 'Passenger') {
      UserModel = Passenger;
    } else if (userType === 'Admin') {
      UserModel = Admin;
    } else {
      console.log('Invalid user type.');
      return res.status(400).json({ error: 'Invalid user type.' });
    }

    // Check if the user already exists
    const existingUser = await UserModel.findOne({ email });
    if (existingUser) {
      console.log('User already exists:', email);
      return res.status(400).json({ error: 'User already exists.' });
    }

    // Hash the password
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    // Create a new user
    const newUser = new UserModel({
      name,
      email,
      password: hashedPassword,
    });

    await newUser.save();

    console.log('User registered successfully');
    res.status(201).json({ message: 'User registered successfully.' });
  } catch (error) {
    console.error('Error during registration:', error);
    res.status(500).json({ error: 'Error registering user.' });
  }
});


// Login Route
router.post('/login', async (req, res) => {
  const { email, password, userType } = req.body;  // Removed name as it’s not needed for login

  console.log('Received login data:', req.body);

  try {
    let UserModel;

    // Determine which user model to use based on userType
    if (userType === 'Driver') {
      UserModel = Driver;
    } else if (userType === 'Passenger') {
      UserModel = Passenger;
    } else if (userType === 'Admin') {
      UserModel = Admin;
    } else {
      return res.status(400).json({ error: 'Invalid user type.' });
    }

    // Find user by email
    const user = await UserModel.findOne({ email });
    if (!user) {
      console.log('User does not exist for:', userType);
      return res.status(400).json({ error: 'User does not exist.' });
    }

    // Check password
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      console.log('Password mismatch for:', email);
      return res.status(400).json({ error: 'Invalid credentials.' });
    }

    // Generate JWT token
    const token = jwt.sign(
      { id: user._id, userType },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );

    console.log('Login successful for:', email);
    res.status(200).json({
      message: 'Login successful.',
      token,
      user: { name: user.name, email: user.email, userType },
    });
  } catch (error) {
    console.error('Error during login:', error);
    res.status(500).json({ error: 'Error logging in user.' });
  }
});


module.exports = router;
