package com.example

import com.example.data.BookingAction
import com.example.data.BookingChange
import com.example.data.TrainerPlacement
import com.example.data.TrainerPlacementGuard
import com.example.data.model.BookingRecord
import com.example.data.model.WaitlistEntryRecord
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.async
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.runBlocking
import com.example.data.nextBookedCount
import com.example.data.planBookingChange
import com.example.data.planStudentWeek
import com.example.data.studentBookingIds
import org.junit.Assert.*
import org.junit.Test

class BookingChangesTest {
    private val pending = BookingRecord(id = "a", userId = "studio", sessionId = "class",
        clientId = "student", weekKey = "2026-W50", status = "PENDING", requestedAtMillis = 123L)
    private val confirmed = pending.copy(status = "CONFIRMED")
    private val cancelled = pending.copy(status = "CANCELLED")

    @Test fun onlyConcurrentIdenticalTrainerActionsAreBlocked() = runBlocking {
        val guard = TrainerPlacementGuard()
        val owner = Any()
        val manual = TrainerPlacement("target", "2026-W50", "student")
        val wait = WaitlistEntryRecord(id = "wait", createdAtMillis = 123L)
        for (request in listOf(manual, manual.copy(booking = pending),
            manual.copy(booking = confirmed, swap = true), manual.copy(entry = wait))) {
            val entered = CompletableDeferred<Unit>()
            val release = CompletableDeferred<Unit>()
            var queries = 0
            val first = async {
                guard.run(owner, request) { queries++; entered.complete(Unit); release.await() }
            }
            entered.await()
            repeat(2) {
                val duplicate = runCatching { guard.run(owner, request.copy()) { queries++ } }
                assertTrue(duplicate.exceptionOrNull() is IllegalStateException)
            }
            assertEquals(1, queries)
            guard.run(Any(), request) { queries++ }
            guard.run(owner, request.copy(clientId = "other")) { queries++ }
            guard.run(owner, request.copy(weekKey = "2026-W51")) { queries++ }
            guard.run(owner, request.copy(sessionId = "other")) { queries++ }
            release.complete(Unit)
            first.await()
            guard.run(owner, request) { queries++ }
            assertEquals(6, queries)
        }
    }

    @Test fun changedRequestFailureAndCancellationAllowAnotherAttempt() = runBlocking {
        val guard = TrainerPlacementGuard()
        val owner = Any()
        val move = TrainerPlacement("target", "2026-W50", "student", booking = pending)
        val entered = CompletableDeferred<Unit>()
        val first = async {
            guard.run(owner, move) { entered.complete(Unit); CompletableDeferred<Unit>().await() }
        }
        entered.await()
        guard.run(owner, move.copy(booking = confirmed)) { }
        guard.run(owner, move.copy(booking = pending.copy(id = "another"))) { }
        guard.run(owner, move.copy(swap = true)) { }
        first.cancelAndJoin()
        val failed = runCatching { guard.run(owner, move) { error("offline") } }
        assertEquals("offline", failed.exceptionOrNull()?.message)
        guard.run(owner, move) { }
    }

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
            pending.copy(attendanceStatus = "PRESENT"), pending.copy(makeup = true), pending.copy(weekKey = "2026-W51"), cancelled)) {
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

    @Test fun matchingWeekStateUsesExactlyTheSameIdsAsWeb() {
        val ids = studentBookingIds("studio","2026-W50","student",listOf("z","abc"),2)
        assertEquals("ns2_6824e4700092614de429ac9d0472bc1ebfc1615edbdddddadc6af9b92c2b8a95",ids[0])
        assertEquals(ids.first(),studentBookingIds("studio","2026-W50","student",listOf("abc","z"),1).first())
        assertNotEquals(ids[0],ids[1])
    }

    @Test fun staleWeekCannotResurrectOrDeleteBookings() {
        for (prior in listOf(emptyList(),listOf(pending),listOf(confirmed.copy(weekKey="2026-W49")))) {
            assertTrue(runCatching {
                planStudentWeek("studio","2026-W50","student",listOf(confirmed),prior,emptySet(),false)
            }.isFailure)
        }
    }

    @Test fun cancellationPreservesOnlyOneAcknowledgementPerSession() {
        val live = listOf(confirmed,pending.copy(id="duplicate"))
        val plan = planStudentWeek("studio","2026-W50","student",live,live,emptySet(),false)
        assertEquals(listOf(true,false),plan.removed.map { it.second })
        val unavailable = planStudentWeek("studio","2026-W50","student",live,live,emptySet(),true)
        assertTrue(unavailable.removed.none { it.second })
    }
}
