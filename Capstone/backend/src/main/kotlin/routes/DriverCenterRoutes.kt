
package com.utahfoodbank.routes

import com.utahfoodbank.database.createDriverCentersTable
import com.utahfoodbank.database.getDriverCenters
import com.utahfoodbank.database.driverExists
import com.utahfoodbank.database.saveDriverCenter
import com.utahfoodbank.database.deleteDriverCenter
import com.utahfoodbank.model.DriverCenter
import com.utahfoodbank.model.DriverCenterPosition
import io.ktor.http.HttpStatusCode
import io.ktor.server.application.*
import io.ktor.server.request.*
import io.ktor.server.response.*
import io.ktor.server.routing.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

fun Application.configureDriverCenterRoutes() {

    // Create the table once at application startup
    createDriverCentersTable()

    routing {

        // GET: All saved driver centers
        get("/driver-centers") {

            val centers = withContext(Dispatchers.IO) {
                getDriverCenters()
            }

            call.respond(centers)
        }

        // PUT: Create or update a driver's center
        put("/driver-centers/{driverId}") {

            val driverId = call.parameters["driverId"]
                ?.toIntOrNull()

            if (driverId == null || driverId <= 0) {
                call.respond(
                    HttpStatusCode.BadRequest,
                    "Invalid driver ID"
                )
                return@put
            }

            val position =
                call.receive<DriverCenterPosition>()

            // Validate geographic coordinates
            if (
                !position.latitude.isFinite() ||
                !position.longitude.isFinite() ||
                position.latitude !in -90.0..90.0 ||
                position.longitude !in -180.0..180.0
            ) {
                call.respond(
                    HttpStatusCode.BadRequest,
                    "Invalid latitude or longitude"
                )
                return@put
            }

            val exists = withContext(Dispatchers.IO) {
                driverExists(driverId)
            }

            if (!exists) {
                call.respond(
                    HttpStatusCode.NotFound,
                    "Driver not found"
                )
                return@put
            }

            withContext(Dispatchers.IO) {
                saveDriverCenter(
                    driverId,
                    position.latitude,
                    position.longitude
                )
            }

            call.respond(
                HttpStatusCode.OK,
                DriverCenter(
                    driverId,
                    position.latitude,
                    position.longitude
                )
            )
        }

        // DELETE: Remove a driver's center
        delete("/driver-centers/{driverId}") {

            val driverId = call.parameters["driverId"]
                ?.toIntOrNull()

            if (driverId == null || driverId <= 0) {
                call.respond(
                    HttpStatusCode.BadRequest,
                    "Invalid driver ID"
                )
                return@delete
            }

            val deleted = withContext(Dispatchers.IO) {
                deleteDriverCenter(driverId)
            }

            if (deleted > 0) {
                call.respond(HttpStatusCode.NoContent)
            } else {
                call.respond(
                    HttpStatusCode.NotFound,
                    "Driver center not found"
                )
            }
        }
    }
}

