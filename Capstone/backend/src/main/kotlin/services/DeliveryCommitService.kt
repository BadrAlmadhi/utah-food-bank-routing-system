
package com.utahfoodbank.services

import kotlinx.serialization.Serializable
import java.sql.Connection
import java.sql.DriverManager
import com.utahfoodbank.database.DatabaseConfig

private val DB_URL = DatabaseConfig.url

// Summary of the completed import
@Serializable
data class DeliveryCommitResult(
    val imported: Int,
    val routesCreated: Int,
    val skippedAlreadyImported: Int,
    val skippedDuplicateInBatch: Int,
    val skippedAlreadyScheduled: Int
)

object DeliveryCommitService {

    /**
     * Import deliveries into driver routes.
     *
     * Features:
     * - Revalidates CSV deliveries
     * - Checks service weeks and calendar dates
     * - Uses capacity-aware driver assignments
     * - Prevents duplicate deliveries
     * - Creates routes automatically
     * - Enforces maximum driver stops
     * - Uses BEGIN IMMEDIATE for SQLite write locking
     * - Rolls back the entire batch on failure
     */
    fun commitImport(
        request: DeliveryImportRequest
    ): DeliveryCommitResult {

        require(request.deliveries.size in 1..100) {
            "Provide between 1 and 100 deliveries"
        }

        var imported = 0
        var routesCreated = 0
        var skippedAlreadyImported = 0
        var skippedDuplicateInBatch = 0
        var skippedAlreadyScheduled = 0

        DriverManager.getConnection(DB_URL).use { connection ->

            // Configure SQLite before starting a transaction
            connection.createStatement().use { statement ->
                statement.execute("PRAGMA foreign_keys = ON")
                statement.execute("PRAGMA busy_timeout = 5000")
            }

            // BEGIN IMMEDIATE is managed through SQL statements.
            // Do not also set autoCommit = false.
            var transactionStarted = false

            try {

                // 1. Acquire SQLite's write transaction lock.
                // Competing writers must wait or fail.
                connection.createStatement().use { statement ->
                    statement.execute("BEGIN IMMEDIATE")
                }

                transactionStarted = true

                // 2. Recalculate the preview after acquiring
                // the write lock. Never trust React driver IDs.
                val preview =
                    DeliveryImportService.previewImport(request)

                // 3. Reject invalid deliveries before writing
                val invalid = preview.filter {
                    it.status !in setOf(
                        "READY",
                        "DUPLICATE_IN_BATCH",
                        "ALREADY_IMPORTED"
                    )
                }

                require(invalid.isEmpty()) {
                    "Import contains invalid deliveries: " +
                            invalid.joinToString {
                                "client ${it.clientId}: ${it.status}"
                            }
                }

                // 4. Process approved deliveries
                for (item in preview) {

                    // Skip duplicates within the uploaded batch
                    if (item.status == "DUPLICATE_IN_BATCH") {
                        skippedDuplicateInBatch++
                        continue
                    }

                    // Skip previously imported deliveries
                    if (
                        item.status == "ALREADY_IMPORTED" ||
                        importKeyExists(
                            connection,
                            item.importKey
                        )
                    ) {
                        skippedAlreadyImported++
                        continue
                    }

                    // Prevent scheduling the same client twice
                    // on the same date, including manual stops
                    if (
                        clientAlreadyScheduled(
                            connection,
                            item.clientId,
                            item.deliveryDate
                        )
                    ) {
                        skippedAlreadyScheduled++
                        continue
                    }

                    // Get the capacity-aware suggested driver
                    val driverId = requireNotNull(
                        item.suggestedDriverId
                    ) {
                        "No driver available for client ${item.clientId}"
                    }

                    // 5. Check capacity BEFORE creating a route
                    check(
                        driverHasCapacity(
                            connection,
                            driverId,
                            item.deliveryDate
                        )
                    ) {
                        "Driver $driverId has reached the maximum " +
                                "number of stops on ${item.deliveryDate}"
                    }

                    // 6. Find an existing route for this driver/date
                    var routeId = findRoute(
                        connection,
                        driverId,
                        item.deliveryDate
                    )

                    // 7. Create a route only when needed
                    if (routeId == null) {
                        routeId = createRoute(
                            connection,
                            driverId,
                            item.deliveryDate
                        )

                        routesCreated++
                    }

                    // 8. Find the next available stop number
                    val stopOrder = nextStopOrder(
                        connection,
                        routeId
                    )

                    // 9. Save the delivery
                    connection.prepareStatement(
                        """
                        INSERT INTO deliveries
                            (
                                routeId,
                                clientId,
                                stopOrder,
                                status,
                                import_key,
                                delivery_week
                            )
                        VALUES (?, ?, ?, 'Pending', ?, ?)
                        """.trimIndent()
                    ).use { statement ->

                        statement.setInt(1, routeId)
                        statement.setInt(2, item.clientId)
                        statement.setInt(3, stopOrder)
                        statement.setString(4, item.importKey)
                        statement.setInt(5, item.deliveryWeek)

                        check(statement.executeUpdate() == 1) {
                            "Failed to insert delivery"
                        }
                    }

                    imported++
                }

                // 10. Commit all changes together
                connection.createStatement().use { statement ->
                    statement.execute("COMMIT")
                }

                transactionStarted = false

            } catch (e: Exception) {

                // Undo all changes if anything fails
                if (transactionStarted) {
                    try {
                        connection.createStatement().use { statement ->
                            statement.execute("ROLLBACK")
                        }
                    } catch (rollbackError: Exception) {
                        e.addSuppressed(rollbackError)
                    }
                }

                throw e
            }
        }

        return DeliveryCommitResult(
            imported = imported,
            routesCreated = routesCreated,
            skippedAlreadyImported = skippedAlreadyImported,
            skippedDuplicateInBatch = skippedDuplicateInBatch,
            skippedAlreadyScheduled = skippedAlreadyScheduled
        )
    }

