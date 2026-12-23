package com.example.ui.screens

import android.Manifest
import android.os.Build
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Chat
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.automirrored.filled.Logout
import androidx.compose.material.icons.automirrored.filled.ReceiptLong
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.data.ReportExporter
import com.example.data.SeedCatalog
import com.example.data.model.*
import com.example.notifications.WorkoutNotificationHelper
import com.example.security.StudentPinHasher
import com.example.ui.NewShapeViewModel
import com.example.ui.StudioUiState
import com.example.ui.components.*
import com.example.ui.theme.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.Calendar

@Composable
fun StudentMainScaffold(
    state: StudioUiState,
    viewModel: NewShapeViewModel,
    onSignOut: () -> Unit
) {
    val student = state.activeStudent
    if (student == null) {
        Box(
            modifier = Modifier.fillMaxSize().background(ObsidianBg),
            contentAlignment = Alignment.Center
        ) {
            Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.padding(24.dp)) {
                Text("Nenhum perfil de aluno selecionado", style = MaterialTheme.typography.titleLarge, color = TextPrimaryDark)
                Spacer(Modifier.height(12.dp))
                GoldPrimaryButton(text = "Escolher Perfil", onClick = { viewModel.backToRoleSelector() })
            }
        }
        return
    }

    var selectedTab by remember { mutableIntStateOf(0) }
    var showSettingsDialog by remember { mutableStateOf(false) }
    var showBillingDialog by remember { mutableStateOf(false) }
    val firstName = student.name.trim().split(" ").firstOrNull().orEmpty()

    // One-time lazy loading of secondary collections per student tab
    LaunchedEffect(selectedTab) {
        when (selectedTab) {
            0 -> { // Agenda
                viewModel.ensureAnnouncementsLoaded()
                viewModel.ensurePaymentsLoaded()
            }
            1 -> { // Treino
                viewModel.ensureTrainingLoaded()
                viewModel.ensureAnnouncementsLoaded()
            }
            2 -> { // Avaliação
                viewModel.ensureAssessmentsLoaded()
                viewModel.ensureTrainingLoaded()
            }
        }
    }

    val navItems = listOf(
        Triple("Agenda", Icons.Default.CalendarMonth, "student_nav_agenda"),
        Triple("Treino", Icons.Default.FitnessCenter, "student_nav_workout"),
        Triple("Avaliação", Icons.Default.MonitorWeight, "student_nav_assessment")
    )

    BoxWithConstraints(
        modifier = Modifier
            .fillMaxSize()
            .background(ObsidianBg)
    ) {
        val isWide = maxWidth >= 600.dp

        Scaffold(
            containerColor = ObsidianBg,
            contentWindowInsets = WindowInsets.safeDrawing,
            topBar = {
                Surface(color = CharcoalSurface, tonalElevation = 2.dp) {
                    Column {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 16.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            NewShapeLogo(compact = true)
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(2.dp)
                            ) {
                                if (selectedTab > 0) {
                                    IconButton(
                                        onClick = {
                                            when (selectedTab) {
                                                1 -> viewModel.ensureTrainingLoaded(force = true)
                                                2 -> {
                                                    viewModel.ensureAssessmentsLoaded(force = true)
                                                    viewModel.ensureTrainingLoaded(force = true)
                                                }
                                            }
                                        },
                                        modifier = Modifier.testTag("student_refresh_tab_btn")
                                    ) {
                                        Icon(
                                            Icons.Default.Refresh,
                                            contentDescription = "Atualizar separador",
                                            tint = TextSecondaryDark
                                        )
                                    }
                                }
                                IconButton(
                                    onClick = { showSettingsDialog = true },
                                    modifier = Modifier.testTag("student_settings_btn")
                                ) {
                                    Icon(
                                        Icons.Default.Settings,
                                        contentDescription = "Definições e notificações",
                                        tint = NewShapeGoldBright
                                    )
                                }
                                TextButton(
                                    onClick = { viewModel.enterPtMode() },
                                    modifier = Modifier.testTag("switch_to_pt_btn")
                                ) {
                                    Icon(
                                        Icons.Default.SwapHoriz,
                                        contentDescription = "Vista PT",
                                        tint = NewShapeGold,
                                        modifier = Modifier.size(18.dp)
                                    )
                                    Spacer(Modifier.width(4.dp))
                                    Text("PT", color = NewShapeGold, fontWeight = FontWeight.Bold)
                                }
                                IconButton(
                                    onClick = { viewModel.backToRoleSelector() },
                                    modifier = Modifier.testTag("student_role_selector_btn")
                                ) {
                                    Icon(Icons.Default.SwitchAccount, contentDescription = "Trocar perfil", tint = TextSecondaryDark)
                                }
                                IconButton(
                                    onClick = onSignOut,
                                    modifier = Modifier.testTag("student_sign_out_btn")
                                ) {
                                    Icon(Icons.AutoMirrored.Filled.Logout, contentDescription = "Terminar sessão Google", tint = TextSecondaryDark)
                                }
                            }
                        }

                        state.statusBannerMessage?.let { msg ->
                            Surface(
                                color = ElevatedCharcoal,
                                modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 4.dp),
                                shape = RoundedCornerShape(10.dp)
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 6.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween
                                ) {
                                    Text(msg, style = MaterialTheme.typography.bodySmall, color = NewShapeGoldBright, modifier = Modifier.weight(1f))
                                    IconButton(onClick = { viewModel.clearBanner() }, modifier = Modifier.size(32.dp)) {
                                        Icon(Icons.Default.Close, contentDescription = "Fechar aviso", tint = TextSecondaryDark, modifier = Modifier.size(16.dp))
                                    }
                                }
                            }
                        }
                    }
                }
            },
            bottomBar = {
                if (!isWide) {
                    FloatingPillBottomBar(
                        items = navItems.map { (label, icon, tag) ->
                            FloatingPillNavItem(
                                label = label,
                                icon = icon,
                                testTag = tag
                            )
                        },
                        selectedIndex = selectedTab,
                        onSelect = { idx -> selectedTab = idx },
                        maxWidth = 400.dp,
                        labelFontSize = 11.sp
                    )
                }
            }
        ) { innerPadding ->
            Row(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding)
            ) {
                if (isWide) {
                    NavigationRail(containerColor = CharcoalSurface) {
                        Spacer(Modifier.weight(1f))
                        navItems.forEachIndexed { idx, (label, icon, tag) ->
                            NavigationRailItem(
                                selected = selectedTab == idx,
                                onClick = { selectedTab = idx },
                                modifier = Modifier.testTag(tag),
                                icon = { Icon(icon, contentDescription = label) },
                                label = { Text(label) },
                                colors = NavigationRailItemDefaults.colors(
                                    selectedIconColor = NewShapeGold,
                                    selectedTextColor = NewShapeGold,
                                    indicatorColor = NewShapeGoldMuted,
                                    unselectedIconColor = TextSecondaryDark,
                                    unselectedTextColor = TextSecondaryDark
                                )
                            )
                        }
                        Spacer(Modifier.weight(1f))
                    }
                }

                Box(
                    modifier = Modifier.weight(1f).fillMaxHeight(),
                    contentAlignment = Alignment.TopCenter
                ) {
                    Box(modifier = Modifier.fillMaxSize().widthIn(max = 840.dp)) {
                        when (selectedTab) {
                            0 -> StudentBookingScreen(
                                student = student,
                                state = state,
                                viewModel = viewModel,
                                onOpenBilling = { showBillingDialog = true }
                            )
                            1 -> StudentWorkoutScreen(student = student, state = state, viewModel = viewModel)
                            else -> StudentAssessmentScreen(student = student, state = state, viewModel = viewModel)
                        }
                    }
                }
            }
        }
    }

    if (showSettingsDialog) {
        StudentSettingsDialog(
            student = student,
            state = state,
            viewModel = viewModel,
            onDismiss = { showSettingsDialog = false }
        )
    }

    if (showBillingDialog) {
        StudentBillingDialog(
            student = student,
            state = state,
            onRefresh = { viewModel.ensurePaymentsLoaded(force = true) },
            onDismiss = { showBillingDialog = false }
        )
    }

    BirthDateMandatoryDialog(
        client = student,
        onSaveBirthDate = { bd, onResult ->
            viewModel.updateClientBirthDate(student.id, bd, onResult)
        },
        onSwitchToPt = if (state.isSuperAdmin) {
            { viewModel.enterPtMode() }
        } else null
    )

    ChristmasDailyPopupDialog(
        client = student,
        blocked = parseBirthDate(student.birthDate) == null
    )
}

