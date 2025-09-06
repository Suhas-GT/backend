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
app.use(cors({ origin: "*", methods: ["GET", "POST", "PUT"], allowedHeaders: ["Content-Type", "Authorization"] }));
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

// Import Mongoose Models
const Driver = require("./models/Driver");
const Feedback = require("./models/Feedback");
const Notification = require("./models/Notification");
const Rating = require("./models/Rating");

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

    const order = await razorpay.orders.create({
      amount,
      currency,
      receipt,
      notes,
    });
    console.log("Order created:", JSON.stringify(order, null, 2));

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
        contact: notes.customer_contact || "Not Provided",
      },
    });
    console.log("Payment link created:", JSON.stringify(paymentLink, null, 2));

    const query = `
      INSERT INTO bookings (
        order_id, receipt, user_email, customer_contact, from_city, to_city, seats,
        departure_time, total_fare, pickup_drop, status, pickup_location, drop_location, created_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NOW())
      RETURNING *
    `;
    const values = [
      order.id,
      receipt,
      notes.customer_email || "customer@example.com",
      notes.customer_contact || "Not Provided",
      notes.route?.split(" to ")[0] || "Unknown",
      notes.route?.split(" to ")[1] || "Unknown",
      notes.seats || "",
      notes.departure_time || "",
      parseFloat(notes.total_fare) || 0,
      notes.pickup_drop || "None",
      "pending",
      notes.pickup_location || null,
      notes.drop_location || null,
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
    const payment = await razorpay.payments.fetch(razorpay_payment_id);
    console.log("Fetched payment details:", JSON.stringify(payment, null, 2));
    const order_id = payment.notes?.order_id || req.query.razorpay_order_id;
    console.log("Payment notes.order_id:", payment.notes?.order_id, "payment.order_id:", payment.order_id);

    if (!order_id) {
      console.error("❌ No order_id found in payment notes or query");
      throw new Error("Order ID not found");
    }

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

// Verify Payment API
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

    const { route, seats, departure_time, total_fare, pickup_drop } = payment.notes || {};
    const query = `
      INSERT INTO bookings (order_id, payment_id, user_email, from_city, to_city, seats, departure_time, total_fare, pickup_drop, status, created_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW())
      ON CONFLICT (order_id) DO UPDATE
      SET payment_id = EXCLUDED.payment_id,
          status = EXCLUDED.status
      RETURNING *
    `;
    const values = [
      order_id,
      payment_id,
      payment.email || "customer@example.com",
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

// Assign Driver API
app.post("/api/assign-driver", async (req, res) => {
  const { bookingId, city, serviceType } = req.body;
  console.log("Assign driver request:", JSON.stringify({ bookingId, city, serviceType }, null, 2));

  try {
    if (!bookingId || !city || !serviceType) {
      return res.status(400).json({ success: false, message: "bookingId, city, and serviceType are required" });
    }

    const bookingQuery = "SELECT * FROM bookings WHERE payment_id = $1 AND status = $2";
    const bookingValues = [bookingId, "confirmed"];
    const bookingResult = await pool.query(bookingQuery, bookingValues);
    if (bookingResult.rows.length === 0) {
      return res.status(404).json({ success: false, message: `No confirmed booking found for payment_id ${bookingId}` });
    }

    const booking = bookingResult.rows[0];
    if (serviceType === "Pickup" && booking.pickup_driver_id) {
      return res.status(400).json({ success: false, message: "Pickup driver already assigned" });
    }
    if (serviceType === "Drop" && booking.drop_driver_id) {
      return res.status(400).json({ success: false, message: "Drop driver already assigned" });
    }

    // Format pickup_location and drop_location as strings (handle JSONB objects)
    let pickupLocationStr = "Not Specified";
    let dropLocationStr = "Not Specified";

    if (booking.pickup_location) {
      try {
        const pickup = booking.pickup_location; // JSONB returns object
        pickupLocationStr = pickup.name 
          ? `${pickup.name} (Lat: ${pickup.latitude}, Lng: ${pickup.longitude})`
          : `Lat: ${pickup.latitude}, Lng: ${pickup.longitude}`;
      } catch (e) {
        console.error("Error formatting pickup_location:", e.message);
        pickupLocationStr = JSON.stringify(booking.pickup_location); // Fallback
      }
    }

    if (booking.drop_location) {
      try {
        const drop = booking.drop_location; // JSONB returns object
        dropLocationStr = drop.name 
          ? `${drop.name} (Lat: ${drop.latitude}, Lng: ${drop.longitude})`
          : `Lat: ${drop.latitude}, Lng: ${drop.longitude}`;
      } catch (e) {
        console.error("Error formatting drop_location:", e.message);
        dropLocationStr = JSON.stringify(booking.drop_location); // Fallback
      }
    }

    const driver = await Driver.findOneAndUpdate(
      { city, serviceType: { $in: [serviceType, "Both"] }, available: true, currentBookingId: null },
      {
        available: false,
        currentBookingId: bookingId,
        passengerInfo: {
          name: booking.user_email.split('@')[0] || "Passenger",
          email: booking.user_email,
          contact: booking.customer_contact || "Not Provided",
          pickupLocation: pickupLocationStr,
          dropLocation: dropLocationStr,
          fromCity: booking.from_city,
          toCity: booking.to_city,
          seats: booking.seats,
          departureTime: booking.departure_time,
        },
      },
      { new: true }
    );

    if (!driver) {
      return res.status(404).json({ success: false, message: `No available drivers in ${city} for ${serviceType}` });
    }

    let updateQuery, updateValues;
    if (serviceType === "Pickup") {
      updateQuery = `UPDATE bookings SET pickup_driver_id = $1 WHERE payment_id = $2 RETURNING *`;
      updateValues = [driver._id.toString(), bookingId];
    } else if (serviceType === "Drop") {
      updateQuery = `UPDATE bookings SET drop_driver_id = $1 WHERE payment_id = $2 RETURNING *`;
      updateValues = [driver._id.toString(), bookingId];
    }

    const updateResult = await pool.query(updateQuery, updateValues);
    console.log("Booking updated with driver:", updateResult.rows[0]);

    res.json({
  success: true,
  driver: {
    _id: driver._id,
    name: driver.name,
    email: driver.email,
    city: driver.city,
    serviceType: driver.serviceType,
    mobileNumber: driver.mobileNumber,
    vehicleNo: driver.vehicleNo,
    passengerInfo: driver.passengerInfo,
    averageRating: driver.averageRating || 5, // Include rating
    ratingCount: driver.ratingCount || 0,    // Include rating count
  },
});
  } catch (error) {
    console.error("❌ Error assigning driver:", error.message, error.stack);
    res.status(500).json({ success: false, message: "Server error while assigning driver", error: error.message });
  }
});

// Fetch Bookings
app.get("/api/bookings/:email", async (req, res) => {
  const { email } = req.params;

  try {
    const query = `
      SELECT payment_id, user_email, from_city, to_city, pickup_drop, created_at, pickup_driver_id, drop_driver_id, status
      FROM bookings
      WHERE user_email = $1
      ORDER BY created_at DESC
    `;
    const values = [email];
    const result = await pool.query(query, values);

    const bookings = result.rows;

    for (let booking of bookings) {
      if (booking.pickup_driver_id) {
        const pickupDriver = await Driver.findById(booking.pickup_driver_id);
        booking.pickupDriver = pickupDriver ? {
          _id: pickupDriver._id,
          name: pickupDriver.name,
          email: pickupDriver.email,
          city: pickupDriver.city,
          serviceType: pickupDriver.serviceType,
          mobileNumber: pickupDriver.mobileNumber,
          vehicleNo: pickupDriver.vehicleNo,
          averageRating: pickupDriver.averageRating || 5,
          ratingCount: pickupDriver.ratingCount || 0,
        } : null;
      }
      if (booking.drop_driver_id) {
        const dropDriver = await Driver.findById(booking.drop_driver_id);
        booking.dropDriver = dropDriver ? {
          _id: dropDriver._id,
          name: dropDriver.name,
          email: dropDriver.email,
          city: dropDriver.city,
          serviceType: dropDriver.serviceType,
          mobileNumber: dropDriver.mobileNumber,
          vehicleNo: dropDriver.vehicleNo,
          averageRating: dropDriver.averageRating || 5,
          ratingCount: dropDriver.ratingCount || 0,
        } : null;
      }
    }

    res.json({
      success: true,
      bookings,
    });
  } catch (error) {
    console.error("❌ Error fetching bookings:", error.message, error.stack);
    res.status(500).json({
      success: false,
      message: "Failed to fetch bookings",
      error: error.message,
    });
  }
});

// New POST /api/bookings endpoint
// app.post('/api/bookings', async (req, res) => {
//   const { user_email, from_city, to_city, seats, pickup_drop, pickup_location, drop_location, departure_time } = req.body;

//   try {
//     if (!user_email || !from_city || !to_city || !seats || !departure_time) {
//       return res.status(400).json({ success: false, message: 'Missing required fields' });
//     }

//     // Validate seat availability
//     const bookedSeatsQuery = `
//       SELECT seats
//       FROM bookings
//       WHERE from_city = $1 AND to_city = $2 AND departure_time = $3 AND status != 'cancelled'
//     `;
//     const bookedSeatsValues = [from_city, to_city, departure_time];
//     const bookedSeatsResult = await pool.query(bookedSeatsQuery, bookedSeatsValues);
//     const bookedSeats = bookedSeatsResult.rows.flatMap(row => row.seats || []);

//     const requestedSeats = seats;
//     const alreadyBooked = requestedSeats.filter(seat => bookedSeats.includes(seat));
//     if (alreadyBooked.length > 0) {
//       return res.status(400).json({
//         success: false,
//         message: `Seats ${alreadyBooked.join(', ')} are already booked`,
//       });
//     }

//     const payment_id = `razorpay_payment_${Math.random().toString(36).substring(2, 15)}`;
//     const query = `
//       INSERT INTO bookings (payment_id, user_email, from_city, to_city, seats, pickup_drop, pickup_location, drop_location, departure_time, status)
//       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'confirmed')
//       RETURNING *
//     `;
//     const values = [
//       payment_id,
//       user_email,
//       from_city,
//       to_city,
//       seats,
//       pickup_drop || 'None',
//       pickup_location || null,
//       drop_location || null,
//       departure_time,
//     ];
//     const result = await pool.query(query, values);
//     console.log('Booking created:', result.rows[0]);

//     res.json({ success: true, booking: result.rows[0] });
//   } catch (error) {
//     console.error('Error creating booking:', error);
//     res.status(500).json({ success: false, message: 'Server error', error: error.message });
//   }
// });

// New /api/booked-seats endpoint
// app.post('/api/booked-seats', async (req, res) => {
//   const { from_city, to_city, departure_time } = req.body;

//   try {
//     if (!from_city || !to_city || !departure_time) {
//       return res.status(400).json({ success: false, message: 'Missing required fields' });
//     }

//     let timeOnly = departure_time;
//     if (departure_time.includes('T')){
//       timeOnly = new Date(departure_time).toISOString().split('T')[1].substring(0,8);
//     }

//     const query = `
//       SELECT seats
//       FROM bookings
//       WHERE from_city = $1 AND to_city = $2 AND to_char(departure_time, 'HH24:MI:SS') = $3 AND status != 'cancelled'
//     `;
//     const values = [from_city, to_city, timeOnly];
//     const result = await pool.query(query, values);

//     const bookedSeats = result.rows.flatMap(row => row.seats || []);
//     console.log('Fetched booked seats:', bookedSeats)
//     res.json({ success: true, bookedSeats });
//   } catch (error) {
//     console.error('Error fetching booked seats:', error);
//     res.status(500).json({ success: false, message: 'Server error', error: error.message });
//   }
// });

// Fetch Driver Scheduled Trips and Trip History
app.get("/api/driver/:email", async (req, res) => {
  const { email } = req.params;

  try {
    const driver = await Driver.findOne({ email: { $regex: new RegExp(`^${email}$`, 'i') } })
      .select("name email city serviceType available currentBookingId mobileNumber vehicleNo passengerInfo scheduledTrips tripHistory averageRating ratingCount")
      .lean();

    if (!driver) {
      console.log("Driver not found for email:", email);
      return res.status(404).json({
        success: false,
        message: "Driver not found",
      });
    }

    console.log("Driver data fetched from MongoDB:", {
      email,
      tripHistoryLength: driver.tripHistory?.length || 0,
      tripHistory: driver.tripHistory || [],
      scheduledTripsLength: driver.scheduledTrips?.length || 0,
    });

    const scheduledTrips = [];

    if (driver.currentBookingId) {
      const bookingQuery = "SELECT * FROM bookings WHERE payment_id = $1 AND status != $2";
      const bookingValues = [driver.currentBookingId, "completed"];
      const bookingResult = await pool.query(bookingQuery, bookingValues);
      if (bookingResult.rows.length > 0) {
        const booking = bookingResult.rows[0];
        scheduledTrips.push({
          bookingId: driver.currentBookingId,
          passengerInfo: driver.passengerInfo,
          fromCity: booking.from_city,
          toCity: booking.to_city,
          status: booking.status,
        });
      }
    }

    const tripHistory = driver.tripHistory || [];

    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');

    console.log("Driver data sent:", {
      email,
      tripHistoryLength: tripHistory.length,
      tripHistory,
      scheduledTripsLength: scheduledTrips.length,
    });

    res.json({
      success: true,
      driver: {
        _id: driver._id,
        name: driver.name,
        email: driver.email,
        city: driver.city,
        serviceType: driver.serviceType,
        mobileNumber: driver.mobileNumber,
        vehicleNo: driver.vehicleNo,
        scheduledTrips,
        tripHistory,
        averageRating: driver.averageRating || 5,
        ratingCount: driver.ratingCount || 0,
      },
    });
  } catch (error) {
    console.error("❌ Error fetching driver data:", error.message, error.stack);
    res.status(500).json({
      success: false,
      message: "Failed to fetch driver data",
      error: error.message,
    });
  }
});

// Update Driver Profile API
app.put("/api/driver/update", async (req, res) => {
  const { email, city, serviceType } = req.body;

  try {
    if (!email || !city || !serviceType) {
      return res.status(400).json({
        success: false,
        message: "email, city, and serviceType are required",
      });
    }

    const driver = await Driver.findOneAndUpdate(
      { email: { $regex: new RegExp(`^${email}$`, 'i') } },
      { city, serviceType },
      { new: true }
    );

    if (!driver) {
      return res.status(404).json({
        success: false,
        message: "Driver not found",
      });
    }

    res.json({
      success: true,
      driver: {
        _id: driver._id,
        name: driver.name,
        email: driver.email,
        city: driver.city,
        serviceType: driver.serviceType,
        mobileNumber: driver.mobileNumber,
        vehicleNo: driver.vehicleNo,
      },
    });
  } catch (error) {
    console.error("❌ Error updating driver profile:", error.message, error.stack);
    res.status(500).json({
      success: false,
      message: "Failed to update driver profile",
      error: error.message,
    });
  }
});

// Create Notification API
app.post("/api/notify-passenger", async (req, res) => {
  const { driverId, bookingId, message } = req.body;

  try {
    if (!driverId || !bookingId || !message) {
      return res.status(400).json({
        success: false,
        message: "driverId, bookingId, and message are required",
      });
    }

    const driver = await Driver.findById(driverId);
    if (!driver || driver.currentBookingId !== bookingId) {
      return res.status(404).json({
        success: false,
        message: "Driver or booking not found",
      });
    }

    const bookingQuery = "SELECT * FROM bookings WHERE payment_id = $1";
    const bookingValues = [bookingId];
    const bookingResult = await pool.query(bookingQuery, bookingValues);
    if (bookingResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Booking not found",
      });
    }

    const booking = bookingResult.rows[0];
    const passengerEmail = booking.user_email;

    const notification = new Notification({
      recipientEmail: passengerEmail,
      message,
      bookingId,
      driverId,
      driverName: driver.name,
      driverContact: driver.mobileNumber,
      driverCity: driver.city,
    });

    await notification.save();
    console.log("Notification created:", notification);

    res.json({
      success: true,
      message: "Notification sent to passenger",
    });
  } catch (error) {
    console.error("❌ Error sending notification:", error.message, error.stack);
    res.status(500).json({
      success: false,
      message: "Failed to send notification",
      error: error.message,
    });
  }
});

