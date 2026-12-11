package com.utahfoodbank.database


import org.ktorm.database.Database

// connect to database
val database = Database.connect(
    url = DatabaseConfig.url
)


