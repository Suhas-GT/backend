const express = require("express");
const router = express.Router();
const pool = require("../db"); // PostgreSQL connection

/**
 * 🚀 Fetch all bus schedules
 */
router.get("/schedules", async (req, res) => {
    const { from_city, to_city } = req.query; // Route filter parameters

    try {
        let query = "SELECT id, from_city, to_city, service_type, via, departure_time FROM bus_schedules";
        let values = [];

        if (from_city && to_city) {
            query += " WHERE from_city = $1 AND to_city = $2";
            values = [from_city, to_city];
        }

        query += " ORDER BY departure_time;";

        const result = await pool.query(query, values);
        res.json(result.rows);
    } catch (error) {
        console.error("❌ Error fetching bus schedules:", error.message);
        res.status(500).json({ error: "Internal Server Error", details: error.message });
    }
});


/**
 * 🚀 Add a new bus schedule (Admin selects a route and adds details)
 */
router.post("/schedules", async (req, res) => {
    const { from_city, to_city, service_type, via, departure_time } = req.body;

    if (!from_city || !to_city || !service_type || !via || !departure_time) {
        return res.status(400).json({ error: "All fields are required!" });
    }

    try {
        const result = await pool.query(
            `INSERT INTO bus_schedules (from_city, to_city, service_type, via, departure_time) 
             VALUES ($1, $2, $3, $4, $5) RETURNING *;`,
            [from_city, to_city, service_type, via, departure_time]
        );

        res.status(201).json({ message: "Bus schedule added successfully", schedule: result.rows[0] });
    } catch (error) {
        console.error("❌ Error adding bus schedule:", error.message);
        res.status(500).json({ error: "Internal Server Error", details: error.message });
    }
});

/**
 * 🚀 Delete a bus schedule by ID
 */
router.delete("/schedules/:id", async (req, res) => {
    const { id } = req.params;

    try {
        const result = await pool.query(
            "DELETE FROM bus_schedules WHERE id = $1 RETURNING *",
            [id]
        );

        if (result.rowCount === 0) {
            return res.status(404).json({ error: "Bus schedule not found" });
        }

        // Reorder IDs after deletion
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

        // Reset sequence to avoid duplicate key issues
        await pool.query(`
            SELECT setval('bus_schedules_id_seq', (SELECT MAX(id) FROM bus_schedules));
        `);

        res.json({ message: "Bus schedule deleted and IDs reordered successfully" });
    } catch (error) {
        console.error("❌ Error deleting bus schedule:", error.message);
        res.status(500).json({ error: "Internal Server Error", details: error.message });
    }
});

module.exports = router;
