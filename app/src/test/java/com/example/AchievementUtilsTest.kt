package com.example

import com.example.data.model.BookingRecord
import com.example.data.model.BookingStatus
import com.example.data.model.ClientRecord
import com.example.data.model.PhysicalAssessmentRecord
import com.example.data.model.TrainingSessionRecord
import com.example.data.model.WorkoutFeedbackRecord
import com.example.data.model.WorkoutLoadLogRecord
import com.example.ui.computeStudentAchievements
import com.example.ui.getMondayMidnightMillis
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Calendar
import java.util.TimeZone

class AchievementUtilsTest {

    private val lisbon: TimeZone = TimeZone.getTimeZone("Europe/Lisbon")

    private fun millis(year: Int, month1: Int, day: Int, hour: Int = 10, min: Int = 0): Long {
        return Calendar.getInstance(lisbon).apply {
            set(year, month1 - 1, day, hour, min, 0)
            set(Calendar.MILLISECOND, 0)
        }.timeInMillis
    }

    @Test
    fun ignoresFutureCancelledAbsentDuplicateAndInvalidSessions() {
        val now = millis(2026, 12, 23, 12, 0)
        val sessions = listOf(
            TrainingSessionRecord(id = "past-1", startMillis = millis(2026, 12, 21, 9, 0)),
            TrainingSessionRecord(id = "cancelled-1", startMillis = millis(2026, 12, 14, 9, 0)),
            TrainingSessionRecord(id = "absent-1", startMillis = millis(2026, 12, 7, 9, 0)),
            TrainingSessionRecord(id = "invalid-0", startMillis = 0L),
            TrainingSessionRecord(id = "future-1", startMillis = millis(2026, 12, 24, 9, 0)),
            TrainingSessionRecord(id = "future-2", startMillis = millis(2026, 12, 28, 9, 0)),
            TrainingSessionRecord(id = "future-3", startMillis = millis(2027, 1, 4, 9, 0)),
            TrainingSessionRecord(id = "future-4", startMillis = millis(2027, 1, 11, 9, 0))
        )
        val bookings = listOf(
            BookingRecord(id = "b1", clientId = "c1", sessionId = "past-1", status = BookingStatus.CONFIRMED.name, attendanceStatus = ""),
            BookingRecord(id = "b2", clientId = "c1", sessionId = "past-1", status = BookingStatus.CONFIRMED.name, attendanceStatus = "PRESENT"),
            BookingRecord(id = "b3", clientId = "c2", sessionId = "past-1", status = BookingStatus.CONFIRMED.name, attendanceStatus = "PRESENT"),
            BookingRecord(id = "b4", clientId = "c1", sessionId = "cancelled-1", status = BookingStatus.CANCELLED.name),
            BookingRecord(id = "b5", clientId = "c1", sessionId = "absent-1", status = BookingStatus.CONFIRMED.name, attendanceStatus = "ABSENT"),
            BookingRecord(id = "b6", clientId = "c1", sessionId = "invalid-0", status = BookingStatus.CONFIRMED.name),
            BookingRecord(id = "b7", clientId = "c1", sessionId = "future-1", status = BookingStatus.CONFIRMED.name),
            BookingRecord(id = "b8", clientId = "c1", sessionId = "future-2", status = BookingStatus.CONFIRMED.name),
            BookingRecord(id = "b9", clientId = "c1", sessionId = "future-3", status = BookingStatus.CONFIRMED.name),
            BookingRecord(id = "b10", clientId = "c1", sessionId = "future-4", status = BookingStatus.CONFIRMED.name)
        )

        val summary = computeStudentAchievements(
            client = ClientRecord(id = "c1", weeklyGoalSessions = 1),
            bookings = bookings,
            sessions = sessions,
            workoutLoadLogs = emptyList(),
            assessments = emptyList(),
            feedbackItems = emptyList(),
            nowMillis = now,
            timeZone = lisbon
        )

        assertEquals(1, summary.totalWorkouts)
        assertEquals(1, summary.bestStreak)
        assertTrue(summary.badges.first { it.id == "first_workout" }.unlocked)
        assertFalse(summary.badges.first { it.id == "streak_2w" }.unlocked)
        assertFalse(summary.badges.first { it.id == "streak_4w" }.unlocked)
    }

