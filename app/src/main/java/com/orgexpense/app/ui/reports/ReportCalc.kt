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

/** One month of credit/debit totals, with enough context to label multi-year ranges. */
data class MonthPoint(
    val year: Int,
    val month: Int,
    val shortLabel: String,
    val fullLabel: String,
    val credit: Double,
    val debit: Double,
) {
    val net: Double get() = credit - debit
    val hasActivity: Boolean get() = credit > 0 || debit > 0
}

data class BudgetStatus(val name: String, val spent: Double, val limit: Double) {
    val fraction: Double get() = if (limit > 0) (spent / limit) else 0.0
    val isOver: Boolean get() = spent > limit
}

/** Pure aggregation helpers for reports (uses Calendar to stay minSdk-24 friendly). */
object ReportCalc {

    /** The `YYYY-MM` report period a date falls in. */
    fun periodOf(date: Date): String {
        val c = Calendar.getInstance().apply { time = date }
        return "%04d-%02d".format(c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1)
    }

    /** [start, end) range covering the given 1-based month. */
    fun monthRange(year: Int, month1Based: Int): Pair<Date, Date> {        val start = Calendar.getInstance().apply {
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

    private val MonthLabels = arrayOf(
        "Jan", "Feb", "Mar", "Apr", "May", "Jun",
        "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
    )

    /** Per-month credit/debit totals for the [count] months ending at (year, month), oldest first. */
    fun monthlyTrend(
        txs: List<ExpenseTransaction>,
        year: Int,
        month1Based: Int,
        count: Int,
    ): List<MonthPoint> {
        val result = ArrayList<MonthPoint>(count)
        val cal = Calendar.getInstance().apply { clear(); set(year, month1Based - 1, 1) }
        cal.add(Calendar.MONTH, -(count - 1))
        repeat(count) {
            val y = cal.get(Calendar.YEAR)
            val m = cal.get(Calendar.MONTH)
            val s = summarize(inMonth(txs, y, m + 1))
            result.add(
                MonthPoint(
                    year = y,
                    month = m + 1,
                    shortLabel = MonthLabels[m],
                    fullLabel = "${MonthLabels[m]} $y",
                    credit = s.credit,
                    debit = s.debit,
                )
            )
            cal.add(Calendar.MONTH, 1)
        }
        return result
    }
}
