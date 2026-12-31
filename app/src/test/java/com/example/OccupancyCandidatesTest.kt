package com.example

import com.example.data.model.BookingRecord
import com.example.data.model.TrainingSessionRecord
import com.example.data.model.occupancyCandidates
import org.junit.Assert.assertEquals
import org.junit.Test

class OccupancyCandidatesTest {
    private fun session(id: String, start: Long, count: Int?) =
        TrainingSessionRecord(id = id, startMillis = start, bookedCount = count)

    private fun booking(sessionId: String, status: String = "CONFIRMED") =
        BookingRecord(sessionId = sessionId, status = status)

    @Test
    fun onlyUpcomingClassesWhoseCountDisagreesAreChecked() {
        val sessions = listOf(
            session("passada", 10, 5),
            session("certa", 200, 1),
            session("errada", 200, 0),
            session("antiga", 200, 2),
            session("sem-campo", 200, null)
        )
        val bookings = listOf(booking("certa"), booking("errada"), booking("errada", "PENDING"))

        assertEquals(
            mapOf("errada" to 0, "antiga" to 2, "sem-campo" to null),
            occupancyCandidates(sessions, bookings, sinceMillis = 100)
        )
    }
}
