package com.orgexpense.app.ui.orgs

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.navigation.NavController
import com.orgexpense.app.ui.theme.appTopBarColors
import com.orgexpense.app.ui.ensureOnline
import com.orgexpense.app.data.ServiceLocator
import com.orgexpense.app.data.model.AppUser
import kotlinx.coroutines.flow.firstOrNull
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun OrgFormScreen(user: AppUser, orgId: String?, navController: NavController) {
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val isEdit = orgId != null

    var name by remember { mutableStateOf("") }
    var saving by remember { mutableStateOf(false) }
    var loaded by remember { mutableStateOf(!isEdit) }

    LaunchedEffect(orgId) {
        if (orgId != null) {
            // Editing is manager-only; the rules reject it anyway, so fail loudly here.
            if (!user.managesOrg(orgId)) {
                navController.popBackStack()
                return@LaunchedEffect
            }
            val org = ServiceLocator.organizationRepository.watchById(orgId).firstOrNull()
            if (org != null) {
                name = org.name
            }
            loaded = true
        }
    }

    Scaffold(
        topBar = {
            TopAppBar(
                colors = appTopBarColors(),
                title = { Text(if (isEdit) "Edit organization" else "New organization") },
                navigationIcon = {
                    IconButton(onClick = { navController.popBackStack() }) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back")
                    }
                },
            )
        },
    ) { padding ->
        Column(
            modifier = Modifier
                .padding(padding)
                .padding(20.dp)
                .verticalScroll(rememberScrollState()),
        ) {
            OutlinedTextField(
                value = name,
                onValueChange = { name = it },
                label = { Text("Organization name") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
                keyboardOptions = KeyboardOptions(
                    capitalization = KeyboardCapitalization.Words,
                    imeAction = ImeAction.Next,
                ),
            )
            Spacer(Modifier.height(24.dp))
            Button(
                onClick = {
                    if (name.isBlank() || saving) return@Button
                    if (!ensureOnline(context)) return@Button
                    saving = true
                    scope.launch {
                        try {
                            val repo = ServiceLocator.organizationRepository
                            if (orgId == null) {
                                repo.create(name, user.uid)
                            } else {
                                repo.update(orgId, name)
                            }
                            navController.popBackStack()
                        } finally {
                            saving = false
                        }
                    }
                },
                enabled = loaded && name.isNotBlank() && !saving,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(if (saving) "Saving…" else "Save")
            }
        }
    }
}
