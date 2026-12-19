package com.orgexpense.app.data.model

import com.google.firebase.Timestamp
import com.google.firebase.firestore.DocumentSnapshot
import java.util.Calendar
import java.util.Date

/** A rent-paying tenant within an organization. Stored at
 * `organizations/{orgId}/tenants/{tenantId}`. */
data class Tenant(
    val id: String,
    val name: String,
    val monthlyRent: Double,
    /** Actual date rent starts from. */
    val startDate: Date,
    val active: Boolean = true,
    /** Date the tenant was removed (may be backdated). Null while active. */
    val endDate: Date? = null,
    /** Soft-deleted (added by mistake) rather than offboarded. */
    val deleted: Boolean = false,
) {
    /** First month rent is due, as `YYYY-MM` (derived from [startDate]). */
    val startPeriod: String
        get() {
            val c = Calendar.getInstance().apply { time = startDate }
            return "%04d-%02d".format(c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1)
        }

    /** Last month the tenant is liable for rent, `YYYY-MM`, or null if still active. */
    val endPeriod: String?
        get() = endDate?.let {
            val c = Calendar.getInstance().apply { time = it }
            "%04d-%02d".format(c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1)
        }

    companion object {
        fun fromSnapshot(doc: DocumentSnapshot): Tenant {
            val start = doc.getTimestamp("startDate")?.toDate()
                ?: doc.getString("startPeriod")?.let { parsePeriod(it) }
                ?: Date()
            return Tenant(
                id = doc.id,
                name = doc.getString("name") ?: "",
                monthlyRent = doc.getDouble("monthlyRent") ?: 0.0,
                startDate = start,
                active = doc.getBoolean("active") ?: true,
                endDate = doc.getTimestamp("endDate")?.toDate(),
                deleted = doc.getBoolean("deleted") ?: false,
            )
        }

        /** Parse a legacy `YYYY-MM` period to the first day of that month. */
        private fun parsePeriod(period: String): Date? {
            val y = period.substringBefore('-').toIntOrNull() ?: return null
            val m = period.substringAfter('-').toIntOrNull() ?: return null
            return Calendar.getInstance().apply { clear(); set(y, m - 1, 1) }.time
        }
    }
}
