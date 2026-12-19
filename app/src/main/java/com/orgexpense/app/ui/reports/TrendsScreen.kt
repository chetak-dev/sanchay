package com.orgexpense.app.ui.reports

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.ArrowDownward
import androidx.compose.material.icons.filled.ArrowUpward
import androidx.compose.material.icons.filled.Insights
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavController
import com.orgexpense.app.data.ServiceLocator
import com.orgexpense.app.data.model.AppUser
import com.orgexpense.app.data.model.TransactionType
import com.orgexpense.app.ui.components.EmptyState
import com.orgexpense.app.ui.components.LoadingList
import com.orgexpense.app.ui.theme.MoneySmall
import com.orgexpense.app.ui.theme.Spacing
import com.orgexpense.app.ui.theme.appTopBarColors
import com.orgexpense.app.ui.theme.finance
import com.orgexpense.app.ui.util.Format
import kotlinx.coroutines.flow.flowOf
import java.util.Calendar

private data class Range(val label: String, val months: Int)

private val Ranges = listOf(
    Range("6M", 6),
    Range("12M", 12),
    Range("24M", 24),
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TrendsScreen(user: AppUser, orgId: String, navController: NavController) {
    val org by remember(orgId) {
        ServiceLocator.organizationRepository.watchById(orgId)
    }.collectAsStateWithLifecycle(initialValue = null)
    val transactions by remember(orgId) {
        // Reports are an admin-only view; never subscribe for anyone else.
        if (user.canViewReports) ServiceLocator.transactionRepository.watch(orgId)
        else flowOf(emptyList())
    }.collectAsStateWithLifecycle(initialValue = null)

    var rangeIndex by remember { mutableIntStateOf(1) }
    var selected by remember { mutableStateOf<Int?>(null) }

    val now = remember { Calendar.getInstance() }
    val months = Ranges[rangeIndex].months

    // monthlyKind entries belong to the report sheet, not the cash ledger.
    val ledger = transactions?.filter { it.monthlyKind == null }
    val points = remember(ledger, months) {
        ledger?.let {
            ReportCalc.monthlyTrend(
                txs = it,
                year = now.get(Calendar.YEAR),
                month1Based = now.get(Calendar.MONTH) + 1,
                count = months,
            )
        }
    }

    Scaffold(
        topBar = {
            TopAppBar(
                colors = appTopBarColors(),
                title = {
                    Column {
                        Text("Monthly trends", style = MaterialTheme.typography.titleLarge)
                        org?.let {
                            Text(
                                it.name,
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                },
                navigationIcon = {
                    IconButton(onClick = { navController.popBackStack() }) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back")
                    }
                },
            )
        },
    ) { padding ->
        val data = points
        Box(Modifier.padding(padding).fillMaxSize()) {
            when {
                !user.canViewReports -> EmptyState(
                    modifier = Modifier.fillMaxSize(),
                    icon = Icons.Filled.Lock,
                    title = "Reports are restricted",
                    message = "Only administrators can view monthly trends.",
                )

                data == null -> LoadingList(rows = 3)

                data.none { it.hasActivity } -> Column(Modifier.fillMaxSize()) {
                    RangePicker(rangeIndex) { rangeIndex = it; selected = null }
                    EmptyState(
                        modifier = Modifier.fillMaxSize(),
                        icon = Icons.Filled.Insights,
                        title = "Nothing to chart yet",
                        message = "Record some credits or debits and the monthly " +
                            "breakdown will appear here.",
                    )
                }

                else -> LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(bottom = Spacing.xxl),
                ) {
                    item(key = "range") {
                        RangePicker(rangeIndex) { rangeIndex = it; selected = null }
                    }
                    item(key = "chart") {
                        ChartCard(
                            points = data,
                            selected = selected,
                            onSelect = { selected = if (selected == it) null else it },
                        )
                    }
                    item(key = "totals") { RangeTotals(data) }
                    item(key = "header") {
                        Text(
                            "MONTH BY MONTH",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(
                                start = Spacing.screen,
                                end = Spacing.screen,
                                top = Spacing.lg,
                                bottom = Spacing.sm,
                            ),
                        )
                    }
                    // Newest month first in the list, while the chart runs oldest to newest.
                    itemsIndexed(
                        data.asReversed(),
                        key = { _, p -> "${p.year}-${p.month}" },
                    ) { reversedIndex, point ->
                        val index = data.lastIndex - reversedIndex
                        MonthRow(
                            point = point,
                            isSelected = selected == index,
                            onClick = { selected = if (selected == index) null else index },
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun RangePicker(selectedIndex: Int, onSelect: (Int) -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = Spacing.screen, vertical = Spacing.md),
        horizontalArrangement = Arrangement.spacedBy(Spacing.sm),
    ) {
        Ranges.forEachIndexed { i, range ->
            FilterChip(
                selected = i == selectedIndex,
                onClick = { onSelect(i) },
                label = { Text(range.label) },
            )
        }
    }
}

@Composable
private fun ChartCard(
    points: List<MonthPoint>,
    selected: Int?,
    onSelect: (Int) -> Unit,
) {
    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = Spacing.screen),
        shape = MaterialTheme.shapes.large,
        color = MaterialTheme.colorScheme.surfaceContainerLow,
    ) {
        Column(Modifier.padding(Spacing.lg)) {
            Row(
                Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    points.firstOrNull()?.fullLabel.orEmpty() + " \u2013 " +
                        points.lastOrNull()?.fullLabel.orEmpty(),
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                ChartLegend()
            }
            Spacer(Modifier.height(Spacing.md))
            MonthlyBarChart(
                points = points,
                selectedIndex = selected,
                onSelect = onSelect,
            )
            Spacer(Modifier.height(Spacing.md))
            val point = selected?.let { points.getOrNull(it) }
            if (point == null) {
                Text(
                    "Tap a month to see its totals.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            } else {
                SelectedMonth(point)
            }
        }
    }
}

@Composable
private fun SelectedMonth(point: MonthPoint) {
    val finance = MaterialTheme.finance
    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = MaterialTheme.shapes.medium,
        color = MaterialTheme.colorScheme.surfaceContainerHigh,
    ) {
        Column(Modifier.padding(Spacing.md)) {
            Text(point.fullLabel, style = MaterialTheme.typography.titleSmall)
            AmountLine("In", Format.money(point.credit), finance.credit)
            AmountLine("Out", Format.money(point.debit), finance.debit)
            AmountLine(
                "Net",
                Format.money(point.net),
                if (point.net < 0) finance.debit else MaterialTheme.colorScheme.onSurface,
            )
        }
    }
}

/** Label on the left, amount on the right: always one line, however large the figure. */
@Composable
private fun AmountLine(label: String, value: String, color: Color) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = Spacing.sm),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            label,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
        Spacer(Modifier.width(Spacing.sm))
        Text(value, style = MoneySmall, color = color, maxLines = 1, softWrap = false)
    }
}

@Composable
private fun RangeTotals(points: List<MonthPoint>) {
    val finance = MaterialTheme.finance
    val credit = points.sumOf { it.credit }
    val debit = points.sumOf { it.debit }
    val active = points.count { it.hasActivity }.coerceAtLeast(1)
    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = Spacing.screen, vertical = Spacing.md),
        shape = MaterialTheme.shapes.large,
        color = MaterialTheme.colorScheme.surfaceContainerLow,
    ) {
        Column(Modifier.padding(horizontal = Spacing.lg, vertical = Spacing.xs)) {
            AmountLine("Total in", Format.money(credit), finance.credit)
            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
            AmountLine("Total out", Format.money(debit), finance.debit)
            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
            AmountLine(
                "Avg out / month",
                Format.money(debit / active),
                MaterialTheme.colorScheme.onSurface,
            )
        }
    }
}

