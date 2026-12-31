package com.example

import com.example.data.model.WorkoutPlanRecord
import com.example.data.model.findRelatedWorkoutPlans
import org.junit.Assert.assertEquals
import org.junit.Test

// Fictional data only. "Related" decides what "Apagar da plataforma" deletes.
class RelatedWorkoutPlansTest {
    private fun plan(
        id: String,
        clientId: String,
        title: String = "Treino A",
        splitLabel: String = "Peito",
        sourcePlanId: String = "",
        createdAtMillis: Long = 1_000L
    ) = WorkoutPlanRecord(
        id = id,
        userId = "pt_ficticio",
        clientId = clientId,
        title = title,
        splitLabel = splitLabel,
        sourcePlanId = sourcePlanId,
        createdAtMillis = createdAtMillis
    )

    private fun relatedIds(target: WorkoutPlanRecord, all: List<WorkoutPlanRecord>) =
        findRelatedWorkoutPlans(target, all).map { it.id }

    @Test
    fun separatelyCreatedPlansWithTheSameNameAreNotRelated() {
        val a = plan("a", "aluno_a", createdAtMillis = 1_000L)
        val b = plan("b", "aluno_b", createdAtMillis = 2_000L)
        val c = plan("c", "aluno_c", title = " treino a ", splitLabel = "PEITO", createdAtMillis = 3_000L)
        assertEquals(listOf("a"), relatedIds(a, listOf(a, b, c)))
    }

    @Test
    fun independentDuplicateNeverDragsTheOriginal() {
        val original = plan("original", "aluno_a", createdAtMillis = 1_000L)
        val copy = plan("copy", "aluno_b", createdAtMillis = 5_000L)
        assertEquals(listOf("copy"), relatedIds(copy, listOf(original, copy)))
    }

    @Test
    fun linkedCopiesStayRelatedEvenWhenRenamed() {
        val model = plan("model", "")
        val copy = plan("copy", "aluno_a", title = "Outro nome", sourcePlanId = "model", createdAtMillis = 2_000L)
        val other = plan("other", "aluno_b", createdAtMillis = 3_000L)
        assertEquals(listOf("model", "copy"), relatedIds(model, listOf(model, copy, other)))
        assertEquals(listOf("model", "copy"), relatedIds(copy, listOf(model, copy, other)))
    }

    @Test
    fun groupLineageStaysRelated() {
        val a = plan("a", "aluno_a", sourcePlanId = "grp_1")
        val b = plan("b", "aluno_b", sourcePlanId = "grp_1")
        assertEquals(listOf("a", "b"), relatedIds(a, listOf(a, b)))
    }

    @Test
    fun legacyCopiesFromTheSameBatchStayRelated() {
        val a = plan("a", "aluno_a", createdAtMillis = 7_000L)
        val b = plan("b", "aluno_b", createdAtMillis = 7_000L)
        val later = plan("later", "aluno_c", createdAtMillis = 9_000L)
        assertEquals(listOf("a", "b"), relatedIds(a, listOf(a, b, later)))
    }

    @Test
    fun sharedTimestampAloneDoesNotRelateDifferentNames() {
        val a = plan("a", "aluno_a")
        val b = plan("b", "aluno_a", title = "Treino B")
        val c = plan("c", "aluno_a", splitLabel = "Pernas")
        assertEquals(listOf("a"), relatedIds(a, listOf(a, b, c)))
    }

    @Test
    fun missingCreationTimestampIsNeverTheSameBatch() {
        val a = plan("a", "aluno_a", createdAtMillis = 0L)
        val b = plan("b", "aluno_b", createdAtMillis = 0L)
        assertEquals(listOf("a"), relatedIds(a, listOf(a, b)))
    }

    @Test
    fun sameNameAndTimestampForOneStudentIsKeptApart() {
        val a = plan("a", "aluno_a")
        val b = plan("b", "aluno_a")
        assertEquals(listOf("a"), relatedIds(a, listOf(a, b)))
    }

    @Test
    fun unassignedModelIsNeverRelatedByTimestamp() {
        val model = plan("model", "")
        val assigned = plan("assigned", "aluno_a")
        assertEquals(listOf("model"), relatedIds(model, listOf(model, assigned)))
        assertEquals(listOf("assigned"), relatedIds(assigned, listOf(model, assigned)))
    }
}
