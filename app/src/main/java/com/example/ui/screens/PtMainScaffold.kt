package com.example.ui.screens

import android.Manifest
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Logout
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.data.model.PtNotificationRecord
import com.example.notifications.WorkoutNotificationHelper
import com.example.ui.NewShapeViewModel
import com.example.ui.StudioUiState
import com.example.ui.components.GoldPrimaryButton
import com.example.ui.components.NewShapeLogo
import com.example.ui.components.StatusPill
import com.example.ui.components.formatTimeAgo
import com.example.ui.theme.*

@Composable
fun PtMainScaffold(
    state: StudioUiState,
    viewModel: NewShapeViewModel,
    onSignOut: () -> Unit
) {
    val context = LocalContext.current
    var selectedTab by remember { mutableIntStateOf(0) }
    var requestedHomeSubTab by remember { mutableStateOf<Pair<Int, Int>?>(null) }
    var homeSubTabNonce by remember { mutableIntStateOf(0) }
    var mgmtInitialSubTab by remember { mutableIntStateOf(0) }
    var assessmentClientId by remember { mutableStateOf<String?>(null) }
    var trainingClientId by remember { mutableStateOf<String?>(null) }
    var assessmentJumpNonce by remember { mutableIntStateOf(0) }
    var showNotificationsDialog by remember { mutableStateOf(false) }
    var seenNotificationIds by remember { mutableStateOf<Set<String>?>(null) }

    val openClientAssessment: (String) -> Unit = { clientId ->
        assessmentClientId = clientId.takeIf { it.isNotBlank() }
        assessmentJumpNonce += 1
        selectedTab = 3
    }

    val openPtSettings: () -> Unit = {
        selectedTab = 0
        homeSubTabNonce += 1
        requestedHomeSubTab = 5 to homeSubTabNonce
    }

    // One-time lazy loading of secondary collections only when entering each tab
    LaunchedEffect(selectedTab) {
        when (selectedTab) {
            1 -> { // Alunos: profile-specific modules load only when a profile opens.
                viewModel.ensurePaymentsLoaded()
            }
            2 -> { // Treino
                viewModel.ensureTrainingLoaded()
            }
            3 -> { // Avaliação
                viewModel.ensureAssessmentsLoaded()
                viewModel.ensureTrainingLoaded()
            }
            4 -> { // Gestão (Finanças / Assiduidade / Fidelizações / Avisos / PTs)
                viewModel.ensurePaymentsLoaded()
                viewModel.ensureAnnouncementsLoaded()
            }
        }
    }

    LaunchedEffect(state.ptNotifications) {
        val currentIds = state.ptNotifications.map { it.id }.toSet()
        val prev = seenNotificationIds
        if (prev == null) {
            seenNotificationIds = currentIds
        } else {
            val newlyArrived = state.ptNotifications.filter { !it.read && it.id !in prev }
            if (newlyArrived.isNotEmpty() &&
                WorkoutNotificationHelper.isPtAlertsEnabled(context) &&
                WorkoutNotificationHelper.hasNotificationPermission(context)
            ) {
                newlyArrived.forEach { n ->
                    val title = when (n.type) {
                        "CANCELLED" -> "Treino cancelado · ${n.clientName}"
                        "UNAVAILABLE" -> "Aluno indisponível · ${n.clientName}"
                        "ASSESSMENT" -> "Nova avaliação física · ${n.clientName}"
                        "FEEDBACK" -> "Feedback pós-treino · ${n.clientName}"
                        else -> "Horário alterado · ${n.clientName}"
                    }
                    WorkoutNotificationHelper.showImmediateNotification(
                        context = context,
                        channelId = WorkoutNotificationHelper.CHANNEL_PT_ALERTS,
                        title = title,
                        body = n.summary,
                        notificationId = n.id.hashCode() and 0x7FFFFFFF
                    )
                }
            }
            seenNotificationIds = prev + currentIds
        }
    }

    val navItems = listOf(
        Triple("Início", Icons.Default.Home, "pt_nav_home"),
        Triple("Alunos", Icons.Default.People, "pt_nav_clients"),
        Triple("Treino", Icons.Default.FitnessCenter, "pt_nav_training"),
        Triple("Avaliação", Icons.Default.MonitorWeight, "pt_nav_assessment"),
        Triple("Gestão", Icons.Default.Dashboard, "pt_nav_management")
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
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                NewShapeLogo(compact = true)
                                if (state.isSuperAdmin) {
                                    StatusPill(
                                        text = "Admin",
                                        textColor = TextOnGold,
                                        containerColor = NewShapeGold
                                    )
                                }
                            }
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(2.dp)
                            ) {
                                Surface(
                                    onClick = { viewModel.toggleFullHistory() },
                                    color = if (state.includeFullHistory) NewShapeGoldMuted else ElevatedCharcoal,
                                    shape = RoundedCornerShape(10.dp),
                                    border = BorderStroke(
                                        1.dp,
                                        if (state.includeFullHistory) NewShapeGold else HairlineBorder
                                    ),
                                    modifier = Modifier
                                        .heightIn(min = 34.dp)
                                        .testTag("pt_history_window_toggle_btn")
                                ) {
                                    Row(
                                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 5.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(4.dp)
                                    ) {
                                        Icon(
                                            imageVector = Icons.Default.History,
                                            contentDescription = if (state.includeFullHistory) "Histórico completo ativo" else "Janela de 4 semanas ativa",
                                            tint = if (state.includeFullHistory) NewShapeGoldBright else TextSecondaryDark,
                                            modifier = Modifier.size(14.dp)
                                        )
                                        Text(
                                            text = if (state.includeFullHistory) "Tudo" else "4 sem.",
                                            style = MaterialTheme.typography.labelSmall,
                                            fontWeight = FontWeight.Bold,
                                            color = if (state.includeFullHistory) NewShapeGoldBright else TextSecondaryDark
                                        )
                                    }
                                }
                                IconButton(
                                    onClick = { showNotificationsDialog = true },
                                    modifier = Modifier.testTag("pt_notifications_bell_btn")
                                ) {
                                    BadgedBox(
                                        badge = {
                                            if (state.unreadPtNotificationsCount > 0) {
                                                Badge(containerColor = DangerRed, contentColor = TextPrimaryDark) {
                                                    Text(state.unreadPtNotificationsCount.toString())
                                                }
                                            }
                                        }
                                    ) {
                                        Icon(
                                            Icons.Default.Notifications,
                                            contentDescription = "Notificações de cancelamentos e alterações",
                                            tint = if (state.unreadPtNotificationsCount > 0) NewShapeGoldBright else TextSecondaryDark
                                        )
                                    }
                                }
                                IconButton(
                                    onClick = openPtSettings,
                                    modifier = Modifier.testTag("pt_settings_btn")
                                ) {
                                    Icon(
                                        Icons.Default.Settings,
                                        contentDescription = "Definições do estúdio",
                                        tint = NewShapeGoldBright
                                    )
                                }
                                TextButton(
                                    onClick = { viewModel.enterStudentMode() },
                                    modifier = Modifier.testTag("switch_to_student_btn")
                                ) {
                                    Icon(
                                        Icons.Default.SwapHoriz,
                                        contentDescription = "Mudar para vista do aluno",
                                        tint = NewShapeGold,
                                        modifier = Modifier.size(18.dp)
                                    )
                                    Spacer(Modifier.width(4.dp))
                                    Text("Aluno", color = NewShapeGold, fontWeight = FontWeight.Bold)
                                }
                                IconButton(
                                    onClick = { viewModel.backToRoleSelector() },
                                    modifier = Modifier.testTag("pt_role_selector_btn")
                                ) {
                                    Icon(Icons.Default.SwitchAccount, contentDescription = "Trocar perfil", tint = TextSecondaryDark)
                                }
                                IconButton(
                                    onClick = onSignOut,
                                    modifier = Modifier.testTag("pt_sign_out_btn")
                                ) {
                                    Icon(Icons.AutoMirrored.Filled.Logout, contentDescription = "Terminar sessão Google", tint = TextSecondaryDark)
                                }
                            }
                        }

                        // WhatsApp Return Lock Banner (Matches PDF Page 3-4)
                        AnimatedVisibility(visible = state.waitingWhatsAppReturn) {
                            Surface(
                                color = NewShapeGoldMuted,
                                border = BorderStroke(1.dp, NewShapeGold),
                                modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 6.dp),
                                shape = RoundedCornerShape(12.dp)
                            ) {
                                Row(
                                    modifier = Modifier.padding(12.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            "WhatsApp aberto",
                                            style = MaterialTheme.typography.titleSmall,
                                            color = NewShapeGoldBright
                                        )
                                        Text(
                                            "Quando terminares de enviar a mensagem, toca em \"Já voltei\".",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = TextPrimaryDark
                                        )
                                    }
                                    Spacer(Modifier.width(8.dp))
                                    GoldPrimaryButton(
                                        text = "Já voltei",
                                        onClick = { viewModel.confirmReturnedFromWhatsApp() },
                                        testTag = "whatsapp_returned_button"
                                    )
                                }
                            }
                        }

                        // 10s Undo Snackbar Banner
                        state.undoSnapshot?.let { undo ->
                            Surface(
                                color = ElevatedCharcoal,
                                border = BorderStroke(1.dp, ConfirmedGreen),
                                modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 4.dp),
                                shape = RoundedCornerShape(10.dp)
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 8.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween
                                ) {
                                    Text(
                                        text = "${undo.clientName} confirmado ✓",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = TextPrimaryDark,
                                        modifier = Modifier.weight(1f)
                                    )
                                    TextButton(onClick = { viewModel.undoLastConfirmation() }) {
                                        Text("Desfazer", color = NewShapeGoldBright, fontWeight = FontWeight.Bold)
                                    }
                                }
                            }
                        }

                        // Status Banner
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
                    Surface(
                        color = CharcoalSurface,
                        tonalElevation = 4.dp,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .windowInsetsPadding(WindowInsets.navigationBars),
                            contentAlignment = Alignment.Center
                        ) {
                            NavigationBar(
                                modifier = Modifier.widthIn(max = 520.dp),
                                containerColor = Color.Transparent,
                                tonalElevation = 0.dp,
                                windowInsets = WindowInsets(0, 0, 0, 0)
                            ) {
                                navItems.forEachIndexed { idx, (label, icon, tag) ->
                                    val badgeCount = when (idx) {
                                        0 -> state.pendingQueue.size
                                        4 -> if (state.isSuperAdmin) state.pendingPtApprovalsCount else 0
                                        else -> 0
                                    }
                                    NavigationBarItem(
                                        selected = selectedTab == idx,
                                        onClick = {
                                            selectedTab = idx
                                            if (idx != 4) {
                                                mgmtInitialSubTab = 0
                                            }
                                        },
                                        modifier = Modifier.testTag(tag),
                                        icon = {
                                            BadgedBox(
                                                badge = {
                                                    if (badgeCount > 0) {
                                                        Badge(containerColor = NewShapeGold, contentColor = TextOnGold) {
                                                            Text(badgeCount.toString())
                                                        }
                                                    }
                                                }
                                            ) {
                                                Icon(icon, contentDescription = label)
                                            }
                                        },
                                        label = {
                                            Text(
                                                text = label,
                                                fontSize = 10.sp,
                                                maxLines = 1,
                                                softWrap = false,
                                                overflow = TextOverflow.Ellipsis,
                                                textAlign = TextAlign.Center
                                            )
                                        },
                                        colors = NavigationBarItemDefaults.colors(
                                            selectedIconColor = NewShapeGold,
                                            selectedTextColor = NewShapeGold,
                                            indicatorColor = NewShapeGoldMuted,
                                            unselectedIconColor = TextSecondaryDark,
                                            unselectedTextColor = TextSecondaryDark
                                        )
                                    )
                                }
                            }
                        }
                    }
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
                        Spacer(Modifier.height(12.dp))
                        navItems.forEachIndexed { idx, (label, icon, tag) ->
                            val badgeCount = when (idx) {
                                0 -> state.pendingQueue.size
                                4 -> if (state.isSuperAdmin) state.pendingPtApprovalsCount else 0
                                else -> 0
                            }
                            NavigationRailItem(
                                selected = selectedTab == idx,
                                onClick = {
                                    selectedTab = idx
                                    if (idx != 4) {
                                        mgmtInitialSubTab = 0
                                    }
                                },
                                modifier = Modifier.testTag(tag),
                                icon = {
                                    BadgedBox(
                                        badge = {
                                            if (badgeCount > 0) {
                                                Badge(containerColor = NewShapeGold, contentColor = TextOnGold) {
                                                    Text(badgeCount.toString())
                                                }
                                            }
                                        }
                                    ) {
                                        Icon(icon, contentDescription = label)
                                    }
                                },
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
                    }
                }

                Box(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxHeight(),
                    contentAlignment = Alignment.TopCenter
                ) {
                    Box(modifier = Modifier.fillMaxSize().widthIn(max = 840.dp)) {
                        when (selectedTab) {
                            0 -> PtHomeTab(
                                state = state,
                                viewModel = viewModel,
                                requestedSubTab = requestedHomeSubTab,
                                onJumpToPtApprovals = {
                                    if (state.isSuperAdmin) {
                                        mgmtInitialSubTab = 3
                                        selectedTab = 4
                                    }
                                },
                                onJumpToFinance = {
                                    if (state.isSuperAdmin) {
                                        mgmtInitialSubTab = 0
                                        selectedTab = 4
                                    }
                                },
                                onJumpToFidelizacoes = {
                                    mgmtInitialSubTab = if (state.isSuperAdmin) 2 else 1
                                    selectedTab = 4
                                },
                                onJumpToAttendance = {
                                    mgmtInitialSubTab = if (state.isSuperAdmin) 1 else 0
                                    selectedTab = 4
                                },
                                onJumpToAssessment = { cid ->
                                    openClientAssessment(cid)
                                }
                            )
                            1 -> PtClientsTab(
                                state = state,
                                viewModel = viewModel,
                                onJumpToWorkout = { cid ->
                                    if (state.clients.any { it.id == cid && it.active }) {
                                        trainingClientId = cid
                                        selectedTab = 2
                                    } else {
                                        android.widget.Toast.makeText(context, "Seleciona um aluno ativo para gerir os planos na aba Treino.", android.widget.Toast.LENGTH_SHORT).show()
                                    }
                                }
                            )
                            2 -> PtTrainingTab(
                                state = state,
                                viewModel = viewModel,
                                initialClientId = trainingClientId,
                                onClientSelected = { trainingClientId = it }
                            )
                            3 -> PtAssessmentTab(
                                state = state,
                                viewModel = viewModel,
                                initialClientId = assessmentClientId,
                                jumpNonce = assessmentJumpNonce
                            )
                            4 -> PtManagementTab(
                                state = state,
                                viewModel = viewModel,
                                initialSubTab = mgmtInitialSubTab
                            )
                        }
                    }
                }
            }
        }
    }

    if (showNotificationsDialog) {
        PtNotificationsDialog(
            notifications = state.ptNotifications,
            onDismiss = { showNotificationsDialog = false },
            onMarkRead = { id -> viewModel.markPtNotificationRead(id) },
            onMarkAllRead = { viewModel.markAllPtNotificationsRead() },
            onDelete = { id -> viewModel.deletePtNotification(id) },
            onOpenSettings = {
                showNotificationsDialog = false
                openPtSettings()
            },
            onOpenAssessment = { clientId ->
                showNotificationsDialog = false
                openClientAssessment(clientId)
            },
            onOpenTraining = {
                showNotificationsDialog = false
                selectedTab = 2
            }
        )
    }
}

