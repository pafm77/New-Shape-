package com.example.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Autorenew
import androidx.compose.material.icons.filled.CalendarToday
import androidx.compose.material.icons.filled.Event
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.example.data.SeedCatalog
import com.example.data.model.FidelizacaoRecord
import com.example.ui.components.GoldPrimaryButton
import com.example.ui.components.formatShortDate
import com.example.ui.theme.*
import java.util.Calendar
import java.util.TimeZone

internal fun formatFidelizacaoDurationTitle(months: Int): String =
    if (months == 1) "1 Mês" else "$months Meses"

internal fun formatFidelizacaoDurationLower(months: Int): String =
    if (months == 1) "1 mês" else "$months meses"

private fun renewAutoEndMillis(startMillis: Long, durationMonths: Int): Long {
    val cal = Calendar.getInstance().apply {
        timeInMillis = startMillis
        add(Calendar.MONTH, durationMonths)
    }
    return cal.timeInMillis
}

private fun renewLocalMillisToUtcPicker(localMillis: Long): Long {
    val localCal = Calendar.getInstance().apply { timeInMillis = localMillis }
    val utcCal = Calendar.getInstance(TimeZone.getTimeZone("UTC")).apply {
        clear()
        set(
            localCal.get(Calendar.YEAR),
            localCal.get(Calendar.MONTH),
            localCal.get(Calendar.DAY_OF_MONTH)
        )
    }
    return utcCal.timeInMillis
}

