
package com.utahfoodbank.database

import com.utahfoodbank.model.DriverCenter
import java.sql.DriverManager

// Uses the same database file as the existing backend.
// Run Ktor from the backend directory.
private const val DB_URL = "jdbc:sqlite:utahfoodbank.db"

// Create a connection with foreign-key enforcement enabled
private fun openDriverCenterConnection(): java.sql.Connection {
    val connection = DriverManager.getConnection(DB_URL)

    connection.createStatement().use { statement ->
        statement.execute("PRAGMA foreign_keys = ON")
        statement.execute("PRAGMA busy_timeout = 5000")
    }

    return connection
}

// Create our new table if it doesn't already exist
fun createDriverCentersTable() {
    openDriverCenterConnection().use { connection ->

        connection.createStatement().use { statement ->
            statement.executeUpdate(
                """
                CREATE TABLE IF NOT EXISTS driver_centers (
                    driverId INTEGER PRIMARY KEY,
                    latitude REAL NOT NULL,
                    longitude REAL NOT NULL,
                    FOREIGN KEY (driverId)
                        REFERENCES drivers(driverId)
                        ON DELETE CASCADE
                )
                """.trimIndent()
            )
        }
    }
}

// Retrieve all saved driver-center pins
fun getDriverCenters(): List<DriverCenter> {
    openDriverCenterConnection().use { connection ->

        connection.prepareStatement(
            """
            SELECT driverId, latitude, longitude
            FROM driver_centers
            ORDER BY driverId
            """.trimIndent()
        ).use { statement ->

            statement.executeQuery().use { results ->
                val centers = mutableListOf<DriverCenter>()

                while (results.next()) {
                    centers.add(
                        DriverCenter(
                            driverId = results.getInt("driverId"),
                            latitude = results.getDouble("latitude"),
                            longitude = results.getDouble("longitude")
                        )
                    )
                }

                return centers
            }
        }
    }
}

// Check whether a driver exists before saving
fun driverExists(driverId: Int): Boolean {
    openDriverCenterConnection().use { connection ->

        connection.prepareStatement(
            "SELECT 1 FROM drivers WHERE driverId = ?"
        ).use { statement ->

            statement.setInt(1, driverId)

            statement.executeQuery().use { results ->
                return results.next()
            }
        }
    }
}

// Insert a new pin or update an existing one
fun saveDriverCenter(
    driverId: Int,
    latitude: Double,
    longitude: Double
) {
    openDriverCenterConnection().use { connection ->

        connection.prepareStatement(
            """
            INSERT INTO driver_centers
                (driverId, latitude, longitude)
            VALUES (?, ?, ?)
            ON CONFLICT(driverId)
            DO UPDATE SET
                latitude = excluded.latitude,
                longitude = excluded.longitude
            """.trimIndent()
        ).use { statement ->

            statement.setInt(1, driverId)
            statement.setDouble(2, latitude)
            statement.setDouble(3, longitude)

            statement.executeUpdate()
        }
    }
}

// Delete a driver's center pin
fun deleteDriverCenter(driverId: Int): Int {
    openDriverCenterConnection().use { connection ->

        connection.prepareStatement(
            "DELETE FROM driver_centers WHERE driverId = ?"
        ).use { statement ->

            statement.setInt(1, driverId)
            return statement.executeUpdate()
        }
    }
}

