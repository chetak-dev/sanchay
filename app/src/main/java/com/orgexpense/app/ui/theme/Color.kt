package com.orgexpense.app.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color

// --- Brand palette: deep indigo primary, emerald secondary -----------------
// Full Material 3 tonal surface roles are declared so cards, sheets and bars
// layer with real depth instead of all rendering on one flat surface color.

internal val LightColors = lightColorScheme(
    primary = Color(0xFF3B4CCA),
    onPrimary = Color(0xFFFFFFFF),
    primaryContainer = Color(0xFFDFE0FF),
    onPrimaryContainer = Color(0xFF00105C),
    inversePrimary = Color(0xFFBBC3FF),

    secondary = Color(0xFF0F7A6B),
    onSecondary = Color(0xFFFFFFFF),
    secondaryContainer = Color(0xFFB6F1E4),
    onSecondaryContainer = Color(0xFF00201B),

    tertiary = Color(0xFF7B5800),
    onTertiary = Color(0xFFFFFFFF),
    tertiaryContainer = Color(0xFFFFDEA6),
    onTertiaryContainer = Color(0xFF261A00),

    background = Color(0xFFF7F7FC),
    onBackground = Color(0xFF1A1B21),
    surface = Color(0xFFF7F7FC),
    onSurface = Color(0xFF1A1B21),
    surfaceVariant = Color(0xFFE3E1EC),
    onSurfaceVariant = Color(0xFF46464F),

    surfaceContainerLowest = Color(0xFFFFFFFF),
    surfaceContainerLow = Color(0xFFF2F1F8),
    surfaceContainer = Color(0xFFECEBF3),
    surfaceContainerHigh = Color(0xFFE7E5EE),
    surfaceContainerHighest = Color(0xFFE1E0E8),
    surfaceBright = Color(0xFFF7F7FC),
    surfaceDim = Color(0xFFD9D8E0),

    outline = Color(0xFF777680),
    outlineVariant = Color(0xFFC7C5D0),
    inverseSurface = Color(0xFF2F3036),
    inverseOnSurface = Color(0xFFF1F0F7),
    scrim = Color(0xFF000000),

    error = Color(0xFFBA1A1A),
    onError = Color(0xFFFFFFFF),
    errorContainer = Color(0xFFFFDAD6),
    onErrorContainer = Color(0xFF410002),
)

internal val DarkColors = darkColorScheme(
    primary = Color(0xFFBBC3FF),
    onPrimary = Color(0xFF06199C),
    primaryContainer = Color(0xFF2333B6),
    onPrimaryContainer = Color(0xFFDFE0FF),
    inversePrimary = Color(0xFF3B4CCA),

    secondary = Color(0xFF6FDBC8),
    onSecondary = Color(0xFF003731),
    secondaryContainer = Color(0xFF005047),
    onSecondaryContainer = Color(0xFFB6F1E4),

    tertiary = Color(0xFFF4BE48),
    onTertiary = Color(0xFF412D00),
    tertiaryContainer = Color(0xFF5D4200),
    onTertiaryContainer = Color(0xFFFFDEA6),

    background = Color(0xFF121318),
    onBackground = Color(0xFFE4E1E9),
    surface = Color(0xFF121318),
    onSurface = Color(0xFFE4E1E9),
    surfaceVariant = Color(0xFF46464F),
    onSurfaceVariant = Color(0xFFC7C5D0),

    surfaceContainerLowest = Color(0xFF0D0E13),
    surfaceContainerLow = Color(0xFF1A1B21),
    surfaceContainer = Color(0xFF1E1F25),
    surfaceContainerHigh = Color(0xFF292A2F),
    surfaceContainerHighest = Color(0xFF34343A),
    surfaceBright = Color(0xFF38393F),
    surfaceDim = Color(0xFF121318),

    outline = Color(0xFF91909A),
    outlineVariant = Color(0xFF46464F),
    inverseSurface = Color(0xFFE4E1E9),
    inverseOnSurface = Color(0xFF2F3036),
    scrim = Color(0xFF000000),

    error = Color(0xFFFFB4AB),
    onError = Color(0xFF690005),
    errorContainer = Color(0xFF93000A),
    onErrorContainer = Color(0xFFFFDAD6),
)

/**
 * Money-semantic colors that Material's roles don't cover.
 * Kept in the theme so credit/debit never gets hardcoded per screen again.
 */
@Immutable
data class FinanceColors(
    val credit: Color,
    val creditContainer: Color,
    val onCreditContainer: Color,
    val debit: Color,
    val debitContainer: Color,
    val onDebitContainer: Color,
    val warning: Color,
    val warningContainer: Color,
    val onWarningContainer: Color,
    val heroStart: Color,
    val heroEnd: Color,
    val onHero: Color,
    val onHeroMuted: Color,
)

private val LightFinance = FinanceColors(
    credit = Color(0xFF11783C),
    creditContainer = Color(0xFFC7F2D4),
    onCreditContainer = Color(0xFF00210E),
    debit = Color(0xFFC02626),
    debitContainer = Color(0xFFFFDAD6),
    onDebitContainer = Color(0xFF410002),
    warning = Color(0xFF8A5A00),
    warningContainer = Color(0xFFFFDEA6),
    onWarningContainer = Color(0xFF261A00),
    heroStart = Color(0xFF3B4CCA),
    heroEnd = Color(0xFF1E9E88),
    onHero = Color(0xFFFFFFFF),
    onHeroMuted = Color(0xCCFFFFFF),
)

private val DarkFinance = FinanceColors(
    credit = Color(0xFF6FDD8F),
    creditContainer = Color(0xFF00522A),
    onCreditContainer = Color(0xFFC7F2D4),
    debit = Color(0xFFFF9A92),
    debitContainer = Color(0xFF7A1512),
    onDebitContainer = Color(0xFFFFDAD6),
    warning = Color(0xFFF4BE48),
    warningContainer = Color(0xFF5D4200),
    onWarningContainer = Color(0xFFFFDEA6),
    heroStart = Color(0xFF2A37A8),
    heroEnd = Color(0xFF0E6B5C),
    onHero = Color(0xFFF2F1F8),
    onHeroMuted = Color(0xB3F2F1F8),
)

internal val LocalFinanceColors = staticCompositionLocalOf { LightFinance }

internal fun financeColors(dark: Boolean): FinanceColors = if (dark) DarkFinance else LightFinance

/** `MaterialTheme.finance.credit` — the money palette, theme-aware. */
val MaterialTheme.finance: FinanceColors
    @Composable
    @ReadOnlyComposable
    get() = LocalFinanceColors.current

/**
 * Deterministic accent for an entity (organization, tenant, category) so avatars
 * stay visually stable without storing a color on the record.
 */
fun accentFor(key: String): Color {
    val palette = AccentPalette
    val index = ((key.hashCode() % palette.size) + palette.size) % palette.size
    return palette[index]
}

private val AccentPalette = listOf(
    Color(0xFF3B4CCA),
    Color(0xFF0F7A6B),
    Color(0xFF8A3FFC),
    Color(0xFFC2410C),
    Color(0xFF0E7490),
    Color(0xFFB4185B),
)
