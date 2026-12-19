package com.orgexpense.app.data.model

import com.google.firebase.Timestamp
import com.google.firebase.firestore.DocumentSnapshot
import java.util.Date

/** Whether a transaction adds money in (credit) or takes money out (debit). */
enum class TransactionType(val wire: String) {
    DEBIT("debit"),
    CREDIT("credit");

    companion object {
        fun fromWire(value: String?): TransactionType =
            if (value == "credit") CREDIT else DEBIT
    }
}

/**
 * Classifies an offline monthly expense the manager records during the monthly
 * report calculation (paid outside the org ledger). When set, the transaction is
 * excluded from the org expense list/balance and only surfaces in the report.
 */
enum class MonthlyExpenseKind(val wire: String) {
    HOUSE_RENT("house_rent"),
    ELEC_BILL("elec_bill");

    companion object {
        fun fromWire(value: String?): MonthlyExpenseKind? =
            entries.firstOrNull { it.wire == value }
    }
}

/** A single debit/credit entry. Stored at `organizations/{orgId}/transactions/{id}`. */
data class ExpenseTransaction(
    val id: String,
    val type: TransactionType,
    val amount: Double,
    val date: Date,
    val createdBy: String,
    val categoryId: String? = null,
    val tenantId: String? = null,
    /** For rent payments: the month the rent is for, as `YYYY-MM`. */
    val rentPeriod: String? = null,
    /** For monthly report expenses: the `YYYY-MM` they belong to; used to enforce report locks. */
    val period: String? = null,
    /** When set, this is an offline monthly expense shown only in the report. */
    val monthlyKind: MonthlyExpenseKind? = null,
    val note: String = "",
    val deleted: Boolean = false,
) {
    /** Signed effect on the running balance: credits add, debits subtract. */
    val signedAmount: Double
        get() = if (type == TransactionType.CREDIT) amount else -amount

    fun toMap(): Map<String, Any?> = mapOf(
        "type" to type.wire,
        "amount" to amount,
        "categoryId" to categoryId,
        "tenantId" to tenantId,
        "rentPeriod" to rentPeriod,
        "period" to period,
        "monthlyKind" to monthlyKind?.wire,
        "note" to note,
        "date" to Timestamp(date),
        "createdBy" to createdBy,
        "deleted" to deleted,
    )

    companion object {
        fun fromSnapshot(doc: DocumentSnapshot): ExpenseTransaction = ExpenseTransaction(
            id = doc.id,
            type = TransactionType.fromWire(doc.getString("type")),
            amount = doc.getDouble("amount") ?: 0.0,
            categoryId = doc.getString("categoryId"),
            tenantId = doc.getString("tenantId"),
            rentPeriod = doc.getString("rentPeriod"),
            period = doc.getString("period"),
            monthlyKind = MonthlyExpenseKind.fromWire(doc.getString("monthlyKind")),
            note = doc.getString("note") ?: "",
            date = doc.getTimestamp("date")?.toDate() ?: Date(),
            createdBy = doc.getString("createdBy") ?: "",
            deleted = doc.getBoolean("deleted") ?: false,
        )
    }
}
