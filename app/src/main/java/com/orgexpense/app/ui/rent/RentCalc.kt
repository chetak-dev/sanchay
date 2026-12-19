package com.orgexpense.app.ui.rent

import com.orgexpense.app.data.model.RentPayment
import com.orgexpense.app.data.model.Tenant
import java.util.Calendar

/** Payment status of a tenant for a single month. */
enum class RentStatus { PAID, PENDING, NOT_DUE }

data class TenantMonth(
    val tenant: Tenant,
    val period: String,
    val status: RentStatus,
    val arrears: Double,
)

/** Pure helpers for rent tracking. A "period" is a month string `YYYY-MM`. */
object RentCalc {

    private val monthLabels = arrayOf(
        "Jan", "Feb", "Mar", "Apr", "May", "Jun",
        "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
    )

    fun currentPeriod(): String {
        val c = Calendar.getInstance()
        return period(c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1)
    }

    fun period(year: Int, month1Based: Int): String =
        "%04d-%02d".format(year, month1Based)

    fun yearOf(period: String): Int = period.substringBefore('-').toIntOrNull() ?: 1970
    fun monthOf(period: String): Int = period.substringAfter('-').toIntOrNull() ?: 1

    fun shift(period: String, deltaMonths: Int): String {
        val c = Calendar.getInstance().apply {
            clear(); set(yearOf(period), monthOf(period) - 1, 1)
            add(Calendar.MONTH, deltaMonths)
        }
        return period(c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1)
    }

    fun label(period: String): String {
        val m = monthOf(period)
        val safe = if (m in 1..12) monthLabels[m - 1] else "?"
        return "$safe ${yearOf(period)}"
    }

    /** Periods from oldest to [endPeriod], length [count]. */
    fun trailingPeriods(endPeriod: String, count: Int): List<String> {
        val list = ArrayList<String>(count)
        for (i in count - 1 downTo 0) list.add(shift(endPeriod, -i))
        return list
    }

    private fun paidAmount(
        payments: List<RentPayment>, tenantId: String, period: String,
    ): Double = payments.filter {
        it.tenantId == tenantId && it.period == period
    }.sumOf { it.amount }

    fun statusFor(tenant: Tenant, payments: List<RentPayment>, period: String): RentStatus {
        if (tenant.startPeriod.isNotEmpty() && period < tenant.startPeriod) return RentStatus.NOT_DUE
        // Any recorded payment marks the month collected (and locked from re-collection).
        return if (paidAmount(payments, tenant.id, period) > 0) RentStatus.PAID
        else RentStatus.PENDING
    }

    /** Total unpaid rent for a tenant from their start month up to [uptoPeriod]. */
    fun arrears(tenant: Tenant, payments: List<RentPayment>, uptoPeriod: String): Double {
        if (tenant.startPeriod.isEmpty()) return 0.0
        var p = tenant.startPeriod
        var total = 0.0
        var guard = 0
        while (p <= uptoPeriod && guard < 600) {
            if (statusFor(tenant, payments, p) == RentStatus.PENDING) total += tenant.monthlyRent
            p = shift(p, 1)
            guard++
        }
        return total
    }

    fun expected(tenants: List<Tenant>, period: String): Double =
        tenants.filter { it.active && (it.startPeriod.isEmpty() || period >= it.startPeriod) }
            .sumOf { it.monthlyRent }

    fun collected(payments: List<RentPayment>, period: String): Double =
        payments.filter { it.period == period }.sumOf { it.amount }
}