    /**
     * Check whether this delivery has already been imported.
     */
    private fun importKeyExists(
        connection: Connection,
        importKey: String
    ): Boolean {

        connection.prepareStatement(
            """
            SELECT 1
            FROM deliveries
            WHERE import_key = ?
            LIMIT 1
            """.trimIndent()
        ).use { statement ->

            statement.setString(1, importKey)

            statement.executeQuery().use { results ->
                return results.next()
            }
        }
    }

    /**
     * Prevent scheduling the same client more than once
     * on the same date.
     *
     * This also checks manually added deliveries.
     */
    private fun clientAlreadyScheduled(
        connection: Connection,
        clientId: Int,
        deliveryDate: String
    ): Boolean {

        connection.prepareStatement(
            """
            SELECT 1
            FROM deliveries d
            JOIN routes r
                ON r.routeId = d.routeId
            WHERE d.clientId = ?
              AND r.deliveryDate = ?
            LIMIT 1
            """.trimIndent()
        ).use { statement ->

            statement.setInt(1, clientId)
            statement.setString(2, deliveryDate)

            statement.executeQuery().use { results ->
                return results.next()
            }
        }
    }

    /**
     * Find an existing route for a driver and delivery date.
     */
    private fun findRoute(
        connection: Connection,
        driverId: Int,
        deliveryDate: String
    ): Int? {

        connection.prepareStatement(
            """
            SELECT routeId
            FROM routes
            WHERE driverId = ?
              AND deliveryDate = ?
            ORDER BY routeId
            LIMIT 1
            """.trimIndent()
        ).use { statement ->

            statement.setInt(1, driverId)
            statement.setString(2, deliveryDate)

            statement.executeQuery().use { results ->

                return if (results.next()) {
                    results.getInt("routeId")
                } else {
                    null
                }
            }
        }
    }

    /**
     * Create a new route for a driver and delivery date.
     */
    private fun createRoute(
        connection: Connection,
        driverId: Int,
        deliveryDate: String
    ): Int {

        connection.prepareStatement(
            """
            INSERT INTO routes
                (routeName, driverId, deliveryDate)
            VALUES (?, ?, ?)
            """.trimIndent()
        ).use { statement ->

            statement.setString(
                1,
                "Auto Route - Driver $driverId - $deliveryDate"
            )

            statement.setInt(2, driverId)
            statement.setString(3, deliveryDate)

            check(statement.executeUpdate() == 1) {
                "Failed to create route"
            }
        }

        // Get the newly created route ID
        connection.createStatement().use { statement ->

            statement.executeQuery(
                "SELECT last_insert_rowid()"
            ).use { results ->

                check(results.next()) {
                    "Could not retrieve new route ID"
                }

                return results.getInt(1)
            }
        }
    }

    /**
     * Find the next available stop number on a route.
     */
    private fun nextStopOrder(
        connection: Connection,
        routeId: Int
    ): Int {

        connection.prepareStatement(
            """
            SELECT COALESCE(MAX(stopOrder), 0) + 1
            FROM deliveries
            WHERE routeId = ?
            """.trimIndent()
        ).use { statement ->

            statement.setInt(1, routeId)

            statement.executeQuery().use { results ->

                check(results.next()) {
                    "Could not calculate stop order"
                }

                return results.getInt(1)
            }
        }
    }

    /**
     * Check whether the driver can accept another stop.
     *
     * Counts deliveries across ALL routes for the
     * same driver and delivery date.
     *
     * Example:
     * 19 / 20 -> true
     * 20 / 20 -> false
     */
    private fun driverHasCapacity(
        connection: Connection,
        driverId: Int,
        deliveryDate: String
    ): Boolean {

        connection.prepareStatement(
            """
            SELECT
                dr.max_stops,
                COUNT(d.deliveryId) AS assigned_stops
            FROM drivers dr
            LEFT JOIN routes r
                ON r.driverId = dr.driverId
                AND r.deliveryDate = ?
            LEFT JOIN deliveries d
                ON d.routeId = r.routeId
            WHERE dr.driverId = ?
            GROUP BY dr.driverId, dr.max_stops
            """.trimIndent()
        ).use { statement ->

            statement.setString(1, deliveryDate)
            statement.setInt(2, driverId)

            statement.executeQuery().use { results ->

                if (!results.next()) {
                    return false
                }

                val maxStops =
                    results.getInt("max_stops")

                val assignedStops =
                    results.getInt("assigned_stops")

                return assignedStops < maxStops
            }
        }
    }
}


