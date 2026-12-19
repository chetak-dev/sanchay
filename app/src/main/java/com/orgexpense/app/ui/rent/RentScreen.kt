package com.orgexpense.app.ui.rent

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.ChevronLeft
import androidx.compose.material.icons.filled.ChevronRight
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.GridView
import androidx.compose.material.icons.filled.History
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.AssistChip
import androidx.compose.material3.AssistChipDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavController
import com.orgexpense.app.ui.theme.appTopBarColors
import com.orgexpense.app.ui.theme.fabContainerColor
import com.orgexpense.app.ui.theme.fabContentColor
import com.orgexpense.app.ui.theme.finance
import com.orgexpense.app.ui.ensureOnline
import com.orgexpense.app.data.ServiceLocator
import com.orgexpense.app.data.model.AppUser
import com.orgexpense.app.data.model.RentPayment
import com.orgexpense.app.data.model.Tenant
import com.orgexpense.app.ui.Routes
import com.orgexpense.app.ui.util.Format
import kotlinx.coroutines.launch
import java.util.Date

private val PaidGreen: Color
    @Composable
    @ReadOnlyComposable
    get() = MaterialTheme.finance.credit

private val PendingRed: Color
    @Composable
    @ReadOnlyComposable
    get() = MaterialTheme.finance.debit

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun RentScreen(user: AppUser, orgId: String, navController: NavController) {
    val scope = rememberCoroutineScope()
    val context = LocalContext.current

    val tenantsState by remember(orgId) {
        ServiceLocator.tenantRepository.watch(orgId)
    }.collectAsStateWithLifecycle(initialValue = null)
    val tenants = tenantsState ?: emptyList()
    val txs by remember(orgId) {
        ServiceLocator.rentPaymentRepository.watch(orgId)
    }.collectAsStateWithLifecycle(initialValue = emptyList())

    val currency = "INR"
    val canManage = user.managesOrg(orgId)
    // A finalised month is read-only, so rent can't be collected or edited in it.
    val lockedPeriods by remember(orgId) {
        ServiceLocator.reportLockRepository.watchLocked(orgId)
    }.collectAsStateWithLifecycle(initialValue = emptySet())

    var period by remember { mutableStateOf(RentCalc.currentPeriod()) }
    val periodLocked = period in lockedPeriods
    val canRecord = canManage && !periodLocked
    var showAddTenant by remember { mutableStateOf(false) }
    var collectFor by remember { mutableStateOf<Tenant?>(null) }
    var editFor by remember { mutableStateOf<Tenant?>(null) }
    var showPast by remember { mutableStateOf(false) }
    var restoreFor by remember { mutableStateOf<Tenant?>(null) }

    val expected = remember(tenants, period) { RentCalc.expected(tenants, period) }
    val collected = remember(txs, period) { RentCalc.collected(txs, period) }
    val outstanding = (expected - collected).coerceAtLeast(0.0)

    // Every month from the first tenancy (or first recorded payment) through next
    // month, so fully-paid months stay reachable in the back direction.
    val navPeriods = remember(tenants, txs, period) {
        val current = RentCalc.currentPeriod()
        val next = RentCalc.shift(current, 1)
        val earliest = listOfNotNull(
            tenants.mapNotNull { it.startPeriod.ifBlank { null } }.minOrNull(),
            txs.mapNotNull { it.period.ifBlank { null } }.minOrNull(),
            period,
            // Always keep a year of history reachable, even before any data exists.
            RentCalc.shift(current, -12),
        ).min()
        val months = LinkedHashSet<String>()
        var p: String = earliest
        var guard = 0
        while (p <= next && guard < 600) {
            months.add(p)
            p = RentCalc.shift(p, 1)
            guard++
        }
        months.add(current)
        months.add(next)
        months.add(period)
        months.sorted()
    }

    Scaffold(
        topBar = {
            TopAppBar(
                colors = appTopBarColors(),
                title = { Text("Rent") },
                navigationIcon = {
                    IconButton(onClick = { navController.popBackStack() }) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back")
                    }
                },
                actions = {
                    if (canManage) {
                        IconButton(onClick = { showPast = true }) {
                            Icon(Icons.Filled.History, contentDescription = "Past tenants")
                        }
                    }
                    IconButton(onClick = { navController.navigate(Routes.rentRoll(orgId)) }) {
                        Icon(Icons.Filled.GridView, contentDescription = "Rent roll")
                    }
                },
            )
        },
        floatingActionButton = {
            if (canManage) {
                FloatingActionButton(
                    onClick = { showAddTenant = true },
                    containerColor = fabContainerColor,
                    contentColor = fabContentColor,
                ) {
                    Icon(Icons.Filled.Add, contentDescription = "Add tenant")
                }
            }
        },
    ) { padding ->
        Column(Modifier.padding(padding).fillMaxSize()) {
            // Month selector — spans every recorded month up to next month.
            val currentIdx = navPeriods.indexOf(period).let { if (it >= 0) it else navPeriods.lastIndex }
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 8.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                IconButton(
                    enabled = currentIdx > 0,
                    onClick = { period = navPeriods[currentIdx - 1] },
                ) {
                    Icon(Icons.Filled.ChevronLeft, contentDescription = "Previous month")
                }
                Text(RentCalc.label(period), style = MaterialTheme.typography.titleMedium)
                IconButton(
                    enabled = currentIdx < navPeriods.lastIndex,
                    onClick = { period = navPeriods[currentIdx + 1] },
                ) {
                    Icon(Icons.Filled.ChevronRight, contentDescription = "Next month")
                }
            }

            Card(Modifier.fillMaxWidth().padding(horizontal = 16.dp)) {
                Row(Modifier.fillMaxWidth().padding(16.dp), Arrangement.SpaceBetween) {
                    Stat("Expected", Format.money(expected, currency), MaterialTheme.colorScheme.onSurface)
                    Stat("Collected", Format.money(collected, currency), PaidGreen)
                    Stat("Outstanding", Format.money(outstanding, currency), PendingRed)
                }
            }

            if (periodLocked) {
                Text(
                    "${RentCalc.label(period)} has been finalised — rent can't be collected " +
                        "or edited until it is unlocked in Reports.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                )
            }

            Spacer(Modifier.height(8.dp))

            if (tenantsState == null) {
                Box(Modifier.fillMaxSize(), Alignment.Center) { CircularProgressIndicator() }
            } else if (tenants.isEmpty()) {
                Box(Modifier.fillMaxSize(), Alignment.Center) {
                    Text(
                        if (canManage) "No tenants yet. Tap + to add one."
                        else "No tenants yet.",
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            } else {
                LazyColumn(Modifier.fillMaxSize()) {
                    items(tenants, key = { it.id }) { tenant ->
                        val status = RentCalc.statusFor(tenant, txs, period)
                        val arrears = RentCalc.arrears(tenant, txs, period)
                        TenantRow(
                            tenant = tenant,
                            currency = currency,
                            status = status,
                            arrears = arrears,
                            canRecord = canRecord && status == RentStatus.PENDING,
                            canEdit = canRecord && status == RentStatus.PAID,
                            onClick = { navController.navigate(Routes.tenantDetail(orgId, tenant.id)) },
                            onCollect = { collectFor = tenant },
                            onEdit = { editFor = tenant },
                        )
                        HorizontalDivider()
                    }
                }
            }
        }
    }

    if (showAddTenant) {
        AddTenantDialog(
            currency = currency,
            onDismiss = { showAddTenant = false },
            onAdd = { name, rent, start ->
                showAddTenant = false
                if (ensureOnline(context)) scope.launch {
                    ServiceLocator.tenantRepository.add(orgId, name, rent, start)
                }
            },
        )
    }

    collectFor?.let { tenant ->
        CollectRentDialog(
            tenantName = tenant.name,
            periodLabel = RentCalc.label(period),
            amount = tenant.monthlyRent,
            currency = currency,
            onDismiss = { collectFor = null },
            onConfirm = { date, mode, remarks, amount ->
                collectFor = null
                if (ensureOnline(context)) scope.launch {
                    ServiceLocator.rentPaymentRepository.add(
                        orgId,
                        RentPayment(
                            id = "",
                            tenantId = tenant.id,
                            period = period,
                            amount = amount,
                            date = date,
                            createdBy = user.uid,
                            mode = mode,
                            note = remarks,
                        ),
                        user.displayName.ifBlank { user.email },
                    )
                }
            },
        )
    }

    editFor?.let { tenant ->
        val existingPayments = txs.filter { it.tenantId == tenant.id && it.period == period }
        val first = existingPayments.firstOrNull()
        val total = existingPayments.sumOf { it.amount }
        CollectRentDialog(
            tenantName = tenant.name,
            periodLabel = RentCalc.label(period),
            amount = total,
            currency = currency,
            existing = first,
            onDismiss = { editFor = null },
            onConfirm = { date, mode, remarks, amount ->
                editFor = null
                if (first != null && ensureOnline(context)) scope.launch {
                    val byName = user.displayName.ifBlank { user.email }
                    ServiceLocator.rentPaymentRepository.update(
                        orgId,
                        first.copy(amount = amount, date = date, mode = mode, note = remarks),
                        first, user.uid, byName,
                    )
                    existingPayments.drop(1).forEach {
                        ServiceLocator.rentPaymentRepository.remove(orgId, it, user.uid, byName)
                    }
                }
            },
        )
    }

    if (showPast) {
        val past by remember(orgId) {
            ServiceLocator.tenantRepository.watchPast(orgId)
        }.collectAsStateWithLifecycle(initialValue = null)
        AlertDialog(
            onDismissRequest = { showPast = false },
            title = { Text("Past tenants") },
            text = {
                val list = past
                when {
                    list == null -> Box(Modifier.fillMaxWidth(), Alignment.Center) {
                        CircularProgressIndicator()
                    }
                    list.isEmpty() -> Text(
                        "No offboarded or deleted tenants.",
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    else -> LazyColumn(Modifier.heightIn(max = 400.dp)) {
                        items(list, key = { it.id }) { t ->
                            Row(
                                Modifier.fillMaxWidth().padding(vertical = 6.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column(Modifier.weight(1f)) {
                                    Text(t.name, fontWeight = FontWeight.SemiBold)
                                    Text(
                                        when {
                                            t.deleted -> "Deleted"
                                            t.endDate != null ->
                                                "Offboarded ${Format.date(t.endDate)}"
                                            else -> "Offboarded"
                                        },
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                                TextButton(onClick = { restoreFor = t }) { Text("Restore") }
                            }
                        }
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { showPast = false }) { Text("Close") }
            },
        )
    }

    restoreFor?.let { tenant ->
        AlertDialog(
            onDismissRequest = { restoreFor = null },
            title = { Text("Restore ${tenant.name}?") },
            text = {
                Text(
                    "${tenant.name} will be back on the active rent list with their " +
                        "original start date and payment history.",
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    restoreFor = null
                    if (ensureOnline(context)) scope.launch {
                        ServiceLocator.tenantRepository.restore(orgId, tenant.id)
                    }
                }) { Text("Restore") }
            },
            dismissButton = {
                TextButton(onClick = { restoreFor = null }) { Text("Cancel") }
            },
        )
    }
}

@Composable
private fun Stat(label: String, value: String, color: Color) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Text(label, style = MaterialTheme.typography.labelSmall)
        Spacer(Modifier.height(2.dp))
        Text(value, style = MaterialTheme.typography.titleSmall, color = color, fontWeight = FontWeight.Bold)
    }
}

@Composable
private fun TenantRow(
    tenant: Tenant,
    currency: String,
    status: RentStatus,
    arrears: Double,
    canRecord: Boolean,
    canEdit: Boolean,
    onClick: () -> Unit,
    onCollect: () -> Unit,
    onEdit: () -> Unit,
) {
    Row(
        Modifier.fillMaxWidth().clickable(onClick = onClick).padding(16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(tenant.name, fontWeight = FontWeight.SemiBold)
            if (arrears > 0) {
                Text(
                    "Arrears ${Format.money(arrears, currency)}",
                    style = MaterialTheme.typography.bodySmall,
                    color = PendingRed,
                )
            }
        }
        when (status) {
            RentStatus.PAID ->
                if (canEdit) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        StatusChip("Paid", PaidGreen)
                        IconButton(onClick = onEdit) {
                            Icon(Icons.Filled.Edit, contentDescription = "Edit rent")
                        }
                    }
                } else {
                    StatusChip("Paid", PaidGreen)
                }
            RentStatus.PENDING ->
                if (canRecord) {
                    OutlinedButton(onClick = onCollect) { Text("Collect") }
                } else {
                    StatusChip("Pending", PendingRed)
                }
            RentStatus.NOT_DUE -> StatusChip("Not due", MaterialTheme.colorScheme.outline)
        }
    }
}

@Composable
private fun StatusChip(label: String, color: Color) {
    AssistChip(
        onClick = {},
        label = { Text(label) },
        colors = AssistChipDefaults.assistChipColors(labelColor = color),
    )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun AddTenantDialog(
    currency: String,
    onDismiss: () -> Unit,
    onAdd: (String, Double, Date) -> Unit,
) {
    var name by remember { mutableStateOf("") }
    var rent by remember { mutableStateOf("") }
    var startDate by remember { mutableStateOf(Date()) }
    var showDatePicker by remember { mutableStateOf(false) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("New tenant") },
        text = {
            Column {
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it },
                    label = { Text("Name") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                Spacer(Modifier.height(12.dp))
                OutlinedTextField(
                    value = rent,
                    onValueChange = { input -> rent = input.filter { it.isDigit() || it == '.' } },
                    label = { Text("Monthly rent ($currency)") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    modifier = Modifier.fillMaxWidth(),
                )
                Spacer(Modifier.height(12.dp))
                Text("Rent starts from", style = MaterialTheme.typography.labelMedium)
                OutlinedButton(
                    onClick = { showDatePicker = true },
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Icon(Icons.Filled.CalendarMonth, contentDescription = null)
                    Spacer(Modifier.width(8.dp))
                    Text(Format.date(startDate))
                }
            }
        },
        confirmButton = {
            TextButton(
                enabled = name.isNotBlank() && (rent.toDoubleOrNull() ?: 0.0) > 0,
                onClick = { onAdd(name.trim(), rent.toDouble(), startDate) },
            ) { Text("Add") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    )

    if (showDatePicker) {
        val dateState = rememberDatePickerState(initialSelectedDateMillis = startDate.time)
        DatePickerDialog(
            onDismissRequest = { showDatePicker = false },
            confirmButton = {
                TextButton(onClick = {
                    dateState.selectedDateMillis?.let { startDate = Date(it) }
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
