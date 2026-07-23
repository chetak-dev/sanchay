package com.orgexpense.app.data.model

import com.google.firebase.firestore.DocumentSnapshot

/** A rent-paying tenant within an organization. Stored at
 * `organizations/{orgId}/tenants/{tenantId}`. */
data class Tenant(
    val id: String,
    val name: String,
    val monthlyRent: Double,
    /** First month rent is due, as `YYYY-MM`. */
    val startPeriod: String,
    val active: Boolean = true,
) {
    companion object {
        fun fromSnapshot(doc: DocumentSnapshot): Tenant = Tenant(
            id = doc.id,
            name = doc.getString("name") ?: "",
            monthlyRent = doc.getDouble("monthlyRent") ?: 0.0,
            startPeriod = doc.getString("startPeriod") ?: "",
            active = doc.getBoolean("active") ?: true,
        )
    }
}
