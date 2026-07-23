package com.orgexpense.app.data.model

import com.google.firebase.firestore.DocumentSnapshot

/** A spending category within an org. Stored at `organizations/{orgId}/categories/{id}`. */
data class ExpenseCategory(
    val id: String,
    val name: String,
    val deleted: Boolean = false,
) {
    companion object {
        fun fromSnapshot(doc: DocumentSnapshot): ExpenseCategory = ExpenseCategory(
            id = doc.id,
            name = doc.getString("name") ?: "",
            deleted = doc.getBoolean("deleted") ?: false,
        )
    }
}
