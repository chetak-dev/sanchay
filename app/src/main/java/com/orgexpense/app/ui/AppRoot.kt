package com.orgexpense.app.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import com.orgexpense.app.data.model.AppUser
import com.orgexpense.app.ui.auth.AuthStatus
import com.orgexpense.app.ui.auth.AuthViewModel
import com.orgexpense.app.ui.auth.BlockedScreen
import com.orgexpense.app.ui.auth.SignInScreen
import com.orgexpense.app.ui.auth.SplashScreen
import com.orgexpense.app.ui.categories.CategoriesScreen
import com.orgexpense.app.ui.home.HomeScreen
import com.orgexpense.app.ui.members.InviteScreen
import com.orgexpense.app.ui.members.MemberEditScreen
import com.orgexpense.app.ui.members.MembersScreen
import com.orgexpense.app.ui.orgs.OrgDetailScreen
import com.orgexpense.app.ui.orgs.OrgFormScreen
import com.orgexpense.app.ui.reports.ReportsScreen
import com.orgexpense.app.ui.settings.SettingsScreen
import com.orgexpense.app.ui.rent.RentRollScreen
import com.orgexpense.app.ui.rent.RentScreen
import com.orgexpense.app.ui.rent.TenantDetailScreen
import com.orgexpense.app.ui.transactions.TransactionFormScreen

object Routes {
    const val HOME = "home"
    const val ORG_NEW = "org_new"
    const val ORG_EDIT = "org_edit/{orgId}"
    const val ORG_DETAIL = "org_detail/{orgId}"
    const val CATEGORIES = "categories/{orgId}"
    const val TENANTS = "tenants/{orgId}"
    const val TENANT_DETAIL = "tenant_detail/{orgId}/{tenantId}"
    const val RENT_ROLL = "rent_roll/{orgId}"
    const val TX_NEW = "tx_new/{orgId}"
    const val TX_EDIT = "tx_edit/{orgId}/{txId}"
    const val MEMBERS = "members"
    const val MEMBER_EDIT = "member_edit/{uid}"
    const val INVITE = "invite"
    const val REPORTS = "reports"
    const val SETTINGS = "settings"

    fun orgEdit(orgId: String) = "org_edit/$orgId"
    fun orgDetail(orgId: String) = "org_detail/$orgId"
    fun categories(orgId: String) = "categories/$orgId"
    fun tenants(orgId: String) = "tenants/$orgId"
    fun tenantDetail(orgId: String, tenantId: String) = "tenant_detail/$orgId/$tenantId"
    fun rentRoll(orgId: String) = "rent_roll/$orgId"
    fun txNew(orgId: String) = "tx_new/$orgId"
    fun txEdit(orgId: String, txId: String) = "tx_edit/$orgId/$txId"
    fun memberEdit(uid: String) = "member_edit/$uid"
}

@Composable
fun AppRoot() {
    val authViewModel: AuthViewModel = viewModel()
    val state by authViewModel.state.collectAsStateWithLifecycle()

    when (state.status) {
        AuthStatus.INITIALIZING, AuthStatus.LOADING_PROFILE -> SplashScreen()
        AuthStatus.SIGNED_OUT, AuthStatus.ERROR -> SignInScreen(
            signingIn = state.signingIn,
            errorMessage = state.errorMessage,
            onSignIn = authViewModel::signIn,
        )
        AuthStatus.BLOCKED -> BlockedScreen(
            email = state.appUser?.email.orEmpty(),
            onSignOut = authViewModel::signOut,
        )
        AuthStatus.READY -> {
            val user = state.appUser
            if (user == null) SplashScreen()
            else MainNav(user = user, onSignOut = authViewModel::signOut)
        }
    }
}

@Composable
private fun MainNav(user: AppUser, onSignOut: (android.content.Context) -> Unit) {
    val navController = rememberNavController()
    NavHost(navController = navController, startDestination = Routes.HOME) {
        composable(Routes.HOME) {
            HomeScreen(user = user, navController = navController, onSignOut = onSignOut)
        }
        composable(Routes.ORG_NEW) {
            OrgFormScreen(user = user, orgId = null, navController = navController)
        }
        composable(Routes.ORG_EDIT) { entry ->
            OrgFormScreen(
                user = user,
                orgId = entry.arguments?.getString("orgId"),
                navController = navController,
            )
        }
        composable(Routes.ORG_DETAIL) { entry ->
            OrgDetailScreen(
                user = user,
                orgId = entry.arguments?.getString("orgId").orEmpty(),
                navController = navController,
            )
        }
        composable(Routes.CATEGORIES) { entry ->
            CategoriesScreen(
                user = user,
                orgId = entry.arguments?.getString("orgId").orEmpty(),
                navController = navController,
            )
        }
        composable(Routes.TENANTS) { entry ->
            RentScreen(
                user = user,
                orgId = entry.arguments?.getString("orgId").orEmpty(),
                navController = navController,
            )
        }
        composable(Routes.TENANT_DETAIL) { entry ->
            TenantDetailScreen(
                user = user,
                orgId = entry.arguments?.getString("orgId").orEmpty(),
                tenantId = entry.arguments?.getString("tenantId").orEmpty(),
                navController = navController,
            )
        }
        composable(Routes.RENT_ROLL) { entry ->
            RentRollScreen(
                orgId = entry.arguments?.getString("orgId").orEmpty(),
                navController = navController,
            )
        }
        composable(Routes.TX_NEW) { entry ->
            TransactionFormScreen(
                user = user,
                orgId = entry.arguments?.getString("orgId").orEmpty(),
                txId = null,
                navController = navController,
            )
        }
        composable(Routes.TX_EDIT) { entry ->
            TransactionFormScreen(
                user = user,
                orgId = entry.arguments?.getString("orgId").orEmpty(),
                txId = entry.arguments?.getString("txId"),
                navController = navController,
            )
        }
        composable(Routes.MEMBERS) {
            MembersScreen(user = user, navController = navController)
        }
        composable(Routes.MEMBER_EDIT) { entry ->
            MemberEditScreen(
                uid = entry.arguments?.getString("uid").orEmpty(),
                navController = navController,
            )
        }
        composable(Routes.INVITE) {
            InviteScreen(user = user, navController = navController)
        }
        composable(Routes.REPORTS) {
            ReportsScreen(user = user, navController = navController)
        }
        composable(Routes.SETTINGS) {
            SettingsScreen(navController = navController)
        }
    }
}
