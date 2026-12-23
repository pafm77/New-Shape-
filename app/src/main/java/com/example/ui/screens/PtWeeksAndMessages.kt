package com.example.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import android.Manifest
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.text.input.KeyboardType
import com.example.data.SeedCatalog
import com.example.data.model.*
import com.example.notifications.WorkoutNotificationHelper
import com.example.ui.NewShapeViewModel
import com.example.ui.StudioUiState
import com.example.ui.components.*
import com.example.ui.theme.*
import java.util.Calendar

@Composable
fun SemanasSection(
    state: StudioUiState,
    viewModel: NewShapeViewModel
) {
    val context = LocalContext.current
    val activeWeek = state.activeWeek
    val weekSessions = remember(state.sessions, activeWeek?.weekKey) {
        if (activeWeek == null) emptyList()
        else state.sessions.filter { it.weekKey == activeWeek.weekKey }.sortedBy { it.startMillis }
    }

    var showNewSessionDialog by remember { mutableStateOf(false) }
    var newSessionInitialPrivate by remember { mutableStateOf(false) }
    var visibilityFilter by remember { mutableStateOf("ALL") } // ALL, PUBLIC, PRIVATE
    var showFixedManagerDialog by remember { mutableStateOf(false) }
    var fixedManagerInitialClientId by remember { mutableStateOf<String?>(null) }
    var showDayWorkoutTypesDialog by remember { mutableStateOf(false) }
    var selectedSessionDetail by remember { mutableStateOf<TrainingSessionRecord?>(null) }
    var sessionToEdit by remember { mutableStateOf<TrainingSessionRecord?>(null) }
    var sessionToDelete by remember { mutableStateOf<TrainingSessionRecord?>(null) }

    val privateCount = remember(weekSessions) { weekSessions.count { it.isPtOnlyPersonalSession() } }
    val publicCount = (weekSessions.size - privateCount).coerceAtLeast(0)
    val filteredWeekSessions = remember(weekSessions, visibilityFilter) {
        when (visibilityFilter) {
            "PUBLIC" -> weekSessions.filter { !it.isPtOnlyPersonalSession() }
            "PRIVATE" -> weekSessions.filter { it.isPtOnlyPersonalSession() }
            else -> weekSessions
        }
    }

    val fixedClients = remember(state.clients) {
        state.clients
            .filter { it.active && it.fixedSlots.isNotEmpty() }
            .sortedBy { it.name.lowercase() }
    }

    ScrollToTopLazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            BrandCard {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    IconButton(
                        onClick = { viewModel.shiftWeek(-1) },
                        modifier = Modifier.testTag("week_prev_btn")
                    ) {
                        Icon(Icons.AutoMirrored.Filled.KeyboardArrowLeft, contentDescription = "Semana anterior", tint = NewShapeGold)
                    }
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        val isCurrentWeek = SeedCatalog.isWeekContainingDate(activeWeek)
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            Text(
                                text = activeWeek?.label ?: "Semana",
                                style = MaterialTheme.typography.titleLarge,
                                color = TextPrimaryDark
                            )
                            if (isCurrentWeek) {
                                StatusPill(
                                    text = "Atual",
                                    textColor = TextOnGold,
                                    containerColor = NewShapeGold
                                )
                            } else {
                                Surface(
                                    onClick = { viewModel.jumpToCurrentWeek() },
                                    color = NewShapeGoldMuted,
                                    shape = RoundedCornerShape(99.dp),
                                    border = BorderStroke(1.dp, NewShapeGold.copy(alpha = 0.6f))
                                ) {
                                    Text(
                                        text = "Semana atual",
                                        style = MaterialTheme.typography.labelSmall,
                                        fontWeight = FontWeight.Bold,
                                        color = NewShapeGoldBright,
                                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp)
                                    )
                                }
                            }
                        }
                        Text(
                            text = if (activeWeek?.published == true) "Publicada · Visível para alunos" else "Rascunho · Oculta dos alunos",
                            style = MaterialTheme.typography.bodySmall,
                            color = if (activeWeek?.published == true) ConfirmedGreen else PendingAmber
                        )
                    }
                    IconButton(
                        onClick = { viewModel.shiftWeek(1) },
                        modifier = Modifier.testTag("week_next_btn")
                    ) {
                        Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = "Semana seguinte", tint = NewShapeGold)
                    }
                }

                Spacer(Modifier.height(12.dp))

                if (activeWeek != null) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                        GoldPrimaryButton(
                            text = "+ Novo treino",
                            onClick = {
                                newSessionInitialPrivate = false
                                showNewSessionDialog = true
                            },
                            modifier = Modifier.weight(1f),
                            testTag = "new_session_button"
                        )
                        DarkSecondaryButton(
                            text = "+ Pers. (Só PT)",
                            icon = Icons.Default.VisibilityOff,
                            onClick = {
                                newSessionInitialPrivate = true
                                showNewSessionDialog = true
                            },
                            modifier = Modifier.weight(1f).testTag("new_private_session_button")
                        )
                    }
                    Spacer(Modifier.height(8.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                        DarkSecondaryButton(
                            text = if (activeWeek.published) "Despublicar" else "Publicar",
                            onClick = { viewModel.toggleWeekPublished(activeWeek) },
                            modifier = Modifier.weight(1f)
                        )
                        DarkSecondaryButton(
                            text = "Duplicar ant.",
                            icon = Icons.Default.ContentCopy,
                            onClick = { viewModel.duplicatePreviousWeek(activeWeek) },
                            modifier = Modifier.weight(1f).testTag("duplicate_prev_week_btn")
                        )
                        DarkSecondaryButton(
                            text = "CSV",
                            icon = Icons.Default.Download,
                            onClick = {
                                val csv = viewModel.buildWeekCsv(activeWeek)
                                sharePlainText(context, "New Shape · Treinos ${activeWeek.label}", csv)
                            },
                            modifier = Modifier.weight(0.85f)
                        )
                    }
                    Spacer(Modifier.height(10.dp))
                    val configuredDayTypesCount = remember(activeWeek.dayWorkoutTypes) {
                        activeWeek.dayWorkoutTypes.values.count { it.isNotBlank() }
                    }
                    val dayTypesActive = activeWeek.showDayWorkoutTypes && configuredDayTypesCount > 0
                    Surface(
                        color = if (dayTypesActive) NewShapeGoldMuted.copy(alpha = 0.45f) else ElevatedCharcoal,
                        shape = RoundedCornerShape(12.dp),
                        border = BorderStroke(
                            1.dp,
                            if (dayTypesActive) NewShapeGold.copy(alpha = 0.65f) else HairlineBorder
                        ),
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .clickable { showDayWorkoutTypesDialog = true }
                            .testTag("weeks_day_workout_types_btn")
                    ) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 12.dp, vertical = 10.dp)
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    modifier = Modifier.weight(1f)
                                ) {
                                    Icon(
                                        imageVector = Icons.Default.FitnessCenter,
                                        contentDescription = "Tipo de treino por dia",
                                        tint = if (dayTypesActive) NewShapeGoldBright else TextSecondaryDark,
                                        modifier = Modifier.size(18.dp)
                                    )
                                    Column {
                                        Text(
                                            text = "Tipo de treino por dia",
                                            style = MaterialTheme.typography.labelLarge,
                                            fontWeight = FontWeight.Bold,
                                            color = TextPrimaryDark
                                        )
                                        Text(
                                            text = if (dayTypesActive) {
                                                "Visível para alunos · Toca para editar ou desativar"
                                            } else {
                                                "Opcional · Escolhe se queres definir o foco de cada dia"
                                            },
                                            style = MaterialTheme.typography.bodySmall,
                                            color = TextSecondaryDark
                                        )
                                    }
                                }
                                StatusPill(
                                    text = if (dayTypesActive) "Ativo ($configuredDayTypesCount)" else "Opcional",
                                    textColor = if (dayTypesActive) NewShapeGoldBright else TextSecondaryDark,
                                    containerColor = if (dayTypesActive) NewShapeGoldMuted else CharcoalSurface
                                )
                            }
                            if (dayTypesActive) {
                                val shortDays = listOf(1 to "Seg", 2 to "Ter", 3 to "Qua", 4 to "Qui", 5 to "Sex", 6 to "Sáb", 7 to "Dom")
                                Spacer(Modifier.height(8.dp))
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .horizontalScroll(rememberScrollState()),
                                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                                ) {
                                    shortDays.forEach { (dayNum, shortLbl) ->
                                        val label = activeWeek.workoutTypeForDay(dayNum)
                                        if (label.isNotBlank()) {
                                            StatusPill(
                                                text = "$shortLbl: $label",
                                                textColor = NewShapeGoldBright,
                                                containerColor = CharcoalSurface
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        if (state.isSuperAdmin || fixedClients.isNotEmpty()) {
            item {
                BrandCard(highlightBorder = fixedClients.isNotEmpty()) {
                    Text(
                        text = "Pessoas com Dias Fixos (${fixedClients.size})",
                        style = MaterialTheme.typography.titleMedium,
                        color = NewShapeGoldBright
                    )
                    Spacer(Modifier.height(4.dp))
                    Text(
                        text = "Marcações geradas automaticamente todas as semanas em Por confirmar para aprovação do PT.",
                        style = MaterialTheme.typography.bodySmall,
                        color = TextSecondaryDark
                    )
                    Spacer(Modifier.height(10.dp))
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        if (state.isSuperAdmin) {
                            GoldPrimaryButton(
                                text = "Gerir Dias Fixos",
                                icon = Icons.Default.Add,
                                onClick = {
                                    fixedManagerInitialClientId = null
                                    showFixedManagerDialog = true
                                },
                                modifier = Modifier.weight(1f),
                                testTag = "weeks_manage_fixed_btn"
                            )
                        }
                        if (activeWeek != null && fixedClients.isNotEmpty()) {
                            DarkSecondaryButton(
                                text = "Aplicar à semana",
                                icon = Icons.Default.Refresh,
                                onClick = { viewModel.applyFixedSchedulesToWeek(activeWeek) },
                                modifier = Modifier.weight(1f).testTag("weeks_apply_fixed_btn")
                            )
                        }
                    }

                    if (fixedClients.isEmpty()) {
                        Spacer(Modifier.height(8.dp))
                        Text(
                            text = "Ainda não existem alunos com dias fixos. Toca em 'Gerir Dias Fixos' para definir.",
                            style = MaterialTheme.typography.bodySmall,
                            color = TextSecondaryDark
                        )
                    } else {
                        Spacer(Modifier.height(10.dp))
                        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            fixedClients.forEach { fixedClient ->
                                Surface(
                                    color = ElevatedCharcoal,
                                    shape = RoundedCornerShape(10.dp),
                                    border = BorderStroke(1.dp, HairlineBorder),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(horizontal = 12.dp, vertical = 8.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.SpaceBetween
                                    ) {
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text(
                                                text = fixedClient.name,
                                                style = MaterialTheme.typography.bodyMedium,
                                                fontWeight = FontWeight.Bold,
                                                color = TextPrimaryDark
                                            )
                                            Text(
                                                text = SeedCatalog.formatFixedSlotsSummary(fixedClient.fixedSlots),
                                                style = MaterialTheme.typography.labelSmall,
                                                color = NewShapeGoldBright
                                            )
                                        }
                                        if (state.isSuperAdmin) {
                                            TextButton(
                                                onClick = {
                                                    fixedManagerInitialClientId = fixedClient.id
                                                    showFixedManagerDialog = true
                                                },
                                                modifier = Modifier.testTag("weeks_edit_fixed_${fixedClient.id}")
                                            ) {
                                                Text("Editar", color = NewShapeGoldBright, fontWeight = FontWeight.Bold)
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        if (activeWeek != null && activeWeek.published) {
            val inviteMsg = viewModel.buildMessage("CONVITE", week = activeWeek)
            item {
                BrandCard(highlightBorder = true) {
                    Text("Convite da semana", style = MaterialTheme.typography.titleMedium, color = NewShapeGoldBright)
                    Spacer(Modifier.height(6.dp))
                    Surface(
                        color = ElevatedCharcoal,
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text(
                            text = inviteMsg,
                            style = MaterialTheme.typography.bodySmall,
                            color = TextPrimaryDark,
                            modifier = Modifier.padding(12.dp)
                        )
                    }
                    Spacer(Modifier.height(10.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                        DarkSecondaryButton(
                            text = "Copiar mensagem",
                            icon = Icons.Default.ContentCopy,
                            onClick = { copyToClipboard(context, inviteMsg) },
                            modifier = Modifier.weight(1f)
                        )
                        GoldPrimaryButton(
                            text = "Partilhar WhatsApp",
                            icon = Icons.Default.Share,
                            onClick = {
                                openWhatsApp(context, null, inviteMsg, state.settings.whatsappWebMode)
                            },
                            modifier = Modifier.weight(1f)
                        )
                    }
                }
            }
        }

        item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    text = "Treinos (${filteredWeekSessions.size})",
                    style = MaterialTheme.typography.titleMedium,
                    color = TextPrimaryDark
                )
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    listOf(
                        "ALL" to "Todos (${weekSessions.size})",
                        "PUBLIC" to "Visíveis ($publicCount)",
                        "PRIVATE" to "Personalizado Só PT ($privateCount)"
                    ).forEach { (key, label) ->
                        FilterChip(
                            selected = visibilityFilter == key,
                            onClick = { visibilityFilter = key },
                            label = { Text(label, fontWeight = FontWeight.Bold) },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = NewShapeGold,
                                selectedLabelColor = TextOnGold
                            ),
                            modifier = Modifier.testTag("weeks_filter_${key.lowercase()}")
                        )
                    }
                }
            }
        }

        if (filteredWeekSessions.isEmpty()) {
            item {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    EmptyStateBox(
                        icon = Icons.Default.CalendarMonth,
                        title = if (visibilityFilter == "PRIVATE") "Sem horários personalizados (Só PT)" else "Sem treinos nesta semana",
                        subtitle = if (visibilityFilter == "PRIVATE") {
                            "Toca em '+ Pers. (Só PT)' acima para criar horários ocultos dos alunos."
                        } else {
                            "Copia todos os treinos (incluindo horários privados PT e dias fixos) da semana anterior com 1 toque."
                        }
                    )
                    if (visibilityFilter != "PRIVATE" && activeWeek != null) {
                        GoldPrimaryButton(
                            text = "Duplicar semana anterior (1 toque)",
                            icon = Icons.Default.ContentCopy,
                            onClick = { viewModel.duplicatePreviousWeek(activeWeek) },
                            modifier = Modifier.fillMaxWidth(),
                            testTag = "empty_week_duplicate_prev_btn"
                        )
                    }
                }
            }
        } else {
            val todayCal = Calendar.getInstance()
            val todayYear = todayCal.get(Calendar.YEAR)
            val todayDay = todayCal.get(Calendar.DAY_OF_YEAR)

            items(filteredWeekSessions, key = { it.id }) { session ->
                val sessionBookings = state.bookings.filter {
                    it.sessionId == session.id && it.status != BookingStatus.CANCELLED.name
                }
                val confirmedBookings = sessionBookings.filter { it.status == BookingStatus.CONFIRMED.name }
                val pendingCount = sessionBookings.count {
                    it.status == BookingStatus.PENDING.name || it.status == BookingStatus.ALTERED.name
                }
                val presentCount = confirmedBookings.count { it.attendanceStatus == "PRESENT" }
                val absentCount = confirmedBookings.count { it.attendanceStatus == "ABSENT" }
                val waitlistCount = state.waitlistEntries.count { it.sessionId == session.id }
                val isToday = remember(session.startMillis) {
                    if (session.startMillis <= 0L) false
                    else {
                        val c = Calendar.getInstance().apply { timeInMillis = session.startMillis }
                        c.get(Calendar.YEAR) == todayYear && c.get(Calendar.DAY_OF_YEAR) == todayDay
                    }
                }
                val isPrivateSession = session.isPtOnlyPersonalSession()
                Surface(
                    color = if (isPrivateSession && !isToday) NewShapeGoldMuted.copy(alpha = 0.25f) else CharcoalSurface,
                    shape = MaterialTheme.shapes.medium,
                    border = BorderStroke(
                        width = if (isToday) 1.5.dp else 1.dp,
                        color = when {
                            isToday -> NewShapeGold
                            isPrivateSession -> NewShapeGold.copy(alpha = 0.55f)
                            else -> HairlineBorder
                        }
                    ),
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(MaterialTheme.shapes.medium)
                        .clickable { selectedSessionDetail = session }
                        .testTag("session_card_${session.id}")
                ) {
                    Row(
                        modifier = Modifier.padding(14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                Text(
                                    text = "${session.dateLabel} · ${session.timeLabel.replace(":", "h")}",
                                    style = MaterialTheme.typography.titleSmall,
                                    color = TextPrimaryDark
                                )
                                if (isPrivateSession) {
                                    StatusPill("Só PT", NewShapeGoldBright, NewShapeGoldMuted)
                                }
                                if (isToday) {
                                    StatusPill("Hoje", NewShapeGoldBright, NewShapeGoldMuted)
                                }
                                if (waitlistCount > 0) {
                                    StatusPill("Espera: $waitlistCount", PendingAmber, PendingAmberContainer)
                                }
                            }
                            val sessionDayType = activeWeek?.workoutTypeForDay(session.dayOfWeek).orEmpty()
                            if (sessionDayType.isNotBlank()) {
                                Spacer(Modifier.height(4.dp))
                                StatusPill(
                                    text = sessionDayType,
                                    textColor = NewShapeGoldBright,
                                    containerColor = NewShapeGoldMuted
                                )
                            }
                            Text(
                                text = "${session.durationMinutes} min" +
                                    (if (session.note.isNotBlank()) " · ${session.note}" else "") +
                                    (if (isPrivateSession) " · Oculto dos alunos" else ""),
                                style = MaterialTheme.typography.bodySmall,
                                color = TextSecondaryDark
                            )
                            if (presentCount > 0 || absentCount > 0) {
                                Spacer(Modifier.height(4.dp))
                                Text(
                                    text = "Presenças: ${presentCount}✓ · ${absentCount}✕",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = ConfirmedGreen
                                )
                            } else if (isToday && confirmedBookings.isNotEmpty()) {
                                Spacer(Modifier.height(4.dp))
                                Text(
                                    text = "Toca para confirmar presenças de hoje",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = NewShapeGold
                                )
                            }
                            if (pendingCount > 0) {
                                Spacer(Modifier.height(4.dp))
                                Text(
                                    text = "$pendingCount por confirmar",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = PendingAmber
                                )
                            }
                        }
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            val confirmedCount = confirmedBookings.size
                            val isFull = confirmedCount >= session.capacity
                            StatusPill(
                                text = "$confirmedCount/${session.capacity}",
                                textColor = if (isFull) DangerRed else NewShapeGoldBright,
                                containerColor = if (isFull) DangerRedContainer else NewShapeGoldMuted
                            )
                            IconButton(onClick = { sessionToEdit = session }) {
                                Icon(Icons.Default.Edit, contentDescription = "Editar treino", tint = TextSecondaryDark)
                            }
                            IconButton(onClick = { sessionToDelete = session }) {
                                Icon(Icons.Default.DeleteOutline, contentDescription = "Apagar treino", tint = DangerRed)
                            }
                        }
                    }
                }
            }
        }
    }

    if (showNewSessionDialog && activeWeek != null) {
        NewSessionDialog(
            initialPrivatePersonal = newSessionInitialPrivate,
            onDismiss = { showNewSessionDialog = false },
            onCreate = { days, h, m, dur, cap, note, ptPrivatePersonal ->
                viewModel.createSessions(activeWeek, days, h, m, dur, cap, note, ptPrivatePersonal)
                showNewSessionDialog = false
            }
        )
    }

    if (showFixedManagerDialog && state.isSuperAdmin) {
        FixedScheduleManagerDialog(
            clients = state.clients,
            initialClientId = fixedManagerInitialClientId,
            onDismiss = { showFixedManagerDialog = false },
            onSaveClient = { client, slots ->
                viewModel.updateClientFixedSlots(client, slots, applyToActiveWeek = true)
            }
        )
    }

    if (showDayWorkoutTypesDialog && activeWeek != null) {
        DayWorkoutTypesDialog(
            weekLabel = activeWeek.label,
            initialEnabled = activeWeek.showDayWorkoutTypes,
            initialTypes = activeWeek.dayWorkoutTypes,
            onDismiss = { showDayWorkoutTypesDialog = false },
            onSave = { enabled, typesMap ->
                viewModel.updateWeekDayWorkoutTypes(activeWeek, enabled, typesMap)
                showDayWorkoutTypesDialog = false
            }
        )
    }

    selectedSessionDetail?.let { session ->
        val freshSession = state.sessions.find { it.id == session.id } ?: session
        SessionDetailDialog(
            session = freshSession,
            bookings = state.bookings.filter { it.sessionId == freshSession.id && it.status != BookingStatus.CANCELLED.name },
            waitlistEntries = state.waitlistEntries
                .filter { it.sessionId == freshSession.id }
                .sortedBy { it.createdAtMillis },
            clients = state.clients,
            onDismiss = { selectedSessionDetail = null },
            onAddClient = { clientId ->
                viewModel.addManualClientToSession(freshSession.id, freshSession.weekKey, clientId)
            },
            onRemoveBooking = { bookingId -> viewModel.removeBooking(bookingId) },
            onPromoteWaitlist = { entry ->
                val client = state.clients.find { it.id == entry.clientId }
                val msg = SeedCatalog.buildWaitlistPromotedMessage(client?.name.orEmpty(), freshSession, state.messageTemplates)
                viewModel.promoteWaitlistEntry(entry) {
                    openWhatsApp(context, client?.phone?.ifBlank { null }, msg, state.settings.whatsappWebMode)
                }
            },
            onRemoveWaitlist = { entryId -> viewModel.leaveWaitlist(entryId) },
            onSetAttendance = { bookingId, status -> viewModel.setBookingAttendance(bookingId, status) },
            onEdit = {
                selectedSessionDetail = null
                sessionToEdit = freshSession
            }
        )
    }

    sessionToEdit?.let { session ->
        EditSessionDialog(
            session = session,
            onDismiss = { sessionToEdit = null },
            onSave = { updated ->
                viewModel.updateSession(updated)
                sessionToEdit = null
            }
        )
    }

    sessionToDelete?.let { session ->
        AlertDialog(
            onDismissRequest = { sessionToDelete = null },
            containerColor = CharcoalSurface,
            title = { Text("Apagar treino?", color = TextPrimaryDark) },
            text = {
                Text(
                    "Isto vai apagar \"${session.dateLabel} às ${session.timeLabel}\" e todas as reservas associadas.",
                    color = TextSecondaryDark
                )
            },
            confirmButton = {
                Button(
                    onClick = {
                        viewModel.deleteSession(session.id)
                        sessionToDelete = null
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = DangerRed)
                ) { Text("Apagar") }
            },
            dismissButton = {
                TextButton(onClick = { sessionToDelete = null }) { Text("Cancelar", color = TextSecondaryDark) }
            }
        )
    }
}

@Composable
private fun NewSessionDialog(
    initialPrivatePersonal: Boolean = false,
    onDismiss: () -> Unit,
    onCreate: (Set<Int>, Int, Int, Int, Int, String, Boolean) -> Unit
) {
    var selectedDays by remember { mutableStateOf(setOf(1, 3)) }
    var hourText by remember { mutableStateOf("18") }
    var minuteText by remember { mutableStateOf("00") }
    var duration by remember { mutableIntStateOf(60) }
    var ptPrivatePersonal by remember(initialPrivatePersonal) { mutableStateOf(initialPrivatePersonal) }
    var capacityText by remember(initialPrivatePersonal) { mutableStateOf(if (initialPrivatePersonal) "1" else "6") }
    var note by remember { mutableStateOf("") }

    val dayLabels = listOf(1 to "Seg", 2 to "Ter", 3 to "Qua", 4 to "Qui", 5 to "Sex", 6 to "Sáb", 7 to "Dom")

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = CharcoalSurface,
        title = {
            Column {
                Text(
                    text = if (ptPrivatePersonal) "Novo Horário Personalizado" else "Novo treino",
                    color = TextPrimaryDark
                )
                Text(
                    text = if (ptPrivatePersonal) "Só PT · Oculto dos alunos" else "Visível para alunos quando publicado",
                    style = MaterialTheme.typography.bodySmall,
                    color = if (ptPrivatePersonal) NewShapeGoldBright else TextSecondaryDark
                )
            }
        },
        text = {
            Column(modifier = Modifier.verticalScroll(rememberScrollState())) {
                Surface(
                    color = if (ptPrivatePersonal) NewShapeGoldMuted.copy(alpha = 0.6f) else ElevatedCharcoal,
                    shape = RoundedCornerShape(12.dp),
                    border = BorderStroke(1.dp, if (ptPrivatePersonal) NewShapeGold else HairlineBorder),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 12.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Column(modifier = Modifier.weight(1f).padding(end = 8.dp)) {
                            Text(
                                text = "Personalizado · Só PT",
                                style = MaterialTheme.typography.labelLarge,
                                fontWeight = FontWeight.ExtraBold,
                                color = NewShapeGoldBright
                            )
                            Text(
                                text = if (ptPrivatePersonal) "Oculto no Portal do Aluno" else "Ativa para ocultar dos alunos",
                                style = MaterialTheme.typography.labelSmall,
                                color = TextSecondaryDark
                            )
                        }
                        Switch(
                            checked = ptPrivatePersonal,
                            onCheckedChange = { next ->
                                ptPrivatePersonal = next
                                if (next && capacityText == "6") capacityText = "1"
                                if (!next && capacityText == "1") capacityText = "6"
                            },
                            modifier = Modifier.testTag("new_session_private_switch")
                        )
                    }
                }
                Spacer(Modifier.height(12.dp))
                Text("Dias (podes escolher vários)", style = MaterialTheme.typography.labelMedium, color = TextSecondaryDark)
                Spacer(Modifier.height(8.dp))
                Row(
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    dayLabels.forEach { (dayInt, label) ->
                        val active = dayInt in selectedDays
                        Surface(
                            color = if (active) NewShapeGold else ElevatedCharcoal,
                            shape = RoundedCornerShape(8.dp),
                            border = BorderStroke(1.dp, if (active) NewShapeGold else HairlineBorder),
                            modifier = Modifier
                                .weight(1f)
                                .clickable {
                                    selectedDays = if (active) selectedDays - dayInt else selectedDays + dayInt
                                }
                        ) {
                            Box(contentAlignment = Alignment.Center, modifier = Modifier.padding(vertical = 10.dp)) {
                                Text(
                                    text = label,
                                    style = MaterialTheme.typography.labelSmall,
                                    fontWeight = FontWeight.Bold,
                                    color = if (active) TextOnGold else TextPrimaryDark
                                )
                            }
                        }
                    }
                }
                Spacer(Modifier.height(12.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = hourText,
                        onValueChange = { hourText = it.filter { c -> c.isDigit() }.take(2) },
                        label = { Text("Hora") },
                        singleLine = true,
                        modifier = Modifier.weight(1f),
                        colors = darkFieldColors()
                    )
                    OutlinedTextField(
                        value = minuteText,
                        onValueChange = { minuteText = it.filter { c -> c.isDigit() }.take(2) },
                        label = { Text("Min") },
                        singleLine = true,
                        modifier = Modifier.weight(1f),
                        colors = darkFieldColors()
                    )
                    OutlinedTextField(
                        value = capacityText,
                        onValueChange = { raw ->
                            val clean = raw.filter { c -> c.isDigit() }.take(2)
                            capacityText = clean
                            if (clean.toIntOrNull() == 1) ptPrivatePersonal = true
                        },
                        label = { Text("Vagas") },
                        singleLine = true,
                        modifier = Modifier.weight(1f),
                        colors = darkFieldColors()
                    )
                }
                Spacer(Modifier.height(10.dp))
                Text("Duração", style = MaterialTheme.typography.labelMedium, color = TextSecondaryDark)
                Spacer(Modifier.height(6.dp))
                Row(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    modifier = Modifier.horizontalScroll(rememberScrollState())
                ) {
                    listOf(30, 45, 60, 75, 90).forEach { dur ->
                        FilterChip(
                            selected = duration == dur,
                            onClick = { duration = dur },
                            label = { Text("${dur}m") },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = NewShapeGold,
                                selectedLabelColor = TextOnGold
                            )
                        )
                    }
                }
                Spacer(Modifier.height(10.dp))
                OutlinedTextField(
                    value = note,
                    onValueChange = {
                        note = it
                        if (shouldBePtPrivatePersonal(false, capacityText.toIntOrNull() ?: 6, it)) {
                            ptPrivatePersonal = true
                        }
                    },
                    label = {
                        Text(
                            if (ptPrivatePersonal) "Nota (opcional, ex: Treino Personalizado)"
                            else "Nota (opcional, ex: ao ar livre)"
                        )
                    },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                    colors = darkFieldColors()
                )
            }
        },
        confirmButton = {
            val effectiveCap = (capacityText.toIntOrNull() ?: if (ptPrivatePersonal) 1 else 6).coerceIn(1, 50)
            val effectivePrivate = shouldBePtPrivatePersonal(ptPrivatePersonal, effectiveCap, note)
            GoldPrimaryButton(
                text = if (effectivePrivate) "Criar (Só PT)" else "Criar treino",
                enabled = selectedDays.isNotEmpty(),
                onClick = {
                    val h = (hourText.toIntOrNull() ?: 18).coerceIn(0, 23)
                    val m = (minuteText.toIntOrNull() ?: 0).coerceIn(0, 59)
                    onCreate(selectedDays, h, m, duration, effectiveCap, note, effectivePrivate)
                },
                testTag = "confirm_create_session_btn"
            )
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancelar", color = TextSecondaryDark) }
        }
    )
}

