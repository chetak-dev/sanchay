package com.orgexpense.app.ui.reports

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.orgexpense.app.ui.theme.finance

val CreditGreen: Color
    @Composable
    @ReadOnlyComposable
    get() = MaterialTheme.finance.credit

val DebitRed: Color
    @Composable
    @ReadOnlyComposable
    get() = MaterialTheme.finance.debit

@Composable
fun ChartLegend() {
    Row(verticalAlignment = Alignment.CenterVertically) {
        LegendDot(CreditGreen); Text(" Credit", style = MaterialTheme.typography.labelSmall)
        Spacer(Modifier.width(16.dp))
        LegendDot(DebitRed); Text(" Debit", style = MaterialTheme.typography.labelSmall)
    }
}

@Composable
private fun LegendDot(color: Color) {
    Box(Modifier.size(10.dp).clip(RoundedCornerShape(2.dp)).background(color))
}

/** Grouped vertical bar chart (credit vs debit) per month. */
@Composable
fun TrendChart(bars: List<TrendBar>, modifier: Modifier = Modifier) {
    val maxValue = (bars.maxOfOrNull { maxOf(it.credit, it.debit) } ?: 0.0).coerceAtLeast(1.0)
    val creditColor = CreditGreen
    val debitColor = DebitRed
    Column(modifier) {
        Canvas(
            Modifier
                .fillMaxWidth()
                .height(160.dp)
                .padding(vertical = 8.dp),
        ) {
            if (bars.isEmpty()) return@Canvas
            val groupWidth = size.width / bars.size
            val barWidth = groupWidth * 0.28f
            val gap = groupWidth * 0.10f
            bars.forEachIndexed { i, bar ->
                val groupStart = i * groupWidth
                val creditH = (bar.credit / maxValue * size.height).toFloat()
                val debitH = (bar.debit / maxValue * size.height).toFloat()
                val creditX = groupStart + groupWidth / 2f - barWidth - gap / 2f
                val debitX = groupStart + groupWidth / 2f + gap / 2f
                drawRect(
                    color = creditColor,
                    topLeft = Offset(creditX, size.height - creditH),
                    size = Size(barWidth, creditH),
                )
                drawRect(
                    color = debitColor,
                    topLeft = Offset(debitX, size.height - debitH),
                    size = Size(barWidth, debitH),
                )
            }
        }
        Row(Modifier.fillMaxWidth(), Arrangement.SpaceBetween) {
            bars.forEach {
                Text(
                    it.label,
                    style = MaterialTheme.typography.labelSmall,
                    modifier = Modifier.weight(1f),
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
    }
}

/**
 * Grouped credit/debit bars per month with gridlines and tap-to-select.
 * Bars are scaled against the largest single value across the range.
 */
@Composable
fun MonthlyBarChart(
    points: List<MonthPoint>,
    selectedIndex: Int?,
    onSelect: (Int) -> Unit,
    modifier: Modifier = Modifier,
    height: Dp = 190.dp,
) {
    val creditColor = CreditGreen
    val debitColor = DebitRed
    val gridColor = MaterialTheme.colorScheme.outlineVariant
    val highlightColor = MaterialTheme.colorScheme.primary.copy(alpha = 0.08f)
    val maxValue = (points.maxOfOrNull { maxOf(it.credit, it.debit) } ?: 0.0).coerceAtLeast(1.0)

    Column(modifier) {
        Canvas(
            Modifier
                .fillMaxWidth()
                .height(height)
                .pointerInput(points.size) {
                    detectTapGestures { offset ->
                        if (points.isNotEmpty()) {
                            val slot = size.width / points.size
                            onSelect((offset.x / slot).toInt().coerceIn(0, points.lastIndex))
                        }
                    }
                },
        ) {
            if (points.isEmpty()) return@Canvas

            // Baseline plus three intermediate gridlines.
            repeat(4) { i ->
                val y = size.height - size.height * i / 4f
                drawLine(
                    color = gridColor,
                    start = Offset(0f, y),
                    end = Offset(size.width, y),
                    strokeWidth = if (i == 0) 2f else 1f,
                )
            }

            val slot = size.width / points.size
            val barWidth = (slot * 0.30f).coerceAtMost(22.dp.toPx())
            val gap = slot * 0.08f
            val radius = CornerRadius(barWidth / 2.5f, barWidth / 2.5f)
            // Keep an empty month visibly present instead of collapsing to nothing.
            val minBarHeight = 2.dp.toPx()

            points.forEachIndexed { i, point ->
                val center = i * slot + slot / 2f
                if (i == selectedIndex) {
                    drawRoundRect(
                        color = highlightColor,
                        topLeft = Offset(i * slot, 0f),
                        size = Size(slot, size.height),
                        cornerRadius = CornerRadius(8.dp.toPx(), 8.dp.toPx()),
                    )
                }
                val dim = selectedIndex != null && i != selectedIndex
                val alpha = if (dim) 0.35f else 1f

                val creditH = (point.credit / maxValue * size.height).toFloat()
                    .coerceAtLeast(if (point.credit > 0) minBarHeight else 0f)
                val debitH = (point.debit / maxValue * size.height).toFloat()
                    .coerceAtLeast(if (point.debit > 0) minBarHeight else 0f)

                if (creditH > 0f) {
                    drawRoundRect(
                        color = creditColor.copy(alpha = alpha),
                        topLeft = Offset(center - barWidth - gap / 2f, size.height - creditH),
                        size = Size(barWidth, creditH),
                        cornerRadius = radius,
                    )
                }
                if (debitH > 0f) {
                    drawRoundRect(
                        color = debitColor.copy(alpha = alpha),
                        topLeft = Offset(center + gap / 2f, size.height - debitH),
                        size = Size(barWidth, debitH),
                        cornerRadius = radius,
                    )
                }
            }
        }
        Spacer(Modifier.height(6.dp))
        Row(Modifier.fillMaxWidth()) {
            points.forEachIndexed { i, point ->
                // Thin out labels once the range is too wide to fit them all.
                val show = points.size <= 12 || i % 3 == 0 || i == selectedIndex
                Text(
                    if (show) point.shortLabel else "",
                    style = MaterialTheme.typography.labelSmall,
                    maxLines = 1,
                    textAlign = TextAlign.Center,
                    color = if (i == selectedIndex) {
                        MaterialTheme.colorScheme.primary
                    } else {
                        MaterialTheme.colorScheme.onSurfaceVariant
                    },
                    modifier = Modifier.weight(1f),
                )
            }
        }
    }
}
