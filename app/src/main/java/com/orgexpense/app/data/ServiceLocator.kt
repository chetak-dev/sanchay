package com.orgexpense.app.data

import com.orgexpense.app.data.repo.AuthRepository
import com.orgexpense.app.data.repo.CategoryRepository
import com.orgexpense.app.data.repo.OrganizationRepository
import com.orgexpense.app.data.repo.RentPaymentRepository
import com.orgexpense.app.data.repo.TenantRepository
import com.orgexpense.app.data.repo.TransactionRepository
import com.orgexpense.app.data.repo.UserRepository

/** Lightweight manual dependency container (avoids a DI framework to keep size small). */
object ServiceLocator {
    val authRepository: AuthRepository by lazy { AuthRepository() }
    val userRepository: UserRepository by lazy { UserRepository() }
    val organizationRepository: OrganizationRepository by lazy { OrganizationRepository() }
    val categoryRepository: CategoryRepository by lazy { CategoryRepository() }
    val transactionRepository: TransactionRepository by lazy { TransactionRepository() }
    val tenantRepository: TenantRepository by lazy { TenantRepository() }
    val rentPaymentRepository: RentPaymentRepository by lazy { RentPaymentRepository() }
}
