package com.example.data

import com.example.data.model.*
import java.util.Calendar
import java.util.Locale
import java.util.TimeZone

object SeedCatalog {

    val defaultMuscleGroups: List<String> = ExerciseTableCatalog.defaultMuscleGroups

    val defaultExercises: List<ExerciseRecord>
        get() = ExerciseTableCatalog.csvTableExercises

    val defaultTemplates: List<MessageTemplateRecord> = listOf(
        MessageTemplateRecord(
            id = "CONVITE",
            templateKey = "CONVITE",
            title = "Convite da semana",
            description = "Enviado para a lista de transmissão ao publicar a semana.",
            body = "Olá! Já estão disponíveis os treinos da semana ({semana}) 👇\n{link}\nEscolhe os teus horários! 💪 New Shape",
            defaultBody = "Olá! Já estão disponíveis os treinos da semana ({semana}) 👇\n{link}\nEscolhe os teus horários! 💪 New Shape"
        ),
        MessageTemplateRecord(
            id = "LEMBRETE",
            templateKey = "LEMBRETE",
            title = "Lembrete",
            description = "Enviado a quem ainda não respondeu na semana.",
            body = "Olá {nome}! Ainda não vimos a tua resposta para a semana {semana}. Podes marcar aqui: {link} 💪 New Shape",
            defaultBody = "Olá {nome}! Ainda não vimos a tua resposta para a semana {semana}. Podes marcar aqui: {link} 💪 New Shape"
        ),
        MessageTemplateRecord(
            id = "CONFIRMACAO",
            templateKey = "CONFIRMACAO",
            title = "Confirmação",
            description = "Ao confirmar o pedido de um cliente.",
            body = "Olá {nome}! ✅ Treino confirmado:\n{treinos}\nAté já! 💪 New Shape",
            defaultBody = "Olá {nome}! ✅ Treino confirmado:\n{treinos}\nAté já! 💪 New Shape"
        ),
        MessageTemplateRecord(
            id = "RECUSA",
            templateKey = "RECUSA",
            title = "Recusa de horário",
            description = "Quando um horário pedido não está disponível.",
            body = "Olá {nome}, infelizmente não deu para o horário:\n{treinos}\nPodes escolher outro horário aqui: {link} 💪 New Shape",
            defaultBody = "Olá {nome}, infelizmente não deu para o horário:\n{treinos}\nPodes escolher outro horário aqui: {link} 💪 New Shape"
        ),
        MessageTemplateRecord(
            id = "ALTERACAO",
            templateKey = "ALTERACAO",
            title = "Alteração de horário",
            description = "Quando moves um cliente para outro treino com vaga.",
            body = "Olá {nome}! 🔄 Atualizámos o teu treino:\n{treinos}\nConfirmado! 💪 New Shape",
            defaultBody = "Olá {nome}! 🔄 Atualizámos o teu treino:\n{treinos}\nConfirmado! 💪 New Shape"
        ),
        MessageTemplateRecord(
            id = "CANCELAMENTO",
            templateKey = "CANCELAMENTO",
            title = "Cancelamento",
            description = "Resposta quando o cliente desmarca todos os treinos.",
            body = "Olá {nome}, recebemos o teu cancelamento para a semana {semana}. Quando quiseres reagendar usa o link: {link} 💪 New Shape",
            defaultBody = "Olá {nome}, recebemos o teu cancelamento para a semana {semana}. Quando quiseres reagendar usa o link: {link} 💪 New Shape"
        )
    )

    fun createSession(
        userId: String,
        weekKey: String,
        mondayMillis: Long,
        dayOfWeek: Int,
        hour: Int,
        minute: Int,
        durationMinutes: Int,
        capacity: Int,
        note: String
    ): TrainingSessionRecord {
        val c = Calendar.getInstance().apply {
            timeInMillis = mondayMillis
            add(Calendar.DAY_OF_YEAR, dayOfWeek - 1)
            set(Calendar.HOUR_OF_DAY, hour)
            set(Calendar.MINUTE, minute)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }
        return TrainingSessionRecord(
            userId = userId,
            weekKey = weekKey,
            dayOfWeek = dayOfWeek,
            dateLabel = formatDayDate(c),
            timeLabel = String.format("%02d:%02d", hour, minute),
            durationMinutes = durationMinutes,
            capacity = capacity,
            note = note,
            startMillis = c.timeInMillis
        )
    }

