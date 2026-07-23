package com.orgexpense.app.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.Color

enum class ThemeMode(val wire: String) {
    SYSTEM("system"), LIGHT("light"), DARK("dark");

    companion object {
        fun fromWire(value: String?): ThemeMode =
            entries.firstOrNull { it.wire == value } ?: SYSTEM
    }
}

/** Holds the current theme mode as observable Compose state (app-wide). */
object ThemeManager {
    var mode by mutableStateOf(ThemeMode.SYSTEM)
}

private val Green = Color(0xFF0B6E4F)
private val GreenDark = Color(0xFF3DDC97)

private val LightColors = lightColorScheme(
    primary = Green,
    secondary = Color(0xFF4C6358),
)

private val DarkColors = darkColorScheme(
    primary = GreenDark,
    secondary = Color(0xFFB3CCBE),
)

@Composable
fun OrgExpenseTheme(
    content: @Composable () -> Unit,
) {
    val darkTheme = when (ThemeManager.mode) {
        ThemeMode.SYSTEM -> isSystemInDarkTheme()
        ThemeMode.LIGHT -> false
        ThemeMode.DARK -> true
    }
    MaterialTheme(
        colorScheme = if (darkTheme) DarkColors else LightColors,
        typography = MaterialTheme.typography,
        content = content,
    )
}
