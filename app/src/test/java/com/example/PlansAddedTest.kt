package com.example

import com.example.data.model.WorkoutPlanItemRecord
import com.example.data.model.WorkoutPlanRecord
import com.example.data.model.planRecordsFromWrites
import com.example.ui.SecondaryBundlePatch
import org.junit.Assert.assertEquals
import org.junit.Test

class PlansAddedTest {
    private val writes = listOf<Pair<String, Map<String, Any>>>(
        "novo" to mapOf(
            "userId" to "pt", "clientId" to "ana", "title" to "Pernas", "splitLabel" to "A",
            "availableFromDate" to "", "activeUntilDate" to "", "sourcePlanId" to "origem",
            "createdAtMillis" to 20L
        ),
        "item" to mapOf(
            "userId" to "pt", "planId" to "novo", "exerciseId" to "e1", "exerciseName" to "Prensa",
            "muscleGroup" to "PERNAS", "sets" to 4, "reps" to "8", "loadKg" to "40",
            "restSeconds" to 60, "notes" to "n", "orderIndex" to 0, "supersetGroup" to "s"
        )
    )

    @Test
    fun recordsHoldExactlyWhatWasWritten() {
        val (plans, items) = planRecordsFromWrites(writes)
        assertEquals(
            listOf(
                WorkoutPlanRecord(
                    id = "novo", userId = "pt", clientId = "ana", title = "Pernas", splitLabel = "A",
                    sourcePlanId = "origem", createdAtMillis = 20L
                )
            ),
            plans
        )
        assertEquals(
            listOf(
                WorkoutPlanItemRecord(
                    id = "item", userId = "pt", planId = "novo", exerciseId = "e1", exerciseName = "Prensa",
                    muscleGroup = "PERNAS", sets = 4, reps = "8", loadKg = "40", restSeconds = 60,
                    notes = "n", orderIndex = 0, supersetGroup = "s"
                )
            ),
            items
        )
    }

    @Test
    fun addingKeepsTheOrderAndDoesNotDuplicate() {
        val (plans, items) = planRecordsFromWrites(writes)
        val old = WorkoutPlanRecord(id = "antigo", createdAtMillis = 10L)
        val once = SecondaryBundlePatch.addPlans(listOf(old), plans)
        assertEquals(listOf("novo", "antigo"), once.map { it.id })
        assertEquals(once, SecondaryBundlePatch.addPlans(once, plans))
        val withItems = SecondaryBundlePatch.addPlanItems(emptyList(), items)
        assertEquals(withItems, SecondaryBundlePatch.addPlanItems(withItems, items))
    }
}
