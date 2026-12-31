package com.example.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.data.model.ClientRecord
import com.example.data.model.WorkoutPlanItemRecord
import com.example.data.model.WorkoutPlanRecord
import com.example.data.model.addDaysToIsoDate
import com.example.data.model.currentLocalIsoDate
import com.example.data.model.findRelatedWorkoutPlans
import com.example.data.model.formatIsoDatePt
import com.example.data.model.isExpiredForStudent
import com.example.ui.NewShapeViewModel
import com.example.ui.components.BrandCard
import com.example.ui.components.DarkSecondaryButton
import com.example.ui.components.GoldPrimaryButton
import com.example.ui.components.StatusPill
import com.example.ui.theme.*
import java.util.Locale

/**
 * Client Profile card showing the student's assigned workout plans and a multi-select picker
 * allowing the PT to choose 1 or more existing workout plans (templates or from other students)
 * and assign them in a single batch.
 */
@Composable
fun ClientWorkoutPlansCard(
    client: ClientRecord,
    allClients: List<ClientRecord>,
    workoutPlans: List<WorkoutPlanRecord>,
    workoutPlanItems: List<WorkoutPlanItemRecord>,
    viewModel: NewShapeViewModel,
    onJumpToWorkout: () -> Unit
) {
    LaunchedEffect(client.id) {
        viewModel.ensureTrainingLoaded()
    }

    var showAssignDialog by remember { mutableStateOf(false) }
    var editDurationPlan by remember { mutableStateOf<WorkoutPlanRecord?>(null) }
    var deleteConfirmPlan by remember { mutableStateOf<WorkoutPlanRecord?>(null) }

    val todayIso = remember { currentLocalIsoDate() }
    val itemCountByPlanId = remember(workoutPlanItems) {
        workoutPlanItems.groupingBy { it.planId }.eachCount()
    }
    val clientPlans = remember(workoutPlans, client.id) {
        workoutPlans
            .filter { it.clientId == client.id }
            .sortedByDescending { it.createdAtMillis }
    }
    val assignablePlans = remember(workoutPlans, client.id) {
        workoutPlans.filter { it.clientId != client.id }
    }

    BrandCard(highlightBorder = clientPlans.isNotEmpty()) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Icon(
                    imageVector = Icons.Default.FitnessCenter,
                    contentDescription = "Planos de treino",
                    tint = NewShapeGold,
                    modifier = Modifier.size(18.dp)
                )
                Text(
                    text = "Planos de Treino",
                    style = MaterialTheme.typography.titleMedium,
                    color = TextPrimaryDark
                )
            }
            StatusPill(
                text = if (clientPlans.isNotEmpty()) {
                    "${clientPlans.size} plano${if (clientPlans.size > 1) "s" else ""}"
                } else {
                    "Sem planos"
                },
                textColor = if (clientPlans.isNotEmpty()) NewShapeGoldBright else TextSecondaryDark,
                containerColor = if (clientPlans.isNotEmpty()) NewShapeGoldMuted else ElevatedCharcoal
            )
        }

        Spacer(Modifier.height(8.dp))

        if (clientPlans.isEmpty()) {
            Text(
                text = "Este aluno ainda não tem planos atribuídos. Podes escolher 1 ou mais planos já criados ou criar um novo em Treino.",
                style = MaterialTheme.typography.bodySmall,
                color = TextSecondaryDark
            )
        } else {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                clientPlans.forEach { plan ->
                    val exCount = itemCountByPlanId[plan.id] ?: 0
                    val sched = plan.availableFromDate.trim()
                    val activeUntil = plan.activeUntilDate.trim()
                    val isFuture = sched.isNotBlank() && sched > todayIso
                    val isExpired = plan.isExpiredForStudent(todayIso)
                    val hasEndDate = activeUntil.matches(Regex("^\\d{4}-\\d{2}-\\d{2}$"))
                    Surface(
                        color = ElevatedCharcoal,
                        shape = RoundedCornerShape(12.dp),
                        border = BorderStroke(1.dp, HairlineBorder),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 12.dp, vertical = 10.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                                ) {
                                    Text(
                                        text = plan.title,
                                        style = MaterialTheme.typography.titleSmall,
                                        fontWeight = FontWeight.Bold,
                                        color = TextPrimaryDark,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    if (plan.splitLabel.isNotBlank()) {
                                        StatusPill(
                                            text = plan.splitLabel,
                                            textColor = TextSecondaryDark,
                                            containerColor = CharcoalSurface
                                        )
                                    }
                                }
                                val statusMeta = buildList {
                                    add("$exCount exercício${if (exCount == 1) "" else "s"}")
                                    when {
                                        isExpired -> add("Expirado (${formatIsoDatePt(activeUntil)})")
                                        isFuture && hasEndDate -> add("${formatIsoDatePt(sched)} até ${formatIsoDatePt(activeUntil)}")
                                        isFuture -> add("disponível ${formatIsoDatePt(sched)}")
                                        hasEndDate -> add("ativo até ${formatIsoDatePt(activeUntil)}")
                                    }
                                }.joinToString(" · ")
                                Text(
                                    text = statusMeta,
                                    style = MaterialTheme.typography.labelSmall,
                                    color = when {
                                        isExpired -> DangerRed
                                        isFuture -> InfoBlue
                                        hasEndDate -> ConfirmedGreen
                                        else -> TextSecondaryDark
                                    }
                                )
                            }
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                IconButton(
                                    onClick = { editDurationPlan = plan },
                                    modifier = Modifier
                                        .size(40.dp)
                                        .testTag("profile_schedule_plan_${plan.id}")
                                ) {
                                    Icon(
                                        imageVector = Icons.Default.Schedule,
                                        contentDescription = "Definir tempo ativo de ${plan.title}",
                                        tint = NewShapeGoldBright,
                                        modifier = Modifier.size(18.dp)
                                    )
                                }
                                IconButton(
                                    onClick = { deleteConfirmPlan = plan },
                                    modifier = Modifier
                                        .size(40.dp)
                                        .testTag("profile_delete_plan_${plan.id}")
                                ) {
                                    Icon(
                                        imageVector = Icons.Default.DeleteOutline,
                                        contentDescription = "Remover plano ${plan.title}",
                                        tint = DangerRed,
                                        modifier = Modifier.size(18.dp)
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }

        Spacer(Modifier.height(12.dp))

        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            GoldPrimaryButton(
                text = "Atribuir Planos Existentes",
                icon = Icons.Default.PlaylistAdd,
                onClick = { showAssignDialog = true },
                enabled = assignablePlans.isNotEmpty(),
                modifier = Modifier.fillMaxWidth(),
                testTag = "profile_assign_existing_plans_btn"
            )
            DarkSecondaryButton(
                text = "Abrir / Editar em Treino",
                icon = Icons.Default.FitnessCenter,
                onClick = onJumpToWorkout,
                modifier = Modifier.fillMaxWidth()
            )
        }

        if (assignablePlans.isEmpty()) {
            Spacer(Modifier.height(6.dp))
            Text(
                text = "Cria primeiro pelo menos um plano (modelo ou de outro aluno) na aba Treino para poder atribuir aqui.",
                style = MaterialTheme.typography.labelSmall,
                color = TextSecondaryDark
            )
        }
    }

    if (editDurationPlan != null) {
        val target = editDurationPlan!!
        SchedulePlanAccessDialog(
            plan = target,
            todayIso = todayIso,
            onDismiss = { editDurationPlan = null },
            onSave = { availableFromDate, activeUntilDate ->
                viewModel.updateWorkoutPlanSchedule(target.id, availableFromDate, activeUntilDate)
                editDurationPlan = null
            }
        )
    }

    if (deleteConfirmPlan != null) {
        val target = deleteConfirmPlan!!
        val relatedPlans = remember(target, workoutPlans) {
            findRelatedWorkoutPlans(target, workoutPlans)
        }
        val affectedCount = remember(relatedPlans) {
            relatedPlans.map { it.clientId.trim() }.filter { it.isNotEmpty() }.toSet().size
        }
        val hasOtherCopies = relatedPlans.size > 1
        AlertDialog(
            onDismissRequest = { deleteConfirmPlan = null },
            containerColor = CharcoalSurface,
            title = {
                Text(
                    "Remover plano de treino?",
                    style = MaterialTheme.typography.titleMedium,
                    color = TextPrimaryDark
                )
            },
            text = {
                Text(
                    if (hasOtherCopies) {
                        "Este plano também existe noutros alunos ($affectedCount no total). Podes remover apenas de ${client.name} ou apagar da plataforma para desaparecer para todos os alunos."
                    } else {
                        "O plano \"${target.title}\" será removido de ${client.name}."
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = TextSecondaryDark
                )
            },
            confirmButton = {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (hasOtherCopies) {
                        TextButton(
                            onClick = {
                                viewModel.deleteWorkoutPlan(target.id)
                                deleteConfirmPlan = null
                            }
                        ) {
                            Text("Só deste aluno", color = NewShapeGoldBright, fontWeight = FontWeight.SemiBold)
                        }
                    }
                    Button(
                        onClick = {
                            // No copy was shown, so remove only this plan.
                            if (hasOtherCopies) viewModel.deleteWorkoutPlanFromPlatform(target)
                            else viewModel.deleteWorkoutPlan(target.id)
                            deleteConfirmPlan = null
                        },
                        colors = ButtonDefaults.buttonColors(
                            containerColor = DangerRed,
                            contentColor = TextPrimaryDark
                        )
                    ) {
                        Text(
                            if (hasOtherCopies) "Apagar de todos ($affectedCount)" else "Remover",
                            fontWeight = FontWeight.Bold
                        )
                    }
                }
            },
            dismissButton = {
                TextButton(onClick = { deleteConfirmPlan = null }) {
                    Text("Cancelar", color = TextSecondaryDark)
                }
            }
        )
    }

    if (showAssignDialog) {
        AssignExistingPlansDialog(
            client = client,
            allClients = allClients,
            clientPlans = clientPlans,
            assignablePlans = assignablePlans,
            itemCountByPlanId = itemCountByPlanId,
            onDismiss = { showAssignDialog = false },
            onConfirm = { selectedPlans, availableFromDate, activeUntilDate ->
                viewModel.assignWorkoutPlansToClient(
                    sourcePlans = selectedPlans,
                    targetClientId = client.id,
                    availableFromDate = availableFromDate,
                    activeUntilDate = activeUntilDate
                )
                showAssignDialog = false
            }
        )
    }
}

