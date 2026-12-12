package com.example.ui

/** Initial data readiness is separate from an empty collection. */
data class ProfileDataReadiness(
    val training: Boolean = false,
    val assessments: Boolean = false
) {
    val canExportReport: Boolean get() = training && assessments
}
