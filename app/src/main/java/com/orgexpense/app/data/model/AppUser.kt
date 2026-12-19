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
    /** Legacy single-org fields, kept in step with [orgAccess] for older app versions. */
    val orgId: String? = null,
    val permissions: UserPermissions = UserPermissions.NONE,
    /** Organizations a regular user belongs to, with their permissions in each. */
    val orgAccess: Map<String, UserPermissions> = emptyMap(),
    val disabled: Boolean = false,
) {
    val isSiteAdmin: Boolean get() = role == UserRole.SITE_ADMIN
    val isOrgAdmin: Boolean get() = role == UserRole.ORG_ADMIN
    val isUser: Boolean get() = role == UserRole.USER

    /** Granted access and not disabled. */
    val isAssigned: Boolean get() = role != UserRole.UNASSIGNED && !disabled

    /** Only the Site Admin may create or delete organizations. */
    val canCreateOrg: Boolean get() = isSiteAdmin

    val canViewReports: Boolean get() = isSiteAdmin || isOrgAdmin

    /** Can edit data (transactions/categories/budgets/tenants) within [orgId]. */
    fun managesOrg(orgId: String): Boolean =
        isSiteAdmin || (isOrgAdmin && adminAccess == AdminAccess.EDIT && orgId in adminOrgIds)

    /** Can view the given organization. */
    fun canViewOrg(orgId: String): Boolean =
        isSiteAdmin || (isOrgAdmin && orgId in adminOrgIds) || isMemberOf(orgId)

    fun isMemberOf(orgId: String): Boolean = isUser && orgId in orgAccess

    /** A regular user's permissions in [orgId] (none if not a member). */
    fun permissionsIn(orgId: String): UserPermissions =
        if (isUser) orgAccess[orgId] ?: UserPermissions.NONE else UserPermissions.NONE

    fun toMap(): Map<String, Any?> = mapOf(
        "email" to email,
        "displayName" to displayName,
        "role" to role.wire,
        "adminAccess" to adminAccess?.wire,
        "adminOrgIds" to adminOrgIds,
        "orgId" to orgId,
        "permissions" to permissions.toMap(),
        "orgAccess" to UserPermissions.orgAccessToWire(orgAccess),
        "disabled" to disabled,
    )

    companion object {
        fun fromSnapshot(doc: DocumentSnapshot): AppUser {
            @Suppress("UNCHECKED_CAST")
            val perms = doc.get("permissions") as? Map<String, Any?>
            @Suppress("UNCHECKED_CAST")
            val orgIds = doc.get("adminOrgIds") as? List<String> ?: emptyList()
            val orgId = doc.getString("orgId")
            val permissions = UserPermissions.fromMap(perms)
            return AppUser(
                uid = doc.id,
                email = doc.getString("email") ?: "",
                displayName = doc.getString("displayName") ?: "",
                role = UserRole.fromWire(doc.getString("role")),
                adminAccess = AdminAccess.fromWire(doc.getString("adminAccess")),
                adminOrgIds = orgIds,
                orgId = orgId,
                permissions = permissions,
                orgAccess = UserPermissions.parseOrgAccess(
                    doc.get("orgAccess"), orgId, permissions,
                ),
                disabled = doc.getBoolean("disabled") ?: false,
            )
        }
    }
}
