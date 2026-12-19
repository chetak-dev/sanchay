package com.orgexpense.app.ui.orgs

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.automirrored.filled.ReceiptLong
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ArrowDownward
import androidx.compose.material.icons.filled.ArrowUpward
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.ExpandLess
import androidx.compose.material.icons.filled.ExpandMore
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.SearchOff
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavController
import com.orgexpense.app.data.ServiceLocator
import com.orgexpense.app.data.model.AppUser
import com.orgexpense.app.data.model.ExpenseTransaction
import com.orgexpense.app.data.model.TransactionType
import com.orgexpense.app.ui.Routes
import com.orgexpense.app.ui.components.AmountText
import com.orgexpense.app.ui.components.BalanceHero
import com.orgexpense.app.ui.components.EmptyState
import com.orgexpense.app.ui.components.LoadingList
import com.orgexpense.app.ui.reports.ReportCalc
import com.orgexpense.app.ui.theme.MoneyLarge
import com.orgexpense.app.ui.theme.Spacing
import com.orgexpense.app.ui.theme.appTopBarColors
import com.orgexpense.app.ui.theme.fabContainerColor
import com.orgexpense.app.ui.theme.fabContentColor
import com.orgexpense.app.ui.theme.finance
import com.orgexpense.app.ui.util.Format
import kotlinx.coroutines.launch
import java.util.Calendar

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun OrgDetailScreen(user: AppUser, orgId: String, navController: NavController) {
    val scope = rememberCoroutineScope()

    val org by remember(orgId) {
        ServiceLocator.organizationRepository.watchById(orgId)
    }.collectAsStateWithLifecycle(initialValue = null)
    val transactions by remember(orgId) {
        ServiceLocator.transactionRepository.watch(orgId)
    }.collectAsStateWithLifecycle(initialValue = null)
    // Months the admin has finalised. Their entries are read-only for everyone.
    val lockedPeriods by remember(orgId) {
        ServiceLocator.reportLockRepository.watchLocked(orgId)
    }.collectAsStateWithLifecycle(initialValue = emptySet())

    val managesOrg = user.managesOrg(orgId)
    val perms = user.permissionsIn(orgId)
    val canCreate = managesOrg || perms.create
    val canUpdate = managesOrg || perms.update
    val canDelete = managesOrg || perms.delete

    var menuOpen by remember { mutableStateOf(false) }
    var pendingDelete by remember { mutableStateOf<ExpenseTransaction?>(null) }
    var selectedTx by remember { mutableStateOf<ExpenseTransaction?>(null) }
    var showDeleteOrg by remember { mutableStateOf(false) }
    var query by remember { mutableStateOf("") }
    var typeFilter by remember { mutableStateOf<TransactionType?>(null) }
    // Months the user opened/closed, relative to the default (current + previous open).
    var toggledMonths by rememberSaveable { mutableStateOf(listOf<String>()) }
    val defaultOpenMonths = remember {
        val c = Calendar.getInstance().apply { set(Calendar.DAY_OF_MONTH, 1) }
        val current = Format.monthYear(c.time)
        c.add(Calendar.MONTH, -1)
        setOf(current, Format.monthYear(c.time))
    }

    val currency = "INR"

    // Keep the home-screen widget in sync with the latest balance.
    val context = LocalContext.current
    LaunchedEffect(org, transactions) {
        val o = org
        val t = transactions?.filter { it.monthlyKind == null }
        if (o != null && t != null) {
            val bal = t.filter { it.type == TransactionType.CREDIT }.sumOf { it.amount } -
                t.filter { it.type == TransactionType.DEBIT }.sumOf { it.amount }
            com.orgexpense.app.widget.BalanceWidgetProvider.setData(
                context, o.name, Format.money(bal),
            )
        }
    }

    Scaffold(
        topBar = {
            TopAppBar(
                colors = appTopBarColors(),
                title = { Text(org?.name ?: "Organization") },
                navigationIcon = {
                    IconButton(onClick = { navController.popBackStack() }) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back")
                    }
                },
                actions = {
                    // Rent is available to Site and Org Admins (not regular users).
                    if (user.isSiteAdmin || user.isOrgAdmin) {
                        IconButton(onClick = { navController.navigate(Routes.tenants(orgId)) }) {
                            Icon(Icons.Filled.Home, contentDescription = "Rent")
                        }
                    }
                    if (managesOrg) {
                        IconButton(onClick = { menuOpen = true }) {
                            Icon(Icons.Filled.MoreVert, contentDescription = "More")
                        }
                        DropdownMenu(expanded = menuOpen, onDismissRequest = { menuOpen = false }) {
                            DropdownMenuItem(
                                text = { Text("Edit organization") },
                                leadingIcon = { Icon(Icons.Filled.Edit, null) },
                                onClick = {
                                    menuOpen = false
                                    navController.navigate(Routes.orgEdit(orgId))
                                },
                            )
                            if (user.isSiteAdmin) {
                                DropdownMenuItem(
                                    text = { Text("Delete organization") },
                                    leadingIcon = { Icon(Icons.Filled.Delete, null) },
                                    onClick = {
                                        menuOpen = false
                                        showDeleteOrg = true
                                    },
                                )
                            }
                        }
                    }
                },
            )
        },
        floatingActionButton = {
            if (canCreate) {
                ExtendedFloatingActionButton(
                    onClick = { navController.navigate(Routes.txNew(orgId)) },
                    containerColor = fabContainerColor,
                    contentColor = fabContentColor,
                    icon = { Icon(Icons.Filled.Add, contentDescription = null) },
                    text = { Text("Entry") },
                )
            }
        },
    ) { padding ->
        // Keyed on the real inputs: without this every recomposition (each keystroke
        // in search) re-filtered and re-grouped the whole ledger on the main thread.
        val txs = remember(transactions) {
            transactions?.filter { it.monthlyKind == null }
        }
        val grouped = remember(txs, query, typeFilter) {
            txs.orEmpty()
                .filter { tx ->
                    (typeFilter == null || tx.type == typeFilter) &&
                        (query.isBlank() || tx.note.contains(query, ignoreCase = true))
                }
                .sortedByDescending { it.date }
                // Newest first, bucketed by month so the ledger reads like a statement.
                .groupBy { Format.monthYear(it.date) }
        }
        // Header totals cover the whole month, regardless of search/type filter.
        val monthTotals = remember(txs) {
            txs.orEmpty().groupBy { Format.monthYear(it.date) }.mapValues { (_, list) ->
                list.filter { it.type == TransactionType.CREDIT }.sumOf { it.amount } to
                    list.filter { it.type == TransactionType.DEBIT }.sumOf { it.amount }
            }
        }
        val searching = query.isNotBlank() || typeFilter != null

        Column(Modifier.padding(padding).fillMaxSize()) {
            if (txs == null) {
                LoadingList(rows = 4)
                return@Column
            }

            val hero: @Composable () -> Unit = { LedgerHero(txs) }
            val filters: @Composable () -> Unit = {
                TransactionFilterBar(
                    query = query,
                    onQueryChange = { query = it },
                    typeFilter = typeFilter,
                    onTypeChange = { typeFilter = it },
                )
            }

            when {
                txs.isEmpty() -> {
                    hero()
                    EmptyState(
                        modifier = Modifier.fillMaxSize(),
                        icon = Icons.AutoMirrored.Filled.ReceiptLong,
                        title = "No entries yet",
                        message = "Record your first credit or debit to start the ledger.",
                        actionLabel = if (canCreate) "Add entry" else null,
                        onAction = if (canCreate) {
                            { navController.navigate(Routes.txNew(orgId)) }
                        } else {
                            null
                        },
                    )
                }

                grouped.isEmpty() -> {
                    hero()
                    filters()
                    EmptyState(
                        modifier = Modifier.fillMaxSize(),
                        icon = Icons.Filled.SearchOff,
                        title = "Nothing matches",
                        message = "Try a different search term or clear the type filter.",
                    )
                }

                else -> LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(bottom = Spacing.fabClearance),
                ) {
                    item(key = "hero") { hero() }
                    item(key = "filters") { filters() }
                    grouped.forEach { (month, entries) ->
                        val expanded = searching ||
                            ((month in defaultOpenMonths) != (month in toggledMonths))
                        val (credit, debit) = monthTotals[month] ?: (0.0 to 0.0)
                        item(key = "h:$month") {
                            MonthHeader(
                                month = month,
                                entryCount = entries.size,
                                credit = credit,
                                debit = debit,
                                currency = currency,
                                expanded = expanded,
                                collapsible = !searching,
                                onToggle = {
                                    toggledMonths = if (month in toggledMonths) {
                                        toggledMonths - month
                                    } else {
                                        toggledMonths + month
                                    }
                                },
                            )
                        }
                        if (expanded) items(entries, key = { it.id }) { tx ->
                            val locked = ReportCalc.periodOf(tx.date) in lockedPeriods
                            TransactionRow(
                                tx = tx,
                                locked = locked,
                                onClick = { selectedTx = tx },
                            )
                        }
                    }
                }
            }
        }
    }

    selectedTx?.let { tx ->
        val locked = ReportCalc.periodOf(tx.date) in lockedPeriods
        TransactionDetailSheet(
            tx = tx,
            currency = currency,
            locked = locked,
            canUpdate = canUpdate && !locked,
            canDelete = canDelete && !locked,
            onDismiss = { selectedTx = null },
            onEdit = {
                selectedTx = null
                navController.navigate(Routes.txEdit(orgId, tx.id))
            },
            onDelete = {
                selectedTx = null
                pendingDelete = tx
            },
        )
    }

    pendingDelete?.let { tx ->
        AlertDialog(
            onDismissRequest = { pendingDelete = null },
            title = { Text("Delete transaction?") },
            text = { Text("This will hide the entry. It can be recovered later.") },
            confirmButton = {
                TextButton(onClick = {
                    pendingDelete = null
                    scope.launch {
                        ServiceLocator.transactionRepository.softDelete(orgId, tx.id)
                    }
                }) { Text("Delete") }
            },
            dismissButton = {
                TextButton(onClick = { pendingDelete = null }) { Text("Cancel") }
            },
        )
    }

    if (showDeleteOrg) {
        val orgName = org?.name.orEmpty()
        var confirmText by remember { mutableStateOf("") }
        val confirmed = orgName.isNotBlank() && confirmText.trim() == orgName
        val txCount = transactions?.size ?: 0
        AlertDialog(
            onDismissRequest = { showDeleteOrg = false },
            title = { Text("Delete organization?") },
            text = {
                Column {
                    Text(
                        "This removes \"$orgName\"" +
                            (if (txCount > 0) " and hides its $txCount transaction(s)" else "") +
                            ". Records are kept and can be recovered by the Site Admin.",
                    )
                    Spacer(Modifier.height(12.dp))
                    Text(
                        "To confirm, type the organization name below.",
                        style = MaterialTheme.typography.labelMedium,
                    )
                    Spacer(Modifier.height(6.dp))
                    OutlinedTextField(
                        value = confirmText,
                        onValueChange = { confirmText = it },
                        singleLine = true,
                        isError = confirmText.isNotEmpty() && !confirmed,
                        placeholder = { Text(orgName) },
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
                        showDeleteOrg = false
                        scope.launch {
                            ServiceLocator.organizationRepository.softDelete(orgId)
                            navController.popBackStack()
                        }
                    },
                ) { Text("Delete") }
            },
            dismissButton = {
                TextButton(onClick = { showDeleteOrg = false }) { Text("Cancel") }
            },
        )
    }
}

