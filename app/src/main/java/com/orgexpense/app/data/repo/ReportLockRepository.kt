package com.orgexpense.app.data.repo

import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.tasks.await

/**
 * Locks a month's report for an org so its figures can't be edited until it is
 * unlocked. Each lock is a document at `organizations/{orgId}/reportLocks/{period}`
 * whose id is the `YYYY-MM` period.
 */
class ReportLockRepository(
    private val db: FirebaseFirestore = FirebaseFirestore.getInstance(),
) {
    private fun locks(orgId: String) =
        db.collection("organizations").document(orgId).collection("reportLocks")

    private val cache = java.util.concurrent.ConcurrentHashMap<String, Flow<Set<String>>>()

    fun clearCache() = cache.clear()

    /** Periods (`YYYY-MM`) currently locked for the org. */
    fun watchLocked(orgId: String): Flow<Set<String>> = cache.getOrPut(orgId) {
        callbackFlow {
            val reg = locks(orgId).addSnapshotListener { snap, _ ->
                val set = snap?.documents
                    ?.filter { it.getBoolean("locked") == true }
                    ?.map { it.id }
                    ?.toSet()
                    ?: emptySet()
                trySend(set)
            }
            awaitClose { reg.remove() }
        }.shareLatest()
    }

    suspend fun setLocked(orgId: String, period: String, locked: Boolean, uid: String) {
        locks(orgId).document(period).set(
            mapOf(
                "locked" to locked,
                "lockedBy" to uid,
                "lockedAt" to FieldValue.serverTimestamp(),
            )
        ).await()
    }
}
