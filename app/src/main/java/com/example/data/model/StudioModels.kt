package com.example.data.model

import androidx.annotation.Keep
import com.google.firebase.Timestamp
import com.google.firebase.firestore.DocumentId
import com.google.firebase.firestore.IgnoreExtraProperties
import com.google.firebase.firestore.ServerTimestamp

const val SUPER_ADMIN_EMAIL = "pafm77pedrinho77@gmail.com"

fun isSuperAdminEmail(email: String?): Boolean =
    email?.trim()?.lowercase() == SUPER_ADMIN_EMAIL

@Keep
@IgnoreExtraProperties
data class ClientRecord(
    @DocumentId val id: String = "",
    val userId: String = "",
    val name: String = "",
    val phone: String = "",
    val notes: String = "",
    val active: Boolean = true,
    val newClient: Boolean = false,
    val trainingType: String = "GRUPO",
    val monthlyFeeEur: Double = 0.0,
    val fidelizacaoMonths: Int = 0,
    val fidelizacaoStartMillis: Long = 0L,
    val weeklySessionLimit: Int = 0,
    val fixedSlots: List<String> = emptyList(),
    val loginPinHash: String = "",
    val birthDate: String = "",
    val weeklyGoalSessions: Int = 0,
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

fun normalizeTrainingType(raw: String?): String = when (raw?.trim()?.uppercase()) {
    "PERSONALIZADO" -> "PERSONALIZADO"
    "OUTROS" -> "OUTROS"
    else -> "GRUPO"
}

fun ClientRecord.isOtherNonPayingClient(): Boolean =
    normalizeTrainingType(trainingType) == "OUTROS"

fun trainingTypeShortLabel(raw: String?): String = when (normalizeTrainingType(raw)) {
    "PERSONALIZADO" -> "Personalizado"
    "OUTROS" -> "Outros"
    else -> "Grupo"
}

fun trainingTypeLongLabel(raw: String?): String = when (normalizeTrainingType(raw)) {
    "PERSONALIZADO" -> "Treino Personalizado"
    "OUTROS" -> "Outros (Isento)"
    else -> "Treino em Grupo"
}

@Keep
@IgnoreExtraProperties
data class TrainingWeekRecord(
    @DocumentId val id: String = "",
    val userId: String = "",
    val weekKey: String = "",
    val label: String = "",
    val startDateMillis: Long = 0L,
    val published: Boolean = false,
    val showDayWorkoutTypes: Boolean = false,
    val dayWorkoutTypes: Map<String, String> = emptyMap(),
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

fun TrainingWeekRecord.workoutTypeForDay(dayOfWeek: Int): String {
    if (!showDayWorkoutTypes) return ""
    return dayWorkoutTypes[dayOfWeek.toString()]?.trim().orEmpty()
}

val DEFAULT_DAY_WORKOUT_TYPE_SUGGESTIONS: List<String> = listOf(
    "Full Body",
    "Membros Inferiores",
    "Membros Superiores",
    "Pernas & Glúteos",
    "Peito & Costas",
    "HIIT / Metabólico",
    "Core & Mobilidade",
    "Força",
    "Funcional",
    "Cardio"
)

@Keep
@IgnoreExtraProperties
data class TrainingSessionRecord(
    @DocumentId val id: String = "",
    val userId: String = "",
    val weekKey: String = "",
    val dayOfWeek: Int = 1,
    val dateLabel: String = "",
    val timeLabel: String = "18:00",
    val durationMinutes: Int = 60,
    val capacity: Int = 6,
    val note: String = "",
    val startMillis: Long = 0L,
    val ptPrivatePersonal: Boolean = false,
    val bookedCount: Int? = null,
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

fun TrainingSessionRecord.isPtOnlyPersonalSession(): Boolean {
    if (ptPrivatePersonal) return true
    if (capacity <= 1) return true
    val normalizedNote = note.trim().lowercase()
    return normalizedNote.contains("personalizado") ||
        normalizedNote.contains("personal training") ||
        normalizedNote.contains("só pt") ||
        normalizedNote.contains("so pt")
}

fun shouldBePtPrivatePersonal(
    ptPrivatePersonal: Boolean,
    capacity: Int,
    note: String
): Boolean {
    if (ptPrivatePersonal || capacity <= 1) return true
    val normalizedNote = note.trim().lowercase()
    return normalizedNote.contains("personalizado") ||
        normalizedNote.contains("personal training") ||
        normalizedNote.contains("só pt") ||
        normalizedNote.contains("so pt")
}

fun TrainingSessionRecord.effectiveConfirmedCount(bookings: List<BookingRecord>): Int {
    val localConfirmed = bookings.count { it.sessionId == id && it.status == BookingStatus.CONFIRMED.name }
    val stored = bookedCount
    return if (stored != null) maxOf(0, maxOf(stored, localConfirmed)) else localConfirmed
}

enum class BookingStatus {
    PENDING, CONFIRMED, ALTERED, CANCELLED
}

/**
 * Upcoming classes whose stored count differs from the bookings on screen, with
 * the stored value. The app downloads only recent bookings, so this only flags a
 * class; the server is asked before anything is written.
 */
fun occupancyCandidates(
    sessions: List<TrainingSessionRecord>,
    bookings: List<BookingRecord>,
    sinceMillis: Long
): Map<String, Int?> {
    val visible = bookings.filter { it.status == BookingStatus.CONFIRMED.name }
        .groupingBy { it.sessionId }.eachCount()
    return sessions
        .filter { it.startMillis >= sinceMillis && it.bookedCount != (visible[it.id] ?: 0) }
        .associate { it.id to it.bookedCount }
}

@Keep
@IgnoreExtraProperties
data class BookingRecord(
    @DocumentId val id: String = "",
    val userId: String = "",
    val sessionId: String = "",
    val weekKey: String = "",
    val clientId: String = "",
    val status: String = BookingStatus.PENDING.name,
    val attendanceStatus: String = "",
    val requestedAtMillis: Long = 0L,
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class WeekResponseRecord(
    @DocumentId val id: String = "",
    val userId: String = "",
    val weekKey: String = "",
    val clientId: String = "",
    val status: String = "UNAVAILABLE",
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class PaymentRecord(
    @DocumentId val id: String = "",
    val userId: String = "",
    val clientId: String = "",
    val monthYear: String = "",
    val monthLabel: String = "",
    val amountEur: Double = 0.0,
    val paid: Boolean = true,
    val paidAtMillis: Long = 0L,
    val note: String = "",
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class FidelizacaoRecord(
    @DocumentId val id: String = "",
    val userId: String = "",
    val clientId: String = "",
    val durationMonths: Int = 6,
    val startDateMillis: Long = 0L,
    val endDateMillis: Long = 0L,
    val notes: String = "",
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class ExerciseRecord(
    @DocumentId val id: String = "",
    val userId: String = "",
    val name: String = "",
    val muscleGroup: String = "",
    val equipment: String = "Peso Livre",
    val instructions: String = "",
    val custom: Boolean = false,
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class WorkoutPlanRecord(
    @DocumentId val id: String = "",
    val userId: String = "",
    val clientId: String = "",
    val title: String = "",
    val splitLabel: String = "",
    val availableFromDate: String = "",
    val activeUntilDate: String = "",
    val sourcePlanId: String = "",
    val createdAtMillis: Long = 0L,
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

fun currentLocalIsoDate(): String {
    val cal = java.util.Calendar.getInstance()
    return String.format(
        java.util.Locale.US,
        "%04d-%02d-%02d",
        cal.get(java.util.Calendar.YEAR),
        cal.get(java.util.Calendar.MONTH) + 1,
        cal.get(java.util.Calendar.DAY_OF_MONTH)
    )
}

fun addDaysToIsoDate(baseIso: String, days: Int): String {
    val m = Regex("^(\\d{4})-(\\d{2})-(\\d{2})$").matchEntire(baseIso.trim())
    val cal = java.util.Calendar.getInstance()
    if (m != null) {
        cal.set(m.groupValues[1].toInt(), m.groupValues[2].toInt() - 1, m.groupValues[3].toInt(), 12, 0, 0)
    }
    cal.add(java.util.Calendar.DAY_OF_YEAR, days)
    return String.format(
        java.util.Locale.US,
        "%04d-%02d-%02d",
        cal.get(java.util.Calendar.YEAR),
        cal.get(java.util.Calendar.MONTH) + 1,
        cal.get(java.util.Calendar.DAY_OF_MONTH)
    )
}

fun addMonthsToIsoDate(baseIso: String, months: Int): String {
    val m = Regex("^(\\d{4})-(\\d{2})-(\\d{2})$").matchEntire(baseIso.trim())
    val cal = java.util.Calendar.getInstance()
    if (m != null) {
        cal.set(m.groupValues[1].toInt(), m.groupValues[2].toInt() - 1, m.groupValues[3].toInt(), 12, 0, 0)
    }
    cal.add(java.util.Calendar.MONTH, months)
    return String.format(
        java.util.Locale.US,
        "%04d-%02d-%02d",
        cal.get(java.util.Calendar.YEAR),
        cal.get(java.util.Calendar.MONTH) + 1,
        cal.get(java.util.Calendar.DAY_OF_MONTH)
    )
}

fun formatIsoDatePt(iso: String): String {
    val clean = iso.trim()
    val m = Regex("^(\\d{4})-(\\d{2})-(\\d{2})$").matchEntire(clean) ?: return clean
    return "${m.groupValues[3]}/${m.groupValues[2]}/${m.groupValues[1]}"
}

fun WorkoutPlanRecord.isUnassignedDraft(): Boolean = clientId.isBlank()

fun WorkoutPlanRecord.isScheduledForFuture(todayIso: String = currentLocalIsoDate()): Boolean {
    val d = availableFromDate.trim()
    return d.matches(Regex("^\\d{4}-\\d{2}-\\d{2}$")) && d > todayIso
}

fun WorkoutPlanRecord.isExpiredForStudent(todayIso: String = currentLocalIsoDate()): Boolean {
    val d = activeUntilDate.trim()
    return d.matches(Regex("^\\d{4}-\\d{2}-\\d{2}$")) && d < todayIso
}

fun WorkoutPlanRecord.isAvailableToStudent(todayIso: String = currentLocalIsoDate()): Boolean =
    !isUnassignedDraft() && !isScheduledForFuture(todayIso) && !isExpiredForStudent(todayIso)

data class PlanDeletionBatch(val planIds: List<String>, val itemIds: List<String>)

/**
 * Groups plan deletions so that each plan and its exercises commit atomically.
 * A plan too large for one batch loses its plan document only in the last one.
 * [items] are (itemId, planId) pairs.
 */
fun buildPlanDeletionBatches(
    planIds: List<String>,
    items: List<Pair<String, String>>,
    maxWrites: Int = 400
): List<PlanDeletionBatch> {
    val itemsByPlan = LinkedHashMap<String, LinkedHashSet<String>>()
    planIds.forEach { itemsByPlan[it] = LinkedHashSet() }
    items.forEach { (itemId, planId) -> itemsByPlan[planId]?.add(itemId) }

    val batches = mutableListOf<PlanDeletionBatch>()
    var batchPlans = mutableListOf<String>()
    var batchItems = mutableListOf<String>()
    fun size() = batchPlans.size + batchItems.size
    fun flush() {
        if (size() > 0) batches += PlanDeletionBatch(batchPlans, batchItems)
        batchPlans = mutableListOf()
        batchItems = mutableListOf()
    }

    itemsByPlan.forEach { (planId, itemIds) ->
        if (size() + itemIds.size + 1 > maxWrites) flush()
        itemIds.forEach { itemId ->
            if (size() >= maxWrites) flush()
            batchItems += itemId
        }
        if (size() >= maxWrites) flush()
        batchPlans += planId
    }
    flush()
    return batches
}

fun findRelatedWorkoutPlans(
    targetPlan: WorkoutPlanRecord,
    allPlans: List<WorkoutPlanRecord>
): List<WorkoutPlanRecord> {
    // Only the lineage recorded in sourcePlanId links plans. Name and creation time
    // are never proof, so older copies without it are removed one by one.
    val rootId = targetPlan.sourcePlanId.trim().ifBlank { targetPlan.id }

    return allPlans.filter { p ->
        if (p.id == targetPlan.id) return@filter true
        val pSource = p.sourcePlanId.trim()
        rootId.isNotEmpty() && (p.id == rootId || pSource == rootId || pSource == targetPlan.id)
    }
}

/** Lineage id shared by the copies of one group creation. Random, so two groups never merge. */
fun newPlanGroupId(now: Long): String =
    "grp_${now}_" + java.util.UUID.randomUUID().toString().replace("-", "").take(12)

@Keep
@IgnoreExtraProperties
data class WorkoutPlanItemRecord(
    @DocumentId val id: String = "",
    val userId: String = "",
    val planId: String = "",
    val exerciseId: String = "",
    val exerciseName: String = "",
    val muscleGroup: String = "",
    val sets: Int = 3,
    val reps: String = "10-12",
    val loadKg: String = "",
    val lastLoadKg: String = "",
    val lastRepsDone: String = "",
    val lastLoggedAtMillis: Long = 0L,
    val restSeconds: Int = 90,
    val notes: String = "",
    val orderIndex: Int = 0,
    val supersetGroup: String = "",
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

data class WorkoutExerciseBlock(
    val blockNumber: Int,
    val supersetGroup: String,
    val items: List<WorkoutPlanItemRecord>
) {
    val isGrouped: Boolean
        get() = supersetGroup.isNotBlank() && items.size >= 2

    val groupLabel: String
        get() = when {
            items.size == 2 -> "Bi-set · Sem descanso entre eles"
            items.size == 3 -> "Tri-set · Sem descanso entre eles"
            else -> "Circuito (${items.size}) · Sem descanso entre eles"
        }

    fun itemLabel(indexInBlock: Int): String =
        if (isGrouped) "${blockNumber}${('A' + indexInBlock)}" else "$blockNumber"
}

fun groupWorkoutPlanItems(sortedItems: List<WorkoutPlanItemRecord>): List<WorkoutExerciseBlock> {
    if (sortedItems.isEmpty()) return emptyList()
    val blocks = mutableListOf<WorkoutExerciseBlock>()
    var idx = 0
    var blockNum = 1
    while (idx < sortedItems.size) {
        val current = sortedItems[idx]
        val group = current.supersetGroup.trim()
        if (group.isNotBlank()) {
            val grouped = mutableListOf(current)
            var nextIdx = idx + 1
            while (nextIdx < sortedItems.size && sortedItems[nextIdx].supersetGroup.trim() == group) {
                grouped += sortedItems[nextIdx]
                nextIdx++
            }
            if (grouped.size >= 2) {
                blocks += WorkoutExerciseBlock(blockNumber = blockNum++, supersetGroup = group, items = grouped)
                idx = nextIdx
                continue
            }
        }
        blocks += WorkoutExerciseBlock(blockNumber = blockNum++, supersetGroup = "", items = listOf(current))
        idx++
    }
    return blocks
}

@Keep
@IgnoreExtraProperties
data class WorkoutLoadLogRecord(
    @DocumentId val id: String = "",
    val userId: String = "",
    val clientId: String = "",
    val planId: String = "",
    val planItemId: String = "",
    val exerciseId: String = "",
    val exerciseName: String = "",
    val loadKg: String = "",
    val repsDone: String = "",
    val numericKg: Double = 0.0,
    val loggedAtMillis: Long = 0L,
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class WaitlistEntryRecord(
    @DocumentId val id: String = "",
    val userId: String = "",
    val sessionId: String = "",
    val weekKey: String = "",
    val clientId: String = "",
    val createdAtMillis: Long = 0L,
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class MessageTemplateRecord(
    @DocumentId val id: String = "",
    val userId: String = "",
    val templateKey: String = "",
    val title: String = "",
    val description: String = "",
    val body: String = "",
    val defaultBody: String = "",
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class StudioSettingsRecord(
    @DocumentId val id: String = "",
    val userId: String = "",
    val clientsCanEdit: Boolean = true,
    val cutoffHours: Int = 0,
    val cutoffMinutes: Int? = null,
    val reminderLeadMinutes: Int? = null,
    val whatsappWebMode: Boolean = false,
    val siteBaseUrl: String = "https://newshape.vercel.app",
    val studentPortalCode: String = "",
    val ptWhatsappPhone: String = "",
    val birthDateReminderUntilMillis: Long = 0L,
    val seeded: Boolean = false,
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class PtAccountRecord(
    @DocumentId val id: String = "",
    val uid: String = "",
    val email: String = "",
    val displayName: String = "",
    val status: String = "PENDING",
    val isAdmin: Boolean = false,
    val requestedAtMillis: Long = 0L,
    val reviewedAtMillis: Long = 0L,
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class PtNotificationRecord(
    @DocumentId val id: String = "",
    val userId: String = "",
    val clientId: String = "",
    val clientName: String = "",
    val type: String = "ALTERED",
    val summary: String = "",
    val weekKey: String = "",
    val read: Boolean = false,
    val timestampMillis: Long = 0L,
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

data class StudentWhatsAppAlertPrompt(
    val type: String,
    val title: String,
    val detail: String,
    val whatsappMessage: String
)

fun StudioSettingsRecord.effectiveCutoffMinutes(): Int =
    (cutoffMinutes ?: (cutoffHours * 60)).coerceIn(0, 4320)

fun StudioSettingsRecord.formatCutoffLabel(): String {
    val m = effectiveCutoffMinutes()
    return when {
        m <= 0 -> "sem limite"
        m >= 60 && m % 60 == 0 -> "${m / 60}h"
        else -> "$m min"
    }
}

fun StudioSettingsRecord.effectiveReminderLeadMinutes(): Int =
    (reminderLeadMinutes ?: 60).coerceIn(5, 1440)

fun formatReminderLeadLabel(minutes: Int): String {
    val m = minutes.coerceIn(5, 1440)
    return when {
        m >= 60 && m % 60 == 0 -> "${m / 60}h"
        m > 60 -> "${m / 60}h ${m % 60} min"
        else -> "$m min"
    }
}

@Keep
@IgnoreExtraProperties
data class PhysicalAssessmentRecord(
    @DocumentId val id: String = "",
    val userId: String = "",
    val clientId: String = "",
    val dateMillis: Long = 0L,
    val weightKg: Double = 0.0,
    val ageYears: Int = 25,
    val heightCm: Double = 170.0,
    val sex: String = "M",
    val bodyFatPct: Double = 0.0,
    val muscleMassKg: Double = 0.0,
    val visceralFat: Double = 0.0,
    val bmi: Double = 0.0,
    val bmrKcal: Double = 0.0,
    val notes: String = "",
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

object PhysicalCalculations {
    fun calculateBmi(weightKg: Double, heightCm: Double): Double {
        if (weightKg <= 0.0 || heightCm <= 0.0) return 0.0
        val heightM = heightCm / 100.0
        return weightKg / (heightM * heightM)
    }

    fun calculateBmrMifflinStJeor(
        weightKg: Double,
        heightCm: Double,
        ageYears: Int,
        sex: String
    ): Double {
        if (weightKg <= 0.0 || heightCm <= 0.0 || ageYears <= 0) return 0.0
        val base = (10.0 * weightKg) + (6.25 * heightCm) - (5.0 * ageYears)
        return (if (sex == "F") base - 161.0 else base + 5.0).coerceAtLeast(0.0)
    }

    fun bmiClassification(bmi: Double): String = when {
        bmi <= 0.0 -> "—"
        bmi < 18.5 -> "Abaixo do peso"
        bmi < 25.0 -> "Peso normal"
        bmi < 30.0 -> "Excesso de peso"
        else -> "Obesidade"
    }
}

@Keep
@IgnoreExtraProperties
data class StudioAnnouncementRecord(
    @DocumentId val id: String = "",
    val userId: String = "",
    val title: String = "",
    val message: String = "",
    val durationDays: Int = 7,
    val createdAtMillis: Long = 0L,
    val expiresAtMillis: Long = 0L,
    val active: Boolean = true,
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class AnnouncementReadRecord(
    @DocumentId val id: String = "",
    val userId: String = "",
    val announcementId: String = "",
    val clientId: String = "",
    val clientName: String = "",
    val readAtMillis: Long = 0L,
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class WorkoutFeedbackRecord(
    @DocumentId val id: String = "",
    val userId: String = "",
    val clientId: String = "",
    val clientName: String = "",
    val planId: String = "",
    val planTitle: String = "",
    val rpe: Int = 7,
    val feeling: String = "IDEAL",
    val note: String = "",
    val timestampMillis: Long = 0L,
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

/** Plans and exercises exactly as just written, so the screen needs no new read. */
fun planRecordsFromWrites(
    writes: List<Pair<String, Map<String, Any>>>
): Pair<List<WorkoutPlanRecord>, List<WorkoutPlanItemRecord>> {
    val plans = mutableListOf<WorkoutPlanRecord>()
    val items = mutableListOf<WorkoutPlanItemRecord>()
    writes.forEach { (id, data) ->
        fun text(key: String) = data[key] as? String ?: ""
        fun number(key: String) = (data[key] as? Number)?.toInt() ?: 0
        if ("planId" in data) {
            items += WorkoutPlanItemRecord(
                id = id, userId = text("userId"), planId = text("planId"), exerciseId = text("exerciseId"),
                exerciseName = text("exerciseName"), muscleGroup = text("muscleGroup"), sets = number("sets"),
                reps = text("reps"), loadKg = text("loadKg"), restSeconds = number("restSeconds"),
                notes = text("notes"), orderIndex = number("orderIndex"), supersetGroup = text("supersetGroup")
            )
        } else {
            plans += WorkoutPlanRecord(
                id = id, userId = text("userId"), clientId = text("clientId"), title = text("title"),
                splitLabel = text("splitLabel"), availableFromDate = text("availableFromDate"),
                activeUntilDate = text("activeUntilDate"), sourcePlanId = text("sourcePlanId"),
                createdAtMillis = (data["createdAtMillis"] as? Number)?.toLong() ?: 0L
            )
        }
    }
    return plans to items
}

/** Two exercises done without rest between them: the values written and shown. */
fun linkedItems(
    previous: WorkoutPlanItemRecord,
    current: WorkoutPlanItemRecord,
    newGroupKey: String
): List<WorkoutPlanItemRecord> {
    val key = previous.supersetGroup.trim()
        .ifBlank { current.supersetGroup.trim() }
        .ifBlank { newGroupKey }
        .take(40)
    val rest = if (current.restSeconds <= 0) 90 else current.restSeconds.coerceIn(0, 600)
    return listOf(
        previous.copy(supersetGroup = key, restSeconds = 0),
        current.copy(supersetGroup = key, restSeconds = rest)
    )
}

/** A block of grouped exercises taken apart, each with a rest again. */
fun ungroupedItems(block: List<WorkoutPlanItemRecord>): List<WorkoutPlanItemRecord> {
    val fallbackRest = block.lastOrNull()?.restSeconds?.takeIf { it > 0 } ?: 60
    return block.map {
        it.copy(supersetGroup = "", restSeconds = if (it.restSeconds == 0) fallbackRest else it.restSeconds.coerceIn(0, 600))
    }
}

/** The "last load" to store when a load is recorded; null leaves the stored one. */
fun lastLoadAfter(previous: String?, load: String): String? {
    val before = previous?.trim()?.take(40).orEmpty()
    return when {
        before.isNotBlank() && before != load -> before
        before.isBlank() && load.isNotBlank() -> load
        else -> null
    }
}

/** What recording a load wrote, for the screen. */
data class LoadWrite(
    val loadKg: String,
    val lastLoadKg: String?,
    val lastRepsDone: String?,
    val loggedAtMillis: Long,
    val log: WorkoutLoadLogRecord?
)
