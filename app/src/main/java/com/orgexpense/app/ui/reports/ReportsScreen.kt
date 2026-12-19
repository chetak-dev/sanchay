package com.orgexpense.app.ui.reports

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.ExpandLess
import androidx.compose.material.icons.filled.ExpandMore
import androidx.compose.material.icons.filled.IosShare
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.LockOpen
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.HorizontalDivider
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
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavController
import com.orgexpense.app.ui.theme.appTopBarColors
import com.orgexpense.app.ui.components.LoadingList
import com.orgexpense.app.ui.ensureOnline
import com.orgexpense.app.data.ServiceLocator
import com.orgexpense.app.data.model.AppUser
import com.orgexpense.app.data.model.ExpenseTransaction
import com.orgexpense.app.data.model.MonthlyExpenseKind
import com.orgexpense.app.data.model.Tenant
import com.orgexpense.app.data.model.TransactionType
import com.orgexpense.app.ui.Routes
import com.orgexpense.app.ui.rent.RentCalc
import com.orgexpense.app.ui.util.Format
import kotlinx.coroutines.launch
import java.util.Calendar

/** In-progress add/edit of a monthly report expense (house rent / electricity). */
private data class MonthlyEdit(
    val period: String,
    val kind: MonthlyExpenseKind,
    val existing: ExpenseTransaction?,
)

/** In-progress edit of a month's total-rent override. */
private data class TotalRentEdit(
    val period: String,
    val expected: Double,
    val current: Double,
    val hasOverride: Boolean,
)

/** Earliest month reports are produced for: January 2026. */
private const val ReportFloorIndex = 2026 * 12 + 1

/** One month's computed report figures. */
private data class MonthReport(
    val period: String,
    val label: String,
    val rentExpected: Double,
    val rentTotal: Double,
    val hasOverride: Boolean,
    val expenses: Double,
    val credits: Double,
    val houseRentPaid: Double,
    val elecBillPaid: Double,
    val houseRentTx: ExpenseTransaction?,
    val elecBillTx: ExpenseTransaction?,
    val monthTxs: List<ExpenseTransaction>,
    val isLocked: Boolean,
) {
    /** What's left of the month's collection after everything paid out. */
    val finalExpenditure: Double
        get() = rentTotal - expenses - houseRentPaid - elecBillPaid
}