    @Test
    fun unlocksAllEightBadgesAndTracksNextBadge() {
        val now = millis(2026, 12, 23, 18, 0)
        val sessions = mutableListOf<TrainingSessionRecord>()
        val bookings = mutableListOf<BookingRecord>()
        var seq = 0
        for (w in 1..25) {
            for (d in 0..1) {
                seq++
                val start = Calendar.getInstance(lisbon).apply {
                    timeInMillis = millis(2026, 12, 21, 10, 0)
                    add(Calendar.DAY_OF_MONTH, -(w * 7) + d)
                }.timeInMillis
                sessions += TrainingSessionRecord(id = "s$seq", startMillis = start)
                bookings += BookingRecord(id = "b$seq", clientId = "c1", sessionId = "s$seq", status = BookingStatus.CONFIRMED.name)
            }
        }
        val summary = computeStudentAchievements(
            client = ClientRecord(id = "c1", weeklyGoalSessions = 2),
            bookings = bookings,
            sessions = sessions,
            workoutLoadLogs = listOf(
                WorkoutLoadLogRecord(id = "l1", clientId = "c1", exerciseName = "Supino ", numericKg = 40.0, loggedAtMillis = 100L),
                WorkoutLoadLogRecord(id = "l2", clientId = "c1", exerciseName = " supino", numericKg = 42.5, loggedAtMillis = 200L)
            ),
            assessments = listOf(PhysicalAssessmentRecord(id = "a1", clientId = "c1")),
            feedbackItems = listOf(
                WorkoutFeedbackRecord(id = "f1", clientId = "c1"),
                WorkoutFeedbackRecord(id = "f2", clientId = "c1"),
                WorkoutFeedbackRecord(id = "f3", clientId = "c1")
            ),
            nowMillis = now,
            timeZone = lisbon
        )

        assertEquals(50, summary.totalWorkouts)
        assertEquals(25, summary.bestStreak)
        assertEquals(8, summary.unlockedCount)
        assertEquals(0, summary.lockedCount)
        assertNull(summary.nextBadge)
        assertEquals("1 PR(s)", summary.badges.first { it.id == "pr_breaker" }.progressText)
    }

    @Test
    fun handlesDstAndYearBoundariesInEuropeLisbon() {
        assertEquals(
            getMondayMidnightMillis(millis(2026, 12, 31, 22, 0), lisbon),
            getMondayMidnightMillis(millis(2027, 1, 1, 9, 0), lisbon)
        )
        val sessions = listOf(
            TrainingSessionRecord(id = "sp1", startMillis = millis(2026, 3, 24, 10, 0)),
            TrainingSessionRecord(id = "sp2", startMillis = millis(2026, 3, 31, 10, 0)),
            TrainingSessionRecord(id = "fa1", startMillis = millis(2026, 10, 20, 10, 0)),
            TrainingSessionRecord(id = "fa2", startMillis = millis(2026, 10, 27, 10, 0))
        )
        val bookings = sessions.mapIndexed { i, s ->
            BookingRecord(id = "b$i", clientId = "c1", sessionId = s.id, status = BookingStatus.CONFIRMED.name)
        }
        val summary = computeStudentAchievements(
            client = ClientRecord(id = "c1", weeklyGoalSessions = 1),
            bookings = bookings,
            sessions = sessions,
            workoutLoadLogs = emptyList(),
            assessments = emptyList(),
            feedbackItems = emptyList(),
            nowMillis = millis(2026, 11, 5, 12, 0),
            timeZone = lisbon
        )
        assertEquals(4, summary.totalWorkouts)
        assertEquals(2, summary.bestStreak)
        assertTrue(summary.badges.first { it.id == "streak_2w" }.unlocked)
    }
}
