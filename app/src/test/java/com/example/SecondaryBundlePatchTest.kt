package com.example

import com.example.data.model.ExerciseRecord
import com.example.data.model.PhysicalAssessmentRecord
import com.example.data.model.WorkoutFeedbackRecord
import com.example.data.model.WorkoutLoadLogRecord
import com.example.data.model.WorkoutPlanItemRecord
import com.example.data.model.WorkoutPlanRecord
import com.example.ui.SecondaryBundlePatch
import com.example.ui.SecondaryRefreshGate
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SecondaryBundlePatchTest {

    @Test
    fun gateExposesLoadedAndRunningStatesSafely() {
        val gate = SecondaryRefreshGate()
        assertFalse(gate.isLoaded)
        assertFalse(gate.isRunning)

        assertTrue(gate.start(force = false))
        assertTrue(gate.isRunning)
        assertFalse(gate.isLoaded)

        assertFalse(gate.finish(success = true))
        assertFalse(gate.isRunning)
        assertTrue(gate.isLoaded)
    }

    @Test
    fun exerciseAndPlanPatchesSortAndDeleteWithoutTouchingUnrelatedRecords() {
        val e1 = ExerciseRecord(id = "e1", userId = "pt", name = "Remada", muscleGroup = "Costas", custom = true)
        val e2 = ExerciseRecord(id = "e2", userId = "pt", name = "Supino", muscleGroup = "Peito", custom = true)
        val upserted = SecondaryBundlePatch.upsertExercise(listOf(e2), e1)
        assertEquals(listOf("e1", "e2"), upserted.map { it.id })
        assertEquals(listOf("e2"), SecondaryBundlePatch.deleteExercise(upserted, "e1").map { it.id })

        val p1 = WorkoutPlanRecord(id = "p1", clientId = "c1", title = "A")
        val p2 = WorkoutPlanRecord(id = "p2", clientId = "c2", title = "B", activeUntilDate = "2026-12-31")
        val updated = SecondaryBundlePatch.updatePlanSchedule(listOf(p1, p2), "p1", "2027-01-01", "2027-02-01")
        assertEquals("2027-01-01", updated[0].availableFromDate)
        assertEquals("2027-02-01", updated[0].activeUntilDate)
        assertEquals("2026-12-31", updated[1].activeUntilDate)
        assertEquals(listOf("p2"), SecondaryBundlePatch.deletePlans(updated, setOf("p1")).map { it.id })
    }

    @Test
    fun itemLoadRepsAndSupersetPatchesPreserveExistingValuesWhenUnchanged() {
        val i1 = WorkoutPlanItemRecord(
            id = "i1",
            planId = "p1",
            exerciseId = "ex1",
            exerciseName = "Supino",
            loadKg = "40 kg",
            lastLoadKg = "35 kg",
            lastRepsDone = "10",
            lastLoggedAtMillis = 100L,
            restSeconds = 90,
            orderIndex = 0
        )
        val patched = SecondaryBundlePatch.patchPlanItemLoad(
            listOf(i1),
            itemId = "i1",
            loadKg = "45 kg",
            lastLoadKg = "40 kg",
            lastRepsDone = "12, 11, 10",
            lastLoggedAtMillis = 200L
        )
        assertEquals("45 kg", patched[0].loadKg)
        assertEquals("40 kg", patched[0].lastLoadKg)
        assertEquals("12, 11, 10", patched[0].lastRepsDone)
        assertEquals(200L, patched[0].lastLoggedAtMillis)

        // Null optional values preserve existing lastLoadKg/lastRepsDone
        val kept = SecondaryBundlePatch.patchPlanItemLoad(
            patched,
            itemId = "i1",
            loadKg = "45 kg",
            lastLoadKg = null,
            lastRepsDone = null,
            lastLoggedAtMillis = 300L
        )
        assertEquals("40 kg", kept[0].lastLoadKg)
        assertEquals("12, 11, 10", kept[0].lastRepsDone)

        val i2 = WorkoutPlanItemRecord(id = "i2", planId = "p1", exerciseName = "Crucifixo", orderIndex = 1, supersetGroup = "sg_1")
        val added = SecondaryBundlePatch.upsertPlanItem(
            kept,
            createdItem = i2,
            updatedPrevious = kept[0].copy(supersetGroup = "sg_1", restSeconds = 0)
        )
        assertEquals("sg_1", added[0].supersetGroup)
        assertEquals(0, added[0].restSeconds)

        val removed = SecondaryBundlePatch.removePlanItem(
            added,
            itemId = "i2",
            restoredLone = added[0].copy(supersetGroup = "", restSeconds = 60)
        )
        assertEquals(1, removed.size)
        assertEquals("", removed[0].supersetGroup)
        assertEquals(60, removed[0].restSeconds)
    }

    @Test
    fun logAssessmentAndFeedbackPatchesKeepSortingAndDeduplicateLogs() {
        val l1 = WorkoutLoadLogRecord(id = "l1", loggedAtMillis = 100L)
        val l2 = WorkoutLoadLogRecord(id = "l2", loggedAtMillis = 200L)
        val logs = SecondaryBundlePatch.appendLoadLog(listOf(l2), l1)
        assertEquals(listOf("l1", "l2"), logs.map { it.id })
        assertEquals(2, SecondaryBundlePatch.appendLoadLog(logs, l1).size)

        val a1 = PhysicalAssessmentRecord(id = "a1", dateMillis = 100L)
        val a2 = PhysicalAssessmentRecord(id = "a2", dateMillis = 200L)
        val assessments = SecondaryBundlePatch.upsertAssessment(listOf(a2), a1)
        assertEquals(listOf("a1", "a2"), assessments.map { it.id })
        assertEquals(listOf("a2"), SecondaryBundlePatch.deleteAssessment(assessments, "a1").map { it.id })

        val f1 = WorkoutFeedbackRecord(id = "f1", timestampMillis = 100L)
        val f2 = WorkoutFeedbackRecord(id = "f2", timestampMillis = 300L)
        val feedback = SecondaryBundlePatch.upsertFeedback(listOf(f1), f2)
        assertEquals(listOf("f2", "f1"), feedback.map { it.id })
        assertEquals(listOf("f1"), SecondaryBundlePatch.deleteFeedback(feedback, "f2").map { it.id })
    }
}
