package com.example.data

import com.example.data.model.ClientRecord
import java.text.Normalizer

private val accentMarks = Regex("\\p{InCombiningDiacriticalMarks}+")
private fun normalizedName(value: String) =
    Normalizer.normalize(value.trim(), Normalizer.Form.NFD).replace(accentMarks, "").lowercase()

internal fun bookingClientFilter(query: String): (ClientRecord) -> Boolean {
    val name = normalizedName(query)
    val digits = query.filter(Char::isDigit)
    return { client ->
        name.isEmpty() || normalizedName(client.name).contains(name) ||
            (digits.isNotEmpty() && client.phone.filter(Char::isDigit).contains(digits))
    }
}

internal fun selectedBookingClient(visible: List<ClientRecord>, selectedId: String): ClientRecord? =
    visible.find { it.id == selectedId } ?: visible.firstOrNull()
