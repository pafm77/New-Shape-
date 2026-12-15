package com.example.data

import com.example.data.model.BookingRecord
import com.example.data.model.BookingStatus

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
        expected.attendanceStatus != current.attendanceStatus)) staleBooking()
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
