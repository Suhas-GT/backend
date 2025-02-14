const express = require("express");
const router = express.Router();
const pool = require("../db"); // PostgreSQL connection

/**
 * 🚀 Fetch all distinct bus routes (Start & End Points)
 */
router.get("/routes", async (req, res) => {  
    try {
        const result = await pool.query(
            "SELECT DISTINCT from_city, to_city FROM bus_schedules ORDER BY from_city, to_city"
        );
        res.json(result.rows);
    } catch (error) {
        console.error("❌ Error fetching bus routes:", error);
        res.status(500).json({ error: "Internal Server Error" });
    }
});

/**
 * 🚀 Add a new bus route
 */
router.post("/routes", async (req, res) => {
    const { from_city, to_city } = req.body;

    if (!from_city || !to_city) {
        return res.status(400).json({ error: "Both start and end points are required" });
    }

    try {
        await pool.query(
            "INSERT INTO bus_schedules (from_city, to_city, service_type, via, departure_time) VALUES ($1, $2, '', '', '2025-01-01 00:00:00')",
            [from_city, to_city]
        );

        res.status(201).json({ message: "Bus route added successfully" });
    } catch (error) {
        console.error("❌ Error adding bus route:", error.message);
        res.status(500).json({ error: "Internal Server Error", details: error.message });
    }
});

  


/**
 * 🚀 Delete a bus route
 */
router.delete("/routes/:from_city/:to_city", async (req, res) => {
    const { from_city, to_city } = req.params;

    try {
        // 1️⃣ Delete the route
        const result = await pool.query(
            "DELETE FROM bus_schedules WHERE from_city = $1 AND to_city = $2 RETURNING id",
            [from_city, to_city]
        );

        if (result.rowCount === 0) {
            return res.status(404).json({ error: "Bus route not found" });
        }

        // 2️⃣ Reorder IDs after deletion
        await pool.query(`
            WITH Reordered AS (
                SELECT id, ROW_NUMBER() OVER (ORDER BY id) AS new_id
                FROM bus_schedules
            )
            UPDATE bus_schedules
            SET id = new_id
            FROM Reordered
            WHERE bus_schedules.id = Reordered.id;
        `);

        // 3️⃣ Reset the ID sequence
        await pool.query(`
            SELECT setval('bus_schedules_id_seq', (SELECT MAX(id) FROM bus_schedules));
        `);

        res.json({ message: "Bus route deleted and IDs reordered successfully" });
    } catch (error) {
        console.error("❌ Error deleting bus route:", error.message);
        res.status(500).json({ error: "Internal Server Error", details: error.message });
    }
});


module.exports = router;
