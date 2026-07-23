package com.orgexpense.app.ui.home

import android.content.Context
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
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Logout
import androidx.compose.material.icons.filled.AccountCircle
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Apartment
import androidx.compose.material.icons.filled.Groups
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavController
import com.orgexpense.app.ui.theme.appTopBarColors
import com.orgexpense.app.data.ServiceLocator
import com.orgexpense.app.data.SettingsStore
import com.orgexpense.app.data.model.AdminAccess
import com.orgexpense.app.data.model.AppUser
import com.orgexpense.app.data.model.Organization
import com.orgexpense.app.data.model.TransactionType
import com.orgexpense.app.ui.Routes
import com.orgexpense.app.ui.lock.canAuthenticate
import com.orgexpense.app.ui.theme.ThemeManager
import com.orgexpense.app.ui.theme.ThemeMode
import com.orgexpense.app.ui.util.Format
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HomeScreen(
    user: AppUser,
    navController: NavController,
    onSignOut: (Context) -> Unit,
) {
    val context = LocalContext.current
    val isManager = user.isSiteAdmin || user.isOrgAdmin

    val orgsFlow = remember(user.uid) {
        when {
            // Site and Org Admins can view all organizations (Org Admins edit only their assigned orgs).
            user.isSiteAdmin || user.isOrgAdmin -> ServiceLocator.organizationRepository.watchAll()
            user.orgId != null ->
                ServiceLocator.organizationRepository.watchById(user.orgId)
                    .map { org -> listOfNotNull(org) }
            else -> flowOf(emptyList())
        }
    }
    val orgs by orgsFlow.collectAsStateWithLifecycle(initialValue = null)

    var showProfile by remember { mutableStateOf(false) }
    var showSignOutConfirm by remember { mutableStateOf(false) }

    Scaffold(
        contentWindowInsets = WindowInsets(0, 0, 0, 0),
        topBar = {
            TopAppBar(
                colors = appTopBarColors(),
                title = { Text("OrgExpense") },
                actions = {
                    if (user.isSiteAdmin) {
                        IconButton(onClick = { navController.navigate(Routes.MEMBERS) }) {
                            Icon(Icons.Filled.Groups, contentDescription = "Members")
                        }
                    }
                    IconButton(onClick = { showProfile = true }) {
                        Icon(Icons.Filled.AccountCircle, contentDescription = "Profile")
                    }
                },
            )
        },
        floatingActionButton = {
            if (user.canCreateOrg) {
                FloatingActionButton(onClick = { navController.navigate(Routes.ORG_NEW) }) {
                    Icon(Icons.Filled.Add, contentDescription = "Add organization")
                }
            }
        },
    ) { padding ->
        val list = orgs
        when {
            list == null -> Box(
                Modifier.fillMaxSize().padding(padding),
                contentAlignment = Alignment.Center,
            ) { CircularProgressIndicator() }

            list.isEmpty() -> EmptyState(
                modifier = Modifier.fillMaxSize().padding(padding),
                isManager = isManager,
            )

            else -> LazyColumn(
                modifier = Modifier.fillMaxSize().padding(padding),
            ) {
                items(list, key = { it.id }) { org ->
                    OrgRow(org) { navController.navigate(Routes.orgDetail(org.id)) }
                }
            }
        }
    }

    if (showProfile) {
        ProfileDialog(
            user = user,
            onDismiss = { showProfile = false },
            onSignOut = {
                showProfile = false
                showSignOutConfirm = true
            },
        )
    }

    if (showSignOutConfirm) {
        AlertDialog(
            onDismissRequest = { showSignOutConfirm = false },
            title = { Text("Sign out?") },
            text = { Text("You'll need to sign in with Google again to continue.") },
            confirmButton = {
                TextButton(onClick = {
                    showSignOutConfirm = false
                    onSignOut(context)
                }) { Text("Sign out") }
            },
            dismissButton = {
                TextButton(onClick = { showSignOutConfirm = false }) { Text("Cancel") }
            },
        )
    }
}

