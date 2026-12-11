package com.utahfoodbank.database

object DatabaseConfig {
    val url: String =
        System.getenv("UTAH_FOOD_BANK_DB_URL")
            ?: "jdbc:sqlite:utahfoodbank.db"
}
