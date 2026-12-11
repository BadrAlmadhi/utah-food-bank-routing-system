
package com.utahfoodbank.services

import com.utahfoodbank.database.getClients
import com.utahfoodbank.database.importedDeliveryExists
import kotlinx.serialization.Serializable
import java.time.LocalDate

// One delivery selected for import
@Serializable
data class DeliveryImportItem(
    val clientId: Int,
    val deliveryDate: String,
    val deliveryWeek: Int

)

// Request containing scheduled deliveries
@Serializable
data class DeliveryImportRequest(
    val deliveries: List<DeliveryImportItem>
)

// Preview result for one delivery
@Serializable
data class DeliveryImportPreview(
    val clientId: Int,
    val clientName: String,
    val deliveryDate: String,
    val deliveryWeek : Int,
    val suggestedDriverId: Int?,
    val distanceKm: Double?,
    val importKey: String,
    val status: String
)

object DeliveryImportService {

    // Build a stable identifier for a scheduled delivery
    // This assumes one delivery per client per day.
    private fun createImportKey(
        clientId: Int,
        deliveryDate: String
    ): String {
        return "client:$clientId|date:$deliveryDate"
    }

    // Preview assignments without modifying the database
    fun previewImport(
        request: DeliveryImportRequest
    ): List<DeliveryImportPreview> {

        // Load existing clients
        val clients = getClients().associateBy { it.clientId }

        // Track duplicates within the uploaded batch
        val seenKeys = mutableSetOf<String>()

        // Reserve driver capacity while previewing the CSV.
        // Separate reservations by delivery date and driver.
        val reservedStops =
            mutableMapOf<String, MutableMap<Int, Int>>()

        return request.deliveries.map { item ->

            // Validate the scheduled date
            val date = try {
                LocalDate.parse(item.deliveryDate).toString()
            } catch (e: Exception) {
                null
            }

            val client = clients[item.clientId]

            // Retrieve the client's assigned service week from SQLite
            val expectedWeek = client?.deliveryWeek

            val importKey = if (date != null) {
                createImportKey(item.clientId, date)
            } else {
                ""
            }


            val status = when {

                // Check that the date is valid
                date == null ->
                    "INVALID_DATE"

                // Validate service week (1 through 5)
                item.deliveryWeek !in 1..5 ->
                    "INVALID_WEEK"

                // Check the client exists
                client == null ->
                    "CLIENT_NOT_FOUND"

                // Check whether the client has an assigned delivery week
                expectedWeek == null ->
                    "CLIENT_WEEK_NOT_SET"

                // Check whether the CSV week matches the client's week
                item.deliveryWeek != expectedWeek ->
                    "WEEK_MISMATCH"

                // Check if the delivery date is configured
                !DeliveryCalendarService.dateExists(date) ->
                    "DELIVERY_DATE_NOT_CONFIGURED"

                // Check whether the date belongs to the correct service week
                !DeliveryCalendarService.isValidDeliveryDate(
                    date,
                    item.deliveryWeek
                ) ->
                    "INVALID_DELIVERY_SCHEDULE"

                // Check duplicates in the uploaded CSV
                !seenKeys.add(importKey) ->
                    "DUPLICATE_IN_BATCH"

                // Check duplicates already in SQLite
                importedDeliveryExists(importKey) ->
                    "ALREADY_IMPORTED"

                else ->
                    "READY"
            }



            // Only suggest drivers for valid deliveries
            val suggestion = if (status == "READY" && date != null) {

                // Get the stops already reserved for this date
                val dateReservations = reservedStops.getOrPut(date) {
                    mutableMapOf()
                }

                // Find the nearest driver who still has capacity
                val result = DriverAssignmentService.suggestDriver(
                    clientId = item.clientId,
                    deliveryDate = date,
                    reservedStops = dateReservations
                )

                // Reserve one stop so the next CSV row
                // cannot use the same capacity
                if (result != null) {
                    val driverId = result.driverId

                    dateReservations[driverId] =
                        (dateReservations[driverId] ?: 0) + 1
                }

                result

            } else {
                null
            }


            DeliveryImportPreview(
                clientId = item.clientId,
                clientName = client?.clientName ?: "Unknown",
                deliveryDate = item.deliveryDate,
                deliveryWeek = item.deliveryWeek,
                suggestedDriverId = suggestion?.driverId,
                distanceKm = suggestion?.distanceKm,
                importKey = importKey,
                status = if (status == "READY" && suggestion == null) {
                    "NO_DRIVER_AVAILABLE"
                } else {
                    status
                }
            )
        }
    }
}