// Fetch Notifications API
app.get("/api/notifications/:email", async (req, res) => {
  const { email } = req.params;

  try {
    const notifications = await Notification.find({ recipientEmail: email })
      .sort({ createdAt: -1 })
      .limit(10);

    res.json({
      success: true,
      notifications,
    });
  } catch (error) {
    console.error("❌ Error fetching notifications:", error.message, error.stack);
    res.status(500).json({
      success: false,
      message: "Failed to fetch notifications",
      error: error.message,
    });
  }
});

// Finish Trip API
app.post("/api/finish-trip", async (req, res) => {
  const { driverId, bookingId, serviceType } = req.body;

  try {
    if (!driverId || !bookingId || !serviceType) {
      return res.status(400).json({
        success: false,
        message: "driverId, bookingId, and serviceType are required",
      });
    }

    const driver = await Driver.findById(driverId);
    if (!driver || driver.currentBookingId !== bookingId) {
      return res.status(404).json({
        success: false,
        message: "Driver or booking not found",
      });
    }

    const bookingQuery = "SELECT * FROM bookings WHERE payment_id = $1";
    const bookingValues = [bookingId];
    const bookingResult = await pool.query(bookingQuery, bookingValues);
    if (bookingResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Booking not found",
      });
    }

    const booking = bookingResult.rows[0];

    if (booking.status !== "confirmed") {
      return res.status(400).json({
        success: false,
        message: "Booking is not in confirmed status",
      });
    }

    const requiresPickup = booking.pickup_drop === "Both" || booking.pickup_drop === "Pickup";
    const requiresDrop = booking.pickup_drop === "Both" || booking.pickup_drop === "Drop";
    console.log("Booking pickup_drop:", booking.pickup_drop, "Requires:", { pickup: requiresPickup, drop: requiresDrop });

    // Determine the driver's role
    let driverRole = null;
    if (booking.pickup_driver_id === driver._id.toString() && (serviceType === "Pickup" || serviceType === "Both")) {
      driverRole = "Pickup";
    } else if (booking.drop_driver_id === driver._id.toString() && (serviceType === "Drop" || serviceType === "Both")) {
      driverRole = "Drop";
    } else {
      return res.status(400).json({
        success: false,
        message: `Driver not assigned as ${serviceType} driver or invalid serviceType`,
      });
    }

    let updateQuery, updateValues;
    if (driverRole === "Pickup") {
      updateQuery = `
        UPDATE bookings
        SET pickup_driver_id = NULL
        WHERE payment_id = $1
        RETURNING *
      `;
      updateValues = [bookingId];
    } else if (driverRole === "Drop") {
      updateQuery = `
        UPDATE bookings
        SET drop_driver_id = NULL
        WHERE payment_id = $1
        RETURNING *
      `;
      updateValues = [bookingId];
    }

    const updateResult = await pool.query(updateQuery, updateValues);
    const updatedBooking = updateResult.rows[0];
    console.log("Booking updated after driver ID cleared:", updatedBooking);

    // Add trip to driver's tripHistory
    const tripDetails = {
      bookingId: bookingId,
      fromCity: booking.from_city || "Unknown",
      toCity: booking.to_city || "Unknown",
      seats: booking.seats || "N/A",
      departureTime: booking.departure_time || "N/A",
      pickupLocation: booking.pickup_location ? JSON.stringify(booking.pickup_location) : "N/A",
      dropLocation: booking.drop_location ? JSON.stringify(booking.drop_location) : "N/A",
      passengerName: driver.passengerInfo?.name || "N/A",
      passengerEmail: driver.passengerInfo?.email || booking.user_email || "N/A",
      passengerContact: driver.passengerInfo?.contact || booking.customer_contact || "N/A",
      completedAt: new Date(),
      serviceType: driverRole, // Use determined role
    };

    const driverUpdate = await Driver.findByIdAndUpdate(
      driverId,
      {
        $push: { tripHistory: tripDetails },
        $set: { available: true, currentBookingId: null, passengerInfo: null },
      },
      { new: true, runValidators: true }
    );

    if (!driverUpdate) {
      throw new Error("Failed to update driver tripHistory");
    }

    console.log("Updated driver document:", {
      driverId: driverId,
      tripHistoryLength: driverUpdate.tripHistory.length,
      addedTrip: tripDetails,
    });

    // Send rating prompt notification
    const notification = new Notification({
      recipientEmail: booking.user_email,
      message: `Trip completed by ${driver.name}. Please rate your experience.`,
      bookingId,
      driverId,
      driverName: driver.name,
      driverContact: driver.mobileNumber,
      driverCity: driver.city,
      action: 'rateDriver',
    });

    await notification.save();
    console.log("Rating prompt notification created:", notification);

    if (requiresPickup && requiresDrop) {
      if (!updatedBooking.pickup_driver_id && !updatedBooking.drop_driver_id) {
        const statusQuery = `
          UPDATE bookings
          SET status = 'completed'
          WHERE payment_id = $1
          RETURNING *
        `;
        const statusValues = [bookingId];
        const statusResult = await pool.query(statusQuery, statusValues);
        console.log("Booking status updated to completed:", statusResult.rows[0]);
      } else {
        console.log("Trip still pending: waiting for other driver to finish");
      }
    } else {
      const statusQuery = `
        UPDATE bookings
        SET status = 'completed'
        WHERE payment_id = $1
        RETURNING *
      `;
      const statusValues = [bookingId];
      const statusResult = await pool.query(statusQuery, statusValues);
      console.log("Booking status updated to completed:", statusResult.rows[0]);
    }

    res.json({
      success: true,
      message: "Trip completed successfully",
    });
  } catch (error) {
    console.error("❌ Error finishing trip:", error.message, error.stack);
    res.status(500).json({
      success: false,
      message: "Failed to finish trip",
      error: error.message,
    });
  }
});

