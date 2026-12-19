package com.orgexpense.app.data.model

/**
 * High-level role of a signed-in account.
 *
 * - [SITE_ADMIN]: exactly one per app (matched by email). Full access.
 * - [ORG_ADMIN]: assigned by the Site Admin; see [AdminAccess] for view/edit level.
 * - [USER]: member of one or more organizations, with [UserPermissions] per organization.
 * - [UNASSIGNED]: signed in but not yet granted any access.
 *
 * Wire values are intentionally kept as "host"/"admin" to preserve existing
 * stored data and Firestore security rules.
 */
enum class UserRole(val wire: String) {
    SITE_ADMIN("host"),
    ORG_ADMIN("admin"),
    USER("user"),
    UNASSIGNED("unassigned");

    companion object {
        fun fromWire(value: String?): UserRole =
            entries.firstOrNull { it.wire == value } ?: UNASSIGNED
    }
}

/** Access level for an [UserRole.ORG_ADMIN]. */
enum class AdminAccess(val wire: String) {
    VIEW("view"),
    EDIT("edit");

    companion object {
        fun fromWire(value: String?): AdminAccess? =
            entries.firstOrNull { it.wire == value }
    }
}

/** CRUD permissions for a [UserRole.USER] within one organization. */
data class UserPermissions(
    val create: Boolean = false,
    val update: Boolean = false,
    val delete: Boolean = false,
) {
    fun toMap(): Map<String, Any> = mapOf(
        "create" to create,
        "update" to update,
        "delete" to delete,
    )

    companion object {
        val NONE = UserPermissions()
        val ALL = UserPermissions(create = true, update = true, delete = true)

        @Suppress("UNCHECKED_CAST")
        fun fromMap(map: Map<String, Any?>?): UserPermissions {
            if (map == null) return NONE
            return UserPermissions(
                create = map["create"] == true,
                update = map["update"] == true,
                delete = map["delete"] == true,
            )
        }

        /**
         * Reads the `orgAccess` map (orgId -> permissions). Profiles written before
         * multi-org support only have a single `orgId` + `permissions`.
         */
        @Suppress("UNCHECKED_CAST")
        fun parseOrgAccess(
            raw: Any?,
            legacyOrgId: String?,
            legacyPerms: UserPermissions,
        ): Map<String, UserPermissions> {
            val map = raw as? Map<String, Any?>
            if (!map.isNullOrEmpty()) {
                return map.mapValues { (_, v) -> fromMap(v as? Map<String, Any?>) }
            }
            return if (legacyOrgId != null) mapOf(legacyOrgId to legacyPerms) else emptyMap()
        }

        fun orgAccessToWire(access: Map<String, UserPermissions>): Map<String, Any> =
            access.mapValues { (_, p) -> p.toMap() }
    }
}
