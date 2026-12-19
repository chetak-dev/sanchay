package com.orgexpense.app.ui.transactions

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material3.Button
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.MenuAnchorType
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SelectableDates
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavController
import com.orgexpense.app.ui.theme.appTopBarColors
import com.orgexpense.app.ui.theme.finance
import com.orgexpense.app.ui.reports.ReportCalc
import com.orgexpense.app.ui.ensureOnline
import com.orgexpense.app.data.ServiceLocator
import com.orgexpense.app.data.model.AppUser
import com.orgexpense.app.data.model.ExpenseTransaction
import com.orgexpense.app.data.model.TransactionType
import java.util.Calendar
import java.util.TimeZone
import com.orgexpense.app.ui.util.Format
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import java.util.Date

private val DebitRed: Color
    @Composable
    @ReadOnlyComposable
    get() = MaterialTheme.finance.debit

private val CreditGreen: Color
    @Composable
    @ReadOnlyComposable
    get() = MaterialTheme.finance.credit

/** Midnight today in UTC — the date picker works in UTC millis. */
private fun todayUtcMillis(): Long {
    val local = Calendar.getInstance()
    return Calendar.getInstance(TimeZone.getTimeZone("UTC")).apply {
        clear()
        set(local.get(Calendar.YEAR), local.get(Calendar.MONTH), local.get(Calendar.DAY_OF_MONTH))
    }.timeInMillis
}

/** An entry can't be dated in the future. */
@OptIn(ExperimentalMaterial3Api::class)
private object PastOrToday : SelectableDates {
    override fun isSelectableDate(utcTimeMillis: Long) = utcTimeMillis <= todayUtcMillis()
    override fun isSelectableYear(year: Int) = year <= Calendar.getInstance().get(Calendar.YEAR)
}

