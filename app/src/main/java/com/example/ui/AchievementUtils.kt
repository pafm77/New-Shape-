package com.example.ui

import com.example.data.model.BookingRecord
import com.example.data.model.BookingStatus
import com.example.data.model.ClientRecord
import com.example.data.model.PhysicalAssessmentRecord
import com.example.data.model.TrainingSessionRecord
import com.example.data.model.WorkoutFeedbackRecord
import com.example.data.model.WorkoutLoadLogRecord
import java.util.Calendar
import java.util.TimeZone

data class AchievementBadgeState(
    val id: String,
    val title: String,
    val subtitle: String,
    val unlocked: Boolean,
    val current: Int,
    val target: Int,
    val progressRatio: Float,
    val progressText: String
)

data class AchievementSummaryState(
    val goal: Int,
    val totalWorkouts: Int,
    val bestStreak: Int,
    val prProgressionCount: Int,
    val loggedExercisesCount: Int,
    val assessmentsCount: Int,
    val feedbackCount: Int,
    val unlockedCount: Int,
    val lockedCount: Int,
    val overallRatio: Float,
    val nextBadge: AchievementBadgeState?,
    val badges: List<AchievementBadgeState>
)

/**
 * Computes Monday 00:00:00.000 in the supplied timezone using calendar arithmetic
 * so Europe/Lisbon DST transitions (23h/25h days) remain exact.
 */
fun getMondayMidnightMillis(epochMillis: Long, timeZone: TimeZone = TimeZone.getDefault()): Long {
    val cal = Calendar.getInstance(timeZone).apply {
        timeInMillis = epochMillis
        set(Calendar.HOUR_OF_DAY, 0)
        set(Calendar.MINUTE, 0)
        set(Calendar.SECOND, 0)
        set(Calendar.MILLISECOND, 0)
    }
    val dow = cal.get(Calendar.DAY_OF_WEEK)
    val diff = if (dow == Calendar.SUNDAY) -6 else Calendar.MONDAY - dow
    cal.add(Calendar.DAY_OF_MONTH, diff)
    return cal.timeInMillis
}

/**
 * Pure in-memory student achievements calculator.
 * Zero network or Firestore calls. Strictly excludes future sessions,
 * cancelled/waitlist bookings, ABSENT records, invalid timestamps, and duplicates.
 */