@Composable
private fun ProfileDialog(
    user: AppUser,
    onDismiss: () -> Unit,
    onSignOut: () -> Unit,
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        icon = { Icon(Icons.Filled.AccountCircle, contentDescription = null) },
        title = { Text(user.displayName.ifBlank { "Signed in" }) },
        text = {
            Column {
                Text(user.email, style = MaterialTheme.typography.bodyMedium)
                Spacer(Modifier.height(8.dp))
                Text(
                    "Role: ${roleLabel(user)}",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )

                val ctx = LocalContext.current
                val settings = remember { SettingsStore(ctx) }

                Spacer(Modifier.height(16.dp))
                Text("Theme", style = MaterialTheme.typography.labelMedium)
                Spacer(Modifier.height(4.dp))
                Row {
                    ThemeMode.entries.forEachIndexed { index, mode ->
                        if (index > 0) Spacer(Modifier.width(8.dp))
                        FilterChip(
                            selected = ThemeManager.mode == mode,
                            onClick = {
                                ThemeManager.mode = mode
                                settings.themeMode = mode.wire
                            },
                            label = { Text(themeLabel(mode)) },
                        )
                    }
                }

                Spacer(Modifier.height(16.dp))
                val lockAvailable = remember { canAuthenticate(ctx) }
                var lockOn by remember { mutableStateOf(settings.biometricLockEnabled) }
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("App lock", style = MaterialTheme.typography.labelMedium)
                        Text(
                            if (lockAvailable) "Fingerprint / face / PIN to open"
                            else "Set up a device screen lock first",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    Switch(
                        checked = lockOn,
                        enabled = lockAvailable,
                        onCheckedChange = {
                            lockOn = it
                            settings.biometricLockEnabled = it
                        },
                    )
                }
            }
        },
        confirmButton = {
            TextButton(onClick = onSignOut) {
                Icon(Icons.AutoMirrored.Filled.Logout, contentDescription = null)
                Spacer(Modifier.width(8.dp))
                Text("Sign out")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Close") }
        },
    )
}

private fun roleLabel(user: AppUser): String = when {
    user.isSiteAdmin -> "Site Admin"
    user.isOrgAdmin -> if (user.adminAccess == AdminAccess.EDIT) "Org Admin · Edit" else "Org Admin · View"
    user.isUser -> "User"
    else -> "Unassigned"
}

private fun themeLabel(mode: ThemeMode): String = when (mode) {
    ThemeMode.SYSTEM -> "System"
    ThemeMode.LIGHT -> "Light"
    ThemeMode.DARK -> "Dark"
}

@Composable
private fun OrgRow(org: Organization, onClick: () -> Unit) {
    val txs by remember(org.id) {
        ServiceLocator.transactionRepository.watch(org.id)
    }.collectAsStateWithLifecycle(initialValue = null)
    ListItem(
        headlineContent = { Text(org.name) },
        supportingContent = {
            val loaded = txs
            if (loaded == null) {
                Text("Loading\u2026", style = MaterialTheme.typography.bodySmall)
            } else {
                val ledger = loaded.filter { it.monthlyKind == null }
                val balance =
                    ledger.filter { it.type == TransactionType.CREDIT }.sumOf { it.amount } -
                        ledger.filter { it.type == TransactionType.DEBIT }.sumOf { it.amount }
                Text(
                    "Balance ${Format.money(balance)}",
                    style = MaterialTheme.typography.bodySmall,
                    color = if (balance < 0) MaterialTheme.colorScheme.error
                    else MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        },
        leadingContent = { Icon(Icons.Filled.Apartment, contentDescription = null) },
        trailingContent = {
            Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null)
        },
        modifier = Modifier.fillMaxWidth().clickableRow(onClick),
    )
}

@Composable
private fun EmptyState(modifier: Modifier, isManager: Boolean) {
    Column(
        modifier = modifier.padding(32.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Icon(
            Icons.Filled.Apartment,
            contentDescription = null,
            tint = MaterialTheme.colorScheme.primary,
        )
        Text(
            if (isManager) "No organizations yet. Tap + to create one."
            else "You don't have access to any organization yet.",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

private fun Modifier.clickableRow(onClick: () -> Unit): Modifier =
    this.clickable(onClick = onClick)