@Composable
private fun StudentSettingsDialog(
    student: ClientRecord,
    state: StudioUiState,
    viewModel: NewShapeViewModel,
    onDismiss: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val firstName = student.name.trim().split(" ").firstOrNull().orEmpty().ifBlank { student.name }
    val studioDefaultLead = state.settings.effectiveReminderLeadMinutes()
    val visibleSessions = remember(state.sessions) { state.sessions.filter { !it.isPtOnlyPersonalSession() } }

    var hasNotifPermission by remember { mutableStateOf(WorkoutNotificationHelper.hasNotificationPermission(context)) }
    var remindersEnabled by remember { mutableStateOf(WorkoutNotificationHelper.isStudentRemindersEnabled(context)) }
    var hasCustomLead by remember { mutableStateOf(WorkoutNotificationHelper.hasStudentCustomReminderLead(context)) }
    var reminderLeadMins by remember(studioDefaultLead) {
        mutableIntStateOf(WorkoutNotificationHelper.getStudentReminderLeadMinutes(context, studioDefaultLead))
    }

    var pinMode by remember { mutableStateOf("idle") } // idle | create | change | remove
    var pinCurrent by remember { mutableStateOf("") }
    var pinNew by remember { mutableStateOf("") }
    var pinConfirm by remember { mutableStateOf("") }
    var pinError by remember { mutableStateOf<String?>(null) }
    var pinSaving by remember { mutableStateOf(false) }

    val rescheduleReminders = { enabled: Boolean, lead: Int ->
        if (enabled && WorkoutNotificationHelper.hasNotificationPermission(context)) {
            WorkoutNotificationHelper.scheduleConfirmedWorkoutReminders(
                context = context,
                clientId = student.id,
                bookings = state.bookings,
                sessions = visibleSessions,
                leadMinutes = lead
            )
        } else {
            WorkoutNotificationHelper.cancelScheduledReminders(context)
        }
    }

    val permissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission()
    ) { granted ->
        hasNotifPermission = granted
        if (granted) {
            remindersEnabled = true
            WorkoutNotificationHelper.setStudentRemindersEnabled(context, true)
            rescheduleReminders(true, reminderLeadMins)
            Toast.makeText(context, "Notificações na barra do telemóvel ativadas!", Toast.LENGTH_SHORT).show()
        } else {
            Toast.makeText(context, "Permissão de notificações recusada.", Toast.LENGTH_SHORT).show()
        }
    }

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = CharcoalSurface,
        title = {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Icon(Icons.Default.Settings, contentDescription = null, tint = NewShapeGoldBright)
                Text("Definições", color = TextPrimaryDark, fontWeight = FontWeight.Bold)
            }
        },
        text = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Surface(
                    color = ElevatedCharcoal,
                    shape = RoundedCornerShape(12.dp),
                    border = BorderStroke(1.dp, NewShapeGold.copy(alpha = 0.5f)),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    "Notificações na barra do telemóvel",
                                    style = MaterialTheme.typography.titleSmall,
                                    color = NewShapeGoldBright,
                                    fontWeight = FontWeight.Bold
                                )
                                Text(
                                    "Recebe lembretes antes de cada treino confirmado.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = TextSecondaryDark
                                )
                            }
                            Switch(
                                checked = remindersEnabled && hasNotifPermission,
                                onCheckedChange = { enable ->
                                    if (enable && !hasNotifPermission && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                                        permissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                                    } else {
                                        remindersEnabled = enable
                                        WorkoutNotificationHelper.setStudentRemindersEnabled(context, enable)
                                        rescheduleReminders(enable, reminderLeadMins)
                                    }
                                },
                                modifier = Modifier.testTag("student_settings_notif_switch"),
                                colors = SwitchDefaults.colors(checkedThumbColor = TextOnGold, checkedTrackColor = NewShapeGold)
                            )
                        }

                        if (!hasNotifPermission && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                            GoldPrimaryButton(
                                text = "Ativar notificações no telemóvel",
                                icon = Icons.Default.NotificationsActive,
                                onClick = { permissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS) },
                                modifier = Modifier.fillMaxWidth(),
                                testTag = "student_settings_enable_notif_btn"
                            )
                        } else {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                StatusPill(
                                    text = if (remindersEnabled) "Ativas ✓" else "Desativadas",
                                    textColor = if (remindersEnabled) ConfirmedGreen else PendingAmber,
                                    containerColor = if (remindersEnabled) ConfirmedGreenContainer else PendingAmberContainer
                                )
                                Spacer(Modifier.weight(1f))
                                DarkSecondaryButton(
                                    text = "Testar",
                                    icon = Icons.Default.NotificationsActive,
                                    onClick = {
                                        WorkoutNotificationHelper.showImmediateNotification(
                                            context = context,
                                            channelId = WorkoutNotificationHelper.CHANNEL_REMINDERS,
                                            title = "New Shape · Lembrete de Treino",
                                            body = "Tudo pronto, $firstName! Vais receber avisos ${formatReminderLeadLabel(reminderLeadMins)} antes do treino.",
                                            notificationId = 9010
                                        )
                                    },
                                    modifier = Modifier.testTag("student_settings_test_notif_btn")
                                )
                            }
                        }

                        HorizontalDivider(color = HairlineBorder)
                        Text(
                            "Avisar antes do treino: ${formatReminderLeadLabel(reminderLeadMins)}",
                            style = MaterialTheme.typography.labelMedium,
                            color = TextPrimaryDark,
                            fontWeight = FontWeight.SemiBold
                        )
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            FilterChip(
                                selected = !hasCustomLead,
                                onClick = {
                                    hasCustomLead = false
                                    reminderLeadMins = studioDefaultLead
                                    WorkoutNotificationHelper.clearStudentCustomReminderLead(context)
                                    rescheduleReminders(remindersEnabled, studioDefaultLead)
                                },
                                label = { Text("Padrão PT (${formatReminderLeadLabel(studioDefaultLead)})") },
                                colors = FilterChipDefaults.filterChipColors(
                                    selectedContainerColor = NewShapeGold,
                                    selectedLabelColor = TextOnGold
                                )
                            )
                            listOf(
                                15 to "15 min",
                                30 to "30 min",
                                45 to "45 min",
                                60 to "1h",
                                120 to "2h"
                            ).forEach { (mins, label) ->
                                FilterChip(
                                    selected = hasCustomLead && reminderLeadMins == mins,
                                    onClick = {
                                        hasCustomLead = true
                                        reminderLeadMins = mins
                                        WorkoutNotificationHelper.setStudentReminderLeadMinutes(context, mins)
                                        rescheduleReminders(remindersEnabled, mins)
                                    },
                                    label = { Text(label) },
                                    colors = FilterChipDefaults.filterChipColors(
                                        selectedContainerColor = NewShapeGold,
                                        selectedLabelColor = TextOnGold
                                    )
                                )
                            }
                        }
                    }
                }

                // PIN de 4 Dígitos
                Surface(
                    color = ElevatedCharcoal,
                    shape = RoundedCornerShape(12.dp),
                    border = BorderStroke(1.dp, HairlineBorder),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        val hasPin = student.loginPinHash.isNotBlank()
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                                modifier = Modifier.weight(1f)
                            ) {
                                Icon(
                                    imageVector = if (hasPin) Icons.Default.Lock else Icons.Default.Key,
                                    contentDescription = "PIN de 4 dígitos",
                                    tint = NewShapeGoldBright,
                                    modifier = Modifier.size(18.dp)
                                )
                                Text(
                                    "PIN de 4 Dígitos",
                                    style = MaterialTheme.typography.titleSmall,
                                    color = NewShapeGoldBright,
                                    fontWeight = FontWeight.Bold
                                )
                            }
                            StatusPill(
                                text = if (hasPin) "PIN ativo 🔒" else "Sem PIN",
                                textColor = if (hasPin) ConfirmedGreen else TextSecondaryDark,
                                containerColor = if (hasPin) ConfirmedGreenContainer else ObsidianBg
                            )
                        }
                        Text(
                            text = if (hasPin) {
                                "A tua conta está protegida com PIN ao iniciar sessão."
                            } else {
                                "Adiciona um PIN de 4 dígitos para proteger o acesso à tua conta."
                            },
                            style = MaterialTheme.typography.bodySmall,
                            color = TextSecondaryDark
                        )

                        if (pinMode == "idle") {
                            if (!hasPin) {
                                GoldPrimaryButton(
                                    text = "Criar PIN de 4 dígitos",
                                    icon = Icons.Default.Key,
                                    onClick = {
                                        pinCurrent = ""
                                        pinNew = ""
                                        pinConfirm = ""
                                        pinError = null
                                        pinMode = "create"
                                    },
                                    modifier = Modifier.fillMaxWidth(),
                                    testTag = "student_settings_create_pin_btn"
                                )
                            } else {
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                                    DarkSecondaryButton(
                                        text = "Alterar PIN",
                                        onClick = {
                                            pinCurrent = ""
                                            pinNew = ""
                                            pinConfirm = ""
                                            pinError = null
                                            pinMode = "change"
                                        },
                                        modifier = Modifier.weight(1f).testTag("student_settings_change_pin_btn")
                                    )
                                    OutlinedButton(
                                        onClick = {
                                            pinCurrent = ""
                                            pinNew = ""
                                            pinConfirm = ""
                                            pinError = null
                                            pinMode = "remove"
                                        },
                                        border = BorderStroke(1.dp, DangerRed.copy(alpha = 0.6f)),
                                        modifier = Modifier.weight(1f).testTag("student_settings_remove_pin_btn")
                                    ) {
                                        Text("Remover PIN", color = DangerRed, fontWeight = FontWeight.Bold)
                                    }
                                }
                            }
                        } else {
                            if (pinMode == "change" || pinMode == "remove") {
                                OutlinedTextField(
                                    value = pinCurrent,
                                    onValueChange = {
                                        pinCurrent = it.filter { ch -> ch.isDigit() }.take(4)
                                        pinError = null
                                    },
                                    label = { Text("PIN atual (4 dígitos)") },
                                    placeholder = { Text("••••") },
                                    singleLine = true,
                                    visualTransformation = PasswordVisualTransformation(),
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                                    modifier = Modifier.fillMaxWidth().testTag("student_settings_pin_current_input"),
                                    colors = darkFieldColors()
                                )
                            }
                            if (pinMode == "create" || pinMode == "change") {
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    OutlinedTextField(
                                        value = pinNew,
                                        onValueChange = {
                                            pinNew = it.filter { ch -> ch.isDigit() }.take(4)
                                            pinError = null
                                        },
                                        label = { Text("Novo PIN") },
                                        placeholder = { Text("••••") },
                                        singleLine = true,
                                        visualTransformation = PasswordVisualTransformation(),
                                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                                        modifier = Modifier.weight(1f).testTag("student_settings_pin_new_input"),
                                        colors = darkFieldColors()
                                    )
                                    OutlinedTextField(
                                        value = pinConfirm,
                                        onValueChange = {
                                            pinConfirm = it.filter { ch -> ch.isDigit() }.take(4)
                                            pinError = null
                                        },
                                        label = { Text("Confirmar") },
                                        placeholder = { Text("••••") },
                                        singleLine = true,
                                        visualTransformation = PasswordVisualTransformation(),
                                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                                        modifier = Modifier.weight(1f).testTag("student_settings_pin_confirm_input"),
                                        colors = darkFieldColors()
                                    )
                                }
                            }
                            if (pinError != null) {
                                Text(pinError!!, color = DangerRed, style = MaterialTheme.typography.bodySmall)
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                                GoldPrimaryButton(
                                    text = when {
                                        pinSaving -> "A guardar..."
                                        pinMode == "remove" -> "Remover"
                                        else -> "Guardar PIN"
                                    },
                                    enabled = !pinSaving,
                                    onClick = {
                                        pinError = null
                                        if (pinMode == "change" || pinMode == "remove") {
                                            if (!StudentPinHasher.isValidFourDigitPin(pinCurrent)) {
                                                pinError = "Introduz o teu PIN atual de 4 dígitos."
                                                return@GoldPrimaryButton
                                            }
                                        }
                                        if (pinMode == "create" || pinMode == "change") {
                                            if (!StudentPinHasher.isValidFourDigitPin(pinNew)) {
                                                pinError = "O novo PIN tem de ter exatamente 4 dígitos."
                                                return@GoldPrimaryButton
                                            }
                                            if (pinNew != pinConfirm) {
                                                pinError = "Os dois PINs não coincidem."
                                                return@GoldPrimaryButton
                                            }
                                        }
                                        pinSaving = true
                                        val modeSnapshot = pinMode
                                        val curSnapshot = pinCurrent
                                        val newSnapshot = pinNew
                                        scope.launch {
                                            if (modeSnapshot == "change" || modeSnapshot == "remove") {
                                                val ok = withContext(Dispatchers.Default) {
                                                    StudentPinHasher.verifyPin(curSnapshot, student.loginPinHash)
                                                }
                                                if (!ok) {
                                                    pinSaving = false
                                                    pinError = "O PIN atual está incorreto."
                                                    return@launch
                                                }
                                            }
                                            val nextHash = if (modeSnapshot == "remove") {
                                                ""
                                            } else {
                                                withContext(Dispatchers.Default) {
                                                    StudentPinHasher.hashPin(newSnapshot)
                                                }
                                            }
                                            val msg = when (modeSnapshot) {
                                                "remove" -> "PIN removido da tua conta."
                                                "change" -> "PIN de 4 dígitos alterado com sucesso!"
                                                else -> "PIN de 4 dígitos ativado com sucesso!"
                                            }
                                            viewModel.updateClientPinHash(student.id, nextHash, msg) { ok ->
                                                pinSaving = false
                                                if (ok) {
                                                    pinMode = "idle"
                                                    pinCurrent = ""
                                                    pinNew = ""
                                                    pinConfirm = ""
                                                } else {
                                                    pinError = "Não foi possível atualizar o PIN."
                                                }
                                            }
                                        }
                                    },
                                    modifier = Modifier.weight(1f),
                                    testTag = "student_settings_pin_submit_btn"
                                )
                                DarkSecondaryButton(
                                    text = "Cancelar",
                                    onClick = {
                                        pinMode = "idle"
                                        pinError = null
                                    },
                                    modifier = Modifier.weight(1f).testTag("student_settings_pin_cancel_btn")
                                )
                            }
                        }
                    }
                }

                // Data de Nascimento
                val existingBirth = remember(student.birthDate) { parseBirthDate(student.birthDate) }
                var settingsBirthDay by remember(student.id, student.birthDate) {
                    mutableStateOf(existingBirth?.day?.toString()?.padStart(2, '0').orEmpty())
                }
                var settingsBirthMonth by remember(student.id, student.birthDate) {
                    mutableStateOf(existingBirth?.month?.toString()?.padStart(2, '0').orEmpty())
                }
                var settingsBirthYear by remember(student.id, student.birthDate) {
                    mutableStateOf(existingBirth?.year?.toString().orEmpty())
                }
                var settingsBirthError by remember { mutableStateOf<String?>(null) }

                Surface(
                    color = ElevatedCharcoal,
                    shape = RoundedCornerShape(12.dp),
                    border = BorderStroke(1.dp, HairlineBorder),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                "Data de Nascimento",
                                style = MaterialTheme.typography.labelLarge,
                                color = NewShapeGoldBright,
                                fontWeight = FontWeight.Bold
                            )
                            StatusPill(
                                text = if (existingBirth != null) "Preenchida ✓" else "Por preencher",
                                textColor = if (existingBirth != null) ConfirmedGreen else PendingAmber,
                                containerColor = if (existingBirth != null) ConfirmedGreenContainer else PendingAmberContainer
                            )
                        }
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            OutlinedTextField(
                                value = settingsBirthDay,
                                onValueChange = {
                                    settingsBirthDay = it.filter(Char::isDigit).take(2)
                                    settingsBirthError = null
                                },
                                label = { Text("Dia") },
                                placeholder = { Text("DD") },
                                singleLine = true,
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                modifier = Modifier.weight(1f).testTag("settings_birth_day_input")
                            )
                            OutlinedTextField(
                                value = settingsBirthMonth,
                                onValueChange = {
                                    settingsBirthMonth = it.filter(Char::isDigit).take(2)
                                    settingsBirthError = null
                                },
                                label = { Text("Mês") },
                                placeholder = { Text("MM") },
                                singleLine = true,
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                modifier = Modifier.weight(1f).testTag("settings_birth_month_input")
                            )
                            OutlinedTextField(
                                value = settingsBirthYear,
                                onValueChange = {
                                    settingsBirthYear = it.filter(Char::isDigit).take(4)
                                    settingsBirthError = null
                                },
                                label = { Text("Ano") },
                                placeholder = { Text("AAAA") },
                                singleLine = true,
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                modifier = Modifier.weight(1.3f).testTag("settings_birth_year_input")
                            )
                        }
                        if (settingsBirthError != null) {
                            Text(
                                text = settingsBirthError!!,
                                style = MaterialTheme.typography.labelSmall,
                                color = DangerRed
                            )
                        }
                        GoldPrimaryButton(
                            text = "Guardar data de nascimento",
                            onClick = {
                                val d = settingsBirthDay.toIntOrNull()
                                val m = settingsBirthMonth.toIntOrNull()
                                val y = settingsBirthYear.toIntOrNull()
                                val formatted = if (d != null && m != null && y != null) {
                                    String.format("%04d-%02d-%02d", y, m, d)
                                } else ""
                                if (parseBirthDate(formatted) == null) {
                                    settingsBirthError = "Insere uma data válida (DD / MM / AAAA)."
                                } else {
                                    viewModel.updateClientBirthDate(student.id, formatted)
                                }
                            },
                            modifier = Modifier.fillMaxWidth(),
                            testTag = "settings_save_birthdate_btn"
                        )
                    }
                }

                Surface(
                    color = ObsidianBg,
                    shape = RoundedCornerShape(12.dp),
                    border = BorderStroke(1.dp, HairlineBorder),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(
                            "A Tua Conta",
                            style = MaterialTheme.typography.labelLarge,
                            color = NewShapeGoldBright,
                            fontWeight = FontWeight.Bold
                        )
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("Nome", style = MaterialTheme.typography.bodySmall, color = TextSecondaryDark)
                            Text(student.name, style = MaterialTheme.typography.bodySmall, color = TextPrimaryDark, fontWeight = FontWeight.SemiBold)
                        }
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("Telemóvel", style = MaterialTheme.typography.bodySmall, color = TextSecondaryDark)
                            Text(
                                student.phone.ifBlank { "Não registado" },
                                style = MaterialTheme.typography.bodySmall,
                                color = TextPrimaryDark,
                                fontWeight = FontWeight.SemiBold
                            )
                        }
                        if (existingBirth != null) {
                            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                Text("Nascimento", style = MaterialTheme.typography.bodySmall, color = TextSecondaryDark)
                                Text(
                                    formatBirthDatePt(student.birthDate),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = TextPrimaryDark,
                                    fontWeight = FontWeight.SemiBold
                                )
                            }
                        }
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("Plano semanal", style = MaterialTheme.typography.bodySmall, color = TextSecondaryDark)
                            Text(
                                if (student.weeklySessionLimit > 0) "${student.weeklySessionLimit} treinos / semana" else "Sem limite semanal",
                                style = MaterialTheme.typography.bodySmall,
                                color = TextPrimaryDark,
                                fontWeight = FontWeight.SemiBold
                            )
                        }
                        if (student.fixedSlots.isNotEmpty()) {
                            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                Text("Dias fixos", style = MaterialTheme.typography.bodySmall, color = TextSecondaryDark)
                                Text(
                                    SeedCatalog.formatFixedSlotsSummary(student.fixedSlots),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = NewShapeGoldBright,
                                    fontWeight = FontWeight.SemiBold
                                )
                            }
                        }
                    }
                }
            }
        },
        confirmButton = {
            TextButton(onClick = onDismiss) {
                Text("Fechar", color = NewShapeGoldBright, fontWeight = FontWeight.Bold)
            }
        }
    )
}

