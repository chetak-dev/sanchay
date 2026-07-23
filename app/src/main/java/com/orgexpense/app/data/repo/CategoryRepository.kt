package com.orgexpense.app.data.repo

import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.orgexpense.app.data.model.ExpenseCategory
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.tasks.await

class CategoryRepository(
    private val db: FirebaseFirestore = FirebaseFirestore.getInstance(),
) {
    private fun categories(orgId: String) =
        db.collection("organizations").document(orgId).collection("categories")

    fun watch(orgId: String): Flow<List<ExpenseCategory>> = callbackFlow {
        val reg = categories(orgId).whereEqualTo("deleted", false)
            .addSnapshotListener { snap, _ ->
                val list = snap?.documents?.map { ExpenseCategory.fromSnapshot(it) }
                    ?.sortedBy { it.name.lowercase() }
                    ?: emptyList()
                trySend(list)
            }
        awaitClose { reg.remove() }
    }

    suspend fun add(orgId: String, name: String) {
        categories(orgId).add(
            mapOf(
                "name" to name.trim(),
                "deleted" to false,
                "createdAt" to FieldValue.serverTimestamp(),
            )
        ).await()
    }

    suspend fun rename(orgId: String, categoryId: String, name: String) {
        categories(orgId).document(categoryId).update("name", name.trim()).await()
    }

    suspend fun softDelete(orgId: String, categoryId: String) {
        categories(orgId).document(categoryId).update("deleted", true).await()
    }
}
