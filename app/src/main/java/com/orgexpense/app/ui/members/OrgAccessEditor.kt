package com.orgexpense.app.ui.members

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Checkbox
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.orgexpense.app.data.model.Organization
import com.orgexpense.app.data.model.UserPermissions

/** Pick the organizations a regular user belongs to, with separate permissions in each. */
@Composable
fun OrgAccessEditor(
    orgs: List<Organization>,
    access: Map<String, UserPermissions>,
    onChange: (Map<String, UserPermissions>) -> Unit,
    newMemberPermissions: UserPermissions = UserPermissions(create = true),
) {
    Text("Organizations and permissions", style = MaterialTheme.typography.titleSmall)
    Text(
        "Tick every organization this user works in, then choose what they can do there.",
        style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
    )
    orgs.forEach { org ->
        val perms = access[org.id]
        Surface(
            modifier = Modifier
                .fillMaxWidth()
                .padding(top = 8.dp),
            shape = MaterialTheme.shapes.medium,
            color = if (perms != null) {
                MaterialTheme.colorScheme.surfaceContainerHigh
            } else {
                MaterialTheme.colorScheme.surfaceContainerLow
            },
        ) {
            Column(Modifier.padding(horizontal = 8.dp, vertical = 4.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Checkbox(
                        checked = perms != null,
                        onCheckedChange = { checked ->
                            onChange(
                                if (checked) access + (org.id to newMemberPermissions)
                                else access - org.id,
                            )
                        },
                    )
                    Text(org.name, style = MaterialTheme.typography.bodyLarge)
                }
                if (perms != null) {
                    Row(
                        Modifier.padding(start = 12.dp, bottom = 4.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        FilterChip(
                            selected = perms.create,
                            onClick = { onChange(access + (org.id to perms.copy(create = !perms.create))) },
                            label = { Text("Add") },
                        )
                        FilterChip(
                            selected = perms.update,
                            onClick = { onChange(access + (org.id to perms.copy(update = !perms.update))) },
                            label = { Text("Edit") },
                        )
                        FilterChip(
                            selected = perms.delete,
                            onClick = { onChange(access + (org.id to perms.copy(delete = !perms.delete))) },
                            label = { Text("Delete") },
                        )
                    }
                }
            }
        }
    }
}