@Composable
private fun EditSessionDialog(
    session: TrainingSessionRecord,
    onDismiss: () -> Unit,
    onSave: (TrainingSessionRecord) -> Unit
) {
    var timeLabel by remember { mutableStateOf(session.timeLabel) }
    var capacityText by remember { mutableStateOf(session.capacity.toString()) }
    var durationText by remember { mutableStateOf(session.durationMinutes.toString()) }
    var note by remember { mutableStateOf(session.note) }
    var ptPrivatePersonal by remember { mutableStateOf(session.isPtOnlyPersonalSession()) }

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = CharcoalSurface,
        title = { Text("Editar treino", color = TextPrimaryDark) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(session.dateLabel, style = MaterialTheme.typography.titleSmall, color = NewShapeGold)
                Surface(
                    color = if (ptPrivatePersonal) NewShapeGoldMuted.copy(alpha = 0.6f) else ElevatedCharcoal,
                    shape = RoundedCornerShape(12.dp),
                    border = BorderStroke(1.dp, if (ptPrivatePersonal) NewShapeGold else HairlineBorder),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 12.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Column(modifier = Modifier.weight(1f).padding(end = 8.dp)) {
                            Text(
                                text = "Personalizado · Só PT",
                                style = MaterialTheme.typography.labelLarge,
                                fontWeight = FontWeight.ExtraBold,
                                color = NewShapeGoldBright
                            )
                            Text(
                                text = "Oculto dos alunos (treinos de 1 vaga são sempre só PT)",
                                style = MaterialTheme.typography.labelSmall,
                                color = TextSecondaryDark
                            )
                        }
                        Switch(
                            checked = ptPrivatePersonal,
                            onCheckedChange = { next ->
                                ptPrivatePersonal = next
                                if (!next && capacityText == "1") capacityText = "6"
                            },
                            modifier = Modifier.testTag("edit_session_private_switch")
                        )
                    }
                }
                OutlinedTextField(
                    value = timeLabel,
                    onValueChange = { timeLabel = it },
                    label = { Text("Hora (HH:mm)") },
                    singleLine = true,
                    colors = darkFieldColors()
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = durationText,
                        onValueChange = { durationText = it.filter { c -> c.isDigit() } },
                        label = { Text("Duração (min)") },
                        singleLine = true,
                        modifier = Modifier.weight(1f),
                        colors = darkFieldColors()
                    )
                    OutlinedTextField(
                        value = capacityText,
                        onValueChange = { raw ->
                            val clean = raw.filter { c -> c.isDigit() }
                            capacityText = clean
                            if (clean.toIntOrNull() == 1) ptPrivatePersonal = true
                        },
                        label = { Text("Vagas") },
                        singleLine = true,
                        modifier = Modifier.weight(1f),
                        colors = darkFieldColors()
                    )
                }
                OutlinedTextField(
                    value = note,
                    onValueChange = {
                        note = it
                        if (shouldBePtPrivatePersonal(false, capacityText.toIntOrNull() ?: session.capacity, it)) {
                            ptPrivatePersonal = true
                        }
                    },
                    label = { Text("Nota opcional") },
                    singleLine = true,
                    colors = darkFieldColors()
                )
            }
        },
        confirmButton = {
            GoldPrimaryButton(
                text = "Guardar",
                onClick = {
                    val safeCap = capacityText.toIntOrNull()?.coerceIn(1, 50) ?: session.capacity
                    val cleanNote = note.trim()
                    onSave(
                        session.copy(
                            timeLabel = timeLabel.ifBlank { session.timeLabel },
                            durationMinutes = durationText.toIntOrNull()?.coerceIn(15, 180) ?: session.durationMinutes,
                            capacity = safeCap,
                            note = cleanNote,
                            ptPrivatePersonal = shouldBePtPrivatePersonal(ptPrivatePersonal, safeCap, cleanNote)
                        )
                    )
                }
            )
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancelar", color = TextSecondaryDark) }
        }
    )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun SessionDetailDialog(
    session: TrainingSessionRecord,
    bookings: List<BookingRecord>,
    waitlistEntries: List<WaitlistEntryRecord>,
    clients: List<ClientRecord>,
    onDismiss: () -> Unit,
    onAddClient: (String) -> Unit,
    onRemoveBooking: (String) -> Unit,
    onPromoteWaitlist: (WaitlistEntryRecord) -> Unit,
    onRemoveWaitlist: (String) -> Unit,
    onSetAttendance: (String, String) -> Unit,
    onEdit: () -> Unit
) {
    val clientMap = clients.associateBy { it.id }
    val enrolledIds = bookings.map { it.clientId }.toSet()
    val availableClients = clients
        .filter { it.active && it.id !in enrolledIds }
        .sortedWith(
            compareBy<ClientRecord> {
                if (session.isPtOnlyPersonalSession() && it.trainingType == "PERSONALIZADO") 0 else 1
            }.thenBy { it.name.lowercase() }
        )
    var selectedAddClient by remember(availableClients) { mutableStateOf(availableClients.firstOrNull()) }
    var dropdownExpanded by remember { mutableStateOf(false) }

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = CharcoalSurface,
        title = {
            val confirmedCount = bookings.count { it.status == BookingStatus.CONFIRMED.name }
            Column {
                Text("${session.dateLabel} · ${session.timeLabel.replace(":", "h")}", color = TextPrimaryDark)
                Text(
                    "$confirmedCount/${session.capacity} vagas preenchidas (${bookings.size} pedidos) · ${session.durationMinutes} min",
                    style = MaterialTheme.typography.bodySmall,
                    color = NewShapeGold
                )
            }
        },
        text = {
            Column(modifier = Modifier.verticalScroll(rememberScrollState())) {
                if (session.isPtOnlyPersonalSession()) {
                    Surface(
                        color = NewShapeGoldMuted.copy(alpha = 0.6f),
                        shape = RoundedCornerShape(10.dp),
                        border = BorderStroke(1.dp, NewShapeGold.copy(alpha = 0.6f)),
                        modifier = Modifier.fillMaxWidth().padding(bottom = 10.dp)
                    ) {
                        Row(
                            modifier = Modifier.padding(10.dp),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(Icons.Default.VisibilityOff, contentDescription = "Oculto", tint = NewShapeGoldBright, modifier = Modifier.size(16.dp))
                            Text(
                                text = "Horário Personalizado (Só PT) · Oculto dos alunos",
                                style = MaterialTheme.typography.labelSmall,
                                fontWeight = FontWeight.Bold,
                                color = NewShapeGoldBright
                            )
                        }
                    }
                }
                Text("Inscritos & Presenças", style = MaterialTheme.typography.labelMedium, color = TextSecondaryDark)
                Spacer(Modifier.height(8.dp))
                if (bookings.isEmpty()) {
                    Text("Ainda não há inscritos neste treino.", style = MaterialTheme.typography.bodySmall, color = TextSecondaryDark)
                } else {
                    bookings.forEach { b ->
                        val c = clientMap[b.clientId]
                        if (c != null) {
                            val confirmed = b.status == BookingStatus.CONFIRMED.name
                            val isPresent = b.attendanceStatus == "PRESENT"
                            val isAbsent = b.attendanceStatus == "ABSENT"
                            val isPersonal = c.trainingType == "PERSONALIZADO"
                            Surface(
                                color = ElevatedCharcoal,
                                shape = RoundedCornerShape(10.dp),
                                border = BorderStroke(
                                    1.dp,
                                    when {
                                        isPresent -> ConfirmedGreen.copy(alpha = 0.5f)
                                        isAbsent -> DangerRed.copy(alpha = 0.5f)
                                        else -> HairlineBorder
                                    }
                                ),
                                modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp)
                            ) {
                                Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.SpaceBetween
                                    ) {
                                        Column(modifier = Modifier.weight(1f)) {
                                            Row(
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(6.dp)
                                            ) {
                                                Text(
                                                    c.name,
                                                    style = MaterialTheme.typography.titleSmall,
                                                    color = TextPrimaryDark
                                                )
                                                val normType = com.example.data.model.normalizeTrainingType(c.trainingType)
                                                StatusPill(
                                                    text = when (normType) {
                                                        "PERSONALIZADO" -> "Pers."
                                                        "OUTROS" -> "Outros"
                                                        else -> "Grupo"
                                                    },
                                                    textColor = when (normType) {
                                                        "PERSONALIZADO" -> NewShapeGoldBright
                                                        "OUTROS" -> TextSecondaryDark
                                                        else -> InfoBlue
                                                    },
                                                    containerColor = when (normType) {
                                                        "PERSONALIZADO" -> NewShapeGoldMuted
                                                        "OUTROS" -> ElevatedCharcoal
                                                        else -> InfoBlueContainer
                                                    }
                                                )
                                            }
                                            Text(c.phone, style = MaterialTheme.typography.bodySmall, color = TextSecondaryDark)
                                        }
                                        Row(verticalAlignment = Alignment.CenterVertically) {
                                            StatusPill(
                                                text = if (confirmed) "Confirmado" else "Pendente",
                                                textColor = if (confirmed) ConfirmedGreen else PendingAmber,
                                                containerColor = if (confirmed) ConfirmedGreenContainer else PendingAmberContainer
                                            )
                                            IconButton(
                                                onClick = { onRemoveBooking(b.id) },
                                                modifier = Modifier.size(32.dp)
                                            ) {
                                                Icon(Icons.Default.Close, contentDescription = "Remover inscrito", tint = DangerRed, modifier = Modifier.size(16.dp))
                                            }
                                        }
                                    }
                                    if (confirmed) {
                                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                                            FilterChip(
                                                selected = isPresent,
                                                onClick = { onSetAttendance(b.id, if (isPresent) "" else "PRESENT") },
                                                label = { Text("Presente ✓") },
                                                modifier = Modifier.weight(1f).testTag("session_present_${b.id}"),
                                                colors = FilterChipDefaults.filterChipColors(
                                                    selectedContainerColor = ConfirmedGreen,
                                                    selectedLabelColor = ObsidianBg
                                                )
                                            )
                                            FilterChip(
                                                selected = isAbsent,
                                                onClick = { onSetAttendance(b.id, if (isAbsent) "" else "ABSENT") },
                                                label = { Text("Falta ✕") },
                                                modifier = Modifier.weight(1f).testTag("session_absent_${b.id}"),
                                                colors = FilterChipDefaults.filterChipColors(
                                                    selectedContainerColor = DangerRed,
                                                    selectedLabelColor = TextPrimaryDark
                                                )
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                if (waitlistEntries.isNotEmpty()) {
                    Spacer(Modifier.height(14.dp))
                    HorizontalDivider(color = HairlineBorder)
                    Spacer(Modifier.height(10.dp))
                    Text(
                        text = "Lista de Espera (${waitlistEntries.size}) · Ordem de chegada",
                        style = MaterialTheme.typography.labelMedium,
                        color = PendingAmber,
                        fontWeight = FontWeight.Bold
                    )
                    Spacer(Modifier.height(6.dp))
                    waitlistEntries.forEachIndexed { idx, entry ->
                        val c = clientMap[entry.clientId]
                        if (c != null) {
                            Surface(
                                color = PendingAmberContainer.copy(alpha = 0.45f),
                                shape = RoundedCornerShape(10.dp),
                                border = BorderStroke(1.dp, PendingAmber.copy(alpha = 0.55f)),
                                modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp)
                            ) {
                                Row(
                                    modifier = Modifier.padding(10.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Row(
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                                        ) {
                                            StatusPill("#${idx + 1}", PendingAmber, ObsidianBg.copy(alpha = 0.6f))
                                            Text(c.name, style = MaterialTheme.typography.titleSmall, color = TextPrimaryDark)
                                        }
                                        Text(c.phone, style = MaterialTheme.typography.labelSmall, color = TextSecondaryDark)
                                    }
                                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                        Button(
                                            onClick = { onPromoteWaitlist(entry) },
                                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                                            colors = ButtonDefaults.buttonColors(
                                                containerColor = NewShapeGold,
                                                contentColor = TextOnGold
                                            ),
                                            modifier = Modifier.testTag("promote_waitlist_${entry.id}")
                                        ) {
                                            Text("Promover", style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold)
                                        }
                                        IconButton(
                                            onClick = { onRemoveWaitlist(entry.id) },
                                            modifier = Modifier.size(32.dp)
                                        ) {
                                            Icon(Icons.Default.Close, contentDescription = "Remover da espera", tint = DangerRed, modifier = Modifier.size(16.dp))
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                if (availableClients.isNotEmpty()) {
                    Spacer(Modifier.height(14.dp))
                    HorizontalDivider(color = HairlineBorder)
                    Spacer(Modifier.height(12.dp))
                    Text("Adicionar cliente à mão", style = MaterialTheme.typography.labelMedium, color = TextSecondaryDark)
                    Spacer(Modifier.height(6.dp))
                    ExposedDropdownMenuBox(
                        expanded = dropdownExpanded,
                        onExpandedChange = { dropdownExpanded = !dropdownExpanded }
                    ) {
                        OutlinedTextField(
                            value = selectedAddClient?.name ?: "Escolhe...",
                            onValueChange = {},
                            readOnly = true,
                            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = dropdownExpanded) },
                            modifier = Modifier.menuAnchor().fillMaxWidth(),
                            colors = darkFieldColors()
                        )
                        ExposedDropdownMenu(
                            expanded = dropdownExpanded,
                            onDismissRequest = { dropdownExpanded = false }
                        ) {
                            availableClients.forEach { client ->
                                DropdownMenuItem(
                                    text = { Text(client.name) },
                                    onClick = {
                                        selectedAddClient = client
                                        dropdownExpanded = false
                                    }
                                )
                            }
                        }
                    }
                    Spacer(Modifier.height(8.dp))
                    GoldPrimaryButton(
                        text = "Adicionar (Confirmado)",
                        onClick = { selectedAddClient?.let { onAddClient(it.id) } },
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            }
        },
        confirmButton = {
            TextButton(onClick = onEdit) { Text("Editar treino", color = NewShapeGold) }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Fechar", color = TextSecondaryDark) }
        }
    )
}

@Composable
fun RespostasSection(
    state: StudioUiState,
    viewModel: NewShapeViewModel
) {
    val context = LocalContext.current
    val activeWeek = state.activeWeek

    val activeClients = state.clients.filter { it.active }
    val bookedIds = if (activeWeek != null) {
        state.bookings.filter { it.weekKey == activeWeek.weekKey && it.status != BookingStatus.CANCELLED.name }
            .map { it.clientId }.toSet()
    } else emptySet()
    val unavailableIds = if (activeWeek != null) {
        state.weekResponses.filter { it.weekKey == activeWeek.weekKey && it.status == "UNAVAILABLE" }
            .map { it.clientId }.toSet()
    } else emptySet()
    val remindedIds = if (activeWeek != null) {
        state.weekResponses.filter { it.weekKey == activeWeek.weekKey && it.status == "REMINDED" }
            .map { it.clientId }.toSet()
    } else emptySet()

    val missingClients = activeClients.filter { it.id !in bookedIds && it.id !in unavailableIds }
    val unavailableClients = activeClients.filter { it.id in unavailableIds }

    ScrollToTopLazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        item {
            BrandCard {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    IconButton(onClick = { viewModel.shiftWeek(-1) }) {
                        Icon(Icons.AutoMirrored.Filled.KeyboardArrowLeft, contentDescription = "Anterior", tint = NewShapeGold)
                    }
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        val isCurrentWeek = SeedCatalog.isWeekContainingDate(activeWeek)
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            Text(
                                text = if (isCurrentWeek) "Semana atual · Ainda não responderam" else "Ainda não responderam",
                                style = MaterialTheme.typography.labelSmall,
                                color = if (isCurrentWeek) NewShapeGold else TextSecondaryDark,
                                fontWeight = FontWeight.Bold
                            )
                            if (!isCurrentWeek) {
                                Surface(
                                    onClick = { viewModel.jumpToCurrentWeek() },
                                    color = NewShapeGoldMuted,
                                    shape = RoundedCornerShape(99.dp),
                                    border = BorderStroke(1.dp, NewShapeGold.copy(alpha = 0.6f))
                                ) {
                                    Text(
                                        text = "Semana atual",
                                        style = MaterialTheme.typography.labelSmall,
                                        fontWeight = FontWeight.Bold,
                                        color = NewShapeGoldBright,
                                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp)
                                    )
                                }
                            }
                        }
                        Text(activeWeek?.label ?: "", style = MaterialTheme.typography.titleLarge, color = TextPrimaryDark)
                    }
                    IconButton(onClick = { viewModel.shiftWeek(1) }) {
                        Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = "Seguinte", tint = NewShapeGold)
                    }
                }
                Spacer(Modifier.height(6.dp))
                Text(
                    text = "${missingClients.size} clientes ativos ainda não responderam. Envia um lembrete de cada vez.",
                    style = MaterialTheme.typography.bodySmall,
                    color = TextSecondaryDark
                )
            }
        }

        if (missingClients.isEmpty()) {
            item {
                EmptyStateBox(
                    icon = Icons.Default.MarkChatRead,
                    title = "Todos responderam!",
                    subtitle = "Todos os clientes ativos já marcaram ou avisaram esta semana."
                )
            }
        } else {
            items(missingClients, key = { it.id }) { client ->
                val isReminded = client.id in remindedIds
                Surface(
                    color = CharcoalSurface,
                    shape = MaterialTheme.shapes.medium,
                    border = BorderStroke(1.dp, HairlineBorder),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier.padding(14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(client.name, style = MaterialTheme.typography.titleSmall, color = TextPrimaryDark)
                            Text(client.phone, style = MaterialTheme.typography.bodySmall, color = TextSecondaryDark)
                        }
                        if (isReminded) {
                            StatusPill("Enviado ✓", ConfirmedGreen, ConfirmedGreenContainer)
                        } else if (activeWeek != null) {
                            DarkSecondaryButton(
                                text = "Lembrete",
                                onClick = {
                                    val msg = viewModel.buildMessage("LEMBRETE", client.name, week = activeWeek)
                                    viewModel.markClientReminded(activeWeek.weekKey, client.id)
                                    openWhatsApp(context, client.phone, msg, state.settings.whatsappWebMode)
                                }
                            )
                        }
                    }
                }
            }
        }

        if (unavailableClients.isNotEmpty()) {
            item {
                Spacer(Modifier.height(8.dp))
                Text("Disseram \"Esta semana não posso\" (${unavailableClients.size})", style = MaterialTheme.typography.titleSmall, color = TextSecondaryDark)
            }
            items(unavailableClients, key = { "unavail_${it.id}" }) { client ->
                Surface(
                    color = CharcoalSurface,
                    shape = MaterialTheme.shapes.small,
                    border = BorderStroke(1.dp, HairlineBorder),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier.padding(12.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(client.name, style = MaterialTheme.typography.bodyMedium, color = TextPrimaryDark)
                        StatusPill("Não pode", TextSecondaryDark, ElevatedCharcoal)
                    }
                }
            }
        }
    }
}

@Composable
fun MensagensOnlySection(
    state: StudioUiState,
    viewModel: NewShapeViewModel
) {
    val context = LocalContext.current
    val cleanBaseUrl = state.settings.siteBaseUrl.trimEnd('/').ifBlank { "https://newshape.vercel.app" }
    val ptLink = "$cleanBaseUrl/painel"
    val studentLink = remember(state.settings, state.currentUserId) {
        val ptUid = state.settings.userId.ifBlank { state.currentUserId }
        val code = state.settings.studentPortalCode
        if (ptUid.isNotBlank() && code.isNotBlank()) "$cleanBaseUrl/aluno?pt=$ptUid&code=$code"
        else if (ptUid.isNotBlank()) "$cleanBaseUrl/aluno?pt=$ptUid"
        else "$cleanBaseUrl/aluno"
    }
    val studentInviteText = remember(studentLink, state.messageTemplates) {
        val raw = (state.messageTemplates.find { it.templateKey == "CONVITE_PORTAL_ALUNO" }
            ?: SeedCatalog.defaultTemplates.find { it.templateKey == "CONVITE_PORTAL_ALUNO" })
            ?.body.orEmpty()
        raw.replace("{link}", studentLink)
    }

    ScrollToTopLazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            PortalLinksCardAndroid(
                ptLink = ptLink,
                studentLink = studentLink,
                studentInviteText = studentInviteText,
                whatsappWebMode = state.settings.whatsappWebMode,
                onRegenerateCode = { viewModel.regenerateStudentPortalCode() }
            )
        }

        item {
            Text("Mensagens WhatsApp (${state.messageTemplates.size})", style = MaterialTheme.typography.headlineMedium, color = TextPrimaryDark)
            Text(
                "Edita todas as mensagens enviadas pelo PT no WhatsApp. Variáveis: {nome}, {treinos}, {link}, {semana}, {mes}, {valor}, {duracao}, {data}, {dias} e {idade}.",
                style = MaterialTheme.typography.bodySmall,
                color = TextSecondaryDark
            )
        }

        items(state.messageTemplates, key = { it.templateKey }) { template ->
            var bodyText by remember(template.templateKey, template.body) { mutableStateOf(template.body) }
            val allTags = listOf("{nome}", "{treinos}", "{link}", "{semana}", "{mes}", "{valor}", "{duracao}", "{data}", "{dias}", "{idade}")
            val relevantTags = allTags.filter { template.defaultBody.contains(it) || template.description.contains(it) }
            val visibleTags = if (relevantTags.isNotEmpty()) relevantTags else listOf("{nome}", "{treinos}", "{link}", "{semana}")
            BrandCard {
                Text(template.title, style = MaterialTheme.typography.titleMedium, color = NewShapeGoldBright)
                Text(template.description, style = MaterialTheme.typography.bodySmall, color = TextSecondaryDark)
                Spacer(Modifier.height(10.dp))
                OutlinedTextField(
                    value = bodyText,
                    onValueChange = { bodyText = it },
                    minLines = if (template.defaultBody.length > 260) 6 else 3,
                    modifier = Modifier.fillMaxWidth(),
                    colors = darkFieldColors()
                )
                Spacer(Modifier.height(8.dp))
                androidx.compose.foundation.lazy.LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    items(visibleTags.size) { tagIdx ->
                        val tag = visibleTags[tagIdx]
                        AssistChip(
                            onClick = { bodyText += " $tag" },
                            label = { Text(tag, style = MaterialTheme.typography.labelSmall) }
                        )
                    }
                }
                Spacer(Modifier.height(8.dp))
                Text("Pré-visualização", style = MaterialTheme.typography.labelSmall, color = TextSecondaryDark)
                Surface(
                    color = ElevatedCharcoal,
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier.fillMaxWidth().padding(top = 4.dp)
                ) {
                    val ptUid = state.settings.userId.ifBlank { state.currentUserId }
                    val previewLink = if (ptUid.isNotBlank() && state.settings.studentPortalCode.isNotBlank()) {
                        "$cleanBaseUrl/s/2026-w47?pt=$ptUid&code=${state.settings.studentPortalCode}"
                    } else {
                        "$cleanBaseUrl/s/2026-w47"
                    }
                    val samplePreview = bodyText
                        .replace("{nome}", "Ana")
                        .replace("{treinos}", "• Segunda, 16 Nov – 18h00\n• Quarta, 18 Nov – 19h00")
                        .replace("{link}", previewLink)
                        .replace("{semana}", state.activeWeek?.label ?: "16–22 Nov")
                        .replace("{mes}", "Dez 2026")
                        .replace("{valor}", " (€65)")
                        .replace("{duracao}", "6 meses")
                        .replace("{data}", "15/01/2027")
                        .replace("{dias}", "10")
                        .replace("{idade}", "32")
                    Text(samplePreview, style = MaterialTheme.typography.bodySmall, color = TextPrimaryDark, modifier = Modifier.padding(10.dp))
                }
                Spacer(Modifier.height(10.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    TextButton(onClick = { viewModel.resetTemplate(template) }) {
                        Text("Repor original", color = TextSecondaryDark)
                    }
                    Spacer(Modifier.weight(1f))
                    GoldPrimaryButton(
                        text = "Guardar",
                        onClick = { viewModel.saveTemplate(template.copy(body = bodyText)) }
                    )
                }
            }
        }
    }
}