@Composable
private fun PtNotificationsDialog(
    notifications: List<PtNotificationRecord>,
    onDismiss: () -> Unit,
    onMarkRead: (String) -> Unit,
    onMarkAllRead: () -> Unit,
    onDelete: (String) -> Unit,
    onOpenSettings: () -> Unit,
    onOpenAssessment: (String) -> Unit,
    onOpenTraining: () -> Unit
) {
    val context = LocalContext.current
    var hasNotifPermission by remember { mutableStateOf(WorkoutNotificationHelper.hasNotificationPermission(context)) }
    var ptAlertsEnabled by remember { mutableStateOf(WorkoutNotificationHelper.isPtAlertsEnabled(context)) }
    val permissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission()
    ) { granted ->
        hasNotifPermission = granted
        if (granted) {
            ptAlertsEnabled = true
            WorkoutNotificationHelper.setPtAlertsEnabled(context, true)
        }
    }

    val sortedNotifs = remember(notifications) {
        notifications.sortedWith(
            compareBy<PtNotificationRecord> { it.read }
                .thenByDescending { it.timestampMillis }
        )
    }
    val hasUnread = notifications.any { !it.read }
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = CharcoalSurface,
        title = {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text("Notificações do PT", color = TextPrimaryDark)
                if (hasUnread) {
                    TextButton(
                        onClick = onMarkAllRead,
                        modifier = Modifier.testTag("pt_mark_all_notifs_read")
                    ) {
                        Text("Marcar lidas", color = NewShapeGoldBright)
                    }
                }
            }
        },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Surface(
                    color = ElevatedCharcoal,
                    shape = RoundedCornerShape(10.dp),
                    border = BorderStroke(1.dp, NewShapeGold.copy(alpha = 0.45f)),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                "Alertas na barra do telemóvel",
                                style = MaterialTheme.typography.labelMedium,
                                fontWeight = FontWeight.Bold,
                                color = TextPrimaryDark
                            )
                            TextButton(
                                onClick = onOpenSettings,
                                contentPadding = PaddingValues(horizontal = 6.dp, vertical = 0.dp),
                                modifier = Modifier.testTag("pt_notifs_open_settings_btn")
                            ) {
                                Text("Definições", color = NewShapeGoldBright, style = MaterialTheme.typography.labelSmall)
                            }
                        }
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            if (!hasNotifPermission && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                                GoldPrimaryButton(
                                    text = "Ativar notificações",
                                    onClick = { permissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS) },
                                    modifier = Modifier.weight(1f),
                                    testTag = "pt_notifs_enable_push_btn"
                                )
                            } else {
                                StatusPill(
                                    text = if (ptAlertsEnabled) "Ativas ✓" else "Em pausa",
                                    textColor = if (ptAlertsEnabled) ConfirmedGreen else PendingAmber,
                                    containerColor = if (ptAlertsEnabled) ConfirmedGreenContainer else PendingAmberContainer
                                )
                                TextButton(
                                    onClick = {
                                        val next = !ptAlertsEnabled
                                        ptAlertsEnabled = next
                                        WorkoutNotificationHelper.setPtAlertsEnabled(context, next)
                                    }
                                ) {
                                    Text(if (ptAlertsEnabled) "Pausar" else "Ativar", color = TextPrimaryDark, style = MaterialTheme.typography.labelSmall)
                                }
                                TextButton(
                                    onClick = {
                                        WorkoutNotificationHelper.showImmediateNotification(
                                            context = context,
                                            channelId = WorkoutNotificationHelper.CHANNEL_PT_ALERTS,
                                            title = "New Shape · Teste de Alerta PT",
                                            body = "As notificações na barra do telemóvel estão ativas!",
                                            notificationId = 9002
                                        )
                                    }
                                ) {
                                    Text("Testar", color = NewShapeGoldBright, style = MaterialTheme.typography.labelSmall)
                                }
                            }
                        }
                    }
                }

                if (sortedNotifs.isEmpty()) {
                    Text(
                        "Sem notificações de mensagens, avaliações, cancelamentos ou alterações.",
                        style = MaterialTheme.typography.bodySmall,
                        color = TextSecondaryDark
                    )
                } else {
                    LazyColumn(
                        modifier = Modifier.heightIn(max = 300.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                    items(sortedNotifs, key = { it.id }) { notif ->
                        val isCancel = notif.type == "CANCELLED" || notif.type == "UNAVAILABLE"
                        val isAssessment = notif.type == "ASSESSMENT"
                        val isFeedback = notif.type == "FEEDBACK"
                        Surface(
                            color = if (!notif.read) ElevatedCharcoal else ObsidianBg,
                            shape = RoundedCornerShape(10.dp),
                            border = BorderStroke(
                                1.dp,
                                when {
                                    notif.read -> HairlineBorder
                                    isCancel -> DangerRed
                                    isAssessment -> ConfirmedGreen
                                    isFeedback -> NewShapeGold
                                    else -> PendingAmber
                                }
                            ),
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable(enabled = isAssessment || isFeedback) {
                                    if (!notif.read) onMarkRead(notif.id)
                                    when {
                                        isFeedback -> onOpenTraining()
                                        else -> onOpenAssessment(notif.clientId)
                                    }
                                }
                        ) {
                            Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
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
                                        Text(
                                            text = notif.clientName,
                                            style = MaterialTheme.typography.titleSmall,
                                            color = TextPrimaryDark
                                        )
                                        StatusPill(
                                            text = when (notif.type) {
                                                "CANCELLED" -> "Cancelou"
                                                "UNAVAILABLE" -> "Indisponível"
                                                "ASSESSMENT" -> "Avaliação física"
                                                "FEEDBACK" -> "Feedback treino"
                                                else -> "Alterou"
                                            },
                                            textColor = when {
                                                isCancel -> DangerRed
                                                isAssessment -> ConfirmedGreen
                                                isFeedback -> NewShapeGoldBright
                                                else -> PendingAmber
                                            },
                                            containerColor = when {
                                                isCancel -> DangerRedContainer
                                                isAssessment -> ConfirmedGreenContainer
                                                isFeedback -> NewShapeGoldMuted
                                                else -> PendingAmberContainer
                                            }
                                        )
                                    }
                                    Text(
                                        text = formatTimeAgo(notif.timestampMillis),
                                        style = MaterialTheme.typography.labelSmall,
                                        color = TextSecondaryDark
                                    )
                                }
                                Text(
                                    text = notif.summary,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = TextPrimaryDark
                                )
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.End
                                ) {
                                    if (isAssessment && notif.clientId.isNotBlank()) {
                                        TextButton(
                                            onClick = {
                                                if (!notif.read) onMarkRead(notif.id)
                                                onOpenAssessment(notif.clientId)
                                            },
                                            modifier = Modifier.testTag("notif_view_assessment_${notif.id}")
                                        ) {
                                            Text("Ver avaliação", color = ConfirmedGreen, style = MaterialTheme.typography.labelSmall)
                                        }
                                    }
                                    if (isFeedback) {
                                        TextButton(
                                            onClick = {
                                                if (!notif.read) onMarkRead(notif.id)
                                                onOpenTraining()
                                            }
                                        ) {
                                            Text("Ver treino", color = NewShapeGoldBright, style = MaterialTheme.typography.labelSmall)
                                        }
                                    }
                                    if (!notif.read) {
                                        TextButton(onClick = { onMarkRead(notif.id) }) {
                                            Text("Marcar lida", color = NewShapeGold, style = MaterialTheme.typography.labelSmall)
                                        }
                                    }
                                    TextButton(onClick = { onDelete(notif.id) }) {
                                        Text("Apagar", color = DangerRed, style = MaterialTheme.typography.labelSmall)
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
            TextButton(onClick = onDismiss) { Text("Fechar", color = NewShapeGoldBright) }
        }
    )
}
