package com.orgexpense.app.ui.members

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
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
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavController
import com.orgexpense.app.data.ServiceLocator
import com.orgexpense.app.data.model.AdminAccess
import com.orgexpense.app.data.model.AppUser
import com.orgexpense.app.data.model.UserPermissions
import com.orgexpense.app.data.model.UserRole
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun InviteScreen(user: AppUser, navController: NavController) {
    val scope = rememberCoroutineScope()
    val context = androidx.compose.ui.platform.LocalContext.current
    val orgs by remember { ServiceLocator.organizationRepository.watchAll() }
        .collectAsStateWithLifecycle(initialValue = emptyList())

    var email by remember { mutableStateOf("") }
    var role by remember { mutableStateOf(UserRole.USER) }
    var access by remember { mutableStateOf(AdminAccess.VIEW) }
    var orgId by remember { mutableStateOf<String?>(null) }
    var perms by remember { mutableStateOf(UserPermissions(create = true)) }
    var saving by remember { mutableStateOf(false) }
    var orgMenu by remember { mutableStateOf(false) }
    var adminOrgIds by remember { mutableStateOf<Set<String>>(emptySet()) }

    val orgName = orgs.firstOrNull { it.id == orgId }?.name ?: "Select organization"
    val emailValid = email.trim().contains("@")

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Invite member") },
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
            OutlinedTextField(
                value = email,
                onValueChange = { email = it },
                label = { Text("Google account email") },
                singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                modifier = Modifier.fillMaxWidth(),
            )
            Spacer(Modifier.height(16.dp))

            Text("Role")
            Row(Modifier.padding(top = 8.dp)) {
                FilterChip(role == UserRole.ORG_ADMIN, { role = UserRole.ORG_ADMIN }, { Text("Org Admin") })
                Spacer(Modifier.width(8.dp))
                FilterChip(role == UserRole.USER, { role = UserRole.USER }, { Text("User") })
            }

            if (role == UserRole.ORG_ADMIN) {
                Spacer(Modifier.height(16.dp))
                Text("Org Admin access")
                Row(Modifier.padding(top = 8.dp)) {
                    FilterChip(access == AdminAccess.VIEW, { access = AdminAccess.VIEW }, { Text("View") })
                    Spacer(Modifier.width(8.dp))
                    FilterChip(access == AdminAccess.EDIT, { access = AdminAccess.EDIT }, { Text("Edit") })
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
                    ExposedDropdownMenu(orgMenu, { orgMenu = false }) {
                        orgs.forEach { org ->
                            DropdownMenuItem(
                                text = { Text(org.name) },
                                onClick = { orgId = org.id; orgMenu = false },
                            )
                        }
                    }
                }
                Spacer(Modifier.height(8.dp))
                PermSwitch("Can create", perms.create) { perms = perms.copy(create = it) }
                PermSwitch("Can update", perms.update) { perms = perms.copy(update = it) }
                PermSwitch("Can delete", perms.delete) { perms = perms.copy(delete = it) }
            }

            Spacer(Modifier.height(24.dp))
            Button(
                onClick = {
                    if (saving || !emailValid) return@Button
                    if (role == UserRole.USER && orgId == null) return@Button
                    if (role == UserRole.ORG_ADMIN && adminOrgIds.isEmpty()) return@Button
                    saving = true
                    scope.launch {
                        try {
                            ServiceLocator.userRepository.createInvite(
                                email = email,
                                role = role,
                                adminAccess = if (role == UserRole.ORG_ADMIN) access else null,
                                adminOrgIds = if (role == UserRole.ORG_ADMIN) adminOrgIds.toList() else emptyList(),
                                orgId = if (role == UserRole.USER) orgId else null,
                                permissions = if (role == UserRole.USER) perms else UserPermissions.NONE,
                                createdBy = user.uid,
                            )
                            sendInviteEmail(context, email.trim(), role, access)
                            navController.popBackStack()
                        } finally {
                            saving = false
                        }
                    }
                },
                enabled = !saving && emailValid &&
                    !(role == UserRole.USER && orgId == null) &&
                    !(role == UserRole.ORG_ADMIN && adminOrgIds.isEmpty()),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(if (saving) "Sending…" else "Create invite")
            }
        }
    }
}

@Composable
private fun PermSwitch(label: String, checked: Boolean, onChange: (Boolean) -> Unit) {
    Row(
        Modifier.fillMaxWidth().padding(vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(label, modifier = Modifier.weight(1f))
        Switch(checked = checked, onCheckedChange = onChange)
    }
}

/** Opens the device email app with a pre-filled invitation to the invitee. */
private fun sendInviteEmail(
    context: android.content.Context,
    email: String,
    role: UserRole,
    access: AdminAccess,
) {
    val roleDesc = when (role) {
        UserRole.ORG_ADMIN ->
            if (access == AdminAccess.EDIT) "an Org Admin (edit access)" else "an Org Admin (view access)"
        UserRole.USER -> "a User"
        else -> "a member"
    }
    val subject = "You're invited to OrgExpense"
    val body = buildString {
        append("Hello,\n\n")
        append("You've been invited to OrgExpense as $roleDesc.\n\n")
        append("To get access, open the OrgExpense app and sign in with Google using ")
        append("this email address ($email).\n\n")
        append("Thanks.")
    }
    val intent = android.content.Intent(android.content.Intent.ACTION_SENDTO).apply {
        data = android.net.Uri.parse("mailto:")
        putExtra(android.content.Intent.EXTRA_EMAIL, arrayOf(email))
        putExtra(android.content.Intent.EXTRA_SUBJECT, subject)
        putExtra(android.content.Intent.EXTRA_TEXT, body)
    }
    try {
        context.startActivity(
            android.content.Intent.createChooser(intent, "Send invite email"),
        )
    } catch (_: Exception) {
        // No email app available; the invite is still recorded in the app.
    }
}