private fun renewUtcPickerToLocalMillis(utcMillis: Long): Long {
    val utcCal = Calendar.getInstance(TimeZone.getTimeZone("UTC")).apply { timeInMillis = utcMillis }
    val localCal = Calendar.getInstance().apply {
        clear()
        set(
            utcCal.get(Calendar.YEAR),
            utcCal.get(Calendar.MONTH),
            utcCal.get(Calendar.DAY_OF_MONTH),
            9,
            0,
            0
        )
    }
    return localCal.timeInMillis
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun RenewFidelizacaoDialog(
    clientName: String,
    previousFidelizacao: FidelizacaoRecord,
    isSuperAdmin: Boolean = false,
    defaultMonthlyFeeEur: Double = 0.0,
    onDismiss: () -> Unit,
    onConfirmRenew: (durationMonths: Int, startMillis: Long, endMillis: Long, notes: String) -> Unit,
    onConfirmRenewWithPayment: ((durationMonths: Int, startMillis: Long, endMillis: Long, notes: String, totalPaidEur: Double, method: String) -> Unit)? = null
) {
    val initialDuration = when (previousFidelizacao.durationMonths) {
        1 -> 1
        12 -> 12
        else -> 6
    }
    var durationMonths by remember(previousFidelizacao.id) { mutableIntStateOf(initialDuration) }
    var startMillis by remember(previousFidelizacao.id) { mutableLongStateOf(System.currentTimeMillis()) }
    var endMillis by remember(previousFidelizacao.id) {
        mutableLongStateOf(renewAutoEndMillis(System.currentTimeMillis(), initialDuration))
    }
    var showStartPicker by remember { mutableStateOf(false) }
    var showEndPicker by remember { mutableStateOf(false) }
    var notes by remember(previousFidelizacao.id) {
        mutableStateOf("Renovação ${formatFidelizacaoDurationLower(initialDuration)}")
    }
    var notesTouched by remember(previousFidelizacao.id) { mutableStateOf(false) }

    var recordPaymentNow by remember(previousFidelizacao.id) { mutableStateOf(false) }
    val baseMonthly = if (defaultMonthlyFeeEur > 0.0) defaultMonthlyFeeEur else 100.0
    fun fmt(v: Double) = if (v % 1.0 == 0.0) v.toInt().toString() else String.format("%.2f", v)
    var totalPaidText by remember(previousFidelizacao.id, defaultMonthlyFeeEur) {
        mutableStateOf(fmt(baseMonthly * initialDuration))
    }
    var payMethod by remember { mutableStateOf("MbWay") }

    val numericTotalPaid = totalPaidText.replace(',', '.').toDoubleOrNull()?.coerceAtLeast(0.0) ?: 0.0
    val previewPerMonth = numericTotalPaid / durationMonths
    val invalidRange = endMillis <= startMillis

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = CharcoalSurface,
        title = {
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text("Renovar Fidelização", color = TextPrimaryDark)
                Text(
                    text = "$clientName · Anterior: ${formatFidelizacaoDurationTitle(previousFidelizacao.durationMonths)} (fim ${formatShortDate(previousFidelizacao.endDateMillis)})",
                    style = MaterialTheme.typography.bodySmall,
                    color = NewShapeGold
                )
            }
        },
        text = {
            Column(
                modifier = Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Surface(
                    color = NewShapeGoldMuted,
                    shape = RoundedCornerShape(10.dp),
                    border = BorderStroke(1.dp, NewShapeGold.copy(alpha = 0.5f)),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = "Ao confirmar a renovação, a fidelização anterior é apagada automaticamente e substituída pela nova.",
                        style = MaterialTheme.typography.labelSmall,
                        color = NewShapeGoldBright,
                        modifier = Modifier.padding(10.dp)
                    )
                }

                Text(
                    text = "Escolher novo período",
                    style = MaterialTheme.typography.labelMedium,
                    color = TextSecondaryDark
                )
                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    listOf(1, 6, 12).forEach { m ->
                        val selected = durationMonths == m
                        FilterChip(
                            selected = selected,
                            onClick = {
                                val prevAuto = baseMonthly * durationMonths
                                if (kotlin.math.abs(numericTotalPaid - prevAuto) < 0.01) {
                                    totalPaidText = fmt(baseMonthly * m)
                                }
                                durationMonths = m
                                endMillis = renewAutoEndMillis(startMillis, m)
                                if (!notesTouched) {
                                    notes = "Renovação ${formatFidelizacaoDurationLower(m)}"
                                }
                            },
                            label = {
                                Text(
                                    text = formatFidelizacaoDurationTitle(m),
                                    fontWeight = FontWeight.Bold
                                )
                            },
                            modifier = Modifier
                                .weight(1f)
                                .heightIn(min = 48.dp)
                                .testTag("renew_fid_duration_${m}m"),
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = NewShapeGold,
                                selectedLabelColor = TextOnGold
                            )
                        )
                    }
                }

                Text(
                    text = "Datas do novo período",
                    style = MaterialTheme.typography.labelMedium,
                    color = TextSecondaryDark
                )
                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Surface(
                        color = ElevatedCharcoal,
                        shape = RoundedCornerShape(10.dp),
                        border = BorderStroke(1.dp, NewShapeGold.copy(alpha = 0.5f)),
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(10.dp))
                            .clickable { showStartPicker = true }
                            .testTag("renew_fid_start_date_btn")
                    ) {
                        Column(modifier = Modifier.padding(10.dp)) {
                            Text("Data de início", style = MaterialTheme.typography.labelSmall, color = TextSecondaryDark)
                            Spacer(Modifier.height(2.dp))
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(4.dp)
                            ) {
                                Icon(Icons.Default.CalendarToday, contentDescription = null, tint = NewShapeGold, modifier = Modifier.size(14.dp))
                                Text(
                                    text = formatShortDate(startMillis),
                                    style = MaterialTheme.typography.bodyMedium,
                                    fontWeight = FontWeight.Bold,
                                    color = TextPrimaryDark
                                )
                            }
                        }
                    }

                    Surface(
                        color = ElevatedCharcoal,
                        shape = RoundedCornerShape(10.dp),
                        border = BorderStroke(
                            1.dp,
                            if (invalidRange) DangerRed else if (isSuperAdmin) NewShapeGold.copy(alpha = 0.5f) else HairlineBorder
                        ),
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(10.dp))
                            .clickable(enabled = isSuperAdmin) { showEndPicker = true }
                            .testTag("renew_fid_end_date_btn")
                    ) {
                        Column(modifier = Modifier.padding(10.dp)) {
                            Text("Data de fim", style = MaterialTheme.typography.labelSmall, color = TextSecondaryDark)
                            Spacer(Modifier.height(2.dp))
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(4.dp)
                            ) {
                                Icon(
                                    Icons.Default.Event,
                                    contentDescription = null,
                                    tint = if (isSuperAdmin) NewShapeGold else TextSecondaryDark,
                                    modifier = Modifier.size(14.dp)
                                )
                                Text(
                                    text = formatShortDate(endMillis),
                                    style = MaterialTheme.typography.bodyMedium,
                                    fontWeight = FontWeight.Bold,
                                    color = TextPrimaryDark
                                )
                            }
                        }
                    }
                }

                if (invalidRange) {
                    Text(
                        text = "A data de fim deve ser posterior à data de início.",
                        style = MaterialTheme.typography.labelSmall,
                        color = DangerRed
                    )
                }

                OutlinedTextField(
                    value = notes,
                    onValueChange = {
                        notes = it
                        notesTouched = true
                    },
                    label = { Text("Notas (opcional)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth().testTag("renew_fid_notes_input"),
                    colors = darkFieldColors()
                )

                if (isSuperAdmin && onConfirmRenewWithPayment != null) {
                    Surface(
                        color = ElevatedCharcoal,
                        shape = RoundedCornerShape(10.dp),
                        border = BorderStroke(1.dp, HairlineBorder),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(
                            modifier = Modifier.padding(10.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable { recordPaymentNow = !recordPaymentNow }
                            ) {
                                Checkbox(
                                    checked = recordPaymentNow,
                                    onCheckedChange = { recordPaymentNow = it },
                                    colors = CheckboxDefaults.colors(
                                        checkedColor = NewShapeGold,
                                        checkmarkColor = TextOnGold
                                    )
                                )
                                Text(
                                    text = "Registar pagamento da renovação (${formatFidelizacaoDurationLower(durationMonths)})",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = TextPrimaryDark
                                )
                            }
                            if (recordPaymentNow) {
                                OutlinedTextField(
                                    value = totalPaidText,
                                    onValueChange = { totalPaidText = it.filter { ch -> ch.isDigit() || ch == '.' || ch == ',' } },
                                    label = { Text("Valor total pago (${formatFidelizacaoDurationLower(durationMonths)}) (€)") },
                                    singleLine = true,
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                                    modifier = Modifier.fillMaxWidth(),
                                    colors = darkFieldColors()
                                )
                                Row(
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    SeedCatalog.PAYMENT_METHODS.forEach { method ->
                                        FilterChip(
                                            selected = payMethod == method,
                                            onClick = { payMethod = method },
                                            label = { Text(method) },
                                            modifier = Modifier.weight(1f),
                                            colors = FilterChipDefaults.filterChipColors(
                                                selectedContainerColor = NewShapeGold,
                                                selectedLabelColor = TextOnGold
                                            )
                                        )
                                    }
                                }
                                Text(
                                    text = if (durationMonths > 1) {
                                        "€${String.format("%.2f", numericTotalPaid)} ÷ $durationMonths = €${String.format("%.2f", previewPerMonth)}/mês"
                                    } else {
                                        "Mensalidade de 1 mês: €${String.format("%.2f", numericTotalPaid)}"
                                    },
                                    style = MaterialTheme.typography.labelSmall,
                                    fontWeight = FontWeight.Bold,
                                    color = NewShapeGoldBright
                                )
                            }
                        }
                    }
                }
            }
        },
        confirmButton = {
            GoldPrimaryButton(
                text = "Confirmar Renovação",
                icon = Icons.Default.Autorenew,
                enabled = !invalidRange,
                onClick = {
                    val safeEnd = if (isSuperAdmin && endMillis > startMillis) {
                        endMillis
                    } else {
                        renewAutoEndMillis(startMillis, durationMonths)
                    }
                    if (isSuperAdmin && recordPaymentNow && numericTotalPaid > 0.0 && onConfirmRenewWithPayment != null) {
                        onConfirmRenewWithPayment(durationMonths, startMillis, safeEnd, notes, numericTotalPaid, payMethod)
                    } else {
                        onConfirmRenew(durationMonths, startMillis, safeEnd, notes)
                    }
                },
                testTag = "renew_fid_confirm_btn"
            )
        },
        dismissButton = {
            TextButton(
                onClick = onDismiss,
                modifier = Modifier.testTag("renew_fid_cancel_btn")
            ) {
                Text("Cancelar", color = TextSecondaryDark)
            }
        }
    )

    if (showStartPicker) {
        val pickerState = rememberDatePickerState(
            initialSelectedDateMillis = renewLocalMillisToUtcPicker(startMillis)
        )
        DatePickerDialog(
            onDismissRequest = { showStartPicker = false },
            confirmButton = {
                TextButton(
                    onClick = {
                        pickerState.selectedDateMillis?.let { pickedUtc ->
                            val nextStart = renewUtcPickerToLocalMillis(pickedUtc)
                            startMillis = nextStart
                            endMillis = renewAutoEndMillis(nextStart, durationMonths)
                        }
                        showStartPicker = false
                    }
                ) {
                    Text("Confirmar", color = NewShapeGold, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(onClick = { showStartPicker = false }) {
                    Text("Cancelar", color = TextSecondaryDark)
                }
            }
        ) {
            DatePicker(state = pickerState)
        }
    }

    if (showEndPicker && isSuperAdmin) {
        val pickerState = rememberDatePickerState(
            initialSelectedDateMillis = renewLocalMillisToUtcPicker(endMillis)
        )
        DatePickerDialog(
            onDismissRequest = { showEndPicker = false },
            confirmButton = {
                TextButton(
                    onClick = {
                        pickerState.selectedDateMillis?.let { pickedUtc ->
                            endMillis = renewUtcPickerToLocalMillis(pickedUtc)
                        }
                        showEndPicker = false
                    }
                ) {
                    Text("Confirmar", color = NewShapeGold, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(onClick = { showEndPicker = false }) {
                    Text("Cancelar", color = TextSecondaryDark)
                }
            }
        ) {
            DatePicker(state = pickerState)
        }
    }
}