@Composable
private fun StudentBookingScreen(
    student: ClientRecord,
    state: StudioUiState,
    viewModel: NewShapeViewModel,
    onOpenBilling: () -> Unit = {}
) {
    val context = LocalContext.current
    var homeSubTab by remember { mutableIntStateOf(0) } // 0 = Agenda, 1 = Conquistas

    Column(modifier = Modifier.fillMaxSize()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 6.dp)
                .clip(RoundedCornerShape(14.dp))
                .background(CharcoalSurface)
                .padding(4.dp),
            horizontalArrangement = Arrangement.spacedBy(4.dp)
        ) {
            listOf(
                Triple(0, "Agenda", Icons.Default.CalendarMonth),
                Triple(1, "Conquistas", Icons.Default.EmojiEvents)
            ).forEach { (idx, label, icon) ->
                val selected = homeSubTab == idx
                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = if (selected) NewShapeGold else Color.Transparent,
                    modifier = Modifier
                        .weight(1f)
                        .testTag(if (idx == 0) "student_home_subtab_agenda" else "student_home_subtab_conquistas")
                        .clickable { homeSubTab = idx }
                ) {
                    Row(
                        modifier = Modifier.padding(vertical = 8.dp, horizontal = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center
                    ) {
                        Icon(
                            imageVector = icon,
                            contentDescription = label,
                            tint = if (selected) TextOnGold else TextSecondaryDark,
                            modifier = Modifier.size(16.dp)
                        )
                        Spacer(Modifier.width(6.dp))
                        Text(
                            text = label,
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.Bold,
                            color = if (selected) TextOnGold else TextSecondaryDark
                        )
                    }
                }
            }
        }

        if (homeSubTab == 0) {
            Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                StudentAgendaSection(
                    student = student,
                    state = state,
                    viewModel = viewModel,
                    onOpenBilling = onOpenBilling
                )
            }
        } else {
            val visibleSessions = remember(state.sessions) {
                state.sessions.filter { !it.isPtOnlyPersonalSession() }
            }
            Column(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                StudentAchievementsCard(
                    client = student,
                    bookings = state.bookings,
                    sessions = visibleSessions,
                    workoutLoadLogs = state.workoutLoadLogs,
                    assessments = state.physicalAssessments,
                    feedbackItems = state.workoutFeedback
                )
                Text(
                    text = "As conquistas são calculadas apenas com treinos já realizados, sem leituras adicionais.",
                    style = MaterialTheme.typography.labelSmall,
                    color = TextSecondaryDark,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth().padding(bottom = 12.dp)
                )
            }
        }
    }

    // Mandatory WhatsApp Handoff Modal when Student Cancels or Modifies Schedule
    state.pendingWhatsAppPrompt?.let { prompt ->
        AlertDialog(
            onDismissRequest = { viewModel.dismissWhatsAppPrompt() },
            containerColor = CharcoalSurface,
            icon = {
                Icon(
                    Icons.Default.WarningAmber,
                    contentDescription = "Avisar o PT pelo WhatsApp",
                    tint = NewShapeGoldBright,
                    modifier = Modifier.size(32.dp)
                )
            },
            title = {
                Text(prompt.title, color = TextPrimaryDark, fontWeight = FontWeight.Bold)
            },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(prompt.detail, style = MaterialTheme.typography.bodySmall, color = TextSecondaryDark)
                    Surface(
                        color = ElevatedCharcoal,
                        shape = RoundedCornerShape(10.dp),
                        border = BorderStroke(1.dp, HairlineBorder),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text(
                            text = prompt.whatsappMessage,
                            style = MaterialTheme.typography.bodySmall,
                            color = TextPrimaryDark,
                            modifier = Modifier.padding(12.dp)
                        )
                    }
                    if (state.settings.ptWhatsappPhone.isBlank()) {
                        Text(
                            text = "Dica: ao abrir o WhatsApp, escolhe o contacto do teu PT na lista para enviar esta mensagem.",
                            style = MaterialTheme.typography.labelSmall,
                            color = NewShapeGold
                        )
                    }
                }
            },
            confirmButton = {
                GoldPrimaryButton(
                    text = "Enviar pelo WhatsApp",
                    icon = Icons.AutoMirrored.Filled.Chat,
                    onClick = {
                        openWhatsApp(
                            context = context,
                            phone9Digits = state.settings.ptWhatsappPhone.ifBlank { null },
                            message = prompt.whatsappMessage,
                            useWeb = state.settings.whatsappWebMode
                        )
                        viewModel.dismissWhatsAppPrompt()
                    },
                    testTag = "student_whatsapp_notify_pt_btn"
                )
            },
            dismissButton = {
                TextButton(onClick = { viewModel.dismissWhatsAppPrompt() }) {
                    Text("Fechar", color = TextSecondaryDark)
                }
            }
        )
    }
}

