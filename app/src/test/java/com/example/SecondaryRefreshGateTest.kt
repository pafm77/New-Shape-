package com.example

import com.example.ui.SecondaryRefreshGate
import org.junit.Assert.*
import org.junit.Test

class SecondaryRefreshGateTest {
    @Test
    fun ordinaryRequestsUseCacheAndAvoidDuplicateFetches() {
        val gate = SecondaryRefreshGate()
        assertFalse(gate.hasStartedOrLoaded)
        assertTrue(gate.start())
        assertTrue(gate.hasStartedOrLoaded)
        assertFalse(gate.start())
        assertFalse(gate.finish(true))
        assertFalse(gate.start())
        assertTrue(gate.start(force = true))
        assertFalse(gate.finish(true))
    }

    @Test
    fun tenRefreshesDuringLoadRequireOnlyOneFollowUp() {
        val gate = SecondaryRefreshGate()
        assertTrue(gate.start())
        repeat(10) { assertFalse(gate.start(force = true)) }
        assertTrue(gate.finish(true))
        assertTrue(gate.start(force = true))
        assertFalse(gate.finish(true))
    }

    @Test
    fun failedModuleCanBeRetriedWithoutForcedRefresh() {
        val gate = SecondaryRefreshGate()
        assertTrue(gate.start())
        assertFalse(gate.finish(false))
        assertFalse(gate.hasStartedOrLoaded)
        assertTrue(gate.start())
        assertFalse(gate.finish(true))
    }

    @Test
    fun failedFetchKeepsQueuedRefreshAndSubsequentWrites() {
        val gate = SecondaryRefreshGate()
        assertTrue(gate.start())
        assertFalse(gate.start(force = true))
        assertTrue(gate.finish(false))
        assertTrue(gate.start(force = true))
        assertFalse(gate.start(force = true))
        assertTrue(gate.finish(true))
        assertTrue(gate.start(force = true))
        assertFalse(gate.finish(true))
    }

    @Test
    fun gatesForDifferentModulesAreIndependent() {
        val training = SecondaryRefreshGate()
        val assessments = SecondaryRefreshGate()
        assertTrue(training.start())
        assertTrue(assessments.start())
        assertFalse(training.start(force = true))
        assertFalse(assessments.finish(true))
        assertTrue(training.finish(true))
        assertFalse(assessments.start())
    }
}
