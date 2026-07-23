package com.orgexpense.app.ui.reports

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ChevronLeft
import androidx.compose.material.icons.filled.ChevronRight
import androidx.compose.material.icons.filled.IosShare
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Card
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.MenuAnchorType
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavController
import com.orgexpense.app.data.ServiceLocator
import com.orgexpense.app.data.model.AppUser
import com.orgexpense.app.data.model.ExpenseTransaction
import com.orgexpense.app.data.model.TransactionType
import com.orgexpense.app.ui.rent.RentCalc
import com.orgexpense.app.ui.util.Format
import kotlinx.coroutines.launch
import java.util.Calendar

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ReportsScreen(user: AppUser, navController: NavController, showBack: Boolean = true) {
    val orgs by remember(user.uid) {
        // Host and Admins can report on all organizations.
        ServiceLocator.organizationRepository.watchAll()
    }.collectAsStateWithLifecycle(initialValue = emptyList())

    var selectedOrgId by remember { mutableStateOf<String?>(null) }
    val effectiveOrgId = selectedOrgId ?: orgs.firstOrNull()?.id
    val selectedOrg = orgs.firstOrNull { it.id == effectiveOrgId }
    val currency = "INR"

    val now = remember { Calendar.getInstance() }
    var year by remember { mutableIntStateOf(now.get(Calendar.YEAR)) }
    var month by remember { mutableIntStateOf(now.get(Calendar.MONTH) + 1) }
    var orgMenu by remember { mutableStateOf(false) }

    val txs by remember(effectiveOrgId) {
        if (effectiveOrgId != null) ServiceLocator.transactionRepository.watch(effectiveOrgId)
        else kotlinx.coroutines.flow.flowOf(emptyList())
    }.collectAsStateWithLifecycle(initialValue = emptyList())

    val categories by remember(effectiveOrgId) {
        if (effectiveOrgId != null) ServiceLocator.categoryRepository.watch(effectiveOrgId)
        else kotlinx.coroutines.flow.flowOf(emptyList())
    }.collectAsStateWithLifecycle(initialValue = emptyList())

    val rentPayments by remember(effectiveOrgId) {
        if (effectiveOrgId != null) ServiceLocator.rentPaymentRepository.watch(effectiveOrgId)
        else kotlinx.coroutines.flow.flowOf(emptyList())
    }.collectAsStateWithLifecycle(initialValue = emptyList())

    val categoryNames = remember(categories) { categories.associate { it.id to it.name } }
    val monthTxs = remember(txs, year, month) { ReportCalc.inMonth(txs, year, month) }
    val summary = remember(monthTxs) { ReportCalc.summarize(monthTxs) }
    val trend = remember(txs, year, month) { ReportCalc.trailingTrend(txs, year, month, 6) }
    val slices = remember(monthTxs, categoryNames) {
        ReportCalc.debitByCategory(monthTxs, categoryNames)
    }
    val rentCollected = remember(rentPayments, year, month) {
        RentCalc.collected(rentPayments, RentCalc.period(year, month))
    }

    val monthLabel = remember(year, month) {
        val c = Calendar.getInstance().apply { clear(); set(year, month - 1, 1) }
        Format.monthYear(c.time)
    }
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var showAddExpense by remember { mutableStateOf(false) }
    val canAddExpense = effectiveOrgId != null && user.managesOrg(effectiveOrgId)

    fun shiftMonth(delta: Int) {
        val c = Calendar.getInstance().apply { clear(); set(year, month - 1, 1) }
        c.add(Calendar.MONTH, delta)
        year = c.get(Calendar.YEAR)
        month = c.get(Calendar.MONTH) + 1
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Reports") },
                navigationIcon = {
                    if (showBack) {
                        IconButton(onClick = { navController.popBackStack() }) {
                            Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back")
                        }
                    }
                },
                actions = {
                    if (selectedOrg != null && monthTxs.isNotEmpty()) {
                        IconButton(onClick = {
                            CsvExport.share(
                                context = context,
                                orgName = selectedOrg.name,
                                monthLabel = monthLabel,
                                txs = monthTxs,
                                categoryNames = categoryNames,
                            )
                        }) {
                            Icon(Icons.Filled.IosShare, contentDescription = "Export CSV")
                        }
                    }
                },
            )
        },
        floatingActionButton = {
            if (canAddExpense) {
                ExtendedFloatingActionButton(
                    onClick = { showAddExpense = true },
                    icon = { Icon(Icons.Filled.Add, contentDescription = null) },
                    text = { Text("Add expense") },
                )
            }
        },
    ) { padding ->
        Column(
            Modifier
                .padding(padding)
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
        ) {
            if (orgs.isEmpty()) {
                Text(
                    "No organizations to report on yet.",
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                return@Column
            }

            // Organization selector
            ExposedDropdownMenuBox(expanded = orgMenu, onExpandedChange = { orgMenu = it }) {
                OutlinedTextField(
                    value = selectedOrg?.name ?: "Select organization",
                    onValueChange = {},
                    readOnly = true,
                    label = { Text("Organization") },
                    trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = orgMenu) },
                    modifier = Modifier
                        .fillMaxWidth()
                        .menuAnchor(MenuAnchorType.PrimaryNotEditable),
                )
                ExposedDropdownMenu(orgMenu, { orgMenu = false }) {
                    orgs.forEach { org ->
                        DropdownMenuItem(
                            text = { Text(org.name) },
                            onClick = { selectedOrgId = org.id; orgMenu = false },
                        )
                    }
                }
            }

            Spacer(Modifier.height(12.dp))

            // Month selector
            Row(
                Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                IconButton(onClick = { shiftMonth(-1) }) {
                    Icon(Icons.Filled.ChevronLeft, contentDescription = "Previous month")
                }
                Text(monthLabel, style = MaterialTheme.typography.titleMedium)
                IconButton(onClick = { shiftMonth(1) }) {
                    Icon(Icons.Filled.ChevronRight, contentDescription = "Next month")
                }
            }

            Spacer(Modifier.height(8.dp))

            // Summary
            // Monthly report: rent collected vs expenses
            val otherIncome = summary.credit
            val netPosition = rentCollected + summary.credit - summary.debit
            Card(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(16.dp)) {
                    Text("Monthly report", style = MaterialTheme.typography.titleSmall)
                    Spacer(Modifier.height(8.dp))
                    NetRow("Rent collected", Format.money(rentCollected, currency), CreditGreen)
                    if (otherIncome > 0) {
                        NetRow("Other income", Format.money(otherIncome, currency), CreditGreen)
                    }
                    NetRow("Total expenses", Format.money(summary.debit, currency), DebitRed)
                    Spacer(Modifier.height(4.dp))
                    NetRow(
                        "Final expenditure",
                        Format.money(netPosition, currency),
                        MaterialTheme.colorScheme.onSurface,
                        bold = true,
                    )
                }
            }

            Spacer(Modifier.height(16.dp))

            // Trend
            Card(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(16.dp)) {
                    Row(
                        Modifier.fillMaxWidth(),
                        Arrangement.SpaceBetween,
                        Alignment.CenterVertically,
                    ) {
                        Text("Last 6 months", style = MaterialTheme.typography.titleSmall)
                        ChartLegend()
                    }
                    TrendChart(trend)
                }
            }

            Spacer(Modifier.height(16.dp))

            // Category breakdown
            Card(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(16.dp)) {
                    Text("Spending by category", style = MaterialTheme.typography.titleSmall)
                    Spacer(Modifier.height(8.dp))
                    if (slices.isEmpty()) {
                        Text(
                            "No debits this month.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    } else {
                        CategoryBars(
                            slices = slices,
                            formatAmount = { Format.money(it, currency) },
                        )
                    }
                }
            }

            Spacer(Modifier.height(24.dp))
        }
    }

    if (showAddExpense && effectiveOrgId != null) {
        AddExpenseDialog(
            currency = currency,
            monthLabel = monthLabel,
            categories = categories,
            onDismiss = { showAddExpense = false },
            onAdd = { amount, note, categoryId ->
                showAddExpense = false
                val cal = Calendar.getInstance().apply {
                    clear(); set(year, month - 1, 1, 12, 0, 0)
                }
                scope.launch {
                    ServiceLocator.transactionRepository.add(
                        effectiveOrgId,
                        ExpenseTransaction(
                            id = "",
                            type = TransactionType.DEBIT,
                            amount = amount,
                            date = cal.time,
                            createdBy = user.uid,
                            categoryId = categoryId,
                            note = note,
                        ),
                    )
                }
            },
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun AddExpenseDialog(
    currency: String,
    monthLabel: String,
    categories: List<com.orgexpense.app.data.model.ExpenseCategory>,
    onDismiss: () -> Unit,
    onAdd: (Double, String, String?) -> Unit,
) {
    var amount by remember { mutableStateOf("") }
    var note by remember { mutableStateOf("") }
    var categoryId by remember { mutableStateOf<String?>(null) }
    var categoryMenu by remember { mutableStateOf(false) }
    val categoryName = categories.firstOrNull { it.id == categoryId }?.name ?: "None"

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Add expense — $monthLabel") },
        text = {
            Column {
                OutlinedTextField(
                    value = amount,
                    onValueChange = { input -> amount = input.filter { it.isDigit() || it == '.' } },
                    label = { Text("Amount ($currency)") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    modifier = Modifier.fillMaxWidth(),
                )
                Spacer(Modifier.height(12.dp))
                OutlinedTextField(
                    value = note,
                    onValueChange = { note = it },
                    label = { Text("Description (e.g. Electricity, House rent)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                if (categories.isNotEmpty()) {
                    Spacer(Modifier.height(12.dp))
                    ExposedDropdownMenuBox(
                        expanded = categoryMenu,
                        onExpandedChange = { categoryMenu = it },
                    ) {
                        OutlinedTextField(
                            value = categoryName,
                            onValueChange = {},
                            readOnly = true,
                            label = { Text("Category") },
                            trailingIcon = {
                                ExposedDropdownMenuDefaults.TrailingIcon(expanded = categoryMenu)
                            },
                            modifier = Modifier
                                .fillMaxWidth()
                                .menuAnchor(MenuAnchorType.PrimaryNotEditable),
                        )
                        ExposedDropdownMenu(categoryMenu, { categoryMenu = false }) {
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
                }
            }
        },
        confirmButton = {
            TextButton(
                enabled = (amount.toDoubleOrNull() ?: 0.0) > 0,
                onClick = { onAdd(amount.toDouble(), note.trim(), categoryId) },
            ) { Text("Add") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    )
}

@Composable
private fun NetRow(
    label: String,
    value: String,
    color: androidx.compose.ui.graphics.Color,
    bold: Boolean = false,
) {
    Row(
        Modifier.fillMaxWidth().padding(vertical = 3.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Text(
            label,
            style = MaterialTheme.typography.bodyMedium,
            fontWeight = if (bold) FontWeight.Bold else FontWeight.Normal,
        )
        Text(
            value,
            style = MaterialTheme.typography.bodyMedium,
            color = color,
            fontWeight = if (bold) FontWeight.Bold else FontWeight.Normal,
        )
    }
}