    fun mondayOf(dateMillis: Long = System.currentTimeMillis()): Calendar {
        return Calendar.getInstance().apply {
            firstDayOfWeek = Calendar.MONDAY
            minimalDaysInFirstWeek = 4
            timeInMillis = dateMillis
            set(Calendar.HOUR_OF_DAY, 0)
            set(Calendar.MINUTE, 0)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
            val dow = get(Calendar.DAY_OF_WEEK)
            val diff = if (dow == Calendar.SUNDAY) -6 else Calendar.MONDAY - dow
            add(Calendar.DAY_OF_YEAR, diff)
        }
    }

    fun formatWeekKey(mondayCal: Calendar): String {
        val iso = Calendar.getInstance(TimeZone.getTimeZone("UTC")).apply {
            firstDayOfWeek = Calendar.MONDAY
            minimalDaysInFirstWeek = 4
            clear()
            set(
                mondayCal.get(Calendar.YEAR),
                mondayCal.get(Calendar.MONTH),
                mondayCal.get(Calendar.DAY_OF_MONTH),
                12, 0, 0
            )
        }
        val dow = iso.get(Calendar.DAY_OF_WEEK)
        val isoDayNum = if (dow == Calendar.SUNDAY) 7 else dow - 1
        iso.add(Calendar.DAY_OF_YEAR, 4 - isoDayNum)
        val isoYear = iso.get(Calendar.YEAR)
        val dayOfYear = iso.get(Calendar.DAY_OF_YEAR)
        val isoWeek = ((dayOfYear - 1) / 7) + 1
        return String.format(Locale.US, "%d-W%02d", isoYear, isoWeek)
    }

    fun isWeekContainingDate(
        week: TrainingWeekRecord?,
        targetMillis: Long = System.currentTimeMillis()
    ): Boolean {
        if (week == null) return false
        val targetMonday = mondayOf(targetMillis)
        if (week.weekKey == formatWeekKey(targetMonday)) return true
        if (week.startDateMillis > 0L) {
            val cal = Calendar.getInstance().apply {
                timeInMillis = targetMillis
                set(Calendar.HOUR_OF_DAY, 12)
                set(Calendar.MINUTE, 0)
                set(Calendar.SECOND, 0)
                set(Calendar.MILLISECOND, 0)
            }
            val targetNoon = cal.timeInMillis
            return targetNoon >= week.startDateMillis &&
                targetNoon < week.startDateMillis + 7L * 86_400_000L
        }
        return false
    }

    fun pickDefaultWeekForDate(
        weeks: List<TrainingWeekRecord>,
        targetMillis: Long = System.currentTimeMillis()
    ): TrainingWeekRecord? {
        if (weeks.isEmpty()) return null
        val exact = weeks.firstOrNull { isWeekContainingDate(it, targetMillis) }
        if (exact != null) return exact
        val targetMondayMs = mondayOf(targetMillis).timeInMillis
        val upcoming = weeks
            .filter { it.startDateMillis >= targetMondayMs - 12L * 3_600_000L }
            .minByOrNull { it.startDateMillis }
        if (upcoming != null) return upcoming
        return weeks.maxByOrNull { it.startDateMillis }
    }

    fun formatWeekRangeLabel(mondayCal: Calendar): String {
        val start = mondayCal.clone() as Calendar
        val end = (mondayCal.clone() as Calendar).apply { add(Calendar.DAY_OF_YEAR, 6) }
        val months = arrayOf("Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez")
        val sDay = start.get(Calendar.DAY_OF_MONTH)
        val eDay = end.get(Calendar.DAY_OF_MONTH)
        val sMonth = months[start.get(Calendar.MONTH)]
        val eMonth = months[end.get(Calendar.MONTH)]
        return if (sMonth == eMonth) "$sDay–$eDay $eMonth" else "$sDay $sMonth–$eDay $eMonth"
    }

