package com.orgexpense.app.ui.components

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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowDownward
import androidx.compose.material.icons.filled.ArrowUpward
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import com.orgexpense.app.data.model.TransactionType
import com.orgexpense.app.ui.theme.MoneyLarge
import com.orgexpense.app.ui.theme.MoneyMedium
import com.orgexpense.app.ui.theme.Spacing
import com.orgexpense.app.ui.theme.finance
import com.orgexpense.app.ui.util.Format

/**
 * The headline card of the app: net balance on a brand gradient.
 * Drawn with a Brush so it costs no APK bytes.
 */
@Composable
fun BalanceHero(
    title: String,
    balance: Double,
    modifier: Modifier = Modifier,
    caption: String? = null,
) {
    val finance = MaterialTheme.finance
    Box(
        modifier = modifier
            .fillMaxWidth()
            .clip(MaterialTheme.shapes.large)
            .background(
                Brush.linearGradient(listOf(finance.heroStart, finance.heroEnd)),
            )
            .padding(Spacing.xl),
    ) {
        Column {
            Text(
                title,
                style = MaterialTheme.typography.labelMedium,
                color = finance.onHeroMuted,
            )
            Spacer(Modifier.height(Spacing.xs))
            Text(
                Format.money(balance),
                style = MoneyLarge,
                color = finance.onHero,
            )
            if (caption != null) {
                Spacer(Modifier.height(Spacing.xs))
                Text(
                    caption,
                    style = MaterialTheme.typography.bodySmall,
                    color = finance.onHeroMuted,
                )
            }
        }
    }
}

@Composable
private fun HeroStat(
    label: String,
    amount: Double,
    icon: Boolean,
    modifier: Modifier = Modifier,
) {
    val finance = MaterialTheme.finance
    Surface(
        modifier = modifier,
        shape = MaterialTheme.shapes.medium,
        color = Color.White.copy(alpha = 0.16f),
    ) {
        Row(
            modifier = Modifier.padding(Spacing.md),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                Modifier
                    .size(28.dp)
                    .clip(CircleShape)
                    .background(Color.White.copy(alpha = 0.2f)),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    if (icon) Icons.Filled.ArrowUpward else Icons.Filled.ArrowDownward,
                    contentDescription = null,
                    tint = finance.onHero,
                    modifier = Modifier.size(16.dp),
                )
            }
            Spacer(Modifier.width(Spacing.sm))
            Column {
                Text(
                    label,
                    style = MaterialTheme.typography.labelSmall,
                    color = finance.onHeroMuted,
                )
                Text(
                    Format.money(amount),
                    style = MaterialTheme.typography.titleSmall,
                    color = finance.onHero,
                )
            }
        }
    }
}

/** Neutral metric tile for report/rent summaries. */
@Composable
fun StatTile(
    label: String,
    value: String,
    modifier: Modifier = Modifier,
    valueColor: Color = Color.Unspecified,
) {
    Surface(
        modifier = modifier,
        shape = MaterialTheme.shapes.medium,
        color = MaterialTheme.colorScheme.surfaceContainerHigh,
    ) {
        Column(Modifier.padding(Spacing.lg)) {
            Text(
                label,
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Spacer(Modifier.height(Spacing.xs))
            Text(
                value,
                style = MoneyMedium,
                color = if (valueColor == Color.Unspecified) {
                    MaterialTheme.colorScheme.onSurface
                } else {
                    valueColor
                },
            )
        }
    }
}

/** Signed, color-coded amount used in every ledger row. */
@Composable
fun AmountText(
    amount: Double,
    type: TransactionType,
    modifier: Modifier = Modifier,
) {
    val finance = MaterialTheme.finance
    val isCredit = type == TransactionType.CREDIT
    Text(
        text = (if (isCredit) "+" else "\u2212") + Format.money(amount),
        style = MaterialTheme.typography.titleSmall,
        color = if (isCredit) finance.credit else finance.debit,
        modifier = modifier,
    )
}
