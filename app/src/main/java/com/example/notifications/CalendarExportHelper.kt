package com.example.notifications

import android.content.Context
import android.content.Intent
import android.provider.CalendarContract
import androidx.core.content.FileProvider
import com.example.data.model.TrainingSessionRecord
import com.example.data.model.TrainingWeekRecord
import com.example.data.model.workoutTypeForDay
import java.io.File
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import kotlin.math.max
import kotlin.math.roundToInt
import kotlin.math.roundToLong

object CalendarExportHelper {

    data class NextWorkoutHeadline(
        val dayPart: String,
        val countdown: String,
        val fullLine: String
    )

    fun formatNextWorkoutCountdown(
        startMillis: Long,
        durationMinutes: Int,
        nowMs: Long = System.currentTimeMillis()
    ): String {
        if (startMillis <= 0L) return ""
        val endMillis = startMillis + max(30, durationMinutes) * 60_000L
        if (nowMs in startMillis..endMillis) {
            return "a decorrer agora"
        }
        val diffMs = startMillis - nowMs
        if (diffMs <= 0L) return "a começar"

        val totalMins = max(1L, (diffMs.toDouble() / 60_000.0).roundToLong())
        if (totalMins < 60L) {
            return "em $totalMins min"
        }
        val totalHours = totalMins / 60L
        val remMins = totalMins % 60L
        if (totalHours < 24L) {
            return if (totalHours < 6L && remMins >= 5L) {
                "em ${totalHours}h ${remMins}m"
            } else {
                "em ${totalHours}h"
            }
        }
        val days = (diffMs.toDouble() / 86_400_000.0).roundToInt()
        return if (days <= 1) "em 1 dia" else "em $days dias"
    }

    fun formatNextWorkoutHeadline(
        session: TrainingSessionRecord,
        nowMs: Long = System.currentTimeMillis()
    ): NextWorkoutHeadline {
        val todayCal = Calendar.getInstance().apply {
            timeInMillis = nowMs
            set(Calendar.HOUR_OF_DAY, 0)
            set(Calendar.MINUTE, 0)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }
        val targetCal = Calendar.getInstance().apply {
            timeInMillis = session.startMillis
            set(Calendar.HOUR_OF_DAY, 0)
            set(Calendar.MINUTE, 0)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }
        val diffDays = ((targetCal.timeInMillis - todayCal.timeInMillis).toDouble() / 86_400_000.0).roundToInt()
        val dayLabel = when (diffDays) {
            0 -> "Hoje"
            1 -> "Amanhã"
            else -> session.dateLabel
        }
        val dayPart = "$dayLabel às ${session.timeLabel}"
        val countdown = formatNextWorkoutCountdown(session.startMillis, session.durationMinutes, nowMs)
        val fullLine = if (countdown.isNotBlank()) "$dayPart · $countdown" else dayPart
        return NextWorkoutHeadline(dayPart = dayPart, countdown = countdown, fullLine = fullLine)
    }

    /**
     * Opens the device's Calendar app (Google Calendar, Samsung Calendar, etc.) pre-filled with the
     * confirmed workout (zero runtime permissions required), with an offline .ics fallback.
     */
    fun addWorkoutToCalendar(
        context: Context,
        session: TrainingSessionRecord,
        week: TrainingWeekRecord? = null,
        clientName: String = ""
    ): Boolean {
        if (session.startMillis <= 0L) return false
        val durationMins = max(15, if (session.durationMinutes > 0) session.durationMinutes else 60)
        val endMillis = session.startMillis + durationMins * 60_000L
        val workoutType = week?.workoutTypeForDay(session.dayOfWeek).orEmpty()
        val title = if (workoutType.isNotBlank()) "Treino New Shape — $workoutType" else "Treino New Shape"

        val description = buildString {
            append("Treino confirmado na New Shape ($durationMins min).")
            if (workoutType.isNotBlank()) append("\nTipo de treino: $workoutType")
            if (session.note.isNotBlank()) append("\nNota: ${session.note.trim()}")
            if (clientName.isNotBlank()) append("\nAluno: ${clientName.trim()}")
        }

        val insertIntent = Intent(Intent.ACTION_INSERT).apply {
            data = CalendarContract.Events.CONTENT_URI
            putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, session.startMillis)
            putExtra(CalendarContract.EXTRA_EVENT_END_TIME, endMillis)
            putExtra(CalendarContract.Events.TITLE, title)
            putExtra(CalendarContract.Events.DESCRIPTION, description)
            putExtra(CalendarContract.Events.EVENT_LOCATION, "New Shape")
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }

        return try {
            context.startActivity(insertIntent)
            true
        } catch (_: Exception) {
            openOfflineIcsFallback(context, session, title, description, endMillis)
        }
    }

    private fun openOfflineIcsFallback(
        context: Context,
        session: TrainingSessionRecord,
        title: String,
        description: String,
        endMillis: Long
    ): Boolean {
        return try {
            val reportsDir = File(context.cacheDir, "reports").apply { mkdirs() }
            val safeTime = session.timeLabel.replace(":", "")
            val file = File(reportsDir, "treino_newshape_${session.id}_$safeTime.ics")
            file.writeText(buildIcsContent(session, title, description, endMillis), Charsets.UTF_8)
            val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
            val viewIntent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, "text/calendar")
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(Intent.createChooser(viewIntent, "Adicionar ao calendário").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            true
        } catch (_: Exception) {
            false
        }
    }

    private fun buildIcsContent(
        session: TrainingSessionRecord,
        title: String,
        description: String,
        endMillis: Long
    ): String {
        val fmt = SimpleDateFormat("yyyyMMdd'T'HHmmss'Z'", Locale.US).apply {
            timeZone = TimeZone.getTimeZone("UTC")
        }
        val nowUtc = fmt.format(Date())
        val startUtc = fmt.format(Date(session.startMillis))
        val endUtc = fmt.format(Date(endMillis))
        val uid = "${session.id}-${session.startMillis}@newshape.app"
        return buildString {
            append("BEGIN:VCALENDAR\r\n")
            append("VERSION:2.0\r\n")
            append("PRODID:-//New Shape//App Aluno//PT\r\n")
            append("CALSCALE:GREGORIAN\r\n")
            append("METHOD:PUBLISH\r\n")
            append("BEGIN:VEVENT\r\n")
            append("UID:${escapeIcs(uid)}\r\n")
            append("DTSTAMP:$nowUtc\r\n")
            append("DTSTART:$startUtc\r\n")
            append("DTEND:$endUtc\r\n")
            append("SUMMARY:${escapeIcs(title)}\r\n")
            append("DESCRIPTION:${escapeIcs(description)}\r\n")
            append("LOCATION:New Shape\r\n")
            append("STATUS:CONFIRMED\r\n")
            append("BEGIN:VALARM\r\n")
            append("TRIGGER:-PT30M\r\n")
            append("ACTION:DISPLAY\r\n")
            append("DESCRIPTION:${escapeIcs(title)}\r\n")
            append("END:VALARM\r\n")
            append("END:VEVENT\r\n")
            append("END:VCALENDAR\r\n")
        }
    }

    private fun escapeIcs(raw: String): String =
        raw.replace("\\", "\\\\")
            .replace("\r\n", "\\n")
            .replace("\n", "\\n")
            .replace(",", "\\,")
            .replace(";", "\\;")
}
