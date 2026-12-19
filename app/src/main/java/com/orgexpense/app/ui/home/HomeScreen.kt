package com.orgexpense.app.ui.home

import android.content.Context
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.automirrored.filled.Logout
import androidx.compose.material.icons.filled.AccountCircle
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Apartment
import androidx.compose.material.icons.filled.BrightnessAuto
import androidx.compose.material.icons.filled.DarkMode
import androidx.compose.material.icons.filled.Groups
import androidx.compose.material.icons.filled.LightMode
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavController
import com.orgexpense.app.R
import com.orgexpense.app.data.ServiceLocator
import com.orgexpense.app.data.SettingsStore
import com.orgexpense.app.data.model.AdminAccess
import com.orgexpense.app.data.model.AppUser
import com.orgexpense.app.data.model.ExpenseTransaction
import com.orgexpense.app.data.model.Organization
import com.orgexpense.app.data.model.TransactionType
import com.orgexpense.app.ui.Routes
import com.orgexpense.app.ui.components.EmptyState
import com.orgexpense.app.ui.components.LoadingList
import com.orgexpense.app.ui.components.Monogram
import com.orgexpense.app.ui.components.SectionHeader
import com.orgexpense.app.ui.components.StatusPill
import com.orgexpense.app.ui.lock.canAuthenticate
import com.orgexpense.app.ui.theme.MoneySmall
import com.orgexpense.app.ui.theme.Spacing
import com.orgexpense.app.ui.theme.ThemeManager
import com.orgexpense.app.ui.theme.ThemeMode
import com.orgexpense.app.ui.theme.appTopBarColors
import com.orgexpense.app.ui.theme.fabContainerColor
import com.orgexpense.app.ui.theme.fabContentColor
import com.orgexpense.app.ui.theme.finance
import com.orgexpense.app.ui.util.Format
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.flowOn
import java.util.Calendar
import java.util.Date

/** Credit/debit totals for one organization. */
private data class OrgSummary(val credit: Double, val debit: Double) {
    val balance: Double get() = credit - debit
}

