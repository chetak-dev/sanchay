package com.orgexpense.app.ui.members

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MenuAnchorType
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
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
import com.orgexpense.app.ui.theme.appTopBarColors
import com.orgexpense.app.data.ServiceLocator
import com.orgexpense.app.data.model.AdminAccess
import com.orgexpense.app.data.model.UserPermissions
import com.orgexpense.app.data.model.UserRole
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MemberEditScreen(uid: String, navController: NavController) {
    val scope = rememberCoroutineScope()
    val orgs by remember { ServiceLocator.organizationRepository.watchAll() }
        .collectAsStateWithLifecycle(initialValue = emptyList())

    var email by remember { mutableStateOf("") }
    var role by remember { mutableStateOf(UserRole.UNASSIGNED) }
    var access by remember { mutableStateOf(AdminAccess.VIEW) }
    var orgId by remember { mutableStateOf<String?>(null) }
    var perms by remember { mutableStateOf(UserPermissions.NONE) }
    var disabled by remember { mutableStateOf(false) }
    var loaded by remember { mutableStateOf(false) }
    var saving by remember { mutableStateOf(false) }
    var orgMenu by remember { mutableStateOf(false) }
    var adminOrgIds by remember { mutableStateOf<Set<String>>(emptySet()) }

    LaunchedEffect(uid) {
        val u = ServiceLocator.userRepository.watch(uid).first()
        if (u != null) {
            email = u.email
            role = u.role
            access = u.adminAccess ?: AdminAccess.VIEW
            orgId = u.orgId
            perms = u.permissions
            disabled = u.disabled
            adminOrgIds = u.adminOrgIds.toSet()
        }
        loaded = true
    }

    val orgName = orgs.firstOrNull { it.id == orgId }?.name ?: "Select organization"

    Scaffold(
        topBar = {
            TopAppBar(
                colors = appTopBarColors(),
                title = { Text("Edit access") },
                navigationIcon = {
                    IconButton(onClick = { navController.popBackStack() }) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back")
                    }
                },
            )
        },
    ) { padding ->
        Column(
            Modifier
                .padding(padding)
                .padding(20.dp)
                .verticalScroll(rememberScrollState()),
        ) {
            if (email.isNotBlank()) {
                Text(email, style = androidx.compose.material3.MaterialTheme.typography.titleMedium)
                Spacer(Modifier.height(16.dp))
            }

            Text("Role")
            Row(Modifier.padding(top = 8.dp)) {
                RoleChip("Unassigned", role == UserRole.UNASSIGNED) { role = UserRole.UNASSIGNED }
                Spacer(Modifier.width(8.dp))
                RoleChip("Org Admin", role == UserRole.ORG_ADMIN) { role = UserRole.ORG_ADMIN }
                Spacer(Modifier.width(8.dp))
                RoleChip("User", role == UserRole.USER) { role = UserRole.USER }
            }

            if (role == UserRole.ORG_ADMIN) {
                Spacer(Modifier.height(16.dp))
                Text("Admin access")
                Row(Modifier.padding(top = 8.dp)) {
                    RoleChip("View", access == AdminAccess.VIEW) { access = AdminAccess.VIEW }
                    Spacer(Modifier.width(8.dp))
                    RoleChip("Edit", access == AdminAccess.EDIT) { access = AdminAccess.EDIT }
                }
                Spacer(Modifier.height(16.dp))
                Text("Organizations this admin manages")
                orgs.forEach { org ->
                    Row(
                        Modifier.fillMaxWidth().padding(vertical = 2.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Checkbox(
                            checked = org.id in adminOrgIds,
                            onCheckedChange = { checked ->
                                adminOrgIds = if (checked) adminOrgIds + org.id
                                else adminOrgIds - org.id
                            },
                        )
                        Text(org.name)
                    }
                }
            }

            if (role == UserRole.USER) {
                Spacer(Modifier.height(16.dp))
                ExposedDropdownMenuBox(expanded = orgMenu, onExpandedChange = { orgMenu = it }) {
                    OutlinedTextField(
                        value = orgName,
                        onValueChange = {},
                        readOnly = true,
                        label = { Text("Organization") },
                        trailingIcon = {
                            ExposedDropdownMenuDefaults.TrailingIcon(expanded = orgMenu)
                        },
                        modifier = Modifier
                            .fillMaxWidth()
                            .menuAnchor(MenuAnchorType.PrimaryNotEditable),
                    )
                    ExposedDropdownMenu(
                        expanded = orgMenu,
                        onDismissRequest = { orgMenu = false },
                    ) {
                        orgs.forEach { org ->
                            DropdownMenuItem(
                                text = { Text(org.name) },
                                onClick = { orgId = org.id; orgMenu = false },
                            )
                        }
                    }
                }
                Spacer(Modifier.height(8.dp))
                PermRow("Can create", perms.create) { perms = perms.copy(create = it) }
                PermRow("Can update", perms.update) { perms = perms.copy(update = it) }
                PermRow("Can delete", perms.delete) { perms = perms.copy(delete = it) }
            }

            Spacer(Modifier.height(16.dp))
            PermRow("Account disabled", disabled) { disabled = it }

            Spacer(Modifier.height(24.dp))
            Button(
                onClick = {
                    if (saving) return@Button
                    if (role == UserRole.USER && orgId == null) return@Button
                    if (role == UserRole.ORG_ADMIN && adminOrgIds.isEmpty()) return@Button
                    saving = true
                    scope.launch {
                        try {
                            val repo = ServiceLocator.userRepository
                            when (role) {
                                UserRole.ORG_ADMIN -> repo.assignAdmin(uid, access, adminOrgIds.toList())
                                UserRole.USER -> repo.assignUser(uid, orgId!!, perms)
                                else -> repo.setUnassigned(uid)
                            }
                            repo.setDisabled(uid, disabled)
                            navController.popBackStack()
                        } finally {
                            saving = false
                        }
                    }
                },
                enabled = loaded && !saving &&
                    !(role == UserRole.USER && orgId == null) &&
                    !(role == UserRole.ORG_ADMIN && adminOrgIds.isEmpty()),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(if (saving) "Saving…" else "Save")
            }
        }
    }
}

@Composable
private fun RoleChip(label: String, selected: Boolean, onClick: () -> Unit) {
    FilterChip(selected = selected, onClick = onClick, label = { Text(label) })
}

@Composable
private fun PermRow(label: String, checked: Boolean, onChange: (Boolean) -> Unit) {
    Row(
        Modifier.fillMaxWidth().padding(vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(label, modifier = Modifier.weight(1f))
        Switch(checked = checked, onCheckedChange = onChange)
    }
}