private fun isFuture(date: Date): Boolean {
    val endOfToday = Calendar.getInstance().apply {
        set(Calendar.HOUR_OF_DAY, 23)
        set(Calendar.MINUTE, 59)
        set(Calendar.SECOND, 59)
        set(Calendar.MILLISECOND, 999)
    }.time
    return date.after(endOfToday)
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TransactionFormScreen(
    user: AppUser,
    orgId: String,
    txId: String?,
    navController: NavController,
) {
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val isEdit = txId != null

    val lockedPeriods by remember(orgId) {
        ServiceLocator.reportLockRepository.watchLocked(orgId)
    }.collectAsStateWithLifecycle(initialValue = emptySet())

    var type by remember { mutableStateOf(TransactionType.DEBIT) }
    var amount by remember { mutableStateOf("") }
    var note by remember { mutableStateOf("") }
    var tenantId by remember { mutableStateOf<String?>(null) }
    var date by remember { mutableStateOf(Date()) }
    var saving by remember { mutableStateOf(false) }
    var loaded by remember { mutableStateOf(!isEdit) }
    var originalDate by remember { mutableStateOf<Date?>(null) }

    var categoryMenu by remember { mutableStateOf(false) }
    var showDatePicker by remember { mutableStateOf(false) }
    LaunchedEffect(txId) {
        if (txId != null) {
            val tx = ServiceLocator.transactionRepository.watch(orgId).first()
                .firstOrNull { it.id == txId }
            if (tx != null) {
                type = tx.type
                amount = tx.amount.toString()
                note = tx.note
                tenantId = tx.tenantId
                date = tx.date
                originalDate = tx.date
            }
            loaded = true
        }
    }

    // A finalised month is read-only: neither the target month nor (when editing)
    // the month the entry currently sits in may be locked.
    val targetLocked = ReportCalc.periodOf(date) in lockedPeriods
    val originLocked = originalDate?.let { ReportCalc.periodOf(it) in lockedPeriods } == true
    val periodLocked = targetLocked || originLocked

    Scaffold(
        topBar = {
            TopAppBar(
                colors = appTopBarColors(),
                title = { Text(if (isEdit) "Edit transaction" else "New transaction") },
                navigationIcon = {
                    IconButton(onClick = { navController.popBackStack() }) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back")
                    }
                },
            )
        },
    ) { padding ->
        Column(
            modifier = Modifier
                .padding(padding)
                .padding(20.dp)
                .verticalScroll(rememberScrollState()),
        ) {
            // 1. Debit / Credit
            Row {
                FilterChip(
                    selected = type == TransactionType.DEBIT,
                    onClick = { type = TransactionType.DEBIT },
                    label = { Text("Money out") },
                    colors = FilterChipDefaults.filterChipColors(
                        labelColor = DebitRed,
                        selectedContainerColor = DebitRed.copy(alpha = 0.16f),
                        selectedLabelColor = DebitRed,
                    ),
                )
                Spacer(Modifier.width(12.dp))
                FilterChip(
                    selected = type == TransactionType.CREDIT,
                    onClick = { type = TransactionType.CREDIT },
                    label = { Text("Money in") },
                    colors = FilterChipDefaults.filterChipColors(
                        labelColor = CreditGreen,
                        selectedContainerColor = CreditGreen.copy(alpha = 0.16f),
                        selectedLabelColor = CreditGreen,
                    ),
                )
            }
            Spacer(Modifier.height(16.dp))

            // 2. Date
            OutlinedTextField(
                value = Format.date(date),
                onValueChange = {},
                readOnly = true,
                label = { Text("Date") },
                modifier = Modifier.fillMaxWidth(),
                trailingIcon = {
                    TextButton(onClick = { showDatePicker = true }) { Text("Change") }
                },
            )
            Spacer(Modifier.height(16.dp))

            // 3. Expenditure name (required)
            OutlinedTextField(
                value = note,
                onValueChange = { note = it },
                label = { Text("Expenditure name") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            Spacer(Modifier.height(16.dp))

            // 4. Amount
            OutlinedTextField(
                value = amount,
                onValueChange = { input -> amount = input.filter { it.isDigit() || it == '.' } },
                label = { Text("Amount") },
                singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                modifier = Modifier.fillMaxWidth(),
            )
            Spacer(Modifier.height(16.dp))
            Spacer(Modifier.height(24.dp))
            if (periodLocked) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(
                            MaterialTheme.colorScheme.errorContainer,
                            MaterialTheme.shapes.medium,
                        )
                        .padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(
                        Icons.Filled.Lock,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.onErrorContainer,
                    )
                    Spacer(Modifier.width(12.dp))
                    Text(
                        "${Format.monthYear(if (originLocked) originalDate!! else date)} has been " +
                            "finalised. Entries in that month can't be added or changed until an " +
                            "administrator unlocks it in Reports.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onErrorContainer,
                    )
                }
                Spacer(Modifier.height(16.dp))
            }
            Button(
                onClick = {
                    val value = amount.toDoubleOrNull()
                    if (value == null || value <= 0 || note.isBlank() || saving) return@Button
                    if (periodLocked || isFuture(date)) return@Button
                    if (!ensureOnline(context)) return@Button
                    saving = true
                    scope.launch {
                        try {
                            val repo = ServiceLocator.transactionRepository
                            val tx = ExpenseTransaction(
                                id = txId ?: "",
                                type = type,
                                amount = value,
                                date = date,
                                createdBy = user.uid,
                                categoryId = null,
                                tenantId = tenantId,
                                note = note.trim(),
                            )
                            if (txId == null) repo.add(orgId, tx) else repo.update(orgId, tx)
                            navController.popBackStack()
                        } finally {
                            saving = false
                        }
                    }
                },
                enabled = loaded && !periodLocked && !isFuture(date) &&
                    (amount.toDoubleOrNull() ?: 0.0) > 0 && note.isNotBlank() && !saving,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(if (saving) "Saving…" else "Save")
            }
        }
    }

    if (showDatePicker) {
        val dpState = rememberDatePickerState(
            initialSelectedDateMillis = date.time,
            selectableDates = PastOrToday,
        )
        DatePickerDialog(
            onDismissRequest = { showDatePicker = false },
            confirmButton = {
                TextButton(onClick = {
                    dpState.selectedDateMillis?.let { date = Date(it) }
                    showDatePicker = false
                }) { Text("OK") }
            },
            dismissButton = {
                TextButton(onClick = { showDatePicker = false }) { Text("Cancel") }
            },
        ) {
            DatePicker(state = dpState)
        }
    }
}
