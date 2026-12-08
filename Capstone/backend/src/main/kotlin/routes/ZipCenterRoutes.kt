
package com.utahfoodbank.routes

import com.utahfoodbank.database.createZipCentersTable
import com.utahfoodbank.database.countZipCenters
import com.utahfoodbank.database.getZipCenter
import com.utahfoodbank.database.getZipCenters
import com.utahfoodbank.database.importZipCentersFromCensus

import io.ktor.http.HttpStatusCode
import io.ktor.server.application.*
import io.ktor.server.response.*
import io.ktor.server.routing.*

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

fun Application.configureZipCenterRoutes() {

    // Create the table when Ktor starts
    createZipCentersTable()

    routing {

        // GET: Number of imported ZIP-code centers
        get("/zip-centers/count") {

            val count = withContext(Dispatchers.IO) {
                countZipCenters()
            }

            call.respond(
                mapOf("count" to count)
            )
        }

        // GET: All ZIP centers
        get("/zip-centers") {

            val centers = withContext(Dispatchers.IO) {
                getZipCenters()
            }

            call.respond(centers)
        }

        // GET: Coordinates for one ZIP code
        // Example: GET /zip-centers/84107
        get("/zip-centers/{zipCode}") {

            val zipCode = call.parameters["zipCode"]

            if (
                zipCode == null ||
                !Regex("\\d{5}").matches(zipCode)
            ) {
                call.respond(
                    HttpStatusCode.BadRequest,
                    "ZIP code must contain exactly five digits"
                )
                return@get
            }

            val center = withContext(Dispatchers.IO) {
                getZipCenter(zipCode)
            }

            if (center == null) {
                call.respond(
                    HttpStatusCode.NotFound,
                    "ZIP center not found"
                )
                return@get
            }

            call.respond(center)
        }

        // DEVELOPMENT ONLY:
        // Load the locally downloaded Census dataset.
        //
        // Do not expose this route on a public server
        // without administrator authentication.
        post("/zip-centers/import") {

            val archivePath =
                "data/2026_Gaz_zcta_national.zip"

            val imported = try {
                withContext(Dispatchers.IO) {
                    importZipCentersFromCensus(archivePath)
                }
            } catch (e: Exception) {

                call.application.environment.log.error(
                    "ZIP center import failed",
                    e
                )

                call.respond(
                    HttpStatusCode.InternalServerError,
                    "Could not import Census dataset. Check backend logs."
                )
                return@post
            }

            call.respond(
                HttpStatusCode.OK,
                mapOf(
                    "imported" to imported,
                    "total" to countZipCenters()
                )
            )
        }
    }
}

