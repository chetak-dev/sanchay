package com.orgexpense.app.ui.util

import java.text.NumberFormat
import java.text.SimpleDateFormat
import java.util.Currency
import java.util.Date
import java.util.Locale

/**
 * Formatters are cached per thread: they are expensive to build and
 * [SimpleDateFormat] / [NumberFormat] are not thread-safe, so a shared instance
 * would corrupt output once formatting happens off the main thread.
 */
object Format {

    private val moneyFmt = object : ThreadLocal<NumberFormat>() {
        override fun initialValue(): NumberFormat =
            NumberFormat.getCurrencyInstance(Locale.getDefault()).apply {
                runCatching { currency = Currency.getInstance("INR") }
            }
    }

    private fun dateFormat(pattern: String) = object : ThreadLocal<SimpleDateFormat>() {
        override fun initialValue() = SimpleDateFormat(pattern, Locale.getDefault())
    }

    private val dateFmt = dateFormat("dd MMM yyyy")
    private val longDateFmt = dateFormat("EEEE, d MMMM yyyy")
    private val monthFmt = dateFormat("MMMM yyyy")

    fun money(amount: Double, currencyCode: String = "INR"): String = try {
        val nf = moneyFmt.get()!!
        if (nf.currency?.currencyCode != currencyCode) {
            nf.currency = Currency.getInstance(currencyCode)
        }
        nf.format(amount)
    } catch (_: Exception) {
        "$currencyCode ${"%,.2f".format(amount)}"
    }

    fun date(date: Date): String = dateFmt.get()!!.format(date)

    fun longDate(date: Date): String = longDateFmt.get()!!.format(date)

    fun monthYear(date: Date): String = monthFmt.get()!!.format(date)
}
