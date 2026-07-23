package com.orgexpense.app.ui.members

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.PersonAdd
import androidx.compose.material3.AssistChip
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavController
import com.orgexpense.app.ui.theme.appTopBarColors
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
                icon = { Icon(Icons.Filled.PersonAdd, contentDescription = null) },
                text = { Text("Add member") },
            )
        },
    ) { padding ->
        if (usersState == null) {
            Box(Modifier.fillMaxSize().padding(padding), Alignment.Center) {
                CircularProgressIndicator()
            }
        } else LazyColumn(Modifier.padding(padding)) {
            item {
                SectionHeader("People")
            }
            items(users, key = { it.uid }) { u ->
                ListItem(
                    headlineContent = { Text(u.displayName.ifBlank { u.email }) },
                    supportingContent = { Text(u.email) },
                    trailingContent = { AssistChip(onClick = {}, label = { Text(roleLabel(u)) }) },
                    modifier = Modifier.clickable(enabled = u.uid != user.uid) {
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
