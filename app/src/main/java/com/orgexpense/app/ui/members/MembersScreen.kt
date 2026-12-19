package com.orgexpense.app.ui.members

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.PersonAdd
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.AssistChip
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavController
import com.orgexpense.app.ui.components.EmptyState
import com.orgexpense.app.ui.theme.appTopBarColors
import com.orgexpense.app.ui.theme.fabContainerColor
import com.orgexpense.app.ui.theme.fabContentColor
import com.orgexpense.app.data.ServiceLocator
import com.orgexpense.app.data.model.AdminAccess
import com.orgexpense.app.data.model.AppUser
import com.orgexpense.app.data.model.UserRole
import com.orgexpense.app.ui.Routes
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MembersScreen(user: AppUser, navController: NavController) {
    val scope = rememberCoroutineScope()
    val usersState by remember { ServiceLocator.userRepository.watchAllUsers() }
        .collectAsStateWithLifecycle(initialValue = null)
    val users = usersState ?: emptyList()
    val invites by remember { ServiceLocator.userRepository.watchInvites() }
        .collectAsStateWithLifecycle(initialValue = emptyList())
    val pending = invites.filter { it.isPending }
    var pendingDelete by remember { mutableStateOf<AppUser?>(null) }

    Scaffold(
        topBar = {
            androidx.compose.material3.TopAppBar(
                colors = appTopBarColors(),
                title = { Text("Members") },
                navigationIcon = {
                    IconButton(onClick = { navController.popBackStack() }) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back")
                    }
                },
            )
        },
        floatingActionButton = {
            ExtendedFloatingActionButton(
                onClick = { navController.navigate(Routes.INVITE) },
                containerColor = fabContainerColor,
                contentColor = fabContentColor,
                icon = { Icon(Icons.Filled.PersonAdd, contentDescription = null) },
                text = { Text("Add member") },
            )
        },
    ) { padding ->
        if (!user.isSiteAdmin) {
            EmptyState(
                modifier = Modifier.fillMaxSize().padding(padding),
                icon = Icons.Filled.Lock,
                title = "Members are restricted",
                message = "Only the Site Admin can manage members.",
            )
            return@Scaffold
        }
        if (usersState == null) {
            Box(Modifier.fillMaxSize().padding(padding), Alignment.Center) {
                CircularProgressIndicator()
            }
        } else LazyColumn(Modifier.padding(padding)) {
            item {
                SectionHeader("People")
            }
            items(users, key = { it.uid }) { u ->
                val isSelf = u.uid == user.uid
                ListItem(
                    headlineContent = { Text(u.displayName.ifBlank { u.email }) },
                    supportingContent = { Text(u.email) },
                    trailingContent = {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            AssistChip(onClick = {}, label = { Text(roleLabel(u)) })
                            if (!isSelf) {
                                IconButton(onClick = { pendingDelete = u }) {
                                    Icon(
                                        Icons.Filled.Delete,
                                        contentDescription = "Delete member",
                                        tint = MaterialTheme.colorScheme.error,
                                    )
                                }
                            }
                        }
                    },
                    modifier = Modifier.clickable(enabled = !isSelf) {
                        navController.navigate(Routes.memberEdit(u.uid))
                    },
                )
                HorizontalDivider()
            }

            if (pending.isNotEmpty()) {
                item { SectionHeader("Awaiting first sign-in") }
                items(pending, key = { it.id }) { inv ->
                    ListItem(
                        headlineContent = { Text(inv.email) },
                        supportingContent = { Text(inviteLabel(inv.role, inv.adminAccess)) },
                        trailingContent = {
                            IconButton(onClick = {
                                scope.launch {
                                    ServiceLocator.userRepository.deleteInvite(inv.id)
                                }
                            }) { Icon(Icons.Filled.Delete, contentDescription = "Delete invite") }
                        },
                    )
                    HorizontalDivider()
                }
            }
        }
    }

    pendingDelete?.let { target ->
        var confirmText by remember(target.uid) { mutableStateOf("") }
        val matches = confirmText.trim().equals(target.email, ignoreCase = true)
        AlertDialog(
            onDismissRequest = { pendingDelete = null },
            icon = {
                Icon(
                    Icons.Filled.Delete,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.error,
                )
            },
            title = { Text("Delete this member?") },
            text = {
                Column {
                    Text(
                        "This removes ${target.displayName.ifBlank { target.email }} and their " +
                            "authorization record. They keep their Google account but will have " +
                            "no access until you invite them again.",
                        style = MaterialTheme.typography.bodyMedium,
                    )
                    Spacer(Modifier.height(12.dp))
                    Text(
                        "Entries they already recorded are kept.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    Spacer(Modifier.height(16.dp))
                    Text(
                        "Type ${target.email} to confirm.",
                        style = MaterialTheme.typography.labelMedium,
                    )
                    Spacer(Modifier.height(6.dp))
                    OutlinedTextField(
                        value = confirmText,
                        onValueChange = { confirmText = it },
                        singleLine = true,
                        isError = confirmText.isNotEmpty() && !matches,
                        placeholder = { Text(target.email) },
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            },
            confirmButton = {
                TextButton(
                    enabled = matches,
                    colors = ButtonDefaults.textButtonColors(
                        contentColor = MaterialTheme.colorScheme.error,
                    ),
                    onClick = {
                        val victim = target
                        pendingDelete = null
                        scope.launch {
                            ServiceLocator.userRepository.deleteUser(victim.uid, victim.email)
                        }
                    },
                ) { Text("Delete member") }
            },
            dismissButton = {
                TextButton(onClick = { pendingDelete = null }) { Text("Cancel") }
            },
        )
    }
}

@Composable
private fun SectionHeader(text: String) {
    Text(
        text,
        style = MaterialTheme.typography.titleSmall,
        color = MaterialTheme.colorScheme.primary,
        modifier = Modifier.padding(start = 16.dp, top = 16.dp, bottom = 8.dp),
    )
}

private fun roleLabel(u: AppUser): String = when (u.role) {
    UserRole.SITE_ADMIN -> "Site Admin"
    UserRole.ORG_ADMIN -> if (u.adminAccess == AdminAccess.EDIT) "Org Admin · Edit" else "Org Admin · View"
    UserRole.USER -> "User"
    UserRole.UNASSIGNED -> "Unassigned"
}

private fun inviteLabel(role: UserRole, access: AdminAccess?): String = when (role) {
    UserRole.ORG_ADMIN -> if (access == AdminAccess.EDIT) "Org Admin · Edit" else "Org Admin · View"
    UserRole.USER -> "User"
    else -> role.name.lowercase()
}