@Composable
private fun StudentWorkoutScreen(
    student: ClientRecord,
    state: StudioUiState,
    viewModel: NewShapeViewModel
) {
    val context = LocalContext.current
    val todayIso = currentLocalIsoDate()
    val plans = remember(state.workoutPlans, student.id, todayIso) {
        state.workoutPlans.filter { it.clientId == student.id && it.isAvailableToStudent(todayIso) }
    }
    var executingPlanId by remember { mutableStateOf<String?>(null) }
    var workoutStartedAtMillis by remember { mutableLongStateOf(0L) }
    var elapsedSeconds by remember { mutableIntStateOf(0) }
    var completedExerciseIds by remember(executingPlanId) { mutableStateOf<Set<String>>(emptySet()) }
    var completedSetKeys by remember(executingPlanId) { mutableStateOf<Set<String>>(emptySet()) }
    var sessionBrokenPrs by remember(executingPlanId) { mutableStateOf<List<BrokenPrRecord>>(emptyList()) }
    var workoutSummaryData by remember { mutableStateOf<ActiveWorkoutSummaryData?>(null) }
    var restSecondsLeft by remember { mutableIntStateOf(0) }
    var restExerciseName by remember { mutableStateOf("") }
    var historyTargetItem by remember { mutableStateOf<WorkoutPlanItemRecord?>(null) }
    var feedbackTargetPlan by remember { mutableStateOf<WorkoutPlanRecord?>(null) }
    var collapsedPlanIds by remember { mutableStateOf<Set<String>>(emptySet()) }

    val previousPrByExercise = remember(state.workoutLoadLogs, state.workoutPlans, state.workoutPlanItems, student.id) {
        val map = mutableMapOf<String, Double>()
        state.workoutLoadLogs
            .filter { it.clientId == student.id && it.numericKg > 0.0 }
            .forEach { log ->
                val key = log.exerciseName.trim().lowercase()
                if (key.isNotEmpty()) {
                    val cur = map[key]
                    if (cur == null || log.numericKg > cur) map[key] = log.numericKg
                }
            }
        val clientPlanIds = state.workoutPlans.filter { it.clientId == student.id }.map { it.id }.toSet()
        state.workoutPlanItems
            .filter { it.planId in clientPlanIds }
            .forEach { item ->
                val key = item.exerciseName.trim().lowercase()
                if (key.isNotEmpty()) {
                    listOfNotNull(parseNumericLoadKg(item.loadKg), parseNumericLoadKg(item.lastLoadKg)).forEach { v ->
                        val cur = map[key]
                        if (cur == null || v > cur) map[key] = v
                    }
                }
            }
        map.toMap()
    }

    LaunchedEffect(executingPlanId, workoutStartedAtMillis) {
        if (executingPlanId != null && workoutStartedAtMillis > 0L) {
            while (true) {
                elapsedSeconds = ((System.currentTimeMillis() - workoutStartedAtMillis) / 1000L).toInt().coerceAtLeast(0)
                delay(1000L)
            }
        } else {
            elapsedSeconds = 0
        }
    }

    LaunchedEffect(restSecondsLeft) {
        if (restSecondsLeft > 0) {
            delay(1000L)
            restSecondsLeft -= 1
        }
    }

    val activePlan = remember(plans, executingPlanId) {
        plans.firstOrNull { it.id == executingPlanId }
    }
    val activePlanItems = remember(state.workoutPlanItems, activePlan) {
        if (activePlan == null) emptyList()
        else state.workoutPlanItems.filter { it.planId == activePlan.id }.sortedBy { it.orderIndex }
    }

    val activeTotalSets = remember(activePlanItems) {
        activePlanItems.sumOf { it.sets.coerceIn(1, 12) }
    }
    val activeCompletedSets = remember(activePlanItems, completedSetKeys, completedExerciseIds) {
        activePlanItems.sumOf { item ->
            val count = item.sets.coerceIn(1, 12)
            if (item.id in completedExerciseIds) count
            else (1..count).count { s -> "${item.id}:$s" in completedSetKeys }
        }
    }
    val activeCompletedExercises = remember(activePlanItems, completedExerciseIds) {
        activePlanItems.count { it.id in completedExerciseIds }
    }
    val activeTotalVolumeKg = remember(activePlanItems, completedSetKeys, completedExerciseIds) {
        activePlanItems.sumOf { item ->
            val setCount = item.sets.coerceIn(1, 12)
            val doneSets = if (item.id in completedExerciseIds) setCount
            else (1..setCount).count { s -> "${item.id}:$s" in completedSetKeys }
            if (doneSets <= 0) 0.0
            else {
                val kg = parseNumericLoadKg(item.loadKg) ?: parseNumericLoadKg(item.lastLoadKg) ?: 0.0
                val repsUsed = parseRepAverage(item.lastRepsDone.trim().ifBlank { item.reps })
                kg * doneSets * repsUsed
            }
        }
    }

    fun finishActiveWorkout(plan: WorkoutPlanRecord) {
        val planItems = state.workoutPlanItems.filter { it.planId == plan.id }.sortedBy { it.orderIndex }
        val totalSets = planItems.sumOf { it.sets.coerceIn(1, 12) }
        val doneSets = planItems.sumOf { item ->
            val count = item.sets.coerceIn(1, 12)
            if (item.id in completedExerciseIds) count
            else (1..count).count { s -> "${item.id}:$s" in completedSetKeys }
        }
        val doneExercises = planItems.count { it.id in completedExerciseIds }
        val totalVol = planItems.sumOf { item ->
            val count = item.sets.coerceIn(1, 12)
            val setsDone = if (item.id in completedExerciseIds) count
            else (1..count).count { s -> "${item.id}:$s" in completedSetKeys }
            if (setsDone <= 0) 0.0
            else {
                val kg = parseNumericLoadKg(item.loadKg) ?: parseNumericLoadKg(item.lastLoadKg) ?: 0.0
                val repsUsed = parseRepAverage(item.lastRepsDone.trim().ifBlank { item.reps })
                kg * setsDone * repsUsed
            }
        }
        workoutSummaryData = ActiveWorkoutSummaryData(
            planId = plan.id,
            planTitle = plan.title,
            durationSeconds = elapsedSeconds,
            completedSets = doneSets,
            totalSets = totalSets,
            completedExercises = doneExercises,
            totalExercises = planItems.size,
            totalVolumeKg = totalVol,
            brokenPrs = sessionBrokenPrs
        )
        executingPlanId = null
        workoutStartedAtMillis = 0L
        restSecondsLeft = 0
    }

    fun handleSaveExerciseLoad(
        exItem: WorkoutPlanItemRecord,
        newLoad: String,
        newRepsDone: String,
        isExecuting: Boolean
    ) {
        if (isExecuting) {
            val newKg = parseNumericLoadKg(newLoad)
            if (newKg != null && newKg > 0.0) {
                val key = exItem.exerciseName.trim().lowercase()
                val prevPr = previousPrByExercise[key]
                if (prevPr == null || newKg > prevPr + 0.05) {
                    val already = sessionBrokenPrs.firstOrNull { it.exerciseName.equals(exItem.exerciseName, ignoreCase = true) }
                    val updated = BrokenPrRecord(
                        exerciseName = exItem.exerciseName,
                        previousKg = already?.previousKg ?: prevPr,
                        newKg = maxOf(already?.newKg ?: 0.0, newKg)
                    )
                    sessionBrokenPrs = sessionBrokenPrs.filterNot {
                        it.exerciseName.equals(exItem.exerciseName, ignoreCase = true)
                    } + updated
                }
            }
        }
        val prevLoad = if (newLoad.trim() != exItem.loadKg.trim()) {
            exItem.loadKg
        } else {
            exItem.lastLoadKg.ifBlank { exItem.loadKg }
        }
        viewModel.updateWorkoutPlanItemLoad(
            itemId = exItem.id,
            loadKg = newLoad,
            previousLoadKg = prevLoad,
            repsDone = newRepsDone
        )
    }

    fun toggleSingleSet(
        exItem: WorkoutPlanItemRecord,
        setNum: Int,
        isSupersetNonLast: Boolean,
        restLabel: String
    ) {
        val totalSets = exItem.sets.coerceIn(1, 12)
        val key = "${exItem.id}:$setNum"
        val wasDone = key in completedSetKeys
        val nextKeys = if (wasDone) completedSetKeys - key else completedSetKeys + key
        completedSetKeys = nextKeys
        val allSetsDone = (1..totalSets).all { s -> "${exItem.id}:$s" in nextKeys }
        completedExerciseIds = if (allSetsDone) {
            completedExerciseIds + exItem.id
        } else {
            completedExerciseIds - exItem.id
        }
        if (!wasDone && !isSupersetNonLast && exItem.restSeconds > 0) {
            restSecondsLeft = exItem.restSeconds.coerceAtLeast(15)
            restExerciseName = restLabel
        }
    }

    fun toggleWholeExercise(exItem: WorkoutPlanItemRecord) {
        val totalSets = exItem.sets.coerceIn(1, 12)
        val keysForItem = (1..totalSets).map { "${exItem.id}:$it" }.toSet()
        if (exItem.id in completedExerciseIds) {
            completedExerciseIds = completedExerciseIds - exItem.id
            completedSetKeys = completedSetKeys - keysForItem
        } else {
            completedExerciseIds = completedExerciseIds + exItem.id
            completedSetKeys = completedSetKeys + keysForItem
        }
    }

    ScrollToTopLazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            Text("Os Meus Planos de Treino", style = MaterialTheme.typography.headlineMedium, color = TextPrimaryDark)
            Text(
                "Inicia o treino para ver a carga do último treino, cronómetro de descanso e registar novas cargas (kg)",
                style = MaterialTheme.typography.bodySmall,
                color = TextSecondaryDark
            )
        }

        item(key = "workout_announcements_banner") {
            StudioAnnouncementsBanner(
                announcements = state.studioAnnouncements,
                reads = state.announcementReads,
                client = student,
                onMarkRead = { annId -> viewModel.markAnnouncementRead(annId, student) }
            )
        }

        if (restSecondsLeft > 0) {
            item {
                Surface(
                    color = NewShapeGoldMuted,
                    shape = MaterialTheme.shapes.medium,
                    border = BorderStroke(1.5.dp, NewShapeGold),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier.padding(14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text("Descanso em curso", style = MaterialTheme.typography.labelMedium, color = NewShapeGoldBright)
                            Text(
                                text = "${restSecondsLeft}s · $restExerciseName",
                                style = MaterialTheme.typography.titleLarge,
                                fontWeight = FontWeight.Bold,
                                color = TextPrimaryDark
                            )
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                            TextButton(onClick = { restSecondsLeft += 15 }) {
                                Text("+15s", color = NewShapeGoldBright, fontWeight = FontWeight.Bold)
                            }
                            TextButton(onClick = { restSecondsLeft = 0 }) {
                                Text("Parar", color = DangerRed)
                            }
                        }
                    }
                }
            }
        }

        if (activePlan != null) {
            item(key = "active_workout_hud_${activePlan.id}") {
                ActiveWorkoutHudCard(
                    planTitle = activePlan.title,
                    elapsedSeconds = elapsedSeconds,
                    completedSets = activeCompletedSets,
                    totalSets = activeTotalSets,
                    completedExercises = activeCompletedExercises,
                    totalExercises = activePlanItems.size,
                    totalVolumeKg = activeTotalVolumeKg,
                    brokenPrCount = sessionBrokenPrs.size,
                    onFinish = { finishActiveWorkout(activePlan) }
                )
            }
        }

        if (plans.isEmpty()) {
            item {
                EmptyStateBox(
                    icon = Icons.Default.FitnessCenter,
                    title = "Sem plano de treino ainda",
                    subtitle = "Assim que o teu PT adicionar um plano, vai aparecer aqui."
                )
            }
        } else {
            if (plans.size > 1) {
                item(key = "student_plans_collapse_controls") {
                    val allCollapsed = plans.all { it.id in collapsedPlanIds }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "${plans.size} planos de treino",
                            style = MaterialTheme.typography.labelMedium,
                            color = TextSecondaryDark
                        )
                        TextButton(
                            onClick = {
                                collapsedPlanIds = if (allCollapsed) {
                                    emptySet()
                                } else {
                                    plans.map { it.id }.toSet()
                                }
                            },
                            modifier = Modifier.testTag("student_toggle_all_plans_collapse")
                        ) {
                            Icon(
                                imageVector = if (allCollapsed) Icons.Default.UnfoldMore else Icons.Default.UnfoldLess,
                                contentDescription = if (allCollapsed) "Maximizar todos os planos" else "Minimizar todos os planos",
                                tint = NewShapeGoldBright,
                                modifier = Modifier.size(18.dp)
                            )
                            Spacer(Modifier.width(4.dp))
                            Text(
                                text = if (allCollapsed) "Maximizar todos" else "Minimizar todos",
                                style = MaterialTheme.typography.labelMedium,
                                fontWeight = FontWeight.SemiBold,
                                color = NewShapeGoldBright
                            )
                        }
                    }
                }
            }

            items(plans, key = { it.id }) { plan ->
                val items = state.workoutPlanItems.filter { it.planId == plan.id }.sortedBy { it.orderIndex }
                val isExecuting = executingPlanId == plan.id
                val doneCount = items.count { it.id in completedExerciseIds }
                val isExpanded = plan.id !in collapsedPlanIds
                val togglePlanExpanded = {
                    collapsedPlanIds = if (isExpanded) collapsedPlanIds + plan.id else collapsedPlanIds - plan.id
                }

                BrandCard(highlightBorder = true) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(8.dp))
                            .clickable(onClick = togglePlanExpanded),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(plan.title, style = MaterialTheme.typography.titleLarge, color = TextPrimaryDark)
                            val subtitleParts = buildList {
                                if (plan.splitLabel.isNotBlank()) add(plan.splitLabel)
                                if (!isExpanded) add("${items.size} exercício(s)")
                            }
                            if (subtitleParts.isNotEmpty()) {
                                Text(
                                    subtitleParts.joinToString(" · "),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = NewShapeGoldBright
                                )
                            }
                            if (plan.activeUntilDate.matches(Regex("^\\d{4}-\\d{2}-\\d{2}$"))) {
                                Text(
                                    "Ativo até ${formatIsoDatePt(plan.activeUntilDate)}",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = TextSecondaryDark
                                )
                            }
                        }
                        IconButton(
                            onClick = togglePlanExpanded,
                            modifier = Modifier.testTag("student_toggle_plan_${plan.id}")
                        ) {
                            Icon(
                                imageVector = if (isExpanded) Icons.Default.KeyboardArrowUp else Icons.Default.KeyboardArrowDown,
                                contentDescription = if (isExpanded) "Minimizar plano" else "Maximizar plano",
                                tint = NewShapeGoldBright
                            )
                        }
                    }

                    if (items.isNotEmpty()) {
                        Spacer(Modifier.height(8.dp))
                        if (isExecuting) {
                            StatusPill(
                                text = "$doneCount/${items.size} feitos",
                                textColor = ConfirmedGreen,
                                containerColor = ConfirmedGreenContainer
                            )
                        } else {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.End,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                TextButton(
                                    onClick = { feedbackTargetPlan = plan },
                                    modifier = Modifier.testTag("student_feedback_btn_${plan.id}")
                                ) {
                                    Text("Feedback", color = NewShapeGoldBright, fontWeight = FontWeight.Bold)
                                }
                                Spacer(Modifier.width(6.dp))
                                GoldPrimaryButton(
                                    text = "Executar",
                                    icon = Icons.Default.PlayArrow,
                                    onClick = {
                                        collapsedPlanIds = collapsedPlanIds - plan.id
                                        executingPlanId = plan.id
                                        workoutStartedAtMillis = System.currentTimeMillis()
                                        elapsedSeconds = 0
                                        completedExerciseIds = emptySet()
                                        completedSetKeys = emptySet()
                                        sessionBrokenPrs = emptyList()
                                    },
                                    testTag = "student_start_workout_${plan.id}"
                                )
                            }
                        }
                    }

                    AnimatedVisibility(visible = isExpanded) {
                        Column(modifier = Modifier.fillMaxWidth()) {
                    if (isExecuting) {
                        Spacer(Modifier.height(10.dp))
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                text = "Modo Treino Ativo · Marca cada série (S1, S2...) para disparar o descanso automático",
                                style = MaterialTheme.typography.labelSmall,
                                color = ConfirmedGreen,
                                modifier = Modifier.weight(1f)
                            )
                            TextButton(
                                onClick = { finishActiveWorkout(plan) },
                                modifier = Modifier.testTag("student_finish_workout_${plan.id}")
                            ) {
                                Text("Terminar", color = NewShapeGoldBright, fontWeight = FontWeight.Bold)
                            }
                        }
                    }

                    Spacer(Modifier.height(8.dp))
                    HorizontalDivider(color = HairlineBorder)
                    if (items.isEmpty()) {
                        Spacer(Modifier.height(8.dp))
                        Text("Plano sem exercícios ainda.", style = MaterialTheme.typography.bodySmall, color = TextSecondaryDark)
                    } else {
                        val blocks = groupWorkoutPlanItems(items)
                        var flatIdx = 0
                        blocks.forEachIndexed { blockIdx, block ->
                            if (block.isGrouped) {
                                Surface(
                                    color = ElevatedCharcoal,
                                    shape = RoundedCornerShape(12.dp),
                                    border = BorderStroke(1.dp, NewShapeGold.copy(alpha = 0.65f)),
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(vertical = 8.dp)
                                ) {
                                    Column(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(10.dp),
                                        verticalArrangement = Arrangement.spacedBy(4.dp)
                                    ) {
                                        StatusPill(
                                            text = block.groupLabel,
                                            textColor = NewShapeGoldBright,
                                            containerColor = NewShapeGoldMuted
                                        )
                                        block.items.forEachIndexed { inIdx, exItem ->
                                            val isNonLast = inIdx < block.items.lastIndex
                                            val isLast = inIdx == block.items.lastIndex
                                            StudentExerciseLoadRow(
                                                index = flatIdx + inIdx + 1,
                                                item = exItem,
                                                clientId = student.id,
                                                workoutPlans = state.workoutPlans,
                                                workoutPlanItems = state.workoutPlanItems,
                                                workoutLoadLogs = state.workoutLoadLogs,
                                                isExecuting = isExecuting,
                                                isCompleted = exItem.id in completedExerciseIds,
                                                completedSetKeys = completedSetKeys,
                                                labelPrefix = block.itemLabel(inIdx),
                                                isSupersetNonLast = isNonLast,
                                                isSupersetLast = isLast,
                                                onToggleSet = { setNum ->
                                                    toggleSingleSet(
                                                        exItem = exItem,
                                                        setNum = setNum,
                                                        isSupersetNonLast = isNonLast,
                                                        restLabel = "Bloco ${block.blockNumber} (${exItem.exerciseName})"
                                                    )
                                                },
                                                onToggleComplete = { toggleWholeExercise(exItem) },
                                                onStartRest = {
                                                    restSecondsLeft = exItem.restSeconds.coerceAtLeast(15)
                                                    restExerciseName = "Bloco ${block.blockNumber} (${exItem.exerciseName})"
                                                },
                                                onOpenHistory = { historyTargetItem = exItem },
                                                onSaveLoad = { newLoad, newReps ->
                                                    handleSaveExerciseLoad(exItem, newLoad, newReps, isExecuting)
                                                }
                                            )
                                            if (isNonLast) {
                                                Surface(
                                                    color = NewShapeGoldMuted.copy(alpha = 0.75f),
                                                    shape = RoundedCornerShape(6.dp),
                                                    modifier = Modifier.padding(vertical = 2.dp)
                                                ) {
                                                    Row(
                                                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                                                        verticalAlignment = Alignment.CenterVertically,
                                                        horizontalArrangement = Arrangement.spacedBy(4.dp)
                                                    ) {
                                                        Icon(
                                                            Icons.Default.Bolt,
                                                            contentDescription = null,
                                                            tint = NewShapeGoldBright,
                                                            modifier = Modifier.size(14.dp)
                                                        )
                                                        Text(
                                                            "Sem descanso · passa logo ao seguinte",
                                                            style = MaterialTheme.typography.labelSmall,
                                                            fontWeight = FontWeight.SemiBold,
                                                            color = NewShapeGoldBright
                                                        )
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                                flatIdx += block.items.size
                            } else {
                                val exItem = block.items.first()
                                StudentExerciseLoadRow(
                                    index = flatIdx + 1,
                                    item = exItem,
                                    clientId = student.id,
                                    workoutPlans = state.workoutPlans,
                                    workoutPlanItems = state.workoutPlanItems,
                                    workoutLoadLogs = state.workoutLoadLogs,
                                    isExecuting = isExecuting,
                                    isCompleted = exItem.id in completedExerciseIds,
                                    completedSetKeys = completedSetKeys,
                                    labelPrefix = block.itemLabel(0),
                                    onToggleSet = { setNum ->
                                        toggleSingleSet(
                                            exItem = exItem,
                                            setNum = setNum,
                                            isSupersetNonLast = false,
                                            restLabel = exItem.exerciseName
                                        )
                                    },
                                    onToggleComplete = { toggleWholeExercise(exItem) },
                                    onStartRest = {
                                        restSecondsLeft = exItem.restSeconds.coerceAtLeast(15)
                                        restExerciseName = exItem.exerciseName
                                    },
                                    onOpenHistory = { historyTargetItem = exItem },
                                    onSaveLoad = { newLoad, newReps ->
                                        handleSaveExerciseLoad(exItem, newLoad, newReps, isExecuting)
                                    }
                                )
                                flatIdx += 1
                            }
                            if (blockIdx < blocks.lastIndex) {
                                HorizontalDivider(color = HairlineBorder.copy(alpha = 0.5f))
                            }
                        }
                    }
                        }
                    }
                }
            }
        }
    }

    historyTargetItem?.let { exItem ->
        ExerciseProgressDialog(
            clientId = student.id,
            clientName = student.name,
            exerciseId = exItem.exerciseId,
            exerciseName = exItem.exerciseName,
            workoutLoadLogs = state.workoutLoadLogs,
            currentLoadKg = exItem.loadKg,
            onDismiss = { historyTargetItem = null }
        )
    }

    workoutSummaryData?.let { summary ->
        ActiveWorkoutSummaryDialog(
            summary = summary,
            onShare = {
                sharePlainText(
                    context = context,
                    subject = "New Shape · Resumo do Treino",
                    text = buildWorkoutSummaryShareText(student.name, summary)
                )
            },
            onSendFeedback = {
                val targetPlan = plans.firstOrNull { it.id == summary.planId }
                    ?: WorkoutPlanRecord(id = summary.planId, title = summary.planTitle)
                workoutSummaryData = null
                feedbackTargetPlan = targetPlan
            },
            onDismiss = { workoutSummaryData = null }
        )
    }

    feedbackTargetPlan?.let { plan ->
        PostWorkoutFeedbackDialog(
            planTitle = plan.title,
            onDismiss = { feedbackTargetPlan = null },
            onSubmit = { rpe, feeling, note ->
                viewModel.submitWorkoutFeedback(
                    client = student,
                    planId = plan.id,
                    planTitle = plan.title,
                    rpe = rpe,
                    feeling = feeling,
                    note = note
                )
                feedbackTargetPlan = null
            }
        )
    }
}

