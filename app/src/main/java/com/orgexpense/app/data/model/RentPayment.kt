package com.orgexpense.app.data.model

import com.google.firebase.Timestamp
import com.google.firebase.firestore.DocumentSnapshot
import java.util.Date

/** A rent payment, tracked separately from the expense ledger so it does not
 * affect the organization balance. Stored at
 * `organizations/{orgId}/rentPayments/{id}`. */
data class RentPayment(
    val id: String,
    val tenantId: String,
    /** The month this payment is for, as `YYYY-MM`. */
    val period: String,
    val amount: Double,
    val date: Date,
    val createdBy: String,
    /** How the rent was paid, e.g. Cash, UPI, Bank transfer. */
    val mode: String = "",
    /** Free-text remarks for this payment. */
    val note: String = "",
    /** Receipt number such as SAN-2026-0042, issued by the web app; empty until issued. */
    val receiptNo: String = "",
) {
    fun toMap(): Map<String, Any?> = mapOf(
        "tenantId" to tenantId,
        "period" to period,
        "amount" to amount,
        "date" to Timestamp(date),
        "createdBy" to createdBy,
        "mode" to mode,
        "note" to note,
    )

    companion object {
        fun fromSnapshot(doc: DocumentSnapshot): RentPayment = RentPayment(
            id = doc.id,
            tenantId = doc.getString("tenantId") ?: "",
            period = doc.getString("period") ?: "",
            amount = doc.getDouble("amount") ?: 0.0,
            date = doc.getTimestamp("date")?.toDate() ?: Date(),
            createdBy = doc.getString("createdBy") ?: "",
            mode = doc.getString("mode") ?: "",
            note = doc.getString("note") ?: "",
            receiptNo = doc.getString("receiptNo") ?: "",
        )
    }
}
