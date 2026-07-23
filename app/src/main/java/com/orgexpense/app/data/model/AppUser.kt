package com.orgexpense.app.data.model

import com.google.firebase.firestore.DocumentSnapshot

/** A user profile stored at `users/{uid}`. */
data class AppUser(
    val uid: String,
    val email: String,
    val displayName: String,
    val role: UserRole,
    val adminAccess: AdminAccess? = null,
    /** Organizations an admin is assigned to manage (empty for non-admins). */
    val adminOrgIds: List<String> = emptyList(),
    val orgId: String? = null,
    val permissions: UserPermissions = UserPermissions.NONE,
    val disabled: Boolean = false,
) {
    val isHost: Boolean get() = role == UserRole.HOST
    val isAdmin: Boolean get() = role == UserRole.ADMIN
    val isUser: Boolean get() = role == UserRole.USER

    /** Granted access and not disabled. */
    val isAssigned: Boolean get() = role != UserRole.UNASSIGNED && !disabled

    /** Only the Host may create or delete organizations. */
    val canCreateOrg: Boolean get() = isHost

    val canViewReports: Boolean get() = isHost || isAdmin

    /** Can edit data (transactions/categories/budgets/tenants) within [orgId]. */
    fun managesOrg(orgId: String): Boolean =
        isHost || (isAdmin && adminAccess == AdminAccess.EDIT && orgId in adminOrgIds)

    /** Can view the given organization. */
    fun canViewOrg(orgId: String): Boolean =
        isHost || (isAdmin && orgId in adminOrgIds) || (isUser && this.orgId == orgId)

    fun toMap(): Map<String, Any?> = mapOf(
        "email" to email,
        "displayName" to displayName,
        "role" to role.wire,
        "adminAccess" to adminAccess?.wire,
        "adminOrgIds" to adminOrgIds,
        "orgId" to orgId,
        "permissions" to permissions.toMap(),
        "disabled" to disabled,
    )

    companion object {
        fun fromSnapshot(doc: DocumentSnapshot): AppUser {
            @Suppress("UNCHECKED_CAST")
            val perms = doc.get("permissions") as? Map<String, Any?>
            @Suppress("UNCHECKED_CAST")
            val orgIds = doc.get("adminOrgIds") as? List<String> ?: emptyList()
            return AppUser(
                uid = doc.id,
                email = doc.getString("email") ?: "",
                displayName = doc.getString("displayName") ?: "",
                role = UserRole.fromWire(doc.getString("role")),
                adminAccess = AdminAccess.fromWire(doc.getString("adminAccess")),
                adminOrgIds = orgIds,
                orgId = doc.getString("orgId"),
                permissions = UserPermissions.fromMap(perms),
                disabled = doc.getBoolean("disabled") ?: false,
            )
        }
    }
}
