package com.orgexpense.app.data

import android.content.Context

/** Simple local (device-only) app settings backed by SharedPreferences. */
class SettingsStore(context: Context) {
    private val prefs =
        context.applicationContext.getSharedPreferences("app_settings", Context.MODE_PRIVATE)

    var biometricLockEnabled: Boolean
        get() = prefs.getBoolean(KEY_BIOMETRIC, false)
        set(value) = prefs.edit().putBoolean(KEY_BIOMETRIC, value).apply()

    /** One of "system", "light", "dark". */
    var themeMode: String
        get() = prefs.getString(KEY_THEME, "system") ?: "system"
        set(value) = prefs.edit().putString(KEY_THEME, value).apply()

    private companion object {
        const val KEY_BIOMETRIC = "biometric_lock_enabled"
        const val KEY_THEME = "theme_mode"
    }
}
