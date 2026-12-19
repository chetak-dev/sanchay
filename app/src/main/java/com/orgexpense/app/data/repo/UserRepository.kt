package com.orgexpense.app.data.repo

import com.google.firebase.auth.FirebaseUser
import com.google.firebase.firestore.DocumentReference
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.orgexpense.app.BuildConfig
import com.orgexpense.app.data.model.AdminAccess
import com.orgexpense.app.data.model.AppUser
import com.orgexpense.app.data.model.Invite
import com.orgexpense.app.data.model.UserPermissions
import com.orgexpense.app.data.model.UserRole
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.tasks.await

/**
 * User profiles (`users/{uid}`), first-sign-in role bootstrap (incl. invite
 * consumption), and Host member management.
 */
class UserRepository(
    private val db: FirebaseFirestore = FirebaseFirestore.getInstance(),
) {
    private val users get() = db.collection("users")
    private val invites get() = db.collection("invites")

    /** Returns the existing profile, or creates one on first sign-in. */
    suspend fun loadOrBootstrap(firebaseUser: FirebaseUser): AppUser {
        val ref = users.document(firebaseUser.uid)
        val snap = ref.get().await()
        if (snap.exists()) return AppUser.fromSnapshot(snap)

        val email = (firebaseUser.email ?: "").trim()
        val displayName = firebaseUser.displayName?.takeIf { it.isNotBlank() } ?: email

        var memberRef: DocumentReference? = null
        val user: AppUser = when {
            email.equals(BuildConfig.HOST_EMAIL.trim(), ignoreCase = true) -> AppUser(
                uid = firebaseUser.uid,
                email = email,
                displayName = displayName,
                role = UserRole.SITE_ADMIN,
                permissions = UserPermissions.ALL,
            )

            else -> {
                // The Site Admin may have added this account directly; the record
                // is keyed by the lowercased email.
                val candidate = invites.document(email.lowercase())
                val inviteSnap = candidate.get().await()
                val member = inviteSnap
                    .takeIf { it.exists() }
                    ?.let { Invite.fromSnapshot(it) }
                if (member != null && member.role != UserRole.UNASSIGNED) {
                    memberRef = candidate
                    AppUser(
                        uid = firebaseUser.uid,
                        email = email,
                        displayName = displayName,
                        role = member.role,
                        adminAccess = member.adminAccess,
                        adminOrgIds = member.adminOrgIds,
                        orgId = member.orgId,
                        permissions = member.permissions,
                        // Rules require an exact copy of the invite; older invites have no orgAccess.
                        orgAccess = if (inviteSnap.contains("orgAccess")) member.orgAccess else emptyMap(),
                    )
                } else {
                    AppUser(
                        uid = firebaseUser.uid,
                        email = email,
                        displayName = displayName,
                        role = UserRole.UNASSIGNED,
                    )
                }
            }
        }

        ref.set(user.toMap() + mapOf("createdAt" to FieldValue.serverTimestamp())).await()

        // Best-effort: mark the authorization consumed so it drops off the
        // "awaiting sign-in" list. Never block login if this write is denied.
        if (memberRef != null) {
            runCatching {
                memberRef.update("status", "accepted", "acceptedUid", user.uid).await()
            }
        }
        return user
    }

    fun watch(uid: String): Flow<AppUser?> = callbackFlow {
        val reg = users.document(uid).addSnapshotListener { snap, _ ->
            trySend(if (snap != null && snap.exists()) AppUser.fromSnapshot(snap) else null)
        }
        awaitClose { reg.remove() }
    }

    // --- Member management (Host) --------------------------------------------

    fun watchAllUsers(): Flow<List<AppUser>> = callbackFlow {
        val reg = users.addSnapshotListener { snap, _ ->
            val list = snap?.documents?.map { AppUser.fromSnapshot(it) }
                ?.sortedBy { it.displayName.lowercase() }
                ?: emptyList()
            trySend(list)
        }
        awaitClose { reg.remove() }
    }

    suspend fun assignAdmin(uid: String, access: AdminAccess, orgIds: List<String>) {
        users.document(uid).update(
            mapOf(
                "role" to UserRole.ORG_ADMIN.wire,
                "adminAccess" to access.wire,
                "adminOrgIds" to orgIds,
                "orgId" to null,
                "permissions" to UserPermissions.NONE.toMap(),
                "orgAccess" to emptyMap<String, Any>(),
                "disabled" to false,
            )
        ).await()
    }

    suspend fun assignUser(uid: String, orgAccess: Map<String, UserPermissions>) {
        users.document(uid).update(
            mapOf(
                "role" to UserRole.USER.wire,
                "adminAccess" to null,
                "adminOrgIds" to emptyList<String>(),
                "orgAccess" to UserPermissions.orgAccessToWire(orgAccess),
                "disabled" to false,
            ) + legacyOrgFields(orgAccess)
        ).await()
    }

    /** Older app versions only understand a single orgId + permissions. */
    private fun legacyOrgFields(orgAccess: Map<String, UserPermissions>): Map<String, Any?> {
        val first = orgAccess.entries.firstOrNull()
        return mapOf(
            "orgId" to first?.key,
            "permissions" to (first?.value ?: UserPermissions.NONE).toMap(),
        )
    }

    suspend fun setUnassigned(uid: String) {
        users.document(uid).update(
            mapOf(
                "role" to UserRole.UNASSIGNED.wire,
                "adminAccess" to null,
                "adminOrgIds" to emptyList<String>(),
                "orgId" to null,
                "permissions" to UserPermissions.NONE.toMap(),
                "orgAccess" to emptyMap<String, Any>(),
            )
        ).await()
    }

    suspend fun setDisabled(uid: String, disabled: Boolean) {
        users.document(uid).update("disabled", disabled).await()
    }

    // --- Invites (Host) ------------------------------------------------------

    fun watchInvites(): Flow<List<Invite>> = callbackFlow {
        val reg = invites.addSnapshotListener { snap, _ ->
            val list = snap?.documents?.map { Invite.fromSnapshot(it) }
                ?.sortedBy { it.email }
                ?: emptyList()
            trySend(list)
        }
        awaitClose { reg.remove() }
    }

    suspend fun createInvite(
        email: String,
        role: UserRole,
        adminAccess: AdminAccess?,
        adminOrgIds: List<String> = emptyList(),
        orgAccess: Map<String, UserPermissions>,
        createdBy: String,
    ) {
        val normalized = email.trim().lowercase()
        invites.document(normalized).set(
            mapOf(
                "email" to normalized,
                "role" to role.wire,
                "adminAccess" to adminAccess?.wire,
                "adminOrgIds" to adminOrgIds,
                "orgAccess" to UserPermissions.orgAccessToWire(orgAccess),
                "status" to "pending",
                "createdBy" to createdBy,
                "createdAt" to FieldValue.serverTimestamp(),
            ) + legacyOrgFields(orgAccess)
        ).await()
    }

    suspend fun deleteInvite(inviteId: String) {
        invites.document(inviteId).delete().await()
    }

    /**
     * Revokes a member completely. The invite record must go too, otherwise
     * [loadOrBootstrap] would hand back their old role on the next sign-in.
     * Their Firebase Auth account is untouched: they can still sign in, but
     * land unassigned until invited again.
     */
    suspend fun deleteUser(uid: String, email: String) {
        val batch = db.batch()
        batch.delete(users.document(uid))
        val normalized = email.trim().lowercase()
        if (normalized.isNotEmpty()) batch.delete(invites.document(normalized))
        batch.commit().await()
    }
}
