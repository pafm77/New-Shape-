package com.example

import com.example.data.model.BookingRecord
import com.example.data.model.TrainingSessionRecord
import com.example.data.model.WorkoutLoadLogRecord
import com.example.ui.AchievementLoadProgress
import com.example.ui.achievementLoadProgress
import com.example.ui.AchievementAttendance
import com.example.ui.achievementAttendance
import org.junit.Assert.assertEquals
import org.junit.Test
import java.util.Calendar

class AchievementAttendanceTest {
    private fun date(day: Int): Long = Calendar.getInstance().apply {
        clear()
        set(2026, Calendar.DECEMBER, day, 12, 0)
    }.timeInMillis
    private fun session(id: String, day: Int) = TrainingSessionRecord(id = id, startMillis = date(day))
    private fun booking(id: String) = BookingRecord(clientId = "own", sessionId = id, status = "CONFIRMED", attendanceStatus = "PRESENT")

    @Test fun ownConfirmedPastSessionsCountOnce() {
        val sessions = listOf(session("a",1),session("b",2),session("future",15),session("absent",3),session("foreign",4),session("pending",5))
        val bookings = listOf(booking("a"),booking("a"),booking("b").copy(attendanceStatus = ""),booking("future"),booking("absent").copy(attendanceStatus = "ABSENT"),booking("foreign").copy(clientId = "other"),booking("pending").copy(status = "PENDING"),booking("missing"))
        assertEquals(AchievementAttendance(2,1),achievementAttendance("own",bookings,sessions,2,date(13)))
    }
    @Test fun futureWeekDoesNotCountTowardStreak() {
        val sessions = listOf(session("w1",1),session("w2",8),session("w3",15))
        assertEquals(AchievementAttendance(2,2),achievementAttendance("own",sessions.map { booking(it.id) },sessions,1,date(13)))
    }
    @Test fun emptyHistoryUnlocksNoAttendanceBadges() {
        assertEquals(AchievementAttendance(0,0),achievementAttendance("own",listOf(booking("missing")),emptyList(),1,date(13)))
    }

    private fun load(name: String, kg: Double, time: Long) =
        WorkoutLoadLogRecord(clientId = "own", exerciseName = name, numericKg = kg, loggedAtMillis = time)

    @Test fun loadProgressUsesEarliestAndPeakPerExercise() {
        val logs = listOf(load(" Remo", 13.0, 3), load("remo ", 10.0, 1), load("REMO", 8.0, 4),
            load("B", 10.0, 1), load("b", 10.05, 2), load("C", 14.0, 1), load("C", 12.0, 1))
        assertEquals(AchievementLoadProgress(1, 3), achievementLoadProgress("own", logs))
    }

    @Test fun invalidAndForeignLoadsDoNotCount() {
        val logs = listOf(load(" ", 4.0, 1), load("A", Double.NaN, 1), load("B", 0.0, 2),
            load("C", Double.POSITIVE_INFINITY, 3), load("D", 10.0, 4).copy(clientId = "other"))
        assertEquals(AchievementLoadProgress(0, 0), achievementLoadProgress("own", logs))
    }
}
