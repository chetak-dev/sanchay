package com.orgexpense.app.data.model

/**
 * High-level role of a signed-in account.
 *
 * - [HOST]: exactly one per app (matched by email). Full access.
 * - [ADMIN]: assigned by the Host; see [AdminAccess] for view/edit level.
 * - [USER]: belongs to a single organization; see [UserPermissions].
 * - [UNASSIGNED]: signed in but not yet granted any access.
 */
enum class UserRole(val wire: String) {
    HOST("host"),
    ADMIN("admin"),
    USER("user"),
    UNASSIGNED("unassigned");

    companion object {
        fun fromWire(value: String?): UserRole =
            entries.firstOrNull { it.wire == value } ?: UNASSIGNED
    }
}

/** Access level for an [UserRole.ADMIN]. */
enum class AdminAccess(val wire: String) {
    VIEW("view"),
    EDIT("edit");

    companion object {
        fun fromWire(value: String?): AdminAccess? =
            entries.firstOrNull { it.wire == value }
    }
}

/** CRUD permissions for a [UserRole.USER] within their organization. */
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
    }
}
