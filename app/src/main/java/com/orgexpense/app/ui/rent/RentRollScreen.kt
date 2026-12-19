package com.orgexpense.app.ui.rent

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavController
import com.orgexpense.app.ui.theme.appTopBarColors
import com.orgexpense.app.ui.theme.finance
import com.orgexpense.app.data.ServiceLocator
import com.orgexpense.app.data.model.AppUser

private val PaidGreen: Color
    @Composable
    @ReadOnlyComposable
    get() = MaterialTheme.finance.credit

private val PendingRed: Color
    @Composable
    @ReadOnlyComposable
    get() = MaterialTheme.finance.debit

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun RentRollScreen(user: AppUser, orgId: String, navController: NavController) {
    // Rent is admin-only; never subscribe for anyone else.
    val allowed = user.isSiteAdmin || user.isOrgAdmin
    LaunchedEffect(allowed) { if (!allowed) navController.popBackStack() }
    if (!allowed) return

    val tenantsState by remember(orgId) {
        ServiceLocator.tenantRepository.watch(orgId)
    }.collectAsStateWithLifecycle(initialValue = null)
    val tenants = tenantsState ?: emptyList()
    val txs by remember(orgId) {
        ServiceLocator.rentPaymentRepository.watch(orgId)
    }.collectAsStateWithLifecycle(initialValue = emptyList())

    val periods = remember { RentCalc.trailingPeriods(RentCalc.currentPeriod(), 6) }
    val hScroll = rememberScrollState()

    Scaffold(
        topBar = {
            TopAppBar(
                colors = appTopBarColors(),
                title = { Text("Rent roll") },
                navigationIcon = {
                    IconButton(onClick = { navController.popBackStack() }) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back")
                    }
                },
            )
        },
    ) { padding ->
        if (tenantsState == null) {
            Box(Modifier.fillMaxSize().padding(padding), Alignment.Center) {
                CircularProgressIndicator()
            }
        } else Column(Modifier.padding(padding)) {
            // Header row
            Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp)) {
                Text(
                    "Tenant",
                    modifier = Modifier.width(120.dp),
                    fontWeight = FontWeight.Bold,
                    style = MaterialTheme.typography.labelMedium,
                )
                Row(Modifier.horizontalScroll(hScroll)) {
                    periods.forEach { p ->
                        Text(
                            RentCalc.label(p).substringBefore(' '),
                            modifier = Modifier.width(48.dp),
                            textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                            style = MaterialTheme.typography.labelMedium,
                        )
                    }
                }
            }
            HorizontalDivider()

            LazyColumn {
                items(tenants, key = { it.id }) { tenant ->
                    Row(
                        Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            tenant.name,
                            modifier = Modifier.width(120.dp),
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        Row(Modifier.horizontalScroll(hScroll)) {
                            periods.forEach { p ->
                                Box(
                                    Modifier.width(48.dp),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    when (RentCalc.statusFor(tenant, txs, p)) {
                                        RentStatus.PAID -> Cell("✓", PaidGreen)
                                        RentStatus.PENDING -> Cell("✗", PendingRed)
                                        RentStatus.NOT_DUE -> Cell("–", MaterialTheme.colorScheme.outline)
                                    }
                                }
                            }
                        }
                    }
                    HorizontalDivider()
                }
            }
        }
    }
}

@Composable
private fun Cell(symbol: String, color: Color) {
    Text(symbol, color = color, fontWeight = FontWeight.Bold, style = MaterialTheme.typography.titleMedium)
}
