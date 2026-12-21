package com.example.data

import com.example.data.model.BookingRecord
import com.example.data.model.BookingStatus
import com.example.data.model.WaitlistEntryRecord

internal data class TrainerPlacement(
    val sessionId: String, val weekKey: String, val clientId: String,
    val booking: BookingRecord? = null, val swap: Boolean = false, val entry: WaitlistEntryRecord? = null
)

// Scope the pending commands to a single login. Only the set operations are
// synchronized, so unrelated requests never wait for another Firestore call.
internal class TrainerPlacementGuard {
    private val pending = java.util.IdentityHashMap<Any, MutableSet<TrainerPlacement>>()

    suspend fun run(owner: Any, request: TrainerPlacement, commit: suspend () -> Unit) {
        synchronized(pending) {
            check(pending.getOrPut(owner) { mutableSetOf() }.add(request)) {
                "Marcação já em curso. Aguarda um momento."
            }
        }
        try {
            commit()
        } finally {
            synchronized(pending) {
                val commands = pending.getValue(owner)
                commands.remove(request)
                if (commands.isEmpty()) pending.remove(owner)
            }
        }
    }
}

internal enum class BookingAction { CONFIRM, RESTORE, REMOVE }
internal enum class BookingChange(val delta: Int) {
    SKIP(0), DELETE(0), REMOVE_CONFIRMED(-1), CONFIRM(1), RESTORE(-1), RECREATE(0)
}

private fun staleBooking(): Nothing =
    error("A marcação foi alterada. Atualiza a agenda antes de continuar.")

internal fun planBookingChange(
    uid: String, action: BookingAction, expected: BookingRecord?, current: BookingRecord?
): BookingChange {
    if (expected != null && expected.userId != uid) staleBooking()
    if (current == null) {
        if (action == BookingAction.REMOVE) return BookingChange.SKIP
        if (expected?.status != BookingStatus.CANCELLED.name) staleBooking()
        return if (action == BookingAction.RESTORE) BookingChange.RECREATE else BookingChange.SKIP
    }
    if (current.userId != uid || current.sessionId.isBlank() || current.clientId.isBlank() ||
        BookingStatus.entries.none { it.name == current.status }) staleBooking()
    if (expected != null && (expected.id != current.id || expected.clientId != current.clientId ||
        expected.weekKey != current.weekKey || expected.sessionId != current.sessionId ||
        expected.requestedAtMillis != current.requestedAtMillis ||
        expected.makeup != current.makeup || expected.attendanceStatus != current.attendanceStatus)) staleBooking()
    if (action == BookingAction.REMOVE) {
        if (expected != null && expected.status != current.status) staleBooking()
        return if (current.status == BookingStatus.CONFIRMED.name) BookingChange.REMOVE_CONFIRMED
        else BookingChange.DELETE
    }
    if (expected == null) staleBooking()
    if (action == BookingAction.RESTORE) {
        if (current.status == expected.status) return BookingChange.SKIP
        if (current.status != BookingStatus.CONFIRMED.name ||
            expected.status !in listOf(BookingStatus.PENDING.name, BookingStatus.ALTERED.name)) staleBooking()
        return BookingChange.RESTORE
    }
    if (current.status == BookingStatus.CONFIRMED.name && expected.status != BookingStatus.CANCELLED.name)
        return BookingChange.SKIP
    if (current.status != expected.status) staleBooking()
    return if (current.status == BookingStatus.CANCELLED.name) BookingChange.DELETE else BookingChange.CONFIRM
}

internal fun nextBookedCount(observed: Any?, delta: Int): Long? {
    // Older sessions without a stored counter use the existing server reconciliation.
    if (observed == null) return null
    if (observed !is Long || observed !in 0L..200L || observed + delta > 200L) staleBooking()
    return maxOf(0L, observed + delta)
}

internal data class StudentWeekPlan(
    val removed: List<Pair<BookingRecord, Boolean>>,
    val added: List<String>,
    val newStatus: String
)

internal fun planStudentWeek(
    uid: String, weekKey: String, clientId: String, live: List<BookingRecord>,
    previous: List<BookingRecord>, selected: Set<String>, unavailable: Boolean
): StudentWeekPlan {
    val prior = previous.associateBy { it.id }
    if (prior.size != live.size || prior.size != previous.size) staleBooking()
    for (booking in live) {
        val expected = prior[booking.id] ?: staleBooking()
        if (booking.clientId != clientId || booking.weekKey != weekKey ||
            booking.status == BookingStatus.CANCELLED.name) staleBooking()
        planBookingChange(uid, BookingAction.REMOVE, expected, booking)
    }
    val active = live.sortedWith(compareBy<BookingRecord> { it.status != BookingStatus.CONFIRMED.name }
        .thenBy { it.requestedAtMillis }.thenBy { it.id })
    val changed = active.any { it.status == BookingStatus.CONFIRMED.name || it.status == BookingStatus.ALTERED.name }
    val seen = mutableSetOf<String>()
    val removed = mutableListOf<Pair<BookingRecord, Boolean>>()
    for (booking in active) {
        val first = seen.add(booking.sessionId)
        if (!first || booking.sessionId !in selected) {
            removed.add(booking to (first && !unavailable && selected.isEmpty() && changed))
        }
    }
    return StudentWeekPlan(removed,selected.filter { it !in seen },
        if (changed) BookingStatus.ALTERED.name else BookingStatus.PENDING.name)
}

internal fun studentBookingIds(
    uid: String, weekKey: String, clientId: String, ids: List<String>, count: Int
): List<String> {
    val base = (listOf(uid,weekKey,clientId) + ids.sorted()).joinToString("\u0000")
    return List(count) { i ->
        val bytes = (base + "\u0000" + i).toByteArray(Charsets.UTF_8)
        val digest = java.security.MessageDigest.getInstance("SHA-256").digest(bytes)
        "ns2_" + digest.joinToString("") { (it.toInt() and 255).toString(16).padStart(2,'0') }
    }
}
