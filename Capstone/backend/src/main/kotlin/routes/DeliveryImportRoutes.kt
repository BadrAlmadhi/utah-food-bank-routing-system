
package com.utahfoodbank.routes

import com.utahfoodbank.services.DeliveryImportRequest
import com.utahfoodbank.services.DeliveryImportService
import io.ktor.http.HttpStatusCode
import io.ktor.server.application.*
import io.ktor.server.request.*
import io.ktor.server.response.*
import io.ktor.server.routing.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import com.utahfoodbank.services.DeliveryCommitService

fun Application.configureDeliveryImportRoutes() {

    routing {

        // POST: Preview scheduled delivery assignments
        // This endpoint does not insert anything into SQLite.
        post("/deliveries/import/preview") {

            // Receive the list of scheduled deliveries
            val request = call.receive<DeliveryImportRequest>()

            // Reject empty or excessively large requests
            if (
                request.deliveries.isEmpty() ||
                request.deliveries.size > 100
            ) {
                call.respond(
                    HttpStatusCode.BadRequest,
                    "Provide between 1 and 100 deliveries"
                )
                return@post
            }

            // Generate the preview on an I/O thread
            val preview = withContext(Dispatchers.IO) {
                DeliveryImportService.previewImport(request)
            }

            // Return the suggested assignments
            call.respond(HttpStatusCode.OK, preview)
        }


// POST: Save scheduled deliveries to SQLite
        post("/deliveries/import/commit") {

            val request = call.receive<DeliveryImportRequest>()

            // Validate batch size
            if (request.deliveries.size !in 1..100) {
                call.respond(
                    HttpStatusCode.BadRequest,
                    "Provide between 1 and 100 deliveries"
                )
                return@post
            }

            try {

                // Perform database operations off the event loop
                val result = withContext(Dispatchers.IO) {
                    DeliveryCommitService.commitImport(request)
                }

                // Respond with imported/skipped counts
                call.respond(HttpStatusCode.OK, result)

            } catch (e: IllegalArgumentException) {

                call.respond(
                    HttpStatusCode.BadRequest,
                    e.message ?: "Invalid delivery import"
                )

            } catch (e: Exception) {

                call.application.environment.log.error(
                    "Delivery import commit failed",
                    e
                )

                call.respond(
                    HttpStatusCode.InternalServerError,
                    "Import failed; changes were rolled back"
                )
            }
        }

    }
}

