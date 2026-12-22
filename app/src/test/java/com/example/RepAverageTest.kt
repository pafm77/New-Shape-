package com.example

import com.example.ui.screens.parseRepAverage
import org.junit.Assert.assertEquals
import org.junit.Test

class RepAverageTest {
    @Test
    fun singleAndRangeValuesMatchExistingBehavior() {
        assertEquals(12.0, parseRepAverage("12"), 0.001)
        assertEquals(11.0, parseRepAverage("10-12"), 0.001)
        assertEquals(10.0, parseRepAverage("8 - 12 reps"), 0.001)
    }

    @Test
    fun averagesAllLoggedSets() {
        assertEquals(11.0, parseRepAverage("12, 11, 10"), 0.001)
        assertEquals(10.0, parseRepAverage("12, 10, 8"), 0.001)
        assertEquals(9.0, parseRepAverage("12 / 10 / 8 / 6"), 0.001)
    }

    @Test
    fun handlesSetsByRepsNotation() {
        assertEquals(12.0, parseRepAverage("3x12"), 0.001)
        assertEquals(10.0, parseRepAverage("4 × 10"), 0.001)
        assertEquals(8.0, parseRepAverage(" 3X8 "), 0.001)
    }

    @Test
    fun fallsBackToTenForInvalidOrEmptyStrings() {
        assertEquals(10.0, parseRepAverage(""), 0.001)
        assertEquals(10.0, parseRepAverage("   "), 0.001)
        assertEquals(10.0, parseRepAverage("0"), 0.001)
        assertEquals(10.0, parseRepAverage("até falha"), 0.001)
    }
}
