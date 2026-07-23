package com.orgexpense.app.data.repo

import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.orgexpense.app.data.model.RentPayment
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.tasks.await

class RentPaymentRepository(
    private val db: FirebaseFirestore = FirebaseFirestore.getInstance(),
) {
    private fun payments(orgId: String) =
        db.collection("organizations").document(orgId).collection("rentPayments")

    fun watch(orgId: String): Flow<List<RentPayment>> = callbackFlow {
        val reg = payments(orgId).addSnapshotListener { snap, _ ->
            val list = snap?.documents?.map { RentPayment.fromSnapshot(it) } ?: emptyList()
            trySend(list)
        }
        awaitClose { reg.remove() }
    }

    suspend fun add(orgId: String, payment: RentPayment) {
        payments(orgId).add(
            payment.toMap() + mapOf("createdAt" to FieldValue.serverTimestamp())
        ).await()
    }

    suspend fun remove(orgId: String, paymentId: String) {
        payments(orgId).document(paymentId).delete().await()
    }
}
