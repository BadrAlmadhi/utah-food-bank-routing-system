package com.utahfoodbank.model

import kotlinx.serialization.Serializable

@Serializable
data class DriverCenter(
    val driverId: Int,
    val latitude: Double,
    val longitude: Double
)

@Serializable
data class DriverCenterPosition(
    val latitude: Double,
    val longitude: Double
)
