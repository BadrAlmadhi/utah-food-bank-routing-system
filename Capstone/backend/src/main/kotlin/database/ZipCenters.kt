
package com.utahfoodbank.database

import com.utahfoodbank.model.ZipCenter
import java.io.File
import java.sql.Connection
import java.sql.DriverManager
import java.util.zip.ZipFile

private const val ZIP_DB_URL = "jdbc:sqlite:utahfoodbank.db"

// Open a connection to our existing SQLite database
private fun openZipConnection(): Connection {
    val connection = DriverManager.getConnection(ZIP_DB_URL)

    connection.createStatement().use { statement ->
        statement.execute("PRAGMA busy_timeout = 5000")
    }

    return connection
}

// Create the table if it does not exist
fun createZipCentersTable() {
    openZipConnection().use { connection ->
        connection.createStatement().use { statement ->
            statement.executeUpdate(
                """
                CREATE TABLE IF NOT EXISTS zip_centers (
                    zip_code TEXT PRIMARY KEY,
                    latitude REAL NOT NULL,
                    longitude REAL NOT NULL
                )
                """.trimIndent()
            )
        }
    }
}

// Retrieve all stored ZIP-code reference points
fun getZipCenters(): List<ZipCenter> {
    openZipConnection().use { connection ->
        connection.prepareStatement(
            """
            SELECT zip_code, latitude, longitude
            FROM zip_centers
            ORDER BY zip_code
            """.trimIndent()
        ).use { statement ->

            statement.executeQuery().use { results ->
                val centers = mutableListOf<ZipCenter>()

                while (results.next()) {
                    centers.add(
                        ZipCenter(
                            zipCode = results.getString("zip_code"),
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

// Retrieve the coordinates of one ZIP code
fun getZipCenter(zipCode: String): ZipCenter? {
    openZipConnection().use { connection ->
        connection.prepareStatement(
            """
            SELECT zip_code, latitude, longitude
            FROM zip_centers
            WHERE zip_code = ?
            """.trimIndent()
        ).use { statement ->

            statement.setString(1, zipCode)

            statement.executeQuery().use { results ->
                if (!results.next()) {
                    return null
                }

                return ZipCenter(
                    zipCode = results.getString("zip_code"),
                    latitude = results.getDouble("latitude"),
                    longitude = results.getDouble("longitude")
                )
            }
        }
    }
}

// Count imported ZIP-code reference points
fun countZipCenters(): Int {
    openZipConnection().use { connection ->
        connection.createStatement().use { statement ->
            statement.executeQuery(
                "SELECT COUNT(*) FROM zip_centers"
            ).use { results ->
                results.next()
                return results.getInt(1)
            }
        }
    }
}

// Import Census ZIP Code Tabulation Area (ZCTA) data.
//
// The input is the official Census Gazetteer ZIP archive.
// The file contains GEOID, INTPTLAT, and INTPTLONG columns.
//
// We support both pipe-delimited and tab-delimited formats.
fun importZipCentersFromCensus(archivePath: String): Int {

    val archive = File(archivePath)

    require(archive.isFile) {
        "Census Gazetteer archive not found: $archivePath"
    }

    var imported = 0

    ZipFile(archive).use { zipFile ->

        // Find the geographic data text file inside the archive
        val entries = zipFile.entries()

        var dataEntry: java.util.zip.ZipEntry? = null

        while (entries.hasMoreElements()) {
            val entry = entries.nextElement()

            if (!entry.isDirectory &&
                entry.name.endsWith(".txt", ignoreCase = true)
            ) {
                dataEntry = entry
                break
            }
        }

        requireNotNull(dataEntry) {
            "No text data file found in Census archive"
        }

        zipFile.getInputStream(dataEntry)
            .bufferedReader()
            .use { reader ->

                // Read column names from the first line
                val headerLine = reader.readLine()
                    ?: error("Census file is empty")

                val delimiter =
                    if ('|' in headerLine) '|' else '\t'

                val headers = headerLine
                    .trimStart('\uFEFF')
                    .split(delimiter)
                    .map { it.trim() }

                val zipIndex = headers.indexOf("GEOID")
                val latitudeIndex = headers.indexOf("INTPTLAT")
                val longitudeIndex = headers.indexOf("INTPTLONG")

                require(
                    zipIndex >= 0 &&
                            latitudeIndex >= 0 &&
                            longitudeIndex >= 0
                ) {
                    "Expected GEOID, INTPTLAT, INTPTLONG columns"
                }

                val maxIndex = maxOf(
                    zipIndex,
                    latitudeIndex,
                    longitudeIndex
                )

                openZipConnection().use { connection ->

                    connection.autoCommit = false

                    try {
                        connection.prepareStatement(
                            """
                            INSERT INTO zip_centers
                                (zip_code, latitude, longitude)
                            VALUES (?, ?, ?)
                            ON CONFLICT(zip_code)
                            DO UPDATE SET
                                latitude = excluded.latitude,
                                longitude = excluded.longitude
                            """.trimIndent()
                        ).use { statement ->

                            var pending = 0

                            reader.forEachLine { line ->

                                if (line.isBlank()) {
                                    return@forEachLine
                                }

                                val fields = line.split(delimiter)

                                if (fields.size <= maxIndex) {
                                    return@forEachLine
                                }

                                val zipCode =
                                    fields[zipIndex].trim()

                                val latitude =
                                    fields[latitudeIndex]
                                        .trim()
                                        .toDoubleOrNull()

                                val longitude =
                                    fields[longitudeIndex]
                                        .trim()
                                        .toDoubleOrNull()

                                // Ignore incomplete or invalid rows
                                if (
                                    !Regex("\\d{5}").matches(zipCode) ||
                                    latitude == null ||
                                    longitude == null ||
                                    !latitude.isFinite() ||
                                    !longitude.isFinite() ||
                                    latitude !in -90.0..90.0 ||
                                    longitude !in -180.0..180.0
                                ) {
                                    return@forEachLine
                                }

                                statement.setString(1, zipCode)
                                statement.setDouble(2, latitude)
                                statement.setDouble(3, longitude)

                                statement.addBatch()

                                imported++
                                pending++

                                if (pending >= 500) {
                                    statement.executeBatch()
                                    pending = 0
                                }
                            }

                            if (pending > 0) {
                                statement.executeBatch()
                            }
                        }

                        connection.commit()

                    } catch (e: Exception) {
                        connection.rollback()
                        throw e

                    } finally {
                        connection.autoCommit = true
                    }
                }
            }
    }

    return imported
}

