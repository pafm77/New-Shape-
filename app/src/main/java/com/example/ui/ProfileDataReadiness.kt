package com.example.ui

/** Initial data readiness is separate from an empty collection. */
data class ProfileDataReadiness(
    val training: Boolean = false,
    val assessments: Boolean = false,
    val history: Boolean = training
) {
    val achievementsReady: Boolean get() = history && assessments
    val canExportReport: Boolean get() = training && achievementsReady
}