@Composable
fun PtSettingsSection(
    state: StudioUiState,
    viewModel: NewShapeViewModel
) {
    val context = LocalContext.current
    var clientsCanEdit by remember(state.settings) { mutableStateOf(state.settings.clientsCanEdit) }
    var cutoffMinutesText by remember(state.settings) { mutableStateOf(state.settings.effectiveCutoffMinutes().toString()) }
    var reminderLeadMinutesText by remember(state.settings) { mutableStateOf(state.settings.effectiveReminderLeadMinutes().toString()) }
    var whatsappWeb by remember(state.settings) { mutableStateOf(state.settings.whatsappWebMode) }
    var siteBaseUrl by remember(state.settings) { mutableStateOf(state.settings.siteBaseUrl) }
    var ptWhatsappPhone by remember(state.settings) { mutableStateOf(state.settings.ptWhatsappPhone) }

    var hasNotifPermission by remember { mutableStateOf(WorkoutNotificationHelper.hasNotificationPermission(context)) }
    var ptAlertsEnabled by remember { mutableStateOf(WorkoutNotificationHelper.isPtAlertsEnabled(context)) }
    val ptNotifPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission()
    ) { granted ->
        hasNotifPermission = granted
        if (granted) {
            ptAlertsEnabled = true
            WorkoutNotificationHelper.setPtAlertsEnabled(context, true)
        }
    }

    val cleanBaseUrl = state.settings.siteBaseUrl.trimEnd('/').ifBlank { "https://newshape.vercel.app" }
    val ptLink = "$cleanBaseUrl/painel"
    val studentLink = remember(state.settings, state.currentUserId) {
        val ptUid = state.settings.userId.ifBlank { state.currentUserId }
        val code = state.settings.studentPortalCode
        if (ptUid.isNotBlank() && code.isNotBlank()) "$cleanBaseUrl/aluno?pt=$ptUid&code=$code"
        else if (ptUid.isNotBlank()) "$cleanBaseUrl/aluno?pt=$ptUid"
        else "$cleanBaseUrl/aluno"
    }
    val studentInviteText = remember(studentLink, state.messageTemplates) {
        val raw = (state.messageTemplates.find { it.templateKey == "CONVITE_PORTAL_ALUNO" }
            ?: SeedCatalog.defaultTemplates.find { it.templateKey == "CONVITE_PORTAL_ALUNO" })
            ?.body.orEmpty()
        raw.replace("{link}", studentLink)
    }

    ScrollToTopLazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            Text("Definições do Estúdio", style = MaterialTheme.typography.headlineMedium, color = TextPrimaryDark)
            Text(
                "Notificações na barra do telemóvel, regras de marcação, WhatsApp e links de acesso.",
                style = MaterialTheme.typography.bodySmall,
                color = TextSecondaryDark
            )
        }

        // Notificações na barra do telemóvel em destaque no topo
        item {
            BrandCard(highlightBorder = true) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text("Notificações na barra do telemóvel (PT)", style = MaterialTheme.typography.titleMedium, color = NewShapeGoldBright)
                        Text(
                            "Recebe um alerta imediato na barra do telemóvel sempre que um aluno registar feedback, avaliação, cancelar ou alterar o horário.",
                            style = MaterialTheme.typography.bodySmall,
                            color = TextSecondaryDark
                        )
                    }
                    Switch(
                        checked = ptAlertsEnabled && hasNotifPermission,
                        onCheckedChange = { enable ->
                            if (enable && !hasNotifPermission && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                                ptNotifPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                            } else {
                                ptAlertsEnabled = enable
                                WorkoutNotificationHelper.setPtAlertsEnabled(context, enable)
                            }
                        },
                        modifier = Modifier.testTag("pt_push_alerts_switch"),
                        colors = SwitchDefaults.colors(checkedThumbColor = TextOnGold, checkedTrackColor = NewShapeGold)
                    )
                }
                Spacer(Modifier.height(10.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                    if (!hasNotifPermission && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                        GoldPrimaryButton(
                            text = "Ativar notificações no telemóvel",
                            icon = Icons.Default.NotificationsActive,
                            onClick = { ptNotifPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS) },
                            modifier = Modifier.weight(1f),
                            testTag = "pt_request_notif_perm_btn"
                        )
                    } else {
                        DarkSecondaryButton(
                            text = "Testar notificação",
                            icon = Icons.Default.NotificationsActive,
                            onClick = {
                                WorkoutNotificationHelper.showImmediateNotification(
                                    context = context,
                                    channelId = WorkoutNotificationHelper.CHANNEL_PT_ALERTS,
                                    title = "New Shape · Alertas ativos",
                                    body = "Vais ser notificado sempre que um aluno enviar mensagem, cancelar ou mudar de horário.",
                                    notificationId = 9001
                                )
                            },
                            modifier = Modifier.weight(1f).testTag("pt_test_notif_btn")
                        )
                    }
                }
            }
        }

        item {
            BrandCard {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text("Clientes podem alterar o pedido", style = MaterialTheme.typography.titleSmall, color = TextPrimaryDark)
                        Text(
                            "Mesmo depois de confirmado. A alteração volta à fila como \"Alterado\".",
                            style = MaterialTheme.typography.bodySmall,
                            color = TextSecondaryDark
                        )
                    }
                    Switch(
                        checked = clientsCanEdit,
                        onCheckedChange = { clientsCanEdit = it },
                        colors = SwitchDefaults.colors(checkedThumbColor = TextOnGold, checkedTrackColor = NewShapeGold)
                    )
                }
                Spacer(Modifier.height(12.dp))
                val parsedCutoffMins = (cutoffMinutesText.toIntOrNull() ?: 15).coerceIn(0, 4320)
                val previewLabel = when {
                    parsedCutoffMins <= 0 -> "sem limite"
                    parsedCutoffMins >= 60 && parsedCutoffMins % 60 == 0 -> "${parsedCutoffMins / 60}h"
                    else -> "$parsedCutoffMins min"
                }
                OutlinedTextField(
                    value = cutoffMinutesText,
                    onValueChange = { cutoffMinutesText = it.filter { c -> c.isDigit() }.take(4) },
                    label = { Text("Antecedência mínima antes do treino (minutos)") },
                    supportingText = {
                        Text(
                            "Atual: $previewLabel antes do treino",
                            color = NewShapeGoldBright
                        )
                    },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth().testTag("cutoff_minutes_input"),
                    colors = darkFieldColors()
                )
                Spacer(Modifier.height(6.dp))
                Row(
                    modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    listOf(
                        15 to "15 min",
                        30 to "30 min",
                        60 to "1h",
                        120 to "2h",
                        720 to "12h",
                        0 to "Sem limite"
                    ).forEach { (mins, label) ->
                        FilterChip(
                            selected = parsedCutoffMins == mins,
                            onClick = { cutoffMinutesText = mins.toString() },
                            label = { Text(label) },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = NewShapeGold,
                                selectedLabelColor = TextOnGold
                            )
                        )
                    }
                }
                Spacer(Modifier.height(14.dp))
                val parsedReminderMins = (reminderLeadMinutesText.toIntOrNull() ?: 60).coerceIn(5, 1440)
                val reminderPreviewLabel = formatReminderLeadLabel(parsedReminderMins)
                OutlinedTextField(
                    value = reminderLeadMinutesText,
                    onValueChange = { reminderLeadMinutesText = it.filter { c -> c.isDigit() }.take(4) },
                    label = { Text("Antecedência padrão dos lembretes de treino dos alunos (minutos)") },
                    supportingText = {
                        Text(
                            "Atual: $reminderPreviewLabel antes do treino (entre 5 min e 24h)",
                            color = NewShapeGoldBright
                        )
                    },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    modifier = Modifier.fillMaxWidth().testTag("reminder_lead_minutes_input"),
                    colors = darkFieldColors()
                )
                Spacer(Modifier.height(6.dp))
                Row(
                    modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    listOf(
                        15 to "15 min",
                        30 to "30 min",
                        45 to "45 min",
                        60 to "1h",
                        120 to "2h",
                        1440 to "24h"
                    ).forEach { (mins, label) ->
                        FilterChip(
                            selected = parsedReminderMins == mins,
                            onClick = { reminderLeadMinutesText = mins.toString() },
                            label = { Text(label) },
                            modifier = Modifier.testTag("reminder_lead_preset_$mins"),
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = NewShapeGold,
                                selectedLabelColor = TextOnGold
                            )
                        )
                    }
                }
                Spacer(Modifier.height(12.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text("Usar web.whatsapp.com", style = MaterialTheme.typography.titleSmall, color = TextPrimaryDark)
                        Text("Útil se usares no computador e a app não abrir.", style = MaterialTheme.typography.bodySmall, color = TextSecondaryDark)
                    }
                    Switch(
                        checked = whatsappWeb,
                        onCheckedChange = { whatsappWeb = it },
                        colors = SwitchDefaults.colors(checkedThumbColor = TextOnGold, checkedTrackColor = NewShapeGold)
                    )
                }
                Spacer(Modifier.height(12.dp))
                OutlinedTextField(
                    value = ptWhatsappPhone,
                    onValueChange = { ptWhatsappPhone = it.filter { c -> c.isDigit() }.take(9) },
                    label = { Text("Telemóvel WhatsApp do PT (9 dígitos)") },
                    supportingText = {
                        Text(
                            "Usado quando um aluno cancela ou altera o horário para te enviar aviso pelo WhatsApp.",
                            color = TextSecondaryDark
                        )
                    },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                    modifier = Modifier.fillMaxWidth().testTag("pt_whatsapp_phone_input"),
                    colors = darkFieldColors()
                )
                Spacer(Modifier.height(12.dp))
                OutlinedTextField(
                    value = siteBaseUrl,
                    onValueChange = { siteBaseUrl = it },
                    label = { Text("Endereço do site nos links") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                    colors = darkFieldColors()
                )
                Spacer(Modifier.height(16.dp))
                GoldPrimaryButton(
                    text = "Guardar definições",
                    onClick = {
                        val mins = (cutoffMinutesText.toIntOrNull() ?: 15).coerceIn(0, 4320)
                        val reminderMins = (reminderLeadMinutesText.toIntOrNull() ?: 60).coerceIn(5, 1440)
                        viewModel.saveSettings(
                            state.settings.copy(
                                clientsCanEdit = clientsCanEdit,
                                cutoffHours = mins / 60,
                                cutoffMinutes = mins,
                                reminderLeadMinutes = reminderMins,
                                whatsappWebMode = whatsappWeb,
                                siteBaseUrl = siteBaseUrl.trim().ifBlank { "https://newshape.vercel.app" },
                                ptWhatsappPhone = ptWhatsappPhone,
                                seeded = true
                            )
                        )
                    },
                    modifier = Modifier.fillMaxWidth(),
                    testTag = "save_studio_settings_btn"
                )
            }
        }

        item {
            PortalLinksCardAndroid(
                ptLink = ptLink,
                studentLink = studentLink,
                studentInviteText = studentInviteText,
                whatsappWebMode = state.settings.whatsappWebMode,
                onRegenerateCode = { viewModel.regenerateStudentPortalCode() }
            )
        }
    }
}

