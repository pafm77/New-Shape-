package com.example.ui

import com.example.data.model.BookingRecord
import com.example.data.model.TrainingSessionRecord
import java.util.Calendar

data class AchievementAttendance(val totalWorkouts: Int, val bestStreak: Int)

// Same local-history criterion as web. No reads, writes or repository dependency.
fun achievementAttendance(
    clientId: String,
    bookings: List<BookingRecord>,
    sessions: List<TrainingSessionRecord>,
    goal: Int,
    now: Long
): AchievementAttendance {
    val starts = sessions.associate { it.id to it.startMillis }
    val counted = mutableSetOf<String>()
    val byWeek = mutableMapOf<Long, Int>()
    for (b in bookings) {
        if (b.clientId != clientId || b.status != "CONFIRMED" || b.attendanceStatus == "ABSENT") continue
        val start = starts[b.sessionId] ?: continue
        if (start <= 0L || start > now || !counted.add(b.sessionId)) continue
        val week = Calendar.getInstance().apply {
            timeInMillis = start
            set(Calendar.HOUR_OF_DAY, 0)
            set(Calendar.MINUTE, 0)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
            val offset = (get(Calendar.DAY_OF_WEEK) + 5) % 7
            add(Calendar.DAY_OF_MONTH, -offset)
        }.timeInMillis
        byWeek[week] = (byWeek[week] ?: 0) + 1
    }
    var best = 0
    var run = 0
    var previous: Long? = null
    for (week in byWeek.filterValues { it >= goal.coerceAtLeast(1) }.keys.sorted()) {
        val next = previous?.let { prior ->
            Calendar.getInstance().apply {
                timeInMillis = prior
                add(Calendar.DAY_OF_MONTH, 7)
            }.timeInMillis
        }
        run = if (next == week) run + 1 else 1
        best = maxOf(best, run)
        previous = week
    }
    return AchievementAttendance(counted.size, best)
}
