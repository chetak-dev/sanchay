package com.orgexpense.app.data.repo

import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.orgexpense.app.data.model.Organization
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.tasks.await

class OrganizationRepository(
    private val db: FirebaseFirestore = FirebaseFirestore.getInstance(),
) {
    private val orgs get() = db.collection("organizations")

    /** All non-deleted organizations, ordered by name. */
    fun watchAll(): Flow<List<Organization>> = callbackFlow {
        val reg = orgs.whereEqualTo("deleted", false).addSnapshotListener { snap, _ ->
            val list = snap?.documents?.map { Organization.fromSnapshot(it) }
                ?.sortedBy { it.name.lowercase() }
                ?: emptyList()
            trySend(list)
        }
        awaitClose { reg.remove() }
    }

    fun watchById(orgId: String): Flow<Organization?> = callbackFlow {
        val reg = orgs.document(orgId).addSnapshotListener { snap, _ ->
            trySend(if (snap != null && snap.exists()) Organization.fromSnapshot(snap) else null)
        }
        awaitClose { reg.remove() }
    }

    /** Watch a specific set of organizations by id (for org-scoped admins).
     *  Uses per-document reads so it passes the per-org security rules. */
    fun watchByIds(ids: List<String>): Flow<List<Organization>> {
        if (ids.isEmpty()) return kotlinx.coroutines.flow.flowOf(emptyList())
        val flows = ids.map { watchById(it) }
        return kotlinx.coroutines.flow.combine(flows) { orgsArray ->
            orgsArray.filterNotNull()
                .filter { !it.deleted }
                .sortedBy { it.name.lowercase() }
        }
    }

    suspend fun create(name: String, currencyCode: String, createdBy: String): String {
        val ref = orgs.add(
            mapOf(
                "name" to name.trim(),
                "currencyCode" to currencyCode,
                "createdBy" to createdBy,
                "deleted" to false,
                "createdAt" to FieldValue.serverTimestamp(),
            )
        ).await()
        return ref.id
    }

    suspend fun update(orgId: String, name: String, currencyCode: String) {
        orgs.document(orgId).update(
            mapOf(
                "name" to name.trim(),
                "currencyCode" to currencyCode,
                "updatedAt" to FieldValue.serverTimestamp(),
            )
        ).await()
    }

    /** Soft delete — keeps records recoverable. */
    suspend fun softDelete(orgId: String) {
        orgs.document(orgId).update("deleted", true).await()
    }
}