    fun formatDayDate(cal: Calendar): String {
        val days = mapOf(
            Calendar.MONDAY to "Segunda",
            Calendar.TUESDAY to "Terça",
            Calendar.WEDNESDAY to "Quarta",
            Calendar.THURSDAY to "Quinta",
            Calendar.FRIDAY to "Sexta",
            Calendar.SATURDAY to "Sábado",
            Calendar.SUNDAY to "Domingo"
        )
        val months = arrayOf("Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez")
        val dayName = days[cal.get(Calendar.DAY_OF_WEEK)] ?: "Dia"
        return "$dayName, ${cal.get(Calendar.DAY_OF_MONTH)} ${months[cal.get(Calendar.MONTH)]}"
    }

    val PAYMENT_METHODS: List<String> = listOf("MbWay", "Dinheiro", "João")

    fun normalizePaymentMethod(raw: String): String? {
        val clean = raw.trim().lowercase()
        return when {
            clean == "mbway" || clean == "mb way" || clean.contains("mbway") || clean.contains("mb way") -> "MbWay"
            clean == "dinheiro" || clean.contains("dinheiro") -> "Dinheiro"
            clean == "joão" || clean == "joao" || clean.contains("joão") || clean.contains("joao") -> "João"
            else -> null
        }
    }

    const val DEFAULT_JOIA_EUR: Double = 30.0

    fun getPaymentCategory(note: String): String {
        val clean = note.trim().lowercase()
        return when {
            clean.contains("seguro") -> "SEGURO"
            clean.contains("jóia") || clean.contains("joia") || clean.contains("inscri") -> "JOIA"
            else -> "MENSALIDADE"
        }
    }

    fun isExtraFeePayment(note: String): Boolean = getPaymentCategory(note) != "MENSALIDADE"

    fun formatRgpdConsentStamp(ts: Long = System.currentTimeMillis()): String {
        val c = Calendar.getInstance().apply { timeInMillis = ts }
        return String.format(
            "RGPD aceite em %02d/%02d/%04d às %02d:%02d",
            c.get(Calendar.DAY_OF_MONTH),
            c.get(Calendar.MONTH) + 1,
            c.get(Calendar.YEAR),
            c.get(Calendar.HOUR_OF_DAY),
            c.get(Calendar.MINUTE)
        )
    }

    fun buildConsecutiveMonths(startMonthYear: String, count: Int): List<Pair<String, String>> {
        val months = arrayOf("Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez")
        val parts = startMonthYear.split("-")
        val now = Calendar.getInstance()
        val startYear = parts.getOrNull(0)?.toIntOrNull() ?: now.get(Calendar.YEAR)
        val startMonthIdx = ((parts.getOrNull(1)?.toIntOrNull() ?: (now.get(Calendar.MONTH) + 1)) - 1).coerceIn(0, 11)
        val total = count.coerceAtLeast(1)
        return (0 until total).map { offset ->
            val cal = Calendar.getInstance().apply {
                set(Calendar.YEAR, startYear)
                set(Calendar.MONTH, startMonthIdx)
                set(Calendar.DAY_OF_MONTH, 1)
                add(Calendar.MONTH, offset)
            }
            val key = String.format("%04d-%02d", cal.get(Calendar.YEAR), cal.get(Calendar.MONTH) + 1)
            val lbl = "${months[cal.get(Calendar.MONTH)]} ${cal.get(Calendar.YEAR)}"
            key to lbl
        }
    }

    fun splitAmountAcrossMonths(totalAmount: Double, months: Int): List<Double> {
        val count = months.coerceAtLeast(1)
        val clamped = totalAmount.coerceIn(0.0, 100000.0)
        val totalCents = kotlin.math.round(clamped * 100.0).toLong()
        val baseCents = totalCents / count
        val remainder = (totalCents - baseCents * count).toInt()
        return (0 until count).map { idx ->
            val cents = if (idx < remainder) baseCents + 1 else baseCents
            cents / 100.0
        }
    }