@Composable
private fun LedgerHero(txs: List<ExpenseTransaction>) {
    val totals = remember(txs) {
        val credit = txs.filter { it.type == TransactionType.CREDIT }.sumOf { it.amount }
        val debit = txs.filter { it.type == TransactionType.DEBIT }.sumOf { it.amount }
        credit - debit
    }
    BalanceHero(
        title = "Current balance",
        balance = totals,
        caption = "${txs.size} entr${if (txs.size == 1) "y" else "ies"} recorded",
        modifier = Modifier.padding(horizontal = Spacing.screen, vertical = Spacing.md),
    )
}

@Composable
private fun MonthHeader(
    month: String,
    entryCount: Int,
    credit: Double,
    debit: Double,
    currency: String,
    expanded: Boolean,
    collapsible: Boolean,
    onToggle: () -> Unit,
) {
    val net = credit - debit
    val finance = MaterialTheme.finance
    val colors = MaterialTheme.colorScheme
    val muted = colors.onSurfaceVariant
    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .padding(
                start = Spacing.screen,
                end = Spacing.screen,
                top = Spacing.lg,
                bottom = Spacing.xs,
            ),
        shape = MaterialTheme.shapes.medium,
        color = colors.surfaceContainerHigh,
        contentColor = colors.onSurface,
    ) {
        Row(Modifier.height(IntrinsicSize.Min)) {
        Box(
            Modifier
                .width(4.dp)
                .fillMaxHeight()
                .background(colors.primary),
        )
        Column(
            Modifier
                .weight(1f)
                .clickable(enabled = collapsible, onClick = onToggle)
                .padding(horizontal = Spacing.lg, vertical = Spacing.md),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    month,
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.weight(1f),
                )
                Text(
                    "$entryCount entr${if (entryCount == 1) "y" else "ies"}",
                    style = MaterialTheme.typography.labelSmall,
                    color = muted,
                )
                if (collapsible) {
                    Icon(
                        if (expanded) Icons.Filled.ExpandLess else Icons.Filled.ExpandMore,
                        contentDescription = if (expanded) "Collapse $month" else "Expand $month",
                        tint = muted,
                        modifier = Modifier
                            .padding(start = Spacing.xs)
                            .size(20.dp),
                    )
                }
            }
            Spacer(Modifier.height(Spacing.sm))
            Row {
                MonthFigure(
                    label = "Credit",
                    value = "+" + Format.money(credit, currency),
                    color = finance.credit,
                    modifier = Modifier.weight(1f),
                )
                MonthFigure(
                    label = "Debit",
                    value = "\u2212" + Format.money(debit, currency),
                    color = finance.debit,
                    modifier = Modifier.weight(1f),
                )
                MonthFigure(
                    label = "Net",
                    value = (if (net >= 0) "+" else "\u2212") +
                        Format.money(kotlin.math.abs(net), currency),
                    color = if (net >= 0) finance.credit else finance.debit,
                    modifier = Modifier.weight(1f),
                    alignEnd = true,
                )
            }
        }
        }
    }
}

