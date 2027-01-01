package com.example

import com.example.data.model.WorkoutPlanItemRecord
import com.example.data.model.lastLoadAfter
import com.example.data.model.linkedItems
import com.example.data.model.ungroupedItems
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class WrittenItemsTest {
    private fun item(id: String, rest: Int, group: String = "") =
        WorkoutPlanItemRecord(id = id, planId = "p", restSeconds = rest, supersetGroup = group, loadKg = "40")

    @Test
    fun linkingKeepsAnExistingGroupAndRemovesTheRestBetweenThem() {
        val linked = linkedItems(item("a", 60, "g1"), item("b", 45), "novo")
        assertEquals(listOf(item("a", 0, "g1"), item("b", 45, "g1")), linked)
    }

    @Test
    fun linkingTwoLooseExercisesMakesAGroupAndGivesTheLastOneARest() {
        val linked = linkedItems(item("a", 60), item("b", 0), "novo")
        assertEquals(listOf(item("a", 0, "novo"), item("b", 90, "novo")), linked)
    }

    @Test
    fun ungroupingRestoresTheRestOfTheBlock() {
        assertEquals(
            listOf(item("a", 75), item("b", 75)),
            ungroupedItems(listOf(item("a", 0, "g"), item("b", 75, "g")))
        )
        assertEquals(listOf(item("a", 60)), ungroupedItems(listOf(item("a", 0, "g"))))
    }

    @Test
    fun theLastLoadIsOnlyReplacedWhenThereIsSomethingNewToKeep() {
        assertEquals("40", lastLoadAfter(previous = "40", load = "45"))
        assertEquals("45", lastLoadAfter(previous = null, load = "45"))
        assertNull(lastLoadAfter(previous = "45", load = "45"))
        assertNull(lastLoadAfter(previous = "", load = ""))
    }
}
