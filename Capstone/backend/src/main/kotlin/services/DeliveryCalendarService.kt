
package com.utahfoodbank.services

import java.sql.DriverManager
import com.utahfoodbank.database.DatabaseConfig

object DeliveryCalendarService {


    private val DB_URL = DatabaseConfig.url

    // Check whether a delivery date has been configured
    fun dateExists(deliveryDate: String): Boolean {

        DriverManager.getConnection(DB_URL).use { connection ->

            connection.prepareStatement(
                """
                SELECT 1
                FROM delivery_calendar
                WHERE delivery_date = ?
                LIMIT 1
                """.trimIndent()
            ).use { statement ->

                statement.setString(1, deliveryDate)

                statement.executeQuery().use { result ->
                    return result.next()
                }
            }
        }
    }

    // Check that this date is approved for this service week
    fun isValidDeliveryDate(
        deliveryDate: String,
        deliveryWeek: Int
    ): Boolean {

        DriverManager.getConnection(DB_URL).use { connection ->

            connection.prepareStatement(
                """
                SELECT 1
                FROM delivery_calendar
                WHERE delivery_date = ?
                  AND delivery_week = ?
                LIMIT 1
                """.trimIndent()
            ).use { statement ->

                statement.setString(1, deliveryDate)
                statement.setInt(2, deliveryWeek)

                statement.executeQuery().use { result ->
                    return result.next()
                }
            }
        }
    }
}