@Composable
private fun StudentExerciseLoadRow(
    index: Int,
    item: WorkoutPlanItemRecord,
    clientId: String,
    workoutPlans: List<WorkoutPlanRecord>,
    workoutPlanItems: List<WorkoutPlanItemRecord>,
    workoutLoadLogs: List<WorkoutLoadLogRecord>,
    isExecuting: Boolean,
    isCompleted: Boolean,
    completedSetKeys: Set<String> = emptySet(),
    labelPrefix: String? = null,
    isSupersetNonLast: Boolean = false,
    isSupersetLast: Boolean = false,
    onToggleSet: (Int) -> Unit = {},
    onToggleComplete: () -> Unit,
    onStartRest: () -> Unit,
    onOpenHistory: () -> Unit,
    onSaveLoad: (String, String) -> Unit
) {
    var loadInput by remember(item.id, item.loadKg) { mutableStateOf(item.loadKg) }
    var repsInput by remember(item.id, item.lastRepsDone) { mutableStateOf(item.lastRepsDone) }
    val normalizedTrim = loadInput.trim()
    val formattedLoad = if (normalizedTrim.matches(Regex("^\\d+([.,]\\d+)?$"))) {
        "${normalizedTrim.replace(',', '.')} kg"
    } else {
        normalizedTrim
    }
    val normalizedReps = repsInput.trim().take(40)
    val hasChanges = formattedLoad != item.loadKg.trim() || normalizedReps != item.lastRepsDone.trim()
    val hasAnyValue = formattedLoad.isNotEmpty() || normalizedReps.isNotEmpty()

    val resolvedHistory = remember(item, clientId, workoutPlans, workoutPlanItems) {
        resolveLastExerciseLoad(
            item = item,
            clientId = clientId,
            workoutPlans = workoutPlans,
            workoutPlanItems = workoutPlanItems
        )
    }
    val lastWorkoutLoad = resolvedHistory.load

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 10.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = "${labelPrefix ?: index.toString()}. ${item.exerciseName}",
                    style = MaterialTheme.typography.titleSmall,
                    color = if (isCompleted) ConfirmedGreen else TextPrimaryDark
                )
                val restSummary = when {
                    isSupersetNonLast -> "Sem descanso → próximo exercício"
                    isSupersetLast -> "Descanso após bloco: ${item.restSeconds}s"
                    else -> "Descanso ${item.restSeconds}s"
                }
                val repsDoneSummary = if (item.lastRepsDone.isNotBlank()) " · Feitas: ${item.lastRepsDone} reps" else ""
                Text(
                    text = "${item.sets} séries × ${item.reps}$repsDoneSummary · $restSummary",
                    style = MaterialTheme.typography.bodySmall,
                    color = NewShapeGold
                )
            }
            if (isExecuting) {
                IconButton(
                    onClick = onToggleComplete,
                    modifier = Modifier.testTag("student_done_ex_${item.id}")
                ) {
                    Icon(
                        imageVector = if (isCompleted) Icons.Default.CheckCircle else Icons.Default.RadioButtonUnchecked,
                        contentDescription = if (isCompleted) "Exercício concluído" else "Marcar exercício concluído",
                        tint = if (isCompleted) ConfirmedGreen else TextSecondaryDark
                    )
                }
            }
        }

        // Interactive Last-Workout Historical Load Badge & Expandable Tooltip + PR
        ExerciseLastLoadBadge(
            item = item,
            clientId = clientId,
            workoutPlans = workoutPlans,
            workoutPlanItems = workoutPlanItems,
            workoutLoadLogs = workoutLoadLogs,
            emphasize = isExecuting,
            onOpenHistory = onOpenHistory,
            modifier = Modifier.fillMaxWidth()
        )

        if (isExecuting) {
            val totalSetsCount = item.sets.coerceIn(1, 12)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = "Séries:",
                    style = MaterialTheme.typography.labelSmall,
                    color = TextSecondaryDark,
                    fontWeight = FontWeight.SemiBold
                )
                for (setNum in 1..totalSetsCount) {
                    val setDone = "${item.id}:$setNum" in completedSetKeys
                    Surface(
                        color = if (setDone) ConfirmedGreenContainer else ElevatedCharcoal,
                        shape = RoundedCornerShape(10.dp),
                        border = BorderStroke(
                            1.dp,
                            if (setDone) ConfirmedGreen else HairlineBorder
                        ),
                        modifier = Modifier
                            .heightIn(min = 40.dp)
                            .clip(RoundedCornerShape(10.dp))
                            .clickable { onToggleSet(setNum) }
                            .testTag("student_set_${item.id}_$setNum")
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp)
                        ) {
                            if (setDone) {
                                Icon(
                                    Icons.Default.Check,
                                    contentDescription = "Série $setNum feita",
                                    tint = ConfirmedGreen,
                                    modifier = Modifier.size(14.dp)
                                )
                            }
                            Text(
                                text = "S$setNum",
                                style = MaterialTheme.typography.labelMedium,
                                fontWeight = FontWeight.Bold,
                                color = if (setDone) ConfirmedGreen else TextPrimaryDark
                            )
                        }
                    }
                }
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Surface(
                    color = NewShapeGoldMuted,
                    shape = RoundedCornerShape(8.dp),
                    border = BorderStroke(1.dp, NewShapeGold.copy(alpha = 0.6f)),
                    modifier = Modifier
                        .clip(RoundedCornerShape(8.dp))
                        .clickable {
                            val numeric = parseNumericLoadKg(loadInput.ifBlank { lastWorkoutLoad })
                            if (numeric != null) {
                                val next = numeric + 2.5
                                loadInput = if (next % 1.0 == 0.0) "${next.toInt()} kg" else "${String.format("%.1f", next)} kg"
                            } else {
                                loadInput = "2.5 kg"
                            }
                        }
                        .testTag("student_inc_load_${item.id}")
                ) {
                    Text(
                        text = "+2.5 kg",
                        color = NewShapeGoldBright,
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp)
                    )
                }
                if (!isSupersetNonLast && item.restSeconds > 0) {
                    Surface(
                        color = InfoBlueContainer,
                        shape = RoundedCornerShape(8.dp),
                        border = BorderStroke(1.dp, InfoBlue.copy(alpha = 0.6f)),
                        modifier = Modifier
                            .clip(RoundedCornerShape(8.dp))
                            .clickable(onClick = onStartRest)
                            .testTag("student_rest_timer_${item.id}")
                    ) {
                        Text(
                            text = if (isSupersetLast) "⏱ Descanso bloco ${item.restSeconds}s" else "⏱ Descanso ${item.restSeconds}s",
                            color = InfoBlue,
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp)
                        )
                    }
                }
            }
        }

        if (item.notes.isNotBlank()) {
            Text(item.notes, style = MaterialTheme.typography.labelSmall, color = TextSecondaryDark)
        }
        Column(
            modifier = Modifier.fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                OutlinedTextField(
                    value = loadInput,
                    onValueChange = { loadInput = it.take(40) },
                    label = { Text("Peso (kg)") },
                    placeholder = { Text("ex: 50 kg") },
                    singleLine = true,
                    modifier = Modifier
                        .weight(1f)
                        .testTag("student_load_input_${item.id}"),
                    colors = darkFieldColors()
                )
                OutlinedTextField(
                    value = repsInput,
                    onValueChange = { repsInput = it.take(40) },
                    label = { Text("Repetições") },
                    placeholder = { Text(if (item.reps.isNotBlank()) "ex: ${item.reps}" else "ex: 12") },
                    singleLine = true,
                    modifier = Modifier
                        .weight(1f)
                        .testTag("student_reps_input_${item.id}"),
                    colors = darkFieldColors()
                )
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.End
            ) {
                GoldPrimaryButton(
                    text = "Guardar",
                    enabled = hasChanges && hasAnyValue,
                    onClick = { onSaveLoad(formattedLoad, normalizedReps) },
                    testTag = "student_save_load_${item.id}"
                )
            }
        }
    }
}

