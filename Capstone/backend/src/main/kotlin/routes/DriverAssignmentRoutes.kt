
package com.utahfoodbank.routes

import com.utahfoodbank.services.DriverAssignmentService
import io.ktor.http.HttpStatusCode
import io.ktor.server.application.*
import io.ktor.server.response.*
import io.ktor.server.routing.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

fun Application.configureDriverAssignmentRoutes() {

    routing {

        // Suggest the nearest driver for a client
        // GET /clients/3/suggest-driver
        get("/clients/{clientId}/suggest-driver") {

            // Read client ID from the URL
            val clientId = call.parameters["clientId"]
                ?.toIntOrNull()

            if (clientId == null || clientId <= 0) {
                call.respond(
                    HttpStatusCode.BadRequest,
                    "Invalid client ID"
                )
                return@get
            }

            // Calculate nearest driver using ZIP center
            val suggestion = withContext(Dispatchers.IO) {
                DriverAssignmentService.suggestDriver(clientId)
            }

            if (suggestion == null) {
                call.respond(
                    HttpStatusCode.NotFound,
                    "No suggestion available. Check the client, ZIP code, and saved driver centers."
                )
                return@get
            }

            // Return the suggested driver to React
            call.respond(HttpStatusCode.OK, suggestion)
        }
    }
}

