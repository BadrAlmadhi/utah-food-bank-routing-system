
package com.utahfoodbank.services

import com.utahfoodbank.database.getZipCenter
import com.utahfoodbank.database.getDriverCenters
import com.utahfoodbank.database.getClients
import com.utahfoodbank.database.getDrivers
import kotlinx.serialization.Serializable
import java.sql.DriverManager
import kotlin.math.*
import com.utahfoodbank.database.DatabaseConfig

@Serializable
data class DriverSuggestion(
    val clientId: Int,
    val clientName: String,
    val zipCode: String,
    val driverId: Int,
    val distanceKm: Double
)

object DriverAssignmentService {

    private val DB_URL = DatabaseConfig.url

    // Calculate distance between two geographic points
    private fun haversine(
        lat1: Double,
        lon1: Double,
        lat2: Double,
        lon2: Double
    ): Double {

        val earthRadius = 6371.0

        val latDifference = Math.toRadians(lat2 - lat1)
        val lonDifference = Math.toRadians(lon2 - lon1)

        val a =
            sin(latDifference / 2).pow(2) +
                    cos(Math.toRadians(lat1)) *
                    cos(Math.toRadians(lat2)) *
                    sin(lonDifference / 2).pow(2)

        val clampedA = a.coerceIn(0.0, 1.0)

        return 2 * earthRadius * asin(sqrt(clampedA))
    }

    // Count existing delivery stops for all drivers
    // on the requested delivery date
    private fun getScheduledStops(
        deliveryDate: String
    ): Map<Int, Int> {

        val counts = mutableMapOf<Int, Int>()

        DriverManager.getConnection(DB_URL).use { connection ->

            connection.prepareStatement(
                """
                SELECT
                    r.driverId,
                    COUNT(d.deliveryId) AS stop_count
                FROM routes r
                LEFT JOIN deliveries d
                    ON d.routeId = r.routeId
                WHERE r.deliveryDate = ?
                GROUP BY r.driverId
                """.trimIndent()
            ).use { statement ->

                statement.setString(1, deliveryDate)

                statement.executeQuery().use { results ->

                    while (results.next()) {

                        val driverId =
                            results.getInt("driverId")

                        val stopCount =
                            results.getInt("stop_count")

                        counts[driverId] = stopCount
                    }
                }
            }
        }

        return counts
    }

    // Preserve the original endpoint behavior.
    // This version is distance-only because no date
    // was provided.
    fun suggestDriver(clientId: Int): DriverSuggestion? {
        return suggestNearestDriver(
            clientId = clientId,
            deliveryDate = null,
            reservedStops = emptyMap()
        )
    }

    // NEW: Capacity-aware assignment used by CSV imports
    fun suggestDriver(
        clientId: Int,
        deliveryDate: String,
        reservedStops: Map<Int, Int> = emptyMap()
    ): DriverSuggestion? {

        return suggestNearestDriver(
            clientId = clientId,
            deliveryDate = deliveryDate,
            reservedStops = reservedStops
        )
    }

    private fun suggestNearestDriver(
        clientId: Int,
        deliveryDate: String?,
        reservedStops: Map<Int, Int>
    ): DriverSuggestion? {

        // 1. Find client
        val client = getClients().find {
            it.clientId == clientId
        } ?: return null

        // 2. Find ZIP-code geographic center
        val zip = getZipCenter(
            client.clientZipCode.trim()
        ) ?: return null

        // 3. Load drivers and their configured capacity
        val drivers = getDrivers().associateBy {
            it.driverId
        }

        // 4. Load driver region centers
        val driverCenters = getDriverCenters()

        if (driverCenters.isEmpty()) {
            return null
        }

        // 5. Count existing stops for the requested date
        val scheduledStops = if (deliveryDate != null) {
            getScheduledStops(deliveryDate)
        } else {
            emptyMap()
        }

        // 6. Consider only drivers with available capacity
        val availableCenters = driverCenters.filter { center ->

            val driver = drivers[center.driverId]
                ?: return@filter false

            if (deliveryDate == null) {
                return@filter true
            }

            val existing =
                scheduledStops[center.driverId] ?: 0

            val reserved =
                reservedStops[center.driverId] ?: 0

            val totalStops = existing + reserved

            totalStops < driver.maxStops
        }

        if (availableCenters.isEmpty()) {
            return null
        }

        // 7. Find the nearest available driver
        val nearest = availableCenters
            .map { center ->

                val distance = haversine(
                    zip.latitude,
                    zip.longitude,
                    center.latitude,
                    center.longitude
                )

                center to distance
            }
            .minWithOrNull(
                compareBy<Pair<com.utahfoodbank.model.DriverCenter, Double>> {
                    it.second
                }.thenBy {
                    it.first.driverId
                }
            ) ?: return null

        // 8. Return suggestion
        return DriverSuggestion(
            clientId = client.clientId,
            clientName = client.clientName,
            zipCode = client.clientZipCode,
            driverId = nearest.first.driverId,
            distanceKm = nearest.second
        )
    }
}