@Composable
private fun MonthFigure(
    label: String,
    value: String,
    color: androidx.compose.ui.graphics.Color,
    modifier: Modifier = Modifier,
    alignEnd: Boolean = false,
) {
    Column(
        modifier = modifier,
        horizontalAlignment = if (alignEnd) Alignment.End else Alignment.Start,
    ) {
        Text(
            label,
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Text(
            value,
            style = MaterialTheme.typography.labelMedium,
            fontWeight = FontWeight.SemiBold,
            color = color,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
private fun TransactionRow(
    tx: ExpenseTransaction,
    locked: Boolean,
    onClick: () -> Unit,
) {
    val finance = MaterialTheme.finance
    val isCredit = tx.type == TransactionType.CREDIT
    val accent = if (isCredit) finance.credit else finance.debit

    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = Spacing.screen, vertical = Spacing.xs),
        shape = MaterialTheme.shapes.medium,
        color = MaterialTheme.colorScheme.surfaceContainerLow,
    ) {
        Row(
            modifier = Modifier
                .clickable(onClick = onClick)
                .padding(horizontal = Spacing.lg, vertical = Spacing.md),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                Modifier
                    .size(40.dp)
                    .clip(CircleShape)
                    .background(accent.copy(alpha = 0.14f)),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    if (isCredit) Icons.Filled.ArrowUpward else Icons.Filled.ArrowDownward,
                    contentDescription = null,
                    tint = accent,
                    modifier = Modifier.size(18.dp),
                )
            }
            Column(
                Modifier
                    .padding(start = Spacing.md)
                    .weight(1f),
            ) {
                Text(
                    tx.note.ifBlank { if (isCredit) "Credit" else "Debit" },
                    style = MaterialTheme.typography.titleSmall,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    Format.date(tx.date),
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.outline,
                )
            }
            if (locked) {
                Icon(
                    Icons.Filled.Lock,
                    contentDescription = "Month finalised",
                    tint = MaterialTheme.colorScheme.outline,
                    modifier = Modifier
                        .padding(end = Spacing.sm)
                        .size(14.dp),
                )
            }
            AmountText(amount = tx.amount, type = tx.type)
            Icon(
                Icons.AutoMirrored.Filled.KeyboardArrowRight,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.outline,
                modifier = Modifier.padding(start = Spacing.xs),
            )
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun TransactionDetailSheet(
    tx: ExpenseTransaction,
    currency: String,
    locked: Boolean,
    canUpdate: Boolean,
    canDelete: Boolean,
    onDismiss: () -> Unit,
    onEdit: () -> Unit,
    onDelete: () -> Unit,
) {
    val finance = MaterialTheme.finance
    val isCredit = tx.type == TransactionType.CREDIT
    val accent = if (isCredit) finance.credit else finance.debit

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
    ) {
        Column(
            Modifier
                .fillMaxWidth()
                .padding(horizontal = Spacing.xl)
                .padding(bottom = Spacing.xxl),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(
                    Modifier
                        .size(48.dp)
                        .clip(CircleShape)
                        .background(accent.copy(alpha = 0.14f)),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        if (isCredit) Icons.Filled.ArrowUpward else Icons.Filled.ArrowDownward,
                        contentDescription = null,
                        tint = accent,
                        modifier = Modifier.size(22.dp),
                    )
                }
                Spacer(Modifier.width(Spacing.lg))
                Column {
                    Text(
                        if (isCredit) "Money in" else "Money out",
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    Text(
                        (if (isCredit) "+" else "\u2212") + Format.money(tx.amount, currency),
                        style = MoneyLarge,
                        color = accent,
                    )
                }
            }

            Spacer(Modifier.height(Spacing.xl))
            HorizontalDivider()

            DetailRow("Date", Format.longDate(tx.date))
            DetailRow("Details", tx.note.ifBlank { "\u2014" })

            if (locked) {
                Spacer(Modifier.height(Spacing.lg))
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(MaterialTheme.shapes.medium)
                        .background(MaterialTheme.colorScheme.surfaceContainerHigh)
                        .padding(Spacing.md),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(
                        Icons.Filled.Lock,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(18.dp),
                    )
                    Spacer(Modifier.width(Spacing.md))
                    Text(
                        "${Format.monthYear(tx.date)} has been finalised, so this entry " +
                            "can't be changed.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }

            if (canUpdate || canDelete) {
                Spacer(Modifier.height(Spacing.xl))
                Row(horizontalArrangement = Arrangement.spacedBy(Spacing.md)) {
                    if (canUpdate) {
                        Button(onClick = onEdit, modifier = Modifier.weight(1f)) {
                            Icon(Icons.Filled.Edit, contentDescription = null)
                            Spacer(Modifier.width(Spacing.sm))
                            Text("Edit")
                        }
                    }
                    if (canDelete) {
                        OutlinedButton(
                            onClick = onDelete,
                            modifier = Modifier.weight(1f),
                            colors = ButtonDefaults.outlinedButtonColors(
                                contentColor = MaterialTheme.colorScheme.error,
                            ),
                        ) {
                            Icon(Icons.Filled.Delete, contentDescription = null)
                            Spacer(Modifier.width(Spacing.sm))
                            Text("Delete")
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun DetailRow(label: String, value: String) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = Spacing.md),
    ) {
        Text(
            label,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.width(96.dp),
        )
        Text(value, style = MaterialTheme.typography.bodyMedium)
    }
    HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
}

@Composable
private fun TransactionFilterBar(
    query: String,
    onQueryChange: (String) -> Unit,
    typeFilter: TransactionType?,
    onTypeChange: (TransactionType?) -> Unit,
) {
    Column(Modifier.fillMaxWidth().padding(horizontal = Spacing.screen)) {
        OutlinedTextField(
            value = query,
            onValueChange = onQueryChange,
            placeholder = { Text("Search entries") },
            leadingIcon = { Icon(Icons.Filled.Search, contentDescription = null) },
            trailingIcon = {
                if (query.isNotEmpty()) {
                    IconButton(onClick = { onQueryChange("") }) {
                        Icon(Icons.Filled.Close, contentDescription = "Clear search")
                    }
                }
            },
            singleLine = true,
            shape = MaterialTheme.shapes.medium,
            modifier = Modifier.fillMaxWidth(),
        )
        Spacer(Modifier.height(Spacing.sm))
        Row(horizontalArrangement = Arrangement.spacedBy(Spacing.sm)) {
            FilterChip(
                selected = typeFilter == null,
                onClick = { onTypeChange(null) },
                label = { Text("All") },
            )
            FilterChip(
                selected = typeFilter == TransactionType.CREDIT,
                onClick = { onTypeChange(TransactionType.CREDIT) },
                label = { Text("Money in") },
            )
            FilterChip(
                selected = typeFilter == TransactionType.DEBIT,
                onClick = { onTypeChange(TransactionType.DEBIT) },
                label = { Text("Money out") },
            )
        }
    }
}
