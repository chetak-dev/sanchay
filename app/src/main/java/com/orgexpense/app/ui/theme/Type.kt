package com.orgexpense.app.ui.theme

import androidx.compose.material3.Typography
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.LineHeightStyle
import androidx.compose.ui.unit.sp

// Uses the platform font family on purpose: a bundled typeface would add
// 100-400 KB to the APK for no functional gain. Weight, size, tracking and
// line-height are tuned instead, which is what actually reads as "designed".

private val Sans = FontFamily.Default

private val TightLineHeight = LineHeightStyle(
    alignment = LineHeightStyle.Alignment.Center,
    trim = LineHeightStyle.Trim.None,
)

private fun style(
    size: Int,
    lineHeight: Int,
    weight: FontWeight,
    tracking: Double = 0.0,
) = TextStyle(
    fontFamily = Sans,
    fontSize = size.sp,
    lineHeight = lineHeight.sp,
    fontWeight = weight,
    letterSpacing = tracking.sp,
    lineHeightStyle = TightLineHeight,
)

val AppTypography = Typography(
    displaySmall = style(36, 44, FontWeight.Bold, (-0.5)),
    headlineLarge = style(30, 38, FontWeight.Bold, (-0.4)),
    headlineMedium = style(26, 34, FontWeight.Bold, (-0.3)),
    headlineSmall = style(22, 28, FontWeight.SemiBold, (-0.2)),
    titleLarge = style(20, 26, FontWeight.SemiBold, (-0.1)),
    titleMedium = style(16, 22, FontWeight.SemiBold, 0.1),
    titleSmall = style(14, 20, FontWeight.SemiBold, 0.1),
    bodyLarge = style(16, 24, FontWeight.Normal, 0.15),
    bodyMedium = style(14, 20, FontWeight.Normal, 0.15),
    bodySmall = style(13, 18, FontWeight.Normal, 0.2),
    labelLarge = style(14, 20, FontWeight.SemiBold, 0.1),
    labelMedium = style(12, 16, FontWeight.Medium, 0.4),
    labelSmall = style(11, 16, FontWeight.Medium, 0.5),
)

/** Tabular-feeling emphasis for currency figures. */
val MoneyLarge = style(32, 38, FontWeight.Bold, (-0.8))
val MoneyMedium = style(20, 26, FontWeight.Bold, (-0.3))
val MoneySmall = style(15, 20, FontWeight.SemiBold, (-0.1))
