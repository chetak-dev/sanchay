package com.orgexpense.app

import android.Manifest
import android.os.Build
import android.os.Bundle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.statusBars
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.fragment.app.FragmentActivity
import com.orgexpense.app.data.SettingsStore
import com.orgexpense.app.notify.Notifier
import com.orgexpense.app.ui.AppRoot
import com.orgexpense.app.ui.OfflineBanner
import com.orgexpense.app.ui.rememberIsOnline
import com.orgexpense.app.ui.lock.AppLockGate
import com.orgexpense.app.ui.theme.OrgExpenseTheme
import com.orgexpense.app.ui.theme.ThemeManager
import com.orgexpense.app.ui.theme.ThemeMode

class MainActivity : FragmentActivity() {
    private val requestNotifications =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { }

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        ThemeManager.mode = ThemeMode.fromWire(SettingsStore(this).themeMode)
        Notifier.ensureChannel(this)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && !Notifier.hasPermission(this)) {
            requestNotifications.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
        setContent {
            OrgExpenseTheme {
                val online by rememberIsOnline()
                Column(Modifier.fillMaxSize()) {
                    OfflineBanner(online = online)
                    Box(
                        Modifier
                            .weight(1f)
                            .then(
                                if (!online) Modifier.consumeWindowInsets(WindowInsets.statusBars)
                                else Modifier
                            )
                    ) {
                        AppLockGate(activity = this@MainActivity) {
                            AppRoot()
                        }
                    }
                }
            }
        }
    }
}
