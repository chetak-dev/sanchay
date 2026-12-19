package com.orgexpense.app.ui.rent

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.MenuAnchorType
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.orgexpense.app.data.model.RentPayment
import com.orgexpense.app.ui.util.Format
import java.util.Date

/** Payment modes offered when collecting rent. */
private val paymentModes = listOf("PhonePe", "Google Pay", "Net Banking", "Others")

/**
 * Dialog shown when collecting rent. Captures the payment collection date,
 * mode of payment, and free-text remarks. The tenant name and amount are shown
 * for confirmation.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CollectRentDialog(
    tenantName: String,
    periodLabel: String,
    amount: Double,
    currency: String,
    existing: RentPayment? = null,
    onDismiss: () -> Unit,
    onConfirm: (date: Date, mode: String, remarks: String, amount: Double) -> Unit,
) {
    var amountText by remember {
        mutableStateOf(if (amount % 1.0 == 0.0) amount.toLong().toString() else amount.toString())
    }
    var date by remember { mutableStateOf(existing?.date ?: Date()) }
    var mode by remember {
        mutableStateOf(existing?.mode?.takeIf { it.isNotBlank() } ?: paymentModes.first())
    }
    var remarks by remember { mutableStateOf(existing?.note ?: "") }
    var showDatePicker by remember { mutableStateOf(false) }
    var modeMenu by remember { mutableStateOf(false) }
    var confirming by remember { mutableStateOf(false) }
    val parsedAmount = amountText.toDoubleOrNull() ?: 0.0

    if (confirming) {
        AlertDialog(
            onDismissRequest = { confirming = false },
            icon = { Icon(Icons.Filled.CheckCircle, contentDescription = null) },
            title = { Text(if (existing != null) "Save this change?" else "Confirm collection") },
            text = {
                Column {
                    ConfirmLine("Tenant", tenantName)
                    ConfirmLine("For", periodLabel)
                    ConfirmLine("Amount", Format.money(parsedAmount, currency))
                    ConfirmLine("Received on", Format.date(date))
                    ConfirmLine("Mode", mode)
                    if (remarks.isNotBlank()) ConfirmLine("Remarks", remarks.trim())
                }
            },
            confirmButton = {
                Button(onClick = {
                    confirming = false
                    onConfirm(date, mode, remarks.trim(), parsedAmount)
                }) { Text(if (existing != null) "Save" else "Confirm") }
            },
            dismissButton = {
                TextButton(onClick = { confirming = false }) { Text("Go back") }
            },
        )
        return
    }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (existing != null) "Edit rent" else "Collect rent") },
        text = {
            Column {
                Text(tenantName, style = MaterialTheme.typography.titleMedium)
                Text(
                    periodLabel,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Spacer(Modifier.height(16.dp))

                OutlinedTextField(
                    value = amountText,
                    onValueChange = { input -> amountText = input.filter { it.isDigit() || it == '.' } },
                    label = { Text("Amount ($currency)") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    modifier = Modifier.fillMaxWidth(),
                )
                Spacer(Modifier.height(12.dp))

                Text("Payment collection date", style = MaterialTheme.typography.labelMedium)
                OutlinedButton(
                    onClick = { showDatePicker = true },
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Icon(Icons.Filled.CalendarMonth, contentDescription = null)
                    Spacer(Modifier.width(8.dp))
                    Text(Format.date(date))
                }
                Spacer(Modifier.height(12.dp))

                ExposedDropdownMenuBox(expanded = modeMenu, onExpandedChange = { modeMenu = it }) {
                    OutlinedTextField(
                        value = mode,
                        onValueChange = {},
                        readOnly = true,
                        label = { Text("Mode of payment") },
                        trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = modeMenu) },
                        modifier = Modifier
                            .fillMaxWidth()
                            .menuAnchor(MenuAnchorType.PrimaryNotEditable),
                    )
                    ExposedDropdownMenu(modeMenu, { modeMenu = false }) {
                        paymentModes.forEach { m ->
                            DropdownMenuItem(
                                text = { Text(m) },
                                onClick = { mode = m; modeMenu = false },
                            )
                        }
                    }
                }
                Spacer(Modifier.height(12.dp))

                OutlinedTextField(
                    value = remarks,
                    onValueChange = { remarks = it },
                    label = { Text("Remarks (optional)") },
                    minLines = 2,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        },
        confirmButton = {
            Button(
                enabled = parsedAmount > 0,
                onClick = { confirming = true },
            ) { Text(if (existing != null) "Save" else "Collect") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    )

    if (showDatePicker) {
        val dateState = rememberDatePickerState(initialSelectedDateMillis = date.time)
        DatePickerDialog(
            onDismissRequest = { showDatePicker = false },
            confirmButton = {
                TextButton(onClick = {
                    dateState.selectedDateMillis?.let { date = Date(it) }
                    showDatePicker = false
                }) { Text("OK") }
            },
            dismissButton = {
                TextButton(onClick = { showDatePicker = false }) { Text("Cancel") }
            },
        ) {
            DatePicker(state = dateState)
        }
    }
}

@Composable
private fun ConfirmLine(label: String, value: String) {
    Row(Modifier.fillMaxWidth().padding(vertical = 3.dp)) {
        Text(
            label,
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.width(96.dp),
        )
        Text(value, style = MaterialTheme.typography.bodyMedium)
    }
}