@Composable
private fun StudentAssessmentScreen(
    student: ClientRecord,
    state: StudioUiState,
    viewModel: NewShapeViewModel
) {
    val context = LocalContext.current
    val assessments = remember(state.physicalAssessments, student.id) {
        state.physicalAssessments
            .filter { it.clientId == student.id }
            .sortedBy { it.dateMillis }
    }
    var showNewDialog by remember { mutableStateOf(false) }

    ScrollToTopLazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text("A Minha Avaliação Física", style = MaterialTheme.typography.headlineMedium, color = TextPrimaryDark)
                        Text("Regista peso, IMC, TMB e evolução", style = MaterialTheme.typography.bodySmall, color = TextSecondaryDark)
                    }
                    GoldPrimaryButton(
                        text = "+ Nova",
                        icon = Icons.Default.Add,
                        onClick = { showNewDialog = true },
                        testTag = "student_add_assessment_button"
                    )
                }
                DarkSecondaryButton(
                    text = "Exportar Relatório PDF de Evolução",
                    icon = Icons.Default.PictureAsPdf,
                    onClick = {
                        val visibleSessionIds = state.sessions
                            .asSequence()
                            .filter { !it.isPtOnlyPersonalSession() }
                            .map { it.id }
                            .toSet()
                        val ok = ReportExporter.shareStudentEvolutionPdf(
                            context = context,
                            client = student,
                            assessments = state.physicalAssessments,
                            bookings = state.bookings.filter { it.sessionId in visibleSessionIds },
                            workoutPlans = state.workoutPlans,
                            workoutPlanItems = state.workoutPlanItems,
                            workoutLoadLogs = state.workoutLoadLogs
                        )
                        if (!ok) {
                            Toast.makeText(context, "Erro ao gerar relatório PDF.", Toast.LENGTH_SHORT).show()
                        }
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("student_export_pdf_btn")
                )
            }
        }
        item {
            val visibleSessions = remember(state.sessions) {
                state.sessions.filter { !it.isPtOnlyPersonalSession() }
            }
            StudentConsistencyCard(
                clientId = student.id,
                bookings = state.bookings,
                sessions = visibleSessions
            )
        }
        item {
            val visibleSessions = remember(state.sessions) {
                state.sessions.filter { !it.isPtOnlyPersonalSession() }
            }
            StudentAchievementsCard(
                client = student,
                bookings = state.bookings,
                sessions = visibleSessions,
                workoutLoadLogs = state.workoutLoadLogs,
                assessments = state.physicalAssessments,
                feedbackItems = state.workoutFeedback
            )
        }
        assessmentDashboardItems(
            assessments = assessments,
            onDelete = { id -> viewModel.deletePhysicalAssessment(id) }
        )
        item {
            StrengthEvolutionChartCard(
                clientId = student.id,
                workoutLoadLogs = state.workoutLoadLogs,
                workoutPlans = state.workoutPlans,
                workoutPlanItems = state.workoutPlanItems
            )
        }
    }

    if (showNewDialog) {
        NewAssessmentDialog(
            clientName = student.name,
            latest = assessments.lastOrNull(),
            onDismiss = { showNewDialog = false },
            onSave = { weight, age, height, sex, fat, muscle, visceral, notes ->
                viewModel.addPhysicalAssessment(
                    clientId = student.id,
                    dateMillis = System.currentTimeMillis(),
                    weightKg = weight,
                    ageYears = age,
                    heightCm = height,
                    sex = sex,
                    bodyFatPct = fat,
                    muscleMassKg = muscle,
                    visceralFat = visceral,
                    notes = notes,
                    notifyPt = true
                )
                showNewDialog = false
            }
        )
    }
}