// Submit Rating API
app.post("/api/ratings/submit", async (req, res) => {
  const { driverId, passengerId, bookingId, rating } = req.body;

  try {
    if (!driverId || !passengerId || !bookingId || !rating) {
      return res.status(400).json({
        success: false,
        message: "driverId, passengerId, bookingId, and rating are required",
      });
    }

    if (rating < 1 || rating > 5) {
      return res.status(400).json({
        success: false,
        message: "Rating must be between 1 and 5",
      });
    }

    // Check if rating already exists for this booking and driver
    const existingRating = await Rating.findOne({ driverId, bookingId });
    if (existingRating) {
      return res.status(400).json({
        success: false,
        message: "You have already rated this driver for this trip",
      });
    }

    // Save rating
    const newRating = new Rating({
      driverId,
      passengerId,
      bookingId,
      rating,
    });
    await newRating.save();

    // Update driver's average rating
    const ratings = await Rating.find({ driverId });
    const totalRating = ratings.reduce((sum, r) => sum + r.rating, 0);
    const averageRating = ratings.length ? totalRating / ratings.length : 5;
    const ratingCount = ratings.length;

    await Driver.findByIdAndUpdate(driverId, {
      averageRating,
      ratingCount,
    });

    console.log("Driver rating updated:", { driverId, averageRating, ratingCount });

    res.json({
      success: true,
      message: "Rating submitted successfully",
      averageRating,
      ratingCount,
    });
  } catch (error) {
    console.error("❌ Error submitting rating:", error.message, error.stack);
    res.status(500).json({
      success: false,
      message: "Failed to submit rating",
      error: error.message,
    });
  }
});

// Feedback
app.post("/api/feedback", async (req, res) => {
  const { userId, userName, email, feedback } = req.body;

  try {
    if (!userId || !userName || !email || !feedback) {
      return res.status(400).json({
        success: false,
        message: "userId, userName, email, and feedback are required",
      });
    }

    const feedbackEntry = new Feedback({
      userId,
      userName,
      email,
      feedback,
    });

    const savedFeedback = await feedbackEntry.save();
    res.status(201).json({
      success: true,
      message: "Feedback submitted successfully",
      feedbackId: savedFeedback._id,
    });
  } catch (error) {
    console.error("❌ Error submitting feedback:", error.message, error.stack);
    res.status(500).json({
      success: false,
      message: "Failed to submit feedback",
      error: error.message,
    });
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