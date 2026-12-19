package com.orgexpense.app.data.model

import com.google.firebase.firestore.DocumentSnapshot

/** An organization whose expenditures are tracked. Stored at `organizations/{orgId}`. */
data class Organization(
    val id: String,
    val name: String,
    val createdBy: String,
    val deleted: Boolean = false,
    /**
     * Running ledger totals, kept so the org list doesn't have to download every
     * transaction. Null means "never computed" — callers fall back to summing.
     */
    val balanceCredit: Double? = null,
    val balanceDebit: Double? = null,
) {
    val balance: Double?
        get() = if (balanceCredit == null || balanceDebit == null) null
        else balanceCredit - balanceDebit

    companion object {
        fun fromSnapshot(doc: DocumentSnapshot): Organization = Organization(
            id = doc.id,
            name = doc.getString("name") ?: "",
            createdBy = doc.getString("createdBy") ?: "",
            deleted = doc.getBoolean("deleted") ?: false,
            balanceCredit = doc.getDouble("balanceCredit"),
            balanceDebit = doc.getDouble("balanceDebit"),
        )
    }
}
