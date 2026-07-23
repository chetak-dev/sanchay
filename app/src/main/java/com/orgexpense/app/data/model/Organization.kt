package com.orgexpense.app.data.model

import com.google.firebase.firestore.DocumentSnapshot

/** An organization whose expenditures are tracked. Stored at `organizations/{orgId}`. */
data class Organization(
    val id: String,
    val name: String,
    val currencyCode: String,
    val createdBy: String,
    val deleted: Boolean = false,
) {
    companion object {
        fun fromSnapshot(doc: DocumentSnapshot): Organization = Organization(
            id = doc.id,
            name = doc.getString("name") ?: "",
            currencyCode = doc.getString("currencyCode") ?: "INR",
            createdBy = doc.getString("createdBy") ?: "",
            deleted = doc.getBoolean("deleted") ?: false,
        )
    }
}
