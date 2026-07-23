package com.orgexpense.app.ui.util

import java.text.NumberFormat
import java.text.SimpleDateFormat
import java.util.Currency
import java.util.Date
import java.util.Locale

object Format {
    fun money(amount: Double, currencyCode: String = "INR"): String {
        return try {
            val nf = NumberFormat.getCurrencyInstance(Locale.getDefault())
            nf.currency = Currency.getInstance(currencyCode)
            nf.format(amount)
        } catch (_: Exception) {
            "$currencyCode ${"%,.2f".format(amount)}"
        }
    }

    private val dateFmt = SimpleDateFormat("dd MMM yyyy", Locale.getDefault())
    fun date(date: Date): String = dateFmt.format(date)

    private val monthFmt = SimpleDateFormat("MMMM yyyy", Locale.getDefault())
    fun monthYear(date: Date): String = monthFmt.format(date)
}
