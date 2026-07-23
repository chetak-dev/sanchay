package com.orgexpense.app.data.repo

import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.orgexpense.app.data.model.Tenant
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.tasks.await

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

    suspend fun add(orgId: String, name: String, monthlyRent: Double, startPeriod: String) {
        tenants(orgId).add(
            mapOf(
                "name" to name.trim(),
                "monthlyRent" to monthlyRent,
                "startPeriod" to startPeriod,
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
        startPeriod: String,
    ) {
        tenants(orgId).document(tenantId).update(
            mapOf(
                "name" to name.trim(),
                "monthlyRent" to monthlyRent,
                "startPeriod" to startPeriod,
            )
        ).await()
    }

    suspend fun deactivate(orgId: String, tenantId: String) {
        tenants(orgId).document(tenantId).update("active", false).await()
    }
}
