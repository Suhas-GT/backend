const express = require("express");
const router = express.Router();
const pool = require("../db"); // PostgreSQL connection

/**
 * 🚀 Get all distinct cities for dropdowns
 * - `fromCities`: Unique source cities (`from_city`)
 * - `toCities`: Unique destination cities (`to_city`)
 */
router.get("/bus-schedules", async (req, res) => {
    try {
        const fromCitiesResult = await pool.query("SELECT DISTINCT from_city FROM bus_schedules ORDER BY from_city;");
        const toCitiesResult = await pool.query("SELECT DISTINCT to_city FROM bus_schedules ORDER BY to_city;");

        res.json({
            fromCities: fromCitiesResult.rows.map(row => row.from_city),
            toCities: toCitiesResult.rows.map(row => row.to_city)
        });
    } catch (error) {
        console.error("❌ Error fetching bus schedules:", error);
        res.status(500).json({ error: "Internal Server Error" });
    }
});

/**
 * 🚀 Get valid `to_city` options for a selected `from_city`
 */
router.get("/bus-schedules/filter", async (req, res) => {
    const { fromCity } = req.query;

    if (!fromCity) {
        return res.status(400).json({ error: "Missing fromCity parameter" });
    }

    try {
        const result = await pool.query(
            "SELECT DISTINCT to_city FROM bus_schedules WHERE from_city = $1 ORDER BY to_city;", 
            [fromCity]
        );

        res.json({ toCities: result.rows.map(row => row.to_city) });
    } catch (error) {
        console.error("❌ Error filtering destination cities:", error);
        res.status(500).json({ error: "Internal Server Error" });
    }
});

router.get("/bus-schedules/times", async (req, res) => {
    const { fromCity, toCity } = req.query;

    if (!fromCity || !toCity) {
        return res.status(400).json({ error: "Missing fromCity or toCity parameter" });
    }

    try {
        const result = await pool.query(
            "SELECT via, service_type, departure_time FROM bus_schedules WHERE from_city = $1 AND to_city = $2 ORDER BY departure_time;",
            [fromCity, toCity]
        );

        res.json({ buses: result.rows });
    } catch (error) {
        console.error("❌ Error fetching bus departure times:", error);
        res.status(500).json({ error: "Internal Server Error" });
    }
});


module.exports = router;