fun computeStudentAchievements(
    client: ClientRecord,
    bookings: List<BookingRecord>,
    sessions: List<TrainingSessionRecord>,
    workoutLoadLogs: List<WorkoutLoadLogRecord>,
    assessments: List<PhysicalAssessmentRecord>,
    feedbackItems: List<WorkoutFeedbackRecord>,
    nowMillis: Long = System.currentTimeMillis(),
    timeZone: TimeZone = TimeZone.getDefault()
): AchievementSummaryState {
    val goal = when {
        client.weeklyGoalSessions > 0 -> client.weeklyGoalSessions
        client.weeklySessionLimit > 0 -> client.weeklySessionLimit
        else -> 2
    }

    val sessionStartById = sessions.associate { it.id to it.startMillis }
    val countedSessionIds = mutableSetOf<String>()
    val countByWeek = mutableMapOf<Long, Int>()

    bookings.forEach { b ->
        if (b.clientId != client.id) return@forEach
        if (b.status != BookingStatus.CONFIRMED.name) return@forEach
        if (b.attendanceStatus == "ABSENT") return@forEach
        if (!countedSessionIds.add(b.sessionId)) return@forEach

        val startMillis = sessionStartById[b.sessionId] ?: return@forEach
        if (startMillis <= 0L || startMillis > nowMillis) {
            countedSessionIds.remove(b.sessionId)
            return@forEach
        }

        val wk = getMondayMidnightMillis(startMillis, timeZone)
        countByWeek[wk] = (countByWeek[wk] ?: 0) + 1
    }

    val totalWorkouts = countedSessionIds.size

    val metWeeks = countByWeek.filterValues { it >= goal }.keys.sorted()
    var bestStreak = 0
    var run = 0
    var prevWeek: Long? = null
    metWeeks.forEach { wk ->
        if (prevWeek != null) {
            val expectedNext = Calendar.getInstance(timeZone).apply {
                timeInMillis = prevWeek!!
                add(Calendar.DAY_OF_MONTH, 7)
            }.timeInMillis
            run = if (expectedNext == wk) run + 1 else 1
        } else {
            run = 1
        }
        if (run > bestStreak) bestStreak = run
        prevWeek = wk
    }

    val clientLogs = workoutLoadLogs.filter { it.clientId == client.id && it.numericKg.isFinite() && it.numericKg > 0.0 }
    val logsByExercise = clientLogs
        .groupBy { it.exerciseName.trim().lowercase() }
        .filterKeys { it.isNotEmpty() }

    val prProgressionCount = logsByExercise.values.count { list ->
        val sorted = list.sortedBy { it.loggedAtMillis }
        sorted.size >= 2 && sorted.maxOf { it.numericKg } > sorted.first().numericKg + 0.05
    }
    val loggedExercisesCount = logsByExercise.size
    val prUnlocked = prProgressionCount > 0 || loggedExercisesCount >= 3

    val assessCount = assessments.count { it.clientId == client.id }
    val fbCount = feedbackItems.count { it.clientId == client.id }
    val trackingUnlocked = assessCount >= 2 || fbCount >= 3

    fun ratio(cur: Int, target: Int): Float =
        if (target <= 0) 0f else (cur.toFloat() / target.toFloat()).coerceIn(0f, 1f)

    val badges = listOf(
        AchievementBadgeState(
            id = "first_workout",
            title = "Primeiro Passo",
            subtitle = "1º treino concluído",
            unlocked = totalWorkouts >= 1,
            current = totalWorkouts.coerceAtMost(1),
            target = 1,
            progressRatio = ratio(totalWorkouts, 1),
            progressText = "${totalWorkouts.coerceAtMost(1)}/1"
        ),
        AchievementBadgeState(
            id = "ten_workouts",
            title = "Em Ritmo",
            subtitle = "10 treinos feitos",
            unlocked = totalWorkouts >= 10,
            current = totalWorkouts.coerceAtMost(10),
            target = 10,
            progressRatio = ratio(totalWorkouts, 10),
            progressText = "${totalWorkouts.coerceAtMost(10)}/10"
        ),
        AchievementBadgeState(
            id = "twentyfive_workouts",
            title = "Dedicação Total",
            subtitle = "25 treinos feitos",
            unlocked = totalWorkouts >= 25,
            current = totalWorkouts.coerceAtMost(25),
            target = 25,
            progressRatio = ratio(totalWorkouts, 25),
            progressText = "${totalWorkouts.coerceAtMost(25)}/25"
        ),
        AchievementBadgeState(
            id = "fifty_workouts",
            title = "Lenda New Shape",
            subtitle = "50 treinos feitos",
            unlocked = totalWorkouts >= 50,
            current = totalWorkouts.coerceAtMost(50),
            target = 50,
            progressRatio = ratio(totalWorkouts, 50),
            progressText = "${totalWorkouts.coerceAtMost(50)}/50"
        ),
        AchievementBadgeState(
            id = "streak_2w",
            title = "Ritmo Certo",
            subtitle = "2 semanas seguidas",
            unlocked = bestStreak >= 2,
            current = bestStreak.coerceAtMost(2),
            target = 2,
            progressRatio = ratio(bestStreak, 2),
            progressText = "${bestStreak.coerceAtMost(2)}/2 sem."
        ),
        AchievementBadgeState(
            id = "streak_4w",
            title = "Mês Perfeito",
            subtitle = "4 semanas seguidas",
            unlocked = bestStreak >= 4,
            current = bestStreak.coerceAtMost(4),
            target = 4,
            progressRatio = ratio(bestStreak, 4),
            progressText = "${bestStreak.coerceAtMost(4)}/4 sem."
        ),
        AchievementBadgeState(
            id = "pr_breaker",
            title = "Quebra-Recordes",
            subtitle = "Subiu carga / PR",
            unlocked = prUnlocked,
            current = if (prUnlocked) 1 else loggedExercisesCount.coerceAtMost(3),
            target = if (prUnlocked) 1 else 3,
            progressRatio = if (prUnlocked) 1f else ratio(loggedExercisesCount, 3),
            progressText = if (prProgressionCount > 0) "$prProgressionCount PR(s)" else "${loggedExercisesCount.coerceAtMost(3)}/3 ex."
        ),
        AchievementBadgeState(
            id = "tracker",
            title = "Foco & Evolução",
            subtitle = "2 avaliações ou 3 feedbacks",
            unlocked = trackingUnlocked,
            current = if (trackingUnlocked) 1 else assessCount.coerceAtMost(2),
            target = if (trackingUnlocked) 1 else 2,
            progressRatio = if (trackingUnlocked) 1f else maxOf(ratio(assessCount, 2), ratio(fbCount, 3)),
            progressText = when {
                trackingUnlocked -> "Ativo ✓"
                fbCount > 0 && assessCount == 0 -> "$fbCount/3 feedback"
                else -> "$assessCount/2 aval."
            }
        )
    )

    val unlockedCount = badges.count { it.unlocked }
    val lockedBadges = badges.filter { !it.unlocked }
    val nextBadge = lockedBadges.maxByOrNull { it.progressRatio }

    return AchievementSummaryState(
        goal = goal,
        totalWorkouts = totalWorkouts,
        bestStreak = bestStreak,
        prProgressionCount = prProgressionCount,
        loggedExercisesCount = loggedExercisesCount,
        assessmentsCount = assessCount,
        feedbackCount = fbCount,
        unlockedCount = unlockedCount,
        lockedCount = lockedBadges.size,
        overallRatio = if (badges.isNotEmpty()) unlockedCount.toFloat() / badges.size.toFloat() else 0f,
        nextBadge = nextBadge,
        badges = badges
    )
}