@Composable
internal fun AssignExistingPlansDialog(
    client: ClientRecord,
    allClients: List<ClientRecord>,
    clientPlans: List<WorkoutPlanRecord>,
    assignablePlans: List<WorkoutPlanRecord>,
    itemCountByPlanId: Map<String, Int>,
    onDismiss: () -> Unit,
    onConfirm: (List<WorkoutPlanRecord>, String, String) -> Unit
) {
    var search by remember { mutableStateOf("") }
    var sourceFilter by remember { mutableStateOf("ALL") } // ALL, TEMPLATES, CLIENTS
    var selectedIds by remember { mutableStateOf(setOf<String>()) }
    var isScheduled by remember { mutableStateOf(false) }
    var availableFromDate by remember { mutableStateOf(addDaysToIsoDate(currentLocalIsoDate(), 1)) }
    var hasActiveLimit by remember { mutableStateOf(false) }
    var activeUntilDate by remember { mutableStateOf(addDaysToIsoDate(currentLocalIsoDate(), 28)) }

    val clientNameMap = remember(allClients) { allClients.associate { it.id to it.name } }
    val existingTitles = remember(clientPlans) {
        clientPlans.map { it.title.trim().lowercase(Locale.ROOT) }.toSet()
    }
    val templateCount = remember(assignablePlans) {
        assignablePlans.count { it.clientId.isBlank() }
    }
    val otherClientCount = assignablePlans.size - templateCount

    val filteredPlans = remember(assignablePlans, search, sourceFilter, clientNameMap) {
        val q = search.trim().lowercase(Locale.ROOT)
        assignablePlans
            .filter { plan ->
                val isTemplate = plan.clientId.isBlank()
                val matchesSource = when (sourceFilter) {
                    "TEMPLATES" -> isTemplate
                    "CLIENTS" -> !isTemplate
                    else -> true
                }
                if (!matchesSource) return@filter false
                if (q.isBlank()) return@filter true
                val owner = if (isTemplate) "modelo sem aluno" else (clientNameMap[plan.clientId] ?: "")
                plan.title.lowercase(Locale.ROOT).contains(q) ||
                    plan.splitLabel.lowercase(Locale.ROOT).contains(q) ||
                    owner.lowercase(Locale.ROOT).contains(q)
            }
            .sortedWith(
                compareBy<WorkoutPlanRecord> { if (it.clientId.isBlank()) 0 else 1 }
                    .thenBy { it.title.lowercase(Locale.ROOT) }
            )
    }

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = CharcoalSurface,
        title = {
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(
                    "Atribuir Planos de Treino",
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.ExtraBold,
                    color = NewShapeGoldBright
                )
                Text(
                    "Escolhe 1 ou mais planos já criados para ${client.name}",
                    style = MaterialTheme.typography.bodySmall,
                    color = TextSecondaryDark
                )
            }
        },
        text = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                OutlinedTextField(
                    value = search,
                    onValueChange = { search = it },
                    placeholder = { Text("Procurar plano ou aluno...") },
                    leadingIcon = {
                        Icon(Icons.Default.Search, contentDescription = null, tint = TextSecondaryDark)
                    },
                    singleLine = true,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("assign_plans_search_input"),
                    colors = darkFieldColors()
                )

                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    listOf(
                        "ALL" to "Todos (${assignablePlans.size})",
                        "TEMPLATES" to "Modelos ($templateCount)",
                        "CLIENTS" to "Outros alunos ($otherClientCount)"
                    ).forEach { (key, label) ->
                        FilterChip(
                            selected = sourceFilter == key,
                            onClick = { sourceFilter = key },
                            label = { Text(label, maxLines = 1) },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = NewShapeGold,
                                selectedLabelColor = TextOnGold
                            )
                        )
                    }
                }

                if (selectedIds.isNotEmpty()) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            "${selectedIds.size} selecionado${if (selectedIds.size > 1) "s" else ""}",
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.Bold,
                            color = NewShapeGoldBright
                        )
                        TextButton(onClick = { selectedIds = emptySet() }) {
                            Text("Limpar", color = TextSecondaryDark)
                        }
                    }
                }

                if (filteredPlans.isEmpty()) {
                    Text(
                        "Nenhum plano encontrado com este filtro.",
                        style = MaterialTheme.typography.bodySmall,
                        color = TextSecondaryDark
                    )
                } else {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        filteredPlans.forEach { plan ->
                            val isSelected = plan.id in selectedIds
                            val isTemplate = plan.clientId.isBlank()
                            val ownerName = if (isTemplate) null else (clientNameMap[plan.clientId] ?: "Outro aluno")
                            val exCount = itemCountByPlanId[plan.id] ?: 0
                            val hasSameTitle = plan.title.trim().lowercase(Locale.ROOT) in existingTitles

                            Surface(
                                color = if (isSelected) NewShapeGoldMuted.copy(alpha = 0.55f) else ElevatedCharcoal,
                                shape = RoundedCornerShape(12.dp),
                                border = BorderStroke(
                                    1.dp,
                                    if (isSelected) NewShapeGold else HairlineBorder
                                ),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(12.dp))
                                    .clickable {
                                        selectedIds = if (isSelected) {
                                            selectedIds - plan.id
                                        } else {
                                            selectedIds + plan.id
                                        }
                                    }
                                    .testTag("assign_plan_option_${plan.id}")
                            ) {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(horizontal = 10.dp, vertical = 8.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    Checkbox(
                                        checked = isSelected,
                                        onCheckedChange = { checked ->
                                            selectedIds = if (checked) {
                                                selectedIds + plan.id
                                            } else {
                                                selectedIds - plan.id
                                            }
                                        },
                                        colors = CheckboxDefaults.colors(
                                            checkedColor = NewShapeGold,
                                            checkmarkColor = TextOnGold
                                        )
                                    )
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = plan.title,
                                            style = MaterialTheme.typography.bodyMedium,
                                            fontWeight = FontWeight.Bold,
                                            color = TextPrimaryDark,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                        Row(
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                                        ) {
                                            StatusPill(
                                                text = if (isTemplate) "Modelo" else "De: $ownerName",
                                                textColor = if (isTemplate) NewShapeGoldBright else TextSecondaryDark,
                                                containerColor = if (isTemplate) NewShapeGoldMuted else CharcoalSurface
                                            )
                                            if (hasSameTitle) {
                                                StatusPill(
                                                    text = "Já tem igual",
                                                    textColor = PendingAmber,
                                                    containerColor = PendingAmberContainer
                                                )
                                            }
                                        }
                                        Text(
                                            text = "$exCount exercício${if (exCount == 1) "" else "s"}" +
                                                if (plan.splitLabel.isNotBlank()) " · ${plan.splitLabel}" else "",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = TextSecondaryDark
                                        )
                                    }
                                }
                            }
                        }
                    }
                }

                PlanAccessScheduleSelector(
                    isScheduled = isScheduled,
                    onIsScheduledChange = { isScheduled = it },
                    selectedIsoDate = availableFromDate,
                    onSelectedIsoDateChange = { availableFromDate = it },
                    hasActiveLimit = hasActiveLimit,
                    onHasActiveLimitChange = { hasActiveLimit = it },
                    activeUntilIsoDate = activeUntilDate,
                    onActiveUntilIsoDateChange = { activeUntilDate = it }
                )
            }
        },
        confirmButton = {
            val selectedPlans = assignablePlans.filter { it.id in selectedIds }
            GoldPrimaryButton(
                text = if (selectedPlans.isEmpty()) {
                    "Selecionar"
                } else {
                    "Atribuir ${selectedPlans.size} plano${if (selectedPlans.size > 1) "s" else ""}"
                },
                enabled = selectedPlans.isNotEmpty(),
                onClick = {
                    onConfirm(
                        selectedPlans,
                        if (isScheduled) availableFromDate.trim() else "",
                        if (hasActiveLimit) activeUntilDate.trim() else ""
                    )
                },
                testTag = "confirm_assign_plans_btn"
            )
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text("Cancelar", color = TextSecondaryDark)
            }
        }
    )
}