@Composable
private fun MonthRow(
    point: MonthPoint,
    isSelected: Boolean,
    onClick: () -> Unit,
) {
    val finance = MaterialTheme.finance
    val netUp = point.net >= 0
    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = Spacing.screen, vertical = Spacing.xs),
        shape = MaterialTheme.shapes.medium,
        color = if (isSelected) {
            MaterialTheme.colorScheme.primaryContainer
        } else {
            MaterialTheme.colorScheme.surfaceContainerLow
        },
    ) {
        Row(
            modifier = Modifier
                .clickable(onClick = onClick)
                .padding(horizontal = Spacing.lg, vertical = Spacing.md),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            val accent = if (netUp) finance.credit else finance.debit
            Box(
                Modifier
                    .size(36.dp)
                    .clip(CircleShape)
                    .background(accent.copy(alpha = 0.14f)),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    if (netUp) Icons.Filled.ArrowUpward else Icons.Filled.ArrowDownward,
                    contentDescription = null,
                    tint = accent,
                    modifier = Modifier.size(16.dp),
                )
            }
            Spacer(Modifier.width(Spacing.md))
            Column(Modifier.weight(1f)) {
                Text(
                    point.fullLabel,
                    style = MaterialTheme.typography.titleSmall,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Spacer(Modifier.height(2.dp))
                Text(
                    if (point.hasActivity) "Net ${Format.money(point.net)}" else "No activity",
                    style = MaterialTheme.typography.labelSmall,
                    color = if (point.hasActivity && point.net < 0) {
                        finance.debit
                    } else {
                        MaterialTheme.colorScheme.onSurfaceVariant
                    },
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            if (point.hasActivity) {
                Spacer(Modifier.width(Spacing.sm))
                Column(horizontalAlignment = Alignment.End) {
                    Text(
                        "+" + Format.money(point.credit),
                        style = MaterialTheme.typography.labelLarge,
                        color = finance.credit,
                        maxLines = 1,
                        softWrap = false,
                    )
                    Text(
                        "\u2212" + Format.money(point.debit),
                        style = MaterialTheme.typography.labelLarge,
                        color = finance.debit,
                        maxLines = 1,
                        softWrap = false,
                    )
                }
            }
        }
    }
}