@Composable
internal fun PortalLinksCardAndroid(
    ptLink: String,
    studentLink: String,
    studentInviteText: String,
    whatsappWebMode: Boolean,
    onRegenerateCode: () -> Unit
) {
    val context = LocalContext.current
    var showConfirmRenew by remember { mutableStateOf(false) }

    BrandCard(highlightBorder = true) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Text(
                "Links de Acesso (PT e Aluno)",
                style = MaterialTheme.typography.titleMedium,
                color = NewShapeGoldBright,
                fontWeight = FontWeight.Bold,
                modifier = Modifier.weight(1f)
            )
            TextButton(
                onClick = { showConfirmRenew = true },
                modifier = Modifier
                    .heightIn(min = 48.dp)
                    .testTag("portal_links_renew_btn")
            ) {
                Icon(
                    imageVector = Icons.Default.Refresh,
                    contentDescription = "Renovar link do aluno",
                    tint = NewShapeGoldBright,
                    modifier = Modifier.size(16.dp)
                )
                Spacer(Modifier.width(4.dp))
                Text(
                    "Renovar link",
                    color = NewShapeGoldBright,
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = FontWeight.Bold
                )
            }
        }
        Spacer(Modifier.height(6.dp))
        Text("Link do PT (Painel Web)", style = MaterialTheme.typography.labelMedium, color = TextPrimaryDark)
        Text(ptLink, style = MaterialTheme.typography.bodySmall, color = TextSecondaryDark)
        Spacer(Modifier.height(6.dp))
        DarkSecondaryButton(
            text = "Copiar Link do PT",
            onClick = { copyToClipboard(context, ptLink, "Link do PT copiado!") },
            modifier = Modifier.fillMaxWidth()
        )
        Spacer(Modifier.height(12.dp))
        Text("Link do Aluno (só telemóvel)", style = MaterialTheme.typography.labelMedium, color = NewShapeGoldBright)
        Text(studentLink, style = MaterialTheme.typography.bodySmall, color = TextPrimaryDark)
        Spacer(Modifier.height(8.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            DarkSecondaryButton(
                text = "Copiar Aluno",
                onClick = { copyToClipboard(context, studentLink, "Link do Aluno copiado!") },
                modifier = Modifier.weight(1f)
            )
            GoldPrimaryButton(
                text = "WhatsApp",
                onClick = { openWhatsApp(context, null, studentInviteText, whatsappWebMode) },
                modifier = Modifier.weight(1f)
            )
        }
    }

    if (showConfirmRenew) {
        AlertDialog(
            onDismissRequest = { showConfirmRenew = false },
            containerColor = CharcoalSurface,
            title = {
                Text(
                    "Renovar link do estúdio?",
                    color = NewShapeGoldBright,
                    fontWeight = FontWeight.Bold
                )
            },
            text = {
                Text(
                    "Isto cria um novo código de acesso para o Portal do Aluno. Os links antigos enviados anteriormente deixarão de funcionar até enviares o novo link aos alunos.",
                    color = TextPrimaryDark,
                    style = MaterialTheme.typography.bodyMedium
                )
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        showConfirmRenew = false
                        onRegenerateCode()
                    },
                    modifier = Modifier
                        .heightIn(min = 48.dp)
                        .testTag("confirm_renew_portal_link_btn")
                ) {
                    Text("Renovar agora", color = NewShapeGoldBright, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(
                    onClick = { showConfirmRenew = false },
                    modifier = Modifier.heightIn(min = 48.dp)
                ) {
                    Text("Cancelar", color = TextSecondaryDark)
                }
            }
        )
    }
}

