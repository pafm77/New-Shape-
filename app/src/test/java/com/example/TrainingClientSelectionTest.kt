package com.example

import com.example.ui.resolveTrainingClientId
import org.junit.Assert.assertEquals
import org.junit.Test

class TrainingClientSelectionTest {
    @Test fun explicitActiveClientIsSelected() {
        assertEquals("b", resolveTrainingClientId("b", listOf("a", "b")))
    }
    @Test fun refreshAndReorderingRetainSelection() {
        assertEquals("b", resolveTrainingClientId("b", listOf("c", "a", "b")))
    }
    @Test fun missingSelectionFallsBackToFirstActiveClient() {
        assertEquals("a", resolveTrainingClientId("removed", listOf("a", "b")))
        assertEquals("a", resolveTrainingClientId(null, listOf("a", "b")))
    }
    @Test fun emptyListCannotSelectAClient() {
        assertEquals("", resolveTrainingClientId("b", emptyList()))
    }
}
