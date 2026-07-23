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
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp

val CreditGreen = Color(0xFF1B873F)
val DebitRed = Color(0xFFC62828)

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
                    color = CreditGreen,
                    topLeft = Offset(creditX, size.height - creditH),
                    size = Size(barWidth, creditH),
                )
                drawRect(
                    color = DebitRed,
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

/** Horizontal proportion bars for category breakdown. */
@Composable
fun CategoryBars(
    slices: List<CategorySlice>,
    formatAmount: (Double) -> String,
    modifier: Modifier = Modifier,
) {
    val max = (slices.maxOfOrNull { it.amount } ?: 0.0).coerceAtLeast(1.0)
    Column(modifier) {
        slices.forEach { slice ->
            Column(Modifier.padding(vertical = 6.dp)) {
                Row(Modifier.fillMaxWidth(), Arrangement.SpaceBetween) {
                    Text(slice.name, style = MaterialTheme.typography.bodyMedium)
                    Text(
                        formatAmount(slice.amount),
                        style = MaterialTheme.typography.bodyMedium,
                    )
                }
                Spacer(Modifier.height(4.dp))
                Box(
                    Modifier
                        .fillMaxWidth()
                        .height(8.dp)
                        .clip(RoundedCornerShape(4.dp))
                        .background(MaterialTheme.colorScheme.surfaceVariant),
                ) {
                    Box(
                        Modifier
                            .fillMaxWidth((slice.amount / max).toFloat())
                            .height(8.dp)
                            .clip(RoundedCornerShape(4.dp))
                            .background(DebitRed),
                    )
                }
            }
        }
    }
}