@Composable
private fun FixedScheduleManagerDialog(
    clients: List<ClientRecord>,
    initialClientId: String?,
    onDismiss: () -> Unit,
    onSaveClient: (ClientRecord, List<String>) -> Unit
) {
    val activeClients = remember(clients) {
        clients.filter { it.active }.sortedBy { it.name.lowercase() }
    }
    var selectedClientId by remember(initialClientId, activeClients) {
        mutableStateOf(
            initialClientId?.takeIf { id -> activeClients.any { it.id == id } }
                ?: activeClients.firstOrNull()?.id
                ?: ""
        )
    }
    val selectedClient = activeClients.find { it.id == selectedClientId }
    var draftSlots by remember(selectedClient?.id, selectedClient?.fixedSlots) {
        mutableStateOf(SeedCatalog.normalizeFixedSlots(selectedClient?.fixedSlots.orEmpty()))
    }
    var selectedDay by remember { mutableIntStateOf(1) }
    var hourText by remember { mutableStateOf("09") }
    var minuteText by remember { mutableStateOf("00") }
    var clientMenuExpanded by remember { mutableStateOf(false) }

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = CharcoalSurface,
        title = { Text("Gerir Dias Fixos", color = NewShapeGoldBright, fontWeight = FontWeight.Bold) },
        text = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Text(
                    text = "Define os dias e horas fixas de cada aluno. As marcações entram automaticamente em Por confirmar para o PT aprovar.",
                    style = MaterialTheme.typography.bodySmall,
                    color = TextSecondaryDark
                )
                if (activeClients.isEmpty()) {
                    Text("Sem alunos ativos.", style = MaterialTheme.typography.bodyMedium, color = TextSecondaryDark)
                } else {
                    Box(modifier = Modifier.fillMaxWidth()) {
                        Surface(
                            color = ElevatedCharcoal,
                            shape = RoundedCornerShape(10.dp),
                            border = BorderStroke(1.dp, HairlineBorder),
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(10.dp))
                                .clickable { clientMenuExpanded = true }
                                .testTag("fixed_mgr_client_picker")
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 12.dp, vertical = 12.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text(
                                    text = selectedClient?.name ?: "Escolher aluno",
                                    style = MaterialTheme.typography.bodyMedium,
                                    fontWeight = FontWeight.Bold,
                                    color = TextPrimaryDark
                                )
                                Icon(Icons.Default.ArrowDropDown, contentDescription = "Escolher aluno", tint = NewShapeGold)
                            }
                        }
                        DropdownMenu(
                            expanded = clientMenuExpanded,
                            onDismissRequest = { clientMenuExpanded = false }
                        ) {
                            activeClients.forEach { c ->
                                val countSuffix = if (c.fixedSlots.isNotEmpty()) " (${c.fixedSlots.size} fixo)" else ""
                                DropdownMenuItem(
                                    text = { Text("${c.name}$countSuffix") },
                                    onClick = {
                                        selectedClientId = c.id
                                        clientMenuExpanded = false
                                    }
                                )
                            }
                        }
                    }

                    Text(
                        text = "Horários fixos (${draftSlots.size})",
                        style = MaterialTheme.typography.labelMedium,
                        color = NewShapeGoldBright
                    )
                    if (draftSlots.isEmpty()) {
                        Text(
                            text = "Nenhum horário fixo definido para este aluno.",
                            style = MaterialTheme.typography.bodySmall,
                            color = TextSecondaryDark
                        )
                    } else {
                        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            draftSlots.forEach { slot ->
                                Surface(
                                    color = NewShapeGoldMuted,
                                    shape = RoundedCornerShape(10.dp),
                                    border = BorderStroke(1.dp, NewShapeGold.copy(alpha = 0.45f)),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(horizontal = 12.dp, vertical = 6.dp),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Text(
                                            text = SeedCatalog.formatFixedSlot(slot),
                                            style = MaterialTheme.typography.bodyMedium,
                                            fontWeight = FontWeight.Bold,
                                            color = NewShapeGoldBright
                                        )
                                        IconButton(
                                            onClick = { draftSlots = draftSlots.filterNot { it == slot } },
                                            modifier = Modifier.size(32.dp)
                                        ) {
                                            Icon(
                                                Icons.Default.Close,
                                                contentDescription = "Remover ${SeedCatalog.formatFixedSlot(slot)}",
                                                tint = NewShapeGoldBright,
                                                modifier = Modifier.size(16.dp)
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }

                    Text("Dia da semana", style = MaterialTheme.typography.labelSmall, color = TextSecondaryDark)
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState())
                    ) {
                        SeedCatalog.FIXED_DAY_OPTIONS.forEach { day ->
                            FilterChip(
                                selected = selectedDay == day.dayOfWeek,
                                onClick = { selectedDay = day.dayOfWeek },
                                label = { Text(day.shortLabel) },
                                colors = FilterChipDefaults.filterChipColors(
                                    selectedContainerColor = NewShapeGold,
                                    selectedLabelColor = TextOnGold
                                )
                            )
                        }
                    }

                    Row(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        OutlinedTextField(
                            value = hourText,
                            onValueChange = { hourText = it.filter(Char::isDigit).take(2) },
                            label = { Text("Hora") },
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            modifier = Modifier.weight(1f),
                            colors = darkFieldColors()
                        )
                        OutlinedTextField(
                            value = minuteText,
                            onValueChange = { minuteText = it.filter(Char::isDigit).take(2) },
                            label = { Text("Min") },
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            modifier = Modifier.weight(1f),
                            colors = darkFieldColors()
                        )
                        DarkSecondaryButton(
                            text = "+ Add",
                            onClick = {
                                val h = (hourText.toIntOrNull() ?: 9).coerceIn(0, 23)
                                val m = (minuteText.toIntOrNull() ?: 0).coerceIn(0, 59)
                                val slotKey = "$selectedDay|${String.format("%02d:%02d", h, m)}"
                                draftSlots = SeedCatalog.normalizeFixedSlots(draftSlots + slotKey)
                            },
                            modifier = Modifier.testTag("fixed_mgr_add_slot_btn")
                        )
                    }
                }
            }
        },
        confirmButton = {
            GoldPrimaryButton(
                text = "Guardar Dias Fixos",
                enabled = selectedClient != null,
                onClick = {
                    selectedClient?.let {
                        onSaveClient(it, draftSlots)
                        onDismiss()
                    }
                },
                testTag = "fixed_mgr_save_btn"
            )
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text("Fechar", color = TextSecondaryDark)
            }
        }
    )
}

