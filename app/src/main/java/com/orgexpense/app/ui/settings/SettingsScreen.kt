package com.orgexpense.app.ui.settings

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.navigation.NavController
import com.orgexpense.app.data.SettingsStore
import com.orgexpense.app.ui.lock.canAuthenticate
import com.orgexpense.app.ui.theme.ThemeManager
import com.orgexpense.app.ui.theme.ThemeMode

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SettingsScreen(navController: NavController) {
    val context = LocalContext.current
    val settings = remember { SettingsStore(context) }
    val available = remember { canAuthenticate(context) }
    var lockEnabled by remember { mutableStateOf(settings.biometricLockEnabled) }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Settings") },
                navigationIcon = {
                    IconButton(onClick = { navController.popBackStack() }) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back")
                    }
                },
            )
        },
    ) { padding ->
        Column(Modifier.padding(padding)) {
            var themeMode by remember { mutableStateOf(ThemeManager.mode) }
            Text(
                "Appearance",
                style = MaterialTheme.typography.titleSmall,
                color = MaterialTheme.colorScheme.primary,
                modifier = Modifier.padding(start = 16.dp, top = 16.dp, bottom = 4.dp),
            )
            Row(Modifier.padding(horizontal = 16.dp, vertical = 4.dp)) {
                ThemeChip("System", themeMode == ThemeMode.SYSTEM) {
                    themeMode = ThemeMode.SYSTEM
                    ThemeManager.mode = ThemeMode.SYSTEM
                    settings.themeMode = ThemeMode.SYSTEM.wire
                }
                Spacer(Modifier.width(8.dp))
                ThemeChip("Light", themeMode == ThemeMode.LIGHT) {
                    themeMode = ThemeMode.LIGHT
                    ThemeManager.mode = ThemeMode.LIGHT
                    settings.themeMode = ThemeMode.LIGHT.wire
                }
                Spacer(Modifier.width(8.dp))
                ThemeChip("Dark", themeMode == ThemeMode.DARK) {
                    themeMode = ThemeMode.DARK
                    ThemeManager.mode = ThemeMode.DARK
                    settings.themeMode = ThemeMode.DARK.wire
                }
            }

            Text(
                "Security",
                style = MaterialTheme.typography.titleSmall,
                color = MaterialTheme.colorScheme.primary,
                modifier = Modifier.padding(start = 16.dp, top = 16.dp, bottom = 4.dp),
            )
            ListItem(
                headlineContent = { Text("App lock") },
                supportingContent = {
                    Text(
                        if (available) "Require fingerprint / face / device PIN to open the app"
                        else "Set up a screen lock on your device to enable this",
                    )
                },
                trailingContent = {
                    Switch(
                        checked = lockEnabled,
                        enabled = available,
                        onCheckedChange = {
                            lockEnabled = it
                            settings.biometricLockEnabled = it
                        },
                    )
                },
            )
            Text(
                "Your data is protected on-device. The lock uses your phone's biometric or PIN.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
            )
        }
    }
}

@Composable
private fun ThemeChip(label: String, selected: Boolean, onClick: () -> Unit) {
    FilterChip(selected = selected, onClick = onClick, label = { Text(label) })
}
