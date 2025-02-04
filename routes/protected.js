//protected.js
const express = require('express');
const authenticateToken = require('../middleware/authenticateToken');

const router = express.Router();

// Protected route
router.get('/', authenticateToken, (req, res) => {
  res.json({ message: 'This is protected data.', user: req.user });
});

module.exports = router;
