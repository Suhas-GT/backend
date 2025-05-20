const express = require("express");
const mongoose = require("mongoose");
const dotenv = require("dotenv");
const cors = require("cors");
const pool = require("./db");
const authRoutes = require("./routes/auth");
const busRoutes = require("./routes/busRoutes");
const adminBusRoutes = require("./routes/adminBusRoutes");
const driverRoutes = require("./routes/driverRoutes");
const adminBusSchedules = require("./routes/adminBusSchedules");
const Razorpay = require("razorpay");
const crypto = require("crypto");

dotenv.config();
const app = express();

// CORS setup
app.use(cors({ origin: "*", methods: ["GET", "POST"], allowedHeaders: ["Content-Type", "Authorization"] }));
app.use(express.json());

// MongoDB Connection
mongoose.connect(process.env.MONGO_URI || "mongodb://localhost:27017/feeder-transit", {
  useNewUrlParser: true,
  useUnifiedTopology: true,
})
  .then(() => console.log("✅ MongoDB Connected"))
  .catch((err) => {
    console.error("❌ MongoDB Connection Error:", err.message);
    process.exit(1);
  });

// PostgreSQL Connection
pool.query("SELECT NOW()", (err, res) => {
  if (err) {
    console.error("❌ PostgreSQL Connection Error:", err.message);
    process.exit(1);
  } else {
    console.log("✅ PostgreSQL Connected:", res.rows);
  }
});

pool.on("error", (err) => {
  console.error("❌ PostgreSQL Error:", err.message);
  process.exit(1);
});

// Initialize Razorpay
const razorpay = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID,
  key_secret: process.env.RAZORPAY_KEY_SECRET,
});

// Create Razorpay Order and Payment Link API
app.post("/api/create-order", async (req, res) => {
  try {
    const { amount, currency, receipt, notes } = req.body;
    console.log("Creating order with:", JSON.stringify({ amount, currency, receipt, notes }, null, 2));

    if (!amount || !currency || !receipt) {
      return res.status(400).json({
        success: false,
        message: "Amount, currency, and receipt are required",
      });
    }

    // Check for existing order with the same receipt to prevent duplicates
    const existingOrder = await pool.query(
      "SELECT order_id FROM bookings WHERE receipt = $1",
      [receipt]
    );
    if (existingOrder.rows.length > 0) {
      return res.status(400).json({
        success: false,
        message: `Order already exists for receipt ${receipt}`,
      });
    }

    // Create Razorpay Order
    const order = await razorpay.orders.create({
      amount,
      currency,
      receipt,
      notes,
    });
    console.log("Order created:", JSON.stringify(order, null, 2));

    // Create Razorpay Payment Link
    const paymentLink = await razorpay.paymentLink.create({
      amount,
      currency,
      description: `Ticket: ${notes.route}, Seats: ${notes.seats}, Time: ${notes.departure_time}, Fare: ₹${parseFloat(notes.total_fare)}`,
      callback_url: "http://major-exactly-stallion.ngrok-free.app/api/payment-callback",
      callback_method: "get",
      notes: { order_id: order.id, ...notes },
      customer: {
        name: notes.customer_name || "Customer Name",
        email: notes.customer_email || "customer@example.com",
        contact: notes.customer_contact || "+919876543210",
      },
    });
    console.log("Payment link created:", JSON.stringify(paymentLink, null, 2));

    // Store order in bookings table (pending status)
    const query = `
      INSERT INTO bookings (order_id, receipt, from_city, to_city, seats, departure_time, total_fare, pickup_drop, status)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      RETURNING *
    `;
    const values = [
      order.id,
      receipt,
      notes.route?.split(" to ")[0] || "Unknown",
      notes.route?.split(" to ")[1] || "Unknown",
      notes.seats || "",
      notes.departure_time || "",
      parseFloat(notes.total_fare) || 0,
      notes.pickup_drop || "None",
      "pending",
    ];
    const bookingResult = await pool.query(query, values);
    console.log("Booking stored (pending):", bookingResult.rows[0]);

    res.json({
      success: true,
      order: {
        id: order.id,
        amount: order.amount,
        currency: order.currency,
      },
      payment_link: paymentLink.short_url,
    });
  } catch (error) {
    console.error("❌ Order creation failed:", JSON.stringify(error, null, 2));
    res.status(500).json({
      success: false,
      message: error.message || "Failed to create order",
      error: error.error?.description || error.reason || "Unknown error",
    });
  }
});

// Payment Callback
app.get("/api/payment-callback", async (req, res) => {
  const { razorpay_payment_id, razorpay_payment_link_id, razorpay_payment_link_status } = req.query;
  console.log("Payment callback received:", JSON.stringify(req.query, null, 2));

  try {
    // Fetch payment details
    const payment = await razorpay.payments.fetch(razorpay_payment_id);
    console.log("Fetched payment details:", JSON.stringify(payment, null, 2));
    const order_id = payment.notes?.order_id || req.query.razorpay_order_id;
    console.log("Payment notes.order_id:", payment.notes?.order_id, "payment.order_id:", payment.order_id);

    if (!order_id) {
      console.error("❌ No order_id found in payment notes or query");
      throw new Error("Order ID not found");
    }

    // Update booking status if payment is captured
    if (payment.status === "captured") {
      const query = `
        UPDATE bookings
        SET payment_id = $1, status = $2
        WHERE order_id = $3
        RETURNING *
      `;
      const values = [razorpay_payment_id, "confirmed", order_id];
      const result = await pool.query(query, values);
      console.log("Booking updated in callback:", result.rows[0]);
    } else {
      console.log("⚠ Payment not captured, status:", payment.status);
    }

    // Redirect to app with payment details (no signature verification in test mode)
    const redirectUrl = `myapp://payment-callback?razorpay_payment_id=${razorpay_payment_id}&razorpay_order_id=${order_id}&status=${
      payment.status === "captured" ? "success" : "failed"
    }${payment.status !== "captured" ? "&message=Payment%20not%20captured" : ""}`;
    console.log("Redirecting to:", redirectUrl);
    res.redirect(redirectUrl);
  } catch (error) {
    console.error("❌ Payment callback error:", error.message, error.stack);
    res.status(500).send(`
      <html>
        <body style="font-family: Arial, sans-serif; text-align: center; padding: 20px;">
          <h1>Payment Error</h1>
          <p>Failed to process payment: ${error.message}</p>
        </body>
      </html>
    `);
  }
});