@Composable
fun DayWorkoutTypesDialog(
    weekLabel: String,
    initialEnabled: Boolean,
    initialTypes: Map<String, String>,
    initialFocusDay: Int = 1,
    onDismiss: () -> Unit,
    onSave: (Boolean, Map<String, String>) -> Unit
) {
    val days = remember {
        listOf(
            1 to "Segunda-feira",
            2 to "Terça-feira",
            3 to "Quarta-feira",
            4 to "Quinta-feira",
            5 to "Sexta-feira",
            6 to "Sábado",
            7 to "Domingo"
        )
    }
    var enabled by remember(initialEnabled, initialTypes) { mutableStateOf(initialEnabled) }
    var draftTypes by remember(initialTypes) {
        mutableStateOf(
            days.associate { (d, _) -> d.toString() to (initialTypes[d.toString()] ?: "") }
        )
    }
    var expandedSuggestionsDay by remember(initialFocusDay) { mutableIntStateOf(initialFocusDay.coerceIn(1, 7)) }

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = CharcoalSurface,
        title = {
            Column {
                Text("Tipo de treino por dia", color = NewShapeGoldBright, fontWeight = FontWeight.Bold)
                Text(weekLabel, style = MaterialTheme.typography.bodySmall, color = TextSecondaryDark)
            }
        },
        text = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = 460.dp)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Surface(
                    color = ElevatedCharcoal,
                    shape = RoundedCornerShape(12.dp),
                    border = BorderStroke(1.dp, if (enabled) NewShapeGold.copy(alpha = 0.65f) else HairlineBorder),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 12.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "Mostrar tipo de treino nos dias",
                                style = MaterialTheme.typography.titleSmall,
                                color = TextPrimaryDark,
                                fontWeight = FontWeight.Bold
                            )
                            Text(
                                text = if (enabled) {
                                    "Os dias preenchidos aparecem na tua agenda e aos alunos."
                                } else {
                                    "Desativado · Nada é mostrado aos alunos nesta semana."
                                },
                                style = MaterialTheme.typography.bodySmall,
                                color = TextSecondaryDark
                            )
                        }
                        Spacer(Modifier.width(8.dp))
                        Switch(
                            checked = enabled,
                            onCheckedChange = { enabled = it },
                            colors = SwitchDefaults.colors(
                                checkedThumbColor = TextOnGold,
                                checkedTrackColor = NewShapeGold
                            ),
                            modifier = Modifier.testTag("day_types_master_switch")
                        )
                    }
                }

                if (enabled) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(
                            text = "Preenche apenas os dias que quiseres (opcional):",
                            style = MaterialTheme.typography.labelMedium,
                            color = TextSecondaryDark,
                            modifier = Modifier.weight(1f)
                        )
                        if (draftTypes.values.any { it.isNotBlank() }) {
                            TextButton(
                                onClick = {
                                    draftTypes = days.associate { (d, _) -> d.toString() to "" }
                                },
                                modifier = Modifier.testTag("day_types_clear_all_btn")
                            ) {
                                Text("Limpar tudo", color = DangerRed, fontWeight = FontWeight.Bold)
                            }
                        }
                    }

                    days.forEach { (dayNum, dayName) ->
                        val key = dayNum.toString()
                        val value = draftTypes[key].orEmpty()
                        val isSuggestionsOpen = expandedSuggestionsDay == dayNum
                        Surface(
                            color = ElevatedCharcoal,
                            shape = RoundedCornerShape(12.dp),
                            border = BorderStroke(
                                1.dp,
                                if (value.isNotBlank()) NewShapeGold.copy(alpha = 0.45f) else HairlineBorder
                            ),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Column(
                                modifier = Modifier.padding(10.dp),
                                verticalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween
                                ) {
                                    Text(
                                        text = dayName,
                                        style = MaterialTheme.typography.labelLarge,
                                        fontWeight = FontWeight.Bold,
                                        color = if (value.isNotBlank()) NewShapeGoldBright else TextPrimaryDark
                                    )
                                    TextButton(
                                        onClick = {
                                            expandedSuggestionsDay = if (isSuggestionsOpen) 0 else dayNum
                                        },
                                        contentPadding = PaddingValues(horizontal = 8.dp, vertical = 0.dp)
                                    ) {
                                        Text(
                                            text = if (isSuggestionsOpen) "Ocultar sugestões" else "Sugestões",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = NewShapeGold
                                        )
                                    }
                                }

                                OutlinedTextField(
                                    value = value,
                                    onValueChange = { next ->
                                        draftTypes = draftTypes + (key to next.take(60))
                                    },
                                    placeholder = {
                                        Text("Ex: Pernas & Glúteos (deixa vazio se não quiseres)")
                                    },
                                    singleLine = true,
                                    trailingIcon = if (value.isNotBlank()) {
                                        {
                                            IconButton(
                                                onClick = { draftTypes = draftTypes + (key to "") }
                                            ) {
                                                Icon(
                                                    Icons.Default.Close,
                                                    contentDescription = "Limpar $dayName",
                                                    tint = TextSecondaryDark,
                                                    modifier = Modifier.size(18.dp)
                                                )
                                            }
                                        }
                                    } else null,
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .testTag("day_type_input_$dayNum"),
                                    colors = darkFieldColors()
                                )

                                if (isSuggestionsOpen) {
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .horizontalScroll(rememberScrollState()),
                                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                                    ) {
                                        DEFAULT_DAY_WORKOUT_TYPE_SUGGESTIONS.forEach { suggestion ->
                                            val selected = value.equals(suggestion, ignoreCase = true)
                                            FilterChip(
                                                selected = selected,
                                                onClick = {
                                                    draftTypes = draftTypes + (key to if (selected) "" else suggestion)
                                                },
                                                label = { Text(suggestion, style = MaterialTheme.typography.labelSmall) },
                                                colors = FilterChipDefaults.filterChipColors(
                                                    selectedContainerColor = NewShapeGold,
                                                    selectedLabelColor = TextOnGold
                                                )
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        },
        confirmButton = {
            GoldPrimaryButton(
                text = "Guardar",
                onClick = {
                    val cleaned = draftTypes
                        .mapValues { (_, v) -> v.trim().take(60) }
                        .filterValues { it.isNotBlank() }
                    onSave(enabled, cleaned)
                },
                testTag = "day_types_save_btn"
            )
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text("Cancelar", color = TextSecondaryDark)
            }
        }
    )
}


