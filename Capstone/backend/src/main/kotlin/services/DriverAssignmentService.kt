
package com.utahfoodbank.services

import com.utahfoodbank.database.getZipCenter
import com.utahfoodbank.database.getDriverCenters
import com.utahfoodbank.database.getClients
import kotlinx.serialization.Serializable

import kotlin.math.*

@Serializable
data class DriverSuggestion(
    val clientId: Int,
    val clientName: String,
    val zipCode: String,
    val driverId: Int,
    val distanceKm: Double
)

object DriverAssignmentService {

    // Calculate great-circle distance in kilometers
    // between two geographic coordinates.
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

    // Suggest the nearest driver for one client
    fun suggestDriver(clientId: Int): DriverSuggestion? {

        // 1. Find the client in SQLite
        val client = getClients().find {
            it.clientId == clientId
        } ?: return null

        // 2. Find geographic coordinates for their ZIP
        val zip = getZipCenter(
            client.clientZipCode.trim()
        ) ?: return null

        // 3. Get driver centers placed by the administrator
        val driverCenters = getDriverCenters()

        if (driverCenters.isEmpty()) {
            return null
        }

        // 4. Calculate distance to every driver center
        val nearest = driverCenters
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

        // 5. Return the suggested driver and distance
        return DriverSuggestion(
            clientId = client.clientId,
            clientName = client.clientName,
            zipCode = client.clientZipCode,
            driverId = nearest.first.driverId,
            distanceKm = nearest.second
        )
    }
}