// Verify Payment API (kept for reference, not used in test mode)
app.post("/api/verify-payment", async (req, res) => {
  try {
    let { order_id, payment_id, signature } = req.body;
    console.log("Verify payment request:", JSON.stringify({ order_id, payment_id, signature }, null, 2));

    if (!payment_id || !signature) {
      return res.status(400).json({
        success: false,
        message: "Missing required parameters",
      });
    }

    // Fetch payment details
    const payment = await razorpay.payments.fetch(payment_id);
    console.log("Payment details:", JSON.stringify(payment, null, 2));
    order_id = payment.notes?.order_id || order_id;
    console.log("Verification order_id:", order_id, "payment_id:", payment_id);

    if (!order_id) {
      return res.status(400).json({
        success: false,
        message: "Could not retrieve order ID",
      });
    }

    // Check if booking already confirmed
    const existingBooking = await pool.query(
      "SELECT * FROM bookings WHERE order_id = $1 AND status = $2",
      [order_id, "confirmed"]
    );
    if (existingBooking.rows.length > 0) {
      console.log("Booking already confirmed:", existingBooking.rows[0]);
      return res.json({
        success: true,
        status: payment.status,
        booking: existingBooking.rows[0],
        payment,
      });
    }

    // Verify signature
    const generatedSignature = crypto
      .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
      .update(`${order_id}|${payment_id}`)
      .digest("hex");
    console.log("Generated signature:", generatedSignature, "Received signature:", signature);

    if (generatedSignature !== signature) {
      return res.status(400).json({
        success: false,
        message: "Invalid signature",
      });
    }

    // Store or update booking details in PostgreSQL
    const { route, seats, departure_time, total_fare, pickup_drop } = payment.notes || {};
    const query = `
      INSERT INTO bookings (order_id, payment_id, from_city, to_city, seats, departure_time, total_fare, pickup_drop, status)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      ON CONFLICT (order_id) DO UPDATE
      SET payment_id = EXCLUDED.payment_id,
          status = EXCLUDED.status
      RETURNING *
    `;
    const values = [
      order_id,
      payment_id,
      route?.split(" to ")[0] || "Unknown",
      route?.split(" to ")[1] || "Unknown",
      seats || "",
      departure_time || "",
      parseFloat(total_fare) || 0,
      pickup_drop || "None",
      payment.status === "captured" ? "confirmed" : payment.status,
    ];

    const result = await pool.query(query, values);
    console.log("Booking stored:", result.rows[0]);

    res.json({
      success: true,
      status: payment.status,
      booking: result.rows[0],
      payment,
    });
  } catch (error) {
    console.error("❌ Payment verification failed:", error);
    res.status(500).json({
      success: false,
      message: "Payment verification failed",
      error: error.message,
    });
  }
});

// Razorpay Webhook
app.post("/api/payment/webhook", express.json(), async (req, res) => {
  try {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
    const signature = req.headers["x-razorpay-signature"];
    const generatedSignature = crypto
      .createHmac("sha256", secret)
      .update(JSON.stringify(req.body))
      .digest("hex");

    if (generatedSignature !== signature) {
      console.error("❌ Invalid webhook signature");
      return res.status(400).json({ success: false, message: "Invalid signature" });
    }

    if (req.body.event === "payment.captured") {
      const { order_id, id: payment_id, notes } = req.body.payload.payment.entity;
      const booking_order_id = notes.order_id || order_id;
      console.log("Webhook order_id:", booking_order_id, "payment_id:", payment_id);

      // Update booking status in database
      const query = `
        UPDATE bookings
        SET status = $1, payment_id = $2
        WHERE order_id = $3
        RETURNING *
      `;
      const values = ["confirmed", payment_id, booking_order_id];
      const result = await pool.query(query, values);
      console.log("Booking updated via webhook:", result.rows[0]);
    } else {
      console.log("⚠ Unhandled event:", req.body.event);
    }

    res.status(200).json({ success: true, message: "Webhook received" });
  } catch (error) {
    console.error("❌ Webhook error:", error);
    res.status(500).json({ success: false, message: "Webhook processing failed" });
  }
});

// Test route
app.get("/api/test-order", async (req, res) => {
  const testOrder = await razorpay.orders.create({
    amount: 1000,
    currency: "INR",
    receipt: `test_${Date.now()}`,
  });
  res.json(testOrder);
});

// Mount Routes
app.use("/api/auth", authRoutes);
app.use("/api", busRoutes);
app.use("/api/admin", adminBusRoutes);
app.use("/api/admin", driverRoutes);
app.use("/api/admin", adminBusSchedules);

// Handle Undefined Routes
app.use((req, res) => res.status(404).json({ error: "API endpoint not found" }));

// Start Server
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`🚀 Server running on http://localhost:${PORT}`));