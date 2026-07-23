package com.orgexpense.app.ui.reports

import com.orgexpense.app.data.model.ExpenseTransaction
import com.orgexpense.app.data.model.TransactionType
import java.util.Calendar
import java.util.Date

data class MonthSummary(val credit: Double, val debit: Double) {
    val net: Double get() = credit - debit
}

data class CategorySlice(val name: String, val amount: Double)

data class TrendBar(val label: String, val credit: Double, val debit: Double)

data class BudgetStatus(val name: String, val spent: Double, val limit: Double) {
    val fraction: Double get() = if (limit > 0) (spent / limit) else 0.0
    val isOver: Boolean get() = spent > limit
}

/** Pure aggregation helpers for reports (uses Calendar to stay minSdk-24 friendly). */
object ReportCalc {

    /** [start, end) range covering the given 1-based month. */
    fun monthRange(year: Int, month1Based: Int): Pair<Date, Date> {
        val start = Calendar.getInstance().apply {
            clear(); set(year, month1Based - 1, 1, 0, 0, 0)
        }
        val end = (start.clone() as Calendar).apply { add(Calendar.MONTH, 1) }
        return start.time to end.time
    }

    fun inMonth(txs: List<ExpenseTransaction>, year: Int, month1Based: Int): List<ExpenseTransaction> {
        val (start, end) = monthRange(year, month1Based)
        return txs.filter { it.date >= start && it.date < end }
    }

    fun summarize(txs: List<ExpenseTransaction>): MonthSummary {
        var credit = 0.0
        var debit = 0.0
        for (t in txs) {
            if (t.type == TransactionType.CREDIT) credit += t.amount else debit += t.amount
        }
        return MonthSummary(credit, debit)
    }

    /** Debit totals grouped by category, largest first. Missing categories -> [uncategorizedLabel]. */
    fun debitByCategory(
        txs: List<ExpenseTransaction>,
        categoryNames: Map<String, String>,
        uncategorizedLabel: String = "Uncategorized",
    ): List<CategorySlice> {
        val sums = HashMap<String, Double>()
        for (t in txs) {
            if (t.type != TransactionType.DEBIT) continue
            val name = t.categoryId?.let { categoryNames[it] } ?: uncategorizedLabel
            sums[name] = (sums[name] ?: 0.0) + t.amount
        }
        return sums.entries
            .map { CategorySlice(it.key, it.value) }
            .sortedByDescending { it.amount }
    }

    /**
     * Budget usage for the given month's transactions. [budgetLimits] is keyed by
     * category id, or [com.orgexpense.app.data.model.Budget.OVERALL] for a whole-org limit.
     */
    fun budgetStatuses(
        monthTxs: List<ExpenseTransaction>,
        categoryNames: Map<String, String>,
        budgetLimits: Map<String, Double>,
        overallKey: String,
        overallLabel: String = "Overall",
    ): List<BudgetStatus> {
        if (budgetLimits.isEmpty()) return emptyList()

        val perCategory = HashMap<String, Double>()
        var overallDebit = 0.0
        for (t in monthTxs) {
            if (t.type != TransactionType.DEBIT) continue
            overallDebit += t.amount
            val cat = t.categoryId
            if (cat != null) perCategory[cat] = (perCategory[cat] ?: 0.0) + t.amount
        }

        val result = ArrayList<BudgetStatus>()
        budgetLimits[overallKey]?.let { limit ->
            result.add(BudgetStatus(overallLabel, overallDebit, limit))
        }
        budgetLimits.forEach { (key, limit) ->
            if (key == overallKey) return@forEach
            val name = categoryNames[key] ?: return@forEach
            result.add(BudgetStatus(name, perCategory[key] ?: 0.0, limit))
        }
        return result.sortedByDescending { it.fraction }
    }

    /** Credit/debit totals for the [count] months ending at (year, month), oldest first. */
    fun trailingTrend(
        txs: List<ExpenseTransaction>,
        year: Int,
        month1Based: Int,
        count: Int = 6,
    ): List<TrendBar> {
        val labels = arrayOf(
            "Jan", "Feb", "Mar", "Apr", "May", "Jun",
            "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
        )
        val result = ArrayList<TrendBar>(count)
        val cal = Calendar.getInstance().apply { clear(); set(year, month1Based - 1, 1) }
        cal.add(Calendar.MONTH, -(count - 1))
        repeat(count) {
            val y = cal.get(Calendar.YEAR)
            val m = cal.get(Calendar.MONTH) // 0-based
            val monthTxs = inMonth(txs, y, m + 1)
            val s = summarize(monthTxs)
            result.add(TrendBar(labels[m], s.credit, s.debit))
            cal.add(Calendar.MONTH, 1)
        }
        return result
    }
}
