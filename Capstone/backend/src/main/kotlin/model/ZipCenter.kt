package com.utahfoodbank.model

import kotlinx.serialization.Serializable

// Geographic reference point for a five-digit ZIP/ZCTA
@Serializable
data class ZipCenter(
    val zipCode: String,
    val latitude: Double,
    val longitude: Double
)
