package com.orgexpense.app.ui.members

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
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
import com.orgexpense.app.ui.theme.appTopBarColors
import com.orgexpense.app.ui.components.EmptyState
import com.orgexpense.app.data.ServiceLocator
import com.orgexpense.app.data.model.AdminAccess
import com.orgexpense.app.data.model.AppUser
import com.orgexpense.app.data.model.UserPermissions
import com.orgexpense.app.data.model.UserRole
import kotlinx.coroutines.launch

/** Deliberately simple: one @, a dot in the domain, no spaces. */
private val EmailPattern = Regex("^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$")

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun InviteScreen(user: AppUser, navController: NavController) {
    val scope = rememberCoroutineScope()
    val orgs by remember { ServiceLocator.organizationRepository.watchAll() }
        .collectAsStateWithLifecycle(initialValue = emptyList())

    var email by remember { mutableStateOf("") }
    var role by remember { mutableStateOf(UserRole.USER) }
    var access by remember { mutableStateOf(AdminAccess.VIEW) }
    var orgAccess by remember { mutableStateOf<Map<String, UserPermissions>>(emptyMap()) }
    var saving by remember { mutableStateOf(false) }
    var adminOrgIds by remember { mutableStateOf<Set<String>>(emptySet()) }

    val trimmedEmail = email.trim()
    val emailValid = EmailPattern.matches(trimmedEmail)
    // Only complain once they have typed something worth judging.
    val showEmailError = trimmedEmail.isNotEmpty() && !emailValid

    Scaffold(
        topBar = {
            TopAppBar(
                colors = appTopBarColors(),
                title = { Text("Add member") },
                navigationIcon = {
                    IconButton(onClick = { navController.popBackStack() }) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back")
                    }
                },
            )
        },
    ) { padding ->
        if (!user.isSiteAdmin) {
            EmptyState(
                modifier = Modifier.fillMaxSize().padding(padding),
                icon = Icons.Filled.Lock,
                title = "Members are restricted",
                message = "Only the Site Admin can invite members.",
            )
            return@Scaffold
        }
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
                isError = showEmailError,
                supportingText = {
                    Text(
                        if (showEmailError) "Enter a complete email, like name@gmail.com"
                        else "They must sign in with this exact Google account",
                    )
                },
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
                OrgAccessEditor(orgs = orgs, access = orgAccess, onChange = { orgAccess = it })
            }

            Spacer(Modifier.height(24.dp))
            Button(
                onClick = {
                    if (saving || !emailValid) return@Button
                    if (role == UserRole.USER && orgAccess.isEmpty()) return@Button
                    if (role == UserRole.ORG_ADMIN && adminOrgIds.isEmpty()) return@Button
                    saving = true
                    scope.launch {
                        try {
                            ServiceLocator.userRepository.createInvite(
                                email = email,
                                role = role,
                                adminAccess = if (role == UserRole.ORG_ADMIN) access else null,
                                adminOrgIds = if (role == UserRole.ORG_ADMIN) adminOrgIds.toList() else emptyList(),
                                orgAccess = if (role == UserRole.USER) orgAccess else emptyMap(),
                                createdBy = user.uid,
                            )
                            navController.popBackStack()
                        } finally {
                            saving = false
                        }
                    }
                },
                enabled = !saving && emailValid &&
                    !(role == UserRole.USER && orgAccess.isEmpty()) &&
                    !(role == UserRole.ORG_ADMIN && adminOrgIds.isEmpty()),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(if (saving) "Adding\u2026" else "Add member")
            }
        }
    }
}
