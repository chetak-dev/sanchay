package com.orgexpense.app.ui.transactions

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
import androidx.compose.material3.MenuAnchorType
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavController
import com.orgexpense.app.ui.theme.appTopBarColors
import com.orgexpense.app.ui.ensureOnline
import com.orgexpense.app.data.ServiceLocator
import com.orgexpense.app.data.model.AppUser
import com.orgexpense.app.data.model.ExpenseTransaction
import com.orgexpense.app.data.model.TransactionType
import com.orgexpense.app.ui.util.Format
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import java.util.Date

private val DebitRed = Color(0xFFC62828)
private val CreditGreen = Color(0xFF1B873F)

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

    val categories by remember(orgId) {
        ServiceLocator.categoryRepository.watch(orgId)
    }.collectAsStateWithLifecycle(initialValue = emptyList())

    var type by remember { mutableStateOf(TransactionType.DEBIT) }
    var amount by remember { mutableStateOf("") }
    var note by remember { mutableStateOf("") }
    var categoryId by remember { mutableStateOf<String?>(null) }
    var tenantId by remember { mutableStateOf<String?>(null) }
    var date by remember { mutableStateOf(Date()) }
    var saving by remember { mutableStateOf(false) }
    var loaded by remember { mutableStateOf(!isEdit) }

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
                categoryId = tx.categoryId
                tenantId = tx.tenantId
                date = tx.date
            }
            loaded = true
        }
    }

    val categoryName = categories.firstOrNull { it.id == categoryId }?.name ?: "None"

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
                    label = { Text("Debit (out)") },
                    colors = FilterChipDefaults.filterChipColors(
                        labelColor = DebitRed,
                        selectedContainerColor = DebitRed,
                        selectedLabelColor = Color.White,
                    ),
                )
                Spacer(Modifier.width(12.dp))
                FilterChip(
                    selected = type == TransactionType.CREDIT,
                    onClick = { type = TransactionType.CREDIT },
                    label = { Text("Credit (in)") },
                    colors = FilterChipDefaults.filterChipColors(
                        labelColor = CreditGreen,
                        selectedContainerColor = CreditGreen,
                        selectedLabelColor = Color.White,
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

            // Category (optional)
            ExposedDropdownMenuBox(
                expanded = categoryMenu,
                onExpandedChange = { categoryMenu = it },
            ) {
                OutlinedTextField(
                    value = categoryName,
                    onValueChange = {},
                    readOnly = true,
                    label = { Text("Category (optional)") },
                    trailingIcon = {
                        ExposedDropdownMenuDefaults.TrailingIcon(expanded = categoryMenu)
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .menuAnchor(MenuAnchorType.PrimaryNotEditable),
                )
                ExposedDropdownMenu(
                    expanded = categoryMenu,
                    onDismissRequest = { categoryMenu = false },
                ) {
                    DropdownMenuItem(
                        text = { Text("None") },
                        onClick = { categoryId = null; categoryMenu = false },
                    )
                    categories.forEach { cat ->
                        DropdownMenuItem(
                            text = { Text(cat.name) },
                            onClick = { categoryId = cat.id; categoryMenu = false },
                        )
                    }
                }
            }
            Spacer(Modifier.height(24.dp))
            Button(
                onClick = {
                    val value = amount.toDoubleOrNull()
                    if (value == null || value <= 0 || note.isBlank() || saving) return@Button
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
                                categoryId = categoryId,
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
                enabled = loaded && (amount.toDoubleOrNull() ?: 0.0) > 0 &&
                    note.isNotBlank() && !saving,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(if (saving) "Saving…" else "Save")
            }
        }
    }

    if (showDatePicker) {
        val dpState = rememberDatePickerState(initialSelectedDateMillis = date.time)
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
