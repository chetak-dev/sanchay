package com.orgexpense.app.ui

import android.content.Context
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.BarChart
import androidx.compose.material.icons.filled.Home
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.navigation.NavController
import com.orgexpense.app.data.model.AppUser
import com.orgexpense.app.ui.home.HomeScreen
import com.orgexpense.app.ui.reports.ReportsScreen

/**
 * Top-level shell with a bottom navigation bar.
 * Home (organization list) on the left, Reports on the right.
 */
@Composable
fun MainScaffold(
    user: AppUser,
    navController: NavController,
    onSignOut: (Context) -> Unit,
) {
    // Users without report access just see the Home content, no bottom bar needed.
    if (!user.canViewReports) {
        HomeScreen(user = user, navController = navController, onSignOut = onSignOut)
        return
    }

    var tab by rememberSaveable { mutableIntStateOf(0) }

    Scaffold(
        bottomBar = {
            NavigationBar {
                NavigationBarItem(
                    selected = tab == 0,
                    onClick = { tab = 0 },
                    icon = { Icon(Icons.Filled.Home, contentDescription = null) },
                    label = { Text("Home") },
                )
                NavigationBarItem(
                    selected = tab == 1,
                    onClick = { tab = 1 },
                    icon = { Icon(Icons.Filled.BarChart, contentDescription = null) },
                    label = { Text("Reports") },
                )
            }
        },
    ) { padding ->
        Box(Modifier.padding(bottom = padding.calculateBottomPadding())) {
            when (tab) {
                0 -> HomeScreen(
                    user = user,
                    navController = navController,
                    onSignOut = onSignOut,
                )
                else -> ReportsScreen(
                    user = user,
                    navController = navController,
                    showBack = false,
                )
            }
        }
    }
}
