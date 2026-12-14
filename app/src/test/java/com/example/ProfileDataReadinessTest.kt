package com.example

import com.example.ui.ProfileDataReadiness
import org.junit.Assert.*
import org.junit.Test

class ProfileDataReadinessTest {
    @Test
    fun initialProfileCannotExportBeforeEitherLoad() {
        val state = ProfileDataReadiness()
        assertFalse(state.training)
        assertFalse(state.assessments)
        assertFalse(state.canExportReport)
    }

    @Test
    fun partialLoadsCannotExport() {
        assertFalse(ProfileDataReadiness(training = true).canExportReport)
        assertFalse(ProfileDataReadiness(assessments = true).canExportReport)
    }

    @Test
    fun completedLoadsPermitReportEvenForEmptyCollections() {
        val state = ProfileDataReadiness(training = true, assessments = true)
        assertTrue(state.canExportReport)
        assertFalse(state.copy(training = false).canExportReport)
        assertFalse(state.copy(assessments = false).canExportReport)
    }

    @Test
    fun medalsNeverRequireLoadingTheExerciseCatalogueOrPlans() {
        val medals = ProfileDataReadiness(history = true, assessments = true)
        assertTrue(medals.achievementsReady)
        assertFalse(medals.canExportReport)
        assertFalse(medals.copy(history = false).achievementsReady)
        assertFalse(medals.copy(training = true, history = false).canExportReport)
    }
}
