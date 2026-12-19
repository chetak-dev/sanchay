package com.orgexpense.app.data.repo

import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.tasks.await

/**
 * Per-month total-rent overrides. When set, the monthly report uses this figure
 * instead of the auto-computed rent for all active tenants. Stored at
 * `organizations/{orgId}/reportOverrides/{period}` with a `rentTotal` field.
 */
class ReportOverrideRepository(
    private val db: FirebaseFirestore = FirebaseFirestore.getInstance(),
) {
    private fun overrides(orgId: String) =
        db.collection("organizations").document(orgId).collection("reportOverrides")

    /** Period (`YYYY-MM`) -> overridden total rent. */
    fun watch(orgId: String): Flow<Map<String, Double>> = callbackFlow {
        val reg = overrides(orgId).addSnapshotListener { snap, _ ->
            val map = snap?.documents
                ?.mapNotNull { doc -> doc.getDouble("rentTotal")?.let { doc.id to it } }
                ?.toMap()
                ?: emptyMap()
            trySend(map)
        }
        awaitClose { reg.remove() }
    }

    /** Sets, or clears when [rentTotal] is null, the total-rent override for a period. */
    suspend fun setOverride(orgId: String, period: String, rentTotal: Double?) {
        val doc = overrides(orgId).document(period)
        if (rentTotal == null) {
            doc.delete().await()
        } else {
            doc.set(
                mapOf("rentTotal" to rentTotal, "updatedAt" to FieldValue.serverTimestamp())
            ).await()
        }
    }
}