    fun getEffectiveClientFidelizacaoMonths(
        client: ClientRecord?,
        fidelizacoes: List<FidelizacaoRecord>
    ): Int {
        if (client == null) return 1
        val now = System.currentTimeMillis()
        val activeContract = fidelizacoes
            .filter { it.clientId == client.id && it.endDateMillis >= now }
            .maxByOrNull { it.endDateMillis }
        val contractMonths = activeContract?.durationMonths
        if (contractMonths == 6 || contractMonths == 12) return contractMonths
        if (client.fidelizacaoMonths == 6 || client.fidelizacaoMonths == 12) return client.fidelizacaoMonths
        return 1
    }

    data class FixedDayOption(val dayOfWeek: Int, val shortLabel: String, val fullLabel: String)

    data class ParsedFixedSlot(
        val dayOfWeek: Int,
        val hour: Int,
        val minute: Int,
        val timeLabel: String,
        val key: String
    )

    val FIXED_DAY_OPTIONS: List<FixedDayOption> = listOf(
        FixedDayOption(1, "Seg", "Segunda"),
        FixedDayOption(2, "Ter", "Terça"),
        FixedDayOption(3, "Qua", "Quarta"),
        FixedDayOption(4, "Qui", "Quinta"),
        FixedDayOption(5, "Sex", "Sexta"),
        FixedDayOption(6, "Sáb", "Sábado"),
        FixedDayOption(7, "Dom", "Domingo")
    )

    fun parseFixedSlot(raw: String): ParsedFixedSlot? {
        val parts = raw.trim().split("|")
        if (parts.size != 2) return null
        val day = parts[0].toIntOrNull() ?: return null
        if (day !in 1..7) return null
        val timeParts = parts[1].trim().split(":")
        if (timeParts.size != 2) return null
        val hour = timeParts[0].toIntOrNull() ?: return null
        val minute = timeParts[1].toIntOrNull() ?: return null
        if (hour !in 0..23 || minute !in 0..59) return null
        val timeLabel = String.format("%02d:%02d", hour, minute)
        return ParsedFixedSlot(day, hour, minute, timeLabel, "$day|$timeLabel")
    }

    fun normalizeFixedSlots(slots: List<String>): List<String> {
        val unique = LinkedHashMap<String, ParsedFixedSlot>()
        slots.forEach { raw ->
            val parsed = parseFixedSlot(raw)
            if (parsed != null && !unique.containsKey(parsed.key)) {
                unique[parsed.key] = parsed
            }
        }
        return unique.values
            .sortedWith(compareBy<ParsedFixedSlot> { it.dayOfWeek }.thenBy { it.hour }.thenBy { it.minute })
            .take(21)
            .map { it.key }
    }

    fun formatFixedSlot(slot: String): String {
        val parsed = parseFixedSlot(slot) ?: return slot
        val dayShort = FIXED_DAY_OPTIONS.firstOrNull { it.dayOfWeek == parsed.dayOfWeek }?.shortLabel ?: "Dia ${parsed.dayOfWeek}"
        return "$dayShort ${parsed.timeLabel}"
    }

    fun formatFixedSlotsSummary(slots: List<String>): String {
        val normalized = normalizeFixedSlots(slots)
        if (normalized.isEmpty()) return ""
        return normalized.joinToString(" · ") { formatFixedSlot(it) }
    }

    fun buildWaitlistPromotedMessage(
        clientName: String,
        session: TrainingSessionRecord
    ): String {
        val firstName = clientName.trim()
            .split(Regex("\\s+"))
            .firstOrNull()
            ?.takeIf { it.isNotBlank() }
            ?: "Aluno"
        val timeFormatted = session.timeLabel.replace(":", "h")
        val slotLine = listOf(session.dateLabel.trim(), timeFormatted.trim())
            .filter { it.isNotBlank() }
            .joinToString(" – ")
        return buildString {
            append("Olá $firstName! ✅ Boas notícias: surgiu uma vaga na lista de espera e o teu treino ficou marcado!")
            if (slotLine.isNotBlank()) {
                append("\n• $slotLine")
            }
            append("\nAté já! 💪 New Shape")
        }
    }
}
