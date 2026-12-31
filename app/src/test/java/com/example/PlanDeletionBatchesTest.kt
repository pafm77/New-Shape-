package com.example

import com.example.data.model.PlanDeletionBatch
import com.example.data.model.buildPlanDeletionBatches
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

// Fictional data only. Each batch commits atomically, so a plan and its
// exercises must travel together: a failed batch then leaves whole plans.
class PlanDeletionBatchesTest {
    private fun items(planId: String, n: Int) = (0 until n).map { "${planId}_i$it" to planId }

    @Test
    fun planAndItsExercisesShareOneBatch() {
        val planIds = listOf("p1", "p2", "p3")
        val all = items("p1", 3) + items("p2", 3) + items("p3", 3)
        val batches = buildPlanDeletionBatches(planIds, all, maxWrites = 8)
        assertEquals(2, batches.size)
        batches.forEach { batch ->
            assertTrue(batch.planIds.size + batch.itemIds.size <= 8)
            assertTrue(batch.itemIds.all { it.substringBefore('_') in batch.planIds })
        }
        assertEquals(planIds, batches.flatMap { it.planIds })
        assertEquals(all.map { it.first }, batches.flatMap { it.itemIds })
    }

    @Test
    fun oversizedPlanKeepsItsDocumentUntilTheLastBatch() {
        val batches = buildPlanDeletionBatches(listOf("big"), items("big", 9), maxWrites = 4)
        assertEquals(listOf(emptyList(), emptyList(), listOf("big")), batches.map { it.planIds })
        assertEquals(9, batches.flatMap { it.itemIds }.size)
        assertTrue(batches.all { it.planIds.size + it.itemIds.size <= 4 })
    }

    @Test
    fun otherPlansExercisesAreNeverIncludedAndDuplicatesCountOnce() {
        val listed = items("p1", 2) + items("p2", 2) + items("p1", 1)
        assertEquals(
            listOf(PlanDeletionBatch(listOf("p1"), listOf("p1_i0", "p1_i1"))),
            buildPlanDeletionBatches(listOf("p1"), listed)
        )
    }

    @Test
    fun planWithoutExercisesIsStillDeleted() {
        assertEquals(
            listOf(PlanDeletionBatch(listOf("p1"), emptyList())),
            buildPlanDeletionBatches(listOf("p1"), emptyList())
        )
    }
}