private fun buildMonthReport(
    year: Int,
    month: Int,
    txs: List<ExpenseTransaction>,
    tenants: List<Tenant>,
    lockedPeriods: Set<String>,
    overrides: Map<String, Double>,
): MonthReport {
    val period = RentCalc.period(year, month)
    val all = ReportCalc.inMonth(txs, year, month)
    val ledger = all.filter { it.monthlyKind == null }
    val summary = ReportCalc.summarize(ledger)
    val extras = all.filter { it.monthlyKind != null }
    val override = overrides[period]
    val expected = RentCalc.expected(tenants, period)
    val label = Calendar.getInstance().let { c ->
        c.clear(); c.set(year, month - 1, 1); Format.monthYear(c.time)
    }
    return MonthReport(
        period = period,
        label = label,
        rentExpected = expected,
        rentTotal = override ?: expected,
        hasOverride = override != null,
        expenses = summary.debit,
        credits = summary.credit,
        houseRentPaid = extras.filter { it.monthlyKind == MonthlyExpenseKind.HOUSE_RENT }
            .sumOf { it.amount },
        elecBillPaid = extras.filter { it.monthlyKind == MonthlyExpenseKind.ELEC_BILL }
            .sumOf { it.amount },
        houseRentTx = extras.firstOrNull { it.monthlyKind == MonthlyExpenseKind.HOUSE_RENT },
        elecBillTx = extras.firstOrNull { it.monthlyKind == MonthlyExpenseKind.ELEC_BILL },
        monthTxs = ledger,
        isLocked = period in lockedPeriods,
    )
}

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
    var orgMenu by remember { mutableStateOf(false) }

    val txsState by remember(effectiveOrgId) {
        if (effectiveOrgId != null) ServiceLocator.transactionRepository.watch(effectiveOrgId)
        else kotlinx.coroutines.flow.flowOf(emptyList())
    }.collectAsStateWithLifecycle(initialValue = null)
    val txs = txsState ?: emptyList()

    val tenants by remember(effectiveOrgId) {
        if (effectiveOrgId != null) ServiceLocator.tenantRepository.watch(effectiveOrgId)
        else kotlinx.coroutines.flow.flowOf(emptyList())
    }.collectAsStateWithLifecycle(initialValue = emptyList())

    val lockedPeriods by remember(effectiveOrgId) {
        if (effectiveOrgId != null) ServiceLocator.reportLockRepository.watchLocked(effectiveOrgId)
        else kotlinx.coroutines.flow.flowOf(emptySet<String>())
    }.collectAsStateWithLifecycle(initialValue = emptySet<String>())

    val overrides by remember(effectiveOrgId) {
        if (effectiveOrgId != null) ServiceLocator.reportOverrideRepository.watch(effectiveOrgId)
        else kotlinx.coroutines.flow.flowOf(emptyMap<String, Double>())
    }.collectAsStateWithLifecycle(initialValue = emptyMap<String, Double>())

    val maxIndex = now.get(Calendar.YEAR) * 12 + (now.get(Calendar.MONTH) + 1)

    // Reports start at the org's first entry, but never earlier than Jan 2026.
    val minIndex = remember(txs, maxIndex) {
        val earliest = txs.minByOrNull { it.date }?.date
        val fromData = if (earliest == null) {
            maxIndex
        } else {
            val c = Calendar.getInstance().apply { time = earliest }
            c.get(Calendar.YEAR) * 12 + c.get(Calendar.MONTH) + 1
        }
        minOf(maxOf(fromData, ReportFloorIndex), maxIndex)
    }

    val months = remember(txs, tenants, lockedPeriods, overrides, maxIndex, minIndex) {
        (maxIndex downTo minIndex).map { idx ->
            buildMonthReport(
                year = (idx - 1) / 12,
                month = ((idx - 1) % 12) + 1,
                txs = txs,
                tenants = tenants,
                lockedPeriods = lockedPeriods,
                overrides = overrides,
            )
        }
    }

    val trend = remember(txs, maxIndex, minIndex) {
        val ledger = txs.filter { it.monthlyKind == null }
        val count = (maxIndex - minIndex + 1).coerceIn(1, 6)
        ReportCalc.trailingTrend(
            ledger, now.get(Calendar.YEAR), now.get(Calendar.MONTH) + 1, count,
        )
    }

    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val canManage = effectiveOrgId != null && user.managesOrg(effectiveOrgId)
    var editing by remember { mutableStateOf<MonthlyEdit?>(null) }
    var totalRentEdit by remember { mutableStateOf<TotalRentEdit?>(null) }
    var lockConfirm by remember { mutableStateOf<String?>(null) }
    var unlockConfirm by remember { mutableStateOf<String?>(null) }
    var expandedPeriods by remember { mutableStateOf(emptySet<String>()) }

    Scaffold(
        contentWindowInsets = WindowInsets(0, 0, 0, 0),
        topBar = {
            TopAppBar(
                colors = appTopBarColors(),
                title = { Text("Reports") },
                navigationIcon = {
                    if (showBack) {
                        IconButton(onClick = { navController.popBackStack() }) {
                            Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back")
                        }
                    }
                },
            )
        },
    ) { padding ->
        if (orgs.isEmpty()) {
            Box(Modifier.padding(padding).fillMaxSize(), Alignment.Center) {
                Text(
                    "No organizations to report on yet.",
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            return@Scaffold
        }
        Column(Modifier.padding(padding).fillMaxSize()) {
            // Organization selector stays pinned while the report list scrolls.
            ExposedDropdownMenuBox(
                expanded = orgMenu,
                onExpandedChange = { orgMenu = it },
                modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 8.dp),
            ) {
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
                // Bounded so long org lists scroll instead of running under the system bars.
                ExposedDropdownMenu(
                    expanded = orgMenu,
                    onDismissRequest = { orgMenu = false },
                    modifier = Modifier.heightIn(max = 320.dp),
                ) {
                    orgs.forEach { org ->
                        DropdownMenuItem(
                            text = { Text(org.name) },
                            onClick = { selectedOrgId = org.id; orgMenu = false },
                        )
                    }
                }
            }
        LazyColumn(
            modifier = Modifier.weight(1f).fillMaxWidth(),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 16.dp),
        ) {
            item(key = "trend") {
            if (txsState == null) {
                LoadingList(rows = 2, contentPadding = PaddingValues(0.dp))
                return@item
            }
            // Trend across the last few months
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
                    if (effectiveOrgId != null) {
                        TextButton(
                            onClick = { navController.navigate(Routes.trends(effectiveOrgId)) },
                            modifier = Modifier.align(Alignment.End),
                        ) { Text("View monthly trends") }
                    }
                }
            }
            Spacer(Modifier.height(16.dp))
            }

            // One card per month, newest first.
            items(if (txsState == null) emptyList() else months, key = { it.period }) { report ->
                MonthReportCard(
                    report = report,
                    currency = currency,
                    canManage = canManage,
                    expanded = report.period in expandedPeriods,
                    onToggleExpand = {
                        expandedPeriods = if (report.period in expandedPeriods) {
                            expandedPeriods - report.period
                        } else {
                            expandedPeriods + report.period
                        }
                    },
                    onAddHouseRent = {
                        editing = MonthlyEdit(report.period, MonthlyExpenseKind.HOUSE_RENT, null)
                    },
                    onEditHouseRent = {
                        report.houseRentTx?.let {
                            editing = MonthlyEdit(report.period, MonthlyExpenseKind.HOUSE_RENT, it)
                        }
                    },
                    onAddElec = {
                        editing = MonthlyEdit(report.period, MonthlyExpenseKind.ELEC_BILL, null)
                    },
                    onEditElec = {
                        report.elecBillTx?.let {
                            editing = MonthlyEdit(report.period, MonthlyExpenseKind.ELEC_BILL, it)
                        }
                    },
                    onEditTotal = {
                        totalRentEdit = TotalRentEdit(
                            report.period, report.rentExpected, report.rentTotal, report.hasOverride,
                        )
                    },
                    onLock = { lockConfirm = report.period },
                    onUnlock = { unlockConfirm = report.period },
                    onShare = {
                        selectedOrg?.let { org ->
                            CsvExport.share(
                                context = context,
                                orgName = org.name,
                                monthLabel = report.label,
                                txs = report.monthTxs,
                            )
                        }
                    },
                )
                Spacer(Modifier.height(12.dp))
            }
        }
        }
    }

    val activeEdit = editing
    if (activeEdit != null && effectiveOrgId != null) {
        val kind = activeEdit.kind
        val y = RentCalc.yearOf(activeEdit.period)
        val m = RentCalc.monthOf(activeEdit.period)
        AddExpenseDialog(
            kind = kind,
            existing = activeEdit.existing,
            currency = currency,
            monthLabel = RentCalc.label(activeEdit.period),
            onDismiss = { editing = null },
            onSave = { amount, note ->
                editing = null
                val resolvedNote = note.ifBlank {
                    if (kind == MonthlyExpenseKind.HOUSE_RENT) "House rent" else "Electricity bill"
                }
                // Keep a single entry per kind so the reported amount is exactly
                // what was entered (not a running sum of duplicates).
                val sameKind = ReportCalc.inMonth(txs, y, m).filter { it.monthlyKind == kind }
                if (ensureOnline(context)) scope.launch {
                    if (sameKind.isEmpty()) {
                        val cal = Calendar.getInstance().apply {
                            clear(); set(y, m - 1, 1, 12, 0, 0)
                        }
                        ServiceLocator.transactionRepository.add(
                            effectiveOrgId,
                            ExpenseTransaction(
                                id = "",
                                type = TransactionType.DEBIT,
                                amount = amount,
                                date = cal.time,
                                createdBy = user.uid,
                                period = activeEdit.period,
                                monthlyKind = kind,
                                note = resolvedNote,
                            ),
                        )
                    } else {
                        ServiceLocator.transactionRepository.update(
                            effectiveOrgId,
                            sameKind.first().copy(amount = amount, note = resolvedNote),
                        )
                        sameKind.drop(1).forEach {
                            ServiceLocator.transactionRepository.softDelete(effectiveOrgId, it.id)
                        }
                    }
                }
            },
        )
    }

    val activeTotal = totalRentEdit
    if (activeTotal != null && effectiveOrgId != null) {
        TotalRentDialog(
            edit = activeTotal,
            currency = currency,
            onDismiss = { totalRentEdit = null },
            onSave = { value ->
                totalRentEdit = null
                if (ensureOnline(context)) scope.launch {
                    ServiceLocator.reportOverrideRepository.setOverride(
                        effectiveOrgId, activeTotal.period, value,
                    )
                }
            },
            onReset = {
                totalRentEdit = null
                if (ensureOnline(context)) scope.launch {
                    ServiceLocator.reportOverrideRepository.setOverride(
                        effectiveOrgId, activeTotal.period, null,
                    )
                }
            },
        )
    }

    val lockPeriod = lockConfirm
    if (lockPeriod != null && effectiveOrgId != null) {
        AlertDialog(
            onDismissRequest = { lockConfirm = null },
            title = { Text("Lock report?") },
            text = {
                Text("Once locked, ${RentCalc.label(lockPeriod)} figures can't be edited until you unlock the report.")
            },
            confirmButton = {
                TextButton(onClick = {
                    lockConfirm = null
                    if (ensureOnline(context)) scope.launch {
                        ServiceLocator.reportLockRepository.setLocked(
                            effectiveOrgId, lockPeriod, true, user.uid,
                        )
                    }
                }) { Text("Lock") }
            },
            dismissButton = {
                TextButton(onClick = { lockConfirm = null }) { Text("Cancel") }
            },
        )
    }

    val unlockPeriod = unlockConfirm
    if (unlockPeriod != null && effectiveOrgId != null) {
        AlertDialog(
            onDismissRequest = { unlockConfirm = null },
            title = { Text("Unlock report?") },
            text = { Text("Unlocking lets you edit ${RentCalc.label(unlockPeriod)} figures again.") },
            confirmButton = {
                TextButton(onClick = {
                    unlockConfirm = null
                    if (ensureOnline(context)) scope.launch {
                        ServiceLocator.reportLockRepository.setLocked(
                            effectiveOrgId, unlockPeriod, false, user.uid,
                        )
                    }
                }) { Text("Unlock") }
            },
            dismissButton = {
                TextButton(onClick = { unlockConfirm = null }) { Text("Cancel") }
            },
        )
    }
}