@Composable
private fun StudentBillingDialog(
    student: ClientRecord,
    state: StudioUiState,
    onRefresh: () -> Unit,
    onDismiss: () -> Unit
) {
    val payments = remember(state.payments, student.id) {
        state.payments.filter { it.clientId == student.id }
    }
    val fids = remember(state.fidelizacoes, student.id) {
        state.fidelizacoes.filter { it.clientId == student.id }
    }
    val fidStatus = remember(student, fids) {
        SeedCatalog.getClientFidelizacaoStatus(student, fids)
    }
    val currentPayment = remember(student, payments, fids, state.currentMonthYear) {
        SeedCatalog.findActiveCurrentMonthPayment(
            client = student,
            payments = payments,
            fidelizacoes = fids,
            monthYear = state.currentMonthYear
        )
    }

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = CharcoalSurface,
        title = {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    "Mensalidade & Fidelização",
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.ExtraBold,
                    color = NewShapeGoldBright,
                    modifier = Modifier.weight(1f)
                )
                IconButton(
                    onClick = onRefresh,
                    modifier = Modifier.testTag("student_billing_dialog_refresh_btn")
                ) {
                    Icon(
                        Icons.Default.Refresh,
                        contentDescription = "Atualizar mensalidade",
                        tint = TextSecondaryDark
                    )
                }
            }
        },
        text = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                if (student.monthlyFeeEur > 0.0 || student.fidelizacaoMonths > 0) {
                    BrandCard {
                        Text("Plano Contratado", style = MaterialTheme.typography.titleSmall, color = NewShapeGoldBright)
                        Spacer(Modifier.height(4.dp))
                        if (student.monthlyFeeEur > 0.0) {
                            Text(
                                text = "Valor da mensalidade: €${String.format("%.2f", student.monthlyFeeEur)} / mês",
                                style = MaterialTheme.typography.bodyMedium,
                                color = TextPrimaryDark
                            )
                        }
                        if (student.fidelizacaoMonths > 0 && student.fidelizacaoStartMillis > 0L) {
                            val endCal = Calendar.getInstance().apply {
                                timeInMillis = student.fidelizacaoStartMillis
                                add(Calendar.MONTH, student.fidelizacaoMonths)
                            }
                            Text(
                                text = "Fidelização ${student.fidelizacaoMonths} meses: ${formatShortDate(student.fidelizacaoStartMillis)} → ${formatShortDate(endCal.timeInMillis)}",
                                style = MaterialTheme.typography.bodySmall,
                                color = TextSecondaryDark
                            )
                        }
                    }
                }

                BrandCard(highlightBorder = currentPayment != null) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text("Estado (${state.currentMonthLabel})", style = MaterialTheme.typography.titleSmall, color = TextPrimaryDark)
                            Text(
                                text = when {
                                    currentPayment != null ->
                                        "Mensalidade paga (€${String.format("%.2f", currentPayment.amountEur)}) em ${formatShortDate(currentPayment.paidAtMillis)}"
                                    fidStatus.hasExpired && fidStatus.latestExpiredEndMillis > 0L ->
                                        "Fidelização terminou em ${formatShortDate(fidStatus.latestExpiredEndMillis)} — mensalidade por pagar"
                                    else ->
                                        "Pagamento ainda não registado este mês"
                                },
                                style = MaterialTheme.typography.bodySmall,
                                color = if (currentPayment != null) ConfirmedGreen else PendingAmber
                            )
                        }
                        Spacer(Modifier.width(8.dp))
                        StatusPill(
                            text = if (currentPayment != null) "Pago ✓" else "Por pagar",
                            textColor = if (currentPayment != null) ConfirmedGreen else PendingAmber,
                            containerColor = if (currentPayment != null) ConfirmedGreenContainer else PendingAmberContainer
                        )
                    }
                }

                if (fids.isNotEmpty()) {
                    Text("Fidelização Ativa", style = MaterialTheme.typography.titleSmall, color = TextPrimaryDark)
                    fids.forEach { fid ->
                        val daysLeft = ((fid.endDateMillis - System.currentTimeMillis()) / 86_400_000L).toInt()
                        BrandCard {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text("Plano ${fid.durationMonths} Meses", style = MaterialTheme.typography.titleSmall, color = NewShapeGoldBright)
                                StatusPill(
                                    text = if (daysLeft < 0) "Expirada" else "$daysLeft dias rest.",
                                    textColor = if (daysLeft < 0) DangerRed else ConfirmedGreen,
                                    containerColor = if (daysLeft < 0) DangerRedContainer else ConfirmedGreenContainer
                                )
                            }
                            Spacer(Modifier.height(4.dp))
                            Text(
                                text = "Início: ${formatShortDate(fid.startDateMillis)}  ·  Fim: ${formatShortDate(fid.endDateMillis)}",
                                style = MaterialTheme.typography.bodySmall,
                                color = TextPrimaryDark
                            )
                            if (fid.notes.isNotBlank()) {
                                Text(fid.notes, style = MaterialTheme.typography.labelSmall, color = TextSecondaryDark)
                            }
                        }
                    }
                }

                Text("Histórico de Pagamentos", style = MaterialTheme.typography.titleSmall, color = TextPrimaryDark)
                if (payments.isEmpty()) {
                    EmptyStateBox(
                        icon = Icons.AutoMirrored.Filled.ReceiptLong,
                        title = "Sem recibos ainda",
                        subtitle = "Quando o PT registar os teus pagamentos, ficam listados aqui."
                    )
                } else {
                    payments.forEach { p ->
                        Surface(
                            color = ElevatedCharcoal,
                            shape = MaterialTheme.shapes.medium,
                            border = BorderStroke(1.dp, HairlineBorder),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Row(
                                modifier = Modifier.padding(12.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(p.monthLabel, style = MaterialTheme.typography.titleSmall, color = TextPrimaryDark)
                                    Text(
                                        text = "${formatShortDate(p.paidAtMillis)}${if (p.note.isNotBlank()) " · ${p.note}" else ""}",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = TextSecondaryDark
                                    )
                                }
                                StatusPill(
                                    text = "Pago €${String.format("%.2f", p.amountEur)}",
                                    textColor = ConfirmedGreen,
                                    containerColor = ConfirmedGreenContainer
                                )
                            }
                        }
                    }
                }
            }
        },
        confirmButton = {
            TextButton(
                onClick = onDismiss,
                modifier = Modifier.testTag("student_billing_dialog_close_btn")
            ) {
                Text("Fechar", color = NewShapeGoldBright, fontWeight = FontWeight.Bold)
            }
        }
    )
}
