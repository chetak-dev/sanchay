package com.orgexpense.app.ui.rent

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.PersonRemove
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SelectableDates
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
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavController
import com.orgexpense.app.ui.theme.appTopBarColors
import com.orgexpense.app.ui.theme.finance
import com.orgexpense.app.ui.ensureOnline
import com.orgexpense.app.data.ServiceLocator
import com.orgexpense.app.data.model.AppUser
import com.orgexpense.app.data.model.RentPayment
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
private val PastOrTodayDates = object : SelectableDates {
    override fun isSelectableDate(utcTimeMillis: Long): Boolean =
        utcTimeMillis <= System.currentTimeMillis()
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TenantDetailScreen(
    user: AppUser,
    orgId: String,
    tenantId: String,
    navController: NavController,
) {
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val tenants by remember(orgId) {
        ServiceLocator.tenantRepository.watch(orgId)
    }.collectAsStateWithLifecycle(initialValue = emptyList())
    val txs by remember(orgId) {
        ServiceLocator.rentPaymentRepository.watch(orgId)
    }.collectAsStateWithLifecycle(initialValue = emptyList())

    val currency = "INR"
    val tenant = tenants.firstOrNull { it.id == tenantId }
    // A finalised month is read-only, so rent can't be collected or edited in it.
    val lockedPeriods by remember(orgId) {
        ServiceLocator.reportLockRepository.watchLocked(orgId)
    }.collectAsStateWithLifecycle(initialValue = emptySet())
    val canRecord = user.managesOrg(orgId)

    val current = RentCalc.currentPeriod()
    val periods = remember(tenant, txs) {
        val start = tenant?.startPeriod
        if (start.isNullOrEmpty()) emptyList()
        else {
            val list = ArrayList<String>()
            var p = current
            var guard = 0
            while (p >= start && guard < 60) { list.add(p); p = RentCalc.shift(p, -1); guard++ }
            list
        }
    }
    val arrears = if (tenant != null) RentCalc.arrears(tenant, txs, current) else 0.0
    var showOffboard by remember { mutableStateOf(false) }
    var menuOpen by remember { mutableStateOf(false) }
    var showDelete by remember { mutableStateOf(false) }
    var collectPeriod by remember { mutableStateOf<String?>(null) }
    var editPeriod by remember { mutableStateOf<String?>(null) }

    Scaffold(
        topBar = {
            TopAppBar(
                colors = appTopBarColors(),
                title = { Text(tenant?.name ?: "Tenant") },
                navigationIcon = {
                    IconButton(onClick = { navController.popBackStack() }) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back")
                    }
                },
                actions = {
                    if (user.managesOrg(orgId) && tenant != null) {
                        IconButton(onClick = { menuOpen = true }) {
                            Icon(Icons.Filled.MoreVert, contentDescription = "More")
                        }
                        DropdownMenu(expanded = menuOpen, onDismissRequest = { menuOpen = false }) {
                            DropdownMenuItem(
                                text = { Text("Offboard tenant") },
                                leadingIcon = { Icon(Icons.Filled.PersonRemove, contentDescription = null) },
                                onClick = {
                                    menuOpen = false
                                    showOffboard = true
                                },
                            )
                            DropdownMenuItem(
                                text = { Text("Delete tenant") },
                                leadingIcon = { Icon(Icons.Filled.Delete, contentDescription = null) },
                                onClick = {
                                    menuOpen = false
                                    showDelete = true
                                },
                            )
                        }
                    }
                },
            )
        },
    ) { padding ->
        Column(Modifier.padding(padding).fillMaxSize()) {
            Card(Modifier.fillMaxWidth().padding(16.dp)) {
                Column(Modifier.padding(16.dp)) {
                    Text("Monthly rent", style = MaterialTheme.typography.labelMedium)
                    Text(
                        Format.money(tenant?.monthlyRent ?: 0.0, currency),
                        style = MaterialTheme.typography.titleLarge,
                        fontWeight = FontWeight.Bold,
                    )
                    Spacer(Modifier.height(8.dp))
                    Text(
                        "Total arrears: ${Format.money(arrears, currency)}",
                        color = if (arrears > 0) PendingRed else MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
            Text(
                "Month-by-month",
                style = MaterialTheme.typography.titleSmall,
                modifier = Modifier.padding(start = 16.dp, bottom = 4.dp),
            )
            LazyColumn(Modifier.fillMaxSize()) {
                items(periods, key = { it }) { p ->
                    val status = tenant?.let { RentCalc.statusFor(it, txs, p) }
                    val locked = p in lockedPeriods
                    val editable = canRecord && !locked
                    Row(
                        Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(RentCalc.label(p), Modifier.weight(1f))
                        if (locked) {
                            Icon(
                                Icons.Filled.Lock,
                                contentDescription = "Month finalised",
                                tint = MaterialTheme.colorScheme.outline,
                                modifier = Modifier.padding(end = 8.dp).size(14.dp),
                            )
                        }
                        when (status) {
                            RentStatus.PAID ->
                                if (editable) {
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        Text("Paid", color = PaidGreen, fontWeight = FontWeight.Bold)
                                        IconButton(onClick = { editPeriod = p }) {
                                            Icon(Icons.Filled.Edit, contentDescription = "Edit rent")
                                        }
                                    }
                                } else {
                                    Text("Paid", color = PaidGreen, fontWeight = FontWeight.Bold)
                                }
                            else -> if (editable && tenant != null) {
                                OutlinedButton(onClick = { collectPeriod = p }) { Text("Collect") }
                            } else {
                                Text("Pending", color = PendingRed)
                            }
                        }
                    }
                    HorizontalDivider()
                }
            }
        }
    }

    if (showOffboard && tenant != null) {
        var endDate by remember { mutableStateOf(Date()) }
        var showEndPicker by remember { mutableStateOf(false) }
        var confirmText by remember { mutableStateOf("") }
        val confirmed = tenant.name.isNotBlank() && confirmText.trim() == tenant.name
        AlertDialog(
            onDismissRequest = { showOffboard = false },
            title = { Text("Offboard ${tenant.name}?") },
            text = {
                Column {
                    Text(
                        "They'll be removed from the active rent list. Past payment records " +
                            "are kept, and they can be restored from Past tenants on the Rent screen.",
                    )
                    Spacer(Modifier.height(12.dp))
                    Text("Removal date", style = MaterialTheme.typography.labelMedium)
                    Text(
                        "Backdate this if the tenant left earlier.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    Spacer(Modifier.height(4.dp))
                    OutlinedButton(
                        onClick = { showEndPicker = true },
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Icon(Icons.Filled.CalendarMonth, contentDescription = null)
                        Spacer(Modifier.width(8.dp))
                        Text(Format.date(endDate))
                    }
                    Spacer(Modifier.height(12.dp))
                    Text(
                        "To confirm, type the tenant name below.",
                        style = MaterialTheme.typography.labelMedium,
                    )
                    Spacer(Modifier.height(6.dp))
                    OutlinedTextField(
                        value = confirmText,
                        onValueChange = { confirmText = it },
                        singleLine = true,
                        isError = confirmText.isNotEmpty() && !confirmed,
                        placeholder = { Text(tenant.name) },
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            },
            confirmButton = {
                TextButton(
                    enabled = confirmed,
                    colors = ButtonDefaults.textButtonColors(
                        contentColor = MaterialTheme.colorScheme.error,
                    ),
                    onClick = {
                        showOffboard = false
                        if (ensureOnline(context)) scope.launch {
                            ServiceLocator.tenantRepository.offboard(orgId, tenant.id, endDate)
                            navController.popBackStack()
                        }
                    },
                ) { Text("Offboard") }
            },
            dismissButton = {
                TextButton(onClick = { showOffboard = false }) { Text("Cancel") }
            },
        )
        if (showEndPicker) {
            val dateState = rememberDatePickerState(
                initialSelectedDateMillis = endDate.time,
                selectableDates = PastOrTodayDates,
            )
            DatePickerDialog(
                onDismissRequest = { showEndPicker = false },
                confirmButton = {
                    TextButton(onClick = {
                        dateState.selectedDateMillis?.let { endDate = Date(it) }
                        showEndPicker = false
                    }) { Text("OK") }
                },
                dismissButton = {
                    TextButton(onClick = { showEndPicker = false }) { Text("Cancel") }
                },
            ) {
                DatePicker(state = dateState)
            }
        }
    }

    if (showDelete && tenant != null) {
        var confirmText by remember { mutableStateOf("") }
        val confirmed = tenant.name.isNotBlank() && confirmText.trim() == tenant.name
        val paymentCount = txs.count { it.tenantId == tenant.id }
        AlertDialog(
            onDismissRequest = { showDelete = false },
            title = { Text("Delete ${tenant.name}?") },
            text = {
                Column {
                    Text(
                        "Only for tenants added by mistake. If the tenancy has ended, use " +
                            "Offboard instead.",
                    )
                    Spacer(Modifier.height(8.dp))
                    Text(
                        "The tenant is hidden from the rent list" +
                            (if (paymentCount > 0) {
                                ", but their $paymentCount rent payment" +
                                    "${if (paymentCount == 1) "" else "s"} stay on record"
                            } else {
                                ""
                            }) +
                            ". It can be restored from Past tenants on the Rent screen.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    Spacer(Modifier.height(12.dp))
                    Text(
                        "To confirm, type the tenant name below.",
                        style = MaterialTheme.typography.labelMedium,
                    )
                    Spacer(Modifier.height(6.dp))
                    OutlinedTextField(
                        value = confirmText,
                        onValueChange = { confirmText = it },
                        singleLine = true,
                        isError = confirmText.isNotEmpty() && !confirmed,
                        placeholder = { Text(tenant.name) },
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            },
            confirmButton = {
                TextButton(
                    enabled = confirmed,
                    colors = ButtonDefaults.textButtonColors(
                        contentColor = MaterialTheme.colorScheme.error,
                    ),
                    onClick = {
                        showDelete = false
                        if (ensureOnline(context)) scope.launch {
                            ServiceLocator.tenantRepository.softDelete(orgId, tenant.id, user.uid)
                            navController.popBackStack()
                        }
                    },
                ) { Text("Delete") }
            },
            dismissButton = {
                TextButton(onClick = { showDelete = false }) { Text("Cancel") }
            },
        )
    }

    val periodToCollect = collectPeriod
    if (periodToCollect != null && tenant != null) {
        CollectRentDialog(
            tenantName = tenant.name,
            periodLabel = RentCalc.label(periodToCollect),
            amount = tenant.monthlyRent,
            currency = currency,
            onDismiss = { collectPeriod = null },
            onConfirm = { date, mode, remarks, amount ->
                collectPeriod = null
                if (ensureOnline(context)) scope.launch {
                    ServiceLocator.rentPaymentRepository.add(
                        orgId,
                        RentPayment(
                            id = "",
                            tenantId = tenant.id,
                            period = periodToCollect,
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

    val periodToEdit = editPeriod
    if (periodToEdit != null && tenant != null) {
        val existingPayments = txs.filter { it.tenantId == tenant.id && it.period == periodToEdit }
        val first = existingPayments.firstOrNull()
        val total = existingPayments.sumOf { it.amount }
        CollectRentDialog(
            tenantName = tenant.name,
            periodLabel = RentCalc.label(periodToEdit),
            amount = total,
            currency = currency,
            existing = first,
            onDismiss = { editPeriod = null },
            onConfirm = { date, mode, remarks, amount ->
                editPeriod = null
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
}