private fun summarize(txs: List<ExpenseTransaction>): OrgSummary {
    // monthlyKind entries belong to the report sheet, not the cash ledger.
    val ledger = txs.filter { it.monthlyKind == null }
    return OrgSummary(
        credit = ledger.filter { it.type == TransactionType.CREDIT }.sumOf { it.amount },
        debit = ledger.filter { it.type == TransactionType.DEBIT }.sumOf { it.amount },
    )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HomeScreen(
    user: AppUser,
    navController: NavController,
    onSignOut: (Context) -> Unit,
) {
    val context = LocalContext.current
    val settings = remember { SettingsStore(context) }
    val isManager = user.isSiteAdmin || user.isOrgAdmin

    val memberOrgIds = user.orgAccess.keys.sorted()
    val orgsFlow = remember(user.uid, memberOrgIds) {
        when {
            // Site and Org Admins can view all organizations (Org Admins edit only their assigned orgs).
            user.isSiteAdmin || user.isOrgAdmin -> ServiceLocator.organizationRepository.watchAll()
            user.isUser -> ServiceLocator.organizationRepository.watchByIds(memberOrgIds)
            else -> flowOf(emptyList())
        }
    }
    val orgs by orgsFlow.collectAsStateWithLifecycle(initialValue = null)

    // Balances come from running totals on the org document, so the list no
    // longer downloads every transaction just to show a few numbers. Older orgs
    // predate the counters, so backfill them once.
    val stale = orgs?.filter { it.balance == null }?.map { it.id }.orEmpty()
    LaunchedEffect(stale) {
        stale.forEach { id ->
            runCatching { ServiceLocator.transactionRepository.recomputeBalance(id) }
        }
    }

    var showProfile by remember { mutableStateOf(false) }
    var showSignOutConfirm by remember { mutableStateOf(false) }

    Scaffold(
        contentWindowInsets = WindowInsets(0, 0, 0, 0),
        topBar = {
            TopAppBar(
                colors = appTopBarColors(),
                title = { BrandTitle() },
                actions = {
                    if (user.isSiteAdmin) {
                        IconButton(onClick = { navController.navigate(Routes.MEMBERS) }) {
                            Icon(Icons.Filled.Groups, contentDescription = "Members")
                        }
                    }
                    IconButton(onClick = {
                        val next = when (ThemeManager.mode) {
                            ThemeMode.SYSTEM -> ThemeMode.LIGHT
                            ThemeMode.LIGHT -> ThemeMode.DARK
                            ThemeMode.DARK -> ThemeMode.SYSTEM
                        }
                        ThemeManager.mode = next
                        settings.themeMode = next.wire
                    }) {
                        Icon(
                            when (ThemeManager.mode) {
                                ThemeMode.SYSTEM -> Icons.Filled.BrightnessAuto
                                ThemeMode.LIGHT -> Icons.Filled.LightMode
                                ThemeMode.DARK -> Icons.Filled.DarkMode
                            },
                            contentDescription = "Theme: ${themeLabel(ThemeManager.mode)}",
                        )
                    }
                    IconButton(onClick = { showProfile = true }) {
                        Icon(Icons.Filled.AccountCircle, contentDescription = "Profile")
                    }
                },
            )
        },
        bottomBar = { Footer() },
        floatingActionButton = {
            if (user.canCreateOrg) {
                ExtendedFloatingActionButton(
                    onClick = { navController.navigate(Routes.ORG_NEW) },
                    containerColor = fabContainerColor,
                    contentColor = fabContentColor,
                    icon = { Icon(Icons.Filled.Add, contentDescription = null) },
                    text = { Text("Organization") },
                )
            }
        },
    ) { padding ->
        val list = orgs
        Box(Modifier.fillMaxSize().padding(padding)) {
            when {
                list == null -> LoadingList(rows = 3)

                list.isEmpty() -> EmptyState(
                    modifier = Modifier.fillMaxSize(),
                    icon = Icons.Filled.Apartment,
                    title = if (isManager) "No organizations yet" else "No access yet",
                    message = if (isManager) {
                        "Create your first organization to start tracking income and expenses."
                    } else {
                        "Ask your administrator to add you to an organization."
                    },
                    actionLabel = if (user.canCreateOrg) "Create organization" else null,
                    onAction = if (user.canCreateOrg) {
                        { navController.navigate(Routes.ORG_NEW) }
                    } else {
                        null
                    },
                )

                else -> LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(bottom = Spacing.fabClearance),
                ) {
                    item(key = "greeting") { GreetingBanner(user) }
                    item(key = "section") {
                        SectionHeader("Organizations") {
                            StatusPill(
                                text = list.size.toString(),
                                color = MaterialTheme.colorScheme.primary,
                            )
                        }
                    }
                    items(list, key = { it.id }) { org ->
                        OrgCard(
                            org = org,
                            onClick = { navController.navigate(Routes.orgDetail(org.id)) },
                        )
                    }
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
            text = { Text("You'll need to sign in again to continue.") },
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
                Spacer(Modifier.height(Spacing.sm))
                StatusPill(
                    text = roleLabel(user),
                    color = MaterialTheme.colorScheme.primary,
                )

                val ctx = LocalContext.current
                val settings = remember { SettingsStore(ctx) }

                Spacer(Modifier.height(Spacing.lg))
                val lockAvailable = remember { canAuthenticate(ctx) }
                var lockOn by remember { mutableStateOf(settings.biometricLockEnabled) }
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("App lock", style = MaterialTheme.typography.titleSmall)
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
                Spacer(Modifier.width(Spacing.sm))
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
    user.isOrgAdmin ->
        if (user.adminAccess == AdminAccess.EDIT) "Org Admin \u00b7 Edit" else "Org Admin \u00b7 View"
    user.isUser -> "User"
    else -> "Unassigned"
}

private fun themeLabel(mode: ThemeMode): String = when (mode) {
    ThemeMode.SYSTEM -> "System"
    ThemeMode.LIGHT -> "Light"
    ThemeMode.DARK -> "Dark"
}

@Composable
private fun BrandTitle() {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Icon(
            painter = painterResource(R.drawable.ic_logo_mark),
            contentDescription = null,
            tint = Color.Unspecified,
            modifier = Modifier.size(28.dp),
        )
        Spacer(Modifier.width(Spacing.sm))
        Text(stringResource(R.string.app_name), style = MaterialTheme.typography.titleLarge)
    }
}

@Composable
private fun GreetingBanner(user: AppUser) {
    val finance = MaterialTheme.finance
    val name = user.displayName.ifBlank { user.email.substringBefore('@') }
        .split(' ').first().replaceFirstChar { it.uppercase() }
    val hour = remember { Calendar.getInstance().get(Calendar.HOUR_OF_DAY) }
    val today = remember { Date() }

    Box(
        Modifier
            .fillMaxWidth()
            .padding(horizontal = Spacing.screen, vertical = Spacing.md)
            .clip(MaterialTheme.shapes.large)
            .background(Brush.linearGradient(listOf(finance.heroStart, finance.heroEnd)))
            .padding(Spacing.xl),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(
                    greeting(hour),
                    style = MaterialTheme.typography.labelMedium,
                    color = finance.onHeroMuted,
                )
                Text(
                    name,
                    style = MaterialTheme.typography.headlineSmall,
                    color = finance.onHero,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Spacer(Modifier.height(Spacing.sm))
                Text(
                    Format.longDate(today),
                    style = MaterialTheme.typography.bodySmall,
                    color = finance.onHeroMuted,
                )
            }
            Spacer(Modifier.width(Spacing.md))
            Box(
                Modifier
                    .size(48.dp)
                    .clip(CircleShape)
                    .background(Color.White.copy(alpha = 0.18f)),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    if (hour in 6..17) Icons.Filled.LightMode else Icons.Filled.DarkMode,
                    contentDescription = null,
                    tint = finance.onHero,
                    modifier = Modifier.size(24.dp),
                )
            }
        }
    }
}

private fun greeting(hour: Int): String = when (hour) {
    in 0..11 -> "Good morning"
    in 12..16 -> "Good afternoon"
    else -> "Good evening"
}

@Composable
private fun OrgCard(
    org: Organization,
    onClick: () -> Unit,
) {
    val finance = MaterialTheme.finance
    val balance = org.balance
    Surface(
        onClick = onClick,
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = Spacing.screen, vertical = Spacing.xs),
        shape = MaterialTheme.shapes.medium,
        color = MaterialTheme.colorScheme.surfaceContainerLow,
    ) {
        Row(
            modifier = Modifier.padding(Spacing.lg),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Monogram(label = org.name, key = org.id)
            Spacer(Modifier.width(Spacing.md))
            Column(Modifier.weight(1f)) {
                Text(
                    org.name,
                    style = MaterialTheme.typography.titleSmall,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                if (balance == null) {
                    Spacer(Modifier.height(Spacing.xs))
                    Text(
                        "Syncing\u2026",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
            Spacer(Modifier.width(Spacing.sm))
            Text(
                balance?.let { Format.money(it) } ?: "\u2014",
                style = MoneySmall,
                color = when {
                    balance == null -> MaterialTheme.colorScheme.onSurfaceVariant
                    balance > 0 -> finance.credit
                    balance < 0 -> finance.debit
                    else -> MaterialTheme.colorScheme.onSurface
                },
            )
            Icon(
                Icons.AutoMirrored.Filled.KeyboardArrowRight,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.outline,
            )
        }
    }
}

@Composable
private fun Footer() {
    Surface(color = MaterialTheme.colorScheme.background) {
        Text(
            "Made with ❤️ by ISKCON Brahmapur",
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            textAlign = TextAlign.Center,
            modifier = Modifier
                .fillMaxWidth()
                // Resolves to zero when the bottom nav bar already consumed the inset.
                .navigationBarsPadding()
                .padding(vertical = Spacing.md),
        )
    }
}
