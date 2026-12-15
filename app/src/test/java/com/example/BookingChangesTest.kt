package com.example

import com.example.data.BookingAction
import com.example.data.BookingChange
import com.example.data.model.BookingRecord
import com.example.data.nextBookedCount
import com.example.data.planBookingChange
import org.junit.Assert.*
import org.junit.Test

class BookingChangesTest {
    private val pending = BookingRecord(id = "a", userId = "studio", sessionId = "class",
        clientId = "student", weekKey = "2026-W50", status = "PENDING", requestedAtMillis = 123L)
    private val confirmed = pending.copy(status = "CONFIRMED")
    private val cancelled = pending.copy(status = "CANCELLED")

    @Test fun repeatedConfirmationAndUndoCountOnce() {
        for (request in listOf(pending, pending.copy(status = "ALTERED"))) {
            assertEquals(1, planBookingChange("studio", BookingAction.CONFIRM, request, request).delta)
            assertEquals(BookingChange.SKIP, planBookingChange("studio", BookingAction.CONFIRM, request, confirmed))
            assertEquals(-1, planBookingChange("studio", BookingAction.RESTORE, request, confirmed).delta)
            assertEquals(BookingChange.SKIP, planBookingChange("studio", BookingAction.RESTORE, request, request))
        }
    }

    @Test fun repeatedRemovalIsHarmless() {
        assertEquals(-1, planBookingChange("studio", BookingAction.REMOVE, null, confirmed).delta)
        assertEquals(0, planBookingChange("studio", BookingAction.REMOVE, null, pending).delta)
        assertEquals(BookingChange.SKIP, planBookingChange("studio", BookingAction.REMOVE, confirmed, null))
        assertTrue(runCatching { planBookingChange("studio", BookingAction.REMOVE, pending, confirmed) }.isFailure)
    }

    @Test fun staleSelectionCannotReplaceNewerInformation() {
        for (live in listOf(pending.copy(clientId = "other"), pending.copy(sessionId = "other"),
            pending.copy(userId = "other"), pending.copy(requestedAtMillis = 124L),
            pending.copy(attendanceStatus = "PRESENT"), pending.copy(weekKey = "2026-W51"), cancelled)) {
            for (action in BookingAction.entries) {
                assertTrue(runCatching { planBookingChange("studio", action, pending, live) }.isFailure)
            }
        }
    }

    @Test fun cancelledBookingCanBeRestoredOnlyWhenMissing() {
        assertEquals(BookingChange.DELETE, planBookingChange("studio", BookingAction.CONFIRM, cancelled, cancelled))
        assertEquals(BookingChange.RECREATE, planBookingChange("studio", BookingAction.RESTORE, cancelled, null))
        assertEquals(BookingChange.SKIP, planBookingChange("studio", BookingAction.RESTORE, cancelled, cancelled))
        assertTrue(runCatching { planBookingChange("studio", BookingAction.RESTORE, cancelled, confirmed) }.isFailure)
    }

    @Test fun legacyAndInvalidCountsAreNeverInvented() {
        assertNull(nextBookedCount(null,1))
        assertEquals(1L,nextBookedCount(3L,-2)!!)
        assertEquals(0L,nextBookedCount(0L,-1)!!)
        assertEquals(7L,nextBookedCount(6L,1)!!)
        for (count in listOf("1", 1.5, -1L, 200L)) {
            assertTrue(runCatching { nextBookedCount(count,1) }.isFailure)
        }
    }
}
