package com.orgexpense.app.data.repo

import com.google.firebase.Timestamp
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.orgexpense.app.data.model.Tenant
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.tasks.await
import java.util.Calendar
import java.util.Date

class TenantRepository(
    private val db: FirebaseFirestore = FirebaseFirestore.getInstance(),
) {
    private fun tenants(orgId: String) =
        db.collection("organizations").document(orgId).collection("tenants")

    fun watch(orgId: String): Flow<List<Tenant>> = callbackFlow {
        val reg = tenants(orgId).whereEqualTo("active", true)
            .addSnapshotListener { snap, _ ->
                val list = snap?.documents?.map { Tenant.fromSnapshot(it) }
                    ?.sortedBy { it.name.lowercase() }
                    ?: emptyList()
                trySend(list)
            }
        awaitClose { reg.remove() }
    }

    suspend fun add(orgId: String, name: String, monthlyRent: Double, startDate: Date) {
        tenants(orgId).add(
            mapOf(
                "name" to name.trim(),
                "monthlyRent" to monthlyRent,
                "startDate" to Timestamp(startDate),
                "startPeriod" to periodOf(startDate),
                "active" to true,
                "createdAt" to FieldValue.serverTimestamp(),
            )
        ).await()
    }

    suspend fun update(
        orgId: String,
        tenantId: String,
        name: String,
        monthlyRent: Double,
        startDate: Date,
    ) {
        tenants(orgId).document(tenantId).update(
            mapOf(
                "name" to name.trim(),
                "monthlyRent" to monthlyRent,
                "startDate" to Timestamp(startDate),
                "startPeriod" to periodOf(startDate),
            )
        ).await()
    }

    /** Derive the `YYYY-MM` period a start date falls in. */
    private fun periodOf(date: Date): String {
        val c = Calendar.getInstance().apply { time = date }
        return "%04d-%02d".format(c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1)
    }

    suspend fun offboard(orgId: String, tenantId: String, endDate: Date) {
        tenants(orgId).document(tenantId).update(
            mapOf(
                "active" to false,
                "endDate" to Timestamp(endDate),
                "endPeriod" to periodOf(endDate),
            )
        ).await()
    }
}
