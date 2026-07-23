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
            note = doc.getString("note") ?: "",
            date = doc.getTimestamp("date")?.toDate() ?: Date(),
            createdBy = doc.getString("createdBy") ?: "",
            deleted = doc.getBoolean("deleted") ?: false,
        )
    }
}
