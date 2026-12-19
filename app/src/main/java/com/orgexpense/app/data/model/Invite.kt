package com.orgexpense.app.data.model

import com.google.firebase.firestore.DocumentSnapshot

/**
 * A pre-authorization for an account that hasn't signed in yet. When a user
 * signs in with Google and their email matches a pending invite, the invite is
 * consumed and their profile is created with the specified access.
 * Stored at `invites/{email}`.
 */
data class Invite(
    val id: String,
    val email: String,
    val role: UserRole,
    val status: String,
    val createdBy: String,
    val adminAccess: AdminAccess? = null,
    val adminOrgIds: List<String> = emptyList(),
    val orgId: String? = null,
    val permissions: UserPermissions = UserPermissions.NONE,
    val orgAccess: Map<String, UserPermissions> = emptyMap(),
) {
    val isPending: Boolean get() = status == "pending"

    companion object {
        fun fromSnapshot(doc: DocumentSnapshot): Invite {
            @Suppress("UNCHECKED_CAST")
            val perms = doc.get("permissions") as? Map<String, Any?>
            @Suppress("UNCHECKED_CAST")
            val orgIds = doc.get("adminOrgIds") as? List<String> ?: emptyList()
            val orgId = doc.getString("orgId")
            val permissions = UserPermissions.fromMap(perms)
            return Invite(
                id = doc.id,
                email = doc.getString("email") ?: "",
                role = UserRole.fromWire(doc.getString("role")),
                adminAccess = AdminAccess.fromWire(doc.getString("adminAccess")),
                adminOrgIds = orgIds,
                orgId = orgId,
                permissions = permissions,
                orgAccess = UserPermissions.parseOrgAccess(
                    doc.get("orgAccess"), orgId, permissions,
                ),
                status = doc.getString("status") ?: "pending",
                createdBy = doc.getString("createdBy") ?: "",
            )
        }
    }
}
