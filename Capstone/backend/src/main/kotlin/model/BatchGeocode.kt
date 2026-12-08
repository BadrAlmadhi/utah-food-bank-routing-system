package com.utahfoodbank.model


import kotlinx.serialization.Serializable

// Which clients should be geocoded
@Serializable
data class BatchGeocodeRequest(
    val clientIds: List<Int>,
    val state: String = "UT"
)

// Result returned to React
@Serializable
data class BatchGeocodeResponse(
    val geocoded: Int,
    val skipped: Int,
    val failedClientIds: List<Int>
)