package com.orgexpense.app.data.repo

import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.Query
import com.orgexpense.app.data.model.ExpenseTransaction
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.tasks.await

class TransactionRepository(
    private val db: FirebaseFirestore = FirebaseFirestore.getInstance(),
) {
    private fun transactions(orgId: String) =
        db.collection("organizations").document(orgId).collection("transactions")

    /** All non-deleted transactions for an org, newest first. */
    fun watch(orgId: String): Flow<List<ExpenseTransaction>> = callbackFlow {
        val reg = transactions(orgId)
            .orderBy("date", Query.Direction.DESCENDING)
            .addSnapshotListener { snap, _ ->
                val list = snap?.documents
                    ?.map { ExpenseTransaction.fromSnapshot(it) }
                    ?.filter { !it.deleted }
                    ?: emptyList()
                trySend(list)
            }
        awaitClose { reg.remove() }
    }

    suspend fun add(orgId: String, tx: ExpenseTransaction) {
        transactions(orgId).add(
            tx.toMap() + mapOf("createdAt" to FieldValue.serverTimestamp())
        ).await()
    }

    suspend fun update(orgId: String, tx: ExpenseTransaction) {
        transactions(orgId).document(tx.id).update(
            tx.toMap() + mapOf("updatedAt" to FieldValue.serverTimestamp())
        ).await()
    }

    /** Soft delete — sets `deleted: true` so the record stays recoverable. */
    suspend fun softDelete(orgId: String, transactionId: String) {
        transactions(orgId).document(transactionId).update("deleted", true).await()
    }
}
