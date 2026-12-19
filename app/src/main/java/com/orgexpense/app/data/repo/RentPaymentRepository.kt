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

    private val cache = java.util.concurrent.ConcurrentHashMap<String, Flow<List<RentPayment>>>()

    fun clearCache() = cache.clear()

    fun watch(orgId: String): Flow<List<RentPayment>> = cache.getOrPut(orgId) {
        callbackFlow {
            val reg = payments(orgId).addSnapshotListener { snap, _ ->
                val list = snap?.documents?.map { RentPayment.fromSnapshot(it) } ?: emptyList()
                trySend(list)
            }
            awaitClose { reg.remove() }
        }.shareLatest()
    }

    suspend fun add(orgId: String, payment: RentPayment, byName: String) {
        val ref = payments(orgId).document()
        db.batch()
            .set(ref, payment.toMap() + mapOf("createdAt" to FieldValue.serverTimestamp()))
            .set(history(orgId).document(), historyDoc(payment.createdBy, byName, ref.id, "Received", listOf(change("Amount", "", rs(payment.amount)))))
            .commit().await()
    }

    suspend fun update(orgId: String, payment: RentPayment, old: RentPayment, uid: String, byName: String) {
        val changes = buildList {
            if (old.amount != payment.amount) add(change("Amount", rs(old.amount), rs(payment.amount)))
            if (old.mode != payment.mode) add(change("Paid by", old.mode, payment.mode))
        }
        val batch = db.batch().update(
            payments(orgId).document(payment.id),
            payment.toMap() + mapOf("updatedAt" to FieldValue.serverTimestamp()),
        )
        if (changes.isNotEmpty()) batch.set(history(orgId).document(), historyDoc(uid, byName, payment.id, "Edited", changes))
        batch.commit().await()
    }

    /** Never erased: rules require the copy in deletedRentPayments (same as the web app). */
    suspend fun remove(orgId: String, payment: RentPayment, uid: String, byName: String) {
        val org = db.collection("organizations").document(orgId)
        val archived = payment.toMap() + mapOf(
            "receiptNo" to payment.receiptNo,
            "deletedAt" to FieldValue.serverTimestamp(),
            "deletedBy" to uid,
            "deletedByName" to byName,
            "restoredAt" to null,
        )
        db.batch()
            .set(org.collection("deletedRentPayments").document(payment.id), archived)
            .delete(payments(orgId).document(payment.id))
            .set(history(orgId).document(), historyDoc(uid, byName, payment.id, "Removed", listOf(change("Amount", rs(payment.amount), ""))))
            .commit().await()
    }

    private fun history(orgId: String) =
        db.collection("organizations").document(orgId).collection("history")

    private fun historyDoc(uid: String, byName: String, refId: String, action: String, changes: List<Map<String, String>>) = mapOf(
        "kind" to "payment", "refId" to refId, "action" to action, "changes" to changes,
        "by" to uid, "byName" to byName, "at" to FieldValue.serverTimestamp(),
    )

    private fun change(field: String, from: String, to: String) = mapOf("field" to field, "from" to from, "to" to to)

    private fun rs(v: Double) = "₹ " + java.text.NumberFormat.getNumberInstance(java.util.Locale("en", "IN")).format(v)
}
