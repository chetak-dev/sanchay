package com.orgexpense.app.data.repo

import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.Query
import com.orgexpense.app.data.model.ExpenseTransaction
import com.orgexpense.app.data.model.TransactionType
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.tasks.await

class TransactionRepository(
    private val db: FirebaseFirestore = FirebaseFirestore.getInstance(),
) {
    private fun transactions(orgId: String) =
        db.collection("organizations").document(orgId).collection("transactions")

    private val cache = java.util.concurrent.ConcurrentHashMap<String, Flow<List<ExpenseTransaction>>>()

    fun clearCache() = cache.clear()

    /** All non-deleted transactions for an org, newest first. */
    fun watch(orgId: String): Flow<List<ExpenseTransaction>> = cache.getOrPut(orgId) {
        callbackFlow {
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
        }.shareLatest()
    }

    private fun orgDoc(orgId: String) =
        db.collection("organizations").document(orgId)

    /** Signed contribution of a ledger entry to the org's credit/debit totals. */
    private fun deltaOf(tx: ExpenseTransaction, sign: Double): Pair<Double, Double> =
        // Monthly report expenses sit outside the cash ledger.
        if (tx.monthlyKind != null || tx.deleted) 0.0 to 0.0
        else if (tx.type == TransactionType.CREDIT) (sign * tx.amount) to 0.0
        else 0.0 to (sign * tx.amount)

    private fun incrementOrg(
        batchOrTx: com.google.firebase.firestore.Transaction,
        orgId: String,
        credit: Double,
        debit: Double,
    ) {
        if (credit == 0.0 && debit == 0.0) return
        batchOrTx.update(
            orgDoc(orgId),
            mapOf(
                "balanceCredit" to FieldValue.increment(credit),
                "balanceDebit" to FieldValue.increment(debit),
            ),
        )
    }

    suspend fun add(orgId: String, tx: ExpenseTransaction) {
        val ref = transactions(orgId).document()
        val (credit, debit) = deltaOf(tx, 1.0)
        db.runTransaction { t ->
            t.set(ref, tx.toMap() + mapOf("createdAt" to FieldValue.serverTimestamp()))
            incrementOrg(t, orgId, credit, debit)
        }.await()
    }

    suspend fun update(orgId: String, tx: ExpenseTransaction) {
        val ref = transactions(orgId).document(tx.id)
        db.runTransaction { t ->
            // Reverse the stored entry, then apply the new one, in one atomic step.
            val old = t.get(ref).takeIf { it.exists() }?.let { ExpenseTransaction.fromSnapshot(it) }
            val (oldCredit, oldDebit) = old?.let { deltaOf(it, -1.0) } ?: (0.0 to 0.0)
            val (newCredit, newDebit) = deltaOf(tx, 1.0)
            t.update(ref, tx.toMap() + mapOf("updatedAt" to FieldValue.serverTimestamp()))
            incrementOrg(t, orgId, oldCredit + newCredit, oldDebit + newDebit)
        }.await()
    }

    /** Soft delete — sets `deleted: true` so the record stays recoverable. */
    suspend fun softDelete(orgId: String, transactionId: String) {
        val ref = transactions(orgId).document(transactionId)
        db.runTransaction { t ->
            val old = t.get(ref).takeIf { it.exists() }?.let { ExpenseTransaction.fromSnapshot(it) }
            val (credit, debit) = old?.let { deltaOf(it, -1.0) } ?: (0.0 to 0.0)
            t.update(ref, "deleted", true)
            incrementOrg(t, orgId, credit, debit)
        }.await()
    }

    /** Recomputes the org totals from the ledger. Repairs any drift. */
    suspend fun recomputeBalance(orgId: String) {
        val snap = transactions(orgId).get().await()
        var credit = 0.0
        var debit = 0.0
        snap.documents.map { ExpenseTransaction.fromSnapshot(it) }
            .filter { !it.deleted && it.monthlyKind == null }
            .forEach { if (it.type == TransactionType.CREDIT) credit += it.amount else debit += it.amount }
        orgDoc(orgId).update(
            mapOf("balanceCredit" to credit, "balanceDebit" to debit),
        ).await()
    }
}
