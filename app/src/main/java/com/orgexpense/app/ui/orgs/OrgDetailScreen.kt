package com.orgexpense.app.ui.orgs

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ArrowDownward
import androidx.compose.material.icons.filled.ArrowUpward
import androidx.compose.material.icons.filled.Category
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavController
import com.orgexpense.app.ui.theme.appTopBarColors
import com.orgexpense.app.data.ServiceLocator
import com.orgexpense.app.data.model.AppUser
import com.orgexpense.app.data.model.ExpenseTransaction
import com.orgexpense.app.data.model.TransactionType
import com.orgexpense.app.ui.Routes
import com.orgexpense.app.ui.util.Format
import kotlinx.coroutines.launch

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
    val categories by remember(orgId) {
        ServiceLocator.categoryRepository.watch(orgId)
    }.collectAsStateWithLifecycle(initialValue = emptyList())

    val inOrg = user.orgId == orgId
    val managesOrg = user.managesOrg(orgId)
    val canCreate = managesOrg || (user.isUser && inOrg && user.permissions.create)
    val canUpdate = managesOrg || (user.isUser && inOrg && user.permissions.update)
    val canDelete = managesOrg || (user.isUser && inOrg && user.permissions.delete)

    val categoryNames = remember(categories) { categories.associate { it.id to it.name } }
    var menuOpen by remember { mutableStateOf(false) }
    var pendingDelete by remember { mutableStateOf<ExpenseTransaction?>(null) }
    var showDeleteOrg by remember { mutableStateOf(false) }
    var query by remember { mutableStateOf("") }
    var typeFilter by remember { mutableStateOf<TransactionType?>(null) }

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
                                text = { Text("Categories") },
                                leadingIcon = { Icon(Icons.Filled.Category, null) },
                                onClick = {
                                    menuOpen = false
                                    navController.navigate(Routes.categories(orgId))
                                },
                            )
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
                FloatingActionButton(onClick = { navController.navigate(Routes.txNew(orgId)) }) {
                    Icon(Icons.Filled.Add, contentDescription = "Add transaction")
                }
            }
        },
    ) { padding ->
        val txs = transactions?.filter { it.monthlyKind == null }
        val visibleTxs = txs?.filter { tx ->
            (typeFilter == null || tx.type == typeFilter) &&
                (query.isBlank() ||
                    tx.note.contains(query, ignoreCase = true) ||
                    (tx.categoryId?.let { categoryNames[it] }
                        ?.contains(query, ignoreCase = true) == true))
        }
        Column(Modifier.padding(padding).fillMaxSize()) {
            BalanceHeader(txs.orEmpty(), currency)
            if (!txs.isNullOrEmpty()) {
                TransactionFilterBar(
                    query = query,
                    onQueryChange = { query = it },
                    typeFilter = typeFilter,
                    onTypeChange = { typeFilter = it },
                )
            }
            when {
                txs == null -> Box(Modifier.fillMaxSize(), Alignment.Center) {
                    CircularProgressIndicator()
                }
                txs.isEmpty() -> Box(Modifier.fillMaxSize(), Alignment.Center) {
                    Text(
                        "No transactions yet.",
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                visibleTxs.isNullOrEmpty() -> Box(Modifier.fillMaxSize(), Alignment.Center) {
                    Text(
                        "No matching transactions.",
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                else -> LazyColumn(Modifier.fillMaxSize()) {
                    items(visibleTxs, key = { it.id }) { tx ->
                        TransactionRow(
                            tx = tx,
                            currency = currency,
                            categoryName = tx.categoryId?.let { categoryNames[it] },
                            canUpdate = canUpdate,
                            canDelete = canDelete,
                            onEdit = { navController.navigate(Routes.txEdit(orgId, tx.id)) },
                            onDelete = { pendingDelete = tx },
                        )
                    }
                }
            }
        }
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
        AlertDialog(
            onDismissRequest = { showDeleteOrg = false },
            title = { Text("Delete organization?") },
            text = {
                Text(
                    "\"${org?.name ?: "This organization"}\" will be removed. " +
                        "Records are kept and can be recovered.",
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    showDeleteOrg = false
                    scope.launch {
                        ServiceLocator.organizationRepository.softDelete(orgId)
                        navController.popBackStack()
                    }
                }) { Text("Delete") }
            },
            dismissButton = {
                TextButton(onClick = { showDeleteOrg = false }) { Text("Cancel") }
            },
        )
    }
}

@Composable
private fun BalanceHeader(txs: List<ExpenseTransaction>, currency: String) {
    val credit = txs.filter { it.type == TransactionType.CREDIT }.sumOf { it.amount }
    val debit = txs.filter { it.type == TransactionType.DEBIT }.sumOf { it.amount }
    val balance = credit - debit
    Card(Modifier.fillMaxWidth().padding(16.dp)) {
        Column(Modifier.padding(16.dp)) {
            Text("Balance", style = MaterialTheme.typography.labelMedium)
            Text(
                Format.money(balance, currency),
                style = MaterialTheme.typography.headlineMedium,
                fontWeight = FontWeight.Bold,
            )
            Spacer(Modifier.height(12.dp))
            Row(Modifier.fillMaxWidth(), Arrangement.SpaceBetween) {
                Column {
                    Text("Credits", style = MaterialTheme.typography.labelSmall)
                    Text(Format.money(credit, currency), color = CreditColor)
                }
                Column(horizontalAlignment = Alignment.End) {
                    Text("Debits", style = MaterialTheme.typography.labelSmall)
                    Text(Format.money(debit, currency), color = DebitColor)
                }
            }
        }
    }
}

@Composable
private fun TransactionRow(
    tx: ExpenseTransaction,
    currency: String,
    categoryName: String?,
    canUpdate: Boolean,
    canDelete: Boolean,
    onEdit: () -> Unit,
    onDelete: () -> Unit,
) {
    val isCredit = tx.type == TransactionType.CREDIT
    var rowMenu by remember { mutableStateOf(false) }
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(enabled = canUpdate, onClick = onEdit)
            .padding(horizontal = 16.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(
            if (isCredit) Icons.Filled.ArrowUpward else Icons.Filled.ArrowDownward,
            contentDescription = null,
            tint = if (isCredit) CreditColor else DebitColor,
        )
        Column(Modifier.padding(start = 12.dp).weight(1f)) {
            Text(
                categoryName ?: (if (isCredit) "Credit" else "Debit"),
                fontWeight = FontWeight.SemiBold,
            )
            if (tx.note.isNotBlank()) {
                Text(tx.note, style = MaterialTheme.typography.bodySmall)
            }
            Text(
                Format.date(tx.date),
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        Text(
            (if (isCredit) "+" else "-") + Format.money(tx.amount, currency),
            color = if (isCredit) CreditColor else DebitColor,
            fontWeight = FontWeight.Bold,
        )
        if (canUpdate || canDelete) {
            IconButton(onClick = { rowMenu = true }) {
                Icon(Icons.Filled.MoreVert, contentDescription = "Options")
            }
            DropdownMenu(expanded = rowMenu, onDismissRequest = { rowMenu = false }) {
                if (canUpdate) DropdownMenuItem(
                    text = { Text("Edit") },
                    onClick = { rowMenu = false; onEdit() },
                )
                if (canDelete) DropdownMenuItem(
                    text = { Text("Delete") },
                    onClick = { rowMenu = false; onDelete() },
                )
            }
        }
    }
}

private val CreditColor = Color(0xFF1B873F)
private val DebitColor = Color(0xFFC62828)

@Composable
private fun TransactionFilterBar(
    query: String,
    onQueryChange: (String) -> Unit,
    typeFilter: TransactionType?,
    onTypeChange: (TransactionType?) -> Unit,
) {
    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp)) {
        OutlinedTextField(
            value = query,
            onValueChange = onQueryChange,
            label = { Text("Search note or category") },
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
        )
        Spacer(Modifier.height(8.dp))
        Row {
            FilterChip(
                selected = typeFilter == null,
                onClick = { onTypeChange(null) },
                label = { Text("All") },
            )
            Spacer(Modifier.width(8.dp))
            FilterChip(
                selected = typeFilter == TransactionType.DEBIT,
                onClick = { onTypeChange(TransactionType.DEBIT) },
                label = { Text("Debit") },
            )
            Spacer(Modifier.width(8.dp))
            FilterChip(
                selected = typeFilter == TransactionType.CREDIT,
                onClick = { onTypeChange(TransactionType.CREDIT) },
                label = { Text("Credit") },
            )
        }
        Spacer(Modifier.height(8.dp))
    }
}
