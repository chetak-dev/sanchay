package com.orgexpense.app.ui.theme

import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.TopAppBarColors
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.ui.graphics.Color

/**
 * Shared top-bar styling. The bar sits flush on the app background instead of a
 * saturated container, so the content below carries the color weight.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun appTopBarColors(): TopAppBarColors = TopAppBarDefaults.topAppBarColors(
    containerColor = MaterialTheme.colorScheme.background,
    scrolledContainerColor = MaterialTheme.colorScheme.surfaceContainer,
    titleContentColor = MaterialTheme.colorScheme.onSurface,
    navigationIconContentColor = MaterialTheme.colorScheme.onSurfaceVariant,
    actionIconContentColor = MaterialTheme.colorScheme.onSurfaceVariant,
)

/** Brand-coloured FAB, matching the banner rather than M3's pale default. */
val fabContainerColor: Color
    @Composable
    @ReadOnlyComposable
    get() = MaterialTheme.finance.heroStart

val fabContentColor: Color
    @Composable
    @ReadOnlyComposable
    get() = MaterialTheme.finance.onHero
