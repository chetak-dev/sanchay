package com.orgexpense.app

import android.Manifest
import android.os.Build
import android.os.Bundle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.fragment.app.FragmentActivity
import com.orgexpense.app.data.SettingsStore
import com.orgexpense.app.notify.Notifier
import com.orgexpense.app.ui.AppRoot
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
                AppLockGate(activity = this) {
                    AppRoot()
                }
            }
        }
    }
}
