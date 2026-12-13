package com.example

import com.example.data.model.BookingRecord
import com.example.data.model.TrainingSessionRecord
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
}
