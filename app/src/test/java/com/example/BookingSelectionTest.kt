package com.example

import com.example.data.SeedCatalog
import com.example.data.bookingClientFilter
import com.example.data.model.ClientRecord
import com.example.data.model.TrainingWeekRecord
import com.example.data.selectedBookingClient
import org.junit.Assert.*
import org.junit.Test
import java.util.Calendar

class BookingSelectionTest {
    private val clients = listOf(
        ClientRecord(id = "a", name = "João Teste", phone = "000 000 001"),
        ClientRecord(id = "b", name = "Inês Teste", phone = "000 000 002"),
        ClientRecord(id = "c", name = "Luís Teste")
    )

    @Test fun searchNormalizesNamesAndPhonesWithoutChangingProfiles() {
        for ((query, expected) in listOf(
            " João " to "a", "JOAO" to "a", "ine\u0302s" to "b", "000 002" to "b",
            "luis" to "c", "TestE" to "abc", "  " to "abc", "outra" to "", "999" to ""
        )) {
            assertEquals(expected, clients.filter(bookingClientFilter(query)).joinToString("") { it.id })
        }
        assertEquals("João Teste", clients.first().name)
        assertEquals("000 000 002", clients[1].phone)
    }

    @Test fun selectionMustBelongToVisibleResults() {
        assertSame(clients[1], selectedBookingClient(clients, "b"))
        assertSame(clients[1], selectedBookingClient(clients.filter(bookingClientFilter("ines")), "a"))
        assertSame(clients[2], selectedBookingClient(clients.drop(2), "b"))
        assertNull(selectedBookingClient(emptyList(), "b"))
    }

    private fun week(time: Long): TrainingWeekRecord {
        val monday = SeedCatalog.mondayOf(time)
        return TrainingWeekRecord(weekKey = SeedCatalog.formatWeekKey(monday),
            startDateMillis = monday.timeInMillis, published = true)
    }

    @Test fun sundayOnlyChangesTheStudentBookingWeek() {
        for ((year, month, day) in listOf(
            Triple(2026, 3, 29), Triple(2026, 10, 25), Triple(2027, 1, 3), Triple(2028, 12, 31)
        )) {
            val calendar = Calendar.getInstance().apply {
                clear()
                set(year, month - 1, day, 0, 5)
            }
            val sunday = calendar.timeInMillis
            val previous = week(sunday)
            calendar.add(Calendar.DAY_OF_YEAR, 1)
            val next = week(calendar.timeInMillis)
            calendar.add(Calendar.DAY_OF_YEAR, 7)
            val later = week(calendar.timeInMillis)
            val weeks = listOf(later, previous, next)
            assertEquals(listOf(later, next), SeedCatalog.filterStudentBookingWeeks(weeks, sunday))
            assertEquals(next, SeedCatalog.pickStudentDefaultWeek(weeks, sunday))
            assertEquals(later, SeedCatalog.pickStudentDefaultWeek(listOf(previous, later), sunday))
            assertNull(SeedCatalog.pickStudentDefaultWeek(listOf(previous), sunday))
            assertEquals(previous, SeedCatalog.pickDefaultWeekForDate(weeks, sunday))
            calendar.timeInMillis = SeedCatalog.studentBookingTargetMillis(sunday)
            assertEquals(Calendar.MONDAY, calendar.get(Calendar.DAY_OF_WEEK))
            calendar.timeInMillis = sunday
            repeat(6) {
                calendar.add(Calendar.DAY_OF_YEAR, -1)
                val weekday = calendar.timeInMillis
                assertEquals(weeks, SeedCatalog.filterStudentBookingWeeks(weeks, weekday))
                assertEquals(previous, SeedCatalog.pickStudentDefaultWeek(weeks, weekday))
            }
        }
    }
}