@Composable
private fun AddExpenseDialog(
    kind: MonthlyExpenseKind,
    existing: ExpenseTransaction?,
    currency: String,
    monthLabel: String,
    onDismiss: () -> Unit,
    onSave: (Double, String) -> Unit,
) {
    var amount by remember {
        mutableStateOf(existing?.amount?.let { a ->
            if (a % 1.0 == 0.0) a.toLong().toString() else a.toString()
        } ?: "")
    }
    var note by remember { mutableStateOf(existing?.note ?: "") }
    val typeLabel =
        if (kind == MonthlyExpenseKind.HOUSE_RENT) "house rent" else "electricity bill"
    val verb = if (existing != null) "Edit" else "Add"

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("$verb $typeLabel — $monthLabel") },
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
                    label = { Text("Remarks (optional)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        },
        confirmButton = {
            TextButton(
                enabled = (amount.toDoubleOrNull() ?: 0.0) > 0,
                onClick = { onSave(amount.toDouble(), note.trim()) },
            ) { Text(if (existing != null) "Save" else "Add") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    )
}

@Composable
private fun EditableAmountRow(
    label: String,
    amount: Double,
    currency: String,
    color: androidx.compose.ui.graphics.Color,
    editable: Boolean,
    onAdd: () -> Unit,
    onEdit: () -> Unit,
) {
    Row(
        Modifier.fillMaxWidth().padding(vertical = 3.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(label, style = MaterialTheme.typography.bodyMedium)
        if (amount <= 0.0 && editable) {
            TextButton(onClick = onAdd) {
                Icon(Icons.Filled.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(4.dp))
                Text("Add")
            }
        } else {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    Format.money(amount, currency),
                    style = MaterialTheme.typography.bodyMedium,
                    color = color,
                )
                if (amount > 0.0 && editable) {
                    Spacer(Modifier.width(4.dp))
                    IconButton(onClick = onEdit, modifier = Modifier.size(28.dp)) {
                        Icon(
                            Icons.Filled.Edit,
                            contentDescription = "Edit $label",
                            modifier = Modifier.size(18.dp),
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun LockControl(
    isLocked: Boolean,
    canManage: Boolean,
    canLock: Boolean,
    onLock: () -> Unit,
    onUnlock: () -> Unit,
) {
    if (isLocked) {
        Row(
            Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(
                    Icons.Filled.Lock,
                    contentDescription = null,
                    modifier = Modifier.size(18.dp),
                    tint = MaterialTheme.colorScheme.primary,
                )
                Spacer(Modifier.width(6.dp))
                Text("Report locked", style = MaterialTheme.typography.bodyMedium)
            }
            if (canManage) {
                TextButton(onClick = onUnlock) {
                    Icon(
                        Icons.Filled.LockOpen,
                        contentDescription = null,
                        modifier = Modifier.size(18.dp),
                    )
                    Spacer(Modifier.width(4.dp))
                    Text("Unlock")
                }
            }
        }
    } else if (canManage) {
        Button(onClick = onLock, enabled = canLock, modifier = Modifier.fillMaxWidth()) {
            Icon(Icons.Filled.Lock, contentDescription = null, modifier = Modifier.size(18.dp))
            Spacer(Modifier.width(8.dp))
            Text(if (canLock) "Lock report" else "Add all amounts to lock")
        }
    }
}

@Composable
private fun MonthReportCard(
    report: MonthReport,
    currency: String,
    canManage: Boolean,
    expanded: Boolean,
    onToggleExpand: () -> Unit,
    onAddHouseRent: () -> Unit,
    onEditHouseRent: () -> Unit,
    onAddElec: () -> Unit,
    onEditElec: () -> Unit,
    onEditTotal: () -> Unit,
    onLock: () -> Unit,
    onUnlock: () -> Unit,
    onShare: () -> Unit,
) {
    val editable = canManage && !report.isLocked
    Card(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp)) {
            Row(
                Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    report.label,
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                )
                Row(verticalAlignment = Alignment.CenterVertically) {
                    if (report.monthTxs.isNotEmpty()) {
                        IconButton(onClick = onShare, modifier = Modifier.size(32.dp)) {
                            Icon(
                                Icons.Filled.IosShare,
                                contentDescription = "Export CSV",
                                modifier = Modifier.size(18.dp),
                            )
                        }
                    }
                    IconButton(onClick = onToggleExpand, modifier = Modifier.size(32.dp)) {
                        Icon(
                            if (expanded) Icons.Filled.ExpandLess else Icons.Filled.ExpandMore,
                            contentDescription = if (expanded) "Collapse" else "Expand",
                        )
                    }
                }
            }
            Spacer(Modifier.height(4.dp))
            EditableTotalRow(
                amount = report.rentTotal,
                currency = currency,
                isOverride = report.hasOverride,
                editable = editable,
                onEdit = onEditTotal,
            )
            NetRow("Total expenses", Format.money(report.expenses, currency), DebitRed)
            EditableAmountRow(
                label = "House rent paid",
                amount = report.houseRentPaid,
                currency = currency,
                color = DebitRed,
                editable = editable,
                onAdd = onAddHouseRent,
                onEdit = onEditHouseRent,
            )
            EditableAmountRow(
                label = "Elec bill paid",
                amount = report.elecBillPaid,
                currency = currency,
                color = DebitRed,
                editable = editable,
                onAdd = onAddElec,
                onEdit = onEditElec,
            )
            Spacer(Modifier.height(8.dp))
            NetRow(
                "Final expenditure",
                Format.money(report.finalExpenditure, currency),
                if (report.finalExpenditure < 0) DebitRed else CreditGreen,
                bold = true,
            )

            if (canManage || report.isLocked) {
                Spacer(Modifier.height(12.dp))
                LockControl(
                    isLocked = report.isLocked,
                    canManage = canManage,
                    canLock = true,
                    onLock = onLock,
                    onUnlock = onUnlock,
                )
            }

            if (expanded) {
                Spacer(Modifier.height(12.dp))
                HorizontalDivider()
                Spacer(Modifier.height(12.dp))
                Text("Entries this month", style = MaterialTheme.typography.titleSmall)
                Spacer(Modifier.height(8.dp))
                if (report.monthTxs.isEmpty()) {
                    Text(
                        "No entries this month.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                } else {
                    report.monthTxs.sortedBy { it.date }.forEach { tx ->
                        val isCredit = tx.type == TransactionType.CREDIT
                        Row(
                            Modifier.fillMaxWidth().padding(vertical = 4.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                Format.date(tx.date),
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.width(84.dp),
                            )
                            Text(
                                tx.note.ifBlank { if (isCredit) "Credit" else "Debit" },
                                style = MaterialTheme.typography.bodyMedium,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f),
                            )
                            Text(
                                (if (isCredit) "+" else "\u2212") + Format.money(tx.amount, currency),
                                style = MaterialTheme.typography.bodyMedium,
                                color = if (isCredit) CreditGreen else DebitRed,
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun EditableTotalRow(
    amount: Double,
    currency: String,
    isOverride: Boolean,
    editable: Boolean,
    onEdit: () -> Unit,
) {
    Row(
        Modifier.fillMaxWidth().padding(vertical = 3.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            if (isOverride) "Total Collected (custom)" else "Total Collected",
            style = MaterialTheme.typography.bodyMedium,
        )
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                Format.money(amount, currency),
                style = MaterialTheme.typography.bodyMedium,
                color = CreditGreen,
            )
            if (editable) {
                Spacer(Modifier.width(4.dp))
                IconButton(onClick = onEdit, modifier = Modifier.size(28.dp)) {
                    Icon(
                        Icons.Filled.Edit,
                        contentDescription = "Edit total collected",
                        modifier = Modifier.size(18.dp),
                    )
                }
            }
        }
    }
}

@Composable
private fun TotalRentDialog(
    edit: TotalRentEdit,
    currency: String,
    onDismiss: () -> Unit,
    onSave: (Double) -> Unit,
    onReset: () -> Unit,
) {
    var amount by remember {
        mutableStateOf(
            if (edit.current % 1.0 == 0.0) edit.current.toLong().toString()
            else edit.current.toString()
        )
    }
    val parsed = amount.toDoubleOrNull() ?: 0.0
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Total Collected — ${RentCalc.label(edit.period)}") },
        text = {
            Column {
                Text(
                    "Default (all active tenants): ${Format.money(edit.expected, currency)}",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Spacer(Modifier.height(12.dp))
                OutlinedTextField(
                    value = amount,
                    onValueChange = { input -> amount = input.filter { it.isDigit() || it == '.' } },
                    label = { Text("Amount ($currency)") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        },
        confirmButton = {
            TextButton(enabled = parsed > 0, onClick = { onSave(parsed) }) { Text("Save") }
        },
        dismissButton = {
            Row {
                if (edit.hasOverride) {
                    TextButton(onClick = onReset) { Text("Reset") }
                    Spacer(Modifier.width(4.dp))
                }
                TextButton(onClick = onDismiss) { Text("Cancel") }
            }
        },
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
