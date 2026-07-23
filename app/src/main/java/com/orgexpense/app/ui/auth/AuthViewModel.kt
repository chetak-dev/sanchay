package com.orgexpense.app.ui.auth

import android.content.Context
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.orgexpense.app.data.ServiceLocator
import com.orgexpense.app.data.model.AppUser
import com.orgexpense.app.data.repo.AuthRepository
import com.orgexpense.app.data.repo.UserRepository
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

enum class AuthStatus { INITIALIZING, SIGNED_OUT, LOADING_PROFILE, BLOCKED, READY, ERROR }

data class AuthUiState(
    val status: AuthStatus = AuthStatus.INITIALIZING,
    val appUser: AppUser? = null,
    val errorMessage: String? = null,
    val signingIn: Boolean = false,
)

class AuthViewModel(
    private val authRepository: AuthRepository = ServiceLocator.authRepository,
    private val userRepository: UserRepository = ServiceLocator.userRepository,
) : ViewModel() {

    private val _state = MutableStateFlow(AuthUiState())
    val state: StateFlow<AuthUiState> = _state.asStateFlow()

    private var profileJob: Job? = null

    init {
        viewModelScope.launch {
            authRepository.authState().collect { firebaseUser ->
                profileJob?.cancel()
                if (firebaseUser == null) {
                    _state.value = AuthUiState(status = AuthStatus.SIGNED_OUT)
                } else {
                    _state.value = _state.value.copy(status = AuthStatus.LOADING_PROFILE)
                    loadProfile()
                }
            }
        }
    }

    private fun loadProfile() {
        val firebaseUser = authRepository.currentUser ?: return
        profileJob = viewModelScope.launch {
            try {
                userRepository.loadOrBootstrap(firebaseUser)
                // Keep the profile live so Host-driven role changes reflect immediately.
                userRepository.watch(firebaseUser.uid).collect { user ->
                    _state.value = when {
                        user == null -> _state.value.copy(status = AuthStatus.BLOCKED)
                        user.isAssigned -> _state.value.copy(
                            status = AuthStatus.READY, appUser = user, errorMessage = null,
                        )
                        else -> _state.value.copy(status = AuthStatus.BLOCKED, appUser = user)
                    }
                }
            } catch (e: Exception) {
                _state.value = _state.value.copy(
                    status = AuthStatus.ERROR,
                    errorMessage = "Could not load your profile: ${e.message}",
                )
            }
        }
    }

    fun signIn(context: Context) {
        if (_state.value.signingIn) return
        _state.value = _state.value.copy(signingIn = true, errorMessage = null)
        viewModelScope.launch {
            try {
                authRepository.signInWithGoogle(context)
            } catch (e: Exception) {
                _state.value = _state.value.copy(
                    errorMessage = friendlyError(e),
                )
            } finally {
                _state.value = _state.value.copy(signingIn = false)
            }
        }
    }

    fun signOut(context: Context) {
        viewModelScope.launch { authRepository.signOut(context) }
    }

    private fun friendlyError(e: Exception): String? {
        val msg = e.message ?: return "Sign-in failed."
        // User dismissed the Google sheet — not an error worth showing.
        if (msg.contains("cancel", ignoreCase = true) ||
            msg.contains("was canceled", ignoreCase = true)
        ) {
            return null
        }
        return "Sign-in failed: $msg"
    }
}
