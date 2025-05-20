const crypto = require('crypto');

// Use the latest order_id and payment_id from your logs
const orderId = 'order_QXEW7zsCLWbJ1M'; // From your logs
const paymentId = "pay_QXEWlIZAi7dSTO"; // From your logs
const secret = 'B6O4YXVn96eZ1HQzVbv4BquV'; // Replace with your actual Razorpay test mode secret key
const receivedSignature = 'db63685f9118b6c3e8bb1cdb8bf387415469e050a00e5fbcad18c94bd2f857ee'; // From your logs

const generatedSignature = crypto
  .createHmac('sha256', secret)
  .update(`${orderId}|${paymentId}`)
  .digest('hex');

console.log('Generated signature:', generatedSignature);
console.log('Received signature:', receivedSignature);
console.log('Signatures match:', generatedSignature === receivedSignature);