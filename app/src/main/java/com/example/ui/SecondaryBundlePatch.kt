package com.example.ui

import com.example.data.model.ExerciseRecord
import com.example.data.model.PhysicalAssessmentRecord
import com.example.data.model.WorkoutFeedbackRecord
import com.example.data.model.WorkoutLoadLogRecord
import com.example.data.model.WorkoutPlanItemRecord
import com.example.data.model.WorkoutPlanRecord

/** Pure, immutable reducers that apply server-confirmed single mutations locally (0 extra reads). */
internal object SecondaryBundlePatch {

    fun upsertExercise(list: List<ExerciseRecord>, record: ExerciseRecord): List<ExerciseRecord> =
        (list.filterNot { it.id == record.id } + record)
            .sortedWith(compareBy<ExerciseRecord> { it.muscleGroup }.thenBy { it.name })

    fun deleteExercise(list: List<ExerciseRecord>, id: String): List<ExerciseRecord> =
        list.filterNot { it.id == id }

    fun updatePlanSchedule(
        list: List<WorkoutPlanRecord>,
        planId: String,
        availableFromDate: String,
        activeUntilDate: String?
    ): List<WorkoutPlanRecord> =
        list.map { plan ->
            if (plan.id != planId) {
                plan
            } else {
                plan.copy(
                    availableFromDate = availableFromDate,
                    activeUntilDate = activeUntilDate ?: plan.activeUntilDate
                )
            }
        }

    fun addPlans(
        list: List<WorkoutPlanRecord>,
        added: List<WorkoutPlanRecord>
    ): List<WorkoutPlanRecord> {
        val ids = added.map { it.id }.toSet()
        return (list.filterNot { it.id in ids } + added).sortedByDescending { it.createdAtMillis }
    }

    fun addPlanItems(
        list: List<WorkoutPlanItemRecord>,
        added: List<WorkoutPlanItemRecord>
    ): List<WorkoutPlanItemRecord> {
        val ids = added.map { it.id }.toSet()
        return (list.filterNot { it.id in ids } + added).sortedBy { it.orderIndex }
    }

    fun deletePlans(
        list: List<WorkoutPlanRecord>,
        planIds: Set<String>
    ): List<WorkoutPlanRecord> =
        list.filterNot { it.id in planIds }

    fun deletePlanItems(
        list: List<WorkoutPlanItemRecord>,
        planIds: Set<String>,
        itemIds: Set<String> = emptySet()
    ): List<WorkoutPlanItemRecord> =
        list.filterNot { it.planId in planIds || it.id in itemIds }

    fun upsertPlanItem(
        list: List<WorkoutPlanItemRecord>,
        createdItem: WorkoutPlanItemRecord,
        updatedPrevious: WorkoutPlanItemRecord? = null
    ): List<WorkoutPlanItemRecord> =
        (list
            .filterNot { it.id == createdItem.id }
            .map { item -> if (updatedPrevious != null && item.id == updatedPrevious.id) updatedPrevious else item } +
            createdItem)
            .sortedBy { it.orderIndex }

    fun replacePlanItems(
        list: List<WorkoutPlanItemRecord>,
        updatedItems: List<WorkoutPlanItemRecord>
    ): List<WorkoutPlanItemRecord> {
        if (updatedItems.isEmpty()) return list
        val byId = updatedItems.associateBy { it.id }
        return list.map { byId[it.id] ?: it }
    }

    fun patchPlanItemLoad(
        list: List<WorkoutPlanItemRecord>,
        itemId: String,
        loadKg: String,
        lastLoadKg: String?,
        lastRepsDone: String?,
        lastLoggedAtMillis: Long
    ): List<WorkoutPlanItemRecord> =
        list.map { item ->
            if (item.id != itemId) {
                item
            } else {
                item.copy(
                    loadKg = loadKg,
                    lastLoadKg = lastLoadKg ?: item.lastLoadKg,
                    lastRepsDone = lastRepsDone ?: item.lastRepsDone,
                    lastLoggedAtMillis = lastLoggedAtMillis
                )
            }
        }

    fun removePlanItem(
        list: List<WorkoutPlanItemRecord>,
        itemId: String,
        restoredLone: WorkoutPlanItemRecord? = null
    ): List<WorkoutPlanItemRecord> =
        list.mapNotNull { item ->
            when {
                item.id == itemId -> null
                restoredLone != null && item.id == restoredLone.id -> restoredLone
                else -> item
            }
        }

    fun appendLoadLog(
        list: List<WorkoutLoadLogRecord>,
        record: WorkoutLoadLogRecord
    ): List<WorkoutLoadLogRecord> =
        if (list.any { it.id == record.id }) {
            list
        } else {
            (list + record).sortedBy { it.loggedAtMillis }
        }

    fun upsertAssessment(
        list: List<PhysicalAssessmentRecord>,
        record: PhysicalAssessmentRecord
    ): List<PhysicalAssessmentRecord> =
        (list.filterNot { it.id == record.id } + record).sortedBy { it.dateMillis }

    fun deleteAssessment(
        list: List<PhysicalAssessmentRecord>,
        id: String
    ): List<PhysicalAssessmentRecord> =
        list.filterNot { it.id == id }

    fun upsertFeedback(
        list: List<WorkoutFeedbackRecord>,
        record: WorkoutFeedbackRecord
    ): List<WorkoutFeedbackRecord> =
        (list.filterNot { it.id == record.id } + record).sortedByDescending { it.timestampMillis }

    fun deleteFeedback(
        list: List<WorkoutFeedbackRecord>,
        id: String
    ): List<WorkoutFeedbackRecord> =
        list.filterNot { it.id == id }
}
