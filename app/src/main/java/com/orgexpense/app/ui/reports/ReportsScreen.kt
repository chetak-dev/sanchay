package com.orgexpense.app.ui.reports

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.WindowInsets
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
import androidx.compose.material3.FilterChip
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
import com.orgexpense.app.data.model.MonthlyExpenseKind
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
    // Offline monthly expenses (house rent / electricity) are kept out of the org
    // ledger and only summarized in this report.
    val ledgerTxs = remember(txs) { txs.filter { it.monthlyKind == null } }
    val monthTxs = remember(ledgerTxs, year, month) { ReportCalc.inMonth(ledgerTxs, year, month) }
    val summary = remember(monthTxs) { ReportCalc.summarize(monthTxs) }
    val trend = remember(ledgerTxs, year, month) {
        // Don't include months before July 2026 (no data exists yet).
        val count = (year * 12 + month - (2026 * 12 + 7) + 1).coerceIn(1, 6)
        ReportCalc.trailingTrend(ledgerTxs, year, month, count)
    }
    val slices = remember(monthTxs, categoryNames) {
        ReportCalc.debitByCategory(monthTxs, categoryNames)
    }
    val monthlyExtras = remember(txs, year, month) {
        ReportCalc.inMonth(txs, year, month).filter { it.monthlyKind != null }
    }
    val houseRentPaid = remember(monthlyExtras) {
        monthlyExtras.filter { it.monthlyKind == MonthlyExpenseKind.HOUSE_RENT }.sumOf { it.amount }
    }
    val elecBillPaid = remember(monthlyExtras) {
        monthlyExtras.filter { it.monthlyKind == MonthlyExpenseKind.ELEC_BILL }.sumOf { it.amount }
    }
    val rentCollected = remember(rentPayments, year, month) {
        RentCalc.collected(rentPayments, RentCalc.period(year, month))
    }
    // Trailing months (newest first), bounded so nothing before July 2026 shows.
    val overview = remember(txs, rentPayments, year, month) {
        val endPeriod = RentCalc.period(year, month)
        val count = (year * 12 + month - (2026 * 12 + 7) + 1).coerceIn(1, 6)
        RentCalc.trailingPeriods(endPeriod, count).reversed().map { p ->
            val monthAll = ReportCalc.inMonth(txs, RentCalc.yearOf(p), RentCalc.monthOf(p))
            val s = ReportCalc.summarize(monthAll)
            val rc = RentCalc.collected(rentPayments, p)
            MonthOverview(p, rc, s.debit, rc + s.credit - s.debit)
        }
    }

    val monthLabel = remember(year, month) {
        val c = Calendar.getInstance().apply { clear(); set(year, month - 1, 1) }
        Format.monthYear(c.time)
    }
    // Reports are bounded: no earlier than July 2026 and no future months.
    val periodIndex = year * 12 + month
    val minIndex = 2026 * 12 + 7
    val maxIndex = now.get(Calendar.YEAR) * 12 + (now.get(Calendar.MONTH) + 1)
    val canGoPrev = periodIndex > minIndex
    val canGoNext = periodIndex < maxIndex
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
        contentWindowInsets = WindowInsets(0, 0, 0, 0),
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
                IconButton(enabled = canGoPrev, onClick = { shiftMonth(-1) }) {
                    Icon(Icons.Filled.ChevronLeft, contentDescription = "Previous month")
                }
                Text(monthLabel, style = MaterialTheme.typography.titleMedium)
                IconButton(enabled = canGoNext, onClick = { shiftMonth(1) }) {
                    Icon(Icons.Filled.ChevronRight, contentDescription = "Next month")
                }
            }

            Spacer(Modifier.height(8.dp))

            // Summary
            // Monthly report: rent collected, expenses, and offline monthly bills
            val otherIncome = summary.credit
            val netPosition =
                rentCollected + otherIncome - summary.debit - houseRentPaid - elecBillPaid
            // The final figure is only meaningful once the offline monthly bills
            // (house rent + electricity) have been recorded for the month.
            val expensesComplete = houseRentPaid > 0 && elecBillPaid > 0
            val netColor = when {
                netPosition > 0 -> CreditGreen
                netPosition < 0 -> DebitRed
                else -> MaterialTheme.colorScheme.onSurface
            }
            Card(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(16.dp)) {
                    Text("Monthly report", style = MaterialTheme.typography.titleSmall)
                    Spacer(Modifier.height(8.dp))
                    NetRow("Total rent collected", Format.money(rentCollected, currency), CreditGreen)
                    NetRow("Total expenses", Format.money(summary.debit, currency), DebitRed)
                    NetRow("House rent paid", Format.money(houseRentPaid, currency), DebitRed)
                    NetRow("Elec bill paid", Format.money(elecBillPaid, currency), DebitRed)
                    if (otherIncome > 0) {
                        NetRow("Other income", Format.money(otherIncome, currency), CreditGreen)
                    }
                    Spacer(Modifier.height(8.dp))
                    if (expensesComplete) {
                        NetRow(
                            "Final expenditure",
                            Format.money(netPosition, currency),
                            netColor,
                            bold = true,
                        )
                    } else {
                        NetRow(
                            "Final expenditure",
                            "Not yet calculated",
                            MaterialTheme.colorScheme.onSurfaceVariant,
                            bold = true,
                        )
                    }
                }
            }

            Spacer(Modifier.height(16.dp))

            // 6-month summary table
            Card(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(16.dp)) {
                    Text("Last 6 months", style = MaterialTheme.typography.titleSmall)
                    Spacer(Modifier.height(4.dp))
                    overview.forEach { row ->
                        MonthSummaryRow(
                            label = RentCalc.label(row.period),
                            rentCollected = Format.money(row.rentCollected, currency),
                            expenses = Format.money(row.expenses, currency),
                            net = Format.money(row.net, currency),
                            netColor = when {
                                row.net > 0 -> CreditGreen
                                row.net < 0 -> DebitRed
                                else -> MaterialTheme.colorScheme.onSurface
                            },
                            onClick = {
                                year = RentCalc.yearOf(row.period)
                                month = RentCalc.monthOf(row.period)
                            },
                        )
                    }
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
                        Text("Trend", style = MaterialTheme.typography.titleSmall)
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
            onDismiss = { showAddExpense = false },
            onAdd = { kind, amount, note ->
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
                            monthlyKind = kind,
                            note = note.ifBlank {
                                if (kind == MonthlyExpenseKind.HOUSE_RENT) "House rent"
                                else "Electricity bill"
                            },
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
    onDismiss: () -> Unit,
    onAdd: (MonthlyExpenseKind, Double, String) -> Unit,
) {
    var kind by remember { mutableStateOf(MonthlyExpenseKind.HOUSE_RENT) }
    var amount by remember { mutableStateOf("") }
    var note by remember { mutableStateOf("") }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Add monthly expense — $monthLabel") },
        text = {
            Column {
                Text("Type", style = MaterialTheme.typography.labelMedium)
                Row(Modifier.padding(top = 4.dp)) {
                    FilterChip(
                        selected = kind == MonthlyExpenseKind.HOUSE_RENT,
                        onClick = { kind = MonthlyExpenseKind.HOUSE_RENT },
                        label = { Text("House rent") },
                    )
                    Spacer(Modifier.width(8.dp))
                    FilterChip(
                        selected = kind == MonthlyExpenseKind.ELEC_BILL,
                        onClick = { kind = MonthlyExpenseKind.ELEC_BILL },
                        label = { Text("Electricity bill") },
                    )
                }
                Spacer(Modifier.height(12.dp))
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
                    label = { Text("Remarks (optional)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        },
        confirmButton = {
            TextButton(
                enabled = (amount.toDoubleOrNull() ?: 0.0) > 0,
                onClick = { onAdd(kind, amount.toDouble(), note.trim()) },
            ) { Text("Add") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    )
}

private data class MonthOverview(
    val period: String,
    val rentCollected: Double,
    val expenses: Double,
    val net: Double,
)

@Composable
private fun MonthSummaryRow(
    label: String,
    rentCollected: String,
    expenses: String,
    net: String,
    netColor: androidx.compose.ui.graphics.Color,
    onClick: () -> Unit,
) {
    Row(
        Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(label, fontWeight = FontWeight.SemiBold)
            Text(
                "Collected $rentCollected · Spent $expenses",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        Text(net, color = netColor, fontWeight = FontWeight.Bold)
    }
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
